'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');

const MUSIC_LAB_DIR = __dirname;
const DEFAULT_SONGS_DIR = path.join(MUSIC_LAB_DIR, 'songs');
const CATALOG_FILE_NAME = 'catalog.js';
// A song's render time grows with its length and with the number of parallel renders, so a fixed
// timeout failed the longest song: still-cold-outside took 48 s alone and over 120 s among 6
// parallel renders (2026-12-07). The timeout is a fixed allowance for browser startup plus a
// multiple of the song's length.
const TIMEOUT_BASE_MS = 60000;
const TIMEOUT_MS_PER_SONG_SECOND = 4000;
const RESERVED_CORES = 2;
const DEFAULT_CONCURRENCY = Math.max(1, os.cpus().length - RESERVED_CORES);
const DEFAULT_BROWSER_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function parseArgs(argv) {
  const result = {
    checkOnly: false,
    detach: false,
    songId: null,
    browserPath: null,
    songsDir: DEFAULT_SONGS_DIR,
    concurrency: DEFAULT_CONCURRENCY,
  };
  for (let argIndex = 0; argIndex < argv.length; argIndex++) {
    const arg = argv[argIndex];
    if (arg === '--check') {
      result.checkOnly = true;
    } else if (arg === '--detach') {
      result.detach = true;
    } else if (arg === '--song' && argIndex + 1 < argv.length) {
      argIndex += 1;
      result.songId = argv[argIndex];
    } else if (arg === '--browser' && argIndex + 1 < argv.length) {
      argIndex += 1;
      result.browserPath = argv[argIndex];
    } else if (arg === '--songs-dir' && argIndex + 1 < argv.length) {
      argIndex += 1;
      result.songsDir = path.resolve(argv[argIndex]);
    } else if (arg === '--concurrency' && argIndex + 1 < argv.length) {
      argIndex += 1;
      const parsed = Number(argv[argIndex]);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error('Invalid --concurrency value: ' + argv[argIndex]);
      }
      result.concurrency = parsed;
    } else {
      throw new Error('Unknown argument: ' + arg);
    }
  }
  return result;
}

function findBrowserPath(explicitPath) {
  if (explicitPath) {
    if (!fs.existsSync(explicitPath)) {
      throw new Error('Browser executable not found: ' + explicitPath);
    }
    return explicitPath;
  }
  for (let pathIndex = 0; pathIndex < DEFAULT_BROWSER_PATHS.length; pathIndex++) {
    if (fs.existsSync(DEFAULT_BROWSER_PATHS[pathIndex])) {
      return DEFAULT_BROWSER_PATHS[pathIndex];
    }
  }
  throw new Error('No Chrome or Edge executable found. Pass --browser PATH.');
}

function loadSongsAndHashes(songsDir, songFiles) {
  const sandbox = {
    window: {},
    Math: Math,
    Float32Array: Float32Array,
    Float64Array: Float64Array,
    Map: Map,
    Promise: Promise,
    Number: Number,
    Object: Object,
    Array: Array,
    String: String,
    Boolean: Boolean,
    Error: Error,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);

  const engineSource = fs.readFileSync(path.join(MUSIC_LAB_DIR, 'audio-engine.js'), 'utf8');
  vm.runInContext(engineSource, context, { filename: 'audio-engine.js' });
  const workletSource = fs.readFileSync(path.join(MUSIC_LAB_DIR, 'dsp-worklet.js'), 'utf8');
  vm.runInContext(workletSource, context, { filename: 'dsp-worklet.js' });
  const instrumentsDir = path.join(MUSIC_LAB_DIR, 'instruments');
  if (fs.existsSync(instrumentsDir)) {
    const instFiles = fs.readdirSync(instrumentsDir).filter(function (name) { return name.endsWith('.js'); }).sort();
    for (let instIdx = 0; instIdx < instFiles.length; instIdx++) {
      const instFile = instFiles[instIdx];
      const instSource = fs.readFileSync(path.join(instrumentsDir, instFile), 'utf8');
      vm.runInContext(instSource, context, { filename: 'instruments/' + instFile });
    }
  }

  const fileBySongId = Object.create(null);
  for (let fileIndex = 0; fileIndex < songFiles.length; fileIndex++) {
    const fileName = songFiles[fileIndex];
    const beforeCount = sandbox.AudioEngine.SONGS.length;
    const songSource = fs.readFileSync(path.join(songsDir, fileName), 'utf8');
    vm.runInContext(songSource, context, { filename: fileName });
    if (sandbox.AudioEngine.SONGS.length !== beforeCount + 1) {
      throw new Error('Expected ' + fileName + ' to register exactly one song.');
    }
    const registered = sandbox.AudioEngine.SONGS[beforeCount];
    fileBySongId[registered.id] = fileName;
  }

  return sandbox.AudioEngine.SONGS.map(function (song, songIndex) {
    const expected = sandbox.AudioEngine.computeSongMetricsHashes(songIndex);
    const cached = song.metrics;
    if (!Number.isFinite(song.loopDurationSeconds) || song.loopDurationSeconds <= 0) {
      throw new Error('Song ' + song.id + ' has no positive loopDurationSeconds, so its measurement timeout cannot be computed.');
    }
    const isCurrent = Boolean(
      cached
      && cached.engineHash === expected.engineHash
      && cached.songHash === expected.songHash
      && typeof cached.integratedLufs === 'number'
      && typeof cached.maxMomentaryLufs === 'number'
      && Array.isArray(cached.spectrum)
      && cached.spectrum.length === 31
    );
    return {
      id: song.id,
      fileName: fileBySongId[song.id],
      expectedEngineHash: expected.engineHash,
      expectedSongHash: expected.songHash,
      timeoutMs: TIMEOUT_BASE_MS + Math.ceil(song.loopDurationSeconds * TIMEOUT_MS_PER_SONG_SECOND),
      cached: cached,
      isCurrent: isCurrent,
    };
  });
}

function buildMeasureHtml(fileName, songId, instrumentFiles) {
  const instScripts = (instrumentFiles || []).map(function (instFile) {
    return '<script src="/instruments/' + instFile + '"></script>';
  });
  return [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"></head><body>',
    '<script src="/audio-engine.js"></script>',
    '<script src="/dsp-worklet.js"></script>',
  ].concat(instScripts, [
    '<script src="/songs/' + fileName + '"></script>',
    '<script>',
    '(async function () {',
    '  const song = window.AudioEngine.SONGS[0];',
    '  const hashes = window.AudioEngine.computeSongMetricsHashes(0);',
    '  const levels = await window.AudioEngine.measureSongLevels(0);',
    '  await fetch("/result/' + encodeURIComponent(songId) + '", {',
    '    method: "POST",',
    '    headers: { "Content-Type": "application/json" },',
    '    body: JSON.stringify({',
    '      id: song.id,',
    '      engineHash: hashes.engineHash,',
    '      songHash: hashes.songHash,',
    '      integratedLufs: Number(levels.integratedLufs.toFixed(1)),',
    '      maxMomentaryLufs: Number(levels.maxMomentaryLufs.toFixed(1)),',
    '      spectrum: levels.spectrum,',
    '    }),',
    '  });',
    '}()).catch(function (err) {',
    '  fetch("/error/' + encodeURIComponent(songId) + '", { method: "POST", body: String(err && err.stack ? err.stack : err) });',
    '});',
    '</script></body></html>',
  ]).join('\n');
}

async function measureSongsInBrowser(browserPath, songsDir, targetEntries, concurrency, onSongMeasured) {
  const engineJs = fs.readFileSync(path.join(MUSIC_LAB_DIR, 'audio-engine.js'), 'utf8');
  const instrumentsDir = path.join(MUSIC_LAB_DIR, 'instruments');
  const instrumentFiles = fs.existsSync(instrumentsDir)
    ? fs.readdirSync(instrumentsDir).filter(function (name) { return name.endsWith('.js'); }).sort()
    : [];
  const workletJs = fs.readFileSync(path.join(MUSIC_LAB_DIR, 'dsp-worklet.js'), 'utf8');
  const entryBySongId = new Map();
  const pendingBySongId = new Map();
  for (let entryIndex = 0; entryIndex < targetEntries.length; entryIndex++) {
    entryBySongId.set(targetEntries[entryIndex].id, targetEntries[entryIndex]);
  }

  const server = http.createServer(function (req, res) {
    if (req.method === 'GET' && req.url.startsWith('/measure/')) {
      const songId = decodeURIComponent(req.url.slice('/measure/'.length));
      const entry = entryBySongId.get(songId);
      if (entry) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildMeasureHtml(entry.fileName, entry.id, instrumentFiles));
        return;
      }
    }
    if (req.method === 'GET' && req.url === '/audio-engine.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(engineJs);
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/instruments/')) {
      const instName = path.basename(req.url);
      const instFilePath = path.join(instrumentsDir, instName);
      if (fs.existsSync(instFilePath)) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(instFilePath, 'utf8'));
        return;
      }
    }
    if (req.method === 'GET' && req.url === '/dsp-worklet.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(workletJs);
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/songs/')) {
      const fileName = path.basename(req.url);
      const filePath = path.join(songsDir, fileName);
      if (fs.existsSync(filePath)) {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(fs.readFileSync(filePath, 'utf8'));
        return;
      }
    }
    if (req.method === 'POST' && req.url.startsWith('/result/')) {
      const songId = decodeURIComponent(req.url.slice('/result/'.length));
      let body = '';
      req.on('data', function (chunk) { body += chunk; });
      req.on('end', function () {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        const handler = pendingBySongId.get(songId);
        if (handler) {
          handler.resolve(JSON.parse(body));
        }
      });
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/error/')) {
      const songId = decodeURIComponent(req.url.slice('/error/'.length));
      let body = '';
      req.on('data', function (chunk) { body += chunk; });
      req.on('end', function () {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        const handler = pendingBySongId.get(songId);
        if (handler) {
          handler.reject(new Error('Browser measurement failed for ' + songId + ': ' + body));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise(function (resolve, reject) {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;

  function measureOne(entry) {
    return new Promise(function (resolve, reject) {
      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-lab-metrics-'));
      let stderrText = '';
      let settled = false;
      let browserProc = null;

      function finish(error, item) {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeoutHandle);
        pendingBySongId.delete(entry.id);
        if (browserProc && !browserProc.killed) {
          try { browserProc.kill(); } catch (_) {}
        }
        setTimeout(function () {
          try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
          if (error) {
            reject(error);
          } else {
            resolve(item);
          }
        }, 250);
      }

      const timeoutHandle = setTimeout(function () {
        finish(new Error('Timed out waiting for song ' + entry.id + ' after ' + entry.timeoutMs + 'ms. Stderr: ' + stderrText.trim()));
      }, entry.timeoutMs);

      pendingBySongId.set(entry.id, {
        resolve: function (item) { finish(null, item); },
        reject: function (error) { finish(error); },
      });

      const url = 'http://127.0.0.1:' + port + '/measure/' + encodeURIComponent(entry.id);
      browserProc = spawn(browserPath, [
        '--headless',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--autoplay-policy=no-user-gesture-required',
        '--user-data-dir=' + userDataDir,
        url,
      ], { stdio: ['ignore', 'ignore', 'pipe'] });
      browserProc.stderr.on('data', function (chunk) {
        stderrText += chunk.toString('utf8');
      });
      browserProc.on('error', function (err) {
        finish(err);
      });
    });
  }

  let nextIndex = 0;
  const results = [];
  const failures = [];
  const workerCount = Math.min(concurrency, targetEntries.length);

  async function runWorker() {
    while (nextIndex < targetEntries.length) {
      const entry = targetEntries[nextIndex];
      nextIndex += 1;
      try {
        const item = await measureOne(entry);
        results.push(item);
        if (typeof onSongMeasured === 'function') {
          onSongMeasured(item);
        }
      } catch (err) {
        failures.push(entry.id + ': ' + (err && err.message ? err.message : String(err)));
      }
    }
  }

  try {
    const workers = [];
    for (let workerIndex = 0; workerIndex < workerCount; workerIndex++) {
      workers.push(runWorker());
    }
    await Promise.all(workers);
  } finally {
    await new Promise(function (resolve) { server.close(resolve); });
  }

  if (failures.length > 0) {
    throw new Error('Failed to measure ' + failures.length + ' song(s):\n' + failures.join('\n'));
  }
  return results;
}

function writeMetricsIntoSongFile(filePath, measurement) {
  const original = fs.readFileSync(filePath, 'utf8');
  const lineEnding = original.includes('\r\n') ? '\r\n' : '\n';
  const metricsLine = '    metrics: { engineHash: \'' + measurement.engineHash
    + '\', songHash: \'' + measurement.songHash
    + '\', integratedLufs: ' + measurement.integratedLufs.toFixed(1)
    + ', maxMomentaryLufs: ' + measurement.maxMomentaryLufs.toFixed(1)
    + ', spectrum: [' + measurement.spectrum.join(', ') + '] },';

  const existingPattern = /^[ \t]*metrics:\s*\{[^\r\n]*\},?[ \t]*\r?\n/m;
  if (existingPattern.test(original)) {
    const updated = original.replace(existingPattern, metricsLine + lineEnding);
    fs.writeFileSync(filePath, updated, 'utf8');
    return;
  }

  const anchorPattern = /^([ \t]*reverbSend:[^\r\n]*\r?\n)/m;
  if (!anchorPattern.test(original)) {
    throw new Error('Could not find reverbSend anchor in ' + filePath);
  }
  const updated = original.replace(anchorPattern, metricsLine + lineEnding + '$1');
  fs.writeFileSync(filePath, updated, 'utf8');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.detach) {
    const forwardedArgs = process.argv.slice(2).filter(function (arg) {
      return arg !== '--detach';
    });
    const childProc = spawn(process.execPath, [__filename].concat(forwardedArgs), {
      cwd: process.cwd(),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    childProc.unref();
    console.log('DETACHED: update-metrics.js started in background (PID ' + childProc.pid + ').');
    return;
  }
  if (!fs.existsSync(options.songsDir)) {
    throw new Error('Songs directory not found: ' + options.songsDir);
  }
  const songFiles = fs.readdirSync(options.songsDir).filter(function (fileName) {
    return fileName.endsWith('.js') && fileName !== CATALOG_FILE_NAME;
  }).sort();

  const entries = loadSongsAndHashes(options.songsDir, songFiles);
  const selected = options.songId
    ? entries.filter(function (entry) { return entry.id === options.songId; })
    : entries;

  if (options.songId && selected.length === 0) {
    throw new Error('Unknown song ID: ' + options.songId);
  }

  const staleEntries = selected.filter(function (entry) { return !entry.isCurrent; });
  if (staleEntries.length === 0) {
    console.log('All ' + selected.length + ' song(s) have current metrics hashes.');
    return;
  }

  if (options.checkOnly) {
    for (let idx = 0; idx < staleEntries.length; idx++) {
      const entry = staleEntries[idx];
      console.error('STALE: ' + entry.id + ' (expected engineHash=' + entry.expectedEngineHash + ' songHash=' + entry.expectedSongHash + ')');
    }
    process.exit(1);
  }

  const browserPath = findBrowserPath(options.browserPath);
  const fileById = Object.create(null);
  for (let idx = 0; idx < staleEntries.length; idx++) {
    fileById[staleEntries[idx].id] = staleEntries[idx].fileName;
  }

  await measureSongsInBrowser(browserPath, options.songsDir, staleEntries, options.concurrency, function (item) {
    const filePath = path.join(options.songsDir, fileById[item.id]);
    writeMetricsIntoSongFile(filePath, item);
    console.log('UPDATED: ' + item.id + ' engineHash=' + item.engineHash + ' songHash=' + item.songHash + ' LUFS-I=' + item.integratedLufs.toFixed(1) + ' LUFS-M=' + item.maxMomentaryLufs.toFixed(1) + ' spectrum=[' + item.spectrum.join(',') + ']');
  });
}

main().catch(function (err) {
  console.error(err && err.message ? err.message : String(err));
  process.exit(1);
});

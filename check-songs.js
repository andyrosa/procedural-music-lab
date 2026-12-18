'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createSongLoader, listSongs } = require('./song-loader');

const SONGS_DIR_OPTION = '--songs-dir';
const PAGE_OPTION = '--page';
const USAGE = 'Usage: node check-songs.js [' + SONGS_DIR_OPTION + ' <directory>] [' + PAGE_OPTION + ' <html file>]';
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const PRESET_SCRIPT = /<script\b[^>]*\ssrc\s*=\s*["'](?:[^"']*\/)?instruments\/([^"'/?#]+\.js)(?:[?#][^"']*)?["']/gi;

function readOptions(args) {
  const options = { [SONGS_DIR_OPTION]: null, [PAGE_OPTION]: null };
  if (args.length % 2 !== 0) throw new Error(USAGE);
  for (let argIndex = 0; argIndex < args.length; argIndex += 2) {
    const name = args[argIndex];
    if (!Object.hasOwn(options, name) || options[name] !== null) throw new Error(USAGE);
    options[name] = args[argIndex + 1];
  }
  return options;
}

// The preset files that a page loads with script elements, such as keyboards.js for instruments/keyboards.js.
function readPagePresetFiles(page) {
  const html = fs.readFileSync(page, 'utf8').replace(HTML_COMMENT, '');
  const presetFiles = new Set(Array.from(html.matchAll(PRESET_SCRIPT), match => match[1]));
  if (!presetFiles.size) throw new Error(page + ' loads no preset file from instruments/.');
  return presetFiles;
}

// A page that plays the songs registers only the presets of the files it loads, and a song with another preset
// fails to register there, although it loads here, where every preset file is loaded. A preset also needs the file
// of each preset that it is based on.
function listUnloadedPresets(definition, presets, presetFiles, page, pagePresetFiles) {
  const issues = [];
  for (const [partName, part] of Object.entries(definition.instruments)) {
    const reportedFiles = new Set();
    for (let presetName = part.preset; presetFiles.has(presetName); presetName = presets[presetName].base) {
      const presetFile = presetFiles.get(presetName);
      if (!pagePresetFiles.has(presetFile) && !reportedFiles.has(presetFile)) {
        reportedFiles.add(presetFile);
        const basedOn = presetName === part.preset ? '' : ' is based on ' + presetName + ', which';
        issues.push(partName + ': preset ' + part.preset + basedOn + ' is in instruments/' + presetFile + ', which ' + page + ' does not load');
      }
    }
  }
  return issues;
}

function main(args) {
  const options = readOptions(args);
  const dir = options[SONGS_DIR_OPTION] === null ? path.join(__dirname, 'songs') : path.resolve(options[SONGS_DIR_OPTION]);
  const page = options[PAGE_OPTION];
  const pagePresetFiles = page === null ? null : readPagePresetFiles(page);
  const files = listSongs(dir);
  if (!files.length) throw new Error('No song files found in ' + dir);
  let count = 0;
  for (const file of files) {
    try {
      // Isolate files so a broken song cannot affect later checks.
      const { engine, load, definitions, presetFiles } = createSongLoader();
      const song = load(path.join(dir, file));
      const issues = Array.from(engine.lintSong(song.index));
      if (pagePresetFiles) {
        issues.push(...listUnloadedPresets(definitions[song.index], engine.PRESETS, presetFiles, page, pagePresetFiles));
      }
      for (const issue of issues) {
        console.error(file + ': ' + issue);
        count++;
      }
    } catch (error) {
      console.error(file + ': ' + error.message);
      count++;
    }
  }
  console.log('Checked ' + files.length + ' song(s), found ' + count + ' issue(s).');
  if (count) process.exitCode = 1;
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

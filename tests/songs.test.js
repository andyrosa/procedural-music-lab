'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSongLoader } = require('../song-loader');

function song(patch, pattern) {
  return {
    id: 'test', instruments: { part: patch },
    score: {
      bpm: 120, patterns: { phrase: pattern },
      sections: [{ name: 'verse', bars: 1, tracks: ['phrase'] }],
    },
  };
}

function lint(patch, pattern) {
  const { engine } = createSongLoader();
  engine.registerSong(song(patch, pattern));
  return Array.from(engine.lintSong(0));
}

const filter = options => ({ type: 'filter', filterType: 'lowpass', ...options });
const lead = { preset: 'electric-lead', chain: [filter({ freq: 400 })] };

test('highest played pitch includes chords, bends, grace notes and nested grids', () => {
  for (const pattern of [
    { inst: 'part', notes: '[A2,A3,A4]:4' },
    { inst: 'part', notes: 'A3>A4:4' },
    { inst: 'part', notes: 'A4/A3:4' },
    { tracks: [{ inst: 'part', grid: 'x...', note: 'A4' }] },
  ]) {
    assert.match(lint(lead, pattern).join(), /part: fixed lowpass 400 Hz is below MIDI 69/);
  }
});

test('only active bars and pitched instruments count toward cutoff checks', () => {
  const { engine } = createSongLoader();
  const def = song(lead, { inst: 'part', notes: 'A4:16 | A3:16' });
  def.score.sections = [{ name: 'verse', bars: 4, tracks: [{ pattern: 'phrase', fromBar: 1, toBar: 2 }] }];
  engine.registerSong(def);
  assert.equal(engine.lintSong(0).length, 0);
  const pattern = { inst: 'part', notes: 'A6' };
  assert.deepEqual(lint({ ...lead, source: { type: 'noise' } }, pattern), []);
  for (const options of [{ freqMult: 2 }, { freq: 200, freqEnd: 80 }, { freq: 200, freqEndMult: 4 }]) {
    assert.deepEqual(lint({ ...lead, chain: [filter(options)] }, pattern), []);
  }
});

test('gain check respects preset overrides and skips soft clipping', () => {
  const pattern = { inst: 'part', notes: 'A3' };
  assert.deepEqual(lint({ preset: 'electric-lead' }, pattern), []);
  assert.match(lint({ preset: 'electric-lead', busGain: 1 }, pattern).join(), /high overdrive/);
  assert.deepEqual(lint({ preset: 'rock-kick' }, { inst: 'part', grid: 'x' }), []);
});

test('relative frequencies must be finite and positive', () => {
  for (const value of [NaN, Infinity, -1, 0, '3']) {
    const chain = [filter({ freq: 200, freqEndMult: value })];
    assert.throws(() => lint({ ...lead, chain }, { inst: 'part', notes: 'A3' }), /freqEndMult/);
  }
});

test('kit provides independent patches in stereo order with an optional ride edge', () => {
  const { engine } = createSongLoader();
  const kit = engine.getRockDrumKit();
  const pans = Object.values(kit).map(({ preset }) => engine.getPreset(preset).pan);
  assert.equal(pans.length, 12);
  assert.deepEqual(pans, [...pans].sort((a, b) => a - b));
  assert.ok(pans[0] < 0 && pans.at(-1) > 0);
  kit.kick.preset = 'rock-ride-edge';
  assert.equal(engine.getRockDrumKit().kick.preset, 'rock-kick');
  assert.equal(engine.getPreset('rock-ride-edge').pan, pans.at(-1));
});

test('CLI reports multiple files including barline errors and ignores catalog.js', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-lab-lint-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'catalog.js'), 'throw Error("ignored")');
  for (const [file, pattern] of Object.entries({
    grid: { grid: 'x..|.' }, melody: { notes: 'C3:4 | C4' }, cutoff: { notes: 'A4' },
  })) {
    const def = song(lead, { inst: 'part', ...pattern });
    fs.writeFileSync(path.join(dir, file + '.js'), 'AudioEngine.registerSong(' + JSON.stringify(def) + ');');
  }
  const run = spawnSync(process.execPath, [path.join(__dirname, '../check-songs.js'), '--songs-dir', dir], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /grid.js: Barline misaligned at step 3/);
  assert.match(run.stderr, /melody.js: Barline misaligned at step 4/);
  assert.match(run.stderr, /cutoff.js: part: fixed lowpass/);
  assert.match(run.stdout, /Checked 3 song\(s\), found 3 issue/);
});

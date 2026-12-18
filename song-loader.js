'use strict';

// Shared by the Node tools. Song files execute JavaScript and must be trusted.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function listSongs(dir) {
  return fs.readdirSync(dir).filter(name => name.endsWith('.js') && name !== 'catalog.js').sort();
}

function createSongLoader() {
  const context = vm.createContext({
    Math, Float32Array, Float64Array, Map, Promise, Number, Object, Array, String, Boolean, Error,
    setTimeout, clearTimeout, setInterval, clearInterval,
  });
  context.window = context;

  function runScript(file) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }

  runScript(path.join(__dirname, 'audio-engine.js'));
  runScript(path.join(__dirname, 'dsp-worklet.js'));
  const engine = context.AudioEngine;
  // The file in instruments/ that registers each preset and each meta instrument.
  const presetFiles = new Map();
  const registerPreset = engine.registerPreset;
  const registerInstrument = engine.registerInstrument;
  const instrumentsDir = path.join(__dirname, 'instruments');
  if (fs.existsSync(instrumentsDir)) {
    const instFiles = fs.readdirSync(instrumentsDir).filter(name => name.endsWith('.js')).sort();
    for (const instFile of instFiles) {
      engine.registerPreset = function (presetName, patchDef) {
        registerPreset(presetName, patchDef);
        presetFiles.set(presetName, instFile);
      };
      engine.registerInstrument = function (instrumentName, instrumentDef) {
        registerInstrument(instrumentName, instrumentDef);
        presetFiles.set(instrumentName, instFile);
      };
      runScript(path.join(instrumentsDir, instFile));
    }
  }
  engine.registerPreset = registerPreset;
  engine.registerInstrument = registerInstrument;

  // The definition that each song passed to registerSong, in the order of engine.SONGS. The engine keeps only the
  // resolved instruments, which do not name their presets.
  const definitions = [];
  const registerSong = engine.registerSong;
  engine.registerSong = function (songDef) {
    const registered = registerSong(songDef);
    definitions.push(songDef);
    return registered;
  };

  function load(file) {
    const before = engine.SONGS.length;
    runScript(file);
    if (engine.SONGS.length !== before + 1) {
      throw new Error('Expected ' + file + ' to register exactly one song.');
    }
    return engine.SONGS[before];
  }
  return { engine, load, definitions, presetFiles };
}

module.exports = { createSongLoader, listSongs };

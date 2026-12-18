'use strict';

// Shared by the Node tools. Song files execute JavaScript and must be trusted.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function listSongs(dir) {
  return fs.readdirSync(dir).filter(name => name.endsWith('.js') && name !== 'catalog.js').sort();
}

function createSongLoader() {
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

  const engineSource = fs.readFileSync(path.join(__dirname, 'audio-engine.js'), 'utf8');
  vm.runInContext(engineSource, context, { filename: 'audio-engine.js' });
  const workletSource = fs.readFileSync(path.join(__dirname, 'dsp-worklet.js'), 'utf8');
  vm.runInContext(workletSource, context, { filename: 'dsp-worklet.js' });
  const engine = sandbox.AudioEngine;
  // The file in instruments/ that registers each preset and each meta instrument.
  const presetFiles = new Map();
  const registerPreset = engine.registerPreset;
  const registerInstrument = engine.registerInstrument;
  const instrumentsDir = path.join(__dirname, 'instruments');
  if (fs.existsSync(instrumentsDir)) {
    const instFiles = fs.readdirSync(instrumentsDir).filter(function (name) { return name.endsWith('.js'); }).sort();
    for (let instIdx = 0; instIdx < instFiles.length; instIdx++) {
      const instFile = instFiles[instIdx];
      const instSource = fs.readFileSync(path.join(instrumentsDir, instFile), 'utf8');
      engine.registerPreset = function (presetName, patchDef) {
        registerPreset(presetName, patchDef);
        presetFiles.set(presetName, instFile);
      };
      engine.registerInstrument = function (instrumentName, instrumentDef) {
        registerInstrument(instrumentName, instrumentDef);
        presetFiles.set(instrumentName, instFile);
      };
      vm.runInContext(instSource, context, { filename: 'instruments/' + instFile });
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
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    if (engine.SONGS.length !== before + 1) {
      throw new Error('Expected ' + file + ' to register exactly one song.');
    }
    return engine.SONGS[before];
  }
  return { engine, load, definitions, presetFiles };
}

module.exports = { createSongLoader, listSongs };

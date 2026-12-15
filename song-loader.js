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
  const instrumentsDir = path.join(__dirname, 'instruments');
  if (fs.existsSync(instrumentsDir)) {
    const instFiles = fs.readdirSync(instrumentsDir).filter(function (name) { return name.endsWith('.js'); }).sort();
    for (let instIdx = 0; instIdx < instFiles.length; instIdx++) {
      const instFile = instFiles[instIdx];
      const instSource = fs.readFileSync(path.join(instrumentsDir, instFile), 'utf8');
      vm.runInContext(instSource, context, { filename: 'instruments/' + instFile });
    }
  }

  const engine = sandbox.AudioEngine;
  function load(file) {
    const before = engine.SONGS.length;
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
    if (engine.SONGS.length !== before + 1) {
      throw new Error('Expected ' + file + ' to register exactly one song.');
    }
    return engine.SONGS[before];
  }
  return { engine, load };
}

module.exports = { createSongLoader, listSongs };

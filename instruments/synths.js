(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/synths.js.');
  }

  engine.registerPreset('supersaw', {
    description: 'Three detuned sawtooth voices.',
    source: { type: 'osc', wave: 'sawtooth', detuneCents: [-13, 0, 13] },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2800, qFactor: 1.3 }],
    env: { attack: 0.02, holdRatio: 0.75, sustainRatio: 0.85, release: 0.08 },
    bus: 'pump',
  });

  engine.registerPreset('square-wave', {
    description: 'Filtered square wave.',
    source: { type: 'osc', wave: 'square' },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 5600, freqEnd: 2520 }],
    env: { attack: 0.012, holdRatio: 0.72, sustainRatio: 0.85, release: 0.04 },
    bus: 'delay',
  });

  engine.registerPreset('triangle-wave', {
    description: 'Filtered triangle wave.',
    source: { type: 'osc', wave: 'triangle' },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2600, freqEnd: 1170 }],
    env: { attack: 0.012, holdRatio: 0.72, sustainRatio: 0.85, release: 0.04 },
    bus: 'delay',
  });

  engine.registerPreset('noise-riser', {
    description: 'Rising band-passed noise for a build or a swell.',
    isSoundEffect: true,
    source: { type: 'noise', loop: true },
    chain: [{ type: 'filter', filterType: 'bandpass', freq: 320, freqEnd: 3400, qFactor: 2.2 }],
    env: { attack: 3.2, holdRatio: 0, release: 0.1 },
    bus: 'wet',
  });

  engine.registerPreset('whistle', {
    description: 'Triangle-wave whistle with vibrato.',
    source: { type: 'osc', wave: 'triangle' },
    vib: { rate: 5.5, startDepth: 0.5, depthRatio: 0.006, ramp: 0.14 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2000 }],
    env: { attack: 0.035, holdRatio: 0.72, sustainRatio: 0.85, release: 0.08 },
    bus: 'delay',
  });

  engine.registerPreset('string-pad', {
    description: 'Two detuned string voices.',
    source: {
      type: 'periodic',
      detuneCents: [-14, 1],
      mainMix: 0.52,
      harmonics: [0, 0.72, 0.31, 0.19, -0.13, 0.09, 0.06, -0.042, 0.025, 0.02],
    },
    vib: { rate: 4.1, depthRatio: 0.0019, ramp: 0.35 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1950, qFactor: -2 }],
    env: { attack: 0.17, holdRatio: 0.91, release: 0.45, sustainRatio: 0.79 },
  });

  engine.registerPreset('reed-pad', {
    description: 'Two detuned reed voices with a slow pitch drift.',
    source: {
      type: 'periodic',
      harmonics: [0, 0.77, 0.71, -0.31, 0.22, 0.25, 0.25, 0.12, -0.071, 0.064, 0.07, 0.04, 0.05],
      detuneCents: [-15, -3],
      mainMix: 0.56,
    },
    vib: { rate: 0.86, depthRatio: 0.0031, ramp: 0.57 },
    chain: [
      { type: 'filter', filterType: 'lowpass', freq: 1390, qFactor: -1 },
      { type: 'filter', filterType: 'peaking', freq: 487, qFactor: 2.8, gainDb: 2 },
    ],
    env: { attack: 0.092, holdRatio: 0.988, release: 0.31, sustainRatio: 1 },
  });

  engine.registerPreset('glass-pad', {
    description: 'Slow, soft pad of two detuned voices.',
    source: {
      type: 'periodic',
      harmonics: [0, 0.7, 0.32, 0.15, -0.12, 0.08, 0.04, -0.04, 0.03],
      detuneCents: [-10, -3],
      mainMix: 0.54,
    },
    vib: { rate: 0.57, depthRatio: 0.0027, ramp: 0.71 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1660, qFactor: -2 }],
    env: { attack: 0.28, holdRatio: 0.986, release: 0.43, sustainRatio: 1 },
  });

  engine.registerPreset('soft-horn', {
    description: 'One soft horn. The second harmonic carries the line above chords.',
    source: { type: 'periodic', harmonics: [0, 0.76, 0.91, 0.41, 0.19, 0.082, 0.042, 0.021, 0.008] },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 1460, qFactor: 0.85 },
      gain: 0.18,
      endGain: 0.016,
      decay: 0.108,
    },
    vib: { rate: 5.08, depthRatio: 0.0024, ramp: 0.54 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 125, qFactor: -2 },
      { type: 'filter', filterType: 'lowpass', freq: 2150, qFactor: -3 },
    ],
    env: { attack: 0.046, holdRatio: 0.84, release: 0.19, sustainRatio: 0.82 },
    bus: 'wet',
  });

  engine.registerPreset('fm-horn', {
    description: 'Bright horn made with frequency modulation.',
    source: { type: 'fm', modRatio: 1, modIndexPeak: 3.2, modDecay: 0.22 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2800 }],
    env: { attack: 0.018, holdRatio: 0.72, sustainRatio: 0.85, release: 0.06 },
    bus: 'delay',
  });
}(typeof window !== 'undefined' ? window : globalThis));

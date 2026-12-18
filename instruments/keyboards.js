(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/keyboards.js.');
  }

  engine.registerPreset('electric-piano', {
    description: 'Electric piano made with frequency modulation.',
    source: { type: 'fm', modRatio: 1.5, modIndexPeak: 1.4, modDecay: 0.45 },
    env: { attack: 0.012, holdRatio: 0.7, sustainRatio: 0.8, release: 0.08 },
    bus: 'wet',
  });

  engine.registerPreset('soft-electric-piano', {
    description: 'Softer electric piano with rolled-off lows and highs.',
    source: { type: 'fm', modRatio: 1.5, modIndexPeak: 1.2, modDecay: 0.45 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 220 },
      { type: 'filter', filterType: 'lowpass', freq: 2300, qFactor: 0.7 },
    ],
    env: { attack: 0.01, holdRatio: 0.75, sustainRatio: 0.84, release: 0.16 },
    bus: 'wet',
    busGain: 0.55,
  });

  engine.registerPreset('muted-keys', {
    description: 'Short muted keys with a key click.',
    source: { type: 'fm', modRatio: 2.006, modIndexPeak: 0.75, modDecay: 0.094 },
    layer: { type: 'tone', wave: 'sine', startHz: 2070, endHz: 1060, gain: 0.08, decay: 0.031 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 3100, qFactor: -2 }],
    env: { attack: 0.007, holdRatio: 0.49, release: 0.23, sustainRatio: 0.73 },
  });

  engine.registerPreset('fm-chime', {
    description: 'Soft keyboard chime.',
    source: { type: 'fm', modRatio: 2.994, modIndexPeak: 1.32, modDecay: 0.155 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 290, qFactor: -2 },
      { type: 'filter', filterType: 'lowpass', freq: 3750, qFactor: -2 },
    ],
    env: { attack: 0.003, holdRatio: 0.24, release: 0.42, sustainRatio: 0.81 },
    bus: 'delay',
  });

  engine.registerPreset('plain-organ', {
    description: 'Low-passed organ without a rotating speaker.',
    source: { type: 'periodic', harmonics: [0, 1, 0.85, 0.65, 0.35, 0, 0.22, 0, 0.14] },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2100 }],
    env: { attack: 0.006, holdRatio: 0.65, sustainRatio: 0.85, release: 0.04 },
    bus: 'wet',
  });

  engine.registerPreset('tonewheel-organ', {
    description: 'Tonewheel organ through a rotating speaker.',
    source: {
      type: 'periodic',
      harmonics: [0, 1, 0.9, 0.72, 0.34, 0, 0.18, 0, 0.08],
      detuneCents: [-3.5, 3.5],
      mainMix: 0.5,
    },
    vib: { rate: 5.4, startDepth: 0.12, depthRatio: 0.004, ramp: 0.25 },
    trem: { rate: 5.4, depth: 0.12, ramp: 0.22 },
    chain: [
      { type: 'shaper', drive: 1.8, curve: 'softClip' },
      { type: 'filter', filterType: 'highpass', freq: 180 },
      { type: 'filter', filterType: 'lowpass', freq: 2100, qFactor: 0.7 },
    ],
    env: { attack: 0.045, holdRatio: 0.88, sustainRatio: 0.94, release: 0.14 },
    bus: 'wet',
    busGain: 0.32,
  });
}(typeof window !== 'undefined' ? window : globalThis));

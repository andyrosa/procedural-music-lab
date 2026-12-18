(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/synth-drums.js.');
  }

  engine.registerPreset('synth-kick', {
    description: 'Sine kick with a fast pitch drop and no click.',
    source: { type: 'osc', wave: 'sine', startHz: 150, endHz: 46, pitchDecay: 0.06 },
    env: { attack: 0.003, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.2,
    bus: 'dry',
  });

  engine.registerPreset('punch-kick', {
    description: 'Sine kick with a fast drop, a beater noise, and the resonance of the drumhead.',
    source: { type: 'osc', wave: 'sine', startHz: 146, endHz: 49, pitchDecay: 0.041 },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 2350, qFactor: 1.1 },
      gain: 0.54,
      endGain: 0.003,
      decay: 0.065,
    },
    env: { attack: 0.004, holdRatio: 0.6, release: 0.046, sustainRatio: 0.78 },
    bus: 'dry',
    parts: [
      {
        patch: {
          source: {
            type: 'modal',
            startHz: 1000,
            exciterMix: 0.42,
            exciterSec: 0.009,
            exciterBright: 0.61,
            modes: [
              { ratio: 0.132, gain: 0.45, decay: 0.026 },
              { ratio: 0.197, gain: 0.23, decay: 0.065 },
              { ratio: 0.334, gain: 0.12, decay: 0.041 },
              { ratio: 0.514, gain: 0.09, decay: 0.027 },
              { ratio: 0.926, gain: 0.056, decay: 0.031 },
              { ratio: 1.82, gain: 0.053, decay: 0.033 },
            ],
          },
          env: { attack: 0.001, holdRatio: 0.85, release: 0.065, sustainRatio: 1 },
          bus: 'wet',
        },
        pan: -0.06,
        gain: 1.3564,
        durSec: 0.125,
        delaySec: 0,
      },
    ],
  });

  engine.registerPreset('synth-snare', {
    description: 'High-passed noise over a short triangle-wave drop.',
    source: { type: 'noise', gain: 0.85 },
    layer: { type: 'tone', wave: 'triangle', startHz: 200, endHz: 120, gain: 0.5, decay: 0.07, bypassChain: true },
    chain: [{ type: 'filter', filterType: 'highpass', freq: 1800 }],
    env: { attack: 0.002, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.15,
    bus: 'wet',
  });

  engine.registerPreset('pitched-tom', {
    description: 'Sine tom that follows the note, with a second drumhead mode and a stick noise.',
    source: {
      type: 'osc',
      wave: 'sine',
      pitchStartMult: 1.43,
      pitchDecay: 0.043,
      bodyWave: 'sine',
      bodyRatio: 1.59,
      bodyMix: 0.32,
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 1660, qFactor: 1.4 },
      gain: 0.63,
      endGain: 0.002,
      decay: 0.058,
    },
    env: { attack: 0.002, holdRatio: 0.18, release: 0.315, sustainRatio: 0.76 },
  });

  engine.registerPreset('closed-hat', {
    description: 'Short band-passed cluster of six metal partials.',
    source: { type: 'metal', ratios: [263, 400, 421, 474, 587, 845], multiplier: 1, clusterGain: 1 },
    chain: [
      { type: 'filter', filterType: 'bandpass', freq: 8500, qFactor: 1.1 },
      { type: 'filter', filterType: 'highpass', freq: 6800 },
    ],
    env: { attack: 0.002, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.045,
    bus: 'dry',
  });

  engine.registerPreset('open-hat', {
    description: 'The closed-hat cluster with a longer decay.',
    source: { type: 'metal', ratios: [263, 400, 421, 474, 587, 845], multiplier: 1, clusterGain: 1 },
    chain: [
      { type: 'filter', filterType: 'bandpass', freq: 8500, qFactor: 1.1 },
      { type: 'filter', filterType: 'highpass', freq: 6800 },
    ],
    env: { attack: 0.002, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.14,
    bus: 'wet',
  });

  engine.registerPreset('metal-ride', {
    description: 'Band-passed cluster of six metal partials with a long ring.',
    source: { type: 'metal', ratios: [263, 400, 421, 474, 587, 845], multiplier: 6.4, clusterGain: 0.12 },
    chain: [
      { type: 'filter', filterType: 'bandpass', freq: 4600, qFactor: 1.3 },
      { type: 'filter', filterType: 'highpass', freq: 2700 },
    ],
    env: { attack: 0.003, holdRatio: 0, release: 0.015 },
    defaultDurSec: 0.32,
    bus: 'wet',
  });

  engine.registerPreset('noise-crash', {
    description: 'High-passed noise crash.',
    source: { type: 'noise', loop: true },
    chain: [{ type: 'filter', filterType: 'highpass', freq: 4500 }],
    env: { attack: 0.004, holdRatio: 0, release: 0.02 },
    defaultDurSec: 1.35,
    bus: 'wet',
  });

  engine.registerPreset('long-crash', {
    description: 'Darker and longer high-passed noise crash.',
    source: { type: 'noise', loop: true },
    chain: [{ type: 'filter', filterType: 'highpass', freq: 3800 }],
    env: { attack: 0.005, holdRatio: 0, release: 0.03 },
    defaultDurSec: 1.8,
    bus: 'wet',
  });

  engine.registerPreset('metal-crash', {
    description: 'Nine metal partials under bright noise.',
    source: {
      type: 'metal',
      ratios: [2, 2.717, 3.12, 4.113, 5.33, 6.91, 7.42, 8.52, 10.44],
      multiplier: 418,
      clusterGain: 0.094,
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'highpass', freq: 4960, qFactor: -1 },
      gain: 0.82,
      endGain: 0.064,
      decay: 0.95,
    },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 3190, qFactor: -1 },
      { type: 'filter', filterType: 'lowpass', freq: 13300, qFactor: -2 },
    ],
    env: { attack: 0.004, holdRatio: 0.047, release: 1.59, sustainRatio: 0.9 },
  });

  engine.registerPreset('clap', {
    description: 'Band-passed noise clap.',
    source: { type: 'noise' },
    chain: [{ type: 'filter', filterType: 'bandpass', freq: 1700, qFactor: 1.2 }],
    env: { attack: 0.004, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.14,
    bus: 'wet',
  });
}(typeof window !== 'undefined' ? window : globalThis));

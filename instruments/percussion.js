(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/percussion.js.');
  }

  engine.registerPreset('shaker', {
    description: 'Short band-passed noise shaker.',
    source: { type: 'noise' },
    chain: [{ type: 'filter', filterType: 'bandpass', freq: 6500, qFactor: 1.8 }],
    env: { attack: 0.004, holdRatio: 0, release: 0.01 },
    defaultDurSec: 0.045,
    bus: 'wet',
  });

  engine.registerPreset('soft-shaker', {
    description: 'Softer, lower shaker with a slow attack.',
    source: { type: 'noise', gain: 0.72 },
    chain: [
      { type: 'filter', filterType: 'bandpass', freq: 5400, qFactor: 1.4 },
      { type: 'filter', filterType: 'highpass', freq: 3400 },
    ],
    env: { attack: 0.012, holdRatio: 0.12, sustainRatio: 0.35, release: 0.018 },
    defaultDurSec: 0.05,
    bus: 'dry',
  });

  engine.registerPreset('loose-shaker', {
    description: 'Bright shaker whose beads settle after the stroke.',
    source: { type: 'noise' },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 6000, qFactor: 0.65 },
      gain: 0.29,
      endGain: 0.014,
      decay: 0.061,
    },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 6400, qFactor: -2 },
      { type: 'filter', filterType: 'peaking', freq: 10700, qFactor: 2.3, gainDb: 3 },
      { type: 'filter', filterType: 'lowpass', freq: 14100, qFactor: -2 },
    ],
    env: { attack: 0.009, holdRatio: 0.18, sustainRatio: 0.31, release: 0.25 },
    busGain: 0.29,
  });

  engine.registerPreset('surdo', {
    description: 'Low Brazilian bass drum.',
    source: {
      type: 'modal',
      startHz: 62,
      pitchDrop: 0.42,
      pitchDropSec: 0.08,
      exciterSec: 0.011,
      exciterMix: 0.34,
      exciterBright: 0.26,
      modes: [
        { ratio: 1, gain: 1, decay: 0.28 },
        { ratio: 1.59, gain: 0.44, decay: 0.14 },
        { ratio: 2.14, gain: 0.24, decay: 0.09 },
        { ratio: 2.3, gain: 0.18, decay: 0.07 },
        { ratio: 2.65, gain: 0.11, decay: 0.05 },
      ],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 420, qFactor: 0.8 }],
    env: { attack: 0.002, holdRatio: 0.65, sustainRatio: 0.9, release: 0.08 },
    defaultDurSec: 0.34,
    bus: 'dry',
  });

  engine.registerPreset('talking-drum', {
    description: 'Band-passed hourglass drum with a deep pitch drop.',
    source: {
      type: 'modal',
      startHz: 155,
      pitchDrop: 0.58,
      pitchDropSec: 0.09,
      exciterSec: 0.009,
      exciterMix: 0.38,
      exciterBright: 0.38,
      modes: [
        { ratio: 1, gain: 1, decay: 0.19 },
        { ratio: 1.58, gain: 0.46, decay: 0.1 },
        { ratio: 2.13, gain: 0.24, decay: 0.06 },
        { ratio: 2.65, gain: 0.14, decay: 0.04 },
      ],
    },
    chain: [{ type: 'filter', filterType: 'bandpass', freq: 340, qFactor: 1.1 }],
    env: { attack: 0.002, holdRatio: 0.6, sustainRatio: 0.85, release: 0.06 },
    defaultDurSec: 0.22,
    bus: 'wet',
  });

  engine.registerPreset('frame-drum', {
    description: 'Frame drum struck near the rim.',
    source: {
      type: 'modal',
      startHz: 178,
      pitchDrop: 0.26,
      pitchDropSec: 0.05,
      exciterSec: 0.007,
      exciterMix: 0.48,
      exciterBright: 0.62,
      modes: [
        { ratio: 1, gain: 0.95, decay: 0.15 },
        { ratio: 1.59, gain: 0.55, decay: 0.11 },
        { ratio: 2.29, gain: 0.34, decay: 0.07 },
        { ratio: 2.92, gain: 0.2, decay: 0.05 },
      ],
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 2400, qFactor: 1.2 },
      gain: 0.34,
      endGain: 0.015,
      decay: 0.12,
    },
    env: { attack: 0.002, holdRatio: 0.55, sustainRatio: 0.8, release: 0.05 },
    defaultDurSec: 0.2,
    bus: 'wet',
  });

  engine.registerPreset('wood-block', {
    description: 'Short hollow wood block.',
    source: {
      type: 'modal',
      startHz: 680,
      exciterSec: 0.004,
      exciterMix: 0.42,
      exciterBright: 0.55,
      modes: [
        { ratio: 1, gain: 1, decay: 0.055 },
        { ratio: 2.76, gain: 0.36, decay: 0.025 },
        { ratio: 4.18, gain: 0.16, decay: 0.014 },
      ],
    },
    env: { attack: 0.001, holdRatio: 0.5, sustainRatio: 0.8, release: 0.03 },
    defaultDurSec: 0.08,
    bus: 'wet',
  });

  engine.registerPreset('triangle-open', {
    description: 'Triangle left to ring. Closely spaced modes produce beating.',
    source: {
      type: 'modal',
      startHz: 1000,
      modes: [
        { ratio: 2.046, gain: 0.047, decay: 0.24 },
        { ratio: 3.885, gain: 0.38, decay: 0.139 },
        { ratio: 3.889, gain: 0.054, decay: 0.2 },
        { ratio: 6.715, gain: 0.245, decay: 0.315 },
        { ratio: 6.72, gain: -0.066, decay: 0.23 },
        { ratio: 8.385, gain: 0.19, decay: 0.36 },
        { ratio: 10.705, gain: 0.18, decay: 0.135 },
        { ratio: 10.722, gain: 0.048, decay: 0.04 },
        { ratio: 11.72, gain: 0.035, decay: 0.08 },
        { ratio: 13.695, gain: 0.032, decay: 0.1 },
        { ratio: 14.715, gain: 0.077, decay: 0.13 },
      ],
      exciterMix: 0.26,
      exciterSec: 0.012,
      exciterBright: 0.68,
    },
    env: { attack: 0.001, holdRatio: 0.92, sustainRatio: 1, release: 0.055 },
    busGain: 0.282,
  });

  engine.registerPreset('triangle-short', {
    description: 'Triangle stopped soon after the stroke.',
    source: {
      type: 'modal',
      startHz: 1000,
      modes: [
        { ratio: 2.046, gain: 0.052, decay: 0.14 },
        { ratio: 3.885, gain: 0.4, decay: 0.124 },
        { ratio: 3.889, gain: 0.054, decay: 0.16 },
        { ratio: 6.714, gain: 0.32, decay: 0.15 },
        { ratio: 6.718, gain: -0.11, decay: 0.18 },
        { ratio: 8.383, gain: 0.24, decay: 0.14 },
        { ratio: 10.703, gain: 0.22, decay: 0.11 },
        { ratio: 10.72, gain: 0.055, decay: 0.05 },
        { ratio: 11.718, gain: 0.033, decay: 0.09 },
        { ratio: 13.697, gain: 0.034, decay: 0.12 },
        { ratio: 14.718, gain: 0.086, decay: 0.15 },
      ],
      exciterMix: 0.24,
      exciterSec: 0.012,
      exciterBright: 0.68,
    },
    env: { attack: 0.001, holdRatio: 0.92, sustainRatio: 1, release: 0.055 },
    busGain: 0.279,
  });

  engine.registerPreset('triangle-muted', {
    description: 'Triangle held while struck.',
    source: {
      type: 'modal',
      startHz: 1000,
      modes: [
        { ratio: 2.046, gain: 0.04, decay: 0.055 },
        { ratio: 3.884, gain: 0.43, decay: 0.072 },
        { ratio: 6.714, gain: 0.31, decay: 0.083 },
        { ratio: 8.383, gain: 0.35, decay: 0.048 },
        { ratio: 10.707, gain: 0.31, decay: 0.052 },
        { ratio: 10.832, gain: 0.13, decay: 0.024 },
        { ratio: 14.711, gain: 0.18, decay: 0.041 },
      ],
      exciterMix: 0.32,
      exciterSec: 0.012,
      exciterBright: 0.68,
    },
    env: { attack: 0.001, holdRatio: 0.92, sustainRatio: 1, release: 0.055 },
    busGain: 0.295,
  });

  engine.registerPreset('agogo-high', {
    description: 'High bell of an agogo, at a fixed pitch.',
    source: {
      type: 'modal',
      startHz: 1000,
      modes: [
        { ratio: 0.448, gain: 0.044, decay: 0.095 },
        { ratio: 1.177, gain: 0.067, decay: 0.033 },
        { ratio: 1.597, gain: 0.17, decay: 0.163 },
        { ratio: 1.836, gain: 0.079, decay: 0.063 },
        { ratio: 3.032, gain: 0.62, decay: 0.175 },
        { ratio: 3.029, gain: 0.075, decay: 0.2 },
        { ratio: 5.241, gain: 0.076, decay: 0.152 },
        { ratio: 6.534, gain: 0.078, decay: 0.09 },
        { ratio: 8.003, gain: 0.054, decay: 0.073 },
        { ratio: 8.043, gain: 0.137, decay: 0.031 },
        { ratio: 8.341, gain: 0.29, decay: 0.052 },
        { ratio: 8.402, gain: 0.083, decay: 0.044 },
        { ratio: 9.958, gain: 0.082, decay: 0.051 },
        { ratio: 10.686, gain: 0.044, decay: 0.052 },
      ],
      exciterMix: 0.16,
      exciterSec: 0.012,
      exciterBright: 0.68,
    },
    env: { attack: 0.001, holdRatio: 0.92, sustainRatio: 1, release: 0.055 },
    busGain: 0.307,
  });

  engine.registerPreset('agogo-low', {
    description: 'Low bell of an agogo, at a fixed pitch.',
    source: {
      type: 'modal',
      startHz: 1000,
      modes: [
        { ratio: 0.56, gain: 0.313, decay: 0.33 },
        { ratio: 0.557, gain: 0.084, decay: 0.058 },
        { ratio: 0.975, gain: 0.098, decay: 0.053 },
        { ratio: 1.505, gain: 0.072, decay: 0.092 },
        { ratio: 2.674, gain: 0.13, decay: 0.12 },
        { ratio: 2.746, gain: 0.14, decay: 0.14 },
        { ratio: 4.23, gain: 0.328, decay: 0.139 },
        { ratio: 4.236, gain: 0.22, decay: 0.05 },
        { ratio: 5.677, gain: 0.091, decay: 0.055 },
        { ratio: 6.156, gain: 0.125, decay: 0.032 },
        { ratio: 6.501, gain: 0.204, decay: 0.147 },
        { ratio: 6.513, gain: 0.119, decay: 0.057 },
        { ratio: 7.098, gain: 0.067, decay: 0.083 },
        { ratio: 7.971, gain: 0.057, decay: 0.053 },
      ],
      exciterMix: 0.24,
      exciterSec: 0.012,
      exciterBright: 0.68,
    },
    env: { attack: 0.001, holdRatio: 0.92, sustainRatio: 1, release: 0.055 },
    busGain: 0.45,
  });

  engine.registerPreset('agogo-pitched', {
    description: 'Agogo bell that follows the note. The main resonance is split into three close modes.',
    source: {
      type: 'modal',
      exciterMix: 0.22,
      exciterSec: 0.007,
      exciterBright: 0.78,
      modes: [
        { ratio: 0.512, gain: 0.16, decay: 0.081 },
        { ratio: 1.022, gain: 0.43, decay: 0.116 },
        { ratio: 1.102, gain: 0.19, decay: 0.067 },
        { ratio: 1.181, gain: 0.26, decay: 0.09 },
        { ratio: 1.652, gain: 0.1, decay: 0.05 },
      ],
    },
    env: { attack: 0.002, holdRatio: 0.84, release: 0.081, sustainRatio: 1 },
    bus: 'delay',
  });

  engine.registerPreset('marimba', {
    description: 'Wooden bar with a tube resonance.',
    source: {
      type: 'modal',
      exciterSec: 0.006,
      exciterMix: 0.16,
      exciterBright: 0.32,
      modes: [
        { ratio: 1, gain: 1, decay: 0.42 },
        { ratio: 3.98, gain: 0.24, decay: 0.14 },
        { ratio: 9.2, gain: 0.07, decay: 0.05 },
      ],
    },
    chain: [
      { type: 'filter', filterType: 'peaking', freq: 280, qFactor: 1, gainDb: 2.5 },
      { type: 'filter', filterType: 'lowpass', freq: 3200, qFactor: 0.7 },
    ],
    env: { attack: 0.002, holdRatio: 0.78, sustainRatio: 0.9, release: 0.12 },
    bus: 'wet',
  });

  engine.registerPreset('church-bell', {
    description: 'Bell with a low hum, a beating pair at the strike pitch and a short minor third. The upper modes die away and leave an open octave.',
    source: {
      type: 'modal',
      exciterMix: 0.094,
      exciterSec: 0.014,
      modes: [
        { ratio: 0.5, gain: 0.36, decay: 1.34 },
        { ratio: 1, gain: 0.52, decay: 1.16 },
        { ratio: 1.004, gain: 0.26, decay: 0.91 },
        { ratio: 1.194, gain: 0.13, decay: 0.29 },
        { ratio: 1.504, gain: 0.14, decay: 0.54 },
        { ratio: 2.006, gain: 0.23, decay: 0.48 },
        { ratio: 2.663, gain: 0.094, decay: 0.19 },
        { ratio: 3.02, gain: 0.064, decay: 0.27 },
        { ratio: 4.17, gain: 0.045, decay: 0.11 },
        { ratio: 5.43, gain: 0.043, decay: 0.052 },
      ],
    },
    env: { attack: 0.004, holdRatio: 0.76, sustainRatio: 1, release: 0.74 },
    bus: 'delay',
    busGain: 0.98,
  });
}(typeof window !== 'undefined' ? window : globalThis));

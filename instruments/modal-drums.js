(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/modal-drums.js.');
  }

  engine.registerPreset('modal-kick', {
    description: 'Resonating drumhead kick with a pitch drop and a bright beater.',
    source: {
      type: 'modal',
      startHz: 50,
      pitchDrop: 1.15,
      pitchDropSec: 0.04,
      modes: [
        { ratio: 1, gain: 1, decay: 0.2 },
        { ratio: 1.62, gain: 0.32, decay: 0.075 },
        { ratio: 2.45, gain: 0.14, decay: 0.032 },
      ],
      exciterMix: 0.32,
      exciterSec: 0.01,
      exciterBright: 0.48,
    },
    env: { attack: 0.002, holdRatio: 0, release: 0.02 },
    defaultDurSec: 0.24,
    bus: 'dry',
  });

  engine.registerPreset('dub-kick', {
    description: 'Round, low-passed drumhead kick.',
    source: {
      type: 'modal',
      startHz: 54,
      pitchDrop: 0.65,
      pitchDropSec: 0.06,
      exciterSec: 0.009,
      exciterMix: 0.28,
      exciterBright: 0.3,
      modes: [
        { ratio: 1, gain: 1, decay: 0.22 },
        { ratio: 1.59, gain: 0.38, decay: 0.11 },
        { ratio: 2.14, gain: 0.2, decay: 0.07 },
        { ratio: 2.65, gain: 0.1, decay: 0.04 },
      ],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 320, qFactor: 0.8 }],
    env: { attack: 0.002, holdRatio: 0.6, sustainRatio: 0.9, release: 0.05 },
    defaultDurSec: 0.28,
    bus: 'dry',
  });

  engine.registerPreset('modal-snare', {
    description: 'Resonating drumhead with high-passed snare wires.',
    source: {
      type: 'modal',
      startHz: 180,
      pitchDrop: 0.2,
      pitchDropSec: 0.024,
      modes: [
        { ratio: 1, gain: 0.88, decay: 0.1 },
        { ratio: 1.59, gain: 0.5, decay: 0.07 },
        { ratio: 2.14, gain: 0.26, decay: 0.044 },
        { ratio: 2.76, gain: 0.14, decay: 0.028 },
      ],
      exciterMix: 0.3,
      exciterSec: 0.01,
      exciterBright: 0.68,
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'highpass', freq: 1700, qFactor: 0.9 },
      gain: 0.64,
      endGain: 0.015,
      decay: 0.15,
    },
    env: { attack: 0.002, holdRatio: 0, release: 0.02 },
    defaultDurSec: 0.2,
    bus: 'wet',
  });

  engine.registerPreset('dub-snare', {
    description: 'Drumhead snare with a dominant low mode.',
    source: {
      type: 'modal',
      startHz: 185,
      pitchDrop: 0.24,
      pitchDropSec: 0.05,
      exciterSec: 0.007,
      exciterMix: 0.44,
      exciterBright: 0.62,
      modes: [
        { ratio: 1, gain: 0.95, decay: 0.13 },
        { ratio: 1.59, gain: 0.52, decay: 0.09 },
        { ratio: 2.29, gain: 0.3, decay: 0.06 },
        { ratio: 2.92, gain: 0.18, decay: 0.04 },
      ],
    },
    layer: { type: 'noise', filter: { filterType: 'highpass', freq: 1850 }, gain: 0.55, endGain: 0.015, decay: 0.12 },
    env: { attack: 0.002, holdRatio: 0.5, sustainRatio: 0.8, release: 0.03 },
    defaultDurSec: 0.16,
    bus: 'wet',
  });

  engine.registerPreset('modal-tom', {
    description: 'Resonating drumhead tom.',
    source: {
      type: 'modal',
      startHz: 112,
      pitchDrop: 0.42,
      pitchDropSec: 0.05,
      modes: [
        { ratio: 1, gain: 1, decay: 0.24 },
        { ratio: 1.59, gain: 0.42, decay: 0.12 },
        { ratio: 2.14, gain: 0.18, decay: 0.065 },
      ],
      exciterMix: 0.24,
      exciterSec: 0.01,
      exciterBright: 0.5,
    },
    env: { attack: 0.002, holdRatio: 0, release: 0.02 },
    defaultDurSec: 0.24,
    bus: 'wet',
  });

  engine.registerPreset('dub-tom', {
    description: 'Deep, long drumhead tom.',
    source: {
      type: 'modal',
      startHz: 108,
      pitchDrop: 0.48,
      pitchDropSec: 0.11,
      exciterSec: 0.008,
      exciterMix: 0.34,
      exciterBright: 0.4,
      modes: [
        { ratio: 1, gain: 1, decay: 0.24 },
        { ratio: 1.58, gain: 0.46, decay: 0.13 },
        { ratio: 2.13, gain: 0.24, decay: 0.08 },
        { ratio: 2.65, gain: 0.12, decay: 0.05 },
      ],
    },
    env: { attack: 0.002, holdRatio: 0.6, sustainRatio: 0.88, release: 0.06 },
    defaultDurSec: 0.28,
    bus: 'delay',
  });

  engine.registerPreset('rim-click', {
    description: 'Short wooden rim click.',
    source: {
      type: 'modal',
      startHz: 760,
      exciterSec: 0.004,
      exciterMix: 0.46,
      exciterBright: 0.6,
      modes: [
        { ratio: 1, gain: 1, decay: 0.048 },
        { ratio: 2.76, gain: 0.38, decay: 0.022 },
        { ratio: 4.18, gain: 0.18, decay: 0.012 },
      ],
    },
    env: { attack: 0.001, holdRatio: 0.5, sustainRatio: 0.8, release: 0.02 },
    defaultDurSec: 0.07,
    bus: 'wet',
  });

  engine.registerPreset('modal-hat', {
    description: 'Ten metal modes under band-passed noise.',
    source: {
      type: 'modal',
      startHz: 1000,
      exciterMix: 0.44,
      exciterSec: 0.009,
      exciterBright: 0.61,
      modes: [
        { ratio: 2.405, gain: 0.09, decay: 0.024 },
        { ratio: 3.202, gain: 0.12, decay: 0.042 },
        { ratio: 3.45, gain: 0.17, decay: 0.05 },
        { ratio: 4.335, gain: 0.2, decay: 0.049 },
        { ratio: 4.831, gain: 0.28, decay: 0.056 },
        { ratio: 5.11, gain: 0.22, decay: 0.052 },
        { ratio: 6.173, gain: 0.38, decay: 0.056 },
        { ratio: 6.192, gain: 0.09, decay: 0.043 },
        { ratio: 7.498, gain: 0.16, decay: 0.049 },
        { ratio: 8.475, gain: 0.1, decay: 0.035 },
      ],
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 6250, qFactor: 0.85 },
      gain: 0.91,
      endGain: 0.045,
      decay: 0.126,
    },
    env: { attack: 0.001, holdRatio: 0.85, release: 0.065, sustainRatio: 1 },
  });

  engine.registerPreset('room-snare', {
    description: 'Snare made of its wires, its ringing shell, and the echo of a small room.',
    source: { type: 'noise' },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 590, qFactor: -1 },
      { type: 'filter', filterType: 'lowpass', freq: 4900, qFactor: -3 },
      { type: 'filter', filterType: 'peaking', freq: 2110, qFactor: 2.35, gainDb: 4 },
      { type: 'filter', filterType: 'peaking', freq: 3520, qFactor: 4, gainDb: 2 },
    ],
    env: { attack: 0.001, holdRatio: 0.67, release: 0.099, sustainRatio: 0.84 },
    parts: [
      {
        patch: {
          source: {
            type: 'modal',
            startHz: 1000,
            exciterMix: 0.26,
            exciterSec: 0.009,
            exciterBright: 0.61,
            modes: [
              { ratio: 0.202, gain: 0.33, decay: 0.108 },
              { ratio: 0.213, gain: 0.18, decay: 0.058 },
              { ratio: 0.343, gain: 0.16, decay: 0.055 },
              { ratio: 0.503, gain: 0.28, decay: 0.092 },
              { ratio: 0.657, gain: 0.17, decay: 0.081 },
              { ratio: 0.778, gain: 0.31, decay: 0.15 },
              { ratio: 0.791, gain: 0.17, decay: 0.119 },
              { ratio: 0.921, gain: 0.23, decay: 0.097 },
              { ratio: 1.092, gain: 0.21, decay: 0.079 },
              { ratio: 1.562, gain: 0.125, decay: 0.08 },
              { ratio: 2.08, gain: 0.23, decay: 0.064 },
              { ratio: 2.219, gain: 0.15, decay: 0.093 },
            ],
          },
          env: { attack: 0.001, holdRatio: 0.85, release: 0.065, sustainRatio: 1 },
        },
        pan: -0.11,
        gain: 0.989,
        durSec: 0.243,
        delaySec: 0,
      },
      {
        patch: {
          source: { type: 'noise' },
          chain: [
            { type: 'filter', filterType: 'bandpass', freq: 1730, qFactor: 0.62 },
            { type: 'filter', filterType: 'peaking', freq: 825, qFactor: 2.6, gainDb: 6 },
          ],
          env: { attack: 0.032, holdRatio: 0.4, release: 0.16, sustainRatio: 0.88 },
        },
        pan: -0.27,
        gain: 0.5385,
        durSec: 0.194,
        delaySec: 0.031,
      },
      {
        patch: {
          source: { type: 'noise' },
          chain: [
            { type: 'filter', filterType: 'bandpass', freq: 1730, qFactor: 0.62 },
            { type: 'filter', filterType: 'peaking', freq: 825, qFactor: 2.6, gainDb: 6 },
          ],
          env: { attack: 0.032, holdRatio: 0.4, release: 0.16, sustainRatio: 0.88 },
        },
        pan: -0.27,
        gain: 0.5429,
        durSec: 0.104,
        delaySec: 0.1551,
      },
      {
        patch: {
          source: {
            type: 'modal',
            startHz: 1000,
            exciterMix: 0.018,
            exciterSec: 0.009,
            exciterBright: 0.61,
            modes: [
              { ratio: 0.107, gain: 0.55, decay: 0.135 },
              { ratio: 0.118, gain: 0.4, decay: 0.124 },
              { ratio: 0.226, gain: 0.14, decay: 0.06 },
              { ratio: 0.333, gain: 0.1, decay: 0.077 },
            ],
          },
          env: { attack: 0.001, holdRatio: 0.85, release: 0.065, sustainRatio: 1 },
        },
        pan: 0.04,
        gain: 0.4681,
        durSec: 0.199,
        delaySec: 0.1531,
      },
    ],
  });
}(typeof window !== 'undefined' ? window : globalThis));

(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/synth-basses.js.');
  }

  engine.registerPreset('synth-bass', {
    description: 'Filtered sawtooth over a sine, with a fast filter sweep.',
    source: { type: 'osc', wave: 'sawtooth', mainMix: 0.55, bodyWave: 'sine', bodyMix: 0.65, bodyRatio: 1 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1150, freqEnd: 290, qFactor: 1.8 }],
    env: { attack: 0.006, holdRatio: 0.65, sustainRatio: 0.85, release: 0.04 },
    bus: 'dry',
  });

  engine.registerPreset('dark-synth-bass', {
    description: 'Filtered sawtooth over a sine, with a low cutoff.',
    source: { type: 'osc', wave: 'sawtooth', mainMix: 0.55, bodyWave: 'sine', bodyMix: 0.65, bodyRatio: 1 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 420, freqEnd: 140, qFactor: 1 }],
    env: { attack: 0.008, holdRatio: 0.65, sustainRatio: 0.85, release: 0.04 },
    bus: 'dry',
  });

  engine.registerPreset('sub-808', {
    description: 'Sine sub-bass with a pitch drop at the attack.',
    source: { type: 'osc', wave: 'sine', pitchStartMult: 2.1, pitchDecay: 0.035 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 190 }],
    env: { attack: 0.006, holdRatio: 0.45, sustainRatio: 0.85, release: 0.04 },
    bus: 'dry',
  });

  engine.registerPreset('pulse-bass', {
    description: 'Short bass with a strong octave and a noise attack.',
    source: {
      type: 'periodic',
      detuneCents: [-8],
      harmonics: [0, 0.36, 0.8, 0.65, 0.46, 0.22, 0.34, 0.07, 0.09, 0.055, 0.085, 0.04, 0.045],
    },
    layer: {
      type: 'noise',
      filter: { filterType: 'bandpass', freq: 1640, qFactor: 0.8 },
      gain: 0.19,
      endGain: 0.001,
      decay: 0.042,
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1140, qFactor: -2 }],
    env: { attack: 0.005, holdRatio: 0.44, release: 0.19, sustainRatio: 0.7 },
    bus: 'dry',
  });

  engine.registerPreset('octave-bass', {
    description: 'Two slightly detuned voices, to double a bass an octave higher.',
    source: {
      type: 'periodic',
      detuneCents: [-10, -3],
      mainMix: 0.64,
      harmonics: [0, 0.88, 0.39, 0.32, 0.045, 0.13, 0.048, 0.035],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 880, qFactor: -1 }],
    env: { attack: 0.026, holdRatio: 0.86, release: 0.22, sustainRatio: 0.89 },
    bus: 'dry',
  });

  engine.registerPreset('drone-bass-g', {
    description: 'Sustained bass led by its second harmonic, balanced for a low G.',
    source: {
      type: 'periodic',
      harmonics: [0, 0.045, 0.82, 0.23, 0.52, 0.12, 0.26, 0.12, 0.18, 0.06, 0.47, 0.04, 0.27, 0.04, 0.095, 0.13, 0.08],
      detuneCents: [-8],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1220, qFactor: -3 }],
    env: { attack: 0.019, holdRatio: 0.995, release: 0.27, sustainRatio: 1 },
    bus: 'dry',
  });

  engine.registerPreset('drone-bass-e-flat', {
    description: 'Sustained bass led by its second harmonic, balanced for a low E flat.',
    source: {
      type: 'periodic',
      harmonics: [0, 0.042, 0.78, 0.28, 0.61, 0.56, 0.26, 0.17, 0.18, 0.06, 0.23, 0.04, 0.15, 0.05, 0.07, 0.13, 0.056],
      detuneCents: [-8],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1220, qFactor: -3 }],
    env: { attack: 0.019, holdRatio: 0.995, release: 0.27, sustainRatio: 1 },
    bus: 'dry',
  });

  engine.registerPreset('drone-bass-c', {
    description: 'Sustained bass led by its second harmonic, balanced for a low C.',
    source: {
      type: 'periodic',
      harmonics: [0, 0.038, 0.81, 0.29, 0.29, 0.53, 0.34, 0.09, 0.24, 0.06, 0.31, 0.06, 0.17, 0.03, 0.07, 0.085, 0.04],
      detuneCents: [-8],
    },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 1220, qFactor: -3 }],
    env: { attack: 0.019, holdRatio: 0.995, release: 0.27, sustainRatio: 1 },
    bus: 'dry',
  });
}(typeof window !== 'undefined' ? window : globalThis));

(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/electric-bass.js.');
  }

  const model = {
    sourcePaperUrl: 'https://www.aes.org/e-lib/browse.cfm?elib=7902',
    sourcePaperLabel: 'Valimaki, Huopaniemi, Karjalainen & Janosy (1996)',
    bus: 'dry',
    pan: 0.0,
    busGain: 0.95,
  };

  engine.registerPreset('electric-bass', {
    ...model,
    description: 'Extended digital waveguide electric bass with dual-polarization strings, Thiran fractional-delay tuning, magnetic pickup comb filtering, and finger/pick/slap excitations.',
    source: { type: 'waveguideBass', style: 'finger', pluckPos: 0.24 },
    chain: [
      { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 3.5 },
      { type: 'filter', filterType: 'lowpass', freq: 2400, qFactor: 0.7 },
    ],
  });

  engine.registerPreset('electric-bass-pick', {
    ...model,
    description: 'The electric-bass waveguide played with a pick near the bridge.',
    source: { type: 'waveguideBass', style: 'pick', pluckPos: 0.14 },
    chain: [
      { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 2.5 },
      { type: 'filter', filterType: 'peaking', freq: 1100, qFactor: 1.1, gainDb: 3 },
      { type: 'filter', filterType: 'lowpass', freq: 3800, qFactor: 0.7 },
    ],
  });

  engine.registerPreset('electric-bass-slap', {
    ...model,
    description: 'The electric-bass waveguide slapped with the thumb.',
    source: { type: 'waveguideBass', style: 'slap', pluckPos: 0.28 },
    chain: [
      { type: 'filter', filterType: 'lowshelf', freq: 85, gainDb: 4 },
      { type: 'filter', filterType: 'peaking', freq: 480, qFactor: 1, gainDb: -4.5 },
      { type: 'filter', filterType: 'peaking', freq: 2600, qFactor: 1.2, gainDb: 5.5 },
      { type: 'filter', filterType: 'lowpass', freq: 6500, qFactor: 0.7 },
    ],
  });
}(typeof window !== 'undefined' ? window : globalThis));

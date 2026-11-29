(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/electric-bass.js.');
  }

  engine.registerPreset('electric-bass', {
    description: 'Extended digital waveguide electric bass with dual-polarization strings, Thiran fractional-delay tuning, magnetic pickup comb filtering, and finger/pick/slap excitations.',
    sourcePaperUrl: 'https://www.aes.org/e-lib/browse.cfm?elib=7902',
    sourcePaperLabel: 'Valimaki, Huopaniemi, Karjalainen & Janosy (1996)',
    source: {
      type: 'waveguideBass',
      style: 'finger',
      pluckPos: 0.24,
    },
    chain: [
      { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 3.5 },
      { type: 'filter', filterType: 'lowpass', freq: 2400, qFactor: 0.7 },
    ],
    bus: 'dry',
    pan: 0.0,
    busGain: 0.95,
  });
}(typeof window !== 'undefined' ? window : globalThis));

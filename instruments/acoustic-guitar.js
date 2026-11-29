(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/acoustic-guitar.js.');
  }

  engine.registerPreset('acoustic-guitar', {
    description: 'Extended digital waveguide acoustic guitar with dual-polarization strings, Thiran fractional-delay tuning, pluck-position comb filtering, and Helmholtz/spruce body convolution.',
    sourcePaperUrl: 'https://www.aes.org/e-lib/browse.cfm?elib=7902',
    sourcePaperLabel: 'Valimaki, Huopaniemi, Karjalainen & Janosy (1996)',
    source: {
      type: 'acousticGuitar',
      pluckPos: 0.19,
      bodyMix: 0.72,
    },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 72, qFactor: 0.7 },
    ],
    bus: 'wet',
    busGain: 0.95,
  });
}(typeof window !== 'undefined' ? window : globalThis));

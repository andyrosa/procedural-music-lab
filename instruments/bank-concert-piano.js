(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/bank-concert-piano.js.');
  }

  engine.registerPreset('bank-concert-piano', {
    description: 'Modal grand piano with bidirectional nonlinear felt hammer, 1/2/3-string unison tension, stiff-string inharmonicity, dual-polarization decay, quadratic phantom partials, and spruce soundboard convolution.',
    sourcePaperUrl: 'https://doi.org/10.1109/TASL.2010.2040524',
    sourcePaperLabel: 'Bank, Zambon & Fontana (2010)',
    source: {
      type: 'bankPiano',
      quality: 'high',
      soundboardMix: 0.65,
    },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 28, qFactor: 0.7 },
    ],
    bus: 'wet',
    busGain: 0.95,
  });
}(typeof window !== 'undefined' ? window : globalThis));

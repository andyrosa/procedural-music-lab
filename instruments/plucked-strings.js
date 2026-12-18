(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/plucked-strings.js.');
  }

  engine.registerPreset('banjo', {
    description: 'The acoustic guitar string picked at the bridge, over a small resonant body.',
    source: { type: 'acousticGuitar', pluckPos: 0.09, bodyMix: 0.25 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 200 },
      { type: 'filter', filterType: 'peaking', freq: 520, qFactor: 1.1, gainDb: 4 },
      { type: 'filter', filterType: 'peaking', freq: 2600, qFactor: 0.9, gainDb: 4 },
    ],
    bus: 'wet',
  });

  engine.registerPreset('kora', {
    description: 'The acoustic guitar string plucked near the middle, with two calabash body peaks.',
    source: { type: 'acousticGuitar', pluckPos: 0.32, bodyMix: 0.5 },
    chain: [
      { type: 'filter', filterType: 'peaking', freq: 240, qFactor: 1.2, gainDb: 3.5 },
      { type: 'filter', filterType: 'peaking', freq: 620, qFactor: 1.1, gainDb: 2.5 },
    ],
    bus: 'delay',
  });

  engine.registerPreset('pedal-steel', {
    description: 'The electric guitar string picked away from the bridge, for slides.',
    source: { type: 'electricLead', quality: 'high', pluckPos: 0.3, pickupPos: 0.14 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 3600, qFactor: -2 }],
    bus: 'delay',
  });
}(typeof window !== 'undefined' ? window : globalThis));

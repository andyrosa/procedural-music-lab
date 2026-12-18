(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerInstrument !== 'function') {
    throw new Error('AudioEngine.registerInstrument must load before instruments/electric-bass.js.');
  }

  // How the player sounds the string. Each style has its own place on the string and its own tone filters.
  const STYLES = {
    finger: {
      description: 'played with the fingers',
      pluckPos: 0.24,
      chain: [
        { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 3.5 },
        { type: 'filter', filterType: 'lowpass', freq: 2400, qFactor: 0.7 },
      ],
    },
    pick: {
      description: 'played with a pick near the bridge',
      pluckPos: 0.14,
      chain: [
        { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 2.5 },
        { type: 'filter', filterType: 'peaking', freq: 1100, qFactor: 1.1, gainDb: 3 },
        { type: 'filter', filterType: 'lowpass', freq: 3800, qFactor: 0.7 },
      ],
    },
    slap: {
      description: 'slapped with the thumb',
      pluckPos: 0.28,
      chain: [
        { type: 'filter', filterType: 'lowshelf', freq: 85, gainDb: 4 },
        { type: 'filter', filterType: 'peaking', freq: 480, qFactor: 1, gainDb: -4.5 },
        { type: 'filter', filterType: 'peaking', freq: 2600, qFactor: 1.2, gainDb: 5.5 },
        { type: 'filter', filterType: 'lowpass', freq: 6500, qFactor: 0.7 },
      ],
    },
  };

  engine.registerInstrument('electric-bass', {
    settings: { style: 'finger' },
    build: function (settings) {
      if (!Object.hasOwn(STYLES, settings.style)) {
        throw new Error('electric-bass style must be one of ' + Object.keys(STYLES).join(', ') + ': ' + String(settings.style));
      }
      const style = STYLES[settings.style];
      return {
        description: 'Extended digital waveguide electric bass with dual-polarization strings, Thiran fractional-delay tuning, and magnetic pickup comb filtering, ' + style.description + '.',
        sourcePaperUrl: 'https://www.aes.org/e-lib/browse.cfm?elib=7902',
        sourcePaperLabel: 'Valimaki, Huopaniemi, Karjalainen & Janosy (1996)',
        source: { type: 'waveguideBass', style: settings.style, pluckPos: style.pluckPos },
        chain: style.chain,
        bus: 'dry',
        pan: 0.0,
        busGain: 0.95,
      };
    },
  });

  engine.registerPreset('electric-bass-pick', { base: 'electric-bass', style: 'pick' });
  engine.registerPreset('electric-bass-slap', { base: 'electric-bass', style: 'slap' });
}(typeof window !== 'undefined' ? window : globalThis));

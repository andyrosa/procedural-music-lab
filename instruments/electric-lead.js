(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerInstrument !== 'function') {
    throw new Error('AudioEngine.registerInstrument must load before instruments/electric-lead.js.');
  }

  // We calibrated the clean guitar tone against the FreePats FSBS Electric Guitar
  // Direct bridge pickup recording (D5_s6_01.wav, CC0) using guitar-compare/.
  // https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html
  const pickupShelf = { type: 'filter', filterType: 'highshelf', freq: 3400, gainDb: -6 };

  // A drive stage that all strings of a chord share, with its band limited, and then the cabinet response, which
  // rolls off the top above the upper midrange peak.
  function overdriven(drive) {
    return [
      pickupShelf,
      { type: 'filter', filterType: 'highpass', freq: 144, qFactor: -2 },
      { type: 'filter', filterType: 'peaking', freq: 2250, qFactor: 1.1, gainDb: 2.4 },
      { type: 'shaper', curve: 'overdrive', drive: drive },
      { type: 'filter', filterType: 'highpass', freq: 125, qFactor: -1 },
      { type: 'filter', filterType: 'peaking', freq: 820, qFactor: 1, gainDb: -2.4 },
      { type: 'filter', filterType: 'peaking', freq: 1780, qFactor: 1.6, gainDb: 3.4 },
      { type: 'filter', filterType: 'lowpass', freq: 3840, qFactor: -2 },
      { type: 'filter', filterType: 'lowpass', freq: 4880, qFactor: -2 },
    ];
  }

  // What follows the pickup. Each amplifier has its own busGain, because the amplifiers differ in output level.
  const AMPS = {
    direct: {
      description: 'plugged into the mixing desk without an amplifier',
      chain: [pickupShelf],
      busGain: .9,
    },
    // A cleaner, less bass-heavy voicing leaves room for simultaneous
    // strings and for the bass instrument under a strummed chord.
    clean: {
      description: 'through a clean amplifier with a low-mid cut and a rolled-off cabinet',
      chain: [
        pickupShelf,
        { type: 'filter', filterType: 'highpass', freq: 95, qFactor: -2 },
        { type: 'filter', filterType: 'peaking', freq: 320, qFactor: .8, gainDb: -3 },
        { type: 'filter', filterType: 'lowpass', freq: 4600, qFactor: -2 },
      ],
      busGain: .55,
    },
    crunch: {
      description: 'through a lightly overdriven amplifier and a filtered cabinet',
      chain: overdriven(1.5),
      busGain: .13,
    },
    lead: {
      description: 'through an overdriven amplifier and a filtered cabinet',
      chain: overdriven(7.5),
      busGain: .074,
    },
    warm: {
      description: 'through a dark clean amplifier',
      chain: [{ type: 'filter', filterType: 'lowpass', freq: 3600, qFactor: -2 }],
      busGain: 1,
    },
  };

  function requireNumber(name, value, lowest, highest) {
    if (typeof value !== 'number' || !(value >= lowest && value <= highest)) {
      throw new Error('electric-guitar ' + name + ' must be a number from ' + lowest + ' to ' + highest + ': ' + String(value));
    }
  }

  engine.registerInstrument('electric-guitar', {
    settings: { pluckPos: .445, pickupPos: .098, mute: 0, amp: 'direct' },
    build: function (settings) {
      if (!Object.hasOwn(AMPS, settings.amp)) {
        throw new Error('electric-guitar amp must be one of ' + Object.keys(AMPS).join(', ') + ': ' + String(settings.amp));
      }
      requireNumber('pluckPos', settings.pluckPos, 0, 1);
      requireNumber('pickupPos', settings.pickupPos, 0, 1);
      requireNumber('mute', settings.mute, 0, 1);
      const amp = AMPS[settings.amp];
      return {
        description: 'Two-polarization steel-string waveguide with a pick pulse and a magnetic pickup, ' + amp.description + '.',
        sourcePaperUrl: 'https://doi.org/10.1162/COMJ_a_00066',
        sourcePaperLabel: 'Lindroos, Penttinen & Välimäki (2011)',
        source: {
          type: 'electricLead', quality: 'high',
          pluckPos: settings.pluckPos, pickupPos: settings.pickupPos, mute: settings.mute,
        },
        chain: amp.chain,
        bus: 'wet', pan: 0, busGain: amp.busGain, defaultGain: .31,
      };
    },
  });

  engine.registerPreset('electric-lead-direct', { base: 'electric-guitar', bus: 'delay', pan: -.095 });
  engine.registerPreset('electric-rhythm', { base: 'electric-guitar', pluckPos: .26, amp: 'clean', pan: .22, defaultGain: .23 });
  engine.registerPreset('electric-lead', { base: 'electric-guitar', amp: 'lead', bus: 'delay', pan: -.095 });
}(typeof window !== 'undefined' ? window : globalThis));

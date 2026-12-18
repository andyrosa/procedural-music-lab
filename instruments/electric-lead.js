(function (rootScope) {
  'use strict';

  // We calibrated the clean guitar tone against the FreePats FSBS Electric Guitar
  // Direct bridge pickup recording (D5_s6_01.wav, CC0) using guitar-compare/.
  // https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html
  const pickupShelf = { type: 'filter', filterType: 'highshelf', freq: 3400, gainDb: -6 };
  const guitar = {
    sourcePaperUrl: 'https://doi.org/10.1162/COMJ_a_00066',
    sourcePaperLabel: 'Lindroos, Penttinen & Välimäki (2011)',
    source: { type: 'electricLead', quality: 'high', pluckPos: .445, pickupPos: .098 },
  };

  rootScope.AudioEngine.registerPreset('electric-lead-direct', {
    description: 'Two-polarization steel-string waveguide with a pick pulse and a magnetic pickup.',
    ...guitar,
    chain: [pickupShelf],
    bus: 'delay', pan: -.095, busGain: .9, defaultGain: .31,
  });

  // A cleaner, less bass-heavy voicing leaves room for simultaneous
  // strings and for the bass instrument under a strummed chord.
  rootScope.AudioEngine.registerPreset('electric-rhythm', {
    description: 'Clean electric rhythm guitar with a low-mid cut and a rolled-off cabinet response.',
    ...guitar,
    source: { ...guitar.source, pluckPos: .26 },
    chain: [
      pickupShelf,
      { type: 'filter', filterType: 'highpass', freq: 95, qFactor: -2 },
      { type: 'filter', filterType: 'peaking', freq: 320, qFactor: .8, gainDb: -3 },
      { type: 'filter', filterType: 'lowpass', freq: 4600, qFactor: -2 },
    ],
    bus: 'wet', pan: .22, busGain: .55, defaultGain: .23,
  });

  rootScope.AudioEngine.registerPreset('electric-lead', {
    description: 'Two-polarization steel-string waveguide with a pick pulse, dispersive magnetic pickup, overdriven amplifier and filtered cabinet.',
    ...guitar,
    chain: [
      pickupShelf,
      // Band-limited drive stage shared by the strings.
      { type: 'filter', filterType: 'highpass', freq: 144, qFactor: -2 },
      { type: 'filter', filterType: 'peaking', freq: 2250, qFactor: 1.1, gainDb: 2.4 },
      { type: 'shaper', curve: 'overdrive', drive: 7.5 },
      // Cabinet response. Roll off the top above the upper midrange peak.
      { type: 'filter', filterType: 'highpass', freq: 125, qFactor: -1 },
      { type: 'filter', filterType: 'peaking', freq: 820, qFactor: 1, gainDb: -2.4 },
      { type: 'filter', filterType: 'peaking', freq: 1780, qFactor: 1.6, gainDb: 3.4 },
      { type: 'filter', filterType: 'lowpass', freq: 3840, qFactor: -2 },
      { type: 'filter', filterType: 'lowpass', freq: 4880, qFactor: -2 },
    ],
    bus: 'delay', pan: -.095, busGain: .074, defaultGain: .31,
  });
}(typeof window !== 'undefined' ? window : globalThis));

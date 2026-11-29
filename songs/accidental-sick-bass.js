(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'accidental-sick-bass',
    title: 'Accidental Sick Bass',
    keyLabel: 'E minor',
    description: 'AudioWorklet slap-and-pop electric bass octave groove using the waveguide electric-bass preset',
    metrics: { engineHash: '37438414', songHash: '64f76fe1', integratedLufs: -10.6, maxMomentaryLufs: -9.2, spectrum: [58, 86, 92, 98, 100, 92, 88, 84, 75, 65, 56, 50, 40, 17, 8, 5, 1, 0, 0, 0, 1, 14, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    reverbSend: 0.12,
    delaySend: 0.0,
    instruments: {
      slapBass: {
        preset: 'electric-bass',
        source: { style: 'slap', pluckPos: 0.28 },
        chain: [
          { type: 'filter', filterType: 'lowshelf', freq: 85, gainDb: 4.0 },
          { type: 'filter', filterType: 'peaking', freq: 480, qFactor: 1.0, gainDb: -4.5 },
          { type: 'filter', filterType: 'peaking', freq: 2600, qFactor: 1.2, gainDb: 5.5 },
          { type: 'filter', filterType: 'lowpass', freq: 6500, qFactor: 0.7 },
        ],
      },
    },
    score: {
      bpm: 112,
      patterns: {
        slapGroove: {
          inst: 'slapBass',
          vel: 0.84,
          gate: 0.82,
          notes: 'E1:2@0.86 E2:2@0.92 G1:2@0.76 A1:2@0.82 E1:2@0.86 A2:2@0.95 G1:2@0.78 E1:2@0.82 | E1:2@0.86 E2:2@0.92 G1:2@0.78 G2:2@0.90 A1:2@0.82 B1:2@0.84 D2:2@0.88 E1:2@0.92',
        },
      },
      sections: [
        { name: 'Slap and Pop Groove', bars: 4, tracks: ['slapGroove'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'bank-concert-piano-smoke-test',
    title: 'Bank Concert Piano Smoke Test',
    keyLabel: 'C major',
    description: 'AudioWorklet modal grand piano across high (C8-C7), center (C5-C4), and low (C2-C1) octaves',
    metrics: { engineHash: '729b67b6', songHash: '7f0b06e6', integratedLufs: -21.8, maxMomentaryLufs: -17.3, spectrum: [71, 80, 84, 87, 92, 97, 99, 96, 99, 94, 98, 96, 98, 94, 100, 94, 97, 91, 81, 75, 78, 72, 54, 54, 49, 40, 23, 8, 0, 0, 0] },
    reverbSend: 0.34,
    delaySend: 0.0,
    instruments: {
      grandPiano: { preset: 'bank-concert-piano' },
    },
    score: {
      bpm: 120,
      patterns: {
        highOctave: {
          inst: 'grandPiano',
          vel: 0.40,
          gate: 0.92,
          notes: 'C8:4 B7:4 A7:4 G7:4 | F7:4 E7:4 D7:4 C7:4',
        },
        centerOctave: {
          inst: 'grandPiano',
          vel: 0.42,
          gate: 0.92,
          notes: 'C5:4 B4:4 A4:4 G4:4 | F4:4 E4:4 D4:4 C4:4',
        },
        lowOctave: {
          inst: 'grandPiano',
          vel: 0.46,
          gate: 0.95,
          notes: 'C2:4 B1:4 A1:4 G1:4 | F1:4 E1:4 D1:4 C1:4',
        },
      },
      sections: [
        { name: 'High Octave (C8-C7)', bars: 2, tracks: ['highOctave'] },
        { name: 'Center Octave (C5-C4)', bars: 2, tracks: ['centerOctave'] },
        { name: 'Low Octave (C2-C1)', bars: 2, tracks: ['lowOctave'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

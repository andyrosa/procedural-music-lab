(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'acoustic-guitar-smoke-test',
    title: 'Acoustic Guitar Smoke Test',
    keyLabel: 'C major',
    description: 'AudioWorklet acoustic guitar across open strings (E2-E4), a C3-C5 scale, and strummed chords',
    metrics: { engineHash: '729b67b6', songHash: '2900ca75', integratedLufs: -28.1, maxMomentaryLufs: -23.0, spectrum: [13, 19, 23, 28, 33, 50, 73, 85, 79, 84, 100, 76, 82, 91, 84, 80, 85, 83, 81, 79, 75, 75, 69, 64, 59, 58, 54, 47, 44, 42, 39] },
    reverbSend: 0.24,
    delaySend: 0.0,
    instruments: {
      guitar: { preset: 'acoustic-guitar' },
    },
    score: {
      bpm: 120,
      patterns: {
        openStrings: {
          inst: 'guitar',
          vel: 0.65,
          gate: 0.95,
          notes: 'E2:4 A2:4 D3:4 G3:4 | B3:4 E4:8 .4',
        },
        scaleC: {
          inst: 'guitar',
          vel: 0.62,
          gate: 0.92,
          notes: 'C3:2 D3:2 E3:2 F3:2 G3:2 A3:2 B3:2 C4:2 | D4:2 E4:2 F4:2 G4:2 A4:2 B4:2 C5:4',
        },
        chords: {
          inst: 'guitar',
          vel: 0.56,
          gate: 0.96,
          strum: 0.024,
          notes: '[C3,E3,G3,C4,E4]:16 | [G2,B2,D3,G3,B3,G4]:16 | [G2,C3,E3,G3,C4,E4]:16',
        },
      },
      sections: [
        { name: 'Open Strings (E2-E4)', bars: 2, tracks: ['openStrings'] },
        { name: 'Scale (C3-C5)', bars: 2, tracks: ['scaleC'] },
        { name: 'Strummed Chords', bars: 3, tracks: ['chords'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

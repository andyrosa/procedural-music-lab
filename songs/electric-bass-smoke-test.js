(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'electric-bass-smoke-test',
    title: 'Electric Bass Smoke Test',
    keyLabel: 'E major',
    description: 'AudioWorklet electric bass playing an E1-E2 major scale in fingerstyle, picked, and slap styles',
    metrics: { engineHash: '729b67b6', songHash: '21037abf', integratedLufs: -13.0, maxMomentaryLufs: -10.9, spectrum: [56, 80, 85, 95, 100, 98, 93, 85, 75, 71, 58, 54, 39, 24, 16, 11, 7, 4, 0, 0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    reverbSend: 0.12,
    delaySend: 0.0,
    instruments: {
      fingerBass: { preset: 'electric-bass' },
      pickBass: {
        preset: 'electric-bass',
        source: { style: 'pick', pluckPos: 0.14 },
        chain: [
          { type: 'filter', filterType: 'lowshelf', freq: 95, gainDb: 2.5 },
          { type: 'filter', filterType: 'peaking', freq: 1100, qFactor: 1.1, gainDb: 3.0 },
          { type: 'filter', filterType: 'lowpass', freq: 3800, qFactor: 0.7 },
        ],
      },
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
      bpm: 120,
      patterns: {
        fingerScale: {
          inst: 'fingerBass',
          vel: 0.74,
          gate: 0.94,
          notes: 'E1:4 F#1:4 G#1:4 A1:4 | B1:4 C#2:4 D#2:4 E2:4',
        },
        pickScale: {
          inst: 'pickBass',
          vel: 0.74,
          gate: 0.90,
          notes: 'E1:4 F#1:4 G#1:4 A1:4 | B1:4 C#2:4 D#2:4 E2:4',
        },
        slapScale: {
          inst: 'slapBass',
          vel: 0.84,
          gate: 0.86,
          notes: 'E1:4 F#1:4 G#1:4 A1:4 | B1:4 C#2:4 D#2:4 E2:4',
        },
      },
      sections: [
        { name: 'Fingerstyle (E1-E2)', bars: 2, tracks: ['fingerScale'] },
        { name: 'Picked (E1-E2)', bars: 2, tracks: ['pickScale'] },
        { name: 'Slap (E1-E2)', bars: 2, tracks: ['slapScale'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

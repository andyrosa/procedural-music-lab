(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'concert-piano',
    title: 'Concert Piano',
    style: 'Piano Soundcheck',
    keyLabel: 'C major',
    synthesisSummary: 'Modal concert grand piano with register-matched high (C8-C7), center (C5-C4), and low (C2-C1) string and hammer voicing',
    metrics: { engineHash: '22863c06', songHash: 'adb31b17', integratedLufs: -16.1, maxMomentaryLufs: -13.2, spectrum: [69, 80, 85, 87, 89, 94, 97, 99, 100, 97, 96, 95, 100, 94, 94, 84, 80, 80, 68, 66, 59, 68, 65, 58, 41, 36, 34, 15, 9, 0, 0] },
    reverbSend: 0.34,
    delaySend: 0.0,
    instruments: {
      pianoHigh: {
        source: {
          type: 'modal',
          exciterSec: 0.005,
          exciterMix: 0.36,
          exciterBright: 0.62,
          modes: [
            { ratio: 1.0, gain: 1.0, decay: 0.32 },
            { ratio: 2.012, gain: 0.36, decay: 0.16 },
            { ratio: 3.038, gain: 0.14, decay: 0.08 },
            { ratio: 4.08, gain: 0.05, decay: 0.04 },
          ],
        },
        chain: [
          { type: 'filter', filterType: 'peaking', freq: 3200, qFactor: 1.0, gainDb: 2.0 },
          { type: 'filter', filterType: 'lowpass', freq: 12000, qFactor: 0.7 },
        ],
        env: { attack: 0.002, holdRatio: 0.08, sustainRatio: 0.42, release: 0.28 },
        bus: 'wet',
        pan: 0.45,
        busGain: 0.72,
      },
      pianoCenter: {
        source: {
          type: 'modal',
          exciterSec: 0.007,
          exciterMix: 0.24,
          exciterBright: 0.42,
          modes: [
            { ratio: 1.0, gain: 0.92, decay: 1.15 },
            { ratio: 2.001, gain: 0.68, decay: 0.85 },
            { ratio: 3.004, gain: 0.42, decay: 0.58 },
            { ratio: 4.009, gain: 0.25, decay: 0.38 },
            { ratio: 5.016, gain: 0.15, decay: 0.25 },
            { ratio: 6.026, gain: 0.09, decay: 0.16 },
            { ratio: 7.038, gain: 0.04, decay: 0.10 },
            { ratio: 8.055, gain: 0.05, decay: 0.08 },
          ],
        },
        chain: [
          { type: 'filter', filterType: 'lowpass', freq: 4200, freqEnd: 1400, qFactor: 0.75 },
          { type: 'filter', filterType: 'peaking', freq: 320, qFactor: 0.9, gainDb: 1.8 },
        ],
        env: { attack: 0.003, holdRatio: 0.22, sustainRatio: 0.62, release: 0.45 },
        bus: 'wet',
        pan: 0.0,
        busGain: 0.82,
      },
      pianoLow: {
        source: {
          type: 'modal',
          exciterSec: 0.011,
          exciterMix: 0.28,
          exciterBright: 0.24,
          modes: [
            { ratio: 1.0, gain: 0.38, decay: 1.65 },
            { ratio: 2.001, gain: 0.82, decay: 1.45 },
            { ratio: 3.003, gain: 0.95, decay: 1.25 },
            { ratio: 4.007, gain: 0.78, decay: 1.02 },
            { ratio: 5.013, gain: 0.60, decay: 0.82 },
            { ratio: 6.021, gain: 0.44, decay: 0.64 },
            { ratio: 7.032, gain: 0.16, decay: 0.48 },
            { ratio: 8.046, gain: 0.32, decay: 0.40 },
            { ratio: 9.062, gain: 0.22, decay: 0.30 },
            { ratio: 10.08, gain: 0.15, decay: 0.22 },
            { ratio: 11.10, gain: 0.10, decay: 0.16 },
            { ratio: 12.13, gain: 0.07, decay: 0.12 },
          ],
        },
        chain: [
          { type: 'filter', filterType: 'highpass', freq: 30, qFactor: 0.7 },
          { type: 'filter', filterType: 'lowpass', freq: 1600, freqEnd: 480, qFactor: 0.75 },
          { type: 'filter', filterType: 'peaking', freq: 180, qFactor: 0.9, gainDb: 2.5 },
        ],
        env: { attack: 0.004, holdRatio: 0.35, sustainRatio: 0.72, release: 0.55 },
        bus: 'wet',
        pan: -0.45,
        busGain: 0.92,
      },
    },
    score: {
      bpm: 120,
      patterns: {
        highOctave: {
          inst: 'pianoHigh',
          vel: 0.40,
          gate: 0.92,
          notes: 'C8:4 B7:4 A7:4 G7:4 | F7:4 E7:4 D7:4 C7:4',
        },
        centerOctave: {
          inst: 'pianoCenter',
          vel: 0.42,
          gate: 0.92,
          notes: 'C5:4 B4:4 A4:4 G4:4 | F4:4 E4:4 D4:4 C4:4',
        },
        lowOctave: {
          inst: 'pianoLow',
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

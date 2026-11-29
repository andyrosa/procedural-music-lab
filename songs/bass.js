(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'bass',
    title: 'Bass',
    style: 'Instrument Demo',
    keyLabel: 'C major',
    synthesisSummary: 'Electric bass guitar with pluck transient and lowpass filter sweep playing a C2-C3 scale',
    metrics: { engineHash: '22863c06', songHash: 'd8110317', integratedLufs: -12.1, maxMomentaryLufs: -11.0, spectrum: [44, 46, 47, 50, 77, 97, 100, 97, 91, 68, 60, 59, 54, 51, 47, 39, 33, 24, 15, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    reverbSend: 0.12,
    delaySend: 0.0,
    instruments: {
      bass: {
        source: {
          type: 'periodic',
          harmonics: [0, 1.0, 0.62, 0.34, 0.18, 0.09, 0.04],
          bodyWave: 'triangle',
          bodyMix: 0.45,
          bodyRatio: 1.0,
        },
        layer: { type: 'karplus', brightness: 0.42, maxDur: 0.12, gain: 0.35, endGain: 0.03, decay: 0.06 },
        chain: [
          { type: 'filter', filterType: 'lowpass', freq: 1100, freqEnd: 420, qFactor: 1.1 },
          { type: 'shaper', curve: 'softClip', drive: 1.25 },
          { type: 'filter', filterType: 'lowshelf', freq: 110, gainDb: 3.0 },
        ],
        env: { attack: 0.004, holdRatio: 0.68, sustainRatio: 0.78, release: 0.06 },
        bus: 'dry',
        pan: 0.0,
        busGain: 0.48,
      },
    },
    score: {
      bpm: 120,
      patterns: {
        bassScale: {
          inst: 'bass',
          vel: 0.30,
          gate: 0.88,
          notes: 'C2:2 D2:2 E2:2 F2:2 G2:2 A2:2 B2:2 C3:2 | B2:2 A2:2 G2:2 F2:2 E2:2 D2:2 C2:4',
        },
      },
      sections: [
        { name: 'Bass', bars: 2, tracks: ['bassScale'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

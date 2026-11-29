(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'rhythm-guitar',
    title: 'Rhythm Guitar',
    style: 'Instrument Demo',
    keyLabel: 'C major',
    synthesisSummary: 'Overdriven detuned rhythm guitar with pick attack playing a C3-C4 scale',
    metrics: { engineHash: '22863c06', songHash: '968749c0', integratedLufs: -15.5, maxMomentaryLufs: -14.0, spectrum: [77, 73, 65, 62, 56, 50, 45, 45, 94, 100, 98, 95, 78, 74, 71, 59, 63, 58, 52, 43, 33, 24, 14, 0, 0, 0, 0, 0, 0, 0, 0] },
    reverbSend: 0.22,
    delaySend: 0.0,
    instruments: {
      rhythmGuitar: {
        source: {
          type: 'periodic',
          harmonics: [0, 1.0, 0.65, 0.44, 0.28, 0.18, 0.10, 0.05],
          detuneCents: [-4, 4],
        },
        layer: { type: 'karplus', brightness: 0.62, maxDur: 0.1, gain: 0.4, endGain: 0.03, decay: 0.05 },
        chain: [
          { type: 'filter', filterType: 'highpass', freq: 140 },
          { type: 'shaper', curve: 'overdrive', drive: 1.2 },
          { type: 'filter', filterType: 'peaking', freq: 1100, qFactor: 1.1, gainDb: 2.5 },
          { type: 'filter', filterType: 'lowpass', freq: 2900, qFactor: 0.8 },
        ],
        env: { attack: 0.004, holdRatio: 0.62, sustainRatio: 0.72, release: 0.08 },
        bus: 'wet',
        pan: 0.45,
        busGain: 0.20,
      },
    },
    score: {
      bpm: 120,
      patterns: {
        rhythmScale: {
          inst: 'rhythmGuitar',
          vel: 0.22,
          gate: 0.88,
          notes: 'C3:2 D3:2 E3:2 F3:2 G3:2 A3:2 B3:2 C4:2 | B3:2 A3:2 G3:2 F3:2 E3:2 D3:2 C3:4',
        },
      },
      sections: [
        { name: 'Rhythm Guitar', bars: 2, tracks: ['rhythmScale'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

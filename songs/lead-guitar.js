(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'lead-guitar',
    title: 'Lead Guitar',
    style: 'Instrument Demo',
    keyLabel: 'C major',
    synthesisSummary: 'Overdriven lead guitar with pick attack, vibrato, and stereo delay playing a C4-C5 scale',
    metrics: { engineHash: '22863c06', songHash: 'f86277a0', integratedLufs: -13.7, maxMomentaryLufs: -12.5, spectrum: [73, 69, 61, 58, 51, 44, 39, 34, 27, 26, 36, 95, 100, 98, 94, 79, 81, 80, 75, 77, 69, 61, 52, 38, 25, 10, 0, 0, 0, 0, 0] },
    reverbSend: 0.22,
    delaySend: 0.14,
    instruments: {
      leadGuitar: {
        source: {
          type: 'periodic',
          harmonics: [0, 1.0, 0.72, 0.48, 0.34, 0.22, 0.14, 0.09, 0.05],
          bodyWave: 'sawtooth',
          bodyMix: 0.28,
          bodyRatio: 1.003,
        },
        layer: { type: 'karplus', brightness: 0.72, maxDur: 0.14, gain: 0.55, endGain: 0.04, decay: 0.07 },
        chain: [
          { type: 'filter', filterType: 'highpass', freq: 140 },
          { type: 'shaper', curve: 'overdrive', drive: 1.4 },
          { type: 'filter', filterType: 'peaking', freq: 1600, qFactor: 1.4, gainDb: 4.5 },
          { type: 'filter', filterType: 'lowpass', freq: 3400, qFactor: 0.9 },
        ],
        env: { attack: 0.004, holdRatio: 0.72, sustainRatio: 0.78, release: 0.12 },
        vib: { rate: 5.2, depthRatio: 0.006, ramp: 0.2, startDepth: 0 },
        bus: 'delay',
        pan: -0.45,
        busGain: 0.22,
      },
    },
    score: {
      bpm: 120,
      patterns: {
        leadScale: {
          inst: 'leadGuitar',
          vel: 0.24,
          gate: 0.9,
          notes: 'C4:2 D4:2 E4:2 F4:2 G4:2 A4:2 B4:2 C5:2 | B4:2 A4:2 G4:2 F4:2 E4:2 D4:2 C4:4',
        },
      },
      sections: [
        { name: 'Lead Guitar', bars: 2, tracks: ['leadScale'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

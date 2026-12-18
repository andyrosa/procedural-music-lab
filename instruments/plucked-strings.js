(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  if (!engine || typeof engine.registerPreset !== 'function') {
    throw new Error('AudioEngine.registerPreset must load before instruments/plucked-strings.js.');
  }

  engine.registerPreset('plucked-bass', {
    description: 'Dark plucked-string bass.',
    source: { type: 'karplus', brightness: 0.14 },
    chain: [
      { type: 'shaper', drive: 1.3, curve: 'softClip' },
      { type: 'filter', filterType: 'highpass', freq: 40 },
      { type: 'filter', filterType: 'peaking', freq: 95, qFactor: 0.9, gainDb: 3 },
      { type: 'filter', filterType: 'lowpass', freq: 460, freqEnd: 200, qFactor: 0.8 },
    ],
    env: { attack: 0.005, holdRatio: 0.78, sustainRatio: 0.9, release: 0.14 },
    bus: 'dry',
    busGain: 0.95,
  });

  engine.registerPreset('stick-bass', {
    description: 'Fretless bass with a slow vibrato.',
    source: { type: 'osc', wave: 'triangle', mainMix: 0.62, bodyWave: 'sine', bodyMix: 0.38, bodyRatio: 1.0015 },
    layer: { type: 'karplus', brightness: 0.15, gain: 0.55, endGain: 0.02, decay: 0.1, maxDur: 0.2 },
    vib: { rate: 4.6, startDepth: 0, depthRatio: 0.004, ramp: 0.28 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 38 },
      { type: 'filter', filterType: 'peaking', freq: 95, qFactor: 1, gainDb: 4 },
      { type: 'filter', filterType: 'peaking', freq: 215, qFactor: 1.1, gainDb: 2.8 },
      { type: 'filter', filterType: 'peaking', freq: 460, qFactor: 1.2, gainDb: -3.5 },
      { type: 'filter', filterType: 'lowpass', freq: 560, qFactor: 0.7 },
    ],
    env: { attack: 0.014, holdRatio: 0.72, sustainRatio: 0.84, release: 0.16 },
    bus: 'dry',
    busGain: 0.72,
  });

  engine.registerPreset('bright-pluck', {
    description: 'Bright unfiltered plucked string.',
    source: { type: 'karplus', brightness: 0.74 },
    env: { attack: 0.004, holdRatio: 0.68, sustainRatio: 0.85, release: 0.08 },
    bus: 'wet',
  });

  engine.registerPreset('mellow-guitar', {
    description: 'Low-passed clean electric guitar.',
    source: { type: 'karplus', brightness: 0.62 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2100, qFactor: 0.8 }],
    env: { attack: 0.005, holdRatio: 0.72, sustainRatio: 0.85, release: 0.09 },
    bus: 'wet',
  });

  engine.registerPreset('folk-guitar', {
    description: 'Plucked acoustic guitar with a body peak.',
    source: { type: 'karplus', brightness: 0.46 },
    chain: [
      { type: 'filter', filterType: 'highpass', freq: 220 },
      { type: 'filter', filterType: 'peaking', freq: 360, qFactor: 1, gainDb: 2 },
      { type: 'filter', filterType: 'lowpass', freq: 2700, qFactor: 0.8 },
    ],
    env: { attack: 0.006, holdRatio: 0.8, sustainRatio: 0.88, release: 0.22 },
    bus: 'wet',
  });

  engine.registerPreset('banjo', {
    description: 'Bright plucked string with a small-body peak.',
    source: { type: 'karplus', brightness: 0.82 },
    chain: [
      { type: 'filter', filterType: 'peaking', freq: 520, qFactor: 1.1, gainDb: 2.5 },
      { type: 'filter', filterType: 'lowpass', freq: 4200, qFactor: 0.8 },
    ],
    env: { attack: 0.004, holdRatio: 0.7, sustainRatio: 0.85, release: 0.12 },
    bus: 'wet',
  });

  engine.registerPreset('kora', {
    description: 'Plucked harp-lute with two body peaks.',
    source: { type: 'karplus', brightness: 0.62 },
    chain: [
      { type: 'filter', filterType: 'peaking', freq: 240, qFactor: 1.2, gainDb: 3.5 },
      { type: 'filter', filterType: 'peaking', freq: 620, qFactor: 1.1, gainDb: 2.5 },
      { type: 'filter', filterType: 'lowpass', freq: 3600, qFactor: 0.8 },
    ],
    env: { attack: 0.003, holdRatio: 0.78, sustainRatio: 0.9, release: 0.18 },
    bus: 'delay',
  });

  engine.registerPreset('overdriven-rhythm', {
    description: 'Overdriven rhythm guitar for power chords.',
    source: { type: 'karplus', brightness: 0.72 },
    chain: [
      { type: 'shaper', drive: 9, curve: 'overdrive' },
      { type: 'filter', filterType: 'lowpass', freq: 2600, qFactor: 0.8 },
      { type: 'filter', filterType: 'peaking', freq: 1150, qFactor: 1.2, gainDb: 3.5 },
    ],
    env: { attack: 0.005, holdRatio: 0.72, sustainRatio: 0.9, release: 0.1 },
    bus: 'wet',
    busGain: 0.3,
  });

  engine.registerPreset('palm-muted-rhythm', {
    description: 'Overdriven rhythm guitar with short, darker notes.',
    source: { type: 'karplus', brightness: 0.5 },
    chain: [
      { type: 'shaper', drive: 7, curve: 'overdrive' },
      { type: 'filter', filterType: 'lowpass', freq: 2400, qFactor: 0.8 },
      { type: 'filter', filterType: 'peaking', freq: 1150, qFactor: 1.2, gainDb: 3.5 },
    ],
    env: { attack: 0.004, holdRatio: 0.65, sustainRatio: 0.85, release: 0.05 },
    bus: 'wet',
    busGain: 0.28,
  });

  engine.registerPreset('overdriven-lead', {
    description: 'Overdriven lead guitar with an upper-midrange peak.',
    source: { type: 'karplus', brightness: 0.7 },
    chain: [
      { type: 'shaper', drive: 6.5, curve: 'overdrive' },
      { type: 'filter', filterType: 'lowpass', freq: 2600, qFactor: 0.8 },
      { type: 'filter', filterType: 'peaking', freq: 1150, qFactor: 1.2, gainDb: 3.5 },
    ],
    env: { attack: 0.005, holdRatio: 0.72, sustainRatio: 0.9, release: 0.12 },
    bus: 'delay',
    busGain: 0.28,
  });

  engine.registerPreset('crunch-rhythm', {
    description: 'Lightly overdriven rhythm guitar with a dark cabinet.',
    source: { type: 'karplus', brightness: 0.5 },
    chain: [
      { type: 'shaper', drive: 3.4, curve: 'overdrive' },
      { type: 'filter', filterType: 'highpass', freq: 100 },
      { type: 'filter', filterType: 'peaking', freq: 190, qFactor: 1.1, gainDb: 2.5 },
      { type: 'filter', filterType: 'peaking', freq: 520, qFactor: 1, gainDb: 2 },
      { type: 'filter', filterType: 'lowpass', freq: 2200, qFactor: 0.8 },
      { type: 'filter', filterType: 'lowpass', freq: 2200, qFactor: 0.8 },
    ],
    env: { attack: 0.008, holdRatio: 0.8, sustainRatio: 0.88, release: 0.24 },
    bus: 'wet',
    busGain: 0.16,
  });

  engine.registerPreset('singing-lead', {
    description: 'Sustained overdriven lead guitar whose vibrato grows during the note.',
    source: { type: 'osc', wave: 'sawtooth', mainMix: 0.38, bodyWave: 'triangle', bodyMix: 0.62, bodyRatio: 1.002 },
    layer: { type: 'karplus', brightness: 0.68, gain: 0.55, endGain: 0.04, decay: 0.15, maxDur: 0.3 },
    vib: { rate: 5, startDepth: 0, depthRatio: 0.015, ramp: 0.4 },
    chain: [
      { type: 'shaper', drive: 5, curve: 'overdrive' },
      { type: 'filter', filterType: 'highpass', freq: 160 },
      { type: 'filter', filterType: 'peaking', freq: 650, qFactor: 1, gainDb: 3.5 },
      { type: 'filter', filterType: 'lowpass', freq: 2450, qFactor: 0.8 },
      { type: 'filter', filterType: 'lowpass', freq: 2450, qFactor: 0.8 },
    ],
    env: { attack: 0.01, holdRatio: 0.82, sustainRatio: 0.88, release: 0.22 },
    bus: 'delay',
    busGain: 0.22,
  });

  engine.registerPreset('pedal-steel', {
    description: 'Sliding steel guitar with vibrato.',
    source: { type: 'osc', wave: 'triangle', bodyWave: 'sawtooth', bodyMix: 0.26, bodyRatio: 1 },
    vib: { rate: 5.2, startDepth: 3.2, depthRatio: 0.008, ramp: 0.08 },
    chain: [{ type: 'filter', filterType: 'lowpass', freq: 2400, qFactor: 1.4 }],
    env: { attack: 0.11, holdRatio: 0.75, sustainRatio: 0.9, release: 0.08 },
    bus: 'delay',
  });
}(typeof window !== 'undefined' ? window : globalThis));

(function (rootScope) {
  'use strict';

  const engine = rootScope.AudioEngine;
  // Left to right as heard in the kit smoke test. Ride edge is an
  // additional articulation of the ride, available separately.
  const pieces = {
    hihatClosed: {
      source: { type: 'metal', ratios: [205.3, 304.4, 369.6, 522.7, 540.0, 800.0], multiplier: 1.52, clusterGain: 0.18 },
      layer: { type: 'noise', filter: { filterType: 'highpass', freq: 7200, qFactor: 0.9 }, gain: 0.75, endGain: 0.02, decay: 0.055 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 6500, qFactor: 0.8 },
        { type: 'filter', filterType: 'bandpass', freq: 9600, qFactor: 0.9 },
      ],
      env: { attack: 0.001, holdRatio: 0.18, sustainRatio: 0.4, release: 0.035 },
      bus: 'wet',
      pan: -0.55,
    },
    hihatOpen: {
      source: { type: 'metal', ratios: [205.3, 304.4, 369.6, 522.7, 540.0, 800.0], multiplier: 1.50, clusterGain: 0.18 },
      layer: { type: 'noise', filter: { filterType: 'highpass', freq: 5600, qFactor: 0.8 }, gain: 0.8, endGain: 0.02, decay: 0.42 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 5200, qFactor: 0.7 },
        { type: 'filter', filterType: 'bandpass', freq: 8800, qFactor: 0.7 },
      ],
      env: { attack: 0.002, holdRatio: 0.14, sustainRatio: 0.55, release: 0.45 },
      bus: 'wet',
      pan: -0.55,
    },
    crash: {
      source: { type: 'metal', ratios: [212.0, 298.5, 381.2, 514.6, 619.8, 791.4], multiplier: 1.38, clusterGain: 0.16 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 5800, qFactor: 0.65 }, gain: 0.85, endGain: 0.015, decay: 0.9 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 3400, qFactor: 0.7 },
        { type: 'filter', filterType: 'highshelf', freq: 8000, gainDb: 2.5 },
      ],
      env: { attack: 0.002, holdRatio: 0.1, sustainRatio: 0.55, release: 0.95 },
      bus: 'wet',
      pan: -0.45,
    },
    highTom: {
      source: { type: 'osc', wave: 'sine', startHz: 255, endHz: 158, pitchDecay: 0.09, bodyWave: 'triangle', bodyMix: 0.25, bodyRatio: 1.52 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1800, qFactor: 1.4 }, gain: 0.35, endGain: 0.01, decay: 0.035 },
      chain: [{ type: 'filter', filterType: 'lowpass', freq: 1800, qFactor: 0.9 }],
      env: { attack: 0.002, holdRatio: 0.15, sustainRatio: 0.48, release: 0.18 },
      bus: 'wet',
      pan: -0.35,
    },
    snare: {
      source: { type: 'noise', gain: 0.95 },
      layer: { type: 'tone', wave: 'triangle', startHz: 235, endHz: 165, gain: 0.68, decay: 0.095, bypassChain: true },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 1100, qFactor: 0.7 },
        { type: 'filter', filterType: 'peaking', freq: 2800, qFactor: 1.2, gainDb: 3.5 },
        { type: 'filter', filterType: 'lowpass', freq: 7200, qFactor: 0.8 },
      ],
      env: { attack: 0.001, holdRatio: 0.14, sustainRatio: 0.42, release: 0.14 },
      bus: 'wet',
      pan: -0.1,
    },
    snareRim: {
      source: { type: 'osc', wave: 'triangle', startHz: 1120, endHz: 820, pitchDecay: 0.014, bodyWave: 'sine', bodyMix: 0.55, bodyRatio: 1.82 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 3400, qFactor: 2.2 }, gain: 0.85, endGain: 0.01, decay: 0.028 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 500 },
        { type: 'filter', filterType: 'peaking', freq: 2400, qFactor: 2.0, gainDb: 4.0 },
      ],
      env: { attack: 0.001, holdRatio: 0.1, sustainRatio: 0.35, release: 0.055 },
      bus: 'wet',
      pan: -0.1,
    },
    kick: {
      source: { type: 'osc', wave: 'sine', startHz: 148, endHz: 56, pitchDecay: 0.072, bodyWave: 'triangle', bodyMix: 0.18, bodyRatio: 1.5 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 2400, qFactor: 1.3 }, gain: 0.28, endGain: 0.01, decay: 0.018 },
      chain: [
        { type: 'shaper', curve: 'softClip', drive: 1.35 },
        { type: 'filter', filterType: 'lowshelf', freq: 75, gainDb: 4.0 },
        { type: 'filter', filterType: 'lowpass', freq: 2600 },
      ],
      env: { attack: 0.002, holdRatio: 0.22, sustainRatio: 0.56, release: 0.20 },
      bus: 'dry',
      pan: 0.0,
    },
    midTom: {
      source: { type: 'osc', wave: 'sine', startHz: 195, endHz: 122, pitchDecay: 0.10, bodyWave: 'triangle', bodyMix: 0.25, bodyRatio: 1.5 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1400, qFactor: 1.4 }, gain: 0.32, endGain: 0.01, decay: 0.038 },
      chain: [{ type: 'filter', filterType: 'lowpass', freq: 1500, qFactor: 0.9 }],
      env: { attack: 0.002, holdRatio: 0.16, sustainRatio: 0.5, release: 0.21 },
      bus: 'wet',
      pan: 0.15,
    },
    cowbell: {
      source: { type: 'metal', ratios: [545.0, 815.0], multiplier: 1.0, clusterGain: 0.55 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 2400, qFactor: 2.0 }, gain: 0.35, endGain: 0.01, decay: 0.018 },
      chain: [
        { type: 'filter', filterType: 'bandpass', freq: 720, qFactor: 1.6 },
        { type: 'filter', filterType: 'peaking', freq: 1100, qFactor: 1.8, gainDb: 3.5 },
      ],
      env: { attack: 0.001, holdRatio: 0.12, sustainRatio: 0.42, release: 0.16 },
      bus: 'wet',
      pan: 0.3,
    },
    floorTom: {
      source: { type: 'osc', wave: 'sine', startHz: 142, endHz: 84, pitchDecay: 0.11, bodyWave: 'triangle', bodyMix: 0.25, bodyRatio: 1.48 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1000, qFactor: 1.3 }, gain: 0.28, endGain: 0.01, decay: 0.04 },
      chain: [{ type: 'filter', filterType: 'lowpass', freq: 1200, qFactor: 0.9 }],
      env: { attack: 0.002, holdRatio: 0.18, sustainRatio: 0.52, release: 0.26 },
      bus: 'wet',
      pan: 0.55,
    },
    ride: {
      source: { type: 'metal', ratios: [240.0, 357.1, 462.5, 588.2, 741.0, 912.6], multiplier: 1.25, clusterGain: 0.15 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 7400, qFactor: 1.5 }, gain: 0.42, endGain: 0.015, decay: 0.22 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 4200, qFactor: 0.8 },
        { type: 'filter', filterType: 'peaking', freq: 6200, qFactor: 2.2, gainDb: 3.0 },
      ],
      env: { attack: 0.001, holdRatio: 0.12, sustainRatio: 0.45, release: 0.36 },
      bus: 'wet',
      pan: 0.6,
    },
    rideBell: {
      source: { type: 'metal', ratios: [296.0, 441.5, 589.2, 742.8, 918.4, 1140.0], multiplier: 2.45, clusterGain: 0.24 },
      layer: { type: 'tone', wave: 'sine', startHz: 2680, endHz: 2640, gain: 0.42, decay: 0.32, bypassChain: false },
      chain: [
        { type: 'filter', filterType: 'bandpass', freq: 3600, qFactor: 1.6 },
        { type: 'filter', filterType: 'peaking', freq: 2700, qFactor: 3.0, gainDb: 5.0 },
      ],
      env: { attack: 0.001, holdRatio: 0.12, sustainRatio: 0.5, release: 0.48 },
      bus: 'wet',
      pan: 0.6,
    },
    rideEdge: {
      source: { type: 'metal', ratios: [240.0, 357.1, 462.5, 588.2, 741.0, 912.6], multiplier: 1.12, clusterGain: 0.19 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 4600, qFactor: 0.75 }, gain: 0.72, endGain: 0.015, decay: 0.65 },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 2400, qFactor: 0.7 },
        { type: 'filter', filterType: 'peaking', freq: 3800, qFactor: 1.1, gainDb: 3.0 },
        { type: 'filter', filterType: 'highshelf', freq: 7500, gainDb: 1.5 },
      ],
      env: { attack: 0.002, holdRatio: 0.14, sustainRatio: 0.56, release: 0.78 },
      bus: 'wet',
      pan: 0.6,
    },
  };
  const kit = {};
  for (const [name, patch] of Object.entries(pieces)) {
    const preset = 'rock-' + name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
    engine.registerPreset(preset, patch);
    if (name !== 'rideEdge') kit[name] = { preset };
  }

  engine.getRockDrumKit = function () {
    return Object.fromEntries(Object.entries(kit).map(([name, spec]) => [name, { ...spec }]));
  };
}(typeof window !== 'undefined' ? window : globalThis));

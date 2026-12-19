(function (root) {
  'use strict';

  // The three frequencies model the strongest vocal-tract resonances in Hz.
  const vowels = {
    chicago: {
      iy: [280, 2290, 3010], ih: [430, 1930, 2560], eh: [590, 1630, 2470],
      ae: [540, 2050, 2650], aa: [810, 1450, 2500], ao: [620, 940, 2430],
      uh: [440, 1120, 2240], uw: [310, 890, 2240], ah: [620, 1240, 2390],
      ax: [500, 1500, 2500], er: [470, 1340, 1610],
      ey: [450, 2020, 2680], ow: [510, 1010, 2350],
      ay: [780, 1330, 2530], aw: [760, 1540, 2600], oy: [570, 880, 2410],
    },
    rioplatense: {
      a: [760, 1430, 2560], e: [450, 1920, 2570], i: [290, 2260, 2930],
      o: [480, 910, 2470], u: [310, 790, 2200],
    },
  };
  const glides = { ae: 'ax', ey: 'iy', ow: 'uw', ay: 'ih', aw: 'uh', oy: 'ih' };
  const sonorants = {
    m: [250, 1130, 2160], n: [285, 1660, 2560], ng: [320, 1260, 2090],
    ny: [290, 2080, 2880], l: [380, 1260, 2690], r: [390, 1160, 1510],
    w: [260, 650, 2190], y: [250, 2440, 3050],
    tap: [420, 1570, 2430], rr: [440, 1530, 2500],
    bh: [340, 960, 2230], dhs: [360, 1610, 2520], gh: [360, 1270, 2030],
  };
  // Stops, fricatives and affricates use a noise peak, voicing and closure type.
  const obstruents = {
    p: [1100, false, 'stop'], b: [920, true, 'stop'], t: [4400, false, 'stop'],
    d: [3600, true, 'stop'], k: [2050, false, 'stop'], g: [1680, true, 'stop'],
    ch: [3100, false, 'affricate'], jh: [2800, true, 'affricate'],
    f: [5800, false, 'friction'], v: [4650, true, 'friction'],
    th: [3900, false, 'friction'], dh: [3500, true, 'friction'],
    s: [7100, false, 'friction'], z: [6000, true, 'friction'],
    sh: [3080, false, 'friction'], zh: [2700, true, 'friction'],
    hh: [1250, false, 'friction'], kh: [1740, false, 'friction'],
  };
  const consonants = {
    chicago: 'p b t d k g ch jh f v th dh s z sh zh hh m n ng l r w y',
    rioplatense: 'p b t d k g ch f s kh sh zh m n ny l tap rr w y bh dhs gh hh ng',
  };
  const inventories = {};
  for (const dialect of Object.keys(vowels)) {
    inventories[dialect] = Object.keys(vowels[dialect]).concat(consonants[dialect].split(' '));
  }

  function parse(dialect, phones) {
    if (!Object.hasOwn(inventories, dialect)) throw new Error('Unknown dialect: ' + dialect);
    const sequence = phones.trim().split(/\s+/);
    for (const phone of sequence) {
      if (!inventories[dialect].includes(phone)) throw new Error('Unknown ' + dialect + ' sound: ' + phone);
    }
    return sequence;
  }

  const TURN = 2 * Math.PI;
  const TRANSITION_SECONDS = 0.035;
  const RAMP_SECONDS = 0.007;
  const TRILL_HZ = 26;
  const FORMANT_BANDWIDTHS = [78, 115, 170];
  const FORMANT_LEVELS = [1, 0.52, 0.26];
  const FILTER_UPDATE_SAMPLES = 16;
  const blend = (start, end, ratio) => start + (end - start) * ratio;

  function render(context, spec, pitchHz, endHz, seconds) {
    return synthesize(context, spec, pitchHz, endHz, seconds, false);
  }

  const SHOUT_BANDWIDTHS = [145, 195, 280];
  const SHOUT_LEVELS = [1, 1.4, 1.8];
  const SHOUT_BREATH = 0.19;
  const SHOUT_JITTER = 0.045;

  function renderShout(context, phones, pitchHz, scale, seconds) {
    const spec = { dialect: 'chicago', phones, scale };
    return synthesize(context, spec, pitchHz, pitchHz, seconds, true);
  }

  function synthesize(context, spec, pitchHz, endHz, seconds, shouting) {
    const sequence = parse(spec.dialect, spec.phones);
    if (![pitchHz, endHz, seconds].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error('Voice pitch and duration must be positive finite numbers.');
    }
    const { scale } = spec;
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('Vocal resonance scale must be positive.');
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(seconds * rate), rate);
    const samples = buffer.getChannelData(0);
    const inventory = vowels[spec.dialect];
    const weights = sequence.map(phone => {
      if (inventory[phone]) return 1;
      if (phone === 'tap') return 0.09;
      if (obstruents[phone]?.[2] === 'stop') return shouting ? 0.065 : 0.18;
      return 0.42;
    });
    const unit = samples.length / weights.reduce((total, weight) => total + weight, 0);
    const levels = shouting ? SHOUT_LEVELS : FORMANT_LEVELS;
    const bandwidths = shouting ? SHOUT_BANDWIDTHS : FORMANT_BANDWIDTHS;
    const breathLevel = shouting ? SHOUT_BREATH : 0.024;
    const poles = bandwidths.map(width => Math.exp(-Math.PI * width / rate));
    const previous = [0, 0, 0];
    const older = [0, 0, 0];
    const coefficients = [0, 0, 0];
    let phase = 0;
    let seed = shouting ? Math.floor(Math.random() * 4294967296) : 7351;
    let cyclePitch = pitchHz;
    let cycleLevel = 1;
    let boundary = 0;
    let peak = 0;
    for (const [index, phone] of sequence.entries()) {
      const start = Math.round(boundary);
      boundary += weights[index] * unit;
      const end = Math.round(boundary);
      const noise = obstruents[phone];
      const next = sequence[index + 1];
      const formants = inventory[phone] || sonorants[phone] || inventory[next] || sonorants[next] || [420, 1360, 2410];
      const target = inventory[glides[phone]] || inventory[next] || sonorants[next] || formants;
      const stop = noise?.[2] === 'stop';
      const nasal = ['m', 'n', 'ng', 'ny'].includes(phone);
      const noisePole = noise ? Math.exp(-Math.PI * noise[0] * 0.38 / rate) : 0;
      const noiseCoefficient = noise ? 2 * noisePole * Math.cos(TURN * noise[0] / rate) : 0;
      let lastNoise = 0;
      let olderNoise = 0;
      for (let sample = start; sample < end; sample++) {
        const time = sample / rate;
        const progress = (sample - start) / (end - start);
        const remaining = (end - sample) / rate;
        if (shouting) {
          phase += cyclePitch / rate;
          if (phase >= 1) {
            cyclePitch = pitchHz * (1 + SHOUT_JITTER * (2 * Math.random() - 1));
            cycleLevel = 0.45 + 0.55 * Math.random();
          }
        } else {
          const pitch = blend(pitchHz, endHz, sample / samples.length);
          phase += pitch * (1 + 0.009 * Math.sin(TURN * 5.2 * time)) / rate;
        }
        phase -= Math.floor(phase);
        // Rapid closure supplies the upper harmonics that distinguish the second and third resonances.
        const pulse = phase < 0.6 ? Math.sin(TURN * phase / 0.8) : 0;
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const air = seed / 2147483648 - 1;
        const transition = glides[phone] ? Math.min(1, progress * 1.3) : Math.max(0, 1 - remaining / TRANSITION_SECONDS);
        let voice = 0;
        for (let band = 0; band < poles.length; band++) {
          const pole = poles[band];
          if ((sample - start) % FILTER_UPDATE_SAMPLES === 0) {
            const frequency = blend(formants[band], target[band], transition) * scale;
            coefficients[band] = 2 * pole * Math.cos(TURN * frequency / rate);
          }
          const excitation = phone === 'hh' ? air : pulse * cycleLevel + air * breathLevel;
          const value = (1 - pole) * excitation + coefficients[band] * previous[band] - pole * pole * older[band];
          older[band] = previous[band];
          previous[band] = value;
          voice += value * levels[band] * (nasal && band > 0 ? 0.24 : 1);
        }
        if (noise) {
          const filtered = (1 - noisePole) * air + noiseCoefficient * lastNoise - noisePole * noisePole * olderNoise;
          olderNoise = lastNoise;
          lastNoise = filtered;
          const burst = stop ? Math.exp(-Math.max(0, progress - 0.38) * 7) : 1;
          const open = noise[2] === 'friction' || progress > 0.38;
          const breath = phone === 'hh' ? voice : filtered;
          const closure = shouting && stop ? 0.12 : 0.4;
          const release = shouting && stop ? 2.4 : 0.72;
          voice = (noise[1] ? voice * closure : 0) + (open ? burst * breath * release : 0);
        }
        if (phone === 'rr') voice *= 0.52 + 0.48 * Math.cos(TURN * TRILL_HZ * time);
        if (phone === 'tap') voice *= Math.abs(2 * progress - 1);
        const fade = Math.min(1, (sample - start) / (rate * RAMP_SECONDS), remaining / RAMP_SECONDS);
        samples[sample] = voice * fade;
        peak = Math.max(peak, Math.abs(samples[sample]));
      }
    }
    if (!(peak > 0)) throw new Error('Silent phoneme sequence: ' + spec.phones);
    const gain = 0.74 / peak;
    for (let sample = 0; sample < samples.length; sample++) samples[sample] *= gain;
    return buffer;
  }

  root.AudioEngine.registerInstrument('phonemes', {
    settings: { dialect: 'chicago', phones: 'b uw', scale: 1 },
    build(settings) {
      parse(settings.dialect, settings.phones);
      return {
        source: { type: 'phonemes', ...settings },
        env: { attack: 0.004, holdRatio: 0.96, sustainRatio: 1, release: 0.01 },
        bus: 'dry', busGain: 0.55,
      };
    },
  });
  root.Phonemes = { inventories, render, renderShout };
}(typeof window !== 'undefined' ? window : globalThis));

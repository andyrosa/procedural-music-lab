(function (rootScope) {
  'use strict';

  const DEFAULT_GAP_SECONDS = 0.25;
  const FADE_IN_SECONDS = 0.015;
  const FADE_OUT_SECONDS = 0.18;
  const INSTRUMENT_MUTE_RAMP_SECONDS = 0.015;
  const LOOKAHEAD_SECONDS = 0.16;
  const SCHEDULER_INTERVAL_MS = 25;
  const GAIN_FLOOR = 0.0001;
  const DEFAULT_VOLUME = 0.85;
  const MIDI_A4 = 69;
  const FREQ_A4_HZ = 440;
  const SEMITONES_PER_OCTAVE = 12;
  const STEPS_PER_BAR = 16;
  const SHEET_BARS_PER_SYSTEM = 4;
  const REVERB_DURATION_SECONDS = 2.1;
  const REVERB_PREDELAY_SECONDS = 0.018;
  const REVERB_DECAY_RATE = 2.8;
  const REVERB_DAMP_ALPHA = 0.28;
  const DELAY_LEFT_SECONDS = 0.28;
  const DELAY_RIGHT_SECONDS = 0.42;
  const DELAY_FEEDBACK_GAIN = 0.34;
  const DELAY_FILTER_HZ = 1600;
  const DELAY_FILTER_Q = 1.1;
  const NOISE_BUFFER_SECONDS = 4.0;
  const WAVESHAPER_SAMPLES = 1024;
  const SOFT_CLIP_DRIVE = 1.35;
  const OVERDRIVE_DRIVE = 4.6;
  const OVERDRIVE_BIAS = 0.08;
  const EARLY_TAP_SECONDS = [0.019, 0.027, 0.036, 0.049, 0.063, 0.079];
  const EARLY_TAP_GAINS = [0.42, 0.36, 0.29, 0.24, 0.19, 0.14];
  const OUTPUT_CHANNELS = 2;
  const LOAD_SAMPLE_RATE = 48000;
  // A browser on Windows asks for audio about every 10 ms, and a window that takes longer to calculate is heard as a gap.
  const LOAD_WINDOW_SECONDS = 0.01;
  // The cost of one sample of each browser node, in nanoseconds on the measured computer, which song loads count as
  // floating-point operations: one operation of the piano model took about 1 ns there. A plain count would mislead,
  // because the browser calculates several values per instruction. Evidence: docs/evidence/node-load/results.txt.
  const NODE_FLOPS = {
    bufferSource: 6,
    oscillator: 10,
    oscillatorSwept: 37,
    gain: 4,
    gainSwept: 9,
    biquad: 14,
    biquadSwept: 83,
    panner: 5,
    delay: 10,
    shaper: 78,
    compressor: 131,
    worklet: 22,
    convolver: 18,
    convolverPerImpulseSecond: 548,
  };
  const MP3_EXPORT_SAMPLE_RATE = 44100;
  const MP3_EXPORT_BITRATE_KBPS = 192;
  const MP3_FRAME_SAMPLES = 1152;
  const MP3_FRAMES_PER_SLICE = 48;
  const MP3_PCM_NEG_SCALE = 32768;
  const MP3_PCM_POS_SCALE = 32767;
  const OFFLINE_CHUNK_BARS = 4;
  // Offline renders draw their noise from this fixed seed, so that two renders of an unchanged song are nearly the same.
  const OFFLINE_RENDER_RANDOM_SEED = 0x5eed1234;
  const SOUNDBOARD_DURATION_SECONDS = 0.22;
  const SOUNDBOARD_MODES_HZ = [92, 138, 196, 274, 388, 540, 790, 1180, 1740];
  const GUITAR_BODY_DURATION_SECONDS = 0.16;
  const GUITAR_BODY_MODES_HZ = [98, 198, 392, 560, 820, 1240, 1950];
  const WORKLET_PROCESSOR_BY_TYPE = {
    bankPiano: 'bank-modal-piano-processor',
    acousticGuitar: 'waveguide-acoustic-guitar-processor',
    waveguideBass: 'waveguide-electric-bass-processor',
    electricLead: 'waveguide-electric-lead-processor',
  };
  const WORKLET_SCRIPT_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src)
    ? new URL('dsp-worklet.js', document.currentScript.src).href
    : 'dsp-worklet.js';
  const WORKLET_LOADED_BY_CTX = typeof WeakMap === 'function' ? new WeakMap() : null;

  // iOS plays Web Audio in its "ambient" audio session, which the Ring/Silent switch mutes, and plays a
  // media element in its "playback" session, which the switch leaves audible. The session keeper is a
  // looping silent <audio> element that moves the page into the "playback" session.
  // Finding (iPhone, iOS 15.8.8, Safari 15.6, 2026-12-08): with Silent mode on, this page's Web Audio was
  // inaudible while the context ran at a peak of -16 dBFS, and audible while a silent <audio> element looped.
  // Without the element the audio clock advanced 5.6 s per 10 s of real time (audible breaks); with it, 9.9 s.
  // Evidence: docs/evidence/ios-silent-audio/results.txt.
  const SESSION_KEEPER_SAMPLE_RATE = 8000;
  const SESSION_KEEPER_SAMPLE_COUNT = 4000;
  const WAV_HEADER_BYTES = 44;
  const WAV_FORMAT_CHUNK_BYTES = 16;
  const WAV_PCM_FORMAT = 1;
  const WAV_SILENT_8_BIT_SAMPLE = 0x80;

  function isIosDevice() {
    if (typeof navigator === 'undefined') {
      return false;
    }
    // iPadOS 13 and later reports the platform "MacIntel"; its touch points tell it from a Mac.
    return /iPhone|iPad|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function createSessionKeeper() {
    const wavBytes = new ArrayBuffer(WAV_HEADER_BYTES + SESSION_KEEPER_SAMPLE_COUNT);
    const view = new DataView(wavBytes);
    function writeTag(byteOffset, tag) {
      for (let charIndex = 0; charIndex < tag.length; charIndex++) {
        view.setUint8(byteOffset + charIndex, tag.charCodeAt(charIndex));
      }
    }
    // 8-bit mono PCM: one byte per sample, so the byte rate equals the sample rate and the block size is 1.
    writeTag(0, 'RIFF');
    view.setUint32(4, WAV_HEADER_BYTES - 8 + SESSION_KEEPER_SAMPLE_COUNT, true);
    writeTag(8, 'WAVE');
    writeTag(12, 'fmt ');
    view.setUint32(16, WAV_FORMAT_CHUNK_BYTES, true);
    view.setUint16(20, WAV_PCM_FORMAT, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SESSION_KEEPER_SAMPLE_RATE, true);
    view.setUint32(28, SESSION_KEEPER_SAMPLE_RATE, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    writeTag(36, 'data');
    view.setUint32(40, SESSION_KEEPER_SAMPLE_COUNT, true);
    new Uint8Array(wavBytes, WAV_HEADER_BYTES).fill(WAV_SILENT_8_BIT_SAMPLE);

    const keeper = document.createElement('audio');
    keeper.loop = true;
    keeper.setAttribute('playsinline', '');
    keeper.src = URL.createObjectURL(new Blob([wavBytes], { type: 'audio/wav' }));
    return keeper;
  }

  // An instrument's own patch, followed by the patches of its parts. A part takes its bus, level, and stereo position
  // from the instrument, so that a song mixes the instrument as one sound.
  function listPatches(instrument) {
    const parts = (instrument.parts || []).map(function (part) {
      return Object.assign({}, part.patch, {
        bus: part.patch.bus || instrument.bus,
        busGain: (instrument.busGain !== undefined ? instrument.busGain : 1) * (part.patch.busGain !== undefined ? part.patch.busGain : 1),
        pan: clampValue((instrument.pan || 0) + part.pan, -1, 1),
      });
    });
    return [instrument].concat(parts);
  }

  function songUsesWorklet(songDef) {
    if (!songDef || !songDef.instruments) {
      return false;
    }
    const instNames = Object.keys(songDef.instruments);
    for (let nameIndex = 0; nameIndex < instNames.length; nameIndex++) {
      const usesWorklet = listPatches(songDef.instruments[instNames[nameIndex]]).some(function (patch) {
        return patch.source && WORKLET_PROCESSOR_BY_TYPE[patch.source.type];
      });
      if (usesWorklet) {
        return true;
      }
    }
    return false;
  }

  function ensureWorkletLoaded(audioCtx) {
    if (!audioCtx || !audioCtx.audioWorklet || typeof audioCtx.audioWorklet.addModule !== 'function') {
      return Promise.reject(new Error('AudioWorklet requires HTTPS or http://localhost (unavailable over file://).'));
    }
    if (WORKLET_LOADED_BY_CTX && WORKLET_LOADED_BY_CTX.has(audioCtx)) {
      return WORKLET_LOADED_BY_CTX.get(audioCtx);
    }
    const loadPromise = audioCtx.audioWorklet.addModule(WORKLET_SCRIPT_URL);
    if (WORKLET_LOADED_BY_CTX) {
      WORKLET_LOADED_BY_CTX.set(audioCtx, loadPromise);
    }
    return loadPromise;
  }

  function createSoundboardImpulseBuffer(audioCtx) {
    const sampleRate = audioCtx.sampleRate;
    const totalSamples = Math.max(64, Math.ceil(sampleRate * SOUNDBOARD_DURATION_SECONDS));
    const impulseBuffer = audioCtx.createBuffer(2, totalSamples, sampleRate);
    const twoPiOverSr = (2 * Math.PI) / sampleRate;

    for (let channelIndex = 0; channelIndex < 2; channelIndex++) {
      const channelData = impulseBuffer.getChannelData(channelIndex);
      let lpState = 0;
      // Direct bridge coupling impulse with slight stereo offset.
      channelData[channelIndex === 0 ? 0 : 3] = 0.55;
      for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex++) {
        const elapsed = sampleIndex / sampleRate;
        const woodEnv = Math.exp(-18.5 * elapsed);
        const unitNoise = deterministicUnit(sampleIndex * 1.37 + channelIndex * 911 + 17) * 2 - 1;
        lpState += 0.22 * (unitNoise - lpState);
        let bodySum = lpState * woodEnv * 0.18;
        for (let modeIndex = 0; modeIndex < SOUNDBOARD_MODES_HZ.length; modeIndex++) {
          const modeHz = SOUNDBOARD_MODES_HZ[modeIndex] * (channelIndex === 0 ? 1.0 : 1.003);
          const modeDecay = Math.exp(-(10 + modeIndex * 3.5) * elapsed);
          bodySum += Math.sin(twoPiOverSr * modeHz * sampleIndex) * modeDecay * (0.045 / (1 + modeIndex * 0.22));
        }
        channelData[sampleIndex] += bodySum;
      }
    }
    return impulseBuffer;
  }

  function createGuitarBodyImpulseBuffer(audioCtx) {
    const sampleRate = audioCtx.sampleRate;
    const totalSamples = Math.max(64, Math.ceil(sampleRate * GUITAR_BODY_DURATION_SECONDS));
    const impulseBuffer = audioCtx.createBuffer(2, totalSamples, sampleRate);
    const twoPiOverSr = (2 * Math.PI) / sampleRate;

    for (let channelIndex = 0; channelIndex < 2; channelIndex++) {
      const channelData = impulseBuffer.getChannelData(channelIndex);
      let lpState = 0;
      channelData[channelIndex === 0 ? 0 : 2] = 0.58;
      for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex++) {
        const elapsed = sampleIndex / sampleRate;
        const woodEnv = Math.exp(-24.0 * elapsed);
        const unitNoise = deterministicUnit(sampleIndex * 1.73 + channelIndex * 613 + 29) * 2 - 1;
        lpState += 0.28 * (unitNoise - lpState);
        let bodySum = lpState * woodEnv * 0.14;
        for (let modeIndex = 0; modeIndex < GUITAR_BODY_MODES_HZ.length; modeIndex++) {
          const modeHz = GUITAR_BODY_MODES_HZ[modeIndex] * (channelIndex === 0 ? 1.0 : 1.004);
          const modeDecay = Math.exp(-(14 + modeIndex * 4.5) * elapsed);
          const modeWeight = modeIndex <= 1 ? 0.062 : (0.042 / (1 + modeIndex * 0.24));
          bodySum += Math.sin(twoPiOverSr * modeHz * sampleIndex) * modeDecay * modeWeight;
        }
        channelData[sampleIndex] += bodySum;
      }
    }
    return impulseBuffer;
  }

  const SECTION_LABELS = {
    hookIntro: 'Intro Hook',
    verseA: 'Verse 1',
    verseB: 'Verse 2',
    chorusA: 'Chorus',
    bridge: 'Bridge',
    chorusFinal: 'Final Chorus',
  };

  function midiToHz(midiNote) {
    return FREQ_A4_HZ * Math.pow(2, (midiNote - MIDI_A4) / SEMITONES_PER_OCTAVE);
  }

  function clampValue(value, minValue, maxValue) {
    return Math.min(maxValue, Math.max(minValue, value));
  }

  function deterministicUnit(seedIndex) {
    const sineValue = Math.sin(seedIndex * 12.9898 + 78.233) * 43758.5453;
    return sineValue - Math.floor(sineValue);
  }

  // mulberry32: returns a function that yields values in [0, 1), like Math.random.
  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function nextSeededUnit() {
      state = (state + 0x6D2B79F5) >>> 0;
      let mixed = state;
      mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createWhiteNoiseBuffer(audioCtx, durationSeconds, randomUnit) {
    const frameCount = Math.ceil(audioCtx.sampleRate * durationSeconds);
    const buffer = audioCtx.createBuffer(1, frameCount, audioCtx.sampleRate);
    const channelData = buffer.getChannelData(0);
    for (let sampleIndex = 0; sampleIndex < frameCount; sampleIndex++) {
      channelData[sampleIndex] = randomUnit() * 2 - 1;
    }
    return buffer;
  }

  function createStereoImpulseBuffer(audioCtx, randomUnit) {
    const sampleRate = audioCtx.sampleRate;
    const totalSamples = Math.ceil(sampleRate * REVERB_DURATION_SECONDS);
    const preDelaySamples = Math.floor(sampleRate * REVERB_PREDELAY_SECONDS);
    const impulseBuffer = audioCtx.createBuffer(2, totalSamples, sampleRate);

    for (let channelIndex = 0; channelIndex < 2; channelIndex++) {
      const channelData = impulseBuffer.getChannelData(channelIndex);
      let lowpassState = 0;
      for (let tapIndex = 0; tapIndex < EARLY_TAP_SECONDS.length; tapIndex++) {
        const tapOffset = (channelIndex === 0 ? 0 : 0.004) + EARLY_TAP_SECONDS[tapIndex];
        const tapSample = Math.floor(tapOffset * sampleRate);
        if (tapSample < totalSamples) {
          channelData[tapSample] += EARLY_TAP_GAINS[tapIndex] * (tapIndex % 2 === 0 ? 1 : -1);
        }
      }
      for (let sampleIndex = preDelaySamples; sampleIndex < totalSamples; sampleIndex++) {
        const elapsed = (sampleIndex - preDelaySamples) / sampleRate;
        const envelope = Math.exp(-REVERB_DECAY_RATE * elapsed);
        lowpassState += REVERB_DAMP_ALPHA * (randomUnit() * 2 - 1 - lowpassState);
        channelData[sampleIndex] += lowpassState * envelope * 0.45;
      }
    }
    return impulseBuffer;
  }

  function createCurve(drive, bias, normalize) {
    const curve = new Float32Array(WAVESHAPER_SAMPLES);
    const normFactor = normalize ? Math.tanh(drive) : 1;
    const biasOffset = bias ? Math.tanh(bias * drive) : 0;
    for (let sampleIndex = 0; sampleIndex < WAVESHAPER_SAMPLES; sampleIndex++) {
      const unitSample = (sampleIndex * 2) / (WAVESHAPER_SAMPLES - 1) - 1;
      curve[sampleIndex] = (Math.tanh((unitSample + bias) * drive) - biasOffset) / normFactor;
    }
    return curve;
  }

  function createPeriodicFromHarmonics(audioCtx, harmonics) {
    const realPart = new Float32Array(harmonics.length);
    const imagPart = new Float32Array(harmonics.length);
    for (let harmonicIndex = 0; harmonicIndex < harmonics.length; harmonicIndex++) {
      imagPart[harmonicIndex] = harmonics[harmonicIndex];
    }
    return audioCtx.createPeriodicWave(realPart, imagPart, { disableNormalization: false });
  }

  function createAudioEngine(existingAudioCtx, destinationNode, initialVolume, randomUnit) {
    let audioCtx = existingAudioCtx;
    if (!audioCtx) {
      const AudioCtor = rootScope.AudioContext || rootScope.webkitAudioContext;
      if (!AudioCtor) {
        throw new Error('Web Audio API is unavailable in this browser.');
      }
      audioCtx = new AudioCtor();
    }

    const outputTarget = destinationNode || audioCtx.destination;

    const masterInput = audioCtx.createGain();
    masterInput.gain.value = 1.0;

    const lowShelf = audioCtx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 95;
    lowShelf.gain.value = 1.5;

    const highShelf = audioCtx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 8500;
    highShelf.gain.value = 1.2;

    const compressor = audioCtx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.18;

    const limiterClip = audioCtx.createWaveShaper();
    limiterClip.curve = createCurve(SOFT_CLIP_DRIVE, 0, true);
    limiterClip.oversample = '2x';

    const masterGain = audioCtx.createGain();
    masterGain.gain.value = clampValue(initialVolume, 0, 1);

    masterInput.connect(lowShelf);
    lowShelf.connect(highShelf);
    highShelf.connect(compressor);
    compressor.connect(limiterClip);
    limiterClip.connect(masterGain);
    masterGain.connect(outputTarget);

    const reverbInput = audioCtx.createGain();
    const convolver = audioCtx.createConvolver();
    convolver.buffer = createStereoImpulseBuffer(audioCtx, randomUnit);
    const reverbReturn = audioCtx.createGain();
    reverbReturn.gain.value = 0.9;
    reverbInput.connect(convolver);
    convolver.connect(reverbReturn);
    reverbReturn.connect(masterInput);

    const delayInput = audioCtx.createGain();
    const leftDelay = audioCtx.createDelay(1.0);
    leftDelay.delayTime.value = DELAY_LEFT_SECONDS;
    const rightDelay = audioCtx.createDelay(1.0);
    rightDelay.delayTime.value = DELAY_RIGHT_SECONDS;

    const delayBandpass = audioCtx.createBiquadFilter();
    delayBandpass.type = 'bandpass';
    delayBandpass.frequency.value = DELAY_FILTER_HZ;
    delayBandpass.Q.value = DELAY_FILTER_Q;

    const crossFeedback = audioCtx.createGain();
    crossFeedback.gain.value = DELAY_FEEDBACK_GAIN;

    const leftPan = audioCtx.createStereoPanner();
    leftPan.pan.value = -0.65;
    const rightPan = audioCtx.createStereoPanner();
    rightPan.pan.value = 0.65;

    const delayReturn = audioCtx.createGain();
    delayReturn.gain.value = 0.85;

    delayInput.connect(leftDelay);
    leftDelay.connect(delayBandpass);
    delayBandpass.connect(rightDelay);
    rightDelay.connect(crossFeedback);
    crossFeedback.connect(leftDelay);
    leftDelay.connect(leftPan);
    rightDelay.connect(rightPan);
    leftPan.connect(delayReturn);
    rightPan.connect(delayReturn);
    delayReturn.connect(masterInput);

    return {
      audioCtx: audioCtx,
      masterInput: masterInput,
      masterGain: masterGain,
      reverbInput: reverbInput,
      delayInput: delayInput,
      noiseBuffer: createWhiteNoiseBuffer(audioCtx, NOISE_BUFFER_SECONDS, randomUnit),
      randomUnit: randomUnit,
      curves: {
        softClip: createCurve(SOFT_CLIP_DRIVE, 0, true),
        overdrive: createCurve(OVERDRIVE_DRIVE, OVERDRIVE_BIAS, false),
      },
      createWorkletNode: audioCtx.createWorkletNode || function (processor, options) {
        if (typeof rootScope.AudioWorkletNode !== 'function') {
          throw new Error('AudioWorkletNode is unavailable in this browser.');
        }
        return new rootScope.AudioWorkletNode(audioCtx, processor, options);
      },
      karplusCache: new Map(),
      modalCache: new Map(),
      ownsAudioContext: !existingAudioCtx,
      dispose: function () {
        masterInput.disconnect();
        lowShelf.disconnect();
        highShelf.disconnect();
        compressor.disconnect();
        limiterClip.disconnect();
        masterGain.disconnect();
        reverbInput.disconnect();
        convolver.disconnect();
        reverbReturn.disconnect();
        delayInput.disconnect();
        leftDelay.disconnect();
        delayBandpass.disconnect();
        rightDelay.disconnect();
        crossFeedback.disconnect();
        leftPan.disconnect();
        rightPan.disconnect();
        delayReturn.disconnect();
      },
    };
  }

  function getKarplusBuffer(engine, frequencyHz, durationSeconds, brightness) {
    const sampleRate = engine.audioCtx.sampleRate;
    const roundedFreq = Math.round(frequencyHz * 10) / 10;
    const roundedDur = Math.round(durationSeconds * 20) / 20;
    const roundedBright = Math.round(brightness * 20) / 20;
    const cacheKey = roundedFreq + ':' + roundedDur + ':' + roundedBright;
    const cached = engine.karplusCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const delayLength = Math.max(2, Math.round(sampleRate / frequencyHz));
    const totalSamples = Math.max(delayLength + 1, Math.ceil(sampleRate * durationSeconds));
    const buffer = engine.audioCtx.createBuffer(1, totalSamples, sampleRate);
    const outputData = buffer.getChannelData(0);
    const delayLine = new Float32Array(delayLength);

    let excitationPrev = 0;
    for (let lineIndex = 0; lineIndex < delayLength; lineIndex++) {
      const whiteSample = engine.randomUnit() * 2 - 1;
      excitationPrev = excitationPrev * (1 - brightness * 0.65) + whiteSample * (brightness * 0.65 + 0.35);
      delayLine[lineIndex] = excitationPrev;
    }

    const decayFactor = 0.992 + brightness * 0.0055;
    const blendWeight = 0.5 + (1 - brightness) * 0.35;
    let readIndex = 0;
    for (let sampleIndex = 0; sampleIndex < totalSamples; sampleIndex++) {
      const nextIndex = (readIndex + 1) % delayLength;
      const currentVal = delayLine[readIndex];
      outputData[sampleIndex] = currentVal;
      delayLine[readIndex] = decayFactor * (currentVal * blendWeight + delayLine[nextIndex] * (1 - blendWeight));
      readIndex = nextIndex;
    }

    engine.karplusCache.set(cacheKey, buffer);
    return buffer;
  }

  function getModalBuffer(engine, baseHz, durationSeconds, sourceSpec) {
    const sampleRate = engine.audioCtx.sampleRate;
    const roundedFreq = Math.round(baseHz * 10) / 10;
    const roundedDur = Math.round(durationSeconds * 20) / 20;
    const modeSignature = sourceSpec.modes.map(function (mode) {
      return mode.ratio + ',' + mode.gain + ',' + mode.decay;
    }).join('|');
    const cacheKey = roundedFreq + ':' + roundedDur + ':' + (sourceSpec.pitchDrop || 0) + ':' + (sourceSpec.exciterMix || 0) + ':' + modeSignature;
    const cached = engine.modalCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const totalSamples = Math.max(64, Math.ceil(sampleRate * durationSeconds));
    const buffer = engine.audioCtx.createBuffer(1, totalSamples, sampleRate);
    const outputData = buffer.getChannelData(0);
    const exciterSamples = Math.min(totalSamples, Math.max(16, Math.round(sampleRate * (sourceSpec.exciterSec || 0.008))));
    const exciterMix = sourceSpec.exciterMix !== undefined ? sourceSpec.exciterMix : 0.25;
    const exciterSmooth = sourceSpec.exciterBright !== undefined ? clampValue(sourceSpec.exciterBright, 0.05, 1) : 0.45;
    const pitchDrop = sourceSpec.pitchDrop || 0;
    const pitchDropRate = sourceSpec.pitchDropSec ? (1 / sourceSpec.pitchDropSec) : 14;

    let exciterState = 0;
    for (let sampleIdx = 0; sampleIdx < exciterSamples; sampleIdx++) {
      const env = Math.sin((Math.PI * sampleIdx) / exciterSamples);
      const rawNoise = engine.randomUnit() * 2 - 1;
      exciterState += exciterSmooth * (rawNoise - exciterState);
      outputData[sampleIdx] = exciterState * env * exciterMix;
    }

    const modes = sourceSpec.modes;
    const twoPiOverSr = (2 * Math.PI) / sampleRate;
    for (let modeIdx = 0; modeIdx < modes.length; modeIdx++) {
      const mode = modes[modeIdx];
      const modeFreq = baseHz * mode.ratio;
      if (modeFreq >= sampleRate * 0.46) {
        continue;
      }
      const modeGain = mode.gain;
      const decayRate = 1 / Math.max(0.01, mode.decay);
      let phase = (engine.randomUnit() - 0.5) * 0.4;
      for (let sampleIdx = 0; sampleIdx < totalSamples; sampleIdx++) {
        const elapsed = sampleIdx / sampleRate;
        const env = Math.exp(-decayRate * elapsed) * (1 - Math.exp(-elapsed / 0.0025));
        const instFreq = pitchDrop > 0
          ? modeFreq * (1 + pitchDrop * Math.exp(-pitchDropRate * elapsed))
          : modeFreq;
        phase += twoPiOverSr * instFreq;
        outputData[sampleIdx] += Math.sin(phase) * modeGain * env;
      }
    }

    let peakVal = 0;
    for (let sampleIdx = 0; sampleIdx < totalSamples; sampleIdx++) {
      const absVal = Math.abs(outputData[sampleIdx]);
      if (absVal > peakVal) {
        peakVal = absVal;
      }
    }
    if (peakVal > 1.0) {
      const scale = 0.96 / peakVal;
      for (let sampleIdx = 0; sampleIdx < totalSamples; sampleIdx++) {
        outputData[sampleIdx] *= scale;
      }
    }

    engine.modalCache.set(cacheKey, buffer);
    return buffer;
  }

  function buildSongBuses(engine, song) {
    const audioCtx = engine.audioCtx;
    const songBus = audioCtx.createGain();
    songBus.gain.value = GAIN_FLOOR;
    songBus.connect(engine.masterInput);

    const reverbSend = audioCtx.createGain();
    reverbSend.gain.value = song.reverbSend;
    reverbSend.connect(engine.reverbInput);

    const delaySend = audioCtx.createGain();
    delaySend.gain.value = song.delaySend;
    delaySend.connect(engine.delayInput);

    const dryBus = audioCtx.createGain();
    dryBus.connect(songBus);

    const wetBus = audioCtx.createGain();
    wetBus.connect(songBus);
    wetBus.connect(reverbSend);

    const delayBus = audioCtx.createGain();
    delayBus.connect(songBus);
    delayBus.connect(reverbSend);
    delayBus.connect(delaySend);

    const pumpBus = audioCtx.createGain();
    pumpBus.gain.value = 1.0;
    pumpBus.connect(songBus);
    pumpBus.connect(reverbSend);

    return {
      songBus: songBus,
      dry: dryBus,
      wet: wetBus,
      delay: delayBus,
      pump: pumpBus,
      reverbSend: reverbSend,
      delaySend: delaySend,
    };
  }

  function hasRelativeCutoff(stage) {
    return stage.freqMult !== undefined || stage.freqEndMult !== undefined;
  }

  function applyFilterChain(audioCtx, inputNode, chainSpecs, startTime, releaseEnd, nodesToDisconnect, noteHz) {
    let currentNode = inputNode;
    if (!chainSpecs || chainSpecs.length === 0) {
      return currentNode;
    }
    for (let stageIndex = 0; stageIndex < chainSpecs.length; stageIndex++) {
      const spec = chainSpecs[stageIndex];
      if (spec.type === 'shaper') {
        const preGain = audioCtx.createGain();
        preGain.gain.value = spec.drive;
        const shaper = audioCtx.createWaveShaper();
        shaper.curve = spec.curveData;
        shaper.oversample = '2x';
        currentNode.connect(preGain);
        preGain.connect(shaper);
        nodesToDisconnect.push(preGain, shaper);
        currentNode = shaper;
      } else if (spec.type === 'filter') {
        const filterNode = audioCtx.createBiquadFilter();
        filterNode.type = spec.filterType;
        const nyquist = audioCtx.sampleRate / 2;
        const startHz = spec.freqMult !== undefined ? Math.min(nyquist, spec.freqMult * noteHz) : spec.freq;
        const endHz = spec.freqEndMult !== undefined ? Math.min(nyquist, spec.freqEndMult * noteHz) : spec.freqEnd;
        filterNode.frequency.setValueAtTime(startHz, startTime);
        if (endHz > 0) {
          filterNode.frequency.exponentialRampToValueAtTime(endHz, releaseEnd);
        }
        if (spec.qFactor !== undefined) {
          filterNode.Q.value = spec.qFactor;
        }
        if (spec.gainDb !== undefined) {
          filterNode.gain.value = spec.gainDb;
        }
        currentNode.connect(filterNode);
        nodesToDisconnect.push(filterNode);
        currentNode = filterNode;
      }
    }
    return currentNode;
  }

  function syncWorkletPort(workletPort) {
    return new Promise(function (resolve) {
      function handleReply(msgEvent) {
        if (msgEvent.data && msgEvent.data.type === 'synced') {
          workletPort.removeEventListener('message', handleReply);
          resolve();
        }
      }
      workletPort.addEventListener('message', handleReply);
      workletPort.start();
      workletPort.postMessage({ type: 'sync' });
    });
  }

  // Layer 2: Patch Evaluator compiles declarative instrument patches into a
  // trigger(event, startTime, stepSeconds, velocityScale) runtime.
  function createSongRuntime(engine, buses, instruments, offlineCleanupQueue) {
    const audioCtx = engine.audioCtx;
    const compiled = Object.create(null);
    const instrumentMuteGains = Object.create(null);
    const sharedNodesToDispose = [];
    const noteWorklets = new Map();
    const instrumentNames = Object.keys(instruments);
    const patchByName = Object.create(null);
    const patchNamesByInstrument = Object.create(null);
    instrumentNames.forEach(function (instName) {
      patchNamesByInstrument[instName] = listPatches(instruments[instName]).map(function (patch, patchIndex) {
        const patchName = patchIndex === 0 ? instName : instName + '/part' + patchIndex;
        patchByName[patchName] = patch;
        return patchName;
      });
    });
    const patchNames = Object.keys(patchByName);

    function createWorklet(processor, note) {
      return engine.createWorkletNode(processor, {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { note },
      });
    }

    function releaseWorklet(node) {
      const nodes = noteWorklets.get(node);
      if (!nodes) return;
      node.port.close();
      for (const item of nodes) item.disconnect();
      noteWorklets.delete(node);
    }

    for (let nameIndex = 0; nameIndex < patchNames.length; nameIndex++) {
      const instName = patchNames[nameIndex];
      const rawPatch = patchByName[instName];
      const compiledChain = (rawPatch.chain || []).map(function (stage) {
        if (stage.type === 'shaper') {
          const curveData = engine.curves[stage.curve] || engine.curves.overdrive;
          return Object.assign({}, stage, { curveData: curveData });
        }
        return stage;
      });
      const periodicWave = (rawPatch.source && rawPatch.source.type === 'periodic')
        ? createPeriodicFromHarmonics(audioCtx, rawPatch.source.harmonics)
        : null;
      const hasDynamicChain = compiledChain.some(function (stage) {
        return stage.type === 'filter' && (stage.freqEnd > 0 || hasRelativeCutoff(stage));
      });
      const sourceSpec = rawPatch.source || {};
      const workletProcessorName = WORKLET_PROCESSOR_BY_TYPE[sourceSpec.type] || null;
      const targetBus = buses[rawPatch.bus] || buses.wet;
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 1.0;
      muteGain.connect(targetBus);
      sharedNodesToDispose.push(muteGain);
      instrumentMuteGains[instName] = muteGain;
      const destBus = muteGain;
      const panValue = rawPatch.pan || 0;

      // Build one persistent per-instrument output bus (static filter/shaper chain + panner)
      // when the patch has no per-note filter sweeps, avoiding per-note filter/shaper/panner allocation.
      let sharedBus = null;
      let sharedPanner = null;
      let postChainBus = destBus;
      if (!hasDynamicChain || workletProcessorName) {
        // Dynamic worklet voices feed the shared body, gain and pan after
        // their individual effects. Never run the chain a second time.
        const busChain = hasDynamicChain ? [] : compiledChain;
        if (busChain.length > 0 || Math.abs(panValue) > 0.01 || rawPatch.busGain !== undefined) {
          const entryNode = audioCtx.createGain();
          entryNode.gain.value = 1.0;
          sharedNodesToDispose.push(entryNode);
          let tailNode = applyFilterChain(audioCtx, entryNode, busChain, 0, 0, sharedNodesToDispose);
          if (rawPatch.busGain !== undefined) {
            const outGainNode = audioCtx.createGain();
            outGainNode.gain.value = rawPatch.busGain;
            tailNode.connect(outGainNode);
            sharedNodesToDispose.push(outGainNode);
            tailNode = outGainNode;
          }
          if (Math.abs(panValue) > 0.01) {
            const pannerNode = audioCtx.createStereoPanner();
            pannerNode.pan.value = clampValue(panValue, -1, 1);
            tailNode.connect(pannerNode);
            pannerNode.connect(destBus);
            sharedNodesToDispose.push(pannerNode);
            postChainBus = pannerNode;
          } else {
            tailNode.connect(destBus);
          }
          sharedBus = entryNode;
        } else {
          sharedBus = destBus;
        }
      } else if (Math.abs(panValue) > 0.01) {
        sharedPanner = audioCtx.createStereoPanner();
        sharedPanner.pan.value = clampValue(panValue, -1, 1);
        sharedPanner.connect(destBus);
        sharedNodesToDispose.push(sharedPanner);
        postChainBus = sharedPanner;
      }

      const needsSumBus = Boolean(rawPatch.layer || sourceSpec.bodyWave);
      const needsMainMix = Boolean(sourceSpec.mainMix !== undefined && sourceSpec.mainMix !== 1.0);
      let workletInput = null;
      if (workletProcessorName) {
        workletInput = hasDynamicChain ? audioCtx.createGain() : createWorklet(workletProcessorName);
        if (sourceSpec.type === 'bankPiano') {
          if (!engine.soundboardImpulse) {
            engine.soundboardImpulse = createSoundboardImpulseBuffer(audioCtx);
          }
          const soundboardConvolver = audioCtx.createConvolver();
          soundboardConvolver.buffer = engine.soundboardImpulse;
          const soundboardWet = audioCtx.createGain();
          soundboardWet.gain.value = sourceSpec.soundboardMix !== undefined ? sourceSpec.soundboardMix : 0.65;
          const soundboardDry = audioCtx.createGain();
          soundboardDry.gain.value = 1.0 - soundboardWet.gain.value * 0.45;
          workletInput.connect(soundboardDry);
          soundboardDry.connect(sharedBus);
          workletInput.connect(soundboardConvolver);
          soundboardConvolver.connect(soundboardWet);
          soundboardWet.connect(sharedBus);
          sharedNodesToDispose.push(workletInput, soundboardDry, soundboardConvolver, soundboardWet);
        } else if (sourceSpec.type === 'acousticGuitar') {
          if (!engine.guitarBodyImpulse) {
            engine.guitarBodyImpulse = createGuitarBodyImpulseBuffer(audioCtx);
          }
          const bodyConvolver = audioCtx.createConvolver();
          bodyConvolver.buffer = engine.guitarBodyImpulse;
          const bodyWet = audioCtx.createGain();
          bodyWet.gain.value = sourceSpec.bodyMix !== undefined ? sourceSpec.bodyMix : 0.72;
          const bodyDry = audioCtx.createGain();
          bodyDry.gain.value = 1.0 - bodyWet.gain.value * 0.45;
          workletInput.connect(bodyDry);
          bodyDry.connect(sharedBus);
          workletInput.connect(bodyConvolver);
          bodyConvolver.connect(bodyWet);
          bodyWet.connect(sharedBus);
          sharedNodesToDispose.push(workletInput, bodyDry, bodyConvolver, bodyWet);
        } else {
          workletInput.connect(sharedBus);
          sharedNodesToDispose.push(workletInput);
        }
      }

      compiled[instName] = Object.assign({}, rawPatch, {
        compiledChain: compiledChain,
        periodicWave: periodicWave,
        hasDynamicChain: hasDynamicChain,
        destBus: destBus,
        sharedBus: sharedBus,
        sharedPanner: sharedPanner,
        postChainBus: postChainBus,
        needsSumBus: needsSumBus,
        needsMainMix: needsMainMix,
        workletProcessorName,
        workletInput,
        workletNode: hasDynamicChain ? null : workletInput,
      });
    }

    function triggerSingleNote(patch, midiNote, bendToMidi, bendSeconds, startTime, durationSeconds, gainLevel, panOverride, panToOverride, vibratoCents, muteOverride) {
      const sourceSpec = patch.source;
      const envSpec = patch.env || {};
      const safeDur = Math.max(0.04, durationSeconds);
      const releaseTail = envSpec.release !== undefined ? envSpec.release : 0.04;
      const releaseEnd = startTime + safeDur + releaseTail;
      if (patch.workletInput) {
        const startSample = Math.max(0, Math.round(startTime * audioCtx.sampleRate));
        const releaseSample = Math.max(startSample + 64, Math.round((startTime + safeDur) * audioCtx.sampleRate));
        const note = {
          type: 'noteOn',
          midiNote: midiNote !== null && midiNote !== undefined ? midiNote : 60,
          velocity: gainLevel,
          startSample, releaseSample,
          pluckPos: sourceSpec.pluckPos,
          style: sourceSpec.style,
          quality: sourceSpec.quality,
          pickupPos: sourceSpec.pickupPos,
          mute: muteOverride !== undefined ? muteOverride : sourceSpec.mute,
          bendTo: bendToMidi, bendSec: bendSeconds,
          vibratoCents,
        };
        if (patch.workletNode) {
          patch.workletNode.port.postMessage(note);
        } else {
          const voice = createWorklet(patch.workletProcessorName, note);
          const nodes = [voice];
          noteWorklets.set(voice, nodes);
          voice.port.onmessage = ({ data }) => {
            if (data.type === 'ended') releaseWorklet(voice);
          };
          const output = applyFilterChain(audioCtx, voice, patch.compiledChain, startTime, releaseEnd, nodes, midiToHz(note.midiNote));
          output.connect(patch.workletInput);
        }
        return;
      }
      const nodesToDisconnect = [];
      const stoppableSources = [];

      const envGain = audioCtx.createGain();
      const attackSeconds = envSpec.attack !== undefined ? envSpec.attack : 0.006;
      const holdRatio = envSpec.holdRatio !== undefined ? envSpec.holdRatio : 0.72;
      const sustainRatio = envSpec.sustainRatio !== undefined ? envSpec.sustainRatio : 0.85;
      envGain.gain.setValueAtTime(GAIN_FLOOR, startTime);
      envGain.gain.linearRampToValueAtTime(gainLevel, startTime + Math.min(attackSeconds, safeDur * 0.35));
      if (holdRatio > 0) {
        envGain.gain.setValueAtTime(gainLevel * sustainRatio, startTime + safeDur * holdRatio);
      }
      envGain.gain.exponentialRampToValueAtTime(GAIN_FLOOR, releaseEnd);
      nodesToDisconnect.push(envGain);

      // Route envelope output to the shared per-instrument bus when available.
      const hasDynamicPan = panOverride !== undefined || panToOverride !== undefined;
      const useSharedBus = !patch.hasDynamicChain && !hasDynamicPan;
      const needsPerNoteChain = !useSharedBus && (patch.compiledChain.length > 0 || patch.busGain !== undefined);
      let sourceTarget = envGain;
      let sumBus = null;

      if (patch.hasDynamicChain || needsPerNoteChain || patch.trem || patch.needsSumBus) {
        sumBus = audioCtx.createGain();
        sumBus.gain.value = 1.0;
        nodesToDisconnect.push(sumBus);
        sourceTarget = sumBus;
      }

      const fromHz = midiNote !== null && midiNote !== undefined ? midiToHz(midiNote) : (sourceSpec.startHz || 200);
      const toHz = bendToMidi !== null && bendToMidi !== undefined ? midiToHz(bendToMidi) : (sourceSpec.endHz || fromHz);

      if (sourceSpec.type === 'phonemes') {
        const voice = audioCtx.createBufferSource();
        voice.buffer = rootScope.Phonemes.render(audioCtx, sourceSpec, fromHz, toHz, safeDur);
        voice.connect(sourceTarget);
        nodesToDisconnect.push(voice);
        stoppableSources.push({ node: voice, stopTime: releaseEnd });
      } else if (sourceSpec.type === 'karplus') {
        const bufferDur = Math.max(0.16, safeDur + releaseTail);
        const bufSrc = audioCtx.createBufferSource();
        bufSrc.buffer = getKarplusBuffer(engine, fromHz, bufferDur, sourceSpec.brightness);
        bufSrc.connect(sourceTarget);
        nodesToDisconnect.push(bufSrc);
        stoppableSources.push({ node: bufSrc, stopTime: startTime + bufferDur + 0.01 });
      } else if (sourceSpec.type === 'modal') {
        const bufferDur = Math.max(0.14, safeDur + releaseTail);
        const bufSrc = audioCtx.createBufferSource();
        bufSrc.buffer = getModalBuffer(engine, fromHz, bufferDur, sourceSpec);
        bufSrc.connect(sourceTarget);
        nodesToDisconnect.push(bufSrc);
        stoppableSources.push({ node: bufSrc, stopTime: startTime + bufferDur + 0.01 });
      } else if (sourceSpec.type === 'fm') {
        const carrierOsc = audioCtx.createOscillator();
        const modOsc = audioCtx.createOscillator();
        const modGain = audioCtx.createGain();
        carrierOsc.type = 'sine';
        modOsc.type = 'sine';
        carrierOsc.frequency.setValueAtTime(fromHz, startTime);
        modOsc.frequency.setValueAtTime(fromHz * sourceSpec.modRatio, startTime);
        const peakIndex = Math.max(1, fromHz * sourceSpec.modIndexPeak);
        modGain.gain.setValueAtTime(peakIndex, startTime);
        modGain.gain.exponentialRampToValueAtTime(Math.max(1, peakIndex * 0.08), startTime + Math.min(sourceSpec.modDecay, safeDur));
        modOsc.connect(modGain);
        modGain.connect(carrierOsc.frequency);
        carrierOsc.connect(sourceTarget);
        nodesToDisconnect.push(carrierOsc, modOsc, modGain);
        stoppableSources.push({ node: carrierOsc, stopTime: releaseEnd + 0.02 });
        stoppableSources.push({ node: modOsc, stopTime: releaseEnd + 0.02 });
      } else if (sourceSpec.type === 'periodic' || sourceSpec.type === 'osc') {
        const startOscHz = sourceSpec.pitchStartMult ? fromHz * sourceSpec.pitchStartMult : fromHz;
        const targetOscHz = sourceSpec.pitchStartMult ? fromHz : toHz;
        const detuneList = Array.isArray(sourceSpec.detuneCents) && sourceSpec.detuneCents.length > 0
          ? sourceSpec.detuneCents
          : [0];
        const oscTargets = [];
        for (let detIdx = 0; detIdx < detuneList.length; detIdx++) {
          const mainOsc = audioCtx.createOscillator();
          if (sourceSpec.type === 'periodic') {
            mainOsc.setPeriodicWave(patch.periodicWave);
          } else {
            mainOsc.type = sourceSpec.wave;
          }
          mainOsc.frequency.setValueAtTime(startOscHz, startTime);
          if (detuneList[detIdx] !== 0) {
            mainOsc.detune.setValueAtTime(detuneList[detIdx], startTime);
          }
          if (Math.abs(targetOscHz - startOscHz) > 0.25) {
            const rampSeconds = bendSeconds > 0 ? bendSeconds : (sourceSpec.pitchDecay || 0.08);
            mainOsc.frequency.exponentialRampToValueAtTime(targetOscHz, startTime + Math.min(Math.max(0.015, rampSeconds), safeDur * 0.85));
          }
          if (patch.needsMainMix) {
            const mainMix = audioCtx.createGain();
            mainMix.gain.value = sourceSpec.mainMix;
            mainOsc.connect(mainMix);
            mainMix.connect(sourceTarget);
            nodesToDisconnect.push(mainOsc, mainMix);
          } else {
            mainOsc.connect(sourceTarget);
            nodesToDisconnect.push(mainOsc);
          }
          stoppableSources.push({ node: mainOsc, stopTime: releaseEnd + 0.02 });
          oscTargets.push(mainOsc);
        }

        if (sourceSpec.bodyWave) {
          const bodyOsc = audioCtx.createOscillator();
          bodyOsc.type = sourceSpec.bodyWave;
          const detuneMult = sourceSpec.bodyRatio || 1.002;
          bodyOsc.frequency.setValueAtTime(fromHz * detuneMult, startTime);
          if (Math.abs(toHz - fromHz) > 0.25) {
            const rampSeconds = bendSeconds > 0 ? bendSeconds : 0.08;
            bodyOsc.frequency.exponentialRampToValueAtTime(toHz * detuneMult, startTime + Math.min(Math.max(0.015, rampSeconds), safeDur * 0.85));
          }
          const bodyMix = audioCtx.createGain();
          bodyMix.gain.value = sourceSpec.bodyMix !== undefined ? sourceSpec.bodyMix : 0.58;
          bodyOsc.connect(bodyMix);
          bodyMix.connect(sourceTarget);
          nodesToDisconnect.push(bodyOsc, bodyMix);
          stoppableSources.push({ node: bodyOsc, stopTime: releaseEnd + 0.02 });
          oscTargets.push(bodyOsc);
        }

        if (patch.vib) {
          const vibLfo = audioCtx.createOscillator();
          const vibGain = audioCtx.createGain();
          vibLfo.type = 'sine';
          vibLfo.frequency.setValueAtTime(patch.vib.rate, startTime);
          vibGain.gain.setValueAtTime(patch.vib.startDepth || 0, startTime);
          vibGain.gain.linearRampToValueAtTime(toHz * patch.vib.depthRatio, startTime + Math.min(patch.vib.ramp, safeDur * 0.55));
          vibLfo.connect(vibGain);
          for (let targetIndex = 0; targetIndex < oscTargets.length; targetIndex++) {
            vibGain.connect(oscTargets[targetIndex].frequency);
          }
          nodesToDisconnect.push(vibLfo, vibGain);
          stoppableSources.push({ node: vibLfo, stopTime: releaseEnd + 0.02 });
        }
      } else if (sourceSpec.type === 'noise') {
        const noiseSrc = audioCtx.createBufferSource();
        noiseSrc.buffer = engine.noiseBuffer;
        noiseSrc.loop = Boolean(sourceSpec.loop);
        if (sourceSpec.gain !== undefined && sourceSpec.gain !== 1) {
          const noiseGain = audioCtx.createGain();
          noiseGain.gain.value = sourceSpec.gain;
          noiseSrc.connect(noiseGain);
          noiseGain.connect(sourceTarget);
          nodesToDisconnect.push(noiseGain);
        } else {
          noiseSrc.connect(sourceTarget);
        }
        nodesToDisconnect.push(noiseSrc);
        stoppableSources.push({ node: noiseSrc, stopTime: releaseEnd + 0.02, offset: engine.randomUnit() * 0.4 });
      } else if (sourceSpec.type === 'metal') {
        const clusterGain = audioCtx.createGain();
        clusterGain.gain.value = sourceSpec.clusterGain !== undefined ? sourceSpec.clusterGain : 0.14;
        clusterGain.connect(sourceTarget);
        nodesToDisconnect.push(clusterGain);
        for (let ratioIndex = 0; ratioIndex < sourceSpec.ratios.length; ratioIndex++) {
          const metalOsc = audioCtx.createOscillator();
          metalOsc.type = 'square';
          metalOsc.frequency.value = sourceSpec.ratios[ratioIndex] * sourceSpec.multiplier;
          metalOsc.connect(clusterGain);
          nodesToDisconnect.push(metalOsc);
          stoppableSources.push({ node: metalOsc, stopTime: releaseEnd + 0.02 });
        }
      }

      if (patch.layer) {
        const layerSpec = patch.layer;
        if (layerSpec.type === 'noise') {
          const layerSrc = audioCtx.createBufferSource();
          layerSrc.buffer = engine.noiseBuffer;
          const layerFilter = audioCtx.createBiquadFilter();
          layerFilter.type = layerSpec.filter.filterType;
          layerFilter.frequency.value = layerSpec.filter.freq;
          if (layerSpec.filter.qFactor !== undefined) {
            layerFilter.Q.value = layerSpec.filter.qFactor;
          }
          const layerGain = audioCtx.createGain();
          layerGain.gain.setValueAtTime(layerSpec.gain, startTime);
          layerGain.gain.exponentialRampToValueAtTime(Math.max(GAIN_FLOOR, layerSpec.endGain || 0.012), startTime + Math.min(layerSpec.decay, safeDur));
          layerSrc.connect(layerFilter);
          layerFilter.connect(layerGain);
          layerGain.connect(sourceTarget);
          nodesToDisconnect.push(layerSrc, layerFilter, layerGain);
          stoppableSources.push({ node: layerSrc, stopTime: releaseEnd + 0.02, offset: engine.randomUnit() * 0.35 });
        } else if (layerSpec.type === 'karplus') {
          const pickDur = Math.min(layerSpec.maxDur, safeDur + 0.08);
          const pickSrc = audioCtx.createBufferSource();
          pickSrc.buffer = getKarplusBuffer(engine, fromHz, pickDur, layerSpec.brightness);
          const pickGain = audioCtx.createGain();
          pickGain.gain.setValueAtTime(layerSpec.gain, startTime);
          pickGain.gain.exponentialRampToValueAtTime(Math.max(GAIN_FLOOR, layerSpec.endGain || 0.05), startTime + Math.min(layerSpec.decay, safeDur * 0.5));
          pickSrc.connect(pickGain);
          pickGain.connect(sourceTarget);
          nodesToDisconnect.push(pickSrc, pickGain);
          stoppableSources.push({ node: pickSrc, stopTime: Math.min(releaseEnd + 0.02, startTime + pickDur + 0.02) });
        } else if (layerSpec.type === 'tone') {
          const toneOsc = audioCtx.createOscillator();
          toneOsc.type = layerSpec.wave || 'triangle';
          toneOsc.frequency.setValueAtTime(layerSpec.startHz, startTime);
          if (layerSpec.endHz) {
            toneOsc.frequency.exponentialRampToValueAtTime(layerSpec.endHz, startTime + layerSpec.decay);
          }
          const toneGain = audioCtx.createGain();
          if (layerSpec.bypassChain) {
            toneGain.gain.setValueAtTime(gainLevel * layerSpec.gain, startTime);
            toneGain.gain.exponentialRampToValueAtTime(GAIN_FLOOR, startTime + layerSpec.decay);
            toneOsc.connect(toneGain);
            toneGain.connect(patch.postChainBus);
          } else {
            toneGain.gain.setValueAtTime(layerSpec.gain, startTime);
            toneGain.gain.exponentialRampToValueAtTime(GAIN_FLOOR, startTime + layerSpec.decay);
            toneOsc.connect(toneGain);
            toneGain.connect(sourceTarget);
          }
          nodesToDisconnect.push(toneOsc, toneGain);
          stoppableSources.push({ node: toneOsc, stopTime: startTime + layerSpec.decay + 0.02 });
        }
      }

      if (sumBus !== null) {
        let midNode = (patch.hasDynamicChain || needsPerNoteChain)
          ? applyFilterChain(audioCtx, sumBus, patch.compiledChain, startTime, releaseEnd, nodesToDisconnect, fromHz)
          : sumBus;
        if (needsPerNoteChain && patch.busGain !== undefined) {
          const noteBusGain = audioCtx.createGain();
          noteBusGain.gain.value = patch.busGain;
          midNode.connect(noteBusGain);
          nodesToDisconnect.push(noteBusGain);
          midNode = noteBusGain;
        }
        if (patch.trem) {
          const tremBus = audioCtx.createGain();
          tremBus.gain.value = patch.trem.baseGain !== undefined ? patch.trem.baseGain : 1.0;
          const tremLfo = audioCtx.createOscillator();
          const tremGain = audioCtx.createGain();
          tremLfo.type = patch.trem.wave || 'sine';
          tremLfo.frequency.setValueAtTime(patch.trem.rate, startTime);
          const rampTime = patch.trem.ramp !== undefined ? patch.trem.ramp : 0;
          if (rampTime > 0) {
            tremGain.gain.setValueAtTime(0.0, startTime);
            tremGain.gain.linearRampToValueAtTime(patch.trem.depth, startTime + Math.min(rampTime, safeDur * 0.5));
          } else {
            tremGain.gain.setValueAtTime(patch.trem.depth, startTime);
          }
          tremLfo.connect(tremGain);
          tremGain.connect(tremBus.gain);
          midNode.connect(tremBus);
          nodesToDisconnect.push(tremBus, tremLfo, tremGain);
          stoppableSources.push({ node: tremLfo, stopTime: releaseEnd + 0.02 });
          midNode = tremBus;
        }
        midNode.connect(envGain);
      }

      if (useSharedBus) {
        envGain.connect(patch.sharedBus);
      } else if (hasDynamicPan) {
        const startPan = clampValue(panOverride !== undefined ? panOverride : (patch.pan || 0), -1, 1);
        const endPan = panToOverride !== undefined ? clampValue(panToOverride, -1, 1) : startPan;
        if (Math.abs(startPan) > 0.01 || Math.abs(endPan) > 0.01 || Math.abs(endPan - startPan) > 0.01) {
          const panner = audioCtx.createStereoPanner();
          panner.pan.setValueAtTime(startPan, startTime);
          if (Math.abs(endPan - startPan) > 0.001) {
            panner.pan.linearRampToValueAtTime(endPan, startTime + safeDur);
          }
          envGain.connect(panner);
          panner.connect(patch.destBus);
          nodesToDisconnect.push(panner);
        } else {
          envGain.connect(patch.destBus);
        }
      } else if (patch.sharedPanner) {
        envGain.connect(patch.sharedPanner);
      } else {
        envGain.connect(patch.destBus);
      }

      if (offlineCleanupQueue) {
        let maxStopTime = releaseEnd + 0.05;
        for (let srcIndex = 0; srcIndex < stoppableSources.length; srcIndex++) {
          if (stoppableSources[srcIndex].stopTime > maxStopTime) {
            maxStopTime = stoppableSources[srcIndex].stopTime;
          }
        }
        offlineCleanupQueue.push({ stopTime: maxStopTime, nodes: nodesToDisconnect });
      } else if (stoppableSources.length > 0) {
        stoppableSources[0].node.onended = function () {
          for (let nodeIndex = 0; nodeIndex < nodesToDisconnect.length; nodeIndex++) {
            nodesToDisconnect[nodeIndex].disconnect();
          }
        };
      }
      for (let srcIndex = 0; srcIndex < stoppableSources.length; srcIndex++) {
        const entry = stoppableSources[srcIndex];
        if (entry.offset !== undefined) {
          entry.node.start(startTime, entry.offset);
        } else {
          entry.node.start(startTime);
        }
        entry.node.stop(entry.stopTime);
      }
    }

    function trigger(event, startTime, stepSeconds, velocityScale, transposeSemitones) {
      const patch = compiled[event.inst];
      if (!patch) {
        throw new Error('Unknown instrument in score: ' + String(event.inst));
      }
      const isPitched = patch.source && patch.source.type !== 'noise' && patch.source.type !== 'metal' && patch.source.startHz === undefined && event.inst !== 'rim';
      const shift = (isPitched && transposeSemitones) ? transposeSemitones : 0;
      const baseGain = (event.vel !== undefined ? event.vel : (patch.defaultGain || 0.2)) * velocityScale;
      const durationSeconds = event.durSec !== undefined
        ? event.durSec
        : (event.dur !== undefined ? stepSeconds * event.dur : (patch.defaultDurSec || stepSeconds));

      if (event.duck) {
        const duckTarget = buses[event.duck.bus] || buses.pump;
        duckTarget.gain.cancelScheduledValues(startTime);
        duckTarget.gain.setValueAtTime(event.duck.depth, startTime);
        duckTarget.gain.exponentialRampToValueAtTime(1.0, startTime + event.duck.release);
      }

      if (event.grace !== undefined) {
        const graceDur = event.graceDur !== undefined ? stepSeconds * event.graceDur : stepSeconds * 0.45;
        const graceGain = baseGain * (event.graceVelRatio !== undefined ? event.graceVelRatio : 0.78);
        triggerSingleNote(patch, event.grace + shift, null, 0, startTime, graceDur, graceGain, event.pan, event.panTo, undefined, event.mute);
      }

      const mainStart = startTime + (event.graceOffset || 0);
      if (Array.isArray(event.notes)) {
        const strumSeconds = event.strum || 0;
        const noteCount = event.notes.length;
        for (let noteIndex = 0; noteIndex < noteCount; noteIndex++) {
          const orderIndex = strumSeconds >= 0 ? noteIndex : noteCount - 1 - noteIndex;
          const noteStart = mainStart + orderIndex * Math.abs(strumSeconds);
          triggerSingleNote(patch, event.notes[noteIndex] + shift, null, 0, noteStart, durationSeconds, baseGain, event.pan, event.panTo, undefined, event.mute);
        }
      } else {
        triggerSingleNote(
          patch,
          event.note !== undefined ? event.note + shift : null,
          event.bendTo !== undefined ? event.bendTo + shift : null,
          event.bendSec || 0,
          mainStart,
          durationSeconds,
          baseGain,
          event.pan,
          event.panTo,
          event.vibratoCents,
          event.mute
        );
      }

      (patch.parts || []).forEach(function (part, partIndex) {
        trigger({
          inst: patchNamesByInstrument[event.inst][partIndex + 1],
          note: event.note,
          notes: event.notes,
          vel: (event.vel !== undefined ? event.vel : (patch.defaultGain || 0.2)) * part.gain,
          durSec: part.durSec,
          graceOffset: (event.graceOffset || 0) + part.delaySec,
        }, startTime, stepSeconds, velocityScale, transposeSemitones);
      });
    }

    function setInstrumentMuted(instName, isMuted, rampSeconds) {
      (patchNamesByInstrument[instName] || []).forEach(function (patchName) {
        setPatchMuted(patchName, isMuted, rampSeconds);
      });
    }

    function setPatchMuted(patchName, isMuted, rampSeconds) {
      const muteGain = instrumentMuteGains[patchName];
      const nowTime = audioCtx.currentTime;
      const targetGain = isMuted ? 0.0 : 1.0;
      muteGain.gain.cancelScheduledValues(nowTime);
      if (rampSeconds > 0) {
        muteGain.gain.setValueAtTime(muteGain.gain.value, nowTime);
        muteGain.gain.linearRampToValueAtTime(targetGain, nowTime + rampSeconds);
      } else {
        muteGain.gain.setValueAtTime(targetGain, nowTime);
      }
    }

    function applyMutedSet(mutedSet, rampSeconds) {
      for (let nameIndex = 0; nameIndex < instrumentNames.length; nameIndex++) {
        const instName = instrumentNames[nameIndex];
        const isMuted = Boolean(mutedSet && mutedSet.has(instName));
        setInstrumentMuted(instName, isMuted, rampSeconds);
      }
    }

    function dispose() {
      for (const voice of noteWorklets.keys()) {
        voice.port.postMessage({ type: 'reset' });
        releaseWorklet(voice);
      }
      for (let nameIndex = 0; nameIndex < patchNames.length; nameIndex++) {
        const instPatch = compiled[patchNames[nameIndex]];
        if (instPatch && instPatch.workletNode && instPatch.workletNode.port) {
          instPatch.workletNode.port.postMessage({ type: 'reset' });
        }
      }
      for (let nodeIndex = 0; nodeIndex < sharedNodesToDispose.length; nodeIndex++) {
        sharedNodesToDispose[nodeIndex].disconnect();
      }
    }

    // A worklet port delivers note events asynchronously, so an offline render that resumed at
    // once could reach a note's start frame before the processor received the note, start it
    // late, and change its voice seed. Ports deliver messages in order, so the reply to a sync
    // message proves that the processor holds every note posted before it.
    function syncWorklets() {
      const replies = [];
      for (let nameIndex = 0; nameIndex < patchNames.length; nameIndex++) {
        const instPatch = compiled[patchNames[nameIndex]];
        if (instPatch.workletNode) {
          replies.push(syncWorkletPort(instPatch.workletNode.port));
        }
      }
      return Promise.all(replies);
    }

    return {
      trigger: trigger,
      setInstrumentMuted: setInstrumentMuted,
      applyMutedSet: applyMutedSet,
      syncWorklets: syncWorklets,
      dispose: dispose,
    };
  }

  // Layer 3: Declarative Sheet-Music Compiler and Player.
  const REGISTERED_SONGS = [];
  const SONG_DESCRIPTORS = [];
  const PITCH_OFFSETS = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4,
    F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
  };

  function parsePitch(pitchText, patName) {
    const match = /^([A-G][#b]?)(-?\d)(?:([+-]\d*\.?\d+)c)?$/.exec(pitchText);
    if (!match || PITCH_OFFSETS[match[1]] === undefined) {
      throw new Error('Invalid pitch token "' + pitchText + '" in pattern "' + patName + '"');
    }
    const cents = match[3] === undefined ? 0 : Number(match[3]);
    return (Number(match[2]) + 1) * 12 + PITCH_OFFSETS[match[1]] + cents / 100;
  }

  const LINE_FIELDS = new Set([
    'inst', 'play', 'note', 'vel', 'accentVel', 'softVel', 'ghostVel', 'level',
    'dur', 'durSec', 'accentDurSec', 'softDurSec', 'ghostDurSec', 'gate',
    'strum', 'bendSec', 'graceDur', 'graceVelRatio', 'late', 'vibrato', 'pan', 'panTo', 'duck', 'muteDepth',
  ]);
  const HIT_KINDS = {
    X: { velField: 'accentVel', velRatio: 1.25, durField: 'accentDurSec' },
    x: { velField: 'vel', velRatio: 1, durField: 'durSec' },
    o: { velField: 'softVel', velRatio: 0.65, durField: 'softDurSec' },
    g: { velField: 'ghostVel', velRatio: 0.25, durField: 'ghostDurSec' },
  };
  const DEFAULT_BEND_SECONDS = 0.12;
  const DEFAULT_GRACE_LEAD_MS = 22;
  const DEFAULT_GRACE_DUR_STEPS = 0.45;
  const DEFAULT_GRACE_VEL_RATIO = 0.72;
  const MARK_FIELDS = { '@': 'vel', '&': 'late', '%': 'vibrato', '=': 'pan' };
  // The body is matched lazily, because "+" also writes cents in a pitch (D5+25c) and the muted mark (D5+).
  const NOTE_TOKEN = /^([^:@&%=!]+?)(?::(\d*\.?\d+)(?:\+(\d*\.?\d+))?)?((?:[@&%=]-?\d*\.?\d+|[!+])*)$/;
  const NOTE_MARK = /[@&%=]-?\d*\.?\d+|[!+]/g;
  // Velocity of each loudness mark relative to mf. The ratios follow the velocity bands of velocityToDynamic, so
  // that a written mark and a mark that the sheet music derives from a velocity stand for the same loudness.
  const DYNAMIC_GAINS = { pp: 0.3, p: 0.47, mp: 0.73, mf: 1, f: 1.3, ff: 1.65 };
  const STARTING_DYNAMIC = 'mf';
  const STACCATO_LENGTH_RATIO = 0.5;
  const DEFAULT_MUTE_DEPTH = 0.6;

  // Reads one line: the notes that one instrument plays, written in the song language of
  // song-format.md. A hit is a note without a pitch, so drums and melodies share the grammar.
  function parseLine(patName, line) {
    for (const field of Object.keys(line)) {
      if (!LINE_FIELDS.has(field)) {
        throw new Error('Unknown field "' + field + '" in pattern "' + patName + '"');
      }
    }
    if (line.dur !== undefined && line.durSec !== undefined) {
      throw new Error('Pattern "' + patName + '" sets both dur and durSec.');
    }
    const gate = line.gate !== undefined ? line.gate : 1;
    const level = line.level !== undefined ? line.level : 1;
    const muteDepth = line.muteDepth !== undefined ? line.muteDepth : DEFAULT_MUTE_DEPTH;
    if (!(muteDepth >= 0 && muteDepth <= 1)) {
      throw new Error('muteDepth must be a number from 0 to 1 in pattern "' + patName + '"');
    }
    const events = [];
    const loudnessMarks = [];
    let stepCursor = 0;

    function fail(problem, token) {
      throw new Error(problem + ' "' + token + '" in pattern "' + patName + '"');
    }

    function addNote(token) {
      const match = NOTE_TOKEN.exec(token);
      if (!match) fail('Invalid token', token);
      const body = match[1];
      const hitKind = HIT_KINDS[body];
      const marks = {};
      for (const markText of match[4].match(NOTE_MARK) || []) {
        const field = MARK_FIELDS[markText.charAt(0)] || markText;
        if (marks[field] !== undefined) fail('Repeated mark', token);
        marks[field] = MARK_FIELDS[markText.charAt(0)] ? Number(markText.slice(1)) : true;
      }
      const valueOf = function (field) { return marks[field] !== undefined ? marks[field] : line[field]; };

      if (!Number.isInteger(stepCursor)) {
        fail('Note starts between steps, at step ' + stepCursor + ':', token);
      }
      const evt = { at: stepCursor, inst: line.inst };

      let vel = marks.vel;
      if (vel === undefined && hitKind && line[hitKind.velField] !== undefined) vel = line[hitKind.velField];
      if (vel === undefined && line.vel !== undefined) vel = line.vel * (hitKind ? hitKind.velRatio : 1);
      if (vel !== undefined) {
        if (!(vel > 0)) fail('No positive velocity for', token);
        evt.vel = vel * level;
      } else if (level !== 1 || (hitKind && hitKind.velRatio !== 1)) {
        fail('The line needs vel for', token);
      }

      let steps = 1;
      if (match[2] !== undefined) {
        const dur = Number(match[2]);
        steps = match[3] !== undefined ? Number(match[3]) : dur;
        if (!(dur > 0)) fail('Invalid duration in', token);
        evt.dur = dur * gate;
      } else {
        const durField = hitKind && line[hitKind.durField] !== undefined ? hitKind.durField : 'durSec';
        if (line[durField] !== undefined) evt.durSec = line[durField];
        else if (line.dur !== undefined) evt.dur = line.dur * gate;
        else if (!hitKind) evt.dur = gate;
      }
      if (marks['!']) {
        // The sheet music draws the written length with a staccato dot, so the event keeps the mark.
        evt.staccato = true;
        if (evt.dur !== undefined) evt.dur *= STACCATO_LENGTH_RATIO;
        else if (evt.durSec !== undefined) evt.durSec *= STACCATO_LENGTH_RATIO;
        else fail('The line needs dur or durSec for', token);
      }
      if (marks['+']) evt.mute = muteDepth;

      const bend = /^([^>]+)>([^~>]+)(?:~(\d*\.?\d+))?$/.exec(body);
      const grace = /^([^/]+)\/([^/]+)$/.exec(body);
      if (hitKind) {
        if (line.note !== undefined) evt.note = parsePitch(line.note, patName);
      } else if (body.charAt(0) === '[' && body.charAt(body.length - 1) === ']') {
        evt.notes = body.slice(1, -1).split(',').map(function (part) { return parsePitch(part, patName); });
      } else if (bend) {
        evt.note = parsePitch(bend[1], patName);
        evt.bendTo = parsePitch(bend[2], patName);
        evt.bendSec = bend[3] !== undefined ? Number(bend[3])
          : (line.bendSec !== undefined ? line.bendSec : DEFAULT_BEND_SECONDS);
      } else if (grace) {
        evt.grace = parsePitch(grace[1], patName);
        evt.note = parsePitch(grace[2], patName);
        evt.graceDur = line.graceDur !== undefined ? line.graceDur : DEFAULT_GRACE_DUR_STEPS;
        evt.graceVelRatio = line.graceVelRatio !== undefined ? line.graceVelRatio : DEFAULT_GRACE_VEL_RATIO;
      } else {
        evt.note = parsePitch(body, patName);
      }

      // The player starts a grace note on the step and the main note graceOffset later.
      const lateMs = valueOf('late') !== undefined ? valueOf('late') : (grace ? DEFAULT_GRACE_LEAD_MS : undefined);
      if (lateMs !== undefined) {
        if (!(lateMs >= 0)) fail('Negative late time in', token);
        evt.graceOffset = lateMs / 1000;
      }
      if (valueOf('vibrato') !== undefined) evt.vibratoCents = valueOf('vibrato');
      if (valueOf('pan') !== undefined) evt.pan = valueOf('pan');
      if (line.strum !== undefined && evt.notes) evt.strum = line.strum;
      if (line.panTo !== undefined) evt.panTo = line.panTo;
      if (line.duck !== undefined) evt.duck = line.duck;

      events.push(evt);
      stepCursor += steps;
    }

    for (const token of line.play.replace(/\|/g, ' | ').trim().split(/\s+/)) {
      if (token === '|') {
        if (stepCursor % STEPS_PER_BAR !== 0) {
          throw new Error('Barline misaligned at step ' + stepCursor + ' in pattern "' + patName + '"');
        }
      } else if (/^[xXog.]+$/.test(token)) {
        for (const stepText of token) {
          if (stepText === '.') stepCursor += 1;
          else addNote(stepText);
        }
      } else if (DYNAMIC_GAINS[token] !== undefined) {
        loudnessMarks.push({ at: stepCursor, label: token });
      } else if (token === '<' || token === '>') {
        loudnessMarks.push({ at: stepCursor, rising: token === '<' });
      } else if (token.charAt(0) === '.') {
        const restSteps = Number(token.slice(1));
        if (!(restSteps > 0)) fail('Invalid rest token', token);
        stepCursor += restSteps;
      } else {
        addNote(token);
      }
    }
    return {
      bars: Math.max(1, Math.ceil(stepCursor / STEPS_PER_BAR)),
      events: events,
      hairpins: applyLoudnessMarks(patName, line.inst, loudnessMarks, events),
    };
  }

  // Scales the velocity of each note of a line by its loudness marks, and returns the hairpins of the line for the
  // sheet music. A line with loudness marks starts at STARTING_DYNAMIC, and a hairpin runs to the next loudness mark.
  function applyLoudnessMarks(patName, instName, loudnessMarks, events) {
    if (loudnessMarks.length === 0) {
      return [];
    }
    const levels = [{ at: 0, label: STARTING_DYNAMIC }];
    const hairpins = [];
    let openHairpin = null;
    for (const mark of loudnessMarks) {
      if (mark.label === undefined) {
        if (openHairpin) {
          throw new Error('A hairpin follows a hairpin without a loudness mark between them in pattern "' + patName + '"');
        }
        openHairpin = mark;
        continue;
      }
      const fromLabel = levels[levels.length - 1].label;
      if (openHairpin) {
        const grows = DYNAMIC_GAINS[mark.label] > DYNAMIC_GAINS[fromLabel];
        if (mark.label === fromLabel || grows !== openHairpin.rising) {
          throw new Error('The hairpin "' + (openHairpin.rising ? '<' : '>') + '" leads from ' + fromLabel + ' to '
            + mark.label + ' in pattern "' + patName + '"');
        }
        if (!(mark.at > openHairpin.at)) {
          throw new Error('A hairpin has no length before ' + mark.label + ' in pattern "' + patName + '"');
        }
        hairpins.push({ inst: instName, from: openHairpin.at, to: mark.at, rising: openHairpin.rising, fromLabel: fromLabel, toLabel: mark.label });
        openHairpin = null;
      }
      levels.push({ at: mark.at, label: mark.label });
    }
    if (openHairpin) {
      throw new Error('A hairpin needs a loudness mark after it in pattern "' + patName + '"');
    }
    for (const evt of events) {
      if (evt.vel === undefined) {
        throw new Error('The line needs vel for its loudness marks in pattern "' + patName + '"');
      }
      const hairpin = hairpins.find(function (candidate) { return evt.at >= candidate.from && evt.at < candidate.to; });
      if (hairpin) {
        const fromGain = DYNAMIC_GAINS[hairpin.fromLabel];
        const progress = (evt.at - hairpin.from) / (hairpin.to - hairpin.from);
        evt.dynamicGain = fromGain * Math.pow(DYNAMIC_GAINS[hairpin.toLabel] / fromGain, progress);
        // The sheet music shows the loudness at the start of a hairpin, and no mark on the notes inside it.
        evt.dynamic = progress === 0 ? hairpin.fromLabel : '';
      } else {
        evt.dynamic = levels.filter(function (candidate) { return candidate.at <= evt.at; }).pop().label;
        evt.dynamicGain = DYNAMIC_GAINS[evt.dynamic];
      }
      evt.vel *= evt.dynamicGain;
    }
    return hairpins;
  }

  function expandPatternDef(patName, patDef, instruments) {
    if (typeof patDef.play === 'string') {
      return parseLine(patName, patDef);
    }
    if (Array.isArray(patDef.tracks)) {
      const lines = patDef.tracks.map(function (track, trackIdx) {
        return expandPatternDef(patName + '[' + trackIdx + ']', track, instruments);
      });
      const bars = Math.max.apply(null, lines.map(function (line) { return line.bars; }));
      const events = [];
      const hairpins = [];
      for (const line of lines) {
        // A line repeats until the longest line of its pattern ends, as a pattern does in a section.
        if (bars % line.bars !== 0) {
          throw new Error('Pattern "' + patName + '" has ' + bars + ' bars, but one of its lines has ' + line.bars + '.');
        }
        for (let startBar = 0; startBar < bars; startBar += line.bars) {
          const startStep = startBar * STEPS_PER_BAR;
          for (const evt of line.events) {
            events.push(Object.assign({}, evt, { at: evt.at + startStep }));
          }
          for (const hairpin of line.hairpins) {
            hairpins.push(Object.assign({}, hairpin, { from: hairpin.from + startStep, to: hairpin.to + startStep }));
          }
        }
      }
      return { bars: bars, events: events, hairpins: hairpins };
    }
    if (Array.isArray(patDef.events)) {
      // Event objects exist for sound effects, whose timing comes from a calculation, not from a score.
      for (const evt of patDef.events) {
        if (!instruments[evt.inst] || !instruments[evt.inst].isSoundEffect) {
          throw new Error('Pattern "' + patName + '" uses events for ' + evt.inst + ', which is not a sound effect. Write its notes in play.');
        }
      }
      return { bars: patDef.bars, events: patDef.events, hairpins: [] };
    }
    throw new Error('Pattern "' + patName + '" must define play, tracks, or events.');
  }

  function compileSong(songDef) {
    for (const [name, instrument] of Object.entries(songDef.instruments)) {
      for (const part of instrument.parts || []) {
        for (const key of ['pan', 'gain', 'durSec', 'delaySec']) {
          if (!Number.isFinite(part[key])) {
            throw new Error(name + ': each part needs a number for ' + key + '.');
          }
        }
        if (!part.patch || !part.patch.source || part.patch.parts) {
          throw new Error(name + ': each part needs a patch with a source and without parts of its own.');
        }
      }
      for (const stage of listPatches(instrument).flatMap(function (patch) { return patch.chain || []; })) {
        if (stage.type !== 'filter') continue;
        for (const key of ['freqMult', 'freqEndMult']) {
          if (stage[key] !== undefined && (!Number.isFinite(stage[key]) || stage[key] <= 0)) {
            throw new Error(name + ': ' + key + ' must be a positive number.');
          }
        }
        if (stage.freqEndMult !== undefined && stage.freqMult === undefined && !(stage.freq > 0)) {
          throw new Error(name + ': freqEndMult requires a positive freq or freqMult.');
        }
      }
    }
    const score = songDef.score;
    let totalBars = 0;
    for (let secIndex = 0; secIndex < score.sections.length; secIndex++) {
      totalBars += score.sections[secIndex].bars;
    }

    // A page that does not load dsp-worklet.js as a script has no model table, so only check-songs.js and pages
    // that load it can tell whether an instrument can play a muted note.
    const palmMuteModelsKnown = rootScope.DSP_WORKLET_MODELS !== undefined;
    function canPalmMute(instrument) {
      const model = instrument && instrument.source
        ? rootScope.DSP_WORKLET_MODELS[WORKLET_PROCESSOR_BY_TYPE[instrument.source.type]]
        : undefined;
      return Boolean(model && model.hasPalmMute);
    }

    // Index each pattern's events by step for O(1) lookup during scheduling.
    const indexedPatterns = Object.create(null);
    const patternNames = Object.keys(score.patterns);
    for (let patIndex = 0; patIndex < patternNames.length; patIndex++) {
      const patName = patternNames[patIndex];
      const expanded = expandPatternDef(patName, score.patterns[patName], songDef.instruments);
      const totalPatternSteps = expanded.bars * STEPS_PER_BAR;
      const byStep = Object.create(null);
      for (let evtIndex = 0; evtIndex < expanded.events.length; evtIndex++) {
        const evt = expanded.events[evtIndex];
        const stepKey = evt.at;
        if (!byStep[stepKey]) {
          byStep[stepKey] = [];
        }
        byStep[stepKey].push(evt);
        if (evt.mute !== undefined && palmMuteModelsKnown && !canPalmMute(songDef.instruments[evt.inst])) {
          throw new Error('Pattern "' + patName + '" marks a note of ' + evt.inst
            + ' with "+", but only the electric guitar can play a muted note.');
        }
      }
      indexedPatterns[patName] = { totalSteps: totalPatternSteps, byStep: byStep, hairpins: expanded.hairpins };
    }

    return {
      def: songDef,
      totalBars: totalBars,
      indexedPatterns: indexedPatterns,
    };
  }

  function clearSongs() {
    REGISTERED_SONGS.length = 0;
    SONG_DESCRIPTORS.length = 0;
  }

  const INSTRUMENT_PRESETS = Object.create(null);

  function clonePatchObject(patchObj) {
    return JSON.parse(JSON.stringify(patchObj));
  }

  // A meta instrument builds a patch from a few named settings, such as the amplifier of an electric guitar, so that
  // one setting can change several fields of the patch together. Its name is also a preset, with the default settings.
  const META_INSTRUMENTS = Object.create(null);

  function registerPreset(presetName, patchDef) {
    if (typeof presetName !== 'string' || presetName.length === 0) {
      throw new Error('Preset name must be a non-empty string.');
    }
    if (!patchDef || typeof patchDef !== 'object' || Array.isArray(patchDef)) {
      throw new Error('Preset definition must be an object: ' + presetName);
    }
    if (META_INSTRUMENTS[presetName]) {
      throw new Error('A preset cannot replace the meta instrument of the same name: ' + presetName);
    }
    INSTRUMENT_PRESETS[presetName] = clonePatchObject(patchDef);
  }

  function registerInstrument(instrumentName, instrumentDef) {
    if (typeof instrumentName !== 'string' || instrumentName.length === 0) {
      throw new Error('Meta instrument name must be a non-empty string.');
    }
    const settings = instrumentDef && instrumentDef.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings) || typeof instrumentDef.build !== 'function') {
      throw new Error('A meta instrument needs a settings object and a build function: ' + instrumentName);
    }
    META_INSTRUMENTS[instrumentName] = { settings: clonePatchObject(settings), build: instrumentDef.build };
    INSTRUMENT_PRESETS[instrumentName] = {};
  }

  // The definitions that make up a preset, from the one without a base to the preset itself.
  function collectPresetLayers(presetName) {
    const layers = [];
    const names = [];
    let name = presetName;
    while (name !== undefined) {
      const definition = INSTRUMENT_PRESETS[name];
      if (!definition) {
        const child = names.length ? ', the base of ' + names[names.length - 1] : '';
        throw new Error('Unknown instrument preset: ' + String(name) + child);
      }
      if (names.includes(name)) {
        throw new Error('Preset ' + name + ' is its own base.');
      }
      names.push(name);
      layers.unshift(definition);
      name = definition.base;
    }
    return { rootName: names[names.length - 1], layers: layers };
  }

  function applyPresetLayer(resolved, layer, settings) {
    for (const keyName of Object.keys(layer)) {
      if (keyName === 'preset' || keyName === 'base' || Object.hasOwn(settings, keyName)) {
        continue;
      }
      if (keyName === 'source' && resolved.source && layer.source && typeof layer.source === 'object') {
        resolved.source = Object.assign({}, resolved.source, clonePatchObject(layer.source));
      } else {
        resolved[keyName] = clonePatchObject(layer[keyName]);
      }
    }
  }

  function getPreset(presetName, overrides) {
    const { rootName, layers } = collectPresetLayers(presetName);
    if (overrides && typeof overrides === 'object') {
      layers.push(overrides);
    }
    const instrument = META_INSTRUMENTS[rootName];
    const settings = instrument ? Object.assign({}, instrument.settings) : {};
    for (const layer of layers) {
      for (const settingName of Object.keys(settings)) {
        if (Object.hasOwn(layer, settingName)) {
          settings[settingName] = layer[settingName];
        }
      }
    }
    const resolved = clonePatchObject(instrument ? instrument.build(settings) : layers.shift());
    for (const layer of layers) {
      applyPresetLayer(resolved, layer, settings);
    }
    return resolved;
  }

  function resolveSongPresets(songDef) {
    if (!songDef || !songDef.instruments) {
      return songDef;
    }
    const instNames = Object.keys(songDef.instruments);
    let hasPreset = false;
    for (let nameIdx = 0; nameIdx < instNames.length; nameIdx++) {
      const instSpec = songDef.instruments[instNames[nameIdx]];
      if (instSpec && typeof instSpec.preset === 'string') {
        hasPreset = true;
        break;
      }
    }
    if (!hasPreset) {
      return songDef;
    }
    const resolvedInstruments = {};
    for (let nameIdx = 0; nameIdx < instNames.length; nameIdx++) {
      const instName = instNames[nameIdx];
      const instSpec = songDef.instruments[instName];
      if (instSpec && typeof instSpec.preset === 'string') {
        resolvedInstruments[instName] = getPreset(instSpec.preset, instSpec);
      } else {
        resolvedInstruments[instName] = instSpec;
      }
    }
    return Object.assign({}, songDef, { instruments: resolvedInstruments });
  }

  function collectInstrumentCitations(instruments) {
    const citations = [];
    const seenUrls = Object.create(null);
    const instNames = Object.keys(instruments || {});
    for (let nameIdx = 0; nameIdx < instNames.length; nameIdx++) {
      const instSpec = instruments[instNames[nameIdx]];
      if (instSpec && typeof instSpec.sourcePaperUrl === 'string' && instSpec.sourcePaperUrl.length > 0 && !seenUrls[instSpec.sourcePaperUrl]) {
        seenUrls[instSpec.sourcePaperUrl] = true;
        citations.push({
          url: instSpec.sourcePaperUrl,
          label: instSpec.sourcePaperLabel || instSpec.sourcePaperUrl,
          description: instSpec.description || '',
        });
      }
    }
    return citations;
  }

  function registerSong(songDef) {
    const resolvedSong = resolveSongPresets(songDef);
    const compiled = compileSong(resolvedSong);
    const songIndex = REGISTERED_SONGS.length;
    const totalSteps = compiled.totalBars * STEPS_PER_BAR;
    const sixteenthSeconds = 60 / resolvedSong.score.bpm / 4;
    const citations = collectInstrumentCitations(resolvedSong.instruments);
    REGISTERED_SONGS.push(compiled);
    SONG_DESCRIPTORS.push({
      index: songIndex,
      id: resolvedSong.id,
      title: resolvedSong.title,
      description: resolvedSong.description || resolvedSong.synthesisSummary || resolvedSong.style || '',
      instrumentCitations: citations,
      bpm: resolvedSong.score.bpm,
      keyLabel: resolvedSong.keyLabel,
      totalBars: compiled.totalBars,
      totalSteps: totalSteps,
      instruments: Object.keys(resolvedSong.instruments),
      loopDurationSeconds: totalSteps * sixteenthSeconds,
    });
  }

  function resolveSection(compiledSong, songBar) {
    const sections = compiledSong.def.score.sections;
    let cursorBar = 0;
    for (let secIndex = 0; secIndex < sections.length; secIndex++) {
      const sectionEntry = sections[secIndex];
      if (songBar < cursorBar + sectionEntry.bars) {
        return {
          section: sectionEntry,
          sectionName: sectionEntry.name,
          sectionLabel: SECTION_LABELS[sectionEntry.name] || sectionEntry.name,
          barInSection: songBar - cursorBar,
        };
      }
      cursorBar += sectionEntry.bars;
    }
    const fallback = sections[sections.length - 1];
    return {
      section: fallback,
      sectionName: fallback.name,
      sectionLabel: SECTION_LABELS[fallback.name] || fallback.name,
      barInSection: 0,
    };
  }

  function computeStepOffset(score, stepIndex, stepSeconds) {
    const swingOffset = (stepIndex % 2 === 1 && score.swing) ? stepSeconds * score.swing : 0;
    const eighthOffset = (stepIndex % 4 === 2 && score.eighthSwing) ? stepSeconds * score.eighthSwing : 0;
    const jitterOffset = score.jitterSeconds
      ? (deterministicUnit(stepIndex * 17 + 5) - 0.5) * 2 * score.jitterSeconds
      : 0;
    return Math.max(0, swingOffset + eighthOffset + jitterOffset);
  }

  function resolveSongIndex(songIndexOrId) {
    if (typeof songIndexOrId === 'number' && Number.isInteger(songIndexOrId)) {
      if (songIndexOrId >= 0 && songIndexOrId < REGISTERED_SONGS.length) {
        return songIndexOrId;
      }
      throw new Error('Song index out of range: ' + String(songIndexOrId));
    }
    for (let songIndex = 0; songIndex < REGISTERED_SONGS.length; songIndex++) {
      if (REGISTERED_SONGS[songIndex].def.id === songIndexOrId) {
        return songIndex;
      }
    }
    throw new Error('Unknown song identifier: ' + String(songIndexOrId));
  }

  function getSongById(songId) {
    for (let songIndex = 0; songIndex < SONG_DESCRIPTORS.length; songIndex++) {
      if (SONG_DESCRIPTORS[songIndex].id === songId) {
        return SONG_DESCRIPTORS[songIndex];
      }
    }
    return null;
  }

  function pickRandomSong(excludeId) {
    const candidates = SONG_DESCRIPTORS.filter(function (desc) {
      return desc.id !== excludeId;
    });
    const pool = candidates.length > 0 ? candidates : SONG_DESCRIPTORS;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function createPlayer(config) {
    const externalAudioCtx = config.audioCtx;
    const externalDestination = config.destination;
    const initialVolume = config.volume;
    const onStateChange = config.onStateChange;
    const onError = config.onError;
    const onSongEnd = config.onSongEnd;

    const DIAG_ANALYSER_FFT_SIZE = 1024;
    const DIAG_PEAK_FLOOR_LINEAR = 1e-6;

    const state = {
      engine: null,
      diagAnalyser: null,
      diagFloatBuffer: null,
      diagByteBuffer: null,
      sessionId: 0,
      playing: false,
      paused: false,
      playAllMode: false,
      songIndex: 0,
      clipDurationSeconds: null,
      gapSeconds: DEFAULT_GAP_SECONDS,
      clipStartAudioTime: 0,
      elapsedOffsetSeconds: 0,
      schedulerTimerId: null,
      gapTimerId: null,
      rafId: null,
      activeBuses: null,
      activeRuntime: null,
      bpmOverride: null,
      transposeSemitones: 0,
      mutedBySong: {},
      volume: clampValue(typeof initialVolume === 'number' ? initialVolume : DEFAULT_VOLUME, 0, 1),
      sessionKeeper: null,
    };

    // A player that receives its AudioContext from the host page leaves the audio session to that page,
    // which knows when its sound is wanted; the Small Theft Auto game keeps its own session keeper.
    function claimPlaybackSession(engine) {
      if (!engine.ownsAudioContext || !isIosDevice()) {
        return;
      }
      if (navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
      if (!state.sessionKeeper) {
        state.sessionKeeper = createSessionKeeper();
      }
      if (state.sessionKeeper.paused) {
        // iOS rejects play() outside a user gesture; the next Play tap tries again.
        state.sessionKeeper.play().catch(function () {});
      }
    }

    // A playing session keeper holds the iOS playback session, which shows a player on the lock screen and
    // stops music from other apps, so it plays only while a song plays.
    function releasePlaybackSession() {
      if (state.sessionKeeper) {
        state.sessionKeeper.pause();
      }
    }

    function getEffectiveBpm(compiled) {
      return state.bpmOverride !== null ? state.bpmOverride : compiled.def.score.bpm;
    }

    function playbackPosition(nowTime) {
      // The scheduler starts slightly in the future. Hold the requested position until then.
      return state.elapsedOffsetSeconds + Math.max(0, nowTime - state.clipStartAudioTime);
    }

    // The catalog's playPercent shortens a song only for a host that ends songs itself through onSongEnd, such as a game radio.
    // A loop and Play All play the whole song.
    function countPlayedSteps(compiled, playAllMode) {
      const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
      const playPct = compiled.playPercent > 0 && compiled.playPercent < 100 ? compiled.playPercent : 100;
      const isShortened = !playAllMode && typeof onSongEnd === 'function' && playPct < 100;
      return isShortened
        ? Math.max(STEPS_PER_BAR, Math.round(totalSongSteps * (playPct / 100)))
        : totalSongSteps;
    }

    function getPublicState() {
      const desc = SONG_DESCRIPTORS[state.songIndex] || null;
      const compiled = REGISTERED_SONGS[state.songIndex] || null;
      const effectiveBpm = compiled ? getEffectiveBpm(compiled) : (desc ? desc.bpm : 0);
      const isLooping = !state.playAllMode && typeof onSongEnd !== 'function';
      const effectiveSteps = compiled ? countPlayedSteps(compiled, state.playAllMode) : 0;
      const effectiveLoopSec = compiled ? effectiveSteps * (60 / effectiveBpm / 4) : (desc ? desc.loopDurationSeconds : 0);
      let elapsedSeconds = 0;
      let sectionLabel = '';
      let barNumber = null;
      if (desc && compiled && (state.playing || state.paused)) {
        if (state.playing && state.engine) {
          elapsedSeconds = playbackPosition(state.engine.audioCtx.currentTime);
        } else {
          elapsedSeconds = Math.max(0, state.elapsedOffsetSeconds);
        }
        const stepSec = 60 / effectiveBpm / 4;
        const rawBar = Math.floor(elapsedSeconds / (stepSec * STEPS_PER_BAR));
        const currentBar = isLooping ? (rawBar % compiled.totalBars) : Math.min(compiled.totalBars - 1, rawBar);
        barNumber = currentBar + 1;
        sectionLabel = resolveSection(compiled, currentBar).sectionLabel;
      }
      return {
        playing: state.playing,
        waitingForAudio: state.playing && state.engine.audioCtx.state === 'suspended',
        paused: state.paused,
        loop: isLooping,
        playAllMode: state.playAllMode,
        songIndex: state.songIndex,
        totalSongs: SONG_DESCRIPTORS.length,
        songId: desc ? desc.id : '',
        title: desc ? desc.title : '',
        description: desc ? desc.description : '',
        bpm: effectiveBpm,
        transposeSemitones: state.transposeSemitones,
        keyLabel: desc ? desc.keyLabel : '',
        sectionLabel: sectionLabel,
        barNumber: barNumber,
        elapsedSeconds: elapsedSeconds,
        clipDurationSeconds: state.clipDurationSeconds,
        loopDurationSeconds: effectiveLoopSec,
        volume: state.volume,
      };
    }

    function notifyStateChange() {
      if (typeof onStateChange === 'function') {
        onStateChange(getPublicState());
      }
    }

    function clearTimers() {
      if (state.schedulerTimerId !== null) {
        clearInterval(state.schedulerTimerId);
        state.schedulerTimerId = null;
      }
      if (state.gapTimerId !== null) {
        clearTimeout(state.gapTimerId);
        state.gapTimerId = null;
      }
      if (state.rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    }

    function disconnectActiveBuses() {
      const buses = state.activeBuses;
      const runtime = state.activeRuntime;
      if (!buses || !state.engine) {
        return;
      }
      state.activeBuses = null;
      state.activeRuntime = null;
      const nowTime = state.engine.audioCtx.currentTime;
      buses.songBus.gain.cancelScheduledValues(nowTime);
      buses.songBus.gain.setValueAtTime(Math.max(GAIN_FLOOR, buses.songBus.gain.value), nowTime);
      buses.songBus.gain.exponentialRampToValueAtTime(GAIN_FLOOR, nowTime + FADE_OUT_SECONDS);
      setTimeout(function () {
        if (runtime && typeof runtime.dispose === 'function') {
          runtime.dispose();
        }
        buses.songBus.disconnect();
        buses.dry.disconnect();
        buses.wet.disconnect();
        buses.delay.disconnect();
        buses.pump.disconnect();
        buses.reverbSend.disconnect();
        buses.delaySend.disconnect();
      }, Math.ceil((FADE_OUT_SECONDS + 0.08) * 1000));
    }

    function ensureEngineReady() {
      if (!state.engine) {
        state.engine = createAudioEngine(externalAudioCtx, externalDestination, state.volume, Math.random);
        if (typeof state.engine.audioCtx.createAnalyser === 'function') {
          const analyser = state.engine.audioCtx.createAnalyser();
          analyser.fftSize = DIAG_ANALYSER_FFT_SIZE;
          state.engine.masterGain.connect(analyser);
          state.diagAnalyser = analyser;
          if (typeof analyser.getFloatTimeDomainData === 'function') {
            state.diagFloatBuffer = new Float32Array(analyser.fftSize);
          } else {
            state.diagByteBuffer = new Uint8Array(analyser.fftSize);
          }
        }
      }
      return state.engine;
    }

    function stop() {
      state.sessionId += 1;
      clearTimers();
      disconnectActiveBuses();
      state.playing = false;
      state.paused = false;
      state.playAllMode = false;
      state.clipDurationSeconds = null;
      state.elapsedOffsetSeconds = 0;
      state.bpmOverride = null;
      state.transposeSemitones = 0;
      releasePlaybackSession();
      notifyStateChange();
    }

    function pause() {
      if (!state.playing) {
        return;
      }
      const frozenElapsed = state.engine
        ? playbackPosition(state.engine.audioCtx.currentTime)
        : Math.max(0, state.elapsedOffsetSeconds);
      state.sessionId += 1;
      clearTimers();
      disconnectActiveBuses();
      state.playing = false;
      state.paused = true;
      state.elapsedOffsetSeconds = frozenElapsed;
      releasePlaybackSession();
      notifyStateChange();
    }

    function resume() {
      if (!state.paused || REGISTERED_SONGS.length === 0) {
        return;
      }
      const compiled = REGISTERED_SONGS[state.songIndex];
      const stepSec = 60 / getEffectiveBpm(compiled) / 4;
      const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
      const rawStep = Math.floor(state.elapsedOffsetSeconds / stepSec);
      const resumeStep = state.playAllMode
        ? Math.min(totalSongSteps - 1, Math.max(0, rawStep))
        : (rawStep % totalSongSteps);
      startSongInternal(state.songIndex, state.playAllMode, state.clipDurationSeconds, state.gapSeconds, resumeStep, true);
    }

    function runTickLoop(sessionId) {
      if (sessionId !== state.sessionId || !state.playing) {
        return;
      }
      notifyStateChange();
      if (typeof requestAnimationFrame === 'function') {
        state.rafId = requestAnimationFrame(function () {
          runTickLoop(sessionId);
        });
      }
    }

    function startSongInternal(songIndex, playAllMode, durationSeconds, gapSeconds, startStepIndex, preserveBpmOverride, startSeconds) {
      let engine;
      try {
        engine = ensureEngineReady();
      } catch (initError) {
        if (typeof onError === 'function') {
          onError(initError);
        }
        return;
      }

      state.sessionId += 1;
      const currentSession = state.sessionId;
      clearTimers();
      disconnectActiveBuses();

      if (!preserveBpmOverride) {
        state.bpmOverride = null;
        state.transposeSemitones = 0;
      }

      const compiled = REGISTERED_SONGS[songIndex];
      const songDef = compiled.def;
      const score = songDef.score;
      const initialStepSeconds = 60 / getEffectiveBpm(compiled) / 4;
      const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
      const hasTime = Number.isFinite(startSeconds) && startSeconds >= 0 && startSeconds < totalSongSteps * initialStepSeconds;
      const initialStep = hasTime
        ? Math.round(startSeconds / initialStepSeconds)
        : ((startStepIndex % totalSongSteps) + totalSongSteps) % totalSongSteps;
      const initialPosition = hasTime ? startSeconds : initialStep * initialStepSeconds;

      state.songIndex = songIndex;
      state.playing = true;
      state.paused = false;
      state.playAllMode = playAllMode;
      state.clipDurationSeconds = durationSeconds;
      state.gapSeconds = gapSeconds;
      state.clipStartAudioTime = engine.audioCtx.currentTime + 0.04;
      state.elapsedOffsetSeconds = initialPosition;

      claimPlaybackSession(engine);
      // iOS reports "interrupted" instead of "suspended" after a phone call or after the page was hidden.
      const contextStopped = engine.audioCtx.state === 'suspended' || engine.audioCtx.state === 'interrupted';
      const resumePromise = contextStopped && typeof engine.audioCtx.resume === 'function'
        ? engine.audioCtx.resume()
        : Promise.resolve();
      const workletPromise = songUsesWorklet(songDef)
        ? ensureWorkletLoaded(engine.audioCtx)
        : Promise.resolve();

      Promise.all([resumePromise, workletPromise]).then(function () {
        if (currentSession !== state.sessionId) {
          return;
        }
        const buses = buildSongBuses(engine, songDef);
        const runtime = createSongRuntime(engine, buses, songDef.instruments);
        runtime.applyMutedSet(state.mutedBySong[songDef.id], 0);
        state.activeBuses = buses;
        state.activeRuntime = runtime;
        const startAudioTime = engine.audioCtx.currentTime + 0.04;
        state.clipStartAudioTime = startAudioTime;
        state.playing = true;

        buses.songBus.gain.setValueAtTime(GAIN_FLOOR, startAudioTime);
        buses.songBus.gain.linearRampToValueAtTime(1.0, startAudioTime + FADE_IN_SECONDS);

        const hasSongEndCallback = typeof onSongEnd === 'function';
        const isLooping = !playAllMode && !hasSongEndCallback;
        const playSteps = countPlayedSteps(compiled, playAllMode);
        const isShortened = playSteps < totalSongSteps;
        // Keep the grid aligned to the requested time, even between sixteenth notes.
        let nextStepTime = startAudioTime + (initialStep * initialStepSeconds - initialPosition);
        let nextStepIndex = initialStep;
        let finishScheduled = false;

        function scheduleAhead() {
          if (currentSession !== state.sessionId || !state.playing) {
            return;
          }
          const horizonTime = engine.audioCtx.currentTime + LOOKAHEAD_SECONDS;
          while (nextStepTime < horizonTime) {
            if (!isLooping && nextStepIndex >= playSteps) {
              finishScheduled = true;
              if (state.schedulerTimerId !== null) {
                clearInterval(state.schedulerTimerId);
                state.schedulerTimerId = null;
              }
              if (isShortened && buses && buses.songBus) {
                const fadeAt = Math.max(engine.audioCtx.currentTime, nextStepTime);
                buses.songBus.gain.setValueAtTime(1.0, fadeAt);
                buses.songBus.gain.linearRampToValueAtTime(GAIN_FLOOR, fadeAt + 0.18);
              }
              const remainingSeconds = Math.max(0, nextStepTime - engine.audioCtx.currentTime) + (isShortened ? 0.18 : 0) + (playAllMode ? state.gapSeconds : 0);
              state.gapTimerId = setTimeout(function () {
                if (currentSession === state.sessionId && state.playing) {
                  if (playAllMode) {
                    next();
                  } else if (hasSongEndCallback) {
                    onSongEnd(SONG_DESCRIPTORS[state.songIndex]);
                  }
                }
              }, Math.ceil(remainingSeconds * 1000));
              return;
            }
            const stepSeconds = 60 / getEffectiveBpm(compiled) / 4;
            const wrappedStep = nextStepIndex % totalSongSteps;
            const songBar = Math.floor(wrappedStep / STEPS_PER_BAR);
            const barStep = wrappedStep % STEPS_PER_BAR;
            const secCtx = resolveSection(compiled, songBar);
            const stepInSection = secCtx.barInSection * STEPS_PER_BAR + barStep;
            const scheduledTime = Math.max(startAudioTime, nextStepTime + computeStepOffset(score, wrappedStep, stepSeconds));
            const velocityScale = 0.88 + 0.12 * deterministicUnit(wrappedStep + 311);

            const tracks = secCtx.section.tracks;
            for (let trackIndex = 0; trackIndex < tracks.length; trackIndex++) {
              const trackSpec = tracks[trackIndex];
              const isObj = typeof trackSpec === 'object' && trackSpec !== null;
              if (isObj) {
                if (trackSpec.fromBar !== undefined && secCtx.barInSection < trackSpec.fromBar) {
                  continue;
                }
                if (trackSpec.toBar !== undefined && secCtx.barInSection >= trackSpec.toBar) {
                  continue;
                }
              }
              const patName = isObj ? trackSpec.pattern : trackSpec;
              const patData = compiled.indexedPatterns[patName];
              if (!patData) {
                throw new Error('Unknown pattern in section ' + secCtx.sectionName + ': ' + String(patName));
              }
              const patStep = stepInSection % patData.totalSteps;
              const stepEvents = patData.byStep[patStep];
              if (stepEvents) {
                const mutedSet = state.mutedBySong[songDef.id];
                for (let evtIndex = 0; evtIndex < stepEvents.length; evtIndex++) {
                  const stepEvent = stepEvents[evtIndex];
                  if (mutedSet && mutedSet.has(stepEvent.inst)) {
                    continue;
                  }
                  runtime.trigger(stepEvent, scheduledTime, stepSeconds, velocityScale, state.transposeSemitones);
                }
              }
            }

            nextStepTime += stepSeconds;
            nextStepIndex += 1;
          }
        }

        scheduleAhead();
        if (!finishScheduled) {
          state.schedulerTimerId = setInterval(scheduleAhead, SCHEDULER_INTERVAL_MS);
        }
        notifyStateChange();
        runTickLoop(currentSession);
      }).catch(function (resumeError) {
        if (currentSession === state.sessionId) {
          state.playing = false;
          notifyStateChange();
        }
        if (typeof onError === 'function') {
          onError(resumeError);
        }
      });
    }

    // Use the one-based sheet number and schedule the downbeat directly, before any audio starts.
    function firstStepOfBar(songIndex, startBar) {
      return Number.isInteger(startBar) && startBar >= 1 && startBar <= REGISTERED_SONGS[songIndex].totalBars
        ? (startBar - 1) * STEPS_PER_BAR
        : 0;
    }

    function play(songIndexOrId, durationSeconds, startBar, startSeconds) {
      const resolvedIndex = resolveSongIndex(songIndexOrId);
      startSongInternal(resolvedIndex, false, durationSeconds === undefined ? null : durationSeconds, DEFAULT_GAP_SECONDS, firstStepOfBar(resolvedIndex, startBar), false, startSeconds);
    }

    // Plays the given song and then each following song, as playAll does from the first song.
    function playAllFrom(songIndexOrId, startBar, startSeconds) {
      const resolvedIndex = resolveSongIndex(songIndexOrId);
      startSongInternal(resolvedIndex, true, null, DEFAULT_GAP_SECONDS, firstStepOfBar(resolvedIndex, startBar), false, startSeconds);
    }

    function playAll(clipDurationSeconds, gapSeconds) {
      if (REGISTERED_SONGS.length === 0) {
        return;
      }
      const clipSec = clipDurationSeconds !== undefined ? clipDurationSeconds : null;
      const gapSec = gapSeconds !== undefined ? gapSeconds : DEFAULT_GAP_SECONDS;
      startSongInternal(0, true, clipSec, gapSec, 0);
    }

    function next() {
      if (REGISTERED_SONGS.length === 0) {
        return;
      }
      const nextIndex = (state.songIndex + 1) % REGISTERED_SONGS.length;
      startSongInternal(nextIndex, state.playAllMode, state.clipDurationSeconds, state.gapSeconds, 0);
    }

    function seek(targetSeconds) {
      if ((!state.playing && !state.paused) || REGISTERED_SONGS.length === 0) {
        return;
      }
      const compiled = REGISTERED_SONGS[state.songIndex];
      const stepSec = 60 / getEffectiveBpm(compiled) / 4;
      const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
      const rawStep = Math.max(0, Math.floor(targetSeconds / stepSec));
      const targetStep = state.playAllMode
        ? Math.min(totalSongSteps - 1, rawStep)
        : (rawStep % totalSongSteps);
      if (state.paused) {
        state.elapsedOffsetSeconds = targetStep * stepSec;
        notifyStateChange();
        return;
      }
      startSongInternal(state.songIndex, state.playAllMode, state.clipDurationSeconds, state.gapSeconds, targetStep, true);
    }

    function setBpm(nextBpm) {
      if (REGISTERED_SONGS.length === 0) {
        return;
      }
      const clampedBpm = clampValue(Math.round(Number(nextBpm)), 40, 240);
      if (!Number.isFinite(clampedBpm)) {
        return;
      }
      const compiled = REGISTERED_SONGS[state.songIndex];
      const oldBpm = getEffectiveBpm(compiled);
      if (oldBpm === clampedBpm) {
        return;
      }
      const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
      const oldLoopSec = totalSongSteps * (60 / oldBpm / 4);
      const newLoopSec = totalSongSteps * (60 / clampedBpm / 4);
      if (state.playing && state.engine) {
        const nowTime = state.engine.audioCtx.currentTime;
        const currentElapsed = playbackPosition(nowTime);
        const progressRatio = (currentElapsed % oldLoopSec) / oldLoopSec;
        state.clipStartAudioTime = nowTime;
        state.elapsedOffsetSeconds = progressRatio * newLoopSec;
      } else if (state.paused) {
        const progressRatio = (state.elapsedOffsetSeconds % oldLoopSec) / oldLoopSec;
        state.elapsedOffsetSeconds = progressRatio * newLoopSec;
      }
      state.bpmOverride = clampedBpm;
      notifyStateChange();
    }

    function setTranspose(semitones) {
      const clamped = clampValue(Math.round(Number(semitones)), -12, 12);
      if (!Number.isFinite(clamped) || clamped === state.transposeSemitones) {
        return;
      }
      state.transposeSemitones = clamped;
      notifyStateChange();
    }

    function setVolume(normalizedVolume) {
      state.volume = clampValue(normalizedVolume, 0, 1);
      if (state.engine) {
        state.engine.masterGain.gain.setValueAtTime(state.volume, state.engine.audioCtx.currentTime);
      }
      notifyStateChange();
    }

    function getMutedInstruments(songIndexOrId) {
      const resolvedIndex = resolveSongIndex(songIndexOrId);
      const songId = REGISTERED_SONGS[resolvedIndex].def.id;
      const mutedSet = state.mutedBySong[songId];
      return mutedSet ? Array.from(mutedSet) : [];
    }

    function setInstrumentMuted(songIndexOrId, instrumentName, isMuted) {
      const resolvedIndex = resolveSongIndex(songIndexOrId);
      const songId = REGISTERED_SONGS[resolvedIndex].def.id;
      if (!state.mutedBySong[songId]) {
        state.mutedBySong[songId] = new Set();
      }
      if (isMuted) {
        state.mutedBySong[songId].add(instrumentName);
      } else {
        state.mutedBySong[songId].delete(instrumentName);
      }
      if (state.activeRuntime && state.songIndex === resolvedIndex) {
        state.activeRuntime.setInstrumentMuted(instrumentName, Boolean(isMuted), INSTRUMENT_MUTE_RAMP_SECONDS);
      }
      notifyStateChange();
    }

    function setMutedInstruments(songIndexOrId, mutedList) {
      const resolvedIndex = resolveSongIndex(songIndexOrId);
      const songId = REGISTERED_SONGS[resolvedIndex].def.id;
      state.mutedBySong[songId] = new Set(Array.isArray(mutedList) ? mutedList : []);
      if (state.activeRuntime && state.songIndex === resolvedIndex) {
        state.activeRuntime.applyMutedSet(state.mutedBySong[songId], INSTRUMENT_MUTE_RAMP_SECONDS);
      }
      notifyStateChange();
    }

    function getDiagnostics() {
      const hasEngine = Boolean(state.engine && state.engine.audioCtx);
      const audioCtx = hasEngine ? state.engine.audioCtx : null;
      const contextState = audioCtx && typeof audioCtx.state === 'string'
        ? audioCtx.state
        : 'uninitialized';
      const audioSessionType = (typeof navigator !== 'undefined'
        && navigator.audioSession
        && typeof navigator.audioSession.type === 'string')
        ? navigator.audioSession.type
        : 'unsupported';
      const sampleRate = audioCtx && typeof audioCtx.sampleRate === 'number'
        ? audioCtx.sampleRate
        : 0;
      const currentTime = audioCtx && typeof audioCtx.currentTime === 'number'
        ? audioCtx.currentTime
        : 0;
      let peakLinear = 0;
      if (state.diagAnalyser && contextState === 'running') {
        if (state.diagFloatBuffer) {
          state.diagAnalyser.getFloatTimeDomainData(state.diagFloatBuffer);
          for (let sampleIdx = 0; sampleIdx < state.diagFloatBuffer.length; sampleIdx++) {
            const absSample = Math.abs(state.diagFloatBuffer[sampleIdx]);
            if (absSample > peakLinear) {
              peakLinear = absSample;
            }
          }
        } else if (state.diagByteBuffer) {
          state.diagAnalyser.getByteTimeDomainData(state.diagByteBuffer);
          for (let sampleIdx = 0; sampleIdx < state.diagByteBuffer.length; sampleIdx++) {
            const absSample = Math.abs((state.diagByteBuffer[sampleIdx] - 128) / 128);
            if (absSample > peakLinear) {
              peakLinear = absSample;
            }
          }
        }
      }
      const peakDbfs = peakLinear > DIAG_PEAK_FLOOR_LINEAR
        ? (20 * Math.log10(peakLinear))
        : null;
      return {
        contextState: contextState,
        audioSessionType: audioSessionType,
        sampleRate: sampleRate,
        currentTime: currentTime,
        peakLinear: peakLinear,
        peakDbfs: peakDbfs,
      };
    }

    function dispose() {
      stop();
      if (state.diagAnalyser) {
        state.diagAnalyser.disconnect();
        state.diagAnalyser = null;
        state.diagFloatBuffer = null;
        state.diagByteBuffer = null;
      }
      if (state.engine) {
        const ownsCtx = state.engine.ownsAudioContext;
        const audioCtx = state.engine.audioCtx;
        state.engine.dispose();
        state.engine = null;
        if (ownsCtx && typeof audioCtx.close === 'function') {
          audioCtx.close();
        }
      }
    }

    return {
      play: play,
      playAll: playAll,
      playAllFrom: playAllFrom,
      next: next,
      pause: pause,
      resume: resume,
      stop: stop,
      seek: seek,
      setBpm: setBpm,
      setTranspose: setTranspose,
      setVolume: setVolume,
      getMutedInstruments: getMutedInstruments,
      setInstrumentMuted: setInstrumentMuted,
      setMutedInstruments: setMutedInstruments,
      getState: getPublicState,
      getMixInput: () => ensureEngineReady().masterInput,
      getDiagnostics: getDiagnostics,
      dispose: dispose,
    };
  }

  function forEachSongEvent(compiled, startBar, endBar, visit) {
    const score = compiled.def.score;
    const stepSeconds = 60 / score.bpm / 4;
    for (let songBar = startBar; songBar < Math.min(compiled.totalBars, endBar); songBar++) {
      const secCtx = resolveSection(compiled, songBar);
      const tracks = secCtx.section.tracks.filter(function (track) {
        return typeof track !== 'object'
          || ((track.fromBar === undefined || secCtx.barInSection >= track.fromBar)
            && (track.toBar === undefined || secCtx.barInSection < track.toBar));
      });
      for (let barStep = 0; barStep < STEPS_PER_BAR; barStep++) {
        const stepIndex = songBar * STEPS_PER_BAR + barStep;
        const eventTime = stepIndex * stepSeconds + computeStepOffset(score, stepIndex, stepSeconds);
        const velocityScale = 0.88 + 0.12 * deterministicUnit(stepIndex + 311);
        for (const track of tracks) {
          const patternName = typeof track === 'object' ? track.pattern : track;
          const pattern = compiled.indexedPatterns[patternName];
          if (!pattern) {
            throw new Error('Unknown pattern in section ' + secCtx.sectionName + ': ' + String(patternName));
          }
          const patternStep = (secCtx.barInSection * STEPS_PER_BAR + barStep) % pattern.totalSteps;
          for (const event of pattern.byStep[patternStep] || []) {
            visit(event, eventTime, velocityScale);
          }
        }
      }
    }
  }

  function renderSongOffline(songIndexOrId, sampleRate, mutedInstruments) {
    const OfflineCtor = rootScope.OfflineAudioContext || rootScope.webkitOfflineAudioContext;
    if (!OfflineCtor) {
      return Promise.reject(new Error('OfflineAudioContext is unavailable in this browser.'));
    }
    const mutedSet = Array.isArray(mutedInstruments) && mutedInstruments.length > 0
      ? new Set(mutedInstruments)
      : (mutedInstruments instanceof Set && mutedInstruments.size > 0 ? mutedInstruments : null);
    const resolvedIndex = resolveSongIndex(songIndexOrId);
    const compiled = REGISTERED_SONGS[resolvedIndex];
    const songDef = compiled.def;
    const score = songDef.score;
    const stepSeconds = 60 / score.bpm / 4;
    const totalSongSteps = compiled.totalBars * STEPS_PER_BAR;
    const durationSeconds = totalSongSteps * stepSeconds;
    const frameCount = Math.max(1, Math.ceil(durationSeconds * sampleRate));
    const offlineCtx = new OfflineCtor(OUTPUT_CHANNELS, frameCount, sampleRate);

    const workletReady = songUsesWorklet(songDef)
      ? ensureWorkletLoaded(offlineCtx)
      : Promise.resolve();

    return workletReady.then(function () {
      const engine = createAudioEngine(offlineCtx, offlineCtx.destination, 1.0, createSeededRandom(OFFLINE_RENDER_RANDOM_SEED));
      const buses = buildSongBuses(engine, songDef);
      const cleanupQueue = [];
      const runtime = createSongRuntime(engine, buses, songDef.instruments, cleanupQueue);

      buses.songBus.gain.setValueAtTime(1.0, 0);

      function pruneFinished(cutoffTime) {
        let writeIndex = 0;
        for (let itemIndex = 0; itemIndex < cleanupQueue.length; itemIndex++) {
          const entry = cleanupQueue[itemIndex];
          if (entry.stopTime <= cutoffTime) {
            for (let nodeIndex = 0; nodeIndex < entry.nodes.length; nodeIndex++) {
              entry.nodes[nodeIndex].disconnect();
            }
          } else {
            cleanupQueue[writeIndex] = entry;
            writeIndex += 1;
          }
        }
        cleanupQueue.length = writeIndex;
      }

      function scheduleBarRange(startBar, endBar) {
        forEachSongEvent(compiled, startBar, endBar, function (event, eventTime, velocityScale) {
          if (!mutedSet || !mutedSet.has(event.inst)) {
            runtime.trigger(event, eventTime, stepSeconds, velocityScale, 0);
          }
        });
      }

      if (typeof offlineCtx.suspend === 'function' && typeof offlineCtx.resume === 'function') {
        function scheduleNextChunk(nextChunkBar) {
          if (nextChunkBar >= compiled.totalBars) {
            return;
          }
          const suspendTime = nextChunkBar * STEPS_PER_BAR * stepSeconds;
          offlineCtx.suspend(suspendTime).then(function () {
            pruneFinished(suspendTime);
            scheduleBarRange(nextChunkBar, nextChunkBar + OFFLINE_CHUNK_BARS);
            scheduleNextChunk(nextChunkBar + OFFLINE_CHUNK_BARS);
            return runtime.syncWorklets().then(function () {
              return offlineCtx.resume();
            });
          });
        }
        scheduleBarRange(0, OFFLINE_CHUNK_BARS);
        scheduleNextChunk(OFFLINE_CHUNK_BARS);
      } else {
        scheduleBarRange(0, compiled.totalBars);
      }

      return runtime.syncWorklets().then(function () {
        return offlineCtx.startRendering();
      }).then(function (renderedBuffer) {
        pruneFinished(Infinity);
        runtime.dispose();
        engine.dispose();
        return renderedBuffer;
      });
    });
  }

  function floatChannelToInt16(floatSamples) {
    const sampleCount = floatSamples.length;
    const intSamples = new Int16Array(sampleCount);
    for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
      const clampedSample = clampValue(floatSamples[sampleIndex], -1, 1);
      intSamples[sampleIndex] = clampedSample < 0
        ? Math.round(clampedSample * MP3_PCM_NEG_SCALE)
        : Math.round(clampedSample * MP3_PCM_POS_SCALE);
    }
    return intSamples;
  }

  function encodeMp3BlobAsync(audioBuffer) {
    const lameLib = rootScope.lamejs;
    if (!lameLib || typeof lameLib.Mp3Encoder !== 'function') {
      return Promise.reject(new Error('MP3 encoder (lamejs) is unavailable.'));
    }

    const channelCount = Math.min(2, audioBuffer.numberOfChannels);
    const frameCount = audioBuffer.length;
    const sampleRate = audioBuffer.sampleRate;
    const leftSamples = floatChannelToInt16(audioBuffer.getChannelData(0));
    const rightSamples = channelCount > 1 ? floatChannelToInt16(audioBuffer.getChannelData(1)) : null;
    const encoder = new lameLib.Mp3Encoder(channelCount, sampleRate, MP3_EXPORT_BITRATE_KBPS);
    const mp3Chunks = [];
    const sliceSampleCount = MP3_FRAME_SAMPLES * MP3_FRAMES_PER_SLICE;

    return new Promise(function (resolve, reject) {
      let sampleOffset = 0;

      function encodeNextSlice() {
        try {
          const sliceEnd = Math.min(frameCount, sampleOffset + sliceSampleCount);
          while (sampleOffset < sliceEnd) {
            const blockEnd = Math.min(sliceEnd, sampleOffset + MP3_FRAME_SAMPLES);
            const leftBlock = leftSamples.subarray(sampleOffset, blockEnd);
            const encodedBlock = rightSamples
              ? encoder.encodeBuffer(leftBlock, rightSamples.subarray(sampleOffset, blockEnd))
              : encoder.encodeBuffer(leftBlock);
            if (encodedBlock.length > 0) {
              mp3Chunks.push(new Uint8Array(encodedBlock.buffer, encodedBlock.byteOffset, encodedBlock.byteLength));
            }
            sampleOffset = blockEnd;
          }

          if (sampleOffset < frameCount) {
            setTimeout(encodeNextSlice, 0);
            return;
          }

          const flushedBlock = encoder.flush();
          if (flushedBlock.length > 0) {
            mp3Chunks.push(new Uint8Array(flushedBlock.buffer, flushedBlock.byteOffset, flushedBlock.byteLength));
          }
          resolve(new Blob(mp3Chunks, { type: 'audio/mpeg' }));
        } catch (encodeError) {
          reject(encodeError);
        }
      }

      encodeNextSlice();
    });
  }

  function renderSongMp3Blob(songIndexOrId, mutedInstruments) {
    return renderSongOffline(songIndexOrId, MP3_EXPORT_SAMPLE_RATE, mutedInstruments).then(function (renderedBuffer) {
      return encodeMp3BlobAsync(renderedBuffer);
    });
  }

  // Stands in for an AudioContext while a song is scheduled. It records the nodes that the engine makes in place of
  // sound, so the load estimate follows every change of the engine and the instruments.
  function createLoadContext() {
    const nodes = [];

    function createParam(owner) {
      const param = { owner: owner, value: 0, isSwept: false };
      param.setValueAtTime = param.cancelScheduledValues = function () {};
      param.linearRampToValueAtTime = param.exponentialRampToValueAtTime = function () {
        param.isSwept = true;
      };
      return param;
    }

    function createNode(countFlops) {
      const node = { inputs: [], countFlops: countFlops };
      for (const name of ['gain', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'threshold', 'knee', 'ratio', 'attack', 'release']) {
        node[name] = createParam(node);
      }
      node.connect = function (target) {
        if (target.owner) {
          target.isSwept = true;
        }
        (target.owner || target).inputs.push(node);
        return target;
      };
      node.disconnect = node.setPeriodicWave = function () {};
      node.start = function (startTime) {
        node.startTime = startTime;
      };
      node.stop = function (stopTime) {
        node.stopTime = stopTime;
      };
      nodes.push(node);
      return node;
    }

    function nodeMaker(flops, sweptParamName, sweptFlops) {
      return function () {
        return createNode(function (node) {
          return sweptParamName && node[sweptParamName].isSwept ? sweptFlops : flops;
        });
      };
    }

    return {
      nodes: nodes,
      sampleRate: LOAD_SAMPLE_RATE,
      destination: nodeMaker(0)(),
      createBuffer: function (channelCount, length) {
        const samples = new Float32Array(length);
        return { duration: length / LOAD_SAMPLE_RATE, getChannelData: function () { return samples; } };
      },
      createPeriodicWave: function () { return {}; },
      createBufferSource: nodeMaker(NODE_FLOPS.bufferSource),
      createOscillator: nodeMaker(NODE_FLOPS.oscillator, 'frequency', NODE_FLOPS.oscillatorSwept),
      createGain: nodeMaker(NODE_FLOPS.gain, 'gain', NODE_FLOPS.gainSwept),
      createBiquadFilter: nodeMaker(NODE_FLOPS.biquad, 'frequency', NODE_FLOPS.biquadSwept),
      createWaveShaper: nodeMaker(NODE_FLOPS.shaper),
      createDelay: nodeMaker(NODE_FLOPS.delay),
      createStereoPanner: nodeMaker(NODE_FLOPS.panner),
      createDynamicsCompressor: nodeMaker(NODE_FLOPS.compressor),
      createConvolver: function () {
        return createNode(function (node) {
          return NODE_FLOPS.convolver + NODE_FLOPS.convolverPerImpulseSecond * node.buffer.duration;
        });
      },
      createWorkletNode: function (modelName, options) {
        const model = rootScope.DSP_WORKLET_MODELS[modelName];
        const node = nodeMaker(NODE_FLOPS.worklet)();
        node.voices = [];
        node.maxVoices = model.maxVoices;
        node.port = {
          postMessage: function (message) {
            if (message.type === 'noteOn') {
              node.voices.push(model.estimateVoice(message, LOAD_SAMPLE_RATE));
            }
          },
        };
        if (options.processorOptions.note) {
          node.port.postMessage(options.processorOptions.note);
          node.startTime = node.voices[0].startSample / LOAD_SAMPLE_RATE;
          node.stopTime = node.voices[0].endSample / LOAD_SAMPLE_RATE;
        }
        return node;
      },
    };
  }

  // Estimates the floating-point operations per second that a song needs during playback: the average, and the peak in
  // any LOAD_WINDOW_SECONDS. A note counts from its start to its end. An offline render takes longer than this estimate
  // for a song with many short notes, because it schedules OFFLINE_CHUNK_BARS at once and a connected node that waits
  // for its start costs almost as much as a sounding one (Edge 159, 2026-12-17, docs/evidence/node-load/results.txt).
  function estimateSongLoad(songIndexOrId) {
    const compiled = REGISTERED_SONGS[resolveSongIndex(songIndexOrId)];
    const songDef = compiled.def;
    const stepSeconds = 60 / songDef.score.bpm / 4;
    const songSeconds = compiled.totalBars * STEPS_PER_BAR * stepSeconds;
    const context = createLoadContext();
    const engine = createAudioEngine(context, context.destination, 1.0, function () { return 0.5; });
    // The sound of these buffers does not matter here, and calculating them is slow.
    engine.karplusCache = engine.modalCache = { get: function () { return {}; } };
    engine.soundboardImpulse = { duration: SOUNDBOARD_DURATION_SECONDS };
    engine.guitarBodyImpulse = { duration: GUITAR_BODY_DURATION_SECONDS };
    const runtime = createSongRuntime(engine, buildSongBuses(engine, songDef), songDef.instruments, []);
    const sharedNodeCount = context.nodes.length;
    forEachSongEvent(compiled, 0, compiled.totalBars, function (event, eventTime, velocityScale) {
      runtime.trigger(event, eventTime, stepSeconds, velocityScale, 0);
    });

    const windows = new Float64Array(Math.ceil(songSeconds / LOAD_WINDOW_SECONDS));
    function addLoad(startTime, endTime, flopsPerSample) {
      const start = startTime / LOAD_WINDOW_SECONDS;
      const end = Math.min(windows.length, endTime / LOAD_WINDOW_SECONDS);
      for (let windowIndex = Math.floor(start); windowIndex < end; windowIndex++) {
        windows[windowIndex] += flopsPerSample * LOAD_SAMPLE_RATE
          * (Math.min(end, windowIndex + 1) - Math.max(start, windowIndex));
      }
    }

    context.nodes.forEach(function (node, nodeIndex) {
      const reach = nodeIndex < sharedNodeCount ? { startTime: 0, stopTime: songSeconds } : resolveReach(node);
      addLoad(reach.startTime, reach.stopTime, node.countFlops(node));
      if (node.voices) {
        const voices = node.voices.sort(function (left, right) { return left.startSample - right.startSample; });
        voices.forEach(function (voice, voiceIndex) {
          // A model drops its oldest voice when a note exceeds its voice limit.
          const replacement = voices[voiceIndex + node.maxVoices];
          const endSample = replacement ? Math.min(voice.endSample, replacement.startSample) : voice.endSample;
          const startTime = voice.startSample / LOAD_SAMPLE_RATE;
          addLoad(startTime, endSample / LOAD_SAMPLE_RATE, voice.flopsPerSample);
          if (voice.attackSeconds) {
            addLoad(startTime, startTime + voice.attackSeconds, voice.attackFlopsPerSample - voice.flopsPerSample);
          }
        });
      }
    });

    // When a note's node has signal: from its first source's start to its last source's stop.
    function resolveReach(node) {
      if (!node.reach) {
        node.reach = node.inputs.reduce(function (reach, input) {
          const inputReach = resolveReach(input);
          return {
            startTime: Math.min(reach.startTime, inputReach.startTime),
            stopTime: Math.max(reach.stopTime, inputReach.stopTime),
          };
        }, {
          startTime: node.startTime !== undefined ? node.startTime : Infinity,
          stopTime: node.stopTime !== undefined ? node.stopTime : 0,
        });
      }
      return node.reach;
    }

    return {
      averageFlops: windows.reduce(function (sum, flops) { return sum + flops; }, 0) / windows.length,
      peakFlops: windows.reduce(function (peak, flops) { return Math.max(peak, flops); }, 0),
    };
  }

  function escapeHtmlText(rawText) {
    return String(rawText)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function midiToDiatonic(midiNote) {
    // Place detuned notes and bend targets on the nearest staff position.
    const semitone = Math.round(midiNote);
    const semitoneToStep = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
    const semitoneIsSharp = [false, true, false, true, false, false, true, false, true, false, true, false];
    const octave = Math.floor(semitone / SEMITONES_PER_OCTAVE) - 1;
    const pitchClass = ((semitone % SEMITONES_PER_OCTAVE) + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
    return {
      diatonicStep: octave * 7 + semitoneToStep[pitchClass],
      isSharp: semitoneIsSharp[pitchClass],
    };
  }

  function formatSheetTime(seconds) {
    const tenths = Math.round(seconds * 10);
    const minutes = Math.floor(tenths / 600);
    const wholeSeconds = Math.floor(tenths / 10) % 60;
    return minutes + ':' + String(wholeSeconds).padStart(2, '0') + '.' + (tenths % 10);
  }

  function collectSongSheetBars(compiled, barLimit) {
    const barCount = barLimit ? Math.min(compiled.totalBars, barLimit) : compiled.totalBars;
    const secondsPerBar = STEPS_PER_BAR * (60 / compiled.def.score.bpm / 4);
    const bars = [];
    let nextChordId = 1;
    for (let barIndex = 0; barIndex < barCount; barIndex++) {
      const secCtx = resolveSection(compiled, barIndex);
      const barRecord = {
        barNumber: barIndex + 1,
        startTime: formatSheetTime(barIndex * secondsPerBar),
        sectionLabel: secCtx.barInSection === 0 ? secCtx.sectionLabel : '',
        byInstrument: Object.create(null),
        hairpinsByInstrument: Object.create(null),
      };
      const tracks = secCtx.section.tracks;
      for (const trackSpec of tracks) {
        const isWindowed = typeof trackSpec === 'object' && trackSpec !== null;
        if (isWindowed && ((trackSpec.fromBar !== undefined && secCtx.barInSection < trackSpec.fromBar)
          || (trackSpec.toBar !== undefined && secCtx.barInSection >= trackSpec.toBar))) {
          continue;
        }
        const patData = compiled.indexedPatterns[isWindowed ? trackSpec.pattern : trackSpec];
        if (!patData) {
          continue;
        }
        const barStartStep = (secCtx.barInSection * STEPS_PER_BAR) % patData.totalSteps;
        const barEndStep = barStartStep + STEPS_PER_BAR;
        for (const hairpin of patData.hairpins) {
          if (hairpin.from >= barEndStep || hairpin.to <= barStartStep) {
            continue;
          }
          const fromStep = Math.max(hairpin.from, barStartStep);
          const toStep = Math.min(hairpin.to, barEndStep);
          const lengthSteps = hairpin.to - hairpin.from;
          if (!barRecord.hairpinsByInstrument[hairpin.inst]) {
            barRecord.hairpinsByInstrument[hairpin.inst] = [];
          }
          barRecord.hairpinsByInstrument[hairpin.inst].push({
            fromStep: fromStep - barStartStep,
            toStep: toStep - barStartStep,
            fromShare: (fromStep - hairpin.from) / lengthSteps,
            toShare: (toStep - hairpin.from) / lengthSteps,
            rising: hairpin.rising,
          });
        }
      }
      for (let barStep = 0; barStep < STEPS_PER_BAR; barStep++) {
        const stepInSection = secCtx.barInSection * STEPS_PER_BAR + barStep;
        for (let trackIndex = 0; trackIndex < tracks.length; trackIndex++) {
          const trackSpec = tracks[trackIndex];
          const isObj = typeof trackSpec === 'object' && trackSpec !== null;
          if (isObj) {
            if (trackSpec.fromBar !== undefined && secCtx.barInSection < trackSpec.fromBar) {
              continue;
            }
            if (trackSpec.toBar !== undefined && secCtx.barInSection >= trackSpec.toBar) {
              continue;
            }
          }
          const patName = isObj ? trackSpec.pattern : trackSpec;
          const patData = compiled.indexedPatterns[patName];
          if (!patData) {
            continue;
          }
          const patStep = stepInSection % patData.totalSteps;
          const stepEvents = patData.byStep[patStep];
          if (!stepEvents) {
            continue;
          }
          for (let evtIndex = 0; evtIndex < stepEvents.length; evtIndex++) {
            const evt = stepEvents[evtIndex];
            const instName = evt.inst;
            if (!barRecord.byInstrument[instName]) {
              barRecord.byInstrument[instName] = [];
            }
            // The sheet music draws the written length of a staccato note, and compares velocities without the
            // loudness marks, so that a loud passage is not drawn as a row of accents.
            const durSteps = evt.dur !== undefined ? evt.dur : 1;
            const sharedMeta = {
              step: barStep,
              dur: durSteps,
              writtenDur: durSteps / (evt.staccato ? STACCATO_LENGTH_RATIO : 1),
              hasDur: evt.dur !== undefined,
              durSec: typeof evt.durSec === 'number' ? evt.durSec : null,
              vel: typeof evt.vel === 'number' ? evt.vel / (evt.dynamicGain !== undefined ? evt.dynamicGain : 1) : null,
              dynamic: evt.dynamic !== undefined ? evt.dynamic : null,
              staccato: evt.staccato === true,
              muted: evt.mute !== undefined,
              bendTo: typeof evt.bendTo === 'number' ? evt.bendTo : null,
              bendSec: typeof evt.bendSec === 'number' ? evt.bendSec : null,
              grace: typeof evt.grace === 'number' ? evt.grace : null,
              strum: typeof evt.strum === 'number' && evt.strum !== 0 ? evt.strum : null,
              pan: typeof evt.pan === 'number' ? evt.pan : null,
              panTo: typeof evt.panTo === 'number' ? evt.panTo : null,
            };
            if (Array.isArray(evt.notes)) {
              const chordId = nextChordId++;
              for (let noteIdx = 0; noteIdx < evt.notes.length; noteIdx++) {
                barRecord.byInstrument[instName].push(Object.assign({}, sharedMeta, {
                  midi: evt.notes[noteIdx],
                  chordId: chordId,
                }));
              }
            } else if (typeof evt.note === 'number') {
              barRecord.byInstrument[instName].push(Object.assign({}, sharedMeta, {
                midi: evt.note,
                chordId: null,
              }));
            } else {
              barRecord.byInstrument[instName].push(Object.assign({}, sharedMeta, {
                midi: null,
                chordId: null,
              }));
            }
          }
        }
      }
      bars.push(barRecord);
    }
    return bars;
  }

  // Use the same arrangement as sheet music, including chord tones,
  // pattern repeats and fromBar/toBar windows. No audio context is needed.
  function lintSong(songIndexOrId) {
    const compiled = REGISTERED_SONGS[resolveSongIndex(songIndexOrId)];
    const { instruments, score } = compiled.def;
    const issues = new Set();
    const highest = new Map();
    for (const section of score.sections) {
      for (const track of section.tracks) {
        const pattern = typeof track === 'string' ? track : track.pattern;
        if (!compiled.indexedPatterns[pattern]) {
          issues.add(section.name + ': unknown pattern ' + pattern);
        }
      }
    }
    for (const bar of collectSongSheetBars(compiled)) {
      for (const [name, notes] of Object.entries(bar.byInstrument)) {
        if (!Object.hasOwn(instruments, name)) {
          issues.add('Unknown instrument ' + name);
          continue;
        }
        const source = instruments[name].source || {};
        const model = (rootScope.DSP_WORKLET_MODELS || {})[WORKLET_PROCESSOR_BY_TYPE[source.type]];
        if (model && model.qualities && !model.qualities.includes(source.quality)) {
          issues.add(name + ': quality must be one of ' + model.qualities.join(', ') + '.');
        }
        if (model && model.hasPalmMute && !(source.mute >= 0 && source.mute <= 1)) {
          issues.add(name + ': mute must be a number from 0 to 1.');
        }
        if (source.type === 'metal' || source.type === 'noise' || source.startHz !== undefined || name === 'rim') continue;
        for (const note of notes) {
          for (const pitch of [note.midi, note.grace, note.bendTo]) {
            if (Number.isFinite(pitch) && pitch > (highest.get(name) ?? -Infinity)) highest.set(name, pitch);
          }
        }
      }
    }
    for (const [name, patch] of Object.entries(instruments)) {
      const top = highest.get(name);
      for (const stage of patch.chain || []) {
        if (stage.type === 'filter' && stage.filterType === 'lowpass' &&
            !hasRelativeCutoff(stage) && !(stage.freqEnd > 0) &&
            top !== undefined && stage.freq < midiToHz(top)) {
          issues.add(name + ': fixed lowpass ' + stage.freq + ' Hz is below MIDI ' + top +
            ' (' + midiToHz(top).toFixed(1) + ' Hz). Consider freqMult.');
        }
        if (stage.type === 'shaper' && stage.curve !== 'softClip') {
          // Screening heuristic for aggressive gain staging, not a peak prediction.
          const gain = patch.busGain ?? 1;
          if (!Number.isFinite(stage.drive) || !Number.isFinite(gain)) {
            issues.add(name + ': overdrive requires a finite drive and busGain.');
          } else if (OVERDRIVE_DRIVE * Math.abs(stage.drive * gain) > 3) {
            issues.add(name + ': high overdrive (drive ' + stage.drive + ', busGain ' + gain + '). Check output level.');
          }
        }
      }
    }
    return Array.from(issues);
  }

  function formatPanTag(panValue) {
    if (Math.abs(panValue) < 0.01) {
      return 'C';
    }
    const pct = Math.round(Math.abs(panValue) * 100);
    return (panValue < 0 ? 'L' : 'R') + pct;
  }

  function velocityToDynamic(velValue) {
    if (velValue < 0.10) { return 'pp'; }
    if (velValue < 0.18) { return 'p'; }
    if (velValue < 0.26) { return 'mp'; }
    if (velValue < 0.34) { return 'mf'; }
    if (velValue < 0.44) { return 'f'; }
    return 'ff';
  }

  function isDottedDuration(durSteps) {
    return (durSteps >= 2.6 && durSteps <= 3.4)
      || (durSteps >= 5.4 && durSteps <= 6.6)
      || (durSteps >= 10.8 && durSteps <= 13.2);
  }

  function computeInstrumentBaseVelocities(bars, instrumentOrder) {
    const baseByInstrument = Object.create(null);
    for (let orderIdx = 0; orderIdx < instrumentOrder.length; orderIdx++) {
      const instName = instrumentOrder[orderIdx];
      const velValues = [];
      for (let barIdx = 0; barIdx < bars.length; barIdx++) {
        const events = bars[barIdx].byInstrument[instName];
        if (!events) {
          continue;
        }
        for (let evtIdx = 0; evtIdx < events.length; evtIdx++) {
          if (typeof events[evtIdx].vel === 'number') {
            velValues.push(events[evtIdx].vel);
          }
        }
      }
      if (velValues.length === 0) {
        baseByInstrument[instName] = null;
      } else {
        velValues.sort(function (firstVal, secondVal) { return firstVal - secondVal; });
        baseByInstrument[instName] = velValues[Math.floor(velValues.length / 2)];
      }
    }
    return baseByInstrument;
  }

  function formatSwingLabel(score) {
    const parts = [];
    if (score.eighthSwing) {
      parts.push('Swing 8ths ' + Math.round(score.eighthSwing * 100) + '%');
    }
    if (score.swing) {
      parts.push('Swing 16ths ' + Math.round(score.swing * 100) + '%');
    }
    return parts.join(', ');
  }

  // baseVelByInstrument comes from computeInstrumentBaseVelocities over the whole song, so that the accents and
  // dynamics of a few bars match the full sheet.
  function buildSheetMusicSvgSystems(bars, instrumentOrder, instrumentsMap, barsPerSystem, baseVelByInstrument) {
    const BARS_PER_SYSTEM = barsPerSystem;
    const LEFT_MARGIN = 124;
    const BAR_WIDTH = 205;
    const RIGHT_MARGIN = 16;
    const SYSTEM_WIDTH = LEFT_MARGIN + BARS_PER_SYSTEM * BAR_WIDTH + RIGHT_MARGIN;
    const headerColumns = LEFT_MARGIN + 'fr repeat(' + BARS_PER_SYSTEM + ', ' + BAR_WIDTH + 'fr) ' + RIGHT_MARGIN + 'fr';
    const LINE_GAP = 7;
    const HALF_GAP = LINE_GAP / 2;
    const PITCHED_STAFF_HEIGHT = 78;
    const PERC_STAFF_HEIGHT = 44;
    const TOP_PAD = 30;
    const TREBLE_BOTTOM_DIATONIC = 30;
    const BASS_BOTTOM_DIATONIC = 18;
    const ACCENT_VEL_RATIO = 1.18;
    const GHOST_VEL_RATIO = 0.45;
    const HAIRPIN_HALF_HEIGHT = 4.5;
    const HAIRPIN_END_GAP = 8;
    const HAIRPIN_MIN_WIDTH = 6;
    const svgs = [];

    function getPercHeadKind(instName) {
      const lower = instName.toLowerCase();
      if (lower.indexOf('cowbell') !== -1) {
        return 'triangle';
      }
      if (lower.indexOf('hat') !== -1
        || lower.indexOf('shaker') !== -1
        || lower.indexOf('crash') !== -1
        || lower.indexOf('ride') !== -1
        || lower.indexOf('bell') !== -1
        || lower.indexOf('wood') !== -1) {
        return 'cross';
      }
      return 'circle';
    }

    function drawQuarterRest(parts, posX, centerY) {
      parts.push(
        '<path d="M ' + (posX - 2.2).toFixed(1) + ' ' + (centerY - 7.5).toFixed(1)
        + ' l 4.2 4.2 l -3.6 3.2 l 3.8 4.0 q -3.2 0.8 -3.6 3.0" '
        + 'fill="none" stroke="#444444" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>'
      );
    }

    function drawWholeRest(parts, barStartX, anchorY) {
      const centerX = barStartX + BAR_WIDTH / 2;
      parts.push(
        '<rect x="' + (centerX - 5.5).toFixed(1) + '" y="' + anchorY.toFixed(1)
        + '" width="11" height="3.6" fill="#333333"/>'
      );
    }

    function drawEventPanCue(parts, noteObj, staticPan, posX, cueY) {
      if (noteObj.pan === null && noteObj.panTo === null) {
        return;
      }
      const startPan = noteObj.pan !== null ? noteObj.pan : staticPan;
      const endPan = noteObj.panTo !== null ? noteObj.panTo : startPan;
      const label = Math.abs(endPan - startPan) > 0.01
        ? (formatPanTag(startPan) + '-' + formatPanTag(endPan))
        : formatPanTag(startPan);
      parts.push(
        '<text x="' + posX.toFixed(1) + '" y="' + cueY.toFixed(1)
        + '" text-anchor="middle" font-family="system-ui, sans-serif" font-size="7.5" fill="#444">'
        + escapeHtmlText(label) + '</text>'
      );
    }

    function stepX(barStartX, step) {
      return barStartX + 14 + (step / STEPS_PER_BAR) * (BAR_WIDTH - 22);
    }

    // A note of a line with loudness marks shows the written mark, and a note inside a hairpin shows none.
    function dynamicLabelOf(noteObj) {
      if (noteObj.dynamic !== null) {
        return noteObj.dynamic;
      }
      return noteObj.vel !== null ? velocityToDynamic(noteObj.vel) : '';
    }

    function drawHairpins(parts, hairpins, barStartX, centerY) {
      for (const hairpin of hairpins) {
        // The ends of a hairpin leave room for the loudness marks; a part that continues in the next bar does not.
        let startX = stepX(barStartX, hairpin.fromStep) + (hairpin.fromShare === 0 ? HAIRPIN_END_GAP : 0);
        let endX = stepX(barStartX, hairpin.toStep) - (hairpin.toShare === 1 ? HAIRPIN_END_GAP : 0);
        if (endX - startX < HAIRPIN_MIN_WIDTH) {
          startX = stepX(barStartX, hairpin.fromStep);
          endX = stepX(barStartX, hairpin.toStep);
        }
        const startHalf = HAIRPIN_HALF_HEIGHT * (hairpin.rising ? hairpin.fromShare : 1 - hairpin.fromShare);
        const endHalf = HAIRPIN_HALF_HEIGHT * (hairpin.rising ? hairpin.toShare : 1 - hairpin.toShare);
        for (const side of [-1, 1]) {
          parts.push('<line x1="' + startX.toFixed(1) + '" y1="' + (centerY + side * startHalf).toFixed(1)
            + '" x2="' + endX.toFixed(1) + '" y2="' + (centerY + side * endHalf).toFixed(1)
            + '" stroke="#222" stroke-width="0.9"/>');
        }
      }
    }

    function renderBeatRests(parts, barEvents, barStartX, restY) {
      if (barEvents.length === 0) {
        drawWholeRest(parts, barStartX, restY - 4);
        return;
      }
      for (let beatIdx = 0; beatIdx < 4; beatIdx++) {
        const beatStart = beatIdx * 4;
        const beatEnd = beatStart + 4;
        let beatOccupied = false;
        for (let evtIdx = 0; evtIdx < barEvents.length; evtIdx++) {
          const evt = barEvents[evtIdx];
          const evtEnd = evt.step + Math.max(1, evt.writtenDur);
          if (evt.step < beatEnd && evtEnd > beatStart) {
            beatOccupied = true;
            break;
          }
        }
        if (!beatOccupied) {
          const restX = barStartX + 14 + (beatStart / STEPS_PER_BAR) * (BAR_WIDTH - 22);
          drawQuarterRest(parts, restX, restY);
        }
      }
    }

    function renderPitchedNotes(parts, notes, staffTop, bottomDiatonic, barStartX, patchSpec, baseVel, dynamicState) {
      const staffBottomY = staffTop + 4 * LINE_GAP;
      const middleY = staffTop + 2 * LINE_GAP;
      const staticPan = patchSpec && typeof patchSpec.pan === 'number' ? patchSpec.pan : 0;
      const hasVib = Boolean(patchSpec && patchSpec.vib);
      const hasTrem = Boolean(patchSpec && patchSpec.trem);

      renderBeatRests(parts, notes, barStartX, middleY);

      const grouped = Object.create(null);
      for (let idx = 0; idx < notes.length; idx++) {
        const entry = notes[idx];
        const key = entry.step + ':' + entry.midi;
        if (!grouped[key] || entry.dur > grouped[key].dur) {
          grouped[key] = entry;
        }
      }
      const uniqueNotes = Object.keys(grouped).map(function (key) { return grouped[key]; });
      uniqueNotes.sort(function (firstNote, secondNote) {
        return firstNote.step !== secondNote.step ? (firstNote.step - secondNote.step) : (firstNote.midi - secondNote.midi);
      });

      const chordBounds = Object.create(null);
      const renderedStepMeta = Object.create(null);
      const stepBounds = Object.create(null);
      for (const noteObj of uniqueNotes) {
        const headY = staffBottomY - (midiToDiatonic(noteObj.midi).diatonicStep - bottomDiatonic) * HALF_GAP;
        // Two lines of one instrument can start notes on the same step, and only one of them may carry the marks.
        const bounds = stepBounds[noteObj.step]
          || (stepBounds[noteObj.step] = { topY: headY, bottomY: headY, staccato: false, muted: false, dynamic: null });
        bounds.topY = Math.min(bounds.topY, headY);
        bounds.bottomY = Math.max(bounds.bottomY, headY);
        bounds.staccato = bounds.staccato || noteObj.staccato;
        bounds.muted = bounds.muted || noteObj.muted;
        if (bounds.dynamic === null) bounds.dynamic = noteObj.dynamic;
      }

      for (let idx = 0; idx < uniqueNotes.length; idx++) {
        const noteObj = uniqueNotes[idx];
        const posX = barStartX + 14 + (noteObj.step / STEPS_PER_BAR) * (BAR_WIDTH - 22);
        const info = midiToDiatonic(noteObj.midi);
        const stepsAboveBottom = info.diatonicStep - bottomDiatonic;
        const posY = staffBottomY - stepsAboveBottom * HALF_GAP;
        const isHollow = noteObj.writtenDur >= 7;
        const isWhole = noteObj.writtenDur >= 14;
        const isEighth = noteObj.writtenDur <= 2.5;
        const isSixteenth = noteObj.writtenDur <= 1.25;
        const isDotted = isDottedDuration(noteObj.writtenDur);
        const isAccent = baseVel !== null && noteObj.vel !== null && noteObj.vel >= baseVel * ACCENT_VEL_RATIO;
        const isGhost = baseVel !== null && noteObj.vel !== null && noteObj.vel <= baseVel * GHOST_VEL_RATIO;

        if (noteObj.chordId !== null && noteObj.strum !== null) {
          if (!chordBounds[noteObj.chordId]) {
            chordBounds[noteObj.chordId] = { posX: posX, minY: posY, maxY: posY, strum: noteObj.strum, count: 0 };
          }
          chordBounds[noteObj.chordId].minY = Math.min(chordBounds[noteObj.chordId].minY, posY);
          chordBounds[noteObj.chordId].maxY = Math.max(chordBounds[noteObj.chordId].maxY, posY);
          chordBounds[noteObj.chordId].count += 1;
        }

        if (stepsAboveBottom < 0) {
          for (let ledgerStep = -2; ledgerStep >= stepsAboveBottom; ledgerStep -= 2) {
            const ledgerY = staffBottomY - ledgerStep * HALF_GAP;
            parts.push('<line x1="' + (posX - 6.5) + '" y1="' + ledgerY + '" x2="' + (posX + 6.5) + '" y2="' + ledgerY + '" stroke="#222" stroke-width="0.9"/>');
          }
        } else if (stepsAboveBottom > 8) {
          for (let ledgerStep = 10; ledgerStep <= stepsAboveBottom; ledgerStep += 2) {
            const ledgerY = staffBottomY - ledgerStep * HALF_GAP;
            parts.push('<line x1="' + (posX - 6.5) + '" y1="' + ledgerY + '" x2="' + (posX + 6.5) + '" y2="' + ledgerY + '" stroke="#222" stroke-width="0.9"/>');
          }
        }

        if (noteObj.grace !== null) {
          const graceInfo = midiToDiatonic(noteObj.grace);
          const graceY = staffBottomY - (graceInfo.diatonicStep - bottomDiatonic) * HALF_GAP;
          const graceX = posX - 10.5;
          parts.push(
            '<ellipse cx="' + graceX.toFixed(1) + '" cy="' + graceY.toFixed(1)
            + '" rx="2.5" ry="1.8" transform="rotate(-18 ' + graceX.toFixed(1) + ' ' + graceY.toFixed(1) + ')" fill="#111111"/>'
          );
          parts.push('<line x1="' + (graceX + 2.1).toFixed(1) + '" y1="' + graceY.toFixed(1) + '" x2="' + (graceX + 2.1).toFixed(1) + '" y2="' + (graceY - 12).toFixed(1) + '" stroke="#111111" stroke-width="0.85"/>');
          parts.push('<line x1="' + (graceX - 0.5).toFixed(1) + '" y1="' + (graceY - 6).toFixed(1) + '" x2="' + (graceX + 5.0).toFixed(1) + '" y2="' + (graceY - 10.5).toFixed(1) + '" stroke="#111111" stroke-width="0.85"/>');
          parts.push('<path d="M ' + (graceX + 1).toFixed(1) + ' ' + (graceY + 3.2).toFixed(1) + ' q 4 4 8.5 ' + (posY - graceY).toFixed(1) + '" fill="none" stroke="#111111" stroke-width="0.8"/>');
        }

        if (info.isSharp) {
          parts.push('<text x="' + (posX - 10) + '" y="' + (posY + 3) + '" font-size="10" fill="#111">#</text>');
        }
        if (isGhost) {
          parts.push('<text x="' + (posX - 7.5).toFixed(1) + '" y="' + (posY + 3).toFixed(1) + '" font-size="9" fill="#444">(</text>');
          parts.push('<text x="' + (posX + 4.8).toFixed(1) + '" y="' + (posY + 3).toFixed(1) + '" font-size="9" fill="#444">)</text>');
        }

        parts.push(
          '<ellipse cx="' + posX.toFixed(1) + '" cy="' + posY.toFixed(1)
          + '" rx="4.0" ry="2.9" transform="rotate(-18 ' + posX.toFixed(1) + ' ' + posY.toFixed(1) + ')" '
          + 'fill="' + (isHollow ? '#ffffff' : '#111111') + '" stroke="#111111" stroke-width="1.1"/>'
        );

        if (isDotted) {
          parts.push('<circle cx="' + (posX + 6.4).toFixed(1) + '" cy="' + (posY - 0.5).toFixed(1) + '" r="1.35" fill="#111111"/>');
        }

        if (!isWhole) {
          const stemDown = posY <= middleY;
          const stemX = stemDown ? (posX - 3.4) : (posX + 3.4);
          const stemEndY = stemDown ? (posY + 21) : (posY - 21);
          parts.push('<line x1="' + stemX.toFixed(1) + '" y1="' + posY.toFixed(1) + '" x2="' + stemX.toFixed(1) + '" y2="' + stemEndY.toFixed(1) + '" stroke="#111111" stroke-width="1.0"/>');
          if (hasTrem) {
            const slashMidY = (posY + stemEndY) / 2;
            parts.push('<line x1="' + (stemX - 3.5).toFixed(1) + '" y1="' + (slashMidY + 1.5).toFixed(1) + '" x2="' + (stemX + 3.5).toFixed(1) + '" y2="' + (slashMidY - 2.0).toFixed(1) + '" stroke="#111111" stroke-width="1.2"/>');
            parts.push('<line x1="' + (stemX - 3.5).toFixed(1) + '" y1="' + (slashMidY + 4.5).toFixed(1) + '" x2="' + (stemX + 3.5).toFixed(1) + '" y2="' + (slashMidY + 1.0).toFixed(1) + '" stroke="#111111" stroke-width="1.2"/>');
          }
          if (isEighth) {
            const flagDir = stemDown ? -1 : 1;
            parts.push('<path d="M ' + stemX.toFixed(1) + ' ' + stemEndY.toFixed(1) + ' q 5 ' + (3.5 * flagDir) + ' 4.5 ' + (8.5 * flagDir) + '" fill="none" stroke="#111111" stroke-width="1.1"/>');
            if (isSixteenth) {
              const secondY = stemEndY + 4 * flagDir;
              parts.push('<path d="M ' + stemX.toFixed(1) + ' ' + secondY.toFixed(1) + ' q 5 ' + (3.5 * flagDir) + ' 4.5 ' + (8.5 * flagDir) + '" fill="none" stroke="#111111" stroke-width="1.1"/>');
            }
          }
        } else if (hasTrem) {
          parts.push('<line x1="' + (posX - 3.5).toFixed(1) + '" y1="' + (posY - 7).toFixed(1) + '" x2="' + (posX + 3.5).toFixed(1) + '" y2="' + (posY - 10).toFixed(1) + '" stroke="#111111" stroke-width="1.2"/>');
        }

        if (noteObj.bendTo !== null) {
          const bendInfo = midiToDiatonic(noteObj.bendTo);
          const bendY = staffBottomY - (bendInfo.diatonicStep - bottomDiatonic) * HALF_GAP;
          const endX = posX + 13;
          const ctrlX = posX + 10;
          const ctrlY = posY;
          parts.push('<path d="M ' + (posX + 4.2).toFixed(1) + ' ' + posY.toFixed(1) + ' Q ' + ctrlX.toFixed(1) + ' ' + ctrlY.toFixed(1) + ' ' + endX.toFixed(1) + ' ' + bendY.toFixed(1) + '" fill="none" stroke="#111111" stroke-width="1.0"/>');
          const arrowDir = bendY <= posY ? 1 : -1;
          parts.push('<polyline points="' + (endX - 2.6).toFixed(1) + ',' + (bendY + 3.2 * arrowDir).toFixed(1) + ' ' + endX.toFixed(1) + ',' + bendY.toFixed(1) + ' ' + (endX + 2.6).toFixed(1) + ',' + (bendY + 3.2 * arrowDir).toFixed(1) + '" fill="none" stroke="#111111" stroke-width="0.95"/>');
        }

        if (!renderedStepMeta[noteObj.step]) {
          renderedStepMeta[noteObj.step] = true;
          if (hasVib && noteObj.dur >= 1.8) {
            const vibY = staffTop - 7;
            parts.push('<path d="M ' + (posX - 4).toFixed(1) + ' ' + vibY.toFixed(1) + ' q 2 -2.2 4 0 t 4 0 t 4 0" fill="none" stroke="#333333" stroke-width="0.95"/>');
          }
          const bounds = stepBounds[noteObj.step];
          if (bounds.muted) {
            parts.push('<text x="' + posX.toFixed(1) + '" y="' + (staffTop - 7).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#111">+</text>');
          }
          if (isAccent) {
            parts.push('<text x="' + posX.toFixed(1) + '" y="' + (staffTop - (bounds.muted ? 17 : 10)).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#111">&gt;</text>');
          }
          if (bounds.staccato) {
            // The dot stands on the side of the note heads that has no stem.
            const dotY = bounds.bottomY > middleY ? bounds.bottomY + 6.5 : bounds.topY - 6.5;
            parts.push('<circle cx="' + posX.toFixed(1) + '" cy="' + dotY.toFixed(1) + '" r="1.3" fill="#111111"/>');
          }
          drawEventPanCue(parts, noteObj, staticPan, posX, staffTop - 13);
          const dynLabel = bounds.dynamic !== null ? bounds.dynamic : dynamicLabelOf(noteObj);
          if (dynLabel !== '' && dynLabel !== dynamicState.last) {
            dynamicState.last = dynLabel;
            parts.push('<text x="' + posX.toFixed(1) + '" y="' + (staffBottomY + 18).toFixed(1) + '" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="10" fill="#222">' + dynLabel + '</text>');
          }
        }
      }

      const chordIds = Object.keys(chordBounds);
      for (let chordIdx = 0; chordIdx < chordIds.length; chordIdx++) {
        const bounds = chordBounds[chordIds[chordIdx]];
        if (bounds.count < 2) {
          continue;
        }
        const waveX = bounds.posX - 9.5;
        const topY = bounds.minY - 2;
        const bottomY = bounds.maxY + 2;
        const waveParts = ['M ' + waveX.toFixed(1) + ' ' + topY.toFixed(1)];
        let cursorWaveY = topY;
        let toggleDir = 1;
        while (cursorWaveY + 4 <= bottomY) {
          const nextY = cursorWaveY + 4;
          waveParts.push('Q ' + (waveX + 2.2 * toggleDir).toFixed(1) + ' ' + (cursorWaveY + 2).toFixed(1) + ' ' + waveX.toFixed(1) + ' ' + nextY.toFixed(1));
          cursorWaveY = nextY;
          toggleDir *= -1;
        }
        parts.push('<path d="' + waveParts.join(' ') + '" fill="none" stroke="#111111" stroke-width="0.95"/>');
        if (bounds.strum > 0) {
          parts.push('<polyline points="' + (waveX - 2.3).toFixed(1) + ',' + (topY + 3).toFixed(1) + ' ' + waveX.toFixed(1) + ',' + topY.toFixed(1) + ' ' + (waveX + 2.3).toFixed(1) + ',' + (topY + 3).toFixed(1) + '" fill="none" stroke="#111111" stroke-width="0.9"/>');
        } else {
          parts.push('<polyline points="' + (waveX - 2.3).toFixed(1) + ',' + (bottomY - 3).toFixed(1) + ' ' + waveX.toFixed(1) + ',' + bottomY.toFixed(1) + ' ' + (waveX + 2.3).toFixed(1) + ',' + (bottomY - 3).toFixed(1) + '" fill="none" stroke="#111111" stroke-width="0.9"/>');
        }
      }
    }

    for (let sysStart = 0; sysStart < bars.length; sysStart += BARS_PER_SYSTEM) {
      const sysBars = bars.slice(sysStart, sysStart + BARS_PER_SYSTEM);
      const activeSpecs = [];

      for (let orderIdx = 0; orderIdx < instrumentOrder.length; orderIdx++) {
        const instName = instrumentOrder[orderIdx];
        const midiValues = [];
        let hasAny = false;
        for (let barIdx = 0; barIdx < sysBars.length; barIdx++) {
          const events = sysBars[barIdx].byInstrument[instName];
          if (events && events.length > 0) {
            hasAny = true;
            for (let evtIdx = 0; evtIdx < events.length; evtIdx++) {
              if (typeof events[evtIdx].midi === 'number') {
                midiValues.push(events[evtIdx].midi);
              }
            }
          }
        }
        if (!hasAny) {
          continue;
        }
        const isPitched = midiValues.length > 0;
        let isTreble = true;
        if (isPitched) {
          midiValues.sort(function (firstVal, secondVal) { return firstVal - secondVal; });
          const medianMidi = midiValues[Math.floor(midiValues.length / 2)];
          isTreble = medianMidi >= 60;
        }
        activeSpecs.push({ instName: instName, isPitched: isPitched, isTreble: isTreble });
      }

      // Order staves: treble pitched -> bass pitched -> unpitched percussion.
      activeSpecs.sort(function (firstSpec, secondSpec) {
        const firstRank = firstSpec.isPitched ? (firstSpec.isTreble ? 0 : 1) : 2;
        const secondRank = secondSpec.isPitched ? (secondSpec.isTreble ? 0 : 1) : 2;
        return firstRank - secondRank;
      });

      let cursorY = TOP_PAD;
      for (let specIdx = 0; specIdx < activeSpecs.length; specIdx++) {
        const spec = activeSpecs[specIdx];
        spec.topY = cursorY;
        cursorY += spec.isPitched ? PITCHED_STAFF_HEIGHT : PERC_STAFF_HEIGHT;
      }
      const systemHeight = Math.max(88, cursorY + 18);
      const staffRightX = LEFT_MARGIN + sysBars.length * BAR_WIDTH;
      const parts = [];
      // Keep the bar starts aligned with the score while scrolling through the instruments.
      parts.push('<section class="sheet-system"><div class="bar-header" style="grid-template-columns:' + headerColumns + '">');
      parts.push('<div class="instrument-heading">Instrument</div>');
      for (const bar of sysBars) {
        parts.push('<div class="bar-heading"><span class="bar-number">Bar ' + bar.barNumber + '</span>');
        if (bar.sectionLabel) {
          parts.push(' <strong>' + escapeHtmlText(bar.sectionLabel) + '</strong>');
        }
        parts.push('<span class="bar-time">' + bar.startTime + '</span></div>');
      }
      parts.push('</div>');
      parts.push('<svg class="system-svg" viewBox="0 0 ' + SYSTEM_WIDTH + ' ' + systemHeight + '" xmlns="http://www.w3.org/2000/svg">');

      if (activeSpecs.length > 0) {
        const firstTop = activeSpecs[0].topY;
        const lastSpec = activeSpecs[activeSpecs.length - 1];
        const lastBottom = lastSpec.isPitched ? (lastSpec.topY + 4 * LINE_GAP) : (lastSpec.topY + 12);
        parts.push('<line x1="' + (LEFT_MARGIN - 36) + '" y1="' + firstTop + '" x2="' + (LEFT_MARGIN - 36) + '" y2="' + lastBottom + '" stroke="#111" stroke-width="1.8"/>');
      }

      for (let specIdx = 0; specIdx < activeSpecs.length; specIdx++) {
        const spec = activeSpecs[specIdx];
        const patchSpec = instrumentsMap ? instrumentsMap[spec.instName] : null;
        const baseVel = baseVelByInstrument[spec.instName];
        const dynamicState = { last: null };
        const staffLeftX = LEFT_MARGIN - 36;
        const labelY = spec.isPitched ? (spec.topY + 14) : (spec.topY + 11);
        parts.push('<text x="' + (staffLeftX - 6) + '" y="' + labelY + '" text-anchor="end" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#111">' + escapeHtmlText(spec.instName) + '</text>');

        const subTags = [];
        const staticPan = patchSpec && typeof patchSpec.pan === 'number' ? patchSpec.pan : 0;
        subTags.push(formatPanTag(staticPan));
        if (patchSpec && patchSpec.vib) {
          subTags.push('vib.');
        }
        if (patchSpec && patchSpec.trem) {
          subTags.push('trem.');
        }
        parts.push('<text x="' + (staffLeftX - 6) + '" y="' + (labelY + 11) + '" text-anchor="end" font-family="system-ui, sans-serif" font-size="8.5" font-style="italic" fill="#555">' + escapeHtmlText(subTags.join('  ')) + '</text>');

        if (spec.isPitched) {
          for (let lineIdx = 0; lineIdx < 5; lineIdx++) {
            const lineY = spec.topY + lineIdx * LINE_GAP;
            parts.push('<line x1="' + staffLeftX + '" y1="' + lineY + '" x2="' + staffRightX + '" y2="' + lineY + '" stroke="#666" stroke-width="0.85"/>');
          }
          parts.push('<text x="' + (staffLeftX + 5) + '" y="' + (spec.topY + 23) + '" font-size="22" fill="#111">' + (spec.isTreble ? 'G' : 'F') + '</text>');
          if (sysStart === 0) {
            parts.push('<text x="' + (staffLeftX + 22) + '" y="' + (spec.topY + 12) + '" font-size="12" font-weight="700" fill="#111">4</text>');
            parts.push('<text x="' + (staffLeftX + 22) + '" y="' + (spec.topY + 25) + '" font-size="12" font-weight="700" fill="#111">4</text>');
          }
          for (let barIdx = 0; barIdx < sysBars.length; barIdx++) {
            const barStartX = LEFT_MARGIN + barIdx * BAR_WIDTH;
            const barEndX = barStartX + BAR_WIDTH;
            parts.push('<line x1="' + barEndX + '" y1="' + spec.topY + '" x2="' + barEndX + '" y2="' + (spec.topY + 4 * LINE_GAP) + '" stroke="#222" stroke-width="0.9"/>');
            const barEvents = sysBars[barIdx].byInstrument[spec.instName] || [];
            renderPitchedNotes(parts, barEvents, spec.topY, spec.isTreble ? TREBLE_BOTTOM_DIATONIC : BASS_BOTTOM_DIATONIC, barStartX, patchSpec, baseVel, dynamicState);
            drawHairpins(parts, sysBars[barIdx].hairpinsByInstrument[spec.instName] || [], barStartX, spec.topY + 4 * LINE_GAP + 14.5);
          }
        } else {
          const lineY = spec.topY + 12;
          const headKind = getPercHeadKind(spec.instName);
          const hasTrem = Boolean(patchSpec && patchSpec.trem);
          parts.push('<line x1="' + staffLeftX + '" y1="' + lineY + '" x2="' + staffRightX + '" y2="' + lineY + '" stroke="#777" stroke-width="0.9"/>');
          parts.push('<line x1="' + (staffLeftX + 8) + '" y1="' + (lineY - 5) + '" x2="' + (staffLeftX + 8) + '" y2="' + (lineY + 5) + '" stroke="#222" stroke-width="1.6"/>');
          parts.push('<line x1="' + (staffLeftX + 12) + '" y1="' + (lineY - 5) + '" x2="' + (staffLeftX + 12) + '" y2="' + (lineY + 5) + '" stroke="#222" stroke-width="1.6"/>');
          for (let barIdx = 0; barIdx < sysBars.length; barIdx++) {
            const barStartX = LEFT_MARGIN + barIdx * BAR_WIDTH;
            const barEndX = barStartX + BAR_WIDTH;
            parts.push('<line x1="' + barEndX + '" y1="' + (lineY - 6) + '" x2="' + barEndX + '" y2="' + (lineY + 6) + '" stroke="#222" stroke-width="0.9"/>');
            const barEvents = sysBars[barIdx].byInstrument[spec.instName] || [];
            renderBeatRests(parts, barEvents, barStartX, lineY);
            drawHairpins(parts, sysBars[barIdx].hairpinsByInstrument[spec.instName] || [], barStartX, lineY + 11.5);
            const seenStep = Object.create(null);
            for (let evtIdx = 0; evtIdx < barEvents.length; evtIdx++) {
              const hitEvt = barEvents[evtIdx];
              const stepVal = hitEvt.step;
              if (seenStep[stepVal]) {
                continue;
              }
              seenStep[stepVal] = true;
              const hitX = barStartX + 14 + (stepVal / STEPS_PER_BAR) * (BAR_WIDTH - 22);
              const isAccent = baseVel !== null && hitEvt.vel !== null && hitEvt.vel >= baseVel * ACCENT_VEL_RATIO;
              const isGhost = baseVel !== null && hitEvt.vel !== null && hitEvt.vel <= baseVel * GHOST_VEL_RATIO;
              if (isGhost) {
                parts.push('<text x="' + (hitX - 6.8).toFixed(1) + '" y="' + (lineY + 3).toFixed(1) + '" font-size="9" fill="#444">(</text>');
                parts.push('<text x="' + (hitX + 4.2).toFixed(1) + '" y="' + (lineY + 3).toFixed(1) + '" font-size="9" fill="#444">)</text>');
              }
              if (headKind === 'cross') {
                parts.push('<text x="' + (hitX - 3.2).toFixed(1) + '" y="' + (lineY + 3.5).toFixed(1) + '" font-size="11" font-weight="700" fill="#111">x</text>');
              } else if (headKind === 'triangle') {
                parts.push('<polygon points="' + hitX.toFixed(1) + ',' + (lineY - 3.6).toFixed(1) + ' ' + (hitX - 3.6).toFixed(1) + ',' + (lineY + 3.2).toFixed(1) + ' ' + (hitX + 3.6).toFixed(1) + ',' + (lineY + 3.2).toFixed(1) + '" fill="#111"/>');
              } else {
                parts.push('<circle cx="' + hitX.toFixed(1) + '" cy="' + lineY + '" r="3.1" fill="#111"/>');
              }
              parts.push('<line x1="' + (hitX + 2.8).toFixed(1) + '" y1="' + lineY + '" x2="' + (hitX + 2.8).toFixed(1) + '" y2="' + (lineY - 12) + '" stroke="#111" stroke-width="0.9"/>');
              if (hasTrem) {
                parts.push('<line x1="' + (hitX - 0.5).toFixed(1) + '" y1="' + (lineY - 5).toFixed(1) + '" x2="' + (hitX + 6.0).toFixed(1) + '" y2="' + (lineY - 8).toFixed(1) + '" stroke="#111" stroke-width="1.1"/>');
              }
              if (isAccent) {
                parts.push('<text x="' + hitX.toFixed(1) + '" y="' + (lineY - 14).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#111">&gt;</text>');
              }
              if (hitEvt.staccato) {
                parts.push('<circle cx="' + hitX.toFixed(1) + '" cy="' + (lineY + 6).toFixed(1) + '" r="1.2" fill="#111111"/>');
              }
              drawEventPanCue(parts, hitEvt, staticPan, hitX, lineY - 15);
              const dynLabel = dynamicLabelOf(hitEvt);
              if (dynLabel !== '' && dynLabel !== dynamicState.last) {
                dynamicState.last = dynLabel;
                parts.push('<text x="' + hitX.toFixed(1) + '" y="' + (lineY + 15).toFixed(1) + '" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-weight="700" font-size="9.5" fill="#222">' + dynLabel + '</text>');
              }
            }
          }
        }
      }

      parts.push('</svg></section>');
      svgs.push(parts.join(''));
    }
    return svgs.join('\n');
  }

  // A sound effect, such as a noise sweep, is not an instrument, so it gets no staff.
  function listMusicalInstruments(songDef) {
    return Object.keys(songDef.instruments).filter(function (instName) {
      return songDef.instruments[instName].isSoundEffect !== true;
    });
  }

  function renderSongSheetMusicHtml(songIndexOrId, maxBars) {
    const resolvedIndex = resolveSongIndex(songIndexOrId);
    const compiled = REGISTERED_SONGS[resolvedIndex];
    const songDef = compiled.def;
    const bars = collectSongSheetBars(compiled, maxBars);
    const instrumentOrder = listMusicalInstruments(songDef);
    const systemsMarkup = instrumentOrder.length === 0
      ? '  <p class="summary">This is a sound effect. It has no instruments and no sheet music.</p>'
      : buildSheetMusicSvgSystems(bars, instrumentOrder, songDef.instruments, SHEET_BARS_PER_SYSTEM,
        computeInstrumentBaseVelocities(bars, instrumentOrder));
    const titleText = escapeHtmlText(songDef.title);
    const metaParts = [songDef.keyLabel, songDef.score.bpm + ' BPM', bars.length + ' bars'];
    const swingLabel = formatSwingLabel(songDef.score);
    if (swingLabel) {
      metaParts.push(swingLabel);
    }
    const metaText = escapeHtmlText(metaParts.join(' | '));
    const descriptionText = songDef.description || songDef.synthesisSummary || '';
    const summaryMarkup = descriptionText
      ? ('  <p class="summary">' + escapeHtmlText(descriptionText) + '</p>')
      : '';

    return [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      '  <title>' + titleText + ' - Sheet Music</title>',
      '  <style>',
      '    body { margin: 24px auto; max-width: 980px; padding: 0 16px; background: #ffffff; color: #111111; font-family: Georgia, "Times New Roman", serif; }',
      '    header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #cccccc; padding-bottom: 8px; margin-bottom: 8px; }',
      '    h1 { margin: 0; font-size: 24px; }',
      '    .meta { font-family: system-ui, sans-serif; font-size: 13px; color: #444444; }',
      '    .summary { margin: 0 0 16px 0; font-family: system-ui, sans-serif; font-size: 12px; color: #555555; }',
      '    .sheet-system { margin-bottom: 14px; break-inside: avoid; }',
      '    .bar-header { display: grid; position: sticky; top: 0; z-index: 1; background: #f5f8fa; border-block: 1px solid #cbd6dc; font: 12px/1.4 system-ui, sans-serif; font-variant-numeric: tabular-nums; }',
      '    .instrument-heading { align-self: center; text-align: center; font-weight: 600; color: #465762; }',
      '    .bar-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; border-left: 1px solid #cbd6dc; padding: 4px 8px; }',
      '    .bar-number { color: #465762; }',
      '    .bar-time { flex-basis: 100%; font-size: 16px; font-weight: 700; color: #12536c; }',
      '    .system-svg { display: block; width: 100%; height: auto; }',
      '    @media screen and (max-width: 720px) { body { min-width: 688px; } }',
      '    @media print { body { margin: 0; max-width: none; } .bar-header { position: static; } }',
      '  </style>',
      '</head>',
      '<body>',
      '  <header>',
      '    <h1>' + titleText + '</h1>',
      '    <div class="meta">' + metaText + '</div>',
      '  </header>',
      summaryMarkup,
      systemsMarkup,
      '</body>',
      '</html>',
    ].filter(Boolean).join('\n');
  }

  // Sheet music of the listed bars, one system wide, for a view that follows playback, such as the performance view's
  // score. barIndexes count from 0. staffCount is how many of the instruments play in those bars; each gets a staff.
  function renderSongBarsSheetMarkup(songIndexOrId, barIndexes, instrumentNames) {
    const compiled = REGISTERED_SONGS[resolveSongIndex(songIndexOrId)];
    const songDef = compiled.def;
    instrumentNames.forEach(function (instName) {
      if (!Object.hasOwn(songDef.instruments, instName)) {
        throw new Error('Song ' + songDef.id + ' has no instrument ' + instName + '.');
      }
    });
    const allBars = collectSongSheetBars(compiled, null);
    const bars = barIndexes.map(function (barIndex) {
      if (!Number.isInteger(barIndex) || barIndex < 0 || barIndex >= allBars.length) {
        throw new Error('Song ' + songDef.id + ' has no bar index ' + barIndex + '.');
      }
      return allBars[barIndex];
    });
    const instrumentOrder = listMusicalInstruments(songDef).filter(function (instName) { return instrumentNames.includes(instName); });
    const staffCount = instrumentOrder.filter(function (instName) {
      return bars.some(function (bar) { return (bar.byInstrument[instName] || []).length > 0; });
    }).length;
    return {
      markup: buildSheetMusicSvgSystems(bars, instrumentOrder, songDef.instruments, bars.length,
        computeInstrumentBaseVelocities(allBars, instrumentOrder)),
      staffCount: staffCount,
    };
  }

  // Every note of one loop at the song's nominal tempo, for a view that follows playback, such as performance-view.js.
  // Steps include swing and per-step timing offsets. Durations repeat the fallbacks of trigger() in createSongRuntime.
  function getSongPerformance(songIndexOrId) {
    const compiled = REGISTERED_SONGS[resolveSongIndex(songIndexOrId)];
    const songDef = compiled.def;
    const stepSeconds = 60 / songDef.score.bpm / 4;
    const bars = collectSongSheetBars(compiled, null);
    const instruments = Object.keys(songDef.instruments).map(function (instName) {
      const patch = songDef.instruments[instName];
      const notes = [];
      for (let barIndex = 0; barIndex < bars.length; barIndex++) {
        const barNotes = bars[barIndex].byInstrument[instName] || [];
        for (let noteIndex = 0; noteIndex < barNotes.length; noteIndex++) {
          const barNote = barNotes[noteIndex];
          const songStep = barIndex * STEPS_PER_BAR + barNote.step;
          const fixedSeconds = barNote.durSec !== null ? barNote.durSec : (barNote.hasDur ? null : patch.defaultDurSec);
          notes.push({
            step: songStep + computeStepOffset(songDef.score, songStep, stepSeconds) / stepSeconds,
            durationSteps: fixedSeconds ? fixedSeconds / stepSeconds : barNote.dur,
            midi: barNote.midi,
          });
        }
      }
      return {
        name: instName,
        sourceType: patch.source ? patch.source.type : '',
        isSoundEffect: patch.isSoundEffect === true,
        pan: patch.pan || 0,
        notes: notes,
      };
    });
    return {
      songId: songDef.id,
      totalSteps: compiled.totalBars * STEPS_PER_BAR,
      stepSeconds: stepSeconds,
      instruments: instruments,
    };
  }

  function setSongPlayPercent(songIndex, playPercent) {
    const compiled = REGISTERED_SONGS[songIndex];
    const desc = SONG_DESCRIPTORS[songIndex];
    if (!compiled || !desc) {
      return;
    }
    const pct = (typeof playPercent === 'number' && Number.isFinite(playPercent) && playPercent > 0 && playPercent < 100)
      ? Math.round(playPercent)
      : 100;
    compiled.playPercent = pct;
    desc.playPercent = pct;
  }

  function applyCatalogPlayPercents(catalogEntries) {
    if (!Array.isArray(catalogEntries)) {
      return;
    }
    const byId = Object.create(null);
    for (let entryIdx = 0; entryIdx < catalogEntries.length; entryIdx++) {
      const entry = catalogEntries[entryIdx];
      if (entry && typeof entry === 'object' && typeof entry.file === 'string' && typeof entry.playPercent === 'number') {
        const stem = entry.file.split('/').pop().replace(/\.js$/i, '');
        byId[stem] = entry.playPercent;
      }
    }
    for (let songIdx = 0; songIdx < SONG_DESCRIPTORS.length; songIdx++) {
      const desc = SONG_DESCRIPTORS[songIdx];
      if (desc && Object.prototype.hasOwnProperty.call(byId, desc.id)) {
        setSongPlayPercent(songIdx, byId[desc.id]);
      }
    }
  }

  // Offline comparisons can pass a recording through the same static effect
  // stages as a preset without creating another player or a song bus.
  function connectStaticEffects(input, stages) {
    const compiled = stages.map(function (stage) {
      if (hasRelativeCutoff(stage)) {
        throw new Error('Pitch-relative filters require a note and cannot be used in connectStaticEffects.');
      }
      if (stage.type !== 'shaper') return stage;
      const curveData = stage.curve === 'softClip'
        ? createCurve(SOFT_CLIP_DRIVE, 0, true)
        : createCurve(OVERDRIVE_DRIVE, OVERDRIVE_BIAS, false);
      return Object.assign({}, stage, { curveData });
    });
    return applyFilterChain(input.context, input, compiled, 0, 0, []);
  }

  rootScope.AudioEngine = {
    SONGS: SONG_DESCRIPTORS,
    PRESETS: INSTRUMENT_PRESETS,
    clearSongs: clearSongs,
    registerPreset: registerPreset,
    registerInstrument: registerInstrument,
    INSTRUMENTS: META_INSTRUMENTS,
    getPreset: getPreset,
    connectStaticEffects: connectStaticEffects,
    registerSong: registerSong,
    setSongPlayPercent: setSongPlayPercent,
    applyCatalogPlayPercents: applyCatalogPlayPercents,
    getSongById: getSongById,
    lintSong: lintSong,
    pickRandomSong: pickRandomSong,
    estimateSongLoad: estimateSongLoad,
    renderSongOffline: renderSongOffline,
    renderSongMp3Blob: renderSongMp3Blob,
    renderSongSheetMusicHtml: renderSongSheetMusicHtml,
    renderSongBarsSheetMarkup: renderSongBarsSheetMarkup,
    getSongPerformance: getSongPerformance,
    createPlayer: createPlayer,
  };
}(typeof window !== 'undefined' ? window : globalThis));

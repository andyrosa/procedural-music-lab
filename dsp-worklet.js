'use strict';

// The AudioWorklet scope runs these models. A page that loads this file as a script gets the classes in
// DSP_WORKLET_MODELS instead, so that audio-engine.js can estimate the load of a song from each model's estimateVoice.
function defineDspWorkletProcessors(AudioWorkletProcessor, registerProcessor) {
  // AudioWorklet processor implementing Bank, Zambon, and Fontana (2010, IEEE TASLP),
  // "A Modal-Based Real-Time Piano Synthesizer", https://doi.org/10.1109/TASL.2010.2040524
  // Models coupled nonlinear felt hammer, 1/2/3-string unison tension, stiff-string
  // inharmonicity, dual-polarization two-stage decay, and quadratic phantom partials.

  const TWO_PI = 2 * Math.PI;
  const MIDI_A4 = 69;
  const FREQ_A4_HZ = 440;
  const SEMITONES_PER_OCTAVE = 12;
  const PIANO_MAX_VOICES = 32;
  const PIANO_UNDAMPED_MIDI_THRESHOLD = 89;
  const PIANO_HAMMER_SUBSTEPS = 8;
  const PIANO_PER_STRING_TENSION_N = 750.0;
  const PIANO_STEEL_LONGITUDINAL_SPEED = 5100.0;
  const PIANO_BRIDGE_OUTPUT_SCALE = 0.024;

  // The cost of one sample of one note, in nanoseconds on the measured computer, which song loads count as
  // floating-point operations. Evidence: docs/evidence/node-load/results.txt.
  const PIANO_HAMMER_CONTACT_SECONDS = 0.0012;
  const PIANO_MODE_FLOPS = 10;
  const PIANO_HAMMER_READ_FLOPS = 2;
  const PIANO_LONGITUDINAL_FLOPS = 20;
  const PIANO_VOICE_FLOPS = 45;
  const ACOUSTIC_GUITAR_FLOPS = 130;
  const ELECTRIC_BASS_FLOPS = 65;
  const ELECTRIC_LEAD_STRING_FLOPS = 60;
  const ELECTRIC_LEAD_DISPERSION_FLOPS = 15;
  const ELECTRIC_LEAD_VOICE_FLOPS = 40;
  const SILENT_FRAMES_BEFORE_END = 512;
  const STRING_SILENCE_THRESHOLD = 1e-6;
  const PIANO_MIN_MODES = 4;
  const PIANO_LONGITUDINAL_MODES = 10;
  // What the piano calculates at each quality. Fewer modes give a duller tone. One polarization gives a note with one
  // decay rate and no beating. A higher silence threshold ends a fading note sooner.
  const PIANO_QUALITIES = {
    high: { maxModes: 28, polarizationCount: 2, silenceThreshold: 1e-4 },
    medium: { maxModes: 16, polarizationCount: 2, silenceThreshold: 1e-4 },
    low: { maxModes: 8, polarizationCount: 1, silenceThreshold: 1e-3 },
    minimal: { maxModes: 4, polarizationCount: 1, silenceThreshold: 1e-3 },
  };
  // The first polarization of a string decays fast and the second decays slowly. A string with one polarization
  // decays at a rate between them, so that its note lasts about as long.
  const PIANO_FIRST_DECAY_SCALE = 0.5;
  const PIANO_SECOND_DECAY_SCALE = 1.15 / 0.78;
  const PIANO_SINGLE_DECAY_SCALE = 0.8;

  function midiToHz(midiNote) {
    return FREQ_A4_HZ * Math.pow(2, (midiNote - MIDI_A4) / SEMITONES_PER_OCTAVE);
  }

  function clampValue(value, minValue, maxValue) {
    return Math.min(maxValue, Math.max(minValue, value));
  }

  // Deterministic PRNG (xorshift32) so AudioWorklet output is repeatable across
  // live playback and OfflineAudioContext renders.
  function createPrng(initialSeed) {
    let state = (initialSeed >>> 0) || 0x12345678;
    return function nextUnit() {
      state ^= (state << 13) >>> 0;
      state ^= (state >>> 17) >>> 0;
      state ^= (state << 5) >>> 0;
      return ((state >>> 0) / 4294967296) * 2 - 1;
    };
  }

  // Estimate grand piano string inharmonicity coefficient B from MIDI note.
  // Matches measured Steinway/concert grand curves (~0.0001 in bass, ~0.00035 mid,
  // rising smoothly above 0.004 in the top octave).
  function pianoInharmonicityB(midiNote) {
    const normalized = (midiNote - 21) / 87;
    if (midiNote <= 40) {
      return 0.00009 + 0.00018 * Math.pow((40 - midiNote) / 19, 2);
    }
    return 0.00012 * Math.pow(10, 1.55 * Math.pow(Math.max(0, normalized - 0.15), 1.65));
  }

  // Physical string length in meters matching a concert grand scale
  // (C1 ~ 1.80 m, C4 = 0.62 m, C8 = 0.052 m).
  function pianoStringLengthMeters(midiNote) {
    if (midiNote <= 60) {
      return 1.80 * Math.pow(0.62 / 1.80, (midiNote - 24) / 36);
    }
    return 0.62 * Math.pow(0.052 / 0.62, (midiNote - 60) / 48);
  }

  // Bank, Zambon, and Fontana (2010, IEEE TASLP) physical modal piano voice:
  // - Lumped nonlinear felt hammer: hammerMass * d2(hammerDisp)/dt2 = -hammerForce,
  //   hammerForce = hammerStiff * max(0, hammerDisp - stringDisp)^feltExp.
  // - Bidirectional coupling to damped second-order transverse string modes with
  //   1/2/3-string unison tension (750/1500/2250 N) and modal mass 0.5 * linearMass * stringLen.
  // - Bridge-force readout: stringTension * sum((partial * pi / stringLen) * modeDisp).
  // - Quadratic longitudinal phantom-partial coupling from sum((k*pi/L)^2 * modeDisp^2).
  // One direction of vibration of a string: the state of its modes, and their rotation and decay over one sample
  // and over one hammer substep.
  function createPianoPolarization(modeCount, hammerCoupling, bridgeWeight) {
    const polarization = { hammerCoupling: hammerCoupling, bridgeWeight: bridgeWeight };
    for (const name of ['disp', 'vel', 'cos', 'sinOverOmega', 'omegaSin', 'sustain', 'damped',
      'subCos', 'subSinOverOmega', 'subOmegaSin', 'subSustain']) {
      polarization[name] = new Float64Array(modeCount);
    }
    return polarization;
  }

  function setPianoMode(polarization, modeIndex, omega, sustainSeconds, damperSeconds, sampleDt, subDt) {
    polarization.cos[modeIndex] = Math.cos(omega * sampleDt);
    polarization.sinOverOmega[modeIndex] = Math.sin(omega * sampleDt) / omega;
    polarization.omegaSin[modeIndex] = omega * Math.sin(omega * sampleDt);
    polarization.sustain[modeIndex] = Math.exp(-sampleDt / sustainSeconds);
    polarization.damped[modeIndex] = Math.exp(-sampleDt / damperSeconds);
    polarization.subCos[modeIndex] = Math.cos(omega * subDt);
    polarization.subSinOverOmega[modeIndex] = Math.sin(omega * subDt) / omega;
    polarization.subOmegaSin[modeIndex] = omega * Math.sin(omega * subDt);
    polarization.subSustain[modeIndex] = Math.exp(-subDt / sustainSeconds);
  }

  // Free-string evolution over one sample with exact exponential rotation.
  function rotatePianoModes(polarization, decay, modeCount) {
    const disp = polarization.disp;
    const vel = polarization.vel;
    const cos = polarization.cos;
    const sinOverOmega = polarization.sinOverOmega;
    const omegaSin = polarization.omegaSin;
    for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
      const prevDisp = disp[modeIdx];
      const prevVel = vel[modeIdx];
      disp[modeIdx] = decay[modeIdx] * (cos[modeIdx] * prevDisp + sinOverOmega[modeIdx] * prevVel);
      vel[modeIdx] = decay[modeIdx] * (cos[modeIdx] * prevVel - omegaSin[modeIdx] * prevDisp);
    }
  }

  // Evolution over one hammer substep with exact rotation plus the hammer impulse.
  function strikePianoModes(polarization, modeShape, forcePerMass, subDt, modeCount) {
    const disp = polarization.disp;
    const vel = polarization.vel;
    const cos = polarization.subCos;
    const sinOverOmega = polarization.subSinOverOmega;
    const omegaSin = polarization.subOmegaSin;
    const decay = polarization.subSustain;
    const dispPerShape = forcePerMass * polarization.hammerCoupling * 0.5 * subDt * subDt;
    const velPerShape = forcePerMass * polarization.hammerCoupling * subDt;
    for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
      const prevDisp = disp[modeIdx];
      const prevVel = vel[modeIdx];
      const shapeVal = modeShape[modeIdx];
      disp[modeIdx] = decay[modeIdx] * (cos[modeIdx] * prevDisp + sinOverOmega[modeIdx] * prevVel) + shapeVal * dispPerShape;
      vel[modeIdx] = decay[modeIdx] * (cos[modeIdx] * prevVel - omegaSin[modeIdx] * prevDisp) + shapeVal * velPerShape;
    }
  }

  function createPianoVoice(sampleRate, note, seed) {
    const quality = PIANO_QUALITIES[note.quality];
    if (!quality) {
      throw new Error('Unknown bankPiano quality: ' + String(note.quality));
    }
    const midiNote = note.midiNote;
    const fundamentalHz = midiToHz(midiNote);
    const clampedVel = clampValue(note.velocity, 0.02, 1.25);
    const pitchNorm = clampValue((midiNote - 21) / 87, 0, 1);
    const inharmB = pianoInharmonicityB(midiNote);
    const nyquistLimit = sampleRate * 0.44;

    const stringLen = pianoStringLengthMeters(midiNote);
    // Real concert grand string count per key: 1 wound bass string below A1 (MIDI 33),
    // 2 strings A1-F2 (MIDI 33-41), and 3 unison steel strings from F#2 (MIDI 42) upward.
    const stringCount = midiNote < 33 ? 1 : (midiNote < 42 ? 2 : 3);
    const stringTension = PIANO_PER_STRING_TENSION_N * stringCount;
    const waveSpeed = 2 * stringLen * fundamentalHz;
    const linearMass = stringTension / (waveSpeed * waveSpeed);
    const modalMass = 0.5 * linearMass * stringLen;

    // Physical hammer parameters across C1 to C8 (Chaigne-Askenfelt / Bank-Sujbert).
    const hammerMass = 0.0050 * Math.pow(0.0018 / 0.0050, pitchNorm);
    const feltExp = 2.2 + 0.6 * pitchNorm;
    const hammerStiff = 3.0e8 * Math.pow(8.0e11 / 3.0e8, Math.pow(pitchNorm, 0.9));
    const strikeRatio = midiNote <= 72
      ? 0.12
      : 0.12 + 0.10 * ((midiNote - 72) / 36);
    const initHammerVel = 0.35 + 4.15 * Math.pow(clampedVel, 1.3);

    const targetModes = Math.min(
      quality.maxModes,
      Math.max(PIANO_MIN_MODES, Math.floor(nyquistLimit / fundamentalHz))
    );

    // Unison string detuning (1 wound string below A1, 2-3 strings above).
    const hasUnison = stringCount > 1;
    const unisonDetuneRatio = hasUnison
      ? (1 + (0.00042 + 0.00032 * ((Math.max(40, midiNote) - 40) / 68)))
      : 1.00022;

    const baseDecaySec = 6.2 * Math.pow(0.16, pitchNorm);
    const damperTimeSec = midiNote >= PIANO_UNDAMPED_MIDI_THRESHOLD
      ? baseDecaySec
      : clampValue(0.042 + 0.075 * (1 - pitchNorm), 0.032, 0.13);

    const sampleDt = 1.0 / sampleRate;
    const subDt = sampleDt / PIANO_HAMMER_SUBSTEPS;

    // The hammer drives the second polarization weakly, and the bridge hears less of it.
    const secondCoupling = hasUnison ? 0.38 : 0.22;
    const secondBridgeWeight = hasUnison ? 0.42 : 0.25;
    const isSingle = quality.polarizationCount === 1;
    const first = createPianoPolarization(targetModes, 1, 0.65);
    const second = isSingle ? null : createPianoPolarization(targetModes, secondCoupling, secondBridgeWeight);
    const firstDecayScale = isSingle ? PIANO_SINGLE_DECAY_SCALE : PIANO_FIRST_DECAY_SCALE;

    const modeShape = new Float64Array(targetModes);
    const bridgeCoeff = new Float64Array(targetModes);
    const slopeSq = new Float64Array(targetModes);

    let activeModeCount = 0;
    for (let partial = 1; partial <= targetModes; partial++) {
      const modeHz = partial * fundamentalHz * Math.sqrt(1 + inharmB * partial * partial);
      if (modeHz >= nyquistLimit) {
        break;
      }
      const freqLoss = 1 + 0.038 * Math.pow(partial, 1.5) + 0.00007 * modeHz;
      const tauDamp = Math.max(0.012, damperTimeSec / (1 + 0.16 * partial));
      setPianoMode(first, activeModeCount, TWO_PI * modeHz,
        Math.max(0.025, baseDecaySec * firstDecayScale / freqLoss), tauDamp, sampleDt, subDt);
      if (second) {
        setPianoMode(second, activeModeCount, TWO_PI * modeHz * unisonDetuneRatio,
          Math.max(0.04, baseDecaySec * PIANO_SECOND_DECAY_SCALE / freqLoss), tauDamp * 1.15, sampleDt, subDt);
      }

      modeShape[activeModeCount] = Math.sin(Math.PI * partial * strikeRatio);
      const waveNum = (partial * Math.PI) / stringLen;
      bridgeCoeff[activeModeCount] = stringTension * waveNum;
      slopeSq[activeModeCount] = waveNum * waveNum;

      activeModeCount += 1;
    }

    // Longitudinal string resonator driven by quadratic tension modulation
    // (Bank, Zambon, and Fontana 2010): fundamental f_L = c_L / (2 * L).
    const longHz = PIANO_STEEL_LONGITUDINAL_SPEED / (2 * stringLen);
    const hasLongitudinal = midiNote < 76 && longHz < nyquistLimit;
    const longOmega = TWO_PI * Math.min(longHz, nyquistLimit * 0.9);
    const longTau = Math.max(0.05, baseDecaySec * 0.22);
    // Effective longitudinal stiffness scaling (E * S / 4) tuned for audible bass phantom partials.
    const longCoupling = hasLongitudinal ? (1.8e5 * (1 - clampValue((midiNote - 21) / 55, 0, 1))) : 0;

    // Stereo piano lid image: bass slightly left, treble slightly right.
    const panPos = clampValue((midiNote - 60) / 36, -0.65, 0.65);

    return {
      velocity: clampedVel,
      releaseSample: note.releaseSample,
      silenceThreshold: quality.silenceThreshold,
      leftGain: Math.cos((panPos + 1) * Math.PI * 0.25),
      rightGain: Math.sin((panPos + 1) * Math.PI * 0.25),
      subDt: subDt,
      invHammerMass: 1.0 / hammerMass,
      hammerStiff: hammerStiff,
      feltExp: feltExp,
      hammerDisp: 0.0,
      hammerVel: initHammerVel,
      hammerActive: true,
      hammerHasContacted: false,
      hammerSteps: 0,
      maxHammerSteps: Math.round(0.012 * sampleRate * PIANO_HAMMER_SUBSTEPS),
      invModalMass: 1.0 / modalMass,
      modeCount: activeModeCount,
      polarizations: second ? [first, second] : [first],
      modeShape: modeShape,
      bridgeCoeff: bridgeCoeff,
      slopeSq: slopeSq,
      hasLongitudinal: hasLongitudinal,
      longitudinalModes: Math.min(PIANO_LONGITUDINAL_MODES, activeModeCount),
      longDisp: 0.0,
      longVel: 0.0,
      longOmega: longOmega,
      longCos: Math.cos(longOmega * sampleDt),
      longSinOverOmega: Math.sin(longOmega * sampleDt) / longOmega,
      longOmegaSin: longOmega * Math.sin(longOmega * sampleDt),
      longSustain: Math.exp(-sampleDt / longTau),
      // The damper stops the longitudinal vibration together with the string.
      longDamped: Math.exp(-sampleDt / damperTimeSec),
      longCoupling: longCoupling,
      prevTensionMod: 0.0,
      thumpState: 0.0,
      thumpFilterAlpha: clampValue((TWO_PI * (320 + 1600 * clampedVel)) / sampleRate, 0.02, 0.85),
      prng: createPrng(seed),
      silentFrames: 0,
    };
  }

  // Static patches keep a polyphonic processor. Per-note effects need an
  // isolated voice, supplied at construction so offline rendering never
  // races a noteOn message. Let the model decide when its tail is silent.
  class InstrumentProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.pendingEvents = [];
      this.activeVoices = [];
      this.eventCounter = 1;
      const note = options?.processorOptions?.note;
      this.singleNote = Boolean(note);
      if (note) this.enqueue(note);
      this.port.onmessage = ({ data }) => {
        if (data.type === 'noteOn') {
          this.enqueue(data);
        } else if (data.type === 'reset') {
          this.pendingEvents.length = this.activeVoices.length = 0;
        } else if (data.type === 'sync') {
          this.port.postMessage({ type: 'synced' });
        }
      };
    }

    enqueue(event) {
      this.pendingEvents.push(event);
    }

    keepAlive() {
      if (!this.singleNote || this.pendingEvents.length || this.activeVoices.length) return true;
      this.port.postMessage({ type: 'ended' });
      return false;
    }
  }

  // The sample at which a decaying note ends, from its level at the start and its decay rates in nepers per second.
  function estimateEndSample(note, sampleRate, startLevel, silenceThreshold, heldRate, releasedRate) {
    const decay = Math.log(Math.max(1, startLevel / silenceThreshold));
    const heldSeconds = (note.releaseSample - note.startSample) / sampleRate;
    const seconds = decay < heldSeconds * heldRate
      ? decay / heldRate
      : heldSeconds + (decay - heldSeconds * heldRate) / releasedRate;
    return note.startSample + seconds * sampleRate + SILENT_FRAMES_BEFORE_END;
  }

  class BankModalPianoProcessor extends InstrumentProcessor {
    static maxVoices = PIANO_MAX_VOICES;
    static qualities = Object.keys(PIANO_QUALITIES);

    // The start levels fit the note lengths of this model at 48 kHz within about 1 s (2026-12-17).
    static estimateVoice(note, sampleRate) {
      const voice = createPianoVoice(sampleRate, note, 1);
      const slowest = voice.polarizations[voice.polarizations.length - 1];
      const stringEnd = estimateEndSample(note, sampleRate, 0.1 * voice.velocity, voice.silenceThreshold,
        -Math.log(slowest.sustain[0]) * sampleRate, -Math.log(slowest.damped[0]) * sampleRate);
      const longEnd = voice.hasLongitudinal
        ? estimateEndSample(note, sampleRate, 0.002 * voice.velocity * voice.velocity, voice.silenceThreshold,
          -Math.log(voice.longSustain) * sampleRate, -Math.log(voice.longDamped) * sampleRate)
        : 0;
      const modeFlops = PIANO_MODE_FLOPS * voice.polarizations.length;
      const voiceFlops = PIANO_VOICE_FLOPS + (voice.hasLongitudinal ? PIANO_LONGITUDINAL_FLOPS : 0);
      return {
        startSample: note.startSample,
        endSample: Math.max(stringEnd, longEnd),
        flopsPerSample: modeFlops * voice.modeCount + voiceFlops,
        attackSeconds: PIANO_HAMMER_CONTACT_SECONDS,
        attackFlopsPerSample: PIANO_HAMMER_SUBSTEPS * (modeFlops + PIANO_HAMMER_READ_FLOPS) * voice.modeCount + voiceFlops,
      };
    }

    spawnVoice(evt) {
      if (this.activeVoices.length >= PIANO_MAX_VOICES) {
        this.activeVoices.shift();
      }
      const seed = (Math.round(evt.midiNote * 131) ^ (evt.startSample * 2654435761) ^ (this.eventCounter * 97)) >>> 0;
      this.eventCounter += 1;
      this.activeVoices.push(createPianoVoice(sampleRate, evt, seed));
    }

    stepVoice(voice, isDamped) {
      const modeCount = voice.modeCount;
      const polarizations = voice.polarizations;
      const firstDisp = polarizations[0].disp;
      let hammerThump = 0.0;

      if (voice.hammerActive) {
        const subDt = voice.subDt;

        for (let subIdx = 0; subIdx < PIANO_HAMMER_SUBSTEPS; subIdx++) {
          // Compute string displacement at the hammer strike point from all active modes.
          let stringDisp = 0.0;
          for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
            stringDisp += voice.modeShape[modeIdx] * firstDisp[modeIdx];
          }

          const compression = voice.hammerDisp - stringDisp;
          let hammerForce = 0.0;
          if (compression > 0.0) {
            voice.hammerHasContacted = true;
            hammerForce = voice.hammerStiff * Math.pow(compression, voice.feltExp);
          }

          // Update lumped hammer position and velocity (symplectic Euler).
          const hammerAccel = -hammerForce * voice.invHammerMass;
          voice.hammerVel += hammerAccel * subDt;
          voice.hammerDisp += voice.hammerVel * subDt;
          voice.hammerSteps += 1;

          if (hammerForce > 0.0 && subIdx === 0) {
            const noiseVal = voice.prng();
            voice.thumpState += voice.thumpFilterAlpha * (noiseVal - voice.thumpState);
            hammerThump = voice.thumpState * Math.min(1.0, hammerForce * 0.008) * 0.055;
          }

          for (let polIdx = 0; polIdx < polarizations.length; polIdx++) {
            strikePianoModes(polarizations[polIdx], voice.modeShape, hammerForce * voice.invModalMass, subDt, modeCount);
          }

          if ((voice.hammerHasContacted && compression <= 0.0 && voice.hammerVel < 0.0) || voice.hammerSteps >= voice.maxHammerSteps) {
            voice.hammerActive = false;
            break;
          }
        }
      } else {
        for (let polIdx = 0; polIdx < polarizations.length; polIdx++) {
          const polarization = polarizations[polIdx];
          rotatePianoModes(polarization, isDamped ? polarization.damped : polarization.sustain, modeCount);
        }
      }

      // Transverse bridge force readout plus quadratic longitudinal tension modulation.
      let bridgeForce = 0.0;
      for (let polIdx = 0; polIdx < polarizations.length; polIdx++) {
        const disp = polarizations[polIdx].disp;
        let polarizationForce = 0.0;
        for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
          polarizationForce += voice.bridgeCoeff[modeIdx] * disp[modeIdx];
        }
        bridgeForce += polarizationForce * polarizations[polIdx].bridgeWeight;
      }

      let longForce = 0.0;
      if (voice.hasLongitudinal) {
        let tensionMod = 0.0;
        for (let modeIdx = 0; modeIdx < voice.longitudinalModes; modeIdx++) {
          tensionMod += voice.slopeSq[modeIdx] * firstDisp[modeIdx] * firstDisp[modeIdx];
        }
        // Highpass the quadratic tension modulation (derivative removes DC offset)
        // to drive both forced phantom partials and the longitudinal string mode.
        const longDrive = (tensionMod - voice.prevTensionMod) * voice.longCoupling;
        voice.prevTensionMod = tensionMod;
        const longDecay = isDamped ? voice.longDamped : voice.longSustain;
        const prevDisp = voice.longDisp;
        const prevVel = voice.longVel;
        voice.longDisp = longDecay * (voice.longCos * prevDisp + voice.longSinOverOmega * prevVel);
        voice.longVel = longDecay * (voice.longCos * prevVel - voice.longOmegaSin * prevDisp) + longDrive;
        longForce = longDrive * 0.45 + voice.longDisp * voice.longOmega * 0.18;
      }

      return (bridgeForce + longForce) * PIANO_BRIDGE_OUTPUT_SCALE + hammerThump;
    }

    process(_inputs, outputs) {
      const output = outputs[0];
      if (!output || output.length === 0) {
        return true;
      }
      const leftChan = output[0];
      const rightChan = output.length > 1 ? output[1] : null;
      const blockLen = leftChan.length;
      const blockStartFrame = currentFrame;
      const blockEndFrame = blockStartFrame + blockLen;

      leftChan.fill(0);
      if (rightChan) {
        rightChan.fill(0);
      }

      let hasBlockEvents = false;
      if (this.pendingEvents.length > 0) {
        for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
          if (this.pendingEvents[evtIdx].startSample < blockEndFrame) {
            hasBlockEvents = true;
            break;
          }
        }
      }

      for (let sampleIdx = 0; sampleIdx < blockLen; sampleIdx++) {
        const absFrame = blockStartFrame + sampleIdx;

        if (hasBlockEvents) {
          let writeEvt = 0;
          for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
            const evt = this.pendingEvents[evtIdx];
            if (evt.startSample <= absFrame) {
              this.spawnVoice(evt);
            } else {
              this.pendingEvents[writeEvt] = evt;
              writeEvt += 1;
            }
          }
          this.pendingEvents.length = writeEvt;
          if (writeEvt === 0) {
            hasBlockEvents = false;
          }
        }

        let mixLeft = 0.0;
        let mixRight = 0.0;

        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          const voice = this.activeVoices[voiceIdx];
          const voiceSample = this.stepVoice(voice, absFrame >= voice.releaseSample);
          mixLeft += voiceSample * voice.leftGain;
          mixRight += voiceSample * voice.rightGain;

          if (!voice.hammerActive && Math.abs(voiceSample) < voice.silenceThreshold) {
            voice.silentFrames += 1;
          } else {
            voice.silentFrames = 0;
          }
        }

        leftChan[sampleIdx] = mixLeft;
        if (rightChan) {
          rightChan[sampleIdx] = mixRight;
        }
      }

      if (this.activeVoices.length > 0) {
        let writeVoice = 0;
        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          if (this.activeVoices[voiceIdx].silentFrames < SILENT_FRAMES_BEFORE_END) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return this.keepAlive();
    }
  }

  registerProcessor('bank-modal-piano-processor', BankModalPianoProcessor);

  // ============================================================================
  // Extended Digital Waveguide Acoustic Guitar
  // Based on Valimaki, Huopaniemi, Karjalainen, and Janosy (1996, JAES),
  // "Physical Modeling of Plucked String Instruments with Application to
  // Real-Time Sound Synthesis", https://www.aes.org/e-lib/browse.cfm?elib=7902
  // ============================================================================

  const GUITAR_MAX_VOICES = 16;

  function createGuitarStringLine(sampleRate, freqHz, dampingBase, lossBrightness) {
    // First-order loop lowpass has ~0.5 * (1 - lossBrightness) sample phase delay at DC.
    const lpDelay = 0.5 * (1 - lossBrightness);
    const exactPeriod = sampleRate / clampValue(freqHz, 40, sampleRate * 0.25);
    let intDelay = Math.floor(exactPeriod - lpDelay - 0.5);
    if (intDelay < 2) {
      intDelay = 2;
    }
    let fracDelay = exactPeriod - intDelay - lpDelay;
    // Keep Thiran 1st-order allpass fractional delay in [0.15, 1.15] for optimal stability.
    if (fracDelay < 0.15) {
      intDelay = Math.max(2, intDelay - 1);
      fracDelay += 1.0;
    }
    const allpassCoeff = (1 - fracDelay) / (1 + fracDelay);
    const bufLen = intDelay + 4;
    return {
      buffer: new Float64Array(bufLen),
      bufLen: bufLen,
      writeIdx: 0,
      intDelay: intDelay,
      allpassCoeff: allpassCoeff,
      apPrevIn: 0.0,
      apPrevOut: 0.0,
      lpPrev: 0.0,
      lossBrightness: lossBrightness,
      dampingSustain: dampingBase,
      dampingMuted: Math.min(0.92, dampingBase * 0.93),
    };
  }

  function stepGuitarStringLine(line, excitation, isMuted) {
    const readIdx = (line.writeIdx - line.intDelay + line.bufLen) % line.bufLen;
    const delayed = line.buffer[readIdx];

    // First-order Thiran allpass fractional delay.
    const apOut = line.allpassCoeff * (delayed - line.apPrevOut) + line.apPrevIn;
    line.apPrevIn = delayed;
    line.apPrevOut = apOut;

    // Frequency-dependent string loop loss filter (one-pole lowpass + scalar decay).
    const lpOut = line.lossBrightness * apOut + (1 - line.lossBrightness) * line.lpPrev;
    line.lpPrev = lpOut;

    const loopGain = isMuted ? line.dampingMuted : line.dampingSustain;
    const nextSample = lpOut * loopGain + excitation;
    line.buffer[line.writeIdx] = nextSample;
    line.writeIdx = (line.writeIdx + 1) % line.bufLen;
    return nextSample;
  }

  function createGuitarVoice(sampleRate, midiNote, velocity, releaseSample, pluckPos, seed) {
    const fundamentalHz = midiToHz(midiNote);
    const clampedVel = clampValue(velocity, 0.05, 1.3);
    const pitchNorm = clampValue((midiNote - 40) / 40, 0, 1);
    const prng = createPrng(seed);

    // Calibrate per-period loop decay so low E2 sustains ~3.2 s and high E5 sustains ~1.2 s.
    const targetSustainSec = 3.2 * Math.pow(0.38, pitchNorm);
    const periodsPerDecay = targetSustainSec * fundamentalHz;
    const dampingPrim = clampValue(Math.pow(0.001, 1 / Math.max(10, periodsPerDecay * 0.78)), 0.96, 0.9985);
    const dampingSec = clampValue(Math.pow(0.001, 1 / Math.max(10, periodsPerDecay * 1.18)), 0.965, 0.9990);

    // Higher velocity produces a brighter loop filter and sharper finger/pick transient.
    const lossBrightness = clampValue(0.68 + 0.16 * clampedVel - 0.14 * pitchNorm, 0.45, 0.90);
    const primLine = createGuitarStringLine(sampleRate, fundamentalHz, dampingPrim, lossBrightness);
    const secLine = createGuitarStringLine(sampleRate, fundamentalHz * 1.00055, dampingSec, lossBrightness * 0.95);

    // Pre-compute pluck-position comb-filtered excitation burst (Valimaki et al. 1996).
    const periodSamples = Math.max(8, Math.round(sampleRate / fundamentalHz));
    const combDelay = Math.max(2, Math.round(periodSamples * clampValue(pluckPos, 0.08, 0.45)));
    const burstLen = Math.min(periodSamples, Math.max(16, Math.round(sampleRate * (0.0055 - 0.002 * pitchNorm))));
    const excitationBuf = new Float64Array(burstLen);
    const rawNoise = new Float64Array(burstLen + combDelay);

    // Velocity-dependent finger/pick lowpass shaping.
    const excAlpha = clampValue(0.18 + 0.55 * clampedVel, 0.15, 0.85);
    let lpState = 0.0;
    for (let sampleIdx = 0; sampleIdx < rawNoise.length; sampleIdx++) {
      lpState += excAlpha * (prng() - lpState);
      rawNoise[sampleIdx] = lpState;
    }
    for (let sampleIdx = 0; sampleIdx < burstLen; sampleIdx++) {
      const win = Math.sin((Math.PI * (sampleIdx + 0.5)) / burstLen);
      const combed = rawNoise[sampleIdx + combDelay] - 0.82 * rawNoise[sampleIdx];
      excitationBuf[sampleIdx] = combed * win * clampedVel * 0.85;
    }

    return {
      midiNote: midiNote,
      releaseSample: releaseSample,
      primLine: primLine,
      secLine: secLine,
      excitationBuf: excitationBuf,
      excIdx: 0,
      dcPrevIn: 0.0,
      dcPrevOut: 0.0,
      silentFrames: 0,
    };
  }

  class WaveguideAcousticGuitarProcessor extends InstrumentProcessor {
    static maxVoices = GUITAR_MAX_VOICES;

    static estimateVoice(note, sampleRate) {
      const voice = createGuitarVoice(sampleRate, note.midiNote, note.velocity, note.releaseSample, 0.19, 1);
      const periodsPerSecond = sampleRate / (voice.secLine.intDelay + 1);
      return {
        startSample: note.startSample,
        endSample: estimateEndSample(note, sampleRate, 0.05 * note.velocity, STRING_SILENCE_THRESHOLD,
          -Math.log(voice.secLine.dampingSustain) * periodsPerSecond, -Math.log(voice.secLine.dampingMuted) * periodsPerSecond),
        flopsPerSample: ACOUSTIC_GUITAR_FLOPS,
      };
    }

    spawnVoice(evt) {
      if (this.activeVoices.length >= GUITAR_MAX_VOICES) {
        this.activeVoices.shift();
      }
      const seed = (Math.round(evt.midiNote * 137) ^ (evt.startSample * 2654435761) ^ (this.eventCounter * 101)) >>> 0;
      this.eventCounter += 1;
      const pluckPos = evt.pluckPos !== undefined ? evt.pluckPos : 0.19;
      const voice = createGuitarVoice(sampleRate, evt.midiNote, evt.velocity, evt.releaseSample, pluckPos, seed);
      this.activeVoices.push(voice);
    }

    process(_inputs, outputs) {
      const output = outputs[0];
      if (!output || output.length === 0) {
        return true;
      }
      const leftChan = output[0];
      const rightChan = output.length > 1 ? output[1] : null;
      const blockLen = leftChan.length;
      const blockStartFrame = currentFrame;
      const blockEndFrame = blockStartFrame + blockLen;

      leftChan.fill(0);
      if (rightChan) {
        rightChan.fill(0);
      }

      let hasBlockEvents = false;
      if (this.pendingEvents.length > 0) {
        for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
          if (this.pendingEvents[evtIdx].startSample < blockEndFrame) {
            hasBlockEvents = true;
            break;
          }
        }
      }

      for (let sampleIdx = 0; sampleIdx < blockLen; sampleIdx++) {
        const absFrame = blockStartFrame + sampleIdx;

        if (hasBlockEvents) {
          let writeEvt = 0;
          for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
            const evt = this.pendingEvents[evtIdx];
            if (evt.startSample <= absFrame) {
              this.spawnVoice(evt);
            } else {
              this.pendingEvents[writeEvt] = evt;
              writeEvt += 1;
            }
          }
          this.pendingEvents.length = writeEvt;
          if (writeEvt === 0) {
            hasBlockEvents = false;
          }
        }

        let mixLeft = 0.0;
        let mixRight = 0.0;

        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          const voice = this.activeVoices[voiceIdx];
          const isMuted = absFrame >= voice.releaseSample;
          const exc = voice.excIdx < voice.excitationBuf.length ? voice.excitationBuf[voice.excIdx] : 0.0;
          if (voice.excIdx < voice.excitationBuf.length) {
            voice.excIdx += 1;
          }

          const primOut = stepGuitarStringLine(voice.primLine, exc, isMuted);
          const secOut = stepGuitarStringLine(voice.secLine, exc * 0.52, isMuted);
          const rawSum = primOut * 0.68 + secOut * 0.32;

          // First-order DC blocker (~20 Hz) to remove subsonic loop drift.
          const cleanVal = rawSum - voice.dcPrevIn + 0.997 * voice.dcPrevOut;
          voice.dcPrevIn = rawSum;
          voice.dcPrevOut = cleanVal;

          const panPos = clampValue((voice.midiNote - 58) / 36, -0.35, 0.35);
          const leftGain = Math.cos((panPos + 1) * Math.PI * 0.25);
          const rightGain = Math.sin((panPos + 1) * Math.PI * 0.25);
          mixLeft += cleanVal * leftGain;
          mixRight += cleanVal * rightGain;

          if (voice.excIdx >= voice.excitationBuf.length && Math.abs(cleanVal) < STRING_SILENCE_THRESHOLD) {
            voice.silentFrames += 1;
          } else {
            voice.silentFrames = 0;
          }
        }

        leftChan[sampleIdx] = mixLeft * 0.55;
        if (rightChan) {
          rightChan[sampleIdx] = mixRight * 0.55;
        }
      }

      if (this.activeVoices.length > 0) {
        let writeVoice = 0;
        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          if (this.activeVoices[voiceIdx].silentFrames < SILENT_FRAMES_BEFORE_END) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return this.keepAlive();
    }
  }

  registerProcessor('waveguide-acoustic-guitar-processor', WaveguideAcousticGuitarProcessor);

  // ============================================================================
  // Extended Digital Waveguide Electric Bass (Fingerstyle, Picked, and Slap)
  // Based on Valimaki et al. (1996, JAES) dual-polarization Thiran-tuned
  // waveguide with full-period plucked-string initialization, magnetic pickup
  // comb filtering, plectrum transient, and in-loop nonlinear fret collision.
  // ============================================================================

  const BASS_MAX_VOICES = 8;

  function stepBassStringLine(line, isMuted, fretThreshold) {
    const readIdx = (line.writeIdx - line.intDelay + line.bufLen) % line.bufLen;
    const delayed = line.buffer[readIdx];

    // First-order Thiran allpass fractional delay.
    const apOut = line.allpassCoeff * (delayed - line.apPrevOut) + line.apPrevIn;
    line.apPrevIn = delayed;
    line.apPrevOut = apOut;

    // One-pole frequency-dependent loop loss filter.
    const lpOut = line.lossBrightness * apOut + (1 - line.lossBrightness) * line.lpPrev;
    line.lpPrev = lpOut;

    const loopGain = isMuted ? line.dampingMuted : line.dampingSustain;
    let nextSample = lpOut * loopGain;

    // One-sided nonlinear fretboard collision for slap bass: when the downward
    // excursion exceeds fretThreshold, the string bounces off the metal fret,
    // injecting bright metallic harmonics and scooping the fundamental slightly.
    if (fretThreshold > 0.0 && nextSample < -fretThreshold) {
      const penetration = -nextSample - fretThreshold;
      nextSample = -fretThreshold + penetration * 0.58;
    }

    line.buffer[line.writeIdx] = nextSample;
    line.writeIdx = (line.writeIdx + 1) % line.bufLen;
    return nextSample;
  }

  function createBassVoice(sampleRate, midiNote, velocity, releaseSample, pluckPos, style, seed) {
    const fundamentalHz = midiToHz(midiNote);
    const clampedVel = clampValue(velocity, 0.05, 1.35);
    const pitchNorm = clampValue((midiNote - 28) / 36, 0, 1);
    const prng = createPrng(seed);
    const isSlap = style === 'slap';
    const isPick = style === 'pick';

    // Wound bass strings sustain longer (~4.2 s on E1 -> ~2.0 s on G3).
    const targetSustainSec = (isSlap ? 2.5 : 4.2) * Math.pow(0.45, pitchNorm);
    const periodsPerDecay = targetSustainSec * fundamentalHz;
    const dampingPrim = clampValue(Math.pow(0.001, 1 / Math.max(8, periodsPerDecay * 0.82)), 0.96, 0.9990);
    const dampingSec = clampValue(Math.pow(0.001, 1 / Math.max(8, periodsPerDecay * 1.24)), 0.965, 0.9993);

    // Fingerstyle has warm dark loop damping; pick is brighter; slap preserves high fret harmonics.
    const baseBright = isSlap ? 0.88 : (isPick ? 0.68 : 0.34);
    const lossBrightness = clampValue(baseBright + 0.10 * clampedVel - 0.06 * pitchNorm, 0.24, 0.95);
    const primLine = createGuitarStringLine(sampleRate, fundamentalHz, dampingPrim, lossBrightness);
    const secLine = createGuitarStringLine(sampleRate, fundamentalHz * 1.00042, dampingSec, lossBrightness * 0.92);

    // Initialize the full waveguide period with the physical plucked-string triangle
    // displacement wave (zero-mean), smoothed according to technique:
    // - finger: heavy fingertip rounding (pure, round fundamental)
    // - pick: sharp vertex (rich upper harmonics)
    // - slap: high-energy asymmetric thumb impact ready to collide with frets
    const intDelay = primLine.intDelay;
    const clampedPluck = clampValue(pluckPos, 0.10, 0.45);
    const vertexIdx = Math.max(2, Math.round(intDelay * clampedPluck));
    const initWave = new Float64Array(intDelay);

    let meanSum = 0.0;
    for (let sampleIdx = 0; sampleIdx < intDelay; sampleIdx++) {
      let triVal = 0.0;
      if (sampleIdx < vertexIdx) {
        triVal = sampleIdx / vertexIdx;
      } else {
        triVal = (intDelay - sampleIdx) / Math.max(1, intDelay - vertexIdx);
      }
      initWave[sampleIdx] = triVal;
      meanSum += triVal;
    }
    const dcMean = meanSum / intDelay;
    for (let sampleIdx = 0; sampleIdx < intDelay; sampleIdx++) {
      initWave[sampleIdx] -= dcMean;
    }

    // Apply zero-phase-like forward/backward smoothing passes for fingertip roundness.
    const smoothPasses = isSlap ? 1 : (isPick ? 2 : 12);
    const smoothAlpha = isSlap ? 0.65 : (isPick ? 0.45 : 0.16);
    for (let passIdx = 0; passIdx < smoothPasses; passIdx++) {
      let fwd = initWave[intDelay - 1];
      for (let sampleIdx = 0; sampleIdx < intDelay; sampleIdx++) {
        fwd += smoothAlpha * (initWave[sampleIdx] - fwd);
        initWave[sampleIdx] = fwd;
      }
      let bwd = initWave[0];
      for (let sampleIdx = intDelay - 1; sampleIdx >= 0; sampleIdx--) {
        bwd += smoothAlpha * (initWave[sampleIdx] - bwd);
        initWave[sampleIdx] = bwd;
      }
    }

    // Normalize initial wave peak to 1.0 so excitation amplitude is controlled cleanly by velocity.
    let wavePeak = 1e-6;
    for (let sampleIdx = 0; sampleIdx < intDelay; sampleIdx++) {
      const absVal = Math.abs(initWave[sampleIdx]);
      if (absVal > wavePeak) {
        wavePeak = absVal;
      }
    }
    const initGain = (isSlap ? 1.15 : (isPick ? 0.82 : 0.78)) * clampedVel / wavePeak;
    for (let sampleIdx = 0; sampleIdx < intDelay; sampleIdx++) {
      // Tiny organic micro-variation on pick/slap so repeated notes stay natural.
      const micro = isSlap ? (prng() * 0.05) : (isPick ? (prng() * 0.025) : 0.0);
      const val = initWave[sampleIdx] * initGain + micro * clampedVel;
      const targetIdx = (primLine.writeIdx - intDelay + sampleIdx + primLine.bufLen) % primLine.bufLen;
      primLine.buffer[targetIdx] = val;
      const secIdx = (secLine.writeIdx - secLine.intDelay + Math.min(sampleIdx, secLine.intDelay - 1) + secLine.bufLen) % secLine.bufLen;
      secLine.buffer[secIdx] = val * 0.42;
    }

    // Technique-specific attack transient (short plectrum scrape for pick,
    // percussive thumb-on-fret metallic clack for slap, soft finger thud for finger).
    const transientLen = Math.round((isSlap ? 0.0085 : (isPick ? 0.0045 : 0.0040)) * sampleRate);
    const transientBuf = new Float64Array(transientLen);
    let transLp = 0.0;
    let transHp = 0.0;
    let transPrev = 0.0;
    const transAlpha = isSlap ? 0.55 : (isPick ? 0.42 : 0.08);
    for (let sampleIdx = 0; sampleIdx < transientLen; sampleIdx++) {
      const env = Math.exp((-5.5 * sampleIdx) / Math.max(1, transientLen));
      const noiseVal = prng();
      transLp += transAlpha * (noiseVal - transLp);
      transHp = 0.85 * (transHp + transLp - transPrev);
      transPrev = transLp;
      if (isSlap) {
        // Metallic slap clank (~2.4 kHz ring + sharp impact).
        const clank = Math.sin((TWO_PI * 2450 * sampleIdx) / sampleRate) * 0.55 + transHp * 0.85;
        transientBuf[sampleIdx] = clank * env * clampedVel * 0.42;
      } else if (isPick) {
        // Plectrum-on-winding click.
        transientBuf[sampleIdx] = transHp * env * clampedVel * 0.24;
      } else {
        // Soft fingertip contact warmth.
        transientBuf[sampleIdx] = transLp * env * clampedVel * 0.05;
      }
    }

    // Magnetic pickup comb delay (neck ~24% for warm finger, bridge ~14% for pick,
    // dual-pickup slap scoop ~20% for slap).
    const pickupFrac = isSlap ? 0.20 : (isPick ? 0.14 : 0.24);
    const pickupDelay = Math.max(2, Math.round(intDelay * pickupFrac));
    const pickupBuf = new Float64Array(pickupDelay + 2);

    return {
      midiNote: midiNote,
      releaseSample: releaseSample,
      isSlap: isSlap,
      fretThreshold: isSlap ? (0.34 * clampedVel) : 0.0,
      fretDecaySamples: Math.round(0.085 * sampleRate),
      sampleAge: 0,
      primLine: primLine,
      secLine: secLine,
      transientBuf: transientBuf,
      transIdx: 0,
      pickupBuf: pickupBuf,
      pickupDelay: pickupDelay,
      pickupIdx: 0,
      pickupMix: isSlap ? 0.58 : (isPick ? 0.42 : 0.22),
      dcPrevIn: 0.0,
      dcPrevOut: 0.0,
      silentFrames: 0,
    };
  }

  class WaveguideElectricBassProcessor extends InstrumentProcessor {
    static maxVoices = BASS_MAX_VOICES;

    static estimateVoice(note, sampleRate) {
      const voice = createBassVoice(sampleRate, note.midiNote, note.velocity, note.releaseSample, 0.24, note.style || 'finger', 1);
      const periodsPerSecond = sampleRate / (voice.secLine.intDelay + 1);
      return {
        startSample: note.startSample,
        endSample: estimateEndSample(note, sampleRate, 0.25 * note.velocity, STRING_SILENCE_THRESHOLD,
          -Math.log(voice.secLine.dampingSustain) * periodsPerSecond, -Math.log(voice.secLine.dampingMuted) * periodsPerSecond),
        flopsPerSample: ELECTRIC_BASS_FLOPS,
      };
    }

    spawnVoice(evt) {
      if (this.activeVoices.length >= BASS_MAX_VOICES) {
        this.activeVoices.shift();
      }
      const seed = (Math.round(evt.midiNote * 149) ^ (evt.startSample * 2654435761) ^ (this.eventCounter * 107)) >>> 0;
      this.eventCounter += 1;
      const pluckPos = evt.pluckPos !== undefined ? evt.pluckPos : 0.24;
      const style = evt.style || 'finger';
      const voice = createBassVoice(sampleRate, evt.midiNote, evt.velocity, evt.releaseSample, pluckPos, style, seed);
      this.activeVoices.push(voice);
    }

    process(_inputs, outputs) {
      const output = outputs[0];
      if (!output || output.length === 0) {
        return true;
      }
      const leftChan = output[0];
      const rightChan = output.length > 1 ? output[1] : null;
      const blockLen = leftChan.length;
      const blockStartFrame = currentFrame;
      const blockEndFrame = blockStartFrame + blockLen;

      leftChan.fill(0);
      if (rightChan) {
        rightChan.fill(0);
      }

      let hasBlockEvents = false;
      if (this.pendingEvents.length > 0) {
        for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
          if (this.pendingEvents[evtIdx].startSample < blockEndFrame) {
            hasBlockEvents = true;
            break;
          }
        }
      }

      for (let sampleIdx = 0; sampleIdx < blockLen; sampleIdx++) {
        const absFrame = blockStartFrame + sampleIdx;

        if (hasBlockEvents) {
          let writeEvt = 0;
          for (let evtIdx = 0; evtIdx < this.pendingEvents.length; evtIdx++) {
            const evt = this.pendingEvents[evtIdx];
            if (evt.startSample <= absFrame) {
              this.spawnVoice(evt);
            } else {
              this.pendingEvents[writeEvt] = evt;
              writeEvt += 1;
            }
          }
          this.pendingEvents.length = writeEvt;
          if (writeEvt === 0) {
            hasBlockEvents = false;
          }
        }

        let mixVal = 0.0;
        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          const voice = this.activeVoices[voiceIdx];
          const isMuted = absFrame >= voice.releaseSample;
          const activeFret = (voice.isSlap && voice.sampleAge < voice.fretDecaySamples)
            ? voice.fretThreshold
            : 0.0;
          voice.sampleAge += 1;

          const primOut = stepBassStringLine(voice.primLine, isMuted, activeFret);
          const secOut = stepBassStringLine(voice.secLine, isMuted, 0.0);
          const stringVal = primOut * 0.72 + secOut * 0.28;

          const pBuf = voice.pickupBuf;
          const pLen = pBuf.length;
          const delayedPickup = pBuf[(voice.pickupIdx - voice.pickupDelay + pLen) % pLen];
          pBuf[voice.pickupIdx] = stringVal;
          voice.pickupIdx = (voice.pickupIdx + 1) % pLen;
          const pickupOut = stringVal - voice.pickupMix * delayedPickup;

          const transVal = voice.transIdx < voice.transientBuf.length ? voice.transientBuf[voice.transIdx] : 0.0;
          if (voice.transIdx < voice.transientBuf.length) {
            voice.transIdx += 1;
          }

          const rawOut = pickupOut + transVal;
          const cleanVal = rawOut - voice.dcPrevIn + 0.9985 * voice.dcPrevOut;
          voice.dcPrevIn = rawOut;
          voice.dcPrevOut = cleanVal;

          mixVal += cleanVal;
          if (voice.transIdx >= voice.transientBuf.length && Math.abs(cleanVal) < STRING_SILENCE_THRESHOLD) {
            voice.silentFrames += 1;
          } else {
            voice.silentFrames = 0;
          }
        }

        const outSample = Math.tanh(mixVal * 0.85) * 0.62;
        leftChan[sampleIdx] = outSample;
        if (rightChan) {
          rightChan[sampleIdx] = outSample;
        }
      }

      if (this.activeVoices.length > 0) {
        let writeVoice = 0;
        for (let voiceIdx = 0; voiceIdx < this.activeVoices.length; voiceIdx++) {
          if (this.activeVoices[voiceIdx].silentFrames < SILENT_FRAMES_BEFORE_END) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return this.keepAlive();
    }
  }

  registerProcessor('waveguide-electric-bass-processor', WaveguideElectricBassProcessor);

  // Lindroos, Penttinen & Välimäki (2011), Parametric Electric Guitar Synthesis.
  // https://doi.org/10.1162/COMJ_a_00066 — Figs. 11–16. The article tabulates
  // one low E. Use its pulse as a template, with positions, decay and dispersion
  // fitted for this lead rather than claiming measured data for all six strings.
  function leadPulse() {
    // Table 1, with the three central taps corrected for rounding so the
    // zeroth, first and second moments vanish after the three integrations.
    const pulse = new Float64Array(537);
    pulse[0] = 2.081e-6;
    pulse[200] = 5.956e-5;
    pulse[264] = -.46131315199888584;
    pulse[265] = .6169129459985193;
    pulse[268] = -.1557300259996334;
    pulse[425] = 7.467e-5;
    pulse[536] = -6.079e-6;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < pulse.length; i++) pulse[i] += pulse[i - 1];
    }
    return pulse;
  }
  const PICK_PULSE = leadPulse();
  const LEAD_MAX_VOICES = 12;
  const LEAD_MUTE_SECONDS = .066;
  // The pitch and damping of a note change slowly, so the model calculates them once per this many samples.
  const LEAD_CONTROL_SAMPLES = 16;
  // What the electric guitar calculates at each quality. The second polarization adds a slow beating to a note, and
  // dispersion gives the high partials of a stiff string their sharper pitch.
  const LEAD_QUALITIES = {
    high: { polarizationCount: 2, isDispersive: true },
    medium: { polarizationCount: 1, isDispersive: true },
    low: { polarizationCount: 1, isDispersive: false },
  };
  const LEAD_EXCITATION_FLOOR = 1e-9;
  // Palm muting: the edge of the picking hand rests on the strings at the bridge. At full muting the string loses
  // 60 dB in LEAD_PALM_T60_SECONDS at every frequency, and its loop filter takes LEAD_PALM_FILTER_NEPERS more per
  // second from the fundamental of the note and more from each higher harmonic, so that the note turns dull as it fades.
  const LEAD_PALM_T60_SECONDS = .3;
  const LEAD_PALM_FILTER_NEPERS = 4;
  const LEAD_OPEN_STRINGS = [40, 45, 50, 55, 59, 64];

  // Second-order Thiran allpass. Each section has its own two state values.
  class LeadDispersion {
    constructor(delay, count) {
      this.delay = delay * count;
      this.a1 = -2 * (delay - 2) / (delay + 1);
      this.a2 = (delay - 2) * (delay - 1) / ((delay + 1) * (delay + 2));
      this.memory = new Float64Array(2 * count);
    }

    tick(x) {
      const m = this.memory;
      for (let i = 0; i < m.length; i += 2) {
        const y = this.a2 * x + m[i];
        m[i] = this.a1 * (x - y) + m[i + 1];
        m[i + 1] = x - this.a2 * y;
        x = y;
      }
      return x;
    }
  }

  // Figs. 14 and 16. The reflected path includes fractional tuning, dispersion,
  // and (for the pickup) the frequency-dependent loss across its aperture.
  class LeadComb {
    constructor(delay, pole, isDispersive) {
      this.pole = pole;
      this.lp = 0;
      const available = Math.max(3.2, delay - pole / (1 - pole));
      this.dispersion = new LeadDispersion(Math.min(available - 1.2, Math.max(2, 4.6 * sampleRate / 44100)), isDispersive ? 1 : 0);
      const rest = available - this.dispersion.delay;
      const integer = Math.max(1, Math.floor(rest - .2));
      this.buffer = new Float64Array(integer);
      this.index = 0;
      const fraction = rest - integer;
      this.a = (1 - fraction) / (1 + fraction);
      this.memory = 0;
    }

    tick(x) {
      const delayed = this.buffer[this.index];
      this.buffer[this.index] = x;
      if (++this.index === this.buffer.length) this.index = 0;
      const tuned = this.a * delayed + this.memory;
      this.memory = delayed - this.a * tuned;
      this.lp = (1 - this.pole) * this.dispersion.tick(tuned) + this.pole * this.lp;
      return x - this.lp;
    }
  }

  function leadDispersionStages(frequency) {
    return frequency > 330 ? 4 : 1;
  }

  // The delay in samples that a one-pole lowpass adds to a wave of a frequency.
  function leadPoleDelay(pole, frequency) {
    const angle = TWO_PI * frequency / sampleRate;
    return Math.atan2(pole * Math.sin(angle), 1 - pole * Math.cos(angle)) / angle;
  }

  class LeadString {
    constructor(frequency, minPeriod, maxPeriod, isDispersive, mute) {
      const stages = isDispersive ? leadDispersionStages(frequency) : 0;
      const delay = Math.max(2, Math.min(minPeriod * .56 / stages, 4.25 * sampleRate / 44100));
      this.dispersion = new LeadDispersion(delay, stages);
      const openPole = clampValue(.034 * (sampleRate / 44100) ** 2 * (440 / frequency) ** 1.5, .008, .35);
      // A one-pole lowpass with its cutoff at this many times the frequency takes LEAD_PALM_FILTER_NEPERS per second
      // from the frequency, because the wave passes the filter once per period.
      const palmCutoffHarmonics = 1 / Math.sqrt(Math.exp(2 * LEAD_PALM_FILTER_NEPERS / frequency) - 1);
      const palmPole = Math.exp(-TWO_PI * palmCutoffHarmonics * frequency / sampleRate);
      this.pole = openPole + mute * Math.max(0, palmPole - openPole);
      // The open string is tuned with the delay of its loop filter at 0 Hz. The filter of a muted string delays the
      // note's own frequency less than that, and the string would sound sharp without the difference.
      this.offset = this.dispersion.delay + openPole / (1 - openPole)
        + (leadPoleDelay(this.pole, frequency) - leadPoleDelay(openPole, frequency));
      this.line = new Float64Array(Math.ceil(maxPeriod * 1.08) + 8);
      this.index = 0;
      this.loss = 0;
    }

    tick(excitation, period, gain) {
      // Fig. 15, third-order Lagrange interpolation across a moving read point.
      // The entire loop changes pitch without re-exciting the string.
      const b = this.line;
      let r = this.index - (period - this.offset);
      if (r < 0) r += b.length;
      const i = Math.floor(r);
      const f = r - i;
      const left = b[i === 0 ? b.length - 1 : i - 1];
      const right = b[(i + 1) % b.length];
      const far = b[(i + 2) % b.length];
      const y = (1 - f) * (2 - f) * ((1 + f) * b[i] / 2 - f * left / 6)
        + f * (1 + f) * ((2 - f) * right / 2 - (1 - f) * far / 6);
      this.loss = this.pole * this.loss + (1 - this.pole) * this.dispersion.tick(y);
      const next = excitation + gain * this.loss;
      b[this.index] = next;
      if (++this.index === b.length) this.index = 0;
      return next;
    }
  }

  class LeadVoice {
    constructor(event) {
      const quality = LEAD_QUALITIES[event.quality];
      if (!quality) {
        throw new Error('Unknown electricLead quality: ' + String(event.quality));
      }
      const mute = event.mute;
      if (!(mute >= 0 && mute <= 1)) {
        throw new Error('electricLead mute must be a number from 0 to 1: ' + String(mute));
      }
      this.openShare = 1 - mute;
      this.palmDecayRate = mute / LEAD_PALM_T60_SECONDS;
      const velocity = clampValue(event.velocity, 0, 1);
      this.force = Math.min(1, velocity / .4);
      this.pickBendCents = 8 * this.force ** 2;
      this.random = createPrng((event.startSample ^ Math.round(event.midiNote * 1e5)) + 317);
      const hz = clampValue(midiToHz(event.midiNote), 55, sampleRate / 24);
      const toHz = clampValue(midiToHz(event.bendTo ?? event.midiNote), 55, sampleRate / 24);
      const period = sampleRate / hz;
      const shortest = sampleRate / Math.max(hz, toHz);
      const longest = sampleRate / Math.min(hz, toHz);
      this.vertical = new LeadString(hz, shortest, longest, quality.isDispersive, mute);
      this.horizontal = quality.polarizationCount === 2 ? new LeadString(hz, shortest, longest, quality.isDispersive, mute) : null;
      this.beating = hz / (hz + .36 + .09 * this.random());
      this.period = period;
      this.bend = Math.log(hz / toHz);
      this.bendTime = Math.max(.012, event.bendSec || .065);
      this.vibrato = clampValue(event.vibratoCents ?? 5, 0, 60);
      this.rate = 4.95 + .46 * this.random();
      this.start = event.startSample;
      this.release = event.releaseSample;
      this.end = this.release + Math.ceil(LEAD_MUTE_SECONDS * sampleRate);
      // Finding (Edge 159, 2026-12-17): a read of the worklet's global sampleRate or currentFrame for every sample is slow, so
      // the voice keeps its own copies. Evidence: docs/evidence/node-load/results.txt.
      this.sampleRate = sampleRate;
      this.muteFadePerSample = 1 / (LEAD_MUTE_SECONDS * sampleRate);
      this.level = velocity;
      this.noiseFrames = Math.round((.023 + .003 * this.random()) * sampleRate);
      this.noiseAlpha = 1 - Math.exp(-TWO_PI * Math.min(5200, 6 * hz) / sampleRate);
      this.noise = 0;
      this.pulse = 0;
      this.pulseAlpha = 1 - (.63 * (1 - this.force)) ** (44100 / sampleRate);
      this.pick = new LeadComb(period * clampValue((event.pluckPos ?? .2) + .012 * this.random(), .07, .46), 0, quality.isDispersive);
      // Assume twelfth position, crossing to high E above fret 17 on the B
      // string. The pickup stays put as the fretted length changes.
      let string = 0;
      while (string < 5 && event.midiNote >= LEAD_OPEN_STRINGS[string + 1] + (string === 4 ? 13 : 12)) string++;
      const pickup = (event.pickupPos ?? .10) * hz / midiToHz(LEAD_OPEN_STRINGS[string]);
      this.pickup = new LeadComb(period * clampValue(pickup, .05, .45), .65 ** (44100 / sampleRate), quality.isDispersive);
      this.pulseEnd = this.start + this.noiseFrames + Math.ceil(period);
      this.isExcited = true;
      this.controlCountdown = 0;
      this.livePeriod = this.periodAt(this.start);
      this.periodStep = 0;
      this.gain = 0;
    }

    excite(frame) {
      const n = frame - this.start;
      if (n < this.noiseFrames) {
        this.noise += this.noiseAlpha * (this.random() - this.noise);
        return this.noise * .043 * n / this.noiseFrames;
      }
      // Resample the integrated pulse to one period of the picked note.
      const phase = (n - this.noiseFrames) * 536 / this.period;
      const i = Math.floor(phase);
      const pulse = i < 536 ? PICK_PULSE[i] + (phase - i) * (PICK_PULSE[i + 1] - PICK_PULSE[i]) : 0;
      this.pulse += this.pulseAlpha * (pulse - this.pulse);
      return this.pulse;
    }

    // The loop period at a frame: the bend, the pitch rise of a hard pick stroke, and the vibrato.
    periodAt(frame) {
      const age = Math.max(0, (frame - this.start - this.noiseFrames) / this.sampleRate);
      const fraction = Math.min(1, age / this.bendTime);
      const bend = fraction * fraction * (3 - 2 * fraction);
      const hand = Math.max(0, age - .22);
      const vibrato = this.vibrato * Math.min(1, hand / .37)
        * Math.sin(TWO_PI * this.rate * hand + .31 * Math.sin(8 * hand));
      const cents = this.pickBendCents * Math.exp(-age * 32) + vibrato;
      return this.period * Math.exp(this.bend * bend - cents * Math.LN2 / 1200);
    }

    // Eqs. 2 and 5. Damping relaxes after the initial pluck. Palm muting adds its own decay rate. The release cuts
    // feedback at the fret and fades the last reflected waves.
    gainAt(frame, period) {
      const age = Math.max(0, (frame - this.start - this.noiseFrames) / this.sampleRate);
      const t60 = 10 - (4 + 2 * this.force) * Math.exp(-age / .68);
      return Math.exp(-Math.LN10 * 3 * period / this.sampleRate * (frame > this.release ? 18 : this.openShare / t60 + this.palmDecayRate));
    }

    tick(frame) {
      // A control step also starts at the release, so that the muting starts on its exact sample.
      if (this.controlCountdown === 0 || frame === this.release + 1) {
        this.controlCountdown = LEAD_CONTROL_SAMPLES;
        this.periodStep = (this.periodAt(frame + LEAD_CONTROL_SAMPLES) - this.livePeriod) / LEAD_CONTROL_SAMPLES;
        this.gain = this.gainAt(frame, this.livePeriod);
      }
      this.controlCountdown -= 1;
      const period = this.livePeriod;
      this.livePeriod += this.periodStep;
      let input = 0;
      if (this.isExcited) {
        input = this.pick.tick(this.excite(frame));
        // Finding (Node 26, 2026-12-17): after the pick pulse, the filters of the pick comb of note 57 stayed at
        // 5e-324 and never reached zero, and the processor then calculated that note at half the speed of note 76.
        this.isExcited = frame < this.pulseEnd || Math.abs(input) > LEAD_EXCITATION_FLOOR;
      }
      let string = this.vertical.tick(input, period, this.gain);
      if (this.horizontal) {
        string += .1 * this.horizontal.tick(input, period * this.beating, this.gain);
      }
      const fade = frame > this.release ? Math.max(0, 1 - (frame - this.release) * this.muteFadePerSample) : 1;
      return this.pickup.tick(string) * this.level * fade;
    }
  }

  class ElectricLeadProcessor extends InstrumentProcessor {
    static maxVoices = LEAD_MAX_VOICES;
    static qualities = Object.keys(LEAD_QUALITIES);
    static hasPalmMute = true;

    static estimateVoice(note, sampleRate) {
      const quality = LEAD_QUALITIES[note.quality];
      if (!quality) {
        throw new Error('Unknown electricLead quality: ' + String(note.quality));
      }
      return {
        startSample: note.startSample,
        endSample: note.releaseSample + LEAD_MUTE_SECONDS * sampleRate,
        flopsPerSample: ELECTRIC_LEAD_STRING_FLOPS * quality.polarizationCount
          + (quality.isDispersive ? ELECTRIC_LEAD_DISPERSION_FLOPS : 0) + ELECTRIC_LEAD_VOICE_FLOPS,
      };
    }

    enqueue(event) {
      const voice = new LeadVoice(event);
      let i = this.pendingEvents.length;
      while (i && this.pendingEvents[i - 1].start > voice.start) i--;
      this.pendingEvents.splice(i, 0, voice);
    }

    process(inputs, outputs) {
      const [left, right] = outputs[0];
      if (!left) return this.keepAlive();
      const blockStart = currentFrame;
      const next = this.pendingEvents[0];
      if (!this.activeVoices.length && (!next || next.start >= blockStart + left.length)) {
        return this.keepAlive();
      }
      for (let i = 0; i < left.length; i++) {
        const frame = blockStart + i;
        while (this.pendingEvents.length && this.pendingEvents[0].start <= frame) {
          if (this.activeVoices.length >= LEAD_MAX_VOICES) this.activeVoices.shift();
          this.activeVoices.push(this.pendingEvents.shift());
        }
        let mix = 0;
        let active = 0;
        for (let j = 0; j < this.activeVoices.length; j++) {
          const voice = this.activeVoices[j];
          if (frame < voice.end) {
            this.activeVoices[active++] = voice;
            mix += voice.tick(frame);
          }
        }
        this.activeVoices.length = active;
        left[i] = mix;
        if (right) right[i] = mix;
      }
      return this.keepAlive();
    }
  }

  registerProcessor('waveguide-electric-lead-processor', ElectricLeadProcessor);
}

if (typeof registerProcessor === 'function') {
  defineDspWorkletProcessors(AudioWorkletProcessor, registerProcessor);
} else {
  globalThis.DSP_WORKLET_MODELS = {};
  defineDspWorkletProcessors(class {}, function (name, model) {
    globalThis.DSP_WORKLET_MODELS[name] = model;
  });
}

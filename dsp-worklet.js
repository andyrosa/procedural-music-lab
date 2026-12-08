'use strict';

// The AudioWorklet scope calls this function to register the processors. A page that loads this
// file as a classic script gets the function as a global instead, so that computeEngineHash in
// audio-engine.js can hash its source and mark cached song metrics stale when a model changes.
function defineDspWorkletProcessors() {
  // AudioWorklet processor implementing Bank, Zambon, and Fontana (2010, IEEE TASLP),
  // "A Modal-Based Real-Time Piano Synthesizer", https://doi.org/10.1109/TASL.2010.2040524
  // Models coupled nonlinear felt hammer, 1/2/3-string unison tension, stiff-string
  // inharmonicity, dual-polarization two-stage decay, and quadratic phantom partials.

  const TWO_PI = 2 * Math.PI;
  const MIDI_A4 = 69;
  const FREQ_A4_HZ = 440;
  const SEMITONES_PER_OCTAVE = 12;
  const PIANO_MAX_VOICES = 32;
  const PIANO_MAX_MODES = 28;
  const PIANO_UNDAMPED_MIDI_THRESHOLD = 89;
  const PIANO_SILENCE_THRESHOLD = 1e-6;
  const PIANO_HAMMER_SUBSTEPS = 8;
  const PIANO_PER_STRING_TENSION_N = 750.0;
  const PIANO_STEEL_LONGITUDINAL_SPEED = 5100.0;
  const PIANO_BRIDGE_OUTPUT_SCALE = 0.024;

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
  function createPianoVoice(sampleRate, midiNote, velocity, releaseSample, seed) {
    const fundamentalHz = midiToHz(midiNote);
    const clampedVel = clampValue(velocity, 0.02, 1.25);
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
    const invModalMass = 1.0 / modalMass;

    // Physical hammer parameters across C1 to C8 (Chaigne-Askenfelt / Bank-Sujbert).
    const hammerMass = 0.0050 * Math.pow(0.0018 / 0.0050, pitchNorm);
    const feltExp = 2.2 + 0.6 * pitchNorm;
    const hammerStiff = 3.0e8 * Math.pow(8.0e11 / 3.0e8, Math.pow(pitchNorm, 0.9));
    const strikeRatio = midiNote <= 72
      ? 0.12
      : 0.12 + 0.10 * ((midiNote - 72) / 36);
    const initHammerVel = 0.35 + 4.15 * Math.pow(clampedVel, 1.3);

    const targetModes = Math.min(
      PIANO_MAX_MODES,
      Math.max(4, Math.floor(nyquistLimit / fundamentalHz))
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

    const dispPrim = new Float64Array(targetModes);
    const velPrim = new Float64Array(targetModes);
    const dispSec = new Float64Array(targetModes);
    const velSec = new Float64Array(targetModes);

    const omegaPrim = new Float64Array(targetModes);
    const invOmegaPrim = new Float64Array(targetModes);
    const cosPrim = new Float64Array(targetModes);
    const sinPrim = new Float64Array(targetModes);
    const subCosPrim = new Float64Array(targetModes);
    const subSinPrim = new Float64Array(targetModes);
    const rSustainPrim = new Float64Array(targetModes);
    const rDampedPrim = new Float64Array(targetModes);
    const subRPrim = new Float64Array(targetModes);

    const omegaSec = new Float64Array(targetModes);
    const invOmegaSec = new Float64Array(targetModes);
    const cosSec = new Float64Array(targetModes);
    const sinSec = new Float64Array(targetModes);
    const subCosSec = new Float64Array(targetModes);
    const subSinSec = new Float64Array(targetModes);
    const rSustainSec = new Float64Array(targetModes);
    const rDampedSec = new Float64Array(targetModes);
    const subRSec = new Float64Array(targetModes);

    const modeShape = new Float64Array(targetModes);
    const bridgeCoeff = new Float64Array(targetModes);
    const slopeSq = new Float64Array(targetModes);

    let activeModeCount = 0;
    for (let partial = 1; partial <= targetModes; partial++) {
      const modeHz = partial * fundamentalHz * Math.sqrt(1 + inharmB * partial * partial);
      if (modeHz >= nyquistLimit) {
        break;
      }
      const wPrim = TWO_PI * modeHz;
      const wSec = TWO_PI * modeHz * unisonDetuneRatio;

      const freqLoss = 1 + 0.038 * Math.pow(partial, 1.5) + 0.00007 * modeHz;
      const tauPrim = Math.max(0.025, (baseDecaySec * 0.50) / freqLoss);
      const tauSec = Math.max(0.04, (baseDecaySec * 1.15) / (freqLoss * 0.78));
      const tauDamp = Math.max(0.012, damperTimeSec / (1 + 0.16 * partial));

      omegaPrim[activeModeCount] = wPrim;
      invOmegaPrim[activeModeCount] = 1.0 / wPrim;
      cosPrim[activeModeCount] = Math.cos(wPrim * sampleDt);
      sinPrim[activeModeCount] = Math.sin(wPrim * sampleDt);
      subCosPrim[activeModeCount] = Math.cos(wPrim * subDt);
      subSinPrim[activeModeCount] = Math.sin(wPrim * subDt);
      rSustainPrim[activeModeCount] = Math.exp(-sampleDt / tauPrim);
      rDampedPrim[activeModeCount] = Math.exp(-sampleDt / tauDamp);
      subRPrim[activeModeCount] = Math.exp(-subDt / tauPrim);

      omegaSec[activeModeCount] = wSec;
      invOmegaSec[activeModeCount] = 1.0 / wSec;
      cosSec[activeModeCount] = Math.cos(wSec * sampleDt);
      sinSec[activeModeCount] = Math.sin(wSec * sampleDt);
      subCosSec[activeModeCount] = Math.cos(wSec * subDt);
      subSinSec[activeModeCount] = Math.sin(wSec * subDt);
      rSustainSec[activeModeCount] = Math.exp(-sampleDt / tauSec);
      rDampedSec[activeModeCount] = Math.exp(-sampleDt / (tauDamp * 1.15));
      subRSec[activeModeCount] = Math.exp(-subDt / tauSec);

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
    const longCos = Math.cos(longOmega * sampleDt);
    const longSin = Math.sin(longOmega * sampleDt);
    const longR = Math.exp(-sampleDt / longTau);
    // Effective longitudinal stiffness scaling (E * S / 4) tuned for audible bass phantom partials.
    const longCoupling = hasLongitudinal ? (1.8e5 * (1 - clampValue((midiNote - 21) / 55, 0, 1))) : 0;

    const prng = createPrng(seed);
    const thumpFilterAlpha = clampValue((TWO_PI * (320 + 1600 * clampedVel)) / sampleRate, 0.02, 0.85);

    return {
      midiNote: midiNote,
      velocity: clampedVel,
      releaseSample: releaseSample,
      sampleDt: sampleDt,
      subDt: subDt,
      hammerMass: hammerMass,
      invHammerMass: 1.0 / hammerMass,
      hammerStiff: hammerStiff,
      feltExp: feltExp,
      hammerDisp: 0.0,
      hammerVel: initHammerVel,
      hammerActive: true,
      hammerHasContacted: false,
      hammerSteps: 0,
      maxHammerSteps: Math.round(0.012 * sampleRate * PIANO_HAMMER_SUBSTEPS),
      invModalMass: invModalMass,
      hasUnison: hasUnison,
      modeCount: activeModeCount,
      dispPrim: dispPrim,
      velPrim: velPrim,
      dispSec: dispSec,
      velSec: velSec,
      omegaPrim: omegaPrim,
      invOmegaPrim: invOmegaPrim,
      cosPrim: cosPrim,
      sinPrim: sinPrim,
      subCosPrim: subCosPrim,
      subSinPrim: subSinPrim,
      rSustainPrim: rSustainPrim,
      rDampedPrim: rDampedPrim,
      subRPrim: subRPrim,
      omegaSec: omegaSec,
      invOmegaSec: invOmegaSec,
      cosSec: cosSec,
      sinSec: sinSec,
      subCosSec: subCosSec,
      subSinSec: subSinSec,
      rSustainSec: rSustainSec,
      rDampedSec: rDampedSec,
      subRSec: subRSec,
      modeShape: modeShape,
      bridgeCoeff: bridgeCoeff,
      slopeSq: slopeSq,
      hasLongitudinal: hasLongitudinal,
      longDisp: 0.0,
      longVel: 0.0,
      longOmega: longOmega,
      longInvOmega: 1.0 / longOmega,
      longCos: longCos,
      longSin: longSin,
      longR: longR,
      longCoupling: longCoupling,
      prevTensionMod: 0.0,
      thumpState: 0.0,
      thumpFilterAlpha: thumpFilterAlpha,
      prng: prng,
      silentFrames: 0,
    };
  }

  class BankModalPianoProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.pendingEvents = [];
      this.activeVoices = [];
      this.eventCounter = 1;
      this.port.onmessage = (msgEvent) => {
        const payload = msgEvent.data;
        if (!payload) {
          return;
        }
        if (payload.type === 'noteOn') {
          this.pendingEvents.push(payload);
        } else if (payload.type === 'reset') {
          this.pendingEvents.length = 0;
          this.activeVoices.length = 0;
        } else if (payload.type === 'sync') {
          this.port.postMessage({ type: 'synced' });
        }
      };
    }

    spawnVoice(evt) {
      if (this.activeVoices.length >= PIANO_MAX_VOICES) {
        this.activeVoices.shift();
      }
      const seed = (Math.round(evt.midiNote * 131) ^ (evt.startSample * 2654435761) ^ (this.eventCounter * 97)) >>> 0;
      this.eventCounter += 1;
      const voice = createPianoVoice(sampleRate, evt.midiNote, evt.velocity, evt.releaseSample, seed);
      this.activeVoices.push(voice);
    }

    stepVoice(voice, isDamped) {
      const modeCount = voice.modeCount;
      let hammerThump = 0.0;

      if (voice.hammerActive) {
        const subDt = voice.subDt;
        const halfSubDtSq = 0.5 * subDt * subDt;
        const secCouple = voice.hasUnison ? 0.38 : 0.22;

        for (let subIdx = 0; subIdx < PIANO_HAMMER_SUBSTEPS; subIdx++) {
          // Compute string displacement at the hammer strike point from all active modes.
          let stringDisp = 0.0;
          for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
            stringDisp += voice.modeShape[modeIdx] * voice.dispPrim[modeIdx];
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

          // Update all transverse modes over subDt with exact rotation plus hammer impulse.
          const forcePerMass = hammerForce * voice.invModalMass;
          for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
            const shapeVal = voice.modeShape[modeIdx];
            const accelPrim = forcePerMass * shapeVal;

            const decPrim = voice.subRPrim[modeIdx];
            const cosP = voice.subCosPrim[modeIdx];
            const sinP = voice.subSinPrim[modeIdx];
            const omPrim = voice.omegaPrim[modeIdx];
            const invOmPrim = voice.invOmegaPrim[modeIdx];
            const prevDP = voice.dispPrim[modeIdx];
            const prevVP = voice.velPrim[modeIdx];
            voice.dispPrim[modeIdx] = decPrim * (cosP * prevDP + sinP * invOmPrim * prevVP) + accelPrim * halfSubDtSq;
            voice.velPrim[modeIdx] = decPrim * (-omPrim * sinP * prevDP + cosP * prevVP) + accelPrim * subDt;

            const accelSec = accelPrim * secCouple;
            const decSec = voice.subRSec[modeIdx];
            const cosS = voice.subCosSec[modeIdx];
            const sinS = voice.subSinSec[modeIdx];
            const omSec = voice.omegaSec[modeIdx];
            const invOmSec = voice.invOmegaSec[modeIdx];
            const prevDS = voice.dispSec[modeIdx];
            const prevVS = voice.velSec[modeIdx];
            voice.dispSec[modeIdx] = decSec * (cosS * prevDS + sinS * invOmSec * prevVS) + accelSec * halfSubDtSq;
            voice.velSec[modeIdx] = decSec * (-omSec * sinS * prevDS + cosS * prevVS) + accelSec * subDt;
          }

          if ((voice.hammerHasContacted && compression <= 0.0 && voice.hammerVel < 0.0) || voice.hammerSteps >= voice.maxHammerSteps) {
            voice.hammerActive = false;
            break;
          }
        }
      } else {
        // Free-string evolution at 1x sampleRate with exact exponential rotation.
        const rArrPrim = isDamped ? voice.rDampedPrim : voice.rSustainPrim;
        const rArrSec = isDamped ? voice.rDampedSec : voice.rSustainSec;
        for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
          const decPrim = rArrPrim[modeIdx];
          const cosP = voice.cosPrim[modeIdx];
          const sinP = voice.sinPrim[modeIdx];
          const omPrim = voice.omegaPrim[modeIdx];
          const invOmPrim = voice.invOmegaPrim[modeIdx];
          const prevDP = voice.dispPrim[modeIdx];
          const prevVP = voice.velPrim[modeIdx];
          voice.dispPrim[modeIdx] = decPrim * (cosP * prevDP + sinP * invOmPrim * prevVP);
          voice.velPrim[modeIdx] = decPrim * (-omPrim * sinP * prevDP + cosP * prevVP);

          const decSec = rArrSec[modeIdx];
          const cosS = voice.cosSec[modeIdx];
          const sinS = voice.sinSec[modeIdx];
          const omSec = voice.omegaSec[modeIdx];
          const invOmSec = voice.invOmegaSec[modeIdx];
          const prevDS = voice.dispSec[modeIdx];
          const prevVS = voice.velSec[modeIdx];
          voice.dispSec[modeIdx] = decSec * (cosS * prevDS + sinS * invOmSec * prevVS);
          voice.velSec[modeIdx] = decSec * (-omSec * sinS * prevDS + cosS * prevVS);
        }
      }

      // Transverse bridge force readout plus quadratic longitudinal tension modulation.
      let bridgeForce = 0.0;
      let tensionMod = 0.0;
      const secBridgeWeight = voice.hasUnison ? 0.42 : 0.25;
      for (let modeIdx = 0; modeIdx < modeCount; modeIdx++) {
        const dispP = voice.dispPrim[modeIdx];
        const dispS = voice.dispSec[modeIdx];
        bridgeForce += voice.bridgeCoeff[modeIdx] * (dispP * 0.65 + dispS * secBridgeWeight);
        if (voice.hasLongitudinal && modeIdx < 10) {
          tensionMod += voice.slopeSq[modeIdx] * dispP * dispP;
        }
      }

      let longForce = 0.0;
      if (voice.hasLongitudinal) {
        // Highpass the quadratic tension modulation (derivative removes DC offset)
        // to drive both forced phantom partials and the longitudinal string mode.
        const deltaMod = tensionMod - voice.prevTensionMod;
        voice.prevTensionMod = tensionMod;
        const longDrive = deltaMod * voice.longCoupling;
        const prevLD = voice.longDisp;
        const prevLV = voice.longVel;
        voice.longDisp = voice.longR * (voice.longCos * prevLD + voice.longSin * voice.longInvOmega * prevLV);
        voice.longVel = voice.longR * (-voice.longOmega * voice.longSin * prevLD + voice.longCos * prevLV) + longDrive;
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
          const isDamped = absFrame >= voice.releaseSample;
          const voiceSample = this.stepVoice(voice, isDamped);

          // Stereo piano lid image: bass slightly left, treble slightly right.
          const panPos = clampValue((voice.midiNote - 60) / 36, -0.65, 0.65);
          const leftGain = Math.cos((panPos + 1) * Math.PI * 0.25);
          const rightGain = Math.sin((panPos + 1) * Math.PI * 0.25);
          mixLeft += voiceSample * leftGain;
          mixRight += voiceSample * rightGain;

          if (!voice.hammerActive && Math.abs(voiceSample) < PIANO_SILENCE_THRESHOLD) {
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
          if (this.activeVoices[voiceIdx].silentFrames < 512) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return true;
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
  const GUITAR_SILENCE_THRESHOLD = 1e-6;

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

  class WaveguideAcousticGuitarProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.pendingEvents = [];
      this.activeVoices = [];
      this.eventCounter = 1;
      this.port.onmessage = (msgEvent) => {
        const payload = msgEvent.data;
        if (!payload) {
          return;
        }
        if (payload.type === 'noteOn') {
          this.pendingEvents.push(payload);
        } else if (payload.type === 'reset') {
          this.pendingEvents.length = 0;
          this.activeVoices.length = 0;
        } else if (payload.type === 'sync') {
          this.port.postMessage({ type: 'synced' });
        }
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

          if (voice.excIdx >= voice.excitationBuf.length && Math.abs(cleanVal) < GUITAR_SILENCE_THRESHOLD) {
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
          if (this.activeVoices[voiceIdx].silentFrames < 512) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return true;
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

  class WaveguideElectricBassProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.pendingEvents = [];
      this.activeVoices = [];
      this.eventCounter = 1;
      this.port.onmessage = (msgEvent) => {
        const payload = msgEvent.data;
        if (!payload) {
          return;
        }
        if (payload.type === 'noteOn') {
          this.pendingEvents.push(payload);
        } else if (payload.type === 'reset') {
          this.pendingEvents.length = 0;
          this.activeVoices.length = 0;
        } else if (payload.type === 'sync') {
          this.port.postMessage({ type: 'synced' });
        }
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
          if (voice.transIdx >= voice.transientBuf.length && Math.abs(cleanVal) < GUITAR_SILENCE_THRESHOLD) {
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
          if (this.activeVoices[voiceIdx].silentFrames < 512) {
            this.activeVoices[writeVoice] = this.activeVoices[voiceIdx];
            writeVoice += 1;
          }
        }
        this.activeVoices.length = writeVoice;
      }

      return true;
    }
  }

  registerProcessor('waveguide-electric-bass-processor', WaveguideElectricBassProcessor);
}

if (typeof registerProcessor === 'function') {
  defineDspWorkletProcessors();
} else {
  globalThis.defineDspWorkletProcessors = defineDspWorkletProcessors;
}

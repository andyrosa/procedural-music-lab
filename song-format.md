# Procedural Music Lab Song Format

Each song in `songs/<id>.js` is a browser script that registers one declarative song object with `AudioEngine.registerSong(songDef)` from [audio-engine.js](audio-engine.js).
All songs use 16 sixteenth-note steps per bar (`STEPS_PER_BAR = 16`).

## Registration

Wrap each song file in an immediately invoked function expression (IIFE) and call `rootScope.AudioEngine.registerSong(...)`:

```javascript
(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    // song definition fields
  });
}(typeof window !== 'undefined' ? window : globalThis));
```

## Top-Level Fields

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | string | Yes | Unique kebab-case identifier matching the song `title` and filename `songs/<id>.js`. |
| `title` | string | Yes | Display title shown in the table, status bar, sheet music, and `?song=` query parameter; its kebab-case form must match `id` and `songs/<id>.js`. |
| `keyLabel` | string | Yes | Key signature label shown in the sheet music header (for example `A minor`). |
| `description` | string | No | Short description of the track shown in the table `Description` column and sheet music subtitle. |
| `reverbSend` | number | Yes | Gain (0.0 to 1.0) sent from the `wet`, `delay`, and `pump` buses to the stereo convolution reverb. |
| `delaySend` | number | Yes | Gain (0.0 to 1.0) sent from the `delay` bus to the stereo ping-pong delay. |
| `metrics` | object | No | Cached measurement block written by [update-metrics.js](update-metrics.js): `{ engineHash, songHash, integratedLufs, maxMomentaryLufs, bandPower }`, where `bandPower` holds one `[low, mid, high]` triple of values from 0 to 100 per bar of the song. |
| `instruments` | object | Yes | Map of instrument names to patch definitions. |
| `score` | object | Yes | Tempo, groove timing, reusable patterns, and ordered sections. |

## Buses and Master Chain

Every song receives four internal mix buses routed into `songBus` and then into the master chain (low shelf, high shelf, dynamics compressor, soft-clip limiter, and master gain):

- `dry`: routes directly to `songBus`.
- `wet`: routes to `songBus` and `reverbSend` (default when an instrument omits `bus`).
- `delay`: routes to `songBus`, `reverbSend`, and `delaySend` (stereo ping-pong delay at 0.28 s left and 0.42 s right).
- `pump`: routes to `songBus` and `reverbSend`, and serves as the default sidechain ducking target for events with `duck`.

## Instruments

Each entry under `instruments.<name>` defines a synthesizer patch.

| Field | Type | Description |
| --- | --- | --- |
| `preset` | string | Optional name registered by a script in [instruments/](instruments/) via `AudioEngine.registerPreset`. Sibling fields override the cloned preset. Nested `source` fields merge shallowly. An override of `chain` replaces the entire chain. |
| `description` | string | Optional description of the instrument synthesis model shown with its paper citation in the UI. |
| `sourcePaperUrl` | string | Optional HTTP/HTTPS URL to the source paper for the instrument model. |
| `sourcePaperLabel` | string | Optional display text for `sourcePaperUrl` (defaults to the URL). |
| `source` | object | Sound generator specification (see Source Types). |
| `env` | object | Amplitude envelope: `{ attack, holdRatio, sustainRatio, release }` (defaults: `0.006`, `0.72`, `0.85`, `0.04`). |
| `chain` | array | Ordered filter and waveshaper stages applied after the source. |
| `layer` | object | Optional transient or body layer summed with the main source. |
| `vib` | object | Optional pitch vibrato LFO for `osc` and `periodic` sources: `{ rate, depthRatio, ramp, startDepth }`. |
| `trem` | object | Optional amplitude tremolo LFO: `{ rate, depth, baseGain, wave, ramp }`. |
| `bus` | string | Target bus: `dry`, `wet`, `delay`, or `pump` (default `wet`). |
| `pan` | number | Static stereo pan from `-1` (left) to `1` (right), default `0`. |
| `busGain` | number | Optional post-chain gain multiplier for the instrument. |
| `defaultGain` | number | Fallback event velocity when an event omits `vel` (default `0.2`). |
| `defaultDurSec` | number | Fallback note duration in seconds when an event omits `dur` and `durSec`. |

The performance view gives each instrument to a stick figure by the instrument's name, such as `bass`, `leadGuitar`, `organ`, `horn`, or `snare`, and by its source type when the name does not match a known instrument (`classifyInstrument` in [performance-view.js](performance-view.js)).
A percussionist plays a triangle, bongo, wood block, or clave when the instrument's name contains `triang`, `bongo`, `block` or `wood`, or `clave`, and a conga otherwise (`percussionPieceFor`). All triangle sounds of one percussionist share one triangle.
An instrument named `agogo`, or named `bell` without notes, is played on an agogo, which a percussionist of its own holds and strikes. An agogo with notes, such as `agogo4`, has one bell for each pitch it plays, smaller for higher pitches. An agogo without notes has two bells: the low bell plays an instrument whose name contains `low`, such as `lowBell`, and the high bell plays the others.

### Built-in Presets

Use `Object.keys(AudioEngine.PRESETS)` to list loaded names. Use `AudioEngine.getPreset(name)` to edit a copy.

| Preset | Sound |
| --- | --- |
| `bank-concert-piano` | Modal grand piano with a shared soundboard |
| `acoustic-guitar` | Plucked acoustic strings with body resonance |
| `electric-lead-direct` | Clean electric pickup with a high shelf |
| `electric-lead` | Overdriven electric lead with amp and cabinet filters |
| `electric-rhythm` | Clean, right-panned electric guitar voiced for strummed chords |
| `electric-bass` | Electric bass with finger, pick or slap excitation |

The [rock kit](instruments/rock-drum-kit.js) supplies 12 parts in left-to-right order. Each call to `getRockDrumKit()` returns fresh preset references. Spread them into the song, then override individual parts as needed.

```javascript
instruments: {
  ...AudioEngine.getRockDrumKit(),
  kick: { preset: 'rock-kick', busGain: 0.8 },
  rideEdge: { preset: 'rock-ride-edge' }, // optional extra articulation
  rhythm: { preset: 'electric-rhythm' },
  bass: { preset: 'electric-bass', source: { style: 'pick' } },
},
```

The kit provides these instrument names for the `inst` field in a pattern. Use `hihatClosed`, `hihatOpen`, `crash`, `highTom`, `snare`, `snareRim`, `kick`, `midTom`, `cowbell`, `floorTom`, `ride` and `rideBell`. To use a single part, prefix its lowercase, hyphenated name with `rock-`, as in `rock-hihat-closed` or `rock-floor-tom`.

### Source Types

| `source.type` | Key Fields | Behavior |
| --- | --- | --- |
| `osc` | `wave`, `detuneCents`, `mainMix`, `bodyWave`, `bodyMix`, `bodyRatio`, `pitchStartMult`, `pitchDecay`, `startHz`, `endHz` | Standard Web Audio oscillator (`sine`, `triangle`, `sawtooth`, `square`) with optional detuned unison array, secondary body oscillator, and pitch envelope. |
| `periodic` | `harmonics` (number array), plus `osc` options | Oscillator driven by a custom `PeriodicWave` built from Fourier sine harmonics. |
| `fm` | `modRatio`, `modIndexPeak`, `modDecay` | Two-operator sine FM synthesizer with exponential modulation-index decay. |
| `karplus` | `brightness` | Cached Karplus-Strong plucked-string buffer. |
| `modal` | `modes` (`[{ ratio, gain, decay }]`), `exciterSec`, `exciterMix`, `exciterBright`, `pitchDrop`, `pitchDropSec` | Cached modal-resonator buffer with filtered noise exciter and optional pitch drop. |
| `noise` | `loop`, `gain` | White-noise buffer source with randomized start offset. |
| `metal` | `ratios` (number array), `multiplier`, `clusterGain` | Bank of square oscillators at `ratio * multiplier` Hz for cymbals and metallic percussion. |
| `bankPiano` | `soundboardMix` | `AudioWorklet` modal grand piano (Bank, Zambon, and Fontana 2010) with stiff-string inharmonicity, dual-polarization two-stage decay, felt-hammer dynamics, phantom partials, and soundboard convolution (requires HTTPS or localhost). |
| `acousticGuitar` | `pluckPos`, `bodyMix` | `AudioWorklet` extended digital waveguide acoustic guitar (Valimaki et al. 1996) with dual-polarization strings, Thiran fractional-delay tuning, pluck-position comb excitation, and guitar-body convolution (requires HTTPS or localhost). |
| `waveguideBass` | `style` (`finger`, `pick`, `slap`), `pluckPos` | `AudioWorklet` extended digital waveguide electric bass (Valimaki et al. 1996) with dual-polarization strings, Thiran fractional-delay tuning, magnetic pickup comb filtering, and finger/pick/slap excitations (requires HTTPS or localhost). |
| `electricLead` | `pluckPos`, `pickupPos` | `AudioWorklet` electric guitar based on [Lindroos, Penttinen and Välimäki (2011)](https://doi.org/10.1162/COMJ_a_00066). Measure the pick position as a fraction of the fretted string length and pickup position as a fraction of the open string length, both from the bridge. Requires HTTPS or localhost. |

Use `electric-lead-direct` for the clean pickup with its high shelf. The `electric-lead` preset adds overdrive and cabinet filters. Single-note events accept `bendTo` (target MIDI pitch), `bendSec` and `vibratoCents` (peak depth, default 5, zero for a steady hold). Bends retune the vibrating string and vibrato builds after the attack. For example, `{ inst: 'lead', at: 6, note: 72, dur: 7.9, vel: .37, bendTo: 74.25, bendSec: .028, vibratoCents: 6 }` plays a quick bend with light vibrato.

Transposition from the live `Pitch` slider applies to instruments whose source is not `noise` or `metal`, whose `source.startHz` is undefined, and whose instrument name is not `rim`.

### Chain Stages

Each object in `chain` defines a filter or a waveshaper.

- A filter uses `{ type: 'filter', filterType, freq, freqEnd, qFactor, gainDb }`. Use `freq` in Hz or `freqMult` as a positive multiple of the note's starting frequency. An optional `freqEnd` in Hz or `freqEndMult` sets the target of an exponential sweep over the duration plus `env.release` (default 0.04 seconds).
- A waveshaper uses `{ type: 'shaper', curve, drive }`. Supply a numeric `drive` and choose `softClip` or `overdrive` (default).

For example, this filter sweeps from 2,640 Hz to 880 Hz on A4 and from 1,320 Hz to 440 Hz on A3.

```javascript
chain: [{ type: 'filter', filterType: 'lowpass', freqMult: 6, freqEndMult: 2 }],
```

Each endpoint can use either unit. A multiplier takes precedence over the corresponding Hz value. Both multipliers use the initial pitch after live transposition, so later bends and vibrato leave the cutoff trajectory unchanged. Relative frequencies are capped at half the sample rate. Each chord tone gets its own filter.

### Synthesis Pitfalls

- **Register.** A fixed 900 Hz lowpass passes the fundamental of A4 (440 Hz) but attenuates A6 (1,760 Hz). Use `freqMult` to retain a similar number of harmonics across registers. Check the bass, middle and treble separately. High partials above half the sample rate cannot be reproduced, and a dense harmonic series can muddy low chords.
- **Gain.** The overdrive curve already uses `OVERDRIVE_DRIVE = 4.6`. Stage `drive` boosts the signal before the nonlinear curve, while `busGain` trims it afterward. Lower `drive` to reduce distortion. Lower `busGain` to keep the tone and leave room in the mix. The lead preset pairs `drive: 7.5` with `busGain: 0.074`.
- **Chords.** Fixed effects share a bus, so a shaper can distort several strings together. A sweep or pitch-relative cutoff runs the entire chain separately for each note. On worklet instruments those effects precede the shared body or soundboard, gain and pan. This costs more CPU and can change chord distortion.
- **Warnings.** `node check-songs.js` checks nominal pitch, including chord tones, grace notes and bend targets in the arrangement. It skips lowpass warnings for moving and relative cutoffs. It flags overdrive when `4.6 × abs(drive × busGain) > 3`, assuming a default `busGain` of 1. This is a screening rule. Actual peaks depend on the signal, chord density and effects, so audition loud passages and check measured levels.

### Layer Options

An instrument's `layer` object adds a secondary transient or body generator:

- `{ type: 'noise', filter: { filterType, freq, qFactor }, gain, endGain, decay }`
- `{ type: 'karplus', brightness, maxDur, gain, endGain, decay }`
- `{ type: 'tone', wave, startHz, endHz, gain, decay, bypassChain }` (when `bypassChain` is true, routes directly to the instrument's post-chain bus)

## Score

`score` defines timing, patterns, and arrangement.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `bpm` | number | Yes | Nominal tempo in beats per minute. |
| `swing` | number | No | Sixteenth-note swing offset on odd steps as a fraction of one sixteenth-note step. |
| `eighthSwing` | number | No | Eighth-note swing offset on steps where `stepIndex % 4 === 2`. |
| `jitterSeconds` | number | No | Deterministic per-step timing humanization in seconds. |
| `patterns` | object | Yes | Map of pattern names to pattern definitions. |
| `sections` | array | Yes | Ordered array of section objects `{ name, bars, tracks }`. |

### Sections

Each entry in `score.sections` has:

- `name`: string identifier. Built-in display labels map `hookIntro` to `Intro Hook`, `verseA` to `Verse 1`, `verseB` to `Verse 2`, `chorusA` to `Chorus`, `bridge` to `Bridge`, and `chorusFinal` to `Final Chorus`; any other name displays verbatim.
- `bars`: integer bar count for the section.
- `tracks`: array of pattern references active during the section. Each item is either a pattern name string or `{ pattern, fromBar, toBar }` where `fromBar` is inclusive and `toBar` is exclusive (0-based within the section). Patterns shorter than the section loop modulo their own length.

### Pattern Formats

Each entry in `score.patterns` uses one of four formats.

#### 1. Grid Pattern (`grid`)

Step-sequencer string for drums and single-pitch parts. Whitespace is ignored and `|` checks alignment on 16-step bar boundaries.

- `.` or `-`: rest (advance 1 step)
- `X`: accent hit (`accentVel`, default `vel * 1.25`)
- `x`: normal hit (`vel`, default `0.25`)
- `o`: soft hit (`softVel`, default `vel * 0.65`)
- `g`: ghost hit (`ghostVel`, default `vel * 0.25`)

Optional fields: `inst` (required), `vel`, `accentVel`, `softVel`, `ghostVel`, `dur` (in steps), `durSec`, `accentDurSec`, `softDurSec`, `ghostDurSec`, `note` (pitch name or MIDI number), `pan`, `panTo`, `duck`, and `bars`.

#### 2. Note Pattern (`notes`)

Whitespace-separated pitch tokens for melodies, basslines, and chords. `|` checks 16-step barline alignment.

- Pitch: `[A-G][#b]?<octave>` (for example `C4`, `F#3`, `Bb2`).
- Rest: `.` (1 step) or `.<steps>` (for example `.4`).
- Duration: `:<steps>` (sound duration and step advance are equal) or `:<dur>+<advance>` (sound duration differs from step advance, for example `A3:1.5+2`).
- Velocity override: `@<number>` at the end of a token (for example `E5:4@0.28`).
- Chord: `[C4,E4,G4]:8` (uses `strum` in seconds if set; negative `strum` strums top-down).
- Pitch bend: `E4>G4:4` or `E4>G4~0.15:4` (explicit bend duration in seconds, or pattern `bendSec`, default `0.12`).
- Grace note: `D4/E4:4` (uses `graceOffset`, `graceDur`, and `graceVelRatio`).

Optional fields: `inst` (required), `vel` (default `0.2`), `gate` (duration multiplier, default `1.0`), `dur` (default step duration when `:N` is omitted), `strum`, `bendSec`, `graceOffset`, `graceDur`, `graceVelRatio`, `pan`, `panTo`, and `bars`.

#### 3. Raw Event Pattern (`events`)

Object `{ bars, events }` where each event is an object with `at` (0-based step index), `inst`, and optional fields: `note` (MIDI number) or `notes` (MIDI number array), `vel`, `dur` (steps) or `durSec` (seconds), `strum`, `bendTo`, `bendSec`, `grace`, `graceOffset`, `graceDur`, `graceVelRatio`, `pan`, `panTo`, and `duck` (`{ bus, depth, release }`).

#### 4. Composite Pattern (`tracks`)

Object `{ bars, tracks }` where `tracks` is an array of nested `grid`, `notes`, `events`, or `tracks` pattern definitions merged into one pattern.

## Minimal Example

```javascript
(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'minimal-pulse',
    title: 'Minimal Pulse',
    keyLabel: 'C minor',
    description: 'Sine pitch-drop kick and resonant lowpass sawtooth bass',
    reverbSend: 0.25,
    delaySend: 0.15,
    instruments: {
      kick: {
        source: { type: 'osc', wave: 'sine', startHz: 130, endHz: 42, pitchDecay: 0.08 },
        env: { attack: 0.002, holdRatio: 0.2, sustainRatio: 0.5, release: 0.12 },
        bus: 'dry',
      },
      bass: {
        source: { type: 'osc', wave: 'sawtooth' },
        chain: [{ type: 'filter', filterType: 'lowpass', freq: 900, freqEnd: 260, qFactor: 1.5 }],
        env: { attack: 0.005, holdRatio: 0.6, sustainRatio: 0.8, release: 0.04 },
        bus: 'dry',
      },
    },
    score: {
      bpm: 120,
      patterns: {
        drums: { inst: 'kick', vel: 0.6, durSec: 0.18, grid: 'X... X... X... X...' },
        bassline: { inst: 'bass', vel: 0.28, gate: 0.85, notes: 'C2:2 .2 C2:2 Eb2:2 G2:2 .2 F2:2 G2:2' },
      },
      sections: [
        { name: 'hookIntro', bars: 4, tracks: ['drums', 'bassline'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));
```

## Adding a Song to the Lab

1. Save the file as `songs/<id>.js` (in this repository or in a parent repository's `songs/` folder).
2. Add `'<id>.js'` to `window.MUSIC_LAB_CATALOG` in `songs/catalog.js`.
3. Run `node check-songs.js` and review any warnings before rendering.
4. Run `node update-metrics.js --detach --song <id>` to populate the cached `metrics` field in the background. Both commands accept `--songs-dir <path>` for songs outside this repository. Agent note: the user never wants to wait for `update-metrics.js`; always run it off the main thread.

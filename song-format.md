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
| `instruments` | object | Yes | Map of instrument names to patch definitions. |
| `score` | object | Yes | Tempo, groove timing, reusable patterns, and ordered sections. |

## Buses and Master Chain

Every song receives four internal mix buses routed into `songBus` and then into the master chain (low shelf, high shelf, dynamics compressor, soft-clip limiter, and master gain):

- `dry`: routes directly to `songBus`.
- `wet`: routes to `songBus` and `reverbSend` (default when an instrument omits `bus`).
- `delay`: routes to `songBus`, `reverbSend`, and `delaySend` (stereo ping-pong delay at 0.28 s left and 0.42 s right).
- `pump`: routes to `songBus` and `reverbSend`, and serves as the default sidechain ducking target for lines with `duck`.

## Instruments

Each entry under `instruments.<name>` names a reusable instrument with `preset` and sets its place in the song's mix with `pan`, `bus`, and `busGain`:

```javascript
instruments: {
  kick: { preset: 'modal-kick' },
  rhythm: { preset: 'electric-rhythm', pan: -0.34, busGain: 0.8 },
},
```

The sound of an instrument (`source`, `layer`, `vib`, `trem`, `chain`, `env`) belongs in a preset in [instruments/](instruments/), not in a song, so that other songs can use it. A sound effect that is not music, such as `helicopter-flyby`, keeps its own definitions. Choose a preset from [Built-in Presets](#built-in-presets). When none fits, add one to the file of its family. The engine still accepts the fields below in a song, as overrides of the preset.

| Field | Type | Description |
| --- | --- | --- |
| `preset` | string | Optional name of a preset or a meta instrument that a script in [instruments/](instruments/) registers. Sibling fields override the cloned preset. A sibling field that names a setting of a [meta instrument](#meta-instruments), such as `amp`, changes that setting. Nested `source` fields merge shallowly. An override of `chain` replaces the entire chain. |
| `description` | string | Optional description of the instrument synthesis model shown with its paper citation in the UI. |
| `sourcePaperUrl` | string | Optional HTTP/HTTPS URL to the source paper for the instrument model. |
| `sourcePaperLabel` | string | Optional display text for `sourcePaperUrl` (defaults to the URL). |
| `source` | object | Sound generator specification (see Source Types). |
| `env` | object | Amplitude envelope: `{ attack, holdRatio, sustainRatio, release }` (defaults: `0.006`, `0.72`, `0.85`, `0.04`). |
| `chain` | array | Ordered filter and waveshaper stages applied after the source. |
| `layer` | object | Optional transient or body layer summed with the main source. |
| `parts` | array | Optional further sounds of the same hit (see [Parts and Room Echo](#parts-and-room-echo)). |
| `isSoundEffect` | boolean | `true` for a sound that is not an instrument, such as `noise-riser`. It has no staff in the sheet music, and a synth player triggers it in the performance view. |
| `vib` | object | Optional pitch vibrato LFO for `osc` and `periodic` sources: `{ rate, depthRatio, ramp, startDepth }`. |
| `trem` | object | Optional amplitude tremolo LFO: `{ rate, depth, baseGain, wave, ramp }`. |
| `bus` | string | Target bus: `dry`, `wet`, `delay`, or `pump` (default `wet`). |
| `pan` | number | Static stereo pan from `-1` (left) to `1` (right), default `0`. |
| `busGain` | number | Optional post-chain gain multiplier for the instrument. |
| `defaultGain` | number | Velocity of a note that has none from its line or its `@` mark (default `0.2`). |
| `defaultDurSec` | number | Length in seconds of a hit whose line gives no length. |

The performance view gives each instrument to a stick figure by the instrument's name, such as `bass`, `leadGuitar`, `organ`, `horn`, or `snare`, and by its source type when the name does not match a known instrument (`classifyInstrument` in [performance-view.js](performance-view.js)).
A percussionist plays a triangle, bongo, wood block, or clave when the instrument's name contains `triang`, `bongo`, `block` or `wood`, or `clave`, and a conga otherwise (`percussionPieceFor`). All triangle sounds of one percussionist share one triangle.
A keyboard player plays an instrument whose name contains `bell` or `chime` and whose source is `fm`, and a mallet player plays the other bells that have notes.
An instrument named `agogo`, or named `bell` without notes, is played on an agogo, which a percussionist of its own holds and strikes. An agogo with notes, such as `agogo4`, has one bell for each pitch it plays, smaller for higher pitches. An agogo without notes has two bells: the low bell plays an instrument whose name contains `low`, such as `lowBell`, and the high bell plays the others.
One synth player triggers every sound effect (`isSoundEffect`) of a song, whatever its name, on a panel with one pad and one knob for each sound effect. A pad lights while its sound plays, and a hand presses it. When events of one sound overlap or start less than 0.25 seconds apart, the pad stays lit and flashes at each event, and a hand turns the knob behind the pad (`choreographSynth`).

### Built-in Presets

Use `Object.keys(AudioEngine.PRESETS)` to list loaded names. Use `AudioEngine.getPreset(name)` to edit a copy.

| Preset | Sound |
| --- | --- |
| `bank-concert-piano` | Modal grand piano with a shared soundboard |
| `acoustic-guitar` | Plucked acoustic strings with body resonance |
| `electric-guitar` | Electric guitar meta instrument, without an amplifier unless a setting changes it |
| `electric-lead-direct` | Clean electric pickup with a high shelf |
| `electric-lead` | Overdriven electric lead with amp and cabinet filters |
| `electric-rhythm` | Clean, right-panned electric guitar voiced for strummed chords |
| `electric-bass` | Electric bass meta instrument, played with the fingers unless a setting changes it |
| `electric-bass-pick` | Electric bass played with a pick |
| `electric-bass-slap` | Electric bass slapped with the thumb |

### Meta Instruments

A meta instrument builds its sound from a few settings, so that one setting, such as the amplifier of a guitar, changes several fields of the sound together. A script registers a meta instrument with `AudioEngine.registerInstrument(name, { settings, build })`: `settings` holds the default value of each setting, and `build(settings)` returns the instrument fields. The name of a meta instrument is also a preset, which has the default settings.

A preset names the preset or the meta instrument that it is based on with `base`, and lists only the fields and the settings that differ:

```javascript
AudioEngine.registerPreset('electric-rhythm', { base: 'electric-guitar', pluckPos: .26, amp: 'clean', pan: .22, defaultGain: .23 });
```

A song part changes a setting the same way, for example `rhythm: { preset: 'electric-guitar', amp: 'crunch', mute: 0.6 }` or `bass: { preset: 'electric-bass', style: 'pick' }`. A song with a setting value that the meta instrument does not have fails to register, and the error lists the values.

| Meta instrument | Setting | Values | Default |
| --- | --- | --- | --- |
| `electric-guitar` | `amp` | `direct` (no amplifier), `clean`, `crunch` (light overdrive), `lead` (heavy overdrive), `warm` (dark and clean) | `direct` |
| `electric-guitar` | `pluckPos` | Pick position from the bridge as a fraction of the fretted string length, 0 to 1 | 0.445 |
| `electric-guitar` | `pickupPos` | Pickup position from the bridge as a fraction of the open string length, 0 to 1 | 0.098 |
| `electric-guitar` | `mute` | Palm muting, from 0 (the string rings) to 1 (the note fades in about 0.2 seconds and loses its high harmonics) | 0 |
| `electric-bass` | `style` | `finger`, `pick`, `slap` | `finger` |

`electric-lead-direct`, `electric-rhythm`, `electric-lead`, and `pedal-steel` are based on `electric-guitar`. `electric-bass-pick` and `electric-bass-slap` are based on `electric-bass`.

Synthesized drums ([synth-drums.js](instruments/synth-drums.js)):

| Preset | Sound |
| --- | --- |
| `synth-kick` | Sine kick with a fast pitch drop and no click |
| `punch-kick` | Sine kick with a fast drop, a beater noise, and the resonance of the drumhead |
| `synth-snare` | High-passed noise over a short triangle-wave drop |
| `pitched-tom` | Sine tom that follows the note, with a second drumhead mode and a stick noise |
| `closed-hat` | Short band-passed cluster of six metal partials |
| `open-hat` | The closed-hat cluster with a longer decay |
| `metal-ride` | Band-passed cluster of six metal partials with a long ring |
| `metal-crash` | Nine metal partials under bright noise |
| `clap` | Band-passed noise clap |

Resonating drums and drum layers ([modal-drums.js](instruments/modal-drums.js)):

| Preset | Sound |
| --- | --- |
| `modal-kick` | Resonating drumhead kick with a pitch drop and a bright beater |
| `dub-kick` | Round, low-passed drumhead kick |
| `modal-snare` | Resonating drumhead with high-passed snare wires |
| `dub-snare` | Drumhead snare with a dominant low mode |
| `modal-tom` | Resonating drumhead tom |
| `dub-tom` | Deep, long drumhead tom |
| `rim-click` | Short wooden rim click |
| `modal-hat` | Ten metal modes under band-passed noise |
| `room-snare` | Snare made of its wires, its ringing shell, and the echo of a small room |

Percussion and bells ([percussion.js](instruments/percussion.js)):

| Preset | Sound |
| --- | --- |
| `shaker` | Short band-passed noise shaker |
| `soft-shaker` | Softer, lower shaker with a slow attack |
| `loose-shaker` | Bright shaker whose beads settle after the stroke |
| `surdo` | Low Brazilian bass drum |
| `talking-drum` | Band-passed hourglass drum with a deep pitch drop |
| `frame-drum` | Frame drum struck near the rim |
| `wood-block` | Short hollow wood block |
| `triangle-open` | Triangle left to ring; Closely spaced modes produce beating |
| `triangle-short` | Triangle stopped soon after the stroke |
| `triangle-muted` | Triangle held while struck |
| `agogo-high` | High bell of an agogo, at a fixed pitch |
| `agogo-low` | Low bell of an agogo, at a fixed pitch |
| `agogo-pitched` | Agogo bell that follows the note; The main resonance is split into three close modes |
| `marimba` | Wooden bar with a tube resonance |
| `church-bell` | Bell with a low hum, a beating pair at the strike pitch and a short minor third; The upper modes die away and leave an open octave |

Synthesized basses ([synth-basses.js](instruments/synth-basses.js)):

| Preset | Sound |
| --- | --- |
| `synth-bass` | Filtered sawtooth over a sine, with a fast filter sweep |
| `dark-synth-bass` | Filtered sawtooth over a sine, with a low cutoff |
| `sub-808` | Sine sub-bass with a pitch drop at the attack |
| `octave-bass` | Two slightly detuned voices, to double a bass an octave higher |
| `drone-bass-g` | Sustained bass led by its second harmonic, balanced for a low G |
| `drone-bass-e-flat` | Sustained bass led by its second harmonic, balanced for a low E flat |
| `drone-bass-c` | Sustained bass led by its second harmonic, balanced for a low C |

Plucked strings and guitars ([plucked-strings.js](instruments/plucked-strings.js)):

| Preset | Sound |
| --- | --- |
| `banjo` | Acoustic guitar string picked at the bridge, over a small resonant body |
| `kora` | Acoustic guitar string plucked near the middle, with two calabash body peaks |
| `pedal-steel` | Electric guitar string picked away from the bridge, for slides |

Keyboards ([keyboards.js](instruments/keyboards.js)):

| Preset | Sound |
| --- | --- |
| `fm-chime` | Soft keyboard chime |
| `tonewheel-organ` | Tonewheel organ through a rotating speaker |

Synths, pads, and winds ([synths.js](instruments/synths.js)):

| Preset | Sound |
| --- | --- |
| `supersaw` | Three detuned sawtooth voices |
| `square-wave` | Filtered square wave |
| `triangle-wave` | Filtered triangle wave |
| `noise-riser` | Rising band-passed noise for a build or a swell |
| `whistle` | Triangle-wave whistle with vibrato |
| `string-pad` | Two detuned string voices |
| `reed-pad` | Two detuned reed voices with a slow pitch drift |
| `glass-pad` | Slow, soft pad of two detuned voices |
| `soft-horn` | One soft horn; The second harmonic carries the line above chords |
| `fm-horn` | Bright horn made with frequency modulation |

The [rock kit](instruments/rock-drum-kit.js) supplies 12 parts in left-to-right order. Each call to `getRockDrumKit()` returns fresh preset references. Spread them into the song, then override individual parts as needed.

```javascript
instruments: {
  ...AudioEngine.getRockDrumKit(),
  kick: { preset: 'rock-kick', busGain: 0.8 },
  rideEdge: { preset: 'rock-ride-edge' }, // optional extra articulation
  rhythm: { preset: 'electric-rhythm' },
  bass: { preset: 'electric-bass-pick' },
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
| `bankPiano` | `quality`, `soundboardMix` | `AudioWorklet` modal grand piano (Bank, Zambon, and Fontana 2010) with stiff-string inharmonicity, dual-polarization two-stage decay, felt-hammer dynamics, phantom partials, and soundboard convolution (requires HTTPS or localhost). `quality` is required and trades tone for processing load: `high` (up to 28 string modes, two polarizations), `medium` (16 modes, two polarizations), `low` (8 modes, one polarization), or `minimal` (4 modes, one polarization). |
| `acousticGuitar` | `pluckPos`, `bodyMix` | `AudioWorklet` extended digital waveguide acoustic guitar (Valimaki et al. 1996) with dual-polarization strings, Thiran fractional-delay tuning, pluck-position comb excitation, and guitar-body convolution (requires HTTPS or localhost). |
| `waveguideBass` | `style` (`finger`, `pick`, `slap`), `pluckPos` | `AudioWorklet` extended digital waveguide electric bass (Valimaki et al. 1996) with dual-polarization strings, Thiran fractional-delay tuning, magnetic pickup comb filtering, and finger/pick/slap excitations (requires HTTPS or localhost). |
| `electricLead` | `quality`, `pluckPos`, `pickupPos`, `mute` | `AudioWorklet` electric guitar based on [Lindroos, Penttinen and Välimäki (2011)](https://doi.org/10.1162/COMJ_a_00066). Measure the pick position as a fraction of the fretted string length and pickup position as a fraction of the open string length, both from the bridge. `quality` is required and trades tone for processing load: `high` (two polarizations), `medium` (one polarization), or `low` (one polarization without string dispersion). `mute` is required and sets the palm muting from 0 (none) to 1 (full). Requires HTTPS or localhost. |

The concert piano and the electric guitar presets use `quality: 'high'`. A song lowers the processing load of one part by overriding it, for example `piano: { preset: 'bank-concert-piano', source: { quality: 'low' } }`, and the `MFLOPS` column of the player shows the effect. `node check-songs.js` reports a quality that the instrument does not have.

Use `electric-lead-direct` for the clean pickup with its high shelf. The `electric-lead` preset adds overdrive and cabinet filters. Its notes accept bends and vibrato (`%`, peak depth in cents, default 5, zero for a steady hold). Bends retune the vibrating string and vibrato builds after the attack. For example, `C5>D5+25c~.028:7.9+8@.37%6` plays a quick bend with light vibrato.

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

### Parts and Room Echo

One drum hit can hold several sounds: the snare wires, the ringing shell, and the echo of the room. They belong to one instrument, so a preset lists the further sounds in `parts`, and the song plays the instrument once per hit. The sheet music and the performance view then show one snare.

| Field of a part | Unit | Description |
| --- | --- | --- |
| `patch` | | The sound: `source`, `layer`, `chain`, `env`, and optionally `bus` and `busGain`. The part uses the instrument's bus when `patch.bus` is missing. |
| `gain` | ratio | Velocity relative to the hit. |
| `pan` | -2 to 2 | Stereo position relative to the instrument's `pan`. |
| `durSec` | seconds | Length of the part. |
| `delaySec` | seconds | Time from the hit to the start of the part. |

A room echo is a part with a delay. In `room-snare`, the first reflections start 0.031 s after the hit, and a second, shorter reflection and the low resonance of the room start about 0.15 s after it. A greater `delaySec` or `durSec` gives the impression of a larger room.

The song's `reverbSend` is separate: it adds the same reverberation to every instrument on the `wet`, `delay`, and `pump` buses.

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

### Patterns

Each entry in `score.patterns` is one of these:

- A line: `{ inst, play, ... }`, the notes that one instrument plays.
- Several lines that play together: `{ tracks: [line, line, ...] }`. A line repeats until the longest line of the pattern ends, so a one-bar drum line can accompany an eight-bar melody. The length of the pattern must be a multiple of the length of each line.
- A calculated sound effect: `{ bars, events }`. See [Sound Effect Events](#sound-effect-events).

### The Song Language

`play` holds the notes of one instrument as text. Drums, melodies, and chords use the same grammar, because a hit is a note without a pitch. The time unit is the step, a sixteenth note, and a bar has 16 steps. The length of a line is its number of steps, rounded up to a whole bar.

```javascript
{ inst: 'hat', vel: 0.042, accentVel: 0.068, play: 'x.X.x.X.x.X.x.X.' }
{ inst: 'skank', vel: 0.135, strum: 0.006, play: '.4 [B4,D5,F#5,A5]:0.88+8 [B4,D5,F#5,A5]:0.88+4' }
{ inst: 'lead', vel: 0.34, play: 'F4:.92+1@.27 F4:1@.31&9 G4:1.78+2&9 C5:1.89+2@.32 C5>D5+25c~.028:7.9+8@.37%6 F4:1.85+2@.28&9' }
```

Whitespace separates tokens. `|` is a barline, and the parser reports an error when the line does not stand on a 16-step boundary there.

| Token | Meaning |
| --- | --- |
| `x` | Hit at `vel` |
| `X` | Accented hit at `accentVel` (default `vel * 1.25`) |
| `o` | Soft hit at `softVel` (default `vel * 0.65`) |
| `g` | Ghost hit at `ghostVel` (default `vel * 0.25`) |
| `C4`, `F#3`, `Bb2` | Note |
| `D5+25c`, `B4-14c` | Note that is 25 cents sharp, or 14 cents flat |
| `[C4,E4,G4]` | Chord |
| `E4>G4`, `E4>G4~.15` | Bend from E4 to G4, in `bendSec` seconds (default 0.12) or in 0.15 seconds |
| `D4/E4` | Grace note D4 before the main note E4 |
| `.` | Rest of one step |
| `.4` | Rest of 4 steps |
| `pp`, `p`, `mp`, `mf`, `f`, `ff` | Loudness mark: the loudness of the notes after it |
| `<`, `>` | Hairpin: the notes grow louder, or softer, until the next loudness mark |

Hits and one-step rests can stand together without spaces, such as `x..gX...`.

These marks follow a hit, note, or chord. The duration comes first, and the other marks can come in any order:

| Mark | Meaning |
| --- | --- |
| `:4` | Sounds for 4 steps, and the next token starts 4 steps later |
| `:1.5+2` | Sounds for 1.5 steps, and the next token starts 2 steps later |
| `:32+0` | Sounds for 32 steps, and the next token starts on the same step |
| `@.28` | Velocity 0.28 instead of the velocity of the line |
| `&9` | Starts 9 milliseconds late. After a grace note, the main note starts 9 milliseconds after the grace note (default 22). |
| `%6` | Vibrato with a peak depth of 6 cents, for the electric guitar (`%0` holds the note steady) |
| `=-.4` | Pan position from -1 (left) to 1 (right) |
| `!` | Staccato: the note sounds for half of its length. The sheet music shows the written length and a dot at the note head. |
| `+` | Muted: the electric guitar damps the string with the palm, as deep as the `muteDepth` of the line. The sheet music shows `+` above the note. `check-songs.js` and the Lab page report an error for `+` on another instrument. |

A note must start on a step, so the lengths between two notes must add up to whole steps. Use `&` for a note that starts late.

A loudness mark or a hairpin stands alone between two tokens, as it stands under the staff in a printed score:

```javascript
{ inst: 'piano', vel: 0.3, play: 'p < C4:4 D4:4 E4:4 F4:4 | f G4:4 > F4:4 E4:4 D4:4 | p C4:16' }
```

| Loudness mark | Velocity |
| --- | --- |
| `pp` | `vel * 0.3` |
| `p` | `vel * 0.47` |
| `mp` | `vel * 0.73` |
| `mf` | `vel` |
| `f` | `vel * 1.3` |
| `ff` | `vel * 1.65` |

A line with loudness marks starts at `mf`, so its `vel` is the velocity at `mf`, and every repeat of the line starts at `mf` again. A loudness mark multiplies every velocity of the line, also a velocity from `@`. From a hairpin to the next loudness mark, the velocity changes by the same ratio in every step. The parser reports an error for a hairpin without a loudness mark after it, and for a hairpin that leads to a mark in the other direction, such as `<` before `p` in a line at `f`.

The sheet music shows the loudness marks and the hairpins of such a line as written. For a line without loudness marks, the sheet music derives a loudness mark from each velocity.

These fields of a line apply to all its notes. A mark on a note takes precedence:

| Field | Description |
| --- | --- |
| `inst` | Instrument name (required) |
| `play` | Notes (required) |
| `vel`, `accentVel`, `softVel`, `ghostVel` | Velocities. A note without a velocity from the line or from `@` takes the `defaultGain` of its instrument. |
| `level` | Multiplier for every velocity of the line, such as `0.66` for a softer repeat |
| `note` | Pitch of the hits, such as `G#5` |
| `dur` | Length in steps of notes without `:`. A note with a pitch defaults to 1 step, and a hit to the length of its instrument. |
| `durSec`, `accentDurSec`, `softDurSec`, `ghostDurSec` | Length in seconds instead of `dur` |
| `gate` | Multiplier for every length in steps (default `1`) |
| `strum` | Seconds between the notes of a chord. A negative value strums from the top. |
| `bendSec` | Seconds that a bend takes |
| `graceDur`, `graceVelRatio` | Length in steps (default `0.45`) and relative velocity (default `0.72`) of a grace note |
| `late`, `vibrato`, `pan` | The values of `&`, `%`, and `=` |
| `muteDepth` | Palm muting of the notes marked `+`, from 0 (none) to 1 (full) (default `0.6`) |
| `panTo` | Pan position at the end of each note |
| `duck` | `{ bus, depth, release }`: each note lowers a bus, `pump` by default, to `depth` and lets it recover in `release` seconds |

### Sound Effect Events

A sound effect whose timing comes from a calculation, such as a helicopter that flies past, can give `{ bars, events }` instead of a line. Each event has `at` (0-based step), `inst`, and optionally `note` (MIDI number), `vel`, `dur` (steps) or `durSec` (seconds), `pan`, and `panTo`. Every instrument in `events` must have `isSoundEffect: true`, so that all music is written in the song language.

## Minimal Example

```javascript
(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'minimal-pulse',
    title: 'Minimal Pulse',
    keyLabel: 'C minor',
    description: 'Sine pitch-drop kick and filtered sawtooth bass',
    reverbSend: 0.25,
    delaySend: 0.15,
    instruments: {
      kick: { preset: 'synth-kick' },
      bass: { preset: 'synth-bass' },
    },
    score: {
      bpm: 120,
      patterns: {
        drums: { inst: 'kick', vel: 0.6, durSec: 0.18, play: 'X... X... X... X...' },
        bassline: { inst: 'bass', vel: 0.28, gate: 0.85, play: 'C2:2 .2 C2:2 Eb2:2 G2:2 .2 F2:2 G2:2' },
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
3. Run `node check-songs.js` and review any warnings before rendering. It accepts `--songs-dir <path>` for songs outside this repository.

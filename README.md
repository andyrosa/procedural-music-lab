# Procedural Music Lab

Procedural Music Lab is a browser-based Web Audio synthesizer, player, and analyzer for declarative procedural songs.
An engineer opens the page in a browser, selects a track or clicks `Play All`, and auditions real-time stereo audio without pre-rendering audio files.
The page displays per-track tempo, duration, script size, loudness (ITU-R BS.1770-4 / EBU R128), and low, mid, and high band power over time, and exports shareable links, 192 kbps MP3 files, and printable SVG sheet music HTML.
It also shows a band of animated stick figures that plays the song, with a choice of cameras, and shares that performance as a link.

## Quick Start

Hosted demo (no local server required): https://andyrosa.github.io/procedural-music-lab/

Prerequisites for running from this repository:

- A browser with Web Audio API support (`AudioContext`, `OfflineAudioContext`, `StereoPannerNode`, `ConvolverNode`, and `DynamicsCompressorNode`).
- Python 3 (or any static HTTP server) when `KB` script sizes or HTTP share links are needed.

Start a local HTTP server from the repository root:

```powershell
python -m http.server 8000
```

Open `http://127.0.0.1:8000/` in a browser and click `Play All` or any row's `Loop` button.
By default the page loads `songs/catalog.js` next to `index.html` and displays `BPM`, `Length`, `KB`, `LUFS-I`, `LUFS-M`, and `Power` columns. The built-in instrument tests cover concert piano, acoustic guitar, electric guitar, electric bass and rock drums. In `Electric Guitar Smoke Test`, compare the same solo phrase at bar 7 (dry) and bar 9 (reverb and delay).
Three song sources are supported from the topbar and URL parameters:

- Same path as `index.html`: default `songs/catalog.js` (or `?catalog=<path>`).
- Local folder on disk: click `Folder...` to load every `.js` song file in a local directory without requiring a `catalog.js` file (export the MP3 or the sheet from the `Share` menu; `Copy link` is disabled for local folders because browsers hide local paths).
- Public GitHub or direct `.js` URL: enter `owner/repo/songs`, `https://github.com/owner/repo/tree/main/songs`, or a single `.js` file URL in `Source` and click `Load`, or open `?gh=owner/repo/songs` or `?song=<url>` directly; `Copy link` copies a self-contained `?song=<url>` link with no `catalog.js` required.

On each visit or refresh over HTTP or HTTPS, the Lab adds a fresh `_lab` query parameter to requests under its own `songs/` directory, including the catalog. Shared links stay unchanged. On localhost, an idle tab also checks for catalog changes every five seconds.

Clicking `Loop` on a track highlights that row, enables the seek, `BPM`, and `Pitch` sliders, shows the song title, current bar number, and section in the top-right status area, and starts stereo playback. Bar numbers match the sheet music.

`Open` in the `Performance` row of the `Share` menu replaces the song list with the performance, and `Song list` returns to it.
[performance-view.js](performance-view.js) draws the band on a canvas from the song's notes, so each strike, strum, and key press happens at the time of its note.
Each performer's look is random: a 1 in 2 chance of being Black, a 1 in 2 chance of being a woman, and a 1 in 3 chance of big hair; each man also has a 1 in 3 chance of a beard and a 1 in 3 chance of a mustache.
The song's `id` seeds the random numbers, so a song shows the same band to everyone who opens its link.
The `Camera` buttons select a whole-stage camera (`Front`, `Left`, `Right`, `Overhead`, `Behind`, or `Orbit`), a close-up of one performer, or `Director`, the default, which cuts between stage cameras and performers every two bars.
`Score` shows and hides the sheet music of the bar that is playing and the next bar, under the stage; it shows the instruments of the performer in the live close-up, or every instrument during a stage camera, and highlights the playing bar.
`Copy performance link`, or `Copy link` in the `Performance` row of the `Share` menu, copies a `?song=<Title-or-URL>&view=performance&cam=<camera>` link that opens the performance with the selected camera and instrument mutes.

Platform and launch limits:

- Verified on Windows with Chrome over local HTTP and `file://`; macOS, Linux, Firefox, and Safari are untested.
- Opening `index.html` directly over `file://` works for playback, loudness display, spectra, MP3 export, and sheet music export, but skips HTTP resource timing and blocks `fetch` requests for local song scripts so the `KB` column displays `Not available` and `Copy link` copies a local `file://` URL.
- Direct share links (`?song=<Title-or-URL>` with optional `&inst=<comma-separated-instruments>`, `&gh=<owner/repo/path>`, or `&catalog=<path>`) wait for a click or key press when browser autoplay policies block unprompted audio.
- Append `&bar=29` to start on the downbeat of bar 29 as numbered on the sheet. This works with `inst` selections. Missing, invalid, or out-of-range bar numbers start at bar 1. Playback loops back to the beginning of the song.
- Use `&t=1:33` or `&t=93` to start at 93 seconds. Both formats accept fractions such as `&t=1:08.6`. The alias `time` also works. A valid timestamp takes precedence over `bar`. Invalid or out-of-range times fall back to the requested bar or the beginning.

Result and export limits:

- `LUFS-I`, `LUFS-M`, and `Power` values come from cached `metrics` stored in each `songs/<id>.js` file and verified against hashes of `audio-engine.js`, `dsp-worklet.js`, and the song definition with its resolved instrument presets; if any of them changes without re-measuring, those cells display `Stale`.
- Cell colors in `BPM`, `Length`, `KB`, `LUFS-I`, and `LUFS-M` mark distance from the catalog median (blue is below the median band, white is within the band, and orange is above the band), not pass/fail limits.
- Each `Power` chart has one stacked bar per bar of the track, from start to end, and stacks, in each bar, the power of the lows below 250 Hz (blue), the mids from 250 Hz to 4 kHz (green), and the highs above 4 kHz (red), over a 48 dB range below the track's loudest band in any bar, so the chart shows how the track's energy and tonal balance change over time rather than its loudness relative to other tracks.
- The `BPM` and `Pitch` sliders alter live playback only; `Download MP3` (client-side 44.1 kHz, 192 kbps encoding via `lame.min.js`) and the sheet's `Download` render at the song's nominal tempo and pitch, while `Download MP3` applies the track's selected instrument mutes from the `Inst` menu.

## Updating Cached Metrics

After editing [audio-engine.js](audio-engine.js), [dsp-worklet.js](dsp-worklet.js), an instrument preset, or any song file, refresh cached `LUFS-I`, `LUFS-M`, and `Power` measurements with [update-metrics.js](update-metrics.js) (requires Node.js and Chrome or Edge):

```powershell
node update-metrics.js --check
node update-metrics.js --detach
```

Agent note: the user never wants to wait for `update-metrics.js`. Always run it on a separate background subagent (preferred inside short-lived agent command shells) or with `--detach` from a persistent terminal, and respond immediately without waiting for it to finish.

Pass `--detach` to run measurements in a detached background process, `--songs-dir <path>` to measure songs in another directory, `--song <id>` to measure one track, or `--browser <path>` when Chrome or Edge is not in a default Windows path (required on macOS and Linux, both untested).

Offline renders draw their noise from a fixed seed, so measuring an unchanged song again gives the same LUFS values and nearly the same band power values, and a larger metrics diff shows a real change in sound.

`--check` reads only hashes and needs no browser, so it can run as a pre-commit hook that refuses a commit while any song is stale. Git keeps hook configuration outside the repository, so each clone registers the hook once; a repository that holds this one as a submodule passes its own songs directory instead, such as `node music-lab/update-metrics.js --check --songs-dir songs`:

```powershell
git config hook.song-metrics.event pre-commit
git config hook.song-metrics.command "node update-metrics.js --check"
```

## Song Format

See [song-format.md](song-format.md) for the declarative song schema, `catalog.js` manifest format, instrument patch types, pattern notation (`grid`, `notes`, `events`, and `tracks`), and steps for adding a track.

## Checking Songs and Presets

Run `node check-songs.js` before rendering. Use `--songs-dir <path>` for another collection. The checker loads trusted JavaScript song files and presets, skips `catalog.js`, and needs no browser. It exits with status 1 if it finds problems, including misaligned barlines, missing patterns or instruments, fixed lowpass filters below the highest played note, or high overdrive gain.

See the [preset library](song-format.md#built-in-presets) for the piano, guitars, bass and 12-piece stereo drum kit. The [synthesis notes](song-format.md#synthesis-pitfalls) explain how to interpret warnings and use pitch-relative filters.

Run `node --test tests/songs.test.js` for the compiler, preset and linter tests. Specify the file because Node's default test discovery also picks up the browser songs named `*-smoke-test.js`. With the local server running, open [the offline audio tests](http://127.0.0.1:8000/tests/audio.html) in Chrome to check preset output, filter sweeps and gain routing.

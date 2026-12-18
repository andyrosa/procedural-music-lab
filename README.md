# Procedural Music Lab

Procedural Music Lab is a browser-based Web Audio synthesizer, player, and analyzer for declarative procedural songs.
An engineer opens the page in a browser, selects a track or clicks `Play All`, and auditions real-time stereo audio without pre-rendering audio files.
The page displays per-track tempo, duration, script size, and estimated processing load, and exports shareable links, 192 kbps MP3 files, and printable SVG sheet music HTML.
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
By default the page loads `songs/catalog.js` next to `index.html` and displays `BPM`, `Length`, `KB`, `MFLOPS`, and `Peak` columns. The built-in instrument tests cover concert piano, acoustic guitar, electric guitar, electric bass and rock drums. In `Electric Guitar Smoke Test`, compare the same solo phrase at bar 7 (dry) and bar 9 (reverb and delay).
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
The stage is at the top of the performance view, and the `Camera` buttons, the transport buttons, and the sliders are under it.
Add `&playall=1` to a performance link to play the song and then each following song of the catalog, as `Play All` does, with `Next` to skip to the following song; without `song`, the link starts at the first song. For example, `?view=performance&playall=1` performs the whole catalog with the `Director` camera. `Copy performance link` adds `playall=1` while `Play All` is running.

Platform and launch limits:

- Verified on Windows with Chrome over local HTTP and `file://`; macOS, Linux, Firefox, and Safari are untested.
- Opening `index.html` directly over `file://` works for playback, load estimates, MP3 export, and sheet music export, but skips HTTP resource timing and blocks `fetch` requests for local song scripts so the `KB` column displays `Not available` and `Copy link` copies a local `file://` URL.
- Direct share links (`?song=<Title-or-URL>` with optional `&inst=<comma-separated-instruments>`, `&gh=<owner/repo/path>`, or `&catalog=<path>`) wait for a click or key press when browser autoplay policies block unprompted audio.
- Append `&bar=29` to start on the downbeat of bar 29 as numbered on the sheet. This works with `inst` selections. Missing, invalid, or out-of-range bar numbers start at bar 1. Playback loops back to the beginning of the song.
- Use `&t=1:33` or `&t=93` to start at 93 seconds. Both formats accept fractions such as `&t=1:08.6`. The alias `time` also works. A valid timestamp takes precedence over `bar`. Invalid or out-of-range times fall back to the requested bar or the beginning.

Result and export limits:

- `MFLOPS` is the estimated average processing load of a song during playback, in millions of floating-point operations per second, and `Peak` is the load of its busiest 10 ms. The page calculates both when it loads a song, from the notes and the instrument models, without rendering sound.
- One operation stands for 1 ns on the computer that was measured, which is the time that one floating-point operation of the piano model took there. A plain count would misrank the parts, because the browser calculates several values per instruction in its own nodes, such as the reverb. On that computer, a song near 1,000 MFLOPS uses all of the time available and stutters. A slower device, such as a phone, reaches its limit at a lower value. The measurements are in [docs/evidence/node-load/results.txt](docs/evidence/node-load/results.txt), and [tests/node-load.html](tests/node-load.html) repeats them.
- The concert piano and the electric guitar have a `quality` setting, which a song lowers for one part to reduce its load, as [song-format.md](song-format.md) describes.
- Cell colors in `BPM`, `Length`, `KB`, `MFLOPS`, and `Peak` mark distance from the catalog median (blue is below the median band, white is within the band, and orange is above the band), not pass/fail limits.
- The `BPM` and `Pitch` sliders alter live playback only; `Download MP3` (client-side 44.1 kHz, 192 kbps encoding via `lame.min.js`) and the sheet's `Download` render at the song's nominal tempo and pitch, while `Download MP3` applies the track's selected instrument mutes from the `Inst` menu.

## Song Format

See [song-format.md](song-format.md) for the declarative song schema, `catalog.js` manifest format, instrument patch types, the song language that writes the notes, and steps for adding a track.

## Checking Songs and Presets

Run `node check-songs.js` before rendering. Use `--songs-dir <path>` for another collection. The checker loads trusted JavaScript song files and presets, skips `catalog.js`, and needs no browser. It exits with status 1 if it finds problems, including misaligned barlines, missing patterns or instruments, fixed lowpass filters below the highest played note, or high overdrive gain.

Use `--page <html file>` to check the songs against a page that plays them, for example `node check-songs.js --songs-dir ../game/songs --page ../game/index.html`. The checker reads which files of `instruments/` the page loads with `script` elements, and reports each song part whose preset, or a preset that it is based on, is in another file, because that song fails to register on the page.

See the [preset library](song-format.md#built-in-presets) for the instruments that songs share. The [synthesis notes](song-format.md#synthesis-pitfalls) explain how to interpret warnings and use pitch-relative filters.

Run `node --test tests/songs.test.js` for the compiler, preset and linter tests. Specify the file because Node's default test discovery also picks up the browser songs named `*-smoke-test.js`. With the local server running, open [the offline audio tests](http://127.0.0.1:8000/tests/audio.html) in Chrome to check preset output, filter sweeps and gain routing.

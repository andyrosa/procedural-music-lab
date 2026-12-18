'use strict';

// The optional FreePats recording is fetched only when selected.
const rate = 48000;
const duration = 2;
const frames = rate * duration;
const preset = AudioEngine.getPreset('electric-lead');
const [pickupShelf, ...ampStages] = preset.chain;
const takes = [...document.querySelectorAll('.take')];
const buttons = takes.map(t => t.querySelector('button'));
const pair = document.querySelector('#pair');
const statusLine = document.querySelector('#status');
const modes = [...document.querySelectorAll('.mode button')];
const timeControl = document.querySelector('#time');
const timeLabel = document.querySelector('#seconds');
const drive = document.querySelector('#drive');
const guitars = [];
let clips;
let mode = 0;
let output;
let current;

function offline() {
  return new OfflineAudioContext(1, frames, rate);
}

async function recordedPickup() {
  const response = await fetch(document.querySelector('#reference').href, {referrerPolicy: 'no-referrer'});
  if (!response.ok) throw new Error('Could not load the Fender recording.');
  const ctx = offline();
  const original = await ctx.decodeAudioData(await response.arrayBuffer());
  const note = ctx.createBuffer(1, frames, rate);
  note.copyToChannel(original.getChannelData(0).subarray(0, frames), 0);
  return note;
}

async function modeledPickup() {
  const ctx = offline();
  await ctx.audioWorklet.addModule('../dsp-worklet.js');
  const guitar = new AudioWorkletNode(ctx, 'waveguide-electric-lead-processor', {
    numberOfInputs: 0, outputChannelCount: [1],
  });
  // The recording already includes a pickup. Only the synthetic side needs
  // the preset's pickup shelf. Neither signal has room effects or delay.
  AudioEngine.connectStaticEffects(guitar, [pickupShelf]).connect(ctx.destination);
  const synced = new Promise(resolve => {
    guitar.port.onmessage = e => { if (e.data.type === 'synced') resolve(); };
  });
  guitar.port.postMessage({
    type: 'noteOn', midiNote: 74, velocity: .37, startSample: 0, releaseSample: frames,
    vibratoCents: 0, quality: preset.source.quality, mute: preset.source.mute,
    pluckPos: preset.source.pluckPos, pickupPos: preset.source.pickupPos,
  });
  guitar.port.postMessage({ type: 'sync' });
  await synced;
  const note = await ctx.startRendering();
  guitar.port.close();
  return note;
}

function rms(samples) {
  let power = 0;
  for (const x of samples) power += x * x;
  return Math.sqrt(power / samples.length);
}

async function amplify(note, gain, stages) {
  const ctx = offline();
  const source = ctx.createBufferSource();
  source.buffer = note;
  const trim = ctx.createGain();
  trim.gain.value = gain;
  source.connect(trim);
  AudioEngine.connectStaticEffects(trim, stages).connect(ctx.destination);
  source.start();
  return ctx.startRendering();
}

function matchLevels(notes) {
  const data = notes.map(note => note.getChannelData(0));
  let target = .12;
  for (const samples of data) {
    let peak = 0;
    for (let i = 0; i < frames; i++) {
      samples[i] *= Math.min(1, (frames - i - 1) / (.025 * rate));
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    if (!(peak > 0)) throw new Error('One of the notes is silent.');
    target = Math.min(target, .85 * rms(samples) / peak);
  }
  for (const samples of data) {
    const gain = target / rms(samples);
    for (let i = 0; i < frames; i++) samples[i] *= gain;
  }
  return notes;
}

function draw(index, time) {
  const canvas = takes[index].querySelector('.wave');
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * scale);
  canvas.height = Math.round(canvas.clientHeight * scale);
  const ctx = canvas.getContext('2d');
  const samples = clips[index].getChannelData(0);
  const {width, height} = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = getComputedStyle(takes[index]).getPropertyValue('--accent').trim();
  const span = guitarSpectrum.size / frames * width;
  const start = time / duration * width - span / 2;
  ctx.globalAlpha = .24;
  ctx.fillRect(start, 0, span, height);
  ctx.globalAlpha = 1;
  for (let x = 0; x < width; x++) {
    let low = 0, high = 0;
    for (let i = Math.floor(x * frames / width); i < (x + 1) * frames / width; i++) {
      low = Math.min(low, samples[i]);
      high = Math.max(high, samples[i]);
    }
    ctx.fillRect(x, (1 - high) * height / 2, 1, Math.max(1, (high - low) * height / 2));
  }
}

function refreshDisplay() {
  const time = timeControl.valueAsNumber;
  timeLabel.textContent = time.toFixed(2) + ' s';
  if (!clips) return;
  takes.forEach((_, i) => draw(i, time));
  guitarSpectrum.render(clips, time);
}

function stop() {
  if (!current) return;
  current.sources.forEach(source => source.stop());
  cancelAnimationFrame(current.animation);
  current = null;
  pair.textContent = '▶ Play A then B';
  takes.forEach((take, i) => {
    take.classList.remove('active');
    buttons[i].textContent = i ? '▶ Play B' : '▶ Play A';
  });
}

async function play(order, control) {
  const toggling = current && current.control === control;
  stop();
  if (toggling) return;
  output ??= new AudioContext();
  const run = { control, sources: [] };
  current = run;
  await output.resume();
  if (current !== run) return;
  control.textContent = '■ Stop';
  const start = output.currentTime + .03;
  const interval = duration + .45;
  order.forEach((index, i) => {
    const source = output.createBufferSource();
    source.buffer = clips[index];
    source.connect(output.destination);
    source.start(start + interval * i);
    run.sources.push(source);
  });
  run.sources.at(-1).onended = () => { if (current === run) stop(); };
  function highlight() {
    const elapsed = output.currentTime - start;
    const index = elapsed % interval < duration ? order[Math.floor(elapsed / interval)] : -1;
    takes.forEach((take, i) => take.classList.toggle('active', index === i));
    if (takes[index]) takes[index].style.setProperty('--playhead', 100 * (elapsed % interval) / duration + '%');
    run.animation = requestAnimationFrame(highlight);
  }
  highlight();
}

function selectMode(index) {
  stop();
  mode = index;
  modes.forEach((button, i) => button.setAttribute('aria-pressed', String(i === mode)));
  if (!guitars.length) return;
  const [pickup, driven, cleanAmp] = guitars[mode];
  clips = [pickup, drive.checked ? driven : cleanAmp];
  statusLine.textContent = 'Same take, matched levels. ' + (drive.checked
    ? 'B uses the full amp and cabinet.'
    : 'B keeps the amp EQ and cabinet with overdrive bypassed.');
  refreshDisplay();
}

async function prepare() {
  const lab = await modeledPickup();
  // Match the pickup signals into the amp, leaving the lab preset at unity.
  // Render both amp paths from the same buffer before applying playback trims.
  const attack = note => rms(note.getChannelData(0).subarray(0, rate * .2));
  const labAttack = attack(lab);
  const noDrive = ampStages.filter(stage => stage.type !== 'shaper');
  async function compare(pickup, gain) {
    const [driven, cleanAmp] = await Promise.all([
      amplify(pickup, gain, ampStages), amplify(pickup, gain, noDrive),
    ]);
    return matchLevels([pickup, driven, cleanAmp]);
  }
  guitars.push(await compare(lab, 1));
  selectMode(mode);
  buttons.forEach((b, i) => { b.disabled = false; b.onclick = () => play([i], b); });
  pair.disabled = false;
  pair.onclick = () => play([0, 1], pair);
  modes[1].disabled = false;
  modes[1].onclick = async () => {
    if (!guitars[1]) {
      modes[1].disabled = true;
      statusLine.textContent = 'Loading the Fender recording from FreePats…';
      try {
        const fender = await recordedPickup();
        guitars[1] = await compare(fender, labAttack / attack(fender));
      } catch {
        statusLine.textContent = 'Fender recording unavailable. Check your connection and try again. The Lab guitar still works offline.';
        return;
      } finally {
        modes[1].disabled = false;
      }
    }
    selectMode(1);
  };
  if (new URLSearchParams(location.search).get('source') === 'fender') modes[1].click();
}

modes[0].onclick = () => selectMode(0);
drive.addEventListener('change', () => selectMode(mode));
document.querySelector('.spectrum').addEventListener('toggle', refreshDisplay);
timeControl.addEventListener('input', refreshDisplay);
window.addEventListener('resize', refreshDisplay);
window.addEventListener('pagehide', stop);
prepare().catch(error => {
  statusLine.textContent = 'Comparison unavailable. Open this page through the local lab server. ' + error.message;
});

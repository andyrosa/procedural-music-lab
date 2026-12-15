'use strict';

// A fixed Hann window lets both takes be inspected at exactly the same
// point in time, including while playback is stopped. No per-trace scaling.
const guitarSpectrum = (() => {
  const plot = document.querySelector('#plot');
  const peaks = document.querySelector('#peaks');
  const size = 8192;
  const colors = ['#6fe0c8', '#ffc074'];
  const hann = n => Float64Array.from({length: n}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
  const sliceWindow = hann(size);
  const mapWindow = hann(2048);
  const topHz = 6000;
  const titles = ['Main note', '2nd harmonic', '3rd harmonic'];
  const cards = titles.map((title, i) => {
    const box = document.createElement('div');
    box.innerHTML = '<span>' + title + '</span><span>~' + Math.round(587.33 * (i + 1)) +
      ' Hz</span><strong class="a"></strong><small>/</small><strong class="b"></strong>';
    peaks.append(box);
    return box.querySelectorAll('strong');
  });

  function spectrum(note, time, windowGain = sliceWindow) {
    const size = windowGain.length;
    const signal = note.getChannelData(0);
    const offset = Math.round(note.sampleRate * time) - size / 2;
    const real = new Float64Array(size);
    const imag = new Float64Array(size);
    // Iterative radix-2 FFT with bit-reversed input.
    for (let i = 0, j = 0; i < size; i++) {
      real[j] = (signal[offset + i] ?? 0) * windowGain[i];
      let bit = size >> 1;
      while (j & bit) { j ^= bit; bit >>= 1; }
      j ^= bit;
    }
    for (let span = 2; span <= size; span *= 2) {
      for (let k = 0; k < span / 2; k++) {
        const angle = -2 * Math.PI * k / span;
        const c = Math.cos(angle), s = Math.sin(angle);
        for (let i = k; i < size; i += span) {
          const j = i + span / 2;
          const x = c * real[j] - s * imag[j];
          const y = s * real[j] + c * imag[j];
          real[j] = real[i] - x;
          imag[j] = imag[i] - y;
          real[i] += x;
          imag[i] += y;
        }
      }
    }
    // One-sided peak amplitude with the window's 0.5 coherent gain removed.
    const binHz = note.sampleRate / size;
    const db = Float64Array.from({length: Math.floor(topHz / binHz) + 1}, (_, k) =>
      20 * Math.log10(Math.max(1e-8, Math.hypot(real[k], imag[k]) * (k ? 4 : 2) / size)));
    return {db, binHz};
  }

  // The same color at the same height represents the same level and frequency
  // for both instruments in every amp setting.
  const stops = [[6,9,24], [26,28,80], [72,36,133], [137,43,143],
    [202,54,110], [248,102,70], [255,168,62], [255,224,103], [255,255,224]];
  document.querySelector('.scale i').style.background =
    'linear-gradient(to right,' + stops.map(rgb => 'rgb(' + rgb.join(',') + ')').join(',') + ')';
  const palette = Array.from({length: 256}, (_, i) => {
    const p = i * (stops.length - 1) / 255;
    const n = Math.min(stops.length - 2, Math.floor(p));
    return [...stops[n].map((v, j) => v + (stops[n+1][j] - v) * (p - n)), 255];
  });
  const maps = new WeakMap();
  const charts = [...document.querySelectorAll('.spectrogram')];
  const probe = document.querySelector('#probe');
  const hint = probe.textContent;
  const slider = document.querySelector('#time');

  function makeMap(note) {
    const width = Math.round(note.duration / .004); // One transform every 4 ms.
    const height = Math.floor(topHz * mapWindow.length / note.sampleRate) + 1;
    const pixels = new ImageData(width, height);
    const levels = new Float32Array(width * height);
    for (let column = 0; column < width; column++) {
      const {db} = spectrum(note, (column + .5) * note.duration / width, mapWindow);
      for (let row = 0; row < height; row++) {
        const index = row * width + column;
        const level = db[height - 1 - row];
        levels[index] = level;
        const color = Math.max(0, Math.min(255, Math.round((level + 90) * 255 / 80)));
        pixels.data.set(palette[color], 4 * index);
      }
    }
    return {pixels, levels};
  }

  const shown = [];
  const guides = charts.map(chart => {
    const guide = document.createElement('span');
    guide.className = 'guide';
    guide.hidden = true;
    chart.append(guide);
    return guide;
  });
  function showMap(note, index, time) {
    const chart = charts[index];
    chart.style.setProperty('--cursor', (100 * time / note.duration) + '%');
    if (shown[index] === note) return;
    if (!maps.has(note)) maps.set(note, makeMap(note));
    const {pixels} = maps.get(note);
    const canvas = chart.querySelector('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas.getContext('2d').putImageData(pixels, 0, 0);
    shown[index] = note;
    guides[index].hidden = true;
    probe.textContent = hint;
  }

  for (const chart of charts) {
    for (let k = 0; k <= topHz / 1000; k++) {
      const tick = document.createElement('span');
      tick.className = 'freq';
      tick.style.bottom = (100 * k * 1000 / topHz) + '%';
      tick.textContent = k ? k + ' kHz' : '0 Hz';
      chart.append(tick);
    }
    for (let k = 0; k <= 4; k++) {
      const tick = document.createElement('span');
      tick.className = 'sec';
      tick.style.left = (25 * k) + '%';
      tick.textContent = (k * Number(slider.max) / 4) + ' s';
      chart.append(tick);
    }
    function inspect(event) {
      if (!shown[1]) return;
      const box = chart.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
      const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
      const {width, height} = maps.get(shown[0]).pixels;
      const row = Math.round(y * (height - 1));
      const offset = row * width + Math.min(width - 1, Math.floor(x * width));
      const time = x * shown[0].duration;
      const hz = Math.round(topHz * (1 - row / (height - 1)));
      for (const guide of guides) {
        guide.style.top = (100 * row / (height - 1)) + '%';
        guide.hidden = false;
      }
      const levels = shown.map(note => maps.get(note).levels[offset].toFixed(1));
      const delta = Number(levels[1]) - Number(levels[0]);
      probe.textContent = time.toFixed(2) + ' s  ·  ' + hz + ' Hz  ·  Off ' + levels[0] + ' dBFS  ·  On ' + levels[1] + ' dBFS  ·  Change ' +
        (delta > 0 ? '+' : '') + delta.toFixed(1) + ' dB';
      if (event.type === 'pointerdown' || event.buttons === 1) {
        slider.value = time;
        slider.dispatchEvent(new Event('input'));
      }
    }
    chart.addEventListener('pointermove', inspect);
    chart.addEventListener('pointerdown', inspect);
    chart.addEventListener('pointerleave', () => {
      for (const guide of guides) guide.hidden = true;
      probe.textContent = hint;
    });
  }

  function render(notes, time) {
    notes.forEach((note, i) => showMap(note, i, time));
    if (!plot.clientWidth) return;
    const width = plot.clientWidth, height = plot.clientHeight;
    const scale = window.devicePixelRatio || 1;
    plot.width = Math.round(width * scale);
    plot.height = Math.round(height * scale);
    const ctx = plot.getContext('2d');
    ctx.scale(scale, scale);
    const x = freq => 34 + freq / topHz * (width - 53);
    const y = level => 15 + Math.min(80, Math.max(0, -level)) / 80 * (height - 39);
    ctx.font = '11px system-ui';
    ctx.fillStyle = '#aabbcf';
    ctx.textAlign = 'right';
    for (let db = 0; db >= -80; db -= 20) {
      ctx.fillText(db || 'dBFS', 28, y(db) + 3);
      ctx.fillStyle = '#2b3a50';
      ctx.fillRect(x(0), y(db), x(6000) - x(0), 1);
      ctx.fillStyle = '#aabbcf';
    }
    ctx.textAlign = 'center';
    for (let k = 0; k <= 6; k += width < 420 ? 2 : 1) {
      ctx.fillText(k ? k + ' kHz' : '0', x(k * 1000), height - 5);
    }
    for (const [index, note] of notes.entries()) {
      const {db, binHz} = spectrum(note, time);
      ctx.strokeStyle = ctx.fillStyle = colors[index];
      // The two D5 fundamentals are less than one pixel apart at this scale.
      // Leave a visible rim of the first trace wherever they coincide.
      ctx.lineWidth = index === 0 ? 3 : 1.4;
      ctx.beginPath();
      for (let i = 0; i < db.length; i++) {
        if (db[i] < -80 && (i === 0 || db[i - 1] < -80)) ctx.moveTo(x(i * binHz), y(-80));
        else ctx.lineTo(x(i * binHz), y(db[i]));
      }
      ctx.lineJoin = 'round';
      ctx.globalAlpha = .86;
      ctx.stroke();
      ctx.globalAlpha = 1;
      cards.forEach((values, h) => {
        const center = (h + 1) * 587.33;
        let k = Math.round(center / binHz);
        for (let i = Math.ceil((center - 40) / binHz); i * binHz <= center + 40; i++) {
          if (db[i] > db[k]) k = i;
        }
        // Interpolate the local maximum to avoid bias toward bin centers.
        const slope = (db[k + 1] - db[k - 1]) / 2;
        const curve = db[k - 1] - 2 * db[k] + db[k + 1];
        const delta = curve < 0 ? -slope / curve : 0;
        const level = db[k] + .5 * slope * delta;
        values[index].textContent = level.toFixed(1);
        values[index].setAttribute('aria-label', (index ? 'Amp on ' : 'Amp off ') + level.toFixed(1) + ' dBFS');
        ctx.beginPath();
        ctx.arc(x((k + delta) * binHz), y(level), index ? 2.6 : 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
  return {render, size};
})();

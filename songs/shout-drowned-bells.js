(function (rootScope) {
  'use strict';

  // Shout, by Roland Orzabal and Ian Stanley. An instrumental variation.
  // At 107 bpm the two delay lines answer in eighths and dotted eighths.
  const filter = (filterType, freq, qFactor = -2, freqEnd) =>
    ({ type: 'filter', filterType, freq, qFactor, freqEnd });
  const modes = rows => rows.map(([ratio, gain, decay]) => ({ ratio, gain, decay }));
  const env = (attack, holdRatio, release) => ({ attack, holdRatio, sustainRatio: 1, release });
  const instruments = {
    // A low hum, a beating pair at the strike pitch and a short minor third.
    // As the upper modes die away the listener is left with an open octave.
    bell: {
      source: { type: 'modal', exciterMix: .094, exciterSec: .014, modes: modes([
        [.5, .36, 1.34], [1, .52, 1.16], [1.004, .26, .91], [1.194, .13, .29],
        [1.504, .14, .54], [2.006, .23, .48], [2.663, .094, .19],
        [3.02, .064, .27], [4.17, .045, .11], [5.43, .043, .052],
      ]) },
      env: env(.004, .76, .74), bus: 'delay', busGain: 1.29,
    },
    glass: {
      source: { type: 'modal', exciterMix: .19, exciterSec: .006, modes: modes([
        [1, .7, .23], [2.003, .28, .147], [3.994, .22, .063],
        [5.36, .091, .042], [7.14, .073, .025],
      ]) },
      env: env(.002, .72, .24), bus: 'delay',
    },
    piano: {
      preset: 'bank-concert-piano', pan: -.12, busGain: 1.06,
      chain: [filter('highpass', 65), filter('lowpass', 5200)],
    },
    guitar: {
      preset: 'electric-lead-direct', pan: .19, busGain: .76,
      chain: [filter('highpass', 148), filter('lowpass', 4150)],
    },
    bass: {
      preset: 'electric-bass', source: { pluckPos: .19 }, busGain: .81,
      chain: [filter('highpass', 32), filter('lowpass', 1820)],
    },
    current: {
      source: { type: 'periodic', harmonics: [0, 1, .49, .24, .13, .07, .05, .04, .02] },
      chain: [filter('lowpass', 490, 2, 96)],
      env: env(.021, .87, .27), bus: 'dry', busGain: .58,
    },
    choir: {
      source: { type: 'periodic', detuneCents: [-6, 1, 5], mainMix: .43,
        harmonics: [0, 1, .65, .38, .23, .13, .05, .03, .04, .065, .08, .043, .025] },
      vib: { rate: 4.7, depthRatio: .0023, ramp: .63 },
      chain: [filter('highpass', 138), filter('lowpass', 870, -2, 3300)],
      env: env(.54, .84, 1.44), bus: 'pump', busGain: 1.26,
    },
    // A narrow unison line threads through the wide chords in the last movement.
    flare: {
      source: { type: 'periodic', detuneCents: [-3, 3], mainMix: .55,
        harmonics: [0, 1, .26, .43, .15, .22, .048, .073, .029, .022] },
      vib: { rate: 5.3, depthRatio: .0054, ramp: .47 },
      env: env(.084, .94, .37), bus: 'delay', pan: -.16,
      chain: [filter('lowpass', 3100, -2, 1300)],
    },
    kick: {
      source: { type: 'osc', wave: 'sine', startHz: 148, endHz: 49, pitchDecay: .048 },
      layer: { type: 'noise', filter: filter('bandpass', 2300, .72), gain: .73, endGain: .001, decay: .035 },
      env: env(.001, .24, .23), bus: 'dry',
    },
    snare: {
      source: { type: 'noise' },
      chain: [filter('highpass', 880), filter('lowpass', 9700, -1, 2900)],
      layer: { type: 'tone', wave: 'triangle', startHz: 317, endHz: 174, gain: .87, decay: .203, bypassChain: true },
      env: env(.001, .23, .29), bus: 'wet',
    },
    skin: {
      source: { type: 'modal', pitchDrop: .32, pitchDropSec: .033, exciterMix: .69, modes: modes([
        [1, .85, .141], [1.59, .4, .086], [2.17, .34, .06], [3.82, .18, .034], [5.7, .12, .023],
      ]) },
      env: env(.001, .83, .21), bus: 'wet',
    },
    wood: {
      source: { type: 'modal', startHz: 477, exciterMix: .58, modes: modes([
        [1, .63, .033], [1.78, .5, .017], [3.18, .5, .018], [4.9, .32, .011],
      ]) },
      env: env(.001, .41, .07), bus: 'delay', pan: .37, busGain: 1.49,
    },
    hats: {
      source: { type: 'noise' }, chain: [filter('highpass', 6950), filter('lowpass', 12700)],
      env: env(.001, .06, .105), bus: 'dry', pan: -.31, busGain: 1.58,
    },
    foam: {
      source: { type: 'noise', loop: true },
      chain: [filter('bandpass', 810, .67, 6100), filter('highpass', 1160)],
      env: env(1.38, .95, .45), bus: 'wet',
    },
    crash: {
      source: { type: 'noise' }, chain: [filter('highpass', 4500), filter('lowpass', 12500, -2, 5900)],
      env: env(.005, 0, 1.41), bus: 'wet',
    },
  };

  // Leave headroom for simultaneous attacks in the two closing refrains.
  // Trim after synthesis so the piano hammers and picks keep their touch.
  for (const patch of Object.values(instruments)) {
    patch.busGain = (patch.busGain ?? 1) * .76;
  }

  const patterns = {};
  const sections = [];
  let events;
  function section(name, bars) {
    events = [];
    patterns[name] = { bars, events };
    sections.push({ name, bars, tracks: [name] });
  }
  function play(inst, at, pitch, dur, vel, extra) {
    const event = { inst, at, dur, vel, ...extra };
    if (Array.isArray(pitch)) event.notes = pitch;
    else if (pitch != null) event.note = pitch;
    events.push(event);
  }
  // Phrases use [sixteenth, pitch, length, touch, optional pitch to bend from].
  function line(inst, start, phrase, level, octave = 0) {
    for (const [step, note, dur, touch = 1, from] of phrase) {
      const bend = from == null ? {} : { bendTo: note + octave, bendSec: dur > 4 ? .18 : .063 };
      play(inst, start + step, (from ?? note) + octave, dur, level * touch, {
        ...bend, graceOffset: inst === 'piano' ? .009 : .016, vibratoCents: dur > 4 ? 13 : 4,
      });
    }
  }

  // Bass, two inner parts, and two high notes for the broken chords.
  const harmony = {
    Gm: [31, 50, 58, 65, 69], F6: [29, 48, 57, 62, 67],
    Eb: [39, 46, 55, 62, 65], Cm: [36, 46, 55, 63, 70],
    C9: [36, 52, 58, 62, 67], D7: [38, 48, 54, 62, 69],
    Bb: [34, 53, 58, 62, 67], Gd: [38, 46, 55, 62, 67],
    Ab: [32, 51, 60, 63, 67], Dsus: [38, 48, 55, 62, 69],
    F: [29, 53, 57, 60, 67],
    G: [31, 50, 59, 62, 69],
  };
  const refrain = ['Gm', 'F6', 'Eb', 'Eb', 'C9', 'Cm', 'Gm', 'Dsus'];
  const rising = ['Eb', 'F6', 'Gm', 'Bb', 'C9', 'Eb', 'Dsus', 'D7'];
  function choir(t, chord, level, length = 16) {
    const [, a, b, c] = harmony[chord];
    play('choir', t, a, length, level, { pan: -.55 });
    play('choir', t, b, length + 1, level * .92, { pan: .61, graceOffset: .037 });
    play('choir', t, c, length - 1, level * .71, { pan: -.06, graceOffset: .091 });
  }
  function keys(t, chord, level, rolling) {
    const [root, a, b, c, d] = harmony[chord];
    play('piano', t, [root + 12, a, b], 10, level, { strum: .018 });
    if (rolling) {
      play('piano', t + 6, [b, c], 6, level * .83, { strum: -.015 });
      play('piano', t + 11, d, 5, level * .82);
      play('piano', t + 14, c, 3, level * .67);
    }
  }
  function toll(t, note, level, side = -.24) {
    play('bell', t, note, 21, level, { pan: side, panTo: -side });
  }
  function tide(end, level) {
    play('foam', end - 12, null, 12, level, { pan: -.7, panTo: .61 });
  }
  function splash(t, level) {
    play('crash', t, null, 6, level, { pan: .42, panTo: -.17 });
  }
  function drops(t, pitches, level) {
    [0, 3, 6, 10, 12, 14].forEach((step, i) => {
      if (pitches[i]) play('glass', t + step, pitches[i], 4, level * [1, .67, .86, .53, .81, .47][i],
        { pan: [-.5, .4, -.24, .61, -.42, .27][i] });
    });
  }

  function kick(t, vel) {
    play('kick', t, null, 1.3, vel * .66, { duck: { depth: .57, release: .24 } });
  }
  function snare(t, vel) {
    play('snare', t, null, 1.2, vel, { graceOffset: .014 });
    if (vel > .25) play('wood', t, null, .6, vel * .31, { graceOffset: .032 });
  }
  function toms(t, hits) {
    for (const [step, note, vel] of hits) {
      play('skin', t + step, note, 2.8, vel, { pan: (45 - note) * .061 });
    }
  }
  function beat(t, i, full, level) {
    const feet = full
      ? [[0, 6, 8, 11], [0, 3, 8, 10], [0, 6, 9, 14], [0, 3, 8, 11]]
      : [[0, 6, 11], [0, 3, 10, 14], [0, 7, 11], [0, 6, 10]];
    for (const s of feet[i % 4]) kick(t + s, (s % 8 === 0 ? .59 : .43) * level);
    for (const s of full ? [4, 12] : [8]) snare(t + s, level * .43);
    if (i % 2 === 0) snare(t + (full ? 7 : 13), .065 * level);
    for (let s = 0; s < 16; s += 2) {
      const open = s === (i % 2 ? 6 : 14);
      play('hats', t + s, null, open ? 1.6 : .32, level * (open ? .153 : s % 4 ? .114 : .071));
    }
    if (i % 2) {
      play('hats', t + 11, null, .24, level * .061, { pan: .21 });
      play('hats', t + 15, null, .23, level * .082, { pan: .21 });
    }
  }
  function groove(t, i, chords, level) {
    const r = harmony[chords[i]][0];
    const next = harmony[chords[(i + 1) % chords.length]][0];
    const fifth = r + 7;
    const pickup = next < r ? next + 2 : next - 1;
    const figures = [
      [[0,r,5], [6,r,1.4,.8], [9,r+12,1.5,.74], [11,fifth,2.5,.8], [14,pickup,1.6,.63]],
      [[0,r,2.7], [3,r,4,.86], [8,fifth,1.3,.79], [10,r+12,3.5,.81], [15,pickup,.85,.61]],
      [[0,r,5.7], [6,fifth,2.3,.81], [9,r,3.4,.95], [14,r+12,1.4,.69]],
      [[0,r,2.8], [3,fifth,2.4,.72], [6,r+12,4,.82], [11,r,2.6,.9], [14,pickup,1.7,.75]],
    ];
    line('bass', t, figures[i % 4], level);
  }

  // The refrain starts as a single hand. With each return the ends of the
  // phrases change hands, leaving the space after the last D for an answer.
  const call = [
    [0,67,6.4], [8,67,6,.96], [16,74,3.7,1.04,72], [20,72,1.7,.76], [22,74,6],
    [32,74,3,1.03], [36,74,1.6,.84], [38,72,1.4,.71], [40,74,3.2],
    [44,74,1.6,.85], [46,72,1.6,.72], [48,74,3.6], [52,72,1.7,.77],
    [54,74,4,.93], [60,74,7.6,1.06,73],
    [78,67,1.7,.81], [80,72,1.7,.92], [82,74,1.8], [84,72,4,.87], [92,74,9.5,1.09,72],
  ];
  const littleAnswer = [[104,70,2], [107,69,2,.81], [110,67,4,.92], [116,62,5,.77]];
  const signal = [79, 74, 81, 0, 82, 81];
  const reply = [77, 74, 79, 0, 0, 74];

  section('Sounding the depth', 4);
  toll(0, 62, .24);
  play('current', 0, 31, 26, .091);
  drops(4, signal, .107);
  choir(10, 'Eb', .036, 20);
  drops(20, reply, .092);
  toll(32, 67, .18, .33);
  play('current', 32, 36, 13, .109);
  drops(36, [76, 72, 74, 0, 79], .084);
  play('piano', 48, [38, 48, 55, 62], 10, .246, { strum: .056 });
  play('wood', 54, null, .6, .14);
  play('wood', 60, null, .6, .095);
  tide(64, .06);

  section('One voice', 8);
  line('piano', 0, call.map(note => note.slice(0, 4)), .48);
  line('piano', 0, littleAnswer, .373);
  refrain.forEach((chord, i) => {
    const t = 16 * i;
    const [r, a, b] = harmony[chord];
    play('piano', t, [r + 12, a], 13, .29, { strum: .024 });
    play('piano', t + (i % 2 ? 10 : 6), b, 6, .241);
    play('current', t, r, 14, .123);
    if (i >= 2) choir(t, chord, .035);
    if (i === 0 || i === 4) toll(t, 67, .097);
    if (i >= 4) {
      kick(t, .34);
      play('wood', t + 8, null, .65, .14);
      if (i % 2 === 0) kick(t + 11, .216);
    }
  });
  drops(104, [74, 79, 81, 0, 0, 77], .081);
  toms(112, [[10,52,.16], [12,45,.24], [13,45,.106], [14,38,.31]]);
  tide(128, .078);

  section('Undertow', 8);
  const verse = ['Bb', 'F6', 'C9', 'Cm', 'Bb', 'F', 'C9', 'Dsus'];
  verse.forEach((chord, i) => {
    const t = 16 * i;
    const [, a, b, c] = harmony[chord];
    beat(t, i, false, .83);
    groove(t, i, verse, .514);
    play('piano', t + 3, [a,b,c], 2.5, .277, { strum: .009 });
    play('piano', t + (i % 2 ? 10 : 11), [b,c], 4.1, .247, { strum: -.022 });
    if (i % 2) drops(t + 6, [c+12, b+12, a+12], .081);
    if (i >= 4) choir(t, chord, .042);
  });
  line('guitar', 0, [
    [2,62,1.7], [4,65,5.3,1.03,63], [11,67,2.5,.9], [14,60,6,.94],
    [22,62,1.3,.83], [24,65,1.6], [26,62,1.7,.9], [28,58,1.6,.77], [30,62,3],
    [34,60,6.8,.92], [42,55,2.6,.78], [46,58,2], [48,60,8,1.05,58],
    [60,62,1.8,.91], [62,65,2], [64,69,1.9], [66,65,2.8,.86], [70,67,5.8,1.05,65],
    [78,70,2], [80,69,7,.97], [88,65,1.7,.79], [90,62,2,.81], [92,60,4],
    [98,64,1.8,.94], [100,67,4.7,1.03,65], [106,72,3], [110,70,2.4,.83],
    [113,69,4,.9], [118,67,2], [120,62,5,.94],
  ], .338);
  toms(112, [[11,50,.17], [12,45,.26], [14,38,.32], [15,38,.13]]);
  tide(128, .11);

  section('The answering shore', 8);
  splash(0, .161);
  refrain.forEach((chord, i) => {
    const t = i * 16;
    beat(t, i, true, .88);
    groove(t, i, refrain, .526);
    choir(t, chord, .052);
    keys(t, chord, .255, i % 2 === 1);
    if (i % 2 === 0) toll(t, i === 4 ? 67 : 62, .137);
  });
  line('guitar', 0, call, .364);
  line('piano', 0, [[0,67,7], [8,67,6], [28,69,2], [30,70,2], [68,76,3], [72,74,4], [76,72,2]], .386);
  line('guitar', 0, [[104,74,2], [106,77,2], [108,79,6,1.05,77], [116,77,2], [118,74,2], [120,72,5,.91]], .344);
  drops(96, signal, .119);
  drops(112, reply, .107);
  snare(125, .118);
  snare(126, .29);

  // The bass slips down by steps. The old backbeat dissolves into hand
  // drums, then the same three accents migrate up into the glass.
  section('Black water', 8);
  const descent = ['Gm', 'F6', 'Eb', 'Gd', 'Cm', 'Bb', 'Ab', 'D7'];
  descent.forEach((chord, i) => {
    const t = 16 * i;
    const [r, a, b, c] = harmony[chord];
    const low = i === 0 || i === 1 ? r + 12 : r;
    play('bass', t, low, i === 7 ? 7 : 14, .45);
    if (i !== 7) play('current', t, r, 12, .086);
    choir(t, chord, .057, i === 7 ? 8 : 16);
    if (i < 6) {
      kick(t, .48);
      toms(t, [[3,45,.19], [6,38,.31], [9,50,.13], [11,45,.22], [14,38,.18]]);
      if (i % 2) snare(t + 8, .34);
      else play('wood', t + 8, null, .8, .2);
    }
    if (i >= 3) drops(t, [c+12, b+12, a+12, i === 7 ? 0 : b+12], .089);
  });
  line('guitar', 0, [
    [0,55,10,1.02,53], [12,58,3], [16,60,5,.92], [22,57,3,.79], [26,53,5],
    [32,55,11,.97], [44,58,2,.82], [46,60,2], [48,62,10,1.11,60],
    [60,62,3,.74], [64,63,5], [70,67,4.8,1.07,65], [76,63,2], [78,62,6],
    [86,58,2.8,.83], [90,55,4.5], [96,60,10,1.02,58], [108,63,3], [112,62,7],
  ], .313);
  toll(0, 67, .171);
  toll(64, 72, .16, .31);
  toll(96, 68, .166);
  toms(96, [[0,38,.32], [3,45,.26], [6,50,.29], [10,50,.21], [12,45,.31], [14,38,.37]]);
  kick(112, .58);

  section('Held breath', 4);
  // The expected G minor never comes. The piano is alone on Eb major.
  play('piano', 0, [39, 46, 55, 62, 67], 16, .305, { strum: .048 });
  play('piano', 16, [41, 48, 57], 13, .264, { strum: .033 });
  play('piano', 32, [43, 50, 58], 15, .294, { strum: .043 });
  play('piano', 48, [38, 48, 55], 12, .271, { strum: .028 });
  line('piano', 0, [
    [8,67,5,.92], [14,72,1.8,.78], [16,74,4], [20,72,2,.76], [22,74,6],
    [29,77,2,.73], [32,79,6,1.04], [39,74,2,.8], [42,81,6], [48,82,4],
    [52,81,2,.82], [54,79,5,.73], [60,74,4,.71],
  ], .381);
  play('current', 48, 38, 15, .128);
  tide(64, .087);

  section('The ascent', 8);
  // A three-sixteenth pulse across four beats. The left hand repeats every three sixteenths
  // across the bar lines, the right keeps the two-bar signal in sight.
  rising.forEach((chord, i) => {
    const t = 16 * i;
    const [r, a, b, c, d] = harmony[chord];
    play('current', t, r, 14, .133 + .009 * i);
    choir(t, chord, .035 + i * .005);
    for (let s = (3 - t % 3) % 3; s < 16; s += 3) {
      play('piano', t + s, [a,b,c,b][(t+s)/3 % 4], 4.7, .263 + i * .012);
    }
    if (i % 2 === 0) toll(t, c, .133 + i * .008);
    drops(t, [d+12, c+12, b+12, c+12, d+12, c+12], .083 + i * .007);
    if (i >= 2) kick(t, .47);
    if (i >= 3 && i < 7) {
      kick(t + 10, .38);
      snare(t + 8, .29);
      toms(t, [[3,45,.19], [6,38,.32], [14,45,.21]]);
    }
  });
  line('flare', 0, [[62,65,2,.74], [64,67,11,1,65], [76,70,3], [80,74,12,1,72],
    [94,72,2], [96,69,10], [108,67,4], [112,66,8]], .081);
  toms(112, [[0,38,.42], [3,38,.22], [6,45,.28], [8,50,.32], [9,50,.16], [10,45,.28], [11,38,.42]]);
  tide(124, .153);

  // A second melody, first in the clear and later against the refrain.
  const descant = [
    [0,79,8.5,1.09,77], [10,74,1.8,.84], [12,81,6,1.03,79], [19,79,2,.79],
    [22,77,4.5], [28,74,3,.83], [32,70,6,.98,69], [39,74,2,.82], [42,77,5.8],
    [48,79,9.7,1.08,77], [58,77,2,.85], [60,74,3.4,.91],
    [64,76,6.6,1.05,74], [72,79,2.4], [75,81,3,.93], [78,82,6.8,1.06,81],
    [86,81,1.8,.83], [88,79,3.5], [92,75,3.6,.92], [96,74,8.7,1.05,72],
    [106,72,1.9,.79], [108,70,3,.91], [112,69,10,1.05,67],
  ];
  section('Daybreak', 8);
  rising.forEach((chord, i) => {
    const t = i * 16;
    beat(t, i, true, 1);
    groove(t, i, rising, .586);
    keys(t, chord, .286, true);
    choir(t, chord, .058);
    if (i % 2 === 0) toll(t, harmony[chord][3], .196);
    if (i === 0 || i === 4) splash(t, .21);
  });
  line('guitar', 0, descant, .383);
  line('flare', 0, descant.filter(n => n[2] >= 5), .057, -12);
  toms(112, [[9,50,.18], [10,50,.23], [11,45,.16], [14,38,.36], [15,38,.15]]);
  tide(128, .097);

  section('Shout', 8);
  refrain.forEach((chord, i) => {
    const t = i * 16;
    keys(t, chord, .279, i % 2 === 1);
    choir(t, chord, .067);
    if (i === 0) {
      kick(0, .58);
      play('bass', 0, 31, 14, .61);
      toms(0, [[8,38,.35], [11,45,.19], [14,50,.2]]);
    } else {
      beat(t, i, true, .94);
      groove(t, i, refrain, .554);
    }
    if (i % 2 === 0) toll(t, i === 4 ? 67 : 62, .165);
  });
  line('flare', 0, call, .114);
  line('piano', 0, call.map(n => n.slice(0,4)), .439);
  line('guitar', 0, [
    [25,62,2], [28,65,2.7], [30,67,5,.97,65], [65,67,4], [70,70,2.4], [73,72,4,1,70],
    [96,55,4], [102,58,2,.8], [104,62,4], [108,65,2], [110,67,6,1.03,65],
    [116,69,2.8], [119,72,2,.89], [121,74,6,1.05,72],
  ], .33);
  drops(96, signal, .097);
  drops(112, reply, .101);
  tide(128, .127);

  section('All the bells', 8);
  const last = ['Eb', 'F6', 'Gm', 'Bb', 'C9', 'Eb', 'Gd', 'Dsus'];
  last.forEach((chord, i) => {
    const t = i * 16;
    if (i < 7) {
      beat(t, i, true, 1.02);
      groove(t, i, last, .586);
    } else {
      kick(t, .56);
      play('bass', t, 38, 8, .551);
      toms(t, [[0,38,.41], [3,45,.31], [6,50,.36]]);
    }
    keys(t, chord, .294, false);
    choir(t, chord, .067, i === 7 ? 9 : 16);
    toll(t, harmony[chord][3], .167, i % 2 ? .52 : -.52);
    if (i === 0 || i === 4) splash(t, .19);
  });
  line('guitar', 0, descant, .354);
  line('piano', 0, call.map(n => n.slice(0,4)), .467);
  line('flare', 0, call, .095);
  line('piano', 0, littleAnswer, .358);
  drops(96, [79,74,81], .115);

  section('Afterimage', 4);
  // Let the B natural shine through once. The returning bell has no
  // third left in its tail, so it can fall straight back into minor.
  toll(0, 67, .248);
  kick(0, .43);
  choir(0, 'G', .056, 26);
  play('piano', 0, [43,50,59,62,67], 26, .356, { strum: .031 });
  play('current', 0, 31, 25, .16);
  line('guitar', 0, [[0,79,12,1,77]], .247);
  drops(12, [81,74,79,0,0,74], .085);
  play('piano', 32, [43,50,57,62], 18, .281, { strum: .057 });
  toll(32, 74, .122, .3);
  play('glass', 44, 79, 4, .074, { pan: -.44 });
  play('glass', 47, 74, 4, .051, { pan: .36 });

  rootScope.AudioEngine.registerSong({
    id: 'shout-drowned-bells',
    title: 'Shout (Drowned Bells)',
    keyLabel: 'G minor',
    description: 'A piano calls across the water. Bronze bells, broken beats and a climbing guitar answer. An original reinterpretation by Astra 6.3.',
    metrics: { engineHash: 'b8962171', songHash: '78c46104', integratedLufs: -14.1, maxMomentaryLufs: -9.8, bandPower: [[85, 76, 10], [76, 68, 12], [85, 77, 0], [64, 75, 40], [87, 87, 25], [86, 87, 33], [86, 90, 35], [85, 90, 36], [91, 82, 23], [88, 89, 36], [92, 84, 26], [90, 80, 46], [94, 92, 69], [97, 91, 67], [95, 88, 68], [94, 90, 67], [95, 92, 67], [96, 92, 67], [95, 91, 66], [95, 91, 68], [98, 94, 74], [98, 92, 74], [96, 94, 74], [98, 93, 73], [97, 91, 74], [97, 94, 74], [98, 92, 73], [97, 92, 76], [92, 86, 34], [92, 87, 64], [93, 84, 34], [92, 86, 65], [93, 90, 41], [91, 87, 65], [92, 87, 37], [88, 83, 30], [68, 82, 17], [64, 84, 26], [64, 85, 30], [88, 83, 48], [88, 81, 14], [88, 82, 11], [94, 82, 19], [96, 83, 61], [96, 86, 61], [97, 87, 60], [99, 88, 62], [98, 88, 58], [98, 93, 77], [100, 92, 74], [100, 93, 75], [99, 93, 74], [99, 96, 76], [98, 94, 74], [98, 94, 74], [100, 91, 74], [92, 91, 31], [98, 95, 74], [97, 93, 75], [99, 92, 73], [99, 94, 74], [99, 93, 73], [99, 96, 72], [98, 94, 74], [99, 96, 77], [100, 95, 74], [98, 97, 75], [99, 97, 76], [100, 95, 77], [99, 97, 75], [98, 94, 74], [92, 89, 38], [97, 92, 33], [86, 70, 0], [66, 79, 8], [33, 48, 0]] },
    reverbSend: .48,
    delaySend: .29,
    instruments,
    score: { bpm: 107, swing: .055, jitterSeconds: .003, patterns, sections },
  });
}(typeof window !== 'undefined' ? window : globalThis));

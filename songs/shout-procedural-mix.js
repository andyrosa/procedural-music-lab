(function (rootScope) {
  'use strict';

  // Frequencies in Hz, relative amplitudes and decay times in seconds.
  // The closely spaced modes produce beating as the metal rings.
  function struck(pan, level, contact, modes) {
    return {
      pan, busGain: level,
      source: {
        type: 'modal', startHz: 1000,
        modes: modes.map(([hz, gain, decay]) => ({ ratio: hz / 1000, gain, decay })),
        exciterMix: contact, exciterSec: .012, exciterBright: .68,
      },
      env: { attack: .001, holdRatio: .92, sustainRatio: 1, release: .055 },
    };
  }

  const introInstruments = {
    shaker: {
      pan: -.41, busGain: .29,
      source: { type: 'noise' },
      chain: [
        { type: 'filter', filterType: 'highpass', freq: 6400, qFactor: -2 },
        { type: 'filter', filterType: 'peaking', freq: 10700, qFactor: 2.3, gainDb: 3 },
        { type: 'filter', filterType: 'lowpass', freq: 14100, qFactor: -2 },
      ],
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 6000, qFactor: .65 },
        gain: .29, endGain: .014, decay: .061 },
      env: { attack: .009, holdRatio: .18, sustainRatio: .31, release: .25 },
    },
    triangle: struck(.35, .282, .26, [
      [2046,.047,.24], [3885,.38,.139], [3889,.054,.20],
      [6715,.245,.315], [6720,-.066,.23], [8385,.19,.36],
      [10705,.18,.135], [10722,.048,.04], [11720,.035,.08],
      [13695,.032,.10], [14715,.077,.13],
    ]),
    shortTriangle: struck(.35, .279, .24, [
      [2046,.052,.14], [3885,.40,.124], [3889,.054,.16],
      [6714,.32,.15], [6718,-.11,.18], [8383,.24,.14],
      [10703,.22,.11], [10720,.055,.05], [11718,.033,.09],
      [13697,.034,.12], [14718,.086,.15],
    ]),
    mutedTriangle: struck(.32, .295, .32, [
      [2046,.04,.055], [3884,.43,.072], [6714,.31,.083],
      [8383,.35,.048], [10707,.31,.052], [10832,.13,.024],
      [14711,.18,.041],
    ]),
    highBell: struck(.30, .307, .16, [
      [448,.044,.095], [1177,.067,.033], [1597,.17,.163],
      [1836,.079,.063], [3032,.62,.175], [3029,.075,.20],
      [5241,.076,.152], [6534,.078,.09], [8003,.054,.073],
      [8043,.137,.031], [8341,.29,.052], [8402,.083,.044],
      [9958,.082,.051], [10686,.044,.052],
    ]),
    lowBell: struck(-.14, .45, .24, [
      [560,.313,.33], [557,.084,.058], [975,.098,.053],
      [1505,.072,.092], [2674,.13,.12], [2746,.14,.14],
      [4230,.328,.139], [4236,.22,.05], [5677,.091,.055],
      [6156,.125,.032], [6501,.204,.147], [6513,.119,.057],
      [7098,.067,.083], [7971,.057,.053],
    ]),
  };

  // Percussion transcription at 12,252 ticks per quarter note. Keep the note-offs
  // and the differences between strong and returning strokes.
  const events = [];
  function hit(inst, at, velocity, ticks) {
    events.push({ inst, at, vel: inst === 'shaker' ? (velocity / 127) ** 1.18 : velocity / 127, dur: ticks / 3063 });
  }
  [
    111,59,112,60,111,57,112,54,112,60,108,54,112,59,107,58,
    108,58,113,60,108,54,108,54,117,61,116,60,103,59,109,54,
  ].forEach((velocity, at) => hit('shaker', at, velocity, 2971));
  [
    [0,79,3063], [3,76,5636], [6,80,5850], [10,73,5636], [13,75,5636],
    [16,80,3063], [19,73,5636], [22,80,5850], [26,80,3063], [29,82,3063],
  ].forEach(([at,v,ticks]) => hit(v < 77 ? 'shortTriangle' : 'triangle', at, v, ticks));
  [
    [1,51], [5,55], [9,55], [12,55], [15,57],
    [17,54], [20,58], [25,56], [27,58], [30,56],
  ].forEach(([at,v]) => hit('mutedTriangle', at, v, 2971));
  hit('highBell', 24, 118, 3017);
  hit('highBell', 25, 117, 3017);
  hit('highBell', 26, 121, 10292);
  hit('lowBell', 27, 102, 3032);
  hit('lowBell', 28, 105, 12099);

  const filter = (filterType, freq, qFactor, gainDb) => ({ type: 'filter', filterType, freq, qFactor, gainDb });
  const env = (attack, holdRatio, release, sustainRatio = 1) => ({ attack, holdRatio, release, sustainRatio });
  function ringing(modes, contact, pan) {
    return {
      pan, source: {
        type: 'modal', startHz: 1000, exciterMix: contact, exciterSec: .009, exciterBright: .61,
        modes: modes.map(([hz, gain, decay]) => ({ ratio: hz / 1000, gain, decay })),
      },
      env: env(.001, .85, .065),
    };
  }
  const instruments = {
    ...introInstruments,
    kick: {
      source: { type: 'osc', wave: 'sine', startHz: 146, endHz: 49, pitchDecay: .041 },
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 2350, qFactor: 1.1 },
        gain: .54, endGain: .003, decay: .065 },
      bus: 'dry', env: env(.004, .60, .046, .78),
    },
    kickSkin: ringing([
      [132,.45,.026], [197,.23,.065], [334,.12,.041],
      [514,.09,.027], [926,.056,.031], [1820,.053,.033],
    ], .42, -.06),
    snare: {
      source: { type: 'noise' }, pan: .04,
      chain: [filter('highpass', 590, -1), filter('lowpass', 4900, -3),
        filter('peaking', 2110, 2.35, 4), filter('peaking', 3520, 4, 2)],
      env: env(.001, .67, .099, .84),
    },
    shell: ringing([
      [202,.33,.108], [213,.18,.058], [343,.16,.055], [503,.28,.092],
      [657,.17,.081], [778,.31,.15], [791,.17,.119], [921,.23,.097],
      [1092,.21,.079], [1562,.125,.08], [2080,.23,.064], [2219,.15,.093],
    ], .26, -.07),
    room: {
      source: { type: 'noise' }, pan: -.23,
      chain: [filter('bandpass', 1730, .62), filter('peaking', 825, 2.6, 6)],
      env: env(.032, .40, .16, .88),
    },
    lowRoom: ringing([[107,.55,.135],[118,.40,.124],[226,.14,.06],[333,.10,.077]], .018, .08),
    hat: {
      ...ringing([
        [2405,.09,.024], [3202,.12,.042], [3450,.17,.05], [4335,.20,.049],
        [4831,.28,.056], [5110,.22,.052], [6173,.38,.056],
        [6192,.09,.043], [7498,.16,.049], [8475,.10,.035],
      ], .44, -.16),
      layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 6250, qFactor: .85 },
        gain: .91, endGain: .045, decay: .126 },
    },
  };

  const kit = [];
  function drum(inst, at, vel, durSec, graceOffset = 0) {
    kit.push({ inst, at, vel, durSec, graceOffset });
  }
  for (const step of [0,2,6,8]) {
    drum('kick', step, .188, .124);
    drum('kickSkin', step, .255, .125);
  }
  for (const step of [4,12]) {
    drum('snare', step, .455, .201);
    drum('shell', step, .45, .243);
    drum('room', step, .245, .194, .031);
    drum('room', step + 1, .247, .104, .002);
    drum('lowRoom', step + 1, .213, .199);
  }
  for (const step of [2,6,10,14]) drum('hat', step, .176, .097, .002);

  // Sustained, slightly out-of-tune oscillators create a slow beating bass.
  // Each root has a different balance between the octave and upper partials.
  const spectra = {
    G:  [0,.045,.82,.23,.52,.12,.26,.12,.18,.06,.47,.04,.27,.04,.095,.13,.08],
    Eb: [0,.042,.78,.28,.61,.56,.26,.17,.18,.06,.23,.04,.15,.05,.07,.13,.056],
    C:  [0,.038,.81,.29,.29,.53,.34,.09,.24,.06,.31,.06,.17,.03,.07,.085,.04],
  };
  for (const key of Object.keys(spectra)) {
    instruments['bass' + key] = {
      bus: 'dry', source: { type: 'periodic', harmonics: spectra[key], detuneCents: [-8] },
      env: env(.019,.995,.27), chain: [filter('lowpass', 1220, -3)],
    };
  }
  instruments.reed = {
    pan: -.46,
    source: { type: 'periodic', harmonics: [0,.77,.71,-.31,.22,.25,.25,.12,-.071,.064,.07,.04,.05],
      detuneCents: [-15,-3], mainMix: .56 },
    env: env(.092,.988,.31),
    vib: { rate: .86, depthRatio: .0031, ramp: .57 },
    chain: [filter('lowpass', 1390, -1), filter('peaking', 487, 2.8, 2)],
  };
  instruments.glass = {
    pan: .43,
    source: { type: 'periodic', harmonics: [0,.7,.32,.15,-.12,.08,.04,-.04,.03], detuneCents: [-10, -3], mainMix: .54 },
    env: env(.28,.986,.43),
    vib: { rate: .57, depthRatio: .0027, ramp: .71 },
    chain: [filter('lowpass', 1660, -2)],
  };
  const chords = [];
  function sustain(inst, at, note, vel, dur) {
    chords.push({ inst, at, note, vel, dur });
  }
  // The G carries over the eight-bar boundary. The most prominent overtone
  // moves from the fifth harmonic to its octave during the second pass.
  const fifthHarmonic = 12 * Math.log2(5);
  const phrases = [
    [0, 'G', 31, 32, 12, .055],
    [32, 'Eb', 27, 32, 0, .084],
    [64, 'C', 24, 32, 0, .068],
    [96, 'G', 31, 64, 12, .057],
    [160, 'Eb', 27, 32, 12, .069],
    [192, 'C', 24, 32, 0, .068],
    [224, 'G', 31, 32, 12, .055],
  ];
  for (const [at, key, root, steps, octave, level] of phrases) {
    sustain('bass' + key, at, root, .154, steps);
    sustain('reed', at, root + 12, .103, steps);
    sustain('glass', at, root + fifthHarmonic + octave, level, steps);
    sustain('glass', at, root + 19, .029, steps);
  }
  sustain('glass', 96, 74, .037, 32);
  sustain('glass', 128, 74, .052, 32);
  sustain('glass', 224, 74, .041, 32);

  // The verse bass has a bright octave and a short low pulse just after
  // the first backbeat. Keep the kick on the same four hits as the chorus.
  instruments.pulseBass = {
    bus: 'dry',
    source: { type: 'periodic', detuneCents: [-8],
      harmonics: [0,.36,.80,.65,.46,.22,.34,.07,.09,.055,.085,.04,.045] },
    env: env(.005,.44,.19,.70),
    chain: [filter('lowpass', 1140, -2)],
    layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1640, qFactor: .8 },
      gain: .19, endGain: .001, decay: .042 },
  };
  instruments.octave = {
    bus: 'dry',
    source: { type: 'periodic', detuneCents: [-10,-3], mainMix: .64,
      harmonics: [0,.88,.39,.32,.045,.13,.048,.035] },
    env: env(.026,.86,.22,.89),
    chain: [filter('lowpass', 880, -1)],
  };
  instruments.strings = {
    pan: -.38,
    source: { type: 'periodic', detuneCents: [-14,1], mainMix: .52,
      harmonics: [0,.72,.31,.19,-.13,.09,.06,-.042,.025,.02] },
    env: env(.17,.91,.45,.79),
    vib: { rate: 4.1, depthRatio: .0019, ramp: .35 },
    chain: [filter('lowpass', 1950, -2)],
  };
  instruments.keys = {
    pan: .34,
    source: { type: 'fm', modRatio: 2.006, modIndexPeak: .75, modDecay: .094 },
    env: env(.007,.49,.23,.73),
    layer: { type: 'tone', wave: 'sine', startHz: 2070, endHz: 1060, gain: .08, decay: .031 },
    chain: [filter('lowpass', 3100, -2)],
  };

  const verse = [];
  function play(inst, at, note, vel, dur, graceOffset = 0) {
    verse.push({ inst, at, note, vel, dur, graceOffset });
  }
  for (let bar = 0; bar < 8; bar++) {
    const start = bar * 16;
    const onBb = bar % 4 < 2;
    const root = onBb ? 34 : 36;
    const secondBar = bar % 2 === 1;
    const turnaround = bar === 7;
    const body = onBb ? .115 : .085;
    play('octave', start, root + 12, body, 10.9);
    play('octave', start + 11, root + 12, body * .66, turnaround ? 3 : 4.85);
    for (const [offset, level, length] of [
      [0,.113,1.5], [2,.084,1.3], [5,.139,.9], [6,.076,1.1], [8,.129,2.6],
    ]) {
      play('pulseBass', start + offset, root, level, length);
    }

    // Two-bar changes, with the common G and D ringing above both roots.
    if (!secondBar) {
      const held = onBb ? [[53,.079],[58,.043],[62,.067],[65,.074]]
                        : [[55,.051],[60,.060],[64,.060],[67,.055]];
      for (const [note, level] of held) {
        play('strings', start, note, level, bar === 6 ? 30.5 : 32);
      }
      play('glass', start, onBb ? 65 : 64, .061, 15.9);
      play('glass', start + 16, onBb ? 70 : 76, .045, bar === 6 ? 14 : 15.8);
      if (bar >= 4) play('glass', start, 74, .039, bar === 6 ? 30 : 31.8);
    }

    // The offbeat G answers short upper-register chords.
    for (const offset of [2,6,10,14]) {
      play('keys', start + offset, 67, offset === 2 ? .083 : .067, 1.72, .011);
    }
    const upper = [
      [0,65,.058,1.8], [4,72,.082,1.86], [6,74,.074,3.75],
      [8,65,.046,1.8], [12,secondBar && onBb ? 70 : 74,.055,1.95],
    ];
    for (const [offset, note, level, dur] of upper) {
      play('keys', start + offset, note, level, dur);
    }
    if (secondBar) {
      play('keys', start + 14, onBb ? 70 : 65, turnaround ? .023 : .036, 1.4);
    }
  }

  const percussion = events.map(event => ({
    ...event, vel: event.vel * (event.inst === 'shaker' ? .66 : .83),
  }));

  // The second half uses the same two-bar bell pattern throughout.
  instruments.lead = { preset: 'electric-lead-direct', busGain: .675 };
  instruments.brass = {
    // One soft horn. Let the second harmonic carry the figure above the chords.
    pan: -.16, bus: 'wet',
    source: { type: 'periodic', harmonics: [0,.76,.91,.41,.19,.082,.042,.021,.008] },
    layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1460, qFactor: .85 },
      gain: .18, endGain: .016, decay: .108 },
    vib: { rate: 5.08, depthRatio: .0024, ramp: .54 },
    env: env(.046,.84,.19,.82),
    chain: [filter('highpass', 125, -2), filter('lowpass', 2150, -3)],
  };
  instruments.chime = {
    pan: -.31, bus: 'delay',
    source: { type: 'fm', modRatio: 2.994, modIndexPeak: 1.32, modDecay: .155 },
    env: env(.003,.24,.42,.81),
    chain: [filter('highpass', 290, -2), filter('lowpass', 3750, -2)],
  };
  // Split resonances of the metallic answering hits in the breakdown.
  instruments.tubes = {
    source: { type: 'modal', exciterMix: .22, exciterSec: .007, exciterBright: .78,
      modes: [
        { ratio: .512, gain: .16, decay: .081 },
        { ratio: 1.022, gain: .43, decay: .116 },
        { ratio: 1.102, gain: .19, decay: .067 },
        { ratio: 1.181, gain: .26, decay: .09 },
        { ratio: 1.652, gain: .10, decay: .05 },
      ] },
    env: env(.002,.84,.081), pan: -.32, bus: 'delay',
  };
  instruments.tom = {
    source: { type: 'osc', wave: 'sine', pitchStartMult: 1.43, pitchDecay: .043,
      bodyWave: 'sine', bodyRatio: 1.59, bodyMix: .32 },
    layer: { type: 'noise', filter: { filterType: 'bandpass', freq: 1660, qFactor: 1.4 },
      gain: .63, endGain: .002, decay: .058 },
    env: env(.002,.18,.315,.76),
  };
  instruments.crash = {
    source: { type: 'metal', ratios: [2,2.717,3.12,4.113,5.33,6.91,7.42,8.52,10.44],
      multiplier: 418, clusterGain: .094 },
    layer: { type: 'noise', filter: { filterType: 'highpass', freq: 4960, qFactor: -1 },
      gain: .82, endGain: .064, decay: .95 },
    chain: [filter('highpass', 3190, -1), filter('lowpass', 13300, -2)],
    pan: .42, env: env(.004,.047,1.59,.9),
  };

  // Eight-bar backing for each return to G. Shorter low notes leave
  // a pocket after beat three for the tune and the two bells.
  const backing = [];
  const pads = [];
  const hook = [];
  const solo = [];
  const breakdown = [];
  const finale = [];
  function add(track, inst, at, note, dur, vel, extra) {
    track.push({ inst, at, note, dur, vel, ...extra });
  }
  const changes = [
    [31, [55,58,62,65], 67],
    [27, [51,58,63,67], 70],
    [24, [48,55,60,64], 67],
    [31, [50,55,58,62], 67],
  ];
  changes.forEach(([root, voicing, top], index) => {
    const at = index * 32;
    const bass = root + 12;
    for (const bar of [at, at + 16]) {
      const last = bar === 112;
      add(backing, 'octave', bar, bass, 10.9, .104);
      for (const [step, length, level] of [[0,1.74,.103],[2,2.45,.077],[6,1.7,.094],[8,2.8,.115]]) {
        add(backing, 'pulseBass', bar + step, bass, length, level);
      }
      add(backing, 'reed', bar, bass, last ? 10.6 : 14.8, .067);
      if (!last) add(backing, 'pulseBass', bar + 14, bass + 7, 1.15, .045);
      for (const step of [2,6,10,14]) {
        if (!last || step < 12) add(pads, 'keys', bar + step, 67, 1.65, step === 2 ? .061 : .048, { graceOffset: .012 });
      }
    }
    voicing.forEach((pitch, i) => {
      add(pads, 'strings', at, pitch, index === 3 ? 27.4 : 31.7, .049 + i * .004,
        { graceOffset: i * .009 });
    });
    add(pads, 'glass', at, top, index === 3 ? 27.3 : 31.4, .041);
    add(pads, 'glass', at, 74, index === 3 ? 27 : 31.5, .031);
    // A higher answer in the final chorus, with a rest on the last backbeat.
    add(finale, 'strings', at, top + 12, 14.7, .034);
    add(finale, 'chime', at + 6, 74, 2.6, .052);
    add(finale, 'chime', at + 10, top + 12, 2.5, .047);
    add(finale, 'glass', at + 16, top + 7, index === 3 ? 10 : 15, .044);
  });

  // Keep the sustained glass notes independent of the horn phrasing.
  for (const [at, note, dur] of [[0,55,5.2],[8,55,5.6],[22,62,5.4],[54,62,4.7],
    [64,55,8.2],[86,55,4.5],[96,55,9.6]]) {
    add(hook, 'glass', at, note, dur, .071);
  }

  // The F-G-C-D figure in the later choruses, voiced an octave down.
  // Leave the answering bars open for the glass and the final guitar fills.
  const hornPhrases = [
    [[0,53,1.61,.062],[2,55,1.84,.085],[4,60,1.97,.077],[6,62,5.45,.104,-.18,.092]],
    [[4,58,1.78,.068],[6,53,2.82,.057]],
    [[0,53,1.59,.064],[2,55,1.95,.081],[4,60,2.21,.077],[7,62,4.18,.093,-.11,.079]],
    [[8,62,2.91,.073],[12,60,1.83,.066],[14,58,1.64,.057]],
    [[0,53,1.76,.061],[2,55,1.86,.084],[4,60,1.98,.079],[6,62,5.74,.107,-.22,.118],
      [12,58,1.84,.079],[14,55,2.93,.069]],
    [],
    [[0,53,1.73,.060],[2,55,1.91,.081],[4,60,1.78,.075],[6,62,6.87,.096,-.14,.096]],
    [],
  ];
  for (const [bar, notes] of hornPhrases.entries()) {
    for (const [step, note, dur, vel, scoop = 0, bendSec] of notes) {
      const bend = scoop ? { bendTo: note, bendSec } : {};
      add(hook, 'brass', bar * 16 + step, note + scoop, dur, vel,
        { ...bend, graceOffset: step === 0 ? .021 : step === 4 ? .006 : .014 });
    }
  }

  // A two-bar figure from the quieter passage around 3:02. The first
  // bar hangs on G and the second answers with a moving bass.
  for (let repeat = 0; repeat < 4; repeat++) {
    const base = repeat * 32;
    for (const [at, note, dur] of [
      [0,43,2.1], [7,38,2.65], [10,43,3.75],
      [19,38,1.84], [21,41,1.78], [23,43,2.84], [26,38,.81], [27,36,.84], [28,41,1.15], [29,43,2.35],
    ]) {
      if (repeat === 3 && at >= 26) continue;
      add(breakdown, 'pulseBass', base + at, note, dur, .124);
      add(breakdown, 'octave', base + at, note, dur, .078);
    }
    for (const [at, note, dur, vel] of [
      [0,74,1,.116], [1,72,.92,.094], [2,74,1.05,.112], [3,67,11.2,.138],
      [15,70,.94,.083], [16,72,2.6,.105], [20,72,2.64,.093], [23,70,.83,.081],
      [24,72,.89,.095], [25,74,.97,.116], [26,70,1.96,.107], [29,67,.93,.08], [30,70,1.62,.084],
    ]) {
      add(breakdown, 'keys', base + at, note, dur, vel);
    }
    for (const [at, note] of [[0,87],[7,82],[8,85],[9,82],[10,87],[18,80],[19,82],[21,85],[23,87],[26,82],[28,85],[29,87]]) {
      add(breakdown, 'tubes', base + at, note, 1.42, at % 2 ? .096 : .114, { graceOffset: .017 });
    }
    if (repeat >= 2) {
      add(breakdown, 'glass', base + 3, 79, 8.1, .057);
      add(breakdown, 'glass', base + 23, 72, 7.5, .062);
      add(breakdown, 'strings', base + 16, 62, 14.3, .049);
    }
  }

  // The solo follows the first eight bars of the guitar break (4:40).
  // Step, picked pitch, length, velocity, bend target, seconds and vibrato in cents.
  // The high Ds settle quickly. Save the wider hand movement for the last G.
  const leadBars = [
    [[0,65,.92,.27],[1,65,1,.31],[2,67,1.78,.34],[4,72,1.89,.32],
      [6,72,7.9,.37,74.25,.028,6],[14,65,1.85,.28]],
    [[0,65,1.65,.28],[2,67,1.84,.32],[4,69,4.53,.34,70.16,.063,4],
      [9,67,1.79,.28],[11,69.8,4.69,.34,70.12,.084,6]],
    [[0,76,6.77,.353,76.97,.033,5],[7,75,.95,.29],[8,74,6.87,.388,73.89,.105,4],[15,72,.95,.3]],
    [[0,70,7.55,.354,70.15,.065,5],[8,65,3.91,.323,65.15,.079,3],[12,72,1.07,.264],
      [13,65,1.91,.29],[15,67,.93,.31]],
    [[0,65,1.8,.29],[2,67,1.71,.32],[4,72,1.94,.344],[6,72,6.15,.387,74.28,.022,5],
      [13,70,1.08,.324],[14,67,1.81,.304]],
    [[0,65,1.78,.283],[2,67,1.85,.312],[4,72,1.95,.333],[6,72,5.9,.367,74.35,.031,13],
      [12,70,1.75,.332],[14,67,1.92,.303]],
    [[0,65,1.8,.302],[2,67,1.8,.307],[4,74,1.86,.344],[6,67,1.76,.311],
      [8,74,1.83,.353],[10,67,1.82,.318],[12,74,1.76,.358],[14,67,1.76,.307]],
    [[0,77,15.61,.53,79.09,.084,17]],
  ];
  leadBars.forEach((bar, i) => {
    for (const [at, note, dur, vel, bendTo, bendSec, vibratoCents] of bar) {
      const pitch = bendTo === undefined ? {} : { bendTo, bendSec, vibratoCents };
      add(solo, 'lead', i * 16 + at, note, dur, vel, { ...pitch, graceOffset: at % 4 && !bendTo ? .009 : 0 });
    }
  });
  for (const [at, note, dur, vel] of [[25,70,1.8,.20],[27,72,1.84,.21],[29,74,2.65,.24],
    [58,77,2.4,.22],[61,74,2.75,.245],[74,67,3.65,.21],[106,70,1.8,.20],
    [108,72,1.75,.21],[110,74,1.84,.23],[112,77,3.9,.26],[116,74,2.8,.248],[119,67,4.15,.246]]) {
    add(finale, 'lead', at, note, dur, vel);
  }

  function rhythm(section) {
    const part = [];
    const sparse = section === 'break';
    for (let bar = 0; bar < 8; bar++) {
      const last = bar === 7;
      const roll = last && (section === 'solo' || sparse);
      const end = last && section === 'final';
      for (const e of kit) {
        if ((end && e.at >= 10) || (roll && e.at >= 12)) continue;
        if (sparse && e.inst === 'hat' && bar < 4) continue;
        const level = sparse ? .66 : section === 'solo' ? .92 : 1;
        part.push({ ...e, at: bar * 16 + e.at, vel: e.vel * level });
      }
      if (roll) {
        [52,50,47,43].forEach((note, i) => {
          add(part, 'tom', 124 + i, note, 1.36, .176 + i * .012, { pan: .4 - i * .26 });
        });
      }
      if (!sparse && (bar === 0 || (bar === 4 && section === 'final'))) {
        part.push({ inst: 'crash', at: 16 * bar, durSec: .87, vel: section === 'final' ? .124 : .092 });
      }
    }
    return { bars: 8, events: part };
  }
  rootScope.AudioEngine.registerSong({
    id: 'shout-procedural-mix', title: 'Shout (Procedural Mix)', keyLabel: 'G minor',
    description: 'A percussion opening, syncopated bass and bright keys lead into a stripped-back synth break and a clean electric guitar solo.',
    metrics: { engineHash: 'c0866413', songHash: 'df5a76a6', integratedLufs: -12.2, maxMomentaryLufs: -9.2, spectrum: [55, 75, 80, 92, 100, 100, 97, 98, 91, 83, 87, 76, 80, 79, 75, 72, 65, 60, 58, 56, 56, 52, 56, 52, 43, 45, 39, 37, 31, 21, 0] },
    reverbSend: .36,
    delaySend: .26,
    instruments,
    score: {
      bpm: 98,
      patterns: {
        intro: { bars: 2, events },
        percussion: { bars: 2, events: percussion },
        kit: { bars: 1, events: kit },
        harmony: { bars: 16, events: chords },
        verse: { bars: 8, events: verse },
        backing: { bars: 8, events: backing },
        pads: { bars: 8, events: pads },
        hook: { bars: 8, events: hook },
        breakdown: { bars: 8, events: breakdown },
        solo: { bars: 8, events: solo },
        finale: { bars: 8, events: finale },
        chorusKit: rhythm('chorus'),
        breakKit: rhythm('break'),
        soloKit: rhythm('solo'),
        finalKit: rhythm('final'),
      },
      sections: [
        { name: 'Intro', bars: 4, tracks: ['intro'] },
        { name: 'Chorus', bars: 16, tracks: ['percussion', 'kit', 'harmony'] },
        { name: 'verseA', bars: 8, tracks: ['percussion', 'kit', 'verse'] },
        { name: 'Chorus 2', bars: 8, tracks: ['percussion', 'chorusKit', 'backing', 'pads', 'hook'] },
        { name: 'Breakdown', bars: 8, tracks: ['percussion', 'breakKit', 'breakdown'] },
        { name: 'Guitar solo', bars: 8, tracks: ['percussion', 'soloKit', 'backing', 'pads', 'solo'] },
        { name: 'Final chorus', bars: 8, tracks: ['percussion', 'finalKit', 'backing', 'pads', 'hook', 'finale'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

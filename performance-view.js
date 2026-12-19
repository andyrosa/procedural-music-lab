(function (rootScope) {
  'use strict';

  // World units are meters: x grows to the audience's right, y grows up, z grows toward the audience.
  // A performer's local frame stands at its feet facing local +z, so its right hand is at local -x.
  // Every pose is computed from the song position alone, so that seek, pause, tempo changes, and loops
  // need no animation state to repair.

  const STEPS_PER_BEAT = 4;
  const STEPS_PER_BAR = 16;
  const FULL_TURN = Math.PI * 2;

  const COLOR_BACKDROP_TOP = '#0b0f16';
  const COLOR_BACKDROP_BOTTOM = '#1c2637';
  const COLOR_FLOOR = '#202a3b';
  const COLOR_FLOOR_LINE = '#2c3950';
  const COLOR_RISER_TOP = '#33425c';
  const COLOR_RISER_SIDE = '#263248';
  const COLOR_OUTLINE = '#101621';
  const COLOR_METAL = '#8b97ab';
  const COLOR_CYMBAL = '#d9a93a';
  const COLOR_DRUM_HEAD = '#dfe5ee';
  const COLOR_WOOD = '#a06a3c';
  const COLOR_STICK = '#e3b778';
  const COLOR_DARK_PART = '#3a4150';
  const COLOR_WHITE_KEYS = '#f4f4f0';
  const COLOR_BLACK_KEY = '#15181e';
  const COLOR_HIT_FLASH = '#ffffff';
  const COLOR_HAIR_EDGE = '#75839b';
  const BLACK_LOOK = { skin: '#97603d', hair: '#2b2226' };
  const OTHER_LOOK = { skin: '#f2d0b3', hair: '#7a4b2a' };
  const BEARD = 'beard';
  const MUSTACHE = 'mustache';
  const CLEAN_SHAVEN = 'clean-shaven';
  const BLACK_CHANCE = 0.5;
  const WOMAN_CHANCE = 0.5;
  const BIG_HAIR_CHANCE = 1 / 3;
  // Men only; the rest of the men are clean-shaven.
  const BEARD_CHANCE = 1 / 3;
  const MUSTACHE_CHANCE = 1 / 3;
  const PERFORMER_COLORS = [
    '#4aa3ff', '#ff8a65', '#4cd97b', '#f0b44c', '#c58bff', '#ff6f9f', '#3fd0c9', '#b7d84b', '#f27de0', '#9fb4ff',
  ];

  const LIMB_WIDTH = 0.05;
  const OUTLINE_EXTRA_WIDTH = 0.03;
  const SOLID_OUTLINE_WIDTH = 0.02;
  const HAIR_EDGE_WIDTH = 0.006;
  const HEAD_RADIUS = 0.125;
  const UPPER_ARM = 0.31;
  const FOREARM = 0.31;
  const THIGH = 0.47;
  const SHIN = 0.47;
  const TOE_LENGTH = 0.13;
  const TORSO = 0.5;
  const SHOULDER_HALF_WIDTH = 0.17;
  const STANDING_HIP_Y = 0.93;
  const SEATED_HIP_Y = 0.55;
  const GRAND_CASE_FRONT_Z = 0.46;
  const STICK_LENGTH = 0.34;
  // Hands that play a horizontal surface are above it, so they sort in front of it although it is nearer to the audience.
  const ARM_BIAS_OVER_SURFACE = 0.4;
  // Sorts a body part directly in front of the items that it must cover, in meters.
  const PART_SORT_STEP = 0.001;
  // The raised horn meets the face at the mouth and slopes down, and the hands hold it far enough from the mouth to
  // stay under the chin, because the head is drawn in front of the arms and hides hands that are level with the face.
  const HORN_RAISED_MOUTHPIECE = [0, 1.53, 0.2];
  const HORN_RAISED_SLOPE = -0.2;
  const HORN_GRIP_DISTANCE = 0.3;
  const STRUM_HALF_TRAVEL = 0.08;
  const STRUM_HALF_SECONDS = 0.08;

  const RISER_HEIGHT = 0.4;
  const FLOOR_MARGIN = 1.2;
  const CAMERA_FOV = 40 * Math.PI / 180;
  const CAMERA_FRAME_MARGIN = 1.06;
  const CAMERA_NEAR = 0.15;
  const GHOST_ALPHA = 0.12;
  const CAMERA_MOVE_SECONDS = 0.7;
  const ORBIT_RADIANS_PER_SECOND = 0.22;
  const DIRECTOR_SHOT_STEPS = 2 * STEPS_PER_BAR;
  const MAX_PIXEL_RATIO = 2;

  const REST_GAP_SECONDS = 1.2;
  const HIT_FLASH_SECONDS = 0.12;
  const BLACK_PITCH_CLASSES = [1, 3, 6, 8, 10];
  // An underlay item is drawn before its performer's depth-sorted items, because the floor never covers a performer.
  const UNDERLAY = 'underlay';

  const CAMERA_FRONT = 'front';
  const CAMERA_DIRECTOR = 'director';
  const CAMERA_ORBIT = 'orbit';
  const STAGE_CAMERAS = [
    { id: CAMERA_FRONT, label: 'Front', title: 'Whole band from the audience', direction: [0, 0.24, 1] },
    { id: 'left', label: 'Left', title: 'Whole band from the audience\'s left', direction: [-0.9, 0.32, 0.75] },
    { id: 'right', label: 'Right', title: 'Whole band from the audience\'s right', direction: [0.9, 0.32, 0.75] },
    { id: 'overhead', label: 'Overhead', title: 'Whole band from above the stage', direction: [0, 1, 0.18] },
    { id: 'behind', label: 'Behind', title: 'Whole band from behind the stage', direction: [0.3, 0.45, -1] },
    { id: CAMERA_ORBIT, label: 'Orbit', title: 'Circles the stage', direction: null },
    { id: CAMERA_DIRECTOR, label: 'Director', title: 'Cuts between the stage cameras and whoever is playing', direction: null },
  ];
  const DEFAULT_CAMERA = CAMERA_DIRECTOR;
  const DIRECTOR_WIDE_SHOTS = [CAMERA_FRONT, 'left', 'right', CAMERA_FRONT, 'overhead', 'behind'];

  // width: floor space in a row. spotRadius: the floor light that flashes with each note.
  // sharedLimit: how many instruments of this kind one performer can sound at once.
  // closeUp: camera direction in the performer's frame. box: [half width, height, back z, front z] to frame.
  const KINDS = {
    drums: { label: 'Drums', width: 2.2, spotRadius: 0.85, sharedLimit: Infinity, closeUp: [-0.35, 0.75, 1], box: [0.85, 1.4, -0.3, 1.0] },
    percussion: { label: 'Percussion', width: 1.6, spotRadius: 0.75, sharedLimit: 3, closeUp: [0.45, 0.5, 1], box: [0.7, 1.8, -0.2, 0.7] },
    bass: { label: 'Bass', width: 1.6, spotRadius: 0.75, sharedLimit: Infinity, closeUp: [0.3, 0.15, 1], box: [0.7, 1.8, -0.2, 0.3] },
    guitar: { label: 'Guitar', width: 1.5, spotRadius: 0.7, sharedLimit: 1, closeUp: [0.3, 0.15, 1], box: [0.6, 1.8, -0.2, 0.3] },
    keys: { label: 'Keys', width: 1.7, spotRadius: 0.8, sharedLimit: 2, closeUp: [-0.8, 0.9, 0.7], box: [0.7, 1.8, -0.2, 0.7] },
    synth: { label: 'Synth', width: 1.7, spotRadius: 0.8, sharedLimit: Infinity, closeUp: [-0.8, 0.9, 0.7], box: [0.7, 1.8, -0.2, 0.7] },
    piano: { label: 'Piano', width: 2.7, spotRadius: 1.2, sharedLimit: 2, closeUp: [-1, 1, -0.3], box: [0.75, 1.75, -0.4, 1.95] },
    mallet: { label: 'Mallets', width: 1.9, spotRadius: 0.9, sharedLimit: 1, closeUp: [-0.5, 0.8, 1], box: [0.8, 1.8, -0.2, 0.8] },
    horn: { label: 'Horn', width: 1.3, spotRadius: 0.6, sharedLimit: 1, closeUp: [0.8, 0.12, 0.8], box: [0.45, 1.85, -0.2, 0.7] },
    vocal: { label: 'Vocal', width: 1.3, spotRadius: 0.6, sharedLimit: 1, closeUp: [0.45, 0.1, 1], box: [0.4, 1.8, -0.2, 0.4] },
  };
  const BACK_ROW_KINDS = ['keys', 'synth', 'percussion', 'mallet', 'horn'];
  const FRONT_ROW_MAX_WIDTH = 6.5;
  // Opposite corners of what the cameras frame when no one is on stage, because a song can have no instruments.
  const EMPTY_STAGE_CORNERS = [[-3, 0, -2], [3, 1.8, 1]];

  // The hi-hat stands on the audience's left because rock-drum-kit-smoke-test pans its kit left to right in
  // this order, so the picture matches the stereo image.
  const KIT = {
    hat: { at: [-0.52, 0.86, 0.36], radius: 0.18, cymbal: true },
    crash: { at: [-0.62, 1.2, 0.78], radius: 0.25, cymbal: true },
    snare: { at: [-0.17, 0.62, 0.42], radius: 0.17, depth: 0.13 },
    highTom: { at: [-0.2, 0.84, 0.76], radius: 0.14, depth: 0.18 },
    midTom: { at: [0.16, 0.84, 0.76], radius: 0.15, depth: 0.2 },
    cowbell: { at: [-0.02, 1.0, 0.82], radius: 0.05, depth: 0.1, onlyWhenUsed: true },
    floorTom: { at: [0.5, 0.6, 0.36], radius: 0.2, depth: 0.34 },
    ride: { at: [0.62, 1.02, 0.68], radius: 0.28, cymbal: true },
    kick: { at: [0, 0.29, 0.78], radius: 0.28, depth: 0.36 },
  };
  const KICK_PEDAL = [0.1, 0.04, 0.46];

  // What a percussionist plays, apart from shakers and claps, which need no stand. at: the top center of a drum or
  // wooden piece, or the top corner of the triangle.
  // beater: from the hand to the tip of the beater that it holds. A piece without a beater is played by hand.
  const PERCUSSION_PIECES = {
    conga: { radius: 0.16, depth: 0.5, beater: null },
    bongo: { radius: 0.11, depth: 0.17, beater: null },
    block: { halfWidth: 0.12, halfLength: 0.06, depth: 0.09, beater: [0, -0.09, 0.2] },
    clave: { halfWidth: 0.13, radius: 0.028, beater: [0, -0.09, 0.2] },
    triangle: { halfWidth: 0.13, depth: 0.225, beater: [-0.06, 0.1, 0.14] },
  };
  const PERCUSSION_SPACING = 0.36;
  const PERCUSSION_TOP_Y = 0.86;
  const TRIANGLE_TOP_Y = 1.36;
  // Keeps the triangle beside the player's head and chest instead of in front of them.
  const TRIANGLE_SIDE_SHIFT = 0.14;
  // An agogo player holds the bells' handle in the left hand and strikes with a stick in the right hand. The bells fan
  // out from the handle, highest on the player's left, and a lower bell is larger. grip: where the hand holds the
  // handle. beater: from the right hand to the tip of the stick.
  const AGOGO = {
    grip: [0.14, 1.02, 0.34],
    beater: [0.2, 0.03, 0.05],
    apexSpacing: 0.07,
    apexHeight: 0.07,
    maxTilt: 0.3,
    highestLength: 0.13,
    lengthRange: 0.04,
    highestMouthRadius: 0.032,
    mouthRadiusRange: 0.01,
  };
  // A bell without notes is one of the two bells of a common agogo.
  const UNPITCHED_AGOGO_BELLS = ['high', 'low'];

  // A synth player's panel has one pad for each sound effect, with a knob behind the pad.
  // The surface matches a keyboard's, so that both stand on the same stand.
  const SYNTH_PANEL = {
    surfaceY: 0.95,
    nearZ: 0.34,
    farZ: 0.54,
    padZ: 0.4,
    knobZ: 0.56,
    panelFarZ: 0.62,
    maxPadSpacing: 0.2,
    maxPadsWidth: 1.12,
    minHalfWidth: 0.3,
    knobHeight: 0.035,
  };
  // Events of one sound that start closer together than this are faster than a hand can press a pad.
  const SYNTH_FASTEST_PRESS_SECONDS = 0.25;
  const SYNTH_KNOB_HALF_TURN = 0.75 * Math.PI;
  // Sorts a knob over the panel that it stands on from every camera, and under the arm that turns it.
  const SYNTH_KNOB_BIAS = 0.25;
  const AGOGO_STYLE = 'agogo';
  const AGOGO_PITCHED_STYLE = 'agogoPitched';

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function smooth(ratio) {
    const bounded = clamp(ratio, 0, 1);
    return bounded * bounded * (3 - 2 * bounded);
  }

  function add(first, second) {
    return [first[0] + second[0], first[1] + second[1], first[2] + second[2]];
  }

  function subtract(first, second) {
    return [first[0] - second[0], first[1] - second[1], first[2] - second[2]];
  }

  function scale(vector, factor) {
    return [vector[0] * factor, vector[1] * factor, vector[2] * factor];
  }

  function dot(first, second) {
    return first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
  }

  function cross(first, second) {
    return [
      first[1] * second[2] - first[2] * second[1],
      first[2] * second[0] - first[0] * second[2],
      first[0] * second[1] - first[1] * second[0],
    ];
  }

  function normalize(vector) {
    const length = Math.sqrt(dot(vector, vector));
    if (length === 0) {
      throw new Error('Performance view cannot normalize a zero-length vector.');
    }
    return scale(vector, 1 / length);
  }

  function lerp(first, second, ratio) {
    return add(first, scale(subtract(second, first), ratio));
  }

  function mean(values) {
    return values.reduce(function (sum, value) { return sum + value; }, 0) / values.length;
  }

  function mixColor(baseHex, targetHex, ratio) {
    const channels = [1, 3, 5].map(function (offset) {
      const baseValue = parseInt(baseHex.slice(offset, offset + 2), 16);
      const targetValue = parseInt(targetHex.slice(offset, offset + 2), 16);
      return Math.round(baseValue + (targetValue - baseValue) * clamp(ratio, 0, 1));
    });
    return 'rgb(' + channels.join(',') + ')';
  }

  // Two-bone limb from root to target; returns the joint and the end point it can reach.
  function bendLimb(root, target, firstLength, secondLength, pole) {
    const offset = subtract(target, root);
    const wanted = Math.sqrt(dot(offset, offset));
    const reach = clamp(wanted, Math.abs(firstLength - secondLength) + 0.01, firstLength + secondLength - 0.001);
    const direction = wanted > 0 ? scale(offset, 1 / wanted) : [0, -1, 0];
    const along = (firstLength * firstLength - secondLength * secondLength + reach * reach) / (2 * reach);
    const height = Math.sqrt(Math.max(0, firstLength * firstLength - along * along));
    const side = normalize(subtract(pole, scale(direction, dot(pole, direction))));
    return {
      joint: add(add(root, scale(direction, along)), scale(side, height)),
      end: add(root, scale(direction, reach)),
    };
  }

  // --- Which performer plays which instrument ---

  // The order of the tests matters: rideBell and cowbell belong to the drum kit, and marimba contains "rim".
  function isPitched(instrument) {
    return instrument.notes.some(function (note) { return note.midi !== null; });
  }

  function classifyInstrument(instrument) {
    // A sound effect is not an instrument, whatever its name says, so a synth player triggers it.
    if (instrument.isSoundEffect) { return 'synth'; }
    if (instrument.sourceType === 'phonemes') return 'vocal';
    const name = instrument.name.toLowerCase();
    const sourceType = instrument.sourceType;
    const hasPitches = isPitched(instrument);
    if (/shaker|tamb|clap|conga|bongo|block|frame|talking|surdo|clave|guiro|skin|agogo/.test(name)) { return 'percussion'; }
    if (/bass(?!drum)|808/.test(name)) { return 'bass'; }
    if (/marimba|vibra|xylo|glock|mallet/.test(name)) { return 'mallet'; }
    if (/kick|snare|hat|crash|ride|cymbal|rim|brush|cowbell|drum|tom(?!b)/.test(name)) { return 'drums'; }
    if (/voice|vocal|vox|choir|sing|whistle/.test(name)) { return 'vocal'; }
    if (/horn|brass|trumpet|trombone|sax|flute/.test(name)) { return 'horn'; }
    // A bell without notes has no place on a mallet instrument's keys, so it is a percussionist's agogo bell.
    if (/bell|chime/.test(name) && !hasPitches) { return 'percussion'; }
    // Frequency modulation is how a keyboard makes a bell sound, so a keyboard player plays it.
    if (/bell|chime/.test(name)) { return sourceType === 'fm' ? 'keys' : 'mallet'; }
    if (sourceType === 'bankPiano' || /grand/.test(name)) { return 'piano'; }
    if (/piano|organ|rhodes|clav|synth|pad|arp|keys/.test(name)) { return 'keys'; }
    if (/guitar|banjo|kora|steel|twang|ukulele|mandolin/.test(name)) { return 'guitar'; }
    if (sourceType === 'waveguideBass') { return 'bass'; }
    if (['karplus', 'acousticGuitar', 'electricLead'].includes(sourceType)) { return 'guitar'; }
    if (sourceType === 'metal') { return 'drums'; }
    if (sourceType === 'modal') { return hasPitches ? 'mallet' : 'percussion'; }
    return 'keys';
  }

  function guitarStyle(instrument) {
    const name = instrument.name.toLowerCase();
    if (/banjo/.test(name)) { return 'banjo'; }
    if (instrument.sourceType === 'acousticGuitar' || /acoustic|kora|ukulele|mandolin/.test(name)) { return 'acoustic'; }
    return 'electric';
  }

  function kitPieceFor(instrumentName) {
    const name = instrumentName.toLowerCase();
    if (/cowbell/.test(name)) { return 'cowbell'; }
    if (/kick|bassdrum/.test(name)) { return 'kick'; }
    if (/hat/.test(name)) { return 'hat'; }
    if (/crash|splash|china/.test(name)) { return 'crash'; }
    if (/ride|cymbal/.test(name)) { return 'ride'; }
    if (/floor|low/.test(name)) { return 'floorTom'; }
    if (/hi.*tom/.test(name)) { return 'highTom'; }
    if (/tom/.test(name)) { return 'midTom'; }
    return 'snare';
  }

  function percussionPieceFor(instrumentName) {
    const name = instrumentName.toLowerCase();
    if (/agogo|bell/.test(name)) { return 'agogo'; }
    if (/triang/.test(name)) { return 'triangle'; }
    if (/bongo/.test(name)) { return 'bongo'; }
    if (/block|wood/.test(name)) { return 'block'; }
    if (/clave/.test(name)) { return 'clave'; }
    return 'conga';
  }

  function occupiedSteps(instrument) {
    const steps = new Set();
    instrument.notes.forEach(function (note) {
      const endStep = Math.max(note.step + 1, Math.ceil(note.step + note.durationSteps - 0.01));
      for (let step = Math.floor(note.step); step < endStep; step++) {
        steps.add(step);
      }
    });
    return steps;
  }

  // A layer, such as lead and leadSub, is one part that the song splits into two sounds.
  function canShare(performer, instrument, steps) {
    const isLayer = performer.instruments.some(function (member) {
      return instrument.name.startsWith(member.name) || member.name.startsWith(instrument.name);
    });
    if (isLayer) {
      return true;
    }
    const limit = KINDS[performer.kind].sharedLimit;
    return Array.from(steps).every(function (step) {
      const alreadySounding = performer.stepSets.filter(function (memberSteps) { return memberSteps.has(step); }).length;
      return alreadySounding < limit;
    });
  }

  // A number from 0 up to 1 that looks random but is the same on every computer, because Math.random would show
  // each person who opens a shared link a different band. The last steps are MurmurHash3's finalizer: without them,
  // neighboring performers, whose seed text differs in one digit, would get related numbers.
  function seededRandom(seedText) {
    let hash = 0x811c9dc5;
    for (let charIndex = 0; charIndex < seedText.length; charIndex++) {
      hash = Math.imul(hash ^ seedText.charCodeAt(charIndex), 0x01000193);
    }
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
  }

  function chooseLook(songId, performerIndex) {
    function draw(trait) { return seededRandom([songId, performerIndex, trait].join('|')); }
    const isWoman = draw('woman') < WOMAN_CHANCE;
    const facialHairDraw = draw('facial hair');
    let facialHair = CLEAN_SHAVEN;
    if (!isWoman && facialHairDraw < BEARD_CHANCE) {
      facialHair = BEARD;
    } else if (!isWoman && facialHairDraw < BEARD_CHANCE + MUSTACHE_CHANCE) {
      facialHair = MUSTACHE;
    }
    return {
      isBlack: draw('black') < BLACK_CHANCE,
      isWoman: isWoman,
      hasBigHair: draw('big hair') < BIG_HAIR_CHANCE,
      facialHair: facialHair,
    };
  }

  function assignPerformers(instruments, songId) {
    const performers = [];
    instruments.forEach(function (instrument) {
      const kind = classifyInstrument(instrument);
      // An agogo player needs both hands for the bells, so an agogo gets a percussionist of its own.
      const isAgogo = kind === 'percussion' && percussionPieceFor(instrument.name) === 'agogo';
      // A pitched agogo has a bell for each note, so it does not share a player with the two-bell kind.
      const agogoStyle = isPitched(instrument) ? AGOGO_PITCHED_STYLE : AGOGO_STYLE;
      const style = kind === 'guitar' ? guitarStyle(instrument) : (isAgogo ? agogoStyle : kind);
      const steps = occupiedSteps(instrument);
      let performer = performers.find(function (candidate) {
        return candidate.kind === kind && candidate.style === style && canShare(candidate, instrument, steps);
      });
      if (!performer) {
        performer = { kind: kind, style: style, instruments: [], stepSets: [] };
        performers.push(performer);
      }
      performer.instruments.push(instrument);
      performer.stepSets.push(steps);
    });

    performers.forEach(function (performer, performerIndex) {
      const sameKind = performers.filter(function (other) { return other.kind === performer.kind; });
      const suffix = sameKind.length > 1 ? String(sameKind.indexOf(performer) + 1) : '';
      performer.id = performer.kind + (suffix ? '-' + suffix : '');
      performer.label = KINDS[performer.kind].label + (suffix ? ' ' + suffix : '');
      performer.color = PERFORMER_COLORS[performerIndex % PERFORMER_COLORS.length];
      performer.pan = mean(performer.instruments.map(function (member) { return member.pan; }));
      performer.swaySeed = performerIndex * 1.7;
      performer.look = chooseLook(songId, performerIndex);
    });
    return performers;
  }

  // --- Stage layout: left-to-right order follows each performer's average stereo pan ---

  // With a center gap, the row splits where its two sides are closest to equally wide.
  function findRowSplit(widths) {
    const totalWidth = widths.reduce(function (sum, width) { return sum + width; }, 0);
    let splitIndex = 0;
    let leftWidth = 0;
    let bestImbalance = totalWidth;
    for (let candidate = 1; candidate <= widths.length; candidate++) {
      leftWidth += widths[candidate - 1];
      const imbalance = Math.abs(totalWidth - 2 * leftWidth);
      if (imbalance < bestImbalance) {
        bestImbalance = imbalance;
        splitIndex = candidate;
      }
    }
    return splitIndex;
  }

  function placeRow(rowPerformers, centerGap, rowZ) {
    const ordered = rowPerformers.slice().sort(function (first, second) { return first.pan - second.pan; });
    const widths = ordered.map(function (performer) { return KINDS[performer.kind].width; });
    const splitIndex = centerGap > 0 ? findRowSplit(widths) : 0;
    const sumWidths = function (sum, width) { return sum + width; };
    let cursorX = centerGap > 0
      ? -centerGap / 2 - widths.slice(0, splitIndex).reduce(sumWidths, 0)
      : -widths.reduce(sumWidths, 0) / 2;
    ordered.forEach(function (performer, orderIndex) {
      if (centerGap > 0 && orderIndex === splitIndex) {
        cursorX = centerGap / 2;
      }
      const slotX = cursorX + widths[orderIndex] / 2;
      cursorX += widths[orderIndex];
      performer.base = [slotX, 0, rowZ - 0.05 * slotX * slotX];
      performer.yaw = -Math.atan(slotX * 0.12);
      if (performer.kind === 'piano') {
        // A pianist sits in profile, so that the open lid and the keys face the audience.
        performer.yaw = Math.PI * 0.42;
        performer.base = add(performer.base, [-0.75, 0, -0.15]);
      }
    });
  }

  function layoutStage(performers) {
    const drummer = performers.find(function (performer) { return performer.kind === 'drums'; });
    const others = performers.filter(function (performer) { return performer !== drummer; });
    const othersWidth = others.reduce(function (sum, performer) { return sum + KINDS[performer.kind].width; }, 0);
    const backRow = others.filter(function (performer) {
      return othersWidth > FRONT_ROW_MAX_WIDTH && BACK_ROW_KINDS.includes(performer.kind);
    });
    const frontRow = others.filter(function (performer) { return !backRow.includes(performer); });
    placeRow(frontRow, drummer ? 1.3 : 0, 0.9);
    placeRow(backRow, drummer ? 2.5 : 0, -1.3);
    if (drummer) {
      drummer.base = [0, RISER_HEIGHT, -1.9];
      drummer.yaw = 0;
    }
  }

  function rotateToWorld(performer, local) {
    const cosYaw = Math.cos(performer.yaw);
    const sinYaw = Math.sin(performer.yaw);
    return [
      local[0] * cosYaw + local[2] * sinYaw,
      local[1],
      -local[0] * sinYaw + local[2] * cosYaw,
    ];
  }

  function toWorld(performer, local) {
    return add(performer.base, rotateToWorld(performer, local));
  }

  function performerBoxCorners(performer) {
    const box = KINDS[performer.kind].box;
    const corners = [];
    [-box[0], box[0]].forEach(function (localX) {
      [0, box[1]].forEach(function (localY) {
        [box[2], box[3]].forEach(function (localZ) {
          corners.push(toWorld(performer, [localX, localY, localZ]));
        });
      });
    });
    return corners;
  }

  // --- Choreography: turn notes into timed targets for hands and feet ---

  function makeHit(note, target, extra) {
    return Object.assign({
      step: note.step,
      until: note.step,
      target: target,
      liftAxis: [0, 1, 0],
    }, extra);
  }

  function groupByStep(entries) {
    const groups = new Map();
    entries.forEach(function (entry) {
      if (!groups.has(entry.step)) {
        groups.set(entry.step, []);
      }
      groups.get(entry.step).push(entry);
    });
    return Array.from(groups.values()).sort(function (first, second) { return first[0].step - second[0].step; });
  }

  // Gives each hit to the hand that gets there with the least speed and the least crossing over the body.
  // hands[0] is the right hand (local -x) and hands[1] is the left hand. With three or more hits at once,
  // the two outermost get a hand, because a drummer has two.
  function assignHands(hits, stepSeconds) {
    const hands = [[], []];
    groupByStep(hits).forEach(function (group) {
      group.sort(function (first, second) { return first.target[0] - second.target[0]; });
      if (group.length >= 2) {
        hands[0].push(group[0]);
        hands[1].push(group[group.length - 1]);
        return;
      }
      const hit = group[0];
      const costs = hands.map(function (handHits, handIndex) {
        const bodySide = handIndex === 0 ? -1 : 1;
        const crossing = Math.max(0, -bodySide * hit.target[0]) * 4;
        if (handHits.length === 0) {
          return crossing;
        }
        const lastHit = handHits[handHits.length - 1];
        const travel = subtract(hit.target, lastHit.target);
        const availableSeconds = (hit.step - lastHit.step) * stepSeconds + 0.05;
        return crossing + (Math.sqrt(dot(travel, travel)) + 0.02) / availableSeconds;
      });
      hands[costs[0] <= costs[1] ? 0 : 1].push(hit);
    });
    return hands;
  }

  function collectNotes(performer) {
    const notes = [];
    performer.instruments.forEach(function (instrument) {
      if (!instrument.muted) {
        instrument.notes.forEach(function (note) {
          notes.push(Object.assign({ instrument: instrument.name }, note));
        });
      }
    });
    return notes.sort(function (first, second) { return first.step - second.step; });
  }

  function medianMidi(notes) {
    const values = notes.filter(function (note) { return note.midi !== null; })
      .map(function (note) { return note.midi; })
      .sort(function (first, second) { return first - second; });
    return values.length > 0 ? values[Math.floor(values.length / 2)] : 60;
  }

  function keyboardLayout(performer, notes) {
    if (performer.kind === 'piano') {
      return { lowMidi: 21, highMidi: 108, halfWidth: 0.62, surfaceY: 0.74, nearZ: 0.3, farZ: GRAND_CASE_FRONT_Z };
    }
    const center = medianMidi(notes);
    if (performer.kind === 'mallet') {
      return { lowMidi: center - 21, highMidi: center + 21, halfWidth: 0.75, surfaceY: 0.88, nearZ: 0.4, farZ: 0.75 };
    }
    return { lowMidi: center - 30, highMidi: center + 30, halfWidth: 0.62, surfaceY: 0.95, nearZ: 0.34, farZ: 0.54 };
  }

  function keyX(layout, midi) {
    const bounded = clamp(midi === null ? (layout.lowMidi + layout.highMidi) / 2 : midi, layout.lowMidi, layout.highMidi);
    const ratio = (bounded - layout.lowMidi) / (layout.highMidi - layout.lowMidi);
    return layout.halfWidth * (1 - 2 * ratio) * 0.98;
  }

  function choreographKeyboard(performer, notes, stepSeconds) {
    const ONE_HAND_SPAN = 0.22;
    const ONE_HAND_NOTES = 3;
    const layout = keyboardLayout(performer, notes);
    const isMallet = performer.kind === 'mallet';
    const hits = [];
    groupByStep(notes).forEach(function (group) {
      const keyed = group.map(function (note) { return { note: note, x: keyX(layout, note.midi) }; })
        .sort(function (first, second) { return first.x - second.x; });
      const spread = keyed[keyed.length - 1].x - keyed[0].x;
      const needsTwoHands = keyed.length > 1 && (isMallet || keyed.length > ONE_HAND_NOTES || spread > ONE_HAND_SPAN);
      const middle = Math.ceil(keyed.length / 2);
      const parts = needsTwoHands ? [keyed.slice(0, middle), keyed.slice(middle)] : [keyed];
      parts.forEach(function (part) {
        const releaseStep = Math.max.apply(null, part.map(function (item) { return item.note.step + item.note.durationSteps; }));
        hits.push(makeHit(
          part[0].note,
          [mean(part.map(function (item) { return item.x; })), layout.surfaceY + 0.02, (layout.nearZ + layout.farZ) / 2],
          { until: isMallet ? part[0].note.step : releaseStep }
        ));
      });
    });
    performer.keyboard = layout;
    performer.hands = assignHands(hits, stepSeconds);
  }

  // Each pad lights from the start of a span to its end. A span is one event, or events that overlap or follow
  // each other faster than a hand can press. For a single press the hand holds the pad; for a fast run it turns the knob.
  function choreographSynth(performer, notes, stepSeconds) {
    const fastestPressSteps = SYNTH_FASTEST_PRESS_SECONDS / stepSeconds;
    const padCount = performer.instruments.length;
    const spacing = Math.min(SYNTH_PANEL.maxPadSpacing, SYNTH_PANEL.maxPadsWidth / padCount);
    const hits = [];
    performer.pads = performer.instruments.map(function (instrument, padIndex) {
      const pad = { x: (padIndex - (padCount - 1) / 2) * spacing, halfSize: spacing * 0.36, events: [], spans: [] };
      notes.filter(function (note) { return note.instrument === instrument.name; }).forEach(function (note) {
        const until = note.step + note.durationSteps;
        const lastSpan = pad.spans[pad.spans.length - 1];
        const stepsSinceLastStart = lastSpan ? note.step - lastSpan.lastStartStep : Infinity;
        pad.events.push({ step: note.step, until: until });
        if (lastSpan && (note.step < lastSpan.until || stepsSinceLastStart < fastestPressSteps)) {
          lastSpan.until = Math.max(lastSpan.until, until);
          lastSpan.isFastRun = lastSpan.isFastRun || (stepsSinceLastStart > 0 && stepsSinceLastStart < fastestPressSteps);
          lastSpan.lastStartStep = note.step;
        } else {
          pad.spans.push({ step: note.step, until: until, lastStartStep: note.step, isFastRun: false });
        }
      });
      pad.spans.forEach(function (span) {
        const target = span.isFastRun
          ? [pad.x, SYNTH_PANEL.surfaceY + SYNTH_PANEL.knobHeight + 0.01, SYNTH_PANEL.knobZ]
          : [pad.x, SYNTH_PANEL.surfaceY + 0.02, SYNTH_PANEL.padZ];
        hits.push(makeHit(span, target, { until: span.until }));
      });
      return pad;
    });
    performer.keyboard = {
      halfWidth: Math.max(SYNTH_PANEL.minHalfWidth, padCount * spacing / 2 + 0.04),
      surfaceY: SYNTH_PANEL.surfaceY,
      nearZ: SYNTH_PANEL.nearZ,
      farZ: SYNTH_PANEL.farZ,
    };
    performer.hands = assignHands(hits, stepSeconds);
  }

  function choreographDrums(performer, notes, stepSeconds) {
    const handHits = [];
    performer.kickHits = [];
    performer.pieceHits = {};
    performer.usedPieces = new Set(performer.instruments.map(function (instrument) { return kitPieceFor(instrument.name); }));
    performer.usedPieces.forEach(function (pieceName) { performer.pieceHits[pieceName] = []; });
    notes.forEach(function (note) {
      const pieceName = kitPieceFor(note.instrument);
      const piece = KIT[pieceName];
      const hit = makeHit(note, pieceName === 'kick' ? KICK_PEDAL : add(piece.at, [0, 0.015, -piece.radius * 0.4]), {});
      performer.pieceHits[pieceName].push(hit);
      (pieceName === 'kick' ? performer.kickHits : handHits).push(hit);
    });
    performer.hands = assignHands(handHits, stepSeconds);
  }

  function isAgogoStyle(style) {
    return style === AGOGO_STYLE || style === AGOGO_PITCHED_STYLE;
  }

  // rank 0 is the highest bell.
  function agogoBell(key, rank, bellCount) {
    const lowness = bellCount > 1 ? rank / (bellCount - 1) : 0;
    return {
      key: key,
      apex: add(AGOGO.grip, [AGOGO.apexSpacing * ((bellCount - 1) / 2 - rank), AGOGO.apexHeight, 0]),
      axis: normalize([AGOGO.maxTilt * (1 - 2 * lowness), 1, 0]),
      length: AGOGO.highestLength + AGOGO.lengthRange * lowness,
      mouthRadius: AGOGO.highestMouthRadius + AGOGO.mouthRadiusRange * lowness,
      hits: [],
    };
  }

  function agogoBellPoint(bell, alongLength, outward) {
    const side = normalize(cross(bell.axis, [0, 0, 1]));
    return add(add(bell.apex, scale(bell.axis, alongLength)), scale(side, outward));
  }

  // A pitched agogo has a bell for each pitch that it plays, muted or not, so that muting does not change the
  // instrument. Without notes, a bell is the low one when its instrument's name contains "low", such as lowBell.
  function agogoBellKey(performer, note) {
    if (performer.style === AGOGO_PITCHED_STYLE) {
      return note.midi;
    }
    return /low/i.test(note.instrument) ? 'low' : 'high';
  }

  function choreographAgogo(performer, notes) {
    let keys = UNPITCHED_AGOGO_BELLS;
    if (performer.style === AGOGO_PITCHED_STYLE) {
      const pitches = new Set();
      performer.instruments.forEach(function (instrument) {
        instrument.notes.forEach(function (note) { pitches.add(note.midi); });
      });
      keys = Array.from(pitches).sort(function (first, second) { return second - first; });
    }
    performer.agogoBells = keys.map(function (key, rank) { return agogoBell(key, rank, keys.length); });
    const hits = notes.map(function (note) {
      const bellKey = agogoBellKey(performer, note);
      const bell = performer.agogoBells.find(function (candidate) { return candidate.key === bellKey; });
      const outward = bell.axis[0] >= 0 ? -bell.mouthRadius : bell.mouthRadius;
      const strikePoint = agogoBellPoint(bell, bell.length * 0.85, outward);
      const hit = makeHit(note, subtract(strikePoint, AGOGO.beater), { beater: AGOGO.beater, liftAxis: [-0.6, 0.6, 0] });
      bell.hits.push(hit);
      return hit;
    });
    performer.hands = [hits, []];
  }

  function choreographPercussion(performer, notes, stepSeconds) {
    if (isAgogoStyle(performer.style)) {
      choreographAgogo(performer, notes);
      return;
    }
    const pieceNames = performer.instruments.map(function (instrument) { return instrument.name; })
      .filter(function (name) { return !/shaker|tamb|clap/i.test(name); });
    const triangleNames = pieceNames.filter(function (name) { return percussionPieceFor(name) === 'triangle'; });
    const otherNames = pieceNames.filter(function (name) { return !triangleNames.includes(name); });
    // Open, short, and muted strokes are separate sounds of one triangle. It hangs at the end of the row, because
    // assignHands gives the outermost of three simultaneous hits a hand, and the shaker is at the other end.
    const soundsByPiece = otherNames.map(function (name) { return [name]; }).concat(triangleNames.length > 0 ? [triangleNames] : []);
    performer.pieces = soundsByPiece.map(function (soundNames, pieceIndex) {
      const shape = percussionPieceFor(soundNames[0]);
      const offset = pieceIndex - (soundsByPiece.length - 1) / 2;
      const isTriangle = shape === 'triangle';
      const at = [
        offset * PERCUSSION_SPACING + (isTriangle ? TRIANGLE_SIDE_SHIFT : 0),
        isTriangle ? TRIANGLE_TOP_Y : PERCUSSION_TOP_Y,
        0.46 - Math.abs(offset) * 0.06,
      ];
      return { soundNames: soundNames, shape: shape, at: at, hits: [] };
    });
    const hits = [];
    notes.forEach(function (note) {
      if (/clap/i.test(note.instrument)) {
        hits.push(makeHit(note, [-0.02, 1.25, 0.36], { liftAxis: [-1.6, 0.2, 0] }));
        hits.push(makeHit(note, [0.02, 1.25, 0.36], { liftAxis: [1.6, 0.2, 0] }));
        return;
      }
      if (/shaker|tamb/i.test(note.instrument)) {
        hits.push(makeHit(note, [-0.36, 1.22, 0.36], { liftAxis: [0, 0.4, 0.8], isShaker: true }));
        return;
      }
      const piece = performer.pieces.find(function (candidate) { return candidate.soundNames.includes(note.instrument); });
      const size = PERCUSSION_PIECES[piece.shape];
      const isTriangle = piece.shape === 'triangle';
      const strikePoint = add(piece.at, isTriangle ? [0, -size.depth, 0] : [0, 0.03, size.beater ? 0 : -0.04]);
      const hit = makeHit(note, size.beater ? subtract(strikePoint, size.beater) : strikePoint, {
        beater: size.beater,
        liftAxis: isTriangle ? [0.3, -0.6, -0.4] : [0, 1, 0],
      });
      piece.hits.push(hit);
      hits.push(hit);
    });
    performer.hands = assignHands(hits, stepSeconds);
  }

  function choreographStrings(performer, notes) {
    const isBass = performer.kind === 'bass';
    const lowMidi = isBass ? 26 : 40;
    const frettedRange = isBass ? 30 : 40;
    const neckBase = [0.1, 1.05, 0.2];
    const neckEnd = isBass ? [0.86, 1.34, 0.24] : [0.72, 1.3, 0.22];
    performer.neck = { base: neckBase, end: neckEnd, axis: normalize(subtract(neckEnd, neckBase)) };
    performer.frets = groupByStep(notes).map(function (group) {
      const pitches = group.filter(function (note) { return note.midi !== null; }).map(function (note) { return note.midi; });
      const towardBody = pitches.length > 0 ? clamp((mean(pitches) - lowMidi) / frettedRange, 0, 1) : 0;
      const releaseStep = Math.max.apply(null, group.map(function (note) { return note.step + note.durationSteps; }));
      return makeHit(group[0], add(lerp(neckBase, neckEnd, 0.82 - 0.62 * towardBody), [0, -0.03, 0.02]), { until: releaseStep });
    });
  }

  // A horn player and a singer move with performer.allHits alone.
  const CHOREOGRAPHERS = {
    drums: choreographDrums,
    percussion: choreographPercussion,
    keys: choreographKeyboard,
    synth: choreographSynth,
    piano: choreographKeyboard,
    mallet: choreographKeyboard,
    bass: choreographStrings,
    guitar: choreographStrings,
    horn: null,
    vocal: null,
  };

  // --- Reading the choreography at one song position ---

  // Returns the hits around the clock position, wrapping at the song's ends because a song loops.
  function findNeighbors(hits, clock) {
    let low = 0;
    let high = hits.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (hits[middle].step <= clock.step) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    const wrapsBack = low === 0;
    const wrapsForward = low === hits.length;
    const previousIndex = wrapsBack ? hits.length - 1 : low - 1;
    const previous = hits[previousIndex];
    const next = wrapsForward ? hits[0] : hits[low];
    const stepAfterPrevious = clock.step + (wrapsBack ? clock.totalSteps : 0);
    const nextStep = next.step + (wrapsForward ? clock.totalSteps : 0);
    return {
      previous: previous,
      next: next,
      previousIndex: previousIndex,
      sinceHit: (stepAfterPrevious - previous.step) * clock.stepSeconds,
      sinceRelease: (stepAfterPrevious - previous.until) * clock.stepSeconds,
      untilNext: (nextStep - clock.step) * clock.stepSeconds,
    };
  }

  // 1 while a performer plays or is about to, 0 in long rests.
  function engagement(hits, clock, leadSeconds) {
    if (!clock.started || hits.length === 0) {
      return 0;
    }
    const near = findNeighbors(hits, clock);
    return Math.max(
      1 - smooth((near.sinceRelease - leadSeconds) / leadSeconds),
      smooth((2 * leadSeconds - near.untilNext) / leadSeconds)
    );
  }

  function flashLevel(hits, clock) {
    if (!clock.started || hits.length === 0) {
      return 0;
    }
    return Math.exp(-findNeighbors(hits, clock).sinceHit / HIT_FLASH_SECONDS);
  }

  function handMotion(hits, clock, rest, raise, hover) {
    if (!clock.started || hits.length === 0) {
      return { base: rest, offset: [0, 0, 0], lift: 0, hit: null };
    }
    const near = findNeighbors(hits, clock);
    const gap = near.sinceHit + near.untilNext;
    const isLongGap = gap > REST_GAP_SECONDS;
    const travelSeconds = isLongGap ? 0.55 : Math.min(gap, 0.32);
    const approach = clamp(1 - near.untilNext / travelSeconds, 0, 1);
    const releasedSeconds = Math.max(0, near.sinceRelease);
    let base = lerp(near.previous.target, near.next.target, smooth(approach));
    if (isLongGap) {
      base = lerp(base, rest, smooth((releasedSeconds - 0.2) / 0.5) * (1 - smooth(approach)));
    }
    const hoverLift = hover * Math.min(1, releasedSeconds / 0.1) * (1 - approach);
    const strikeLift = raise * Math.min(1, gap / 0.25) * Math.sin(Math.PI * Math.pow(approach, 1.5));
    return {
      base: base,
      offset: add(scale(near.previous.liftAxis, hoverLift), scale(near.next.liftAxis, strikeLift)),
      lift: hoverLift + strikeLift,
      hit: approach > 0.5 ? near.next : near.previous,
    };
  }

  // --- Drawing list: each performer is one depth-sorted group ---

  // Positive for points that run counterclockwise as seen on screen, where y grows down.
  function signedArea(points) {
    let area = 0;
    for (let pointIndex = 0; pointIndex < points.length; pointIndex++) {
      const current = points[pointIndex];
      const next = points[(pointIndex + 1) % points.length];
      area += next[0] * current[1] - current[0] * next[1];
    }
    return area;
  }

  function tracePath(context, projected) {
    context.beginPath();
    context.moveTo(projected[0][0], projected[0][1]);
    for (let pointIndex = 1; pointIndex < projected.length; pointIndex++) {
      context.lineTo(projected[pointIndex][0], projected[pointIndex][1]);
    }
  }

  // A positive bias, in meters, sorts an item nearer to the camera than its center, such as a string on a guitar.
  function createGroup(performer, camera) {
    const underlay = [];
    const items = [];

    function push(localPoints, bias, draw) {
      const projected = localPoints.map(function (point) { return camera.project(toWorld(performer, point)); });
      if (projected.includes(null)) {
        return;
      }
      const depth = mean(projected.map(function (point) { return point[2]; }));
      if (bias === UNDERLAY) {
        underlay.push({ depth: depth, projected: projected, draw: draw });
        return;
      }
      const item = { sortDepth: depth - bias, depth: depth, projected: projected, draw: draw };
      items.push(item);
      return item;
    }

    // Returns the item that sorts the line, or undefined when a point of the line is behind the camera.
    function line(points, width, color, outlineColor, bias) {
      return push(points, bias, function (context, projected, depth) {
        const pixelsPerMeter = camera.focalPixels / depth;
        tracePath(context, projected);
        if (outlineColor) {
          context.lineWidth = (width + OUTLINE_EXTRA_WIDTH) * pixelsPerMeter;
          context.strokeStyle = outlineColor;
          context.stroke();
        }
        context.lineWidth = Math.max(0.75, width * pixelsPerMeter);
        context.strokeStyle = color;
        context.stroke();
      });
    }

    function polygon(points, color, bias) {
      push(points, bias, function (context, projected) {
        tracePath(context, projected);
        context.closePath();
        context.fillStyle = color;
        context.fill();
      });
    }

    // Flat pieces of one surface, drawn in list order, such as the keys of a keyboard.
    function mosaic(pieces, bias) {
      const allPoints = pieces.reduce(function (points, piece) { return points.concat(piece.points); }, []);
      push(allPoints, bias, function (context, projected) {
        let pointCursor = 0;
        pieces.forEach(function (piece) {
          tracePath(context, projected.slice(pointCursor, pointCursor + piece.points.length));
          context.closePath();
          context.fillStyle = piece.color;
          context.fill();
          pointCursor += piece.points.length;
        });
      });
    }

    function ball(center, radius, color, outlineColor, bias) {
      push([center], bias, function (context, projected, depth) {
        const pixelsPerMeter = camera.focalPixels / depth;
        context.beginPath();
        context.arc(projected[0][0], projected[0][1], radius * pixelsPerMeter, 0, FULL_TURN);
        if (outlineColor) {
          context.lineWidth = OUTLINE_EXTRA_WIDTH * pixelsPerMeter;
          context.strokeStyle = outlineColor;
          context.stroke();
        }
        context.fillStyle = color;
        context.fill();
      });
    }

    // A straight extrusion. The first cap's points run counterclockwise as seen from outside the solid.
    function prism(firstCap, secondCap, sideColor, capColor, bias) {
      const pointCount = firstCap.length;
      push(firstCap.concat(secondCap), bias, function (context, projected, depth) {
        const first = projected.slice(0, pointCount);
        const second = projected.slice(pointCount);
        const sides = first.map(function (point, sideIndex) {
          const nextIndex = (sideIndex + 1) % pointCount;
          return [first[nextIndex], point, second[sideIndex], second[nextIndex]];
        }).filter(function (side) { return signedArea(side) > 0; });
        const isFirstFacing = signedArea(first) > 0;
        const cap = isFirstFacing || signedArea(second) < 0 ? (isFirstFacing ? first : second) : null;
        function paint(face, strokeColor, strokeWidth, fillColor) {
          tracePath(context, face);
          context.closePath();
          context.strokeStyle = strokeColor;
          context.lineWidth = strokeWidth;
          context.stroke();
          if (fillColor) {
            context.fillStyle = fillColor;
            context.fill();
          }
        }
        const outlineWidth = SOLID_OUTLINE_WIDTH * camera.focalPixels / depth;
        sides.concat(cap ? [cap] : []).forEach(function (face) { paint(face, COLOR_OUTLINE, outlineWidth, null); });
        sides.forEach(function (side) { paint(side, sideColor, 1, sideColor); });
        if (cap) {
          paint(cap, COLOR_OUTLINE, outlineWidth / 2, capColor);
        }
      });
    }

    // Returns a group for things stacked on a flat face, such as hands on a guitar, drawn in the order they are
    // added, or in reverse order when the camera is behind the face. Sorting them by depth fails, because the center
    // of an arm lies behind the guitar that its hand plays. The face's points run counterclockwise as seen from its
    // front. The whole stack sorts by the anchor's depth.
    function createStack(facePoints, anchor) {
      const stack = createGroup(performer, camera);
      const projectedFace = facePoints.map(function (point) { return camera.project(toWorld(performer, point)); });
      if (!projectedFace.includes(null)) {
        const anchorDepth = camera.depthOf(toWorld(performer, anchor));
        stack.sortItem = {
          sortDepth: anchorDepth,
          depth: anchorDepth,
          projected: projectedFace,
          draw: function (context, projected) { stack.renderInOrder(context, signedArea(projected) > 0); },
        };
        items.push(stack.sortItem);
      }
      return stack;
    }

    // Returns a group for the pieces of one body part, such as a head. Its items sort among themselves by depth, and
    // the whole part is drawn as one item. placeInFrontOf sorts the part at its nearest item, or directly in front of
    // the nearest of the given items when that is nearer, because sorting a head by depth draws it under the
    // shoulders of an arm that is sorted nearer to the camera to stay over a drum or a guitar.
    function createPart() {
      const part = createGroup(performer, camera);
      part.placeInFrontOf = function (behindItems) {
        const sortDepths = behindItems.filter(Boolean).map(function (item) { return item.sortDepth; });
        items.push({
          sortDepth: Math.min.apply(null, sortDepths.concat(part.nearestSortDepth())) - PART_SORT_STEP,
          depth: 0,
          projected: [],
          draw: function (context) { part.render(context); },
        });
      };
      return part;
    }

    // Returns a group for the things beyond a wall, such as the case of a grand piano beyond its keyboard. Its items
    // sort among themselves by depth. The whole group is drawn before every other item when the camera is on the near
    // side of the wall, and after every other item when the camera is beyond the wall. Sorting the case by depth
    // fails, because its center is far from the wall that hides the pianist's hands. nearNormal points from the wall
    // to its near side.
    function createFarSide(wallPoint, nearNormal) {
      const farSide = createGroup(performer, camera);
      const fromWall = subtract(camera.position, toWorld(performer, wallPoint));
      const isCameraNear = dot(fromWall, rotateToWorld(performer, nearNormal)) > 0;
      items.push({
        sortDepth: isCameraNear ? Infinity : -Infinity,
        depth: 0,
        projected: [],
        draw: function (context) { farSide.render(context); },
      });
      return farSide;
    }

    function drawItems(context, orderedItems) {
      orderedItems.forEach(function (item) { item.draw(context, item.projected, item.depth); });
    }

    function renderInOrder(context, isFrontFacing) {
      drawItems(context, isFrontFacing ? items : items.slice().reverse());
    }

    function render(context) {
      items.sort(function (first, second) { return second.sortDepth - first.sortDepth; });
      drawItems(context, underlay.concat(items));
    }

    return {
      line: line,
      polygon: polygon,
      mosaic: mosaic,
      ball: ball,
      prism: prism,
      createStack: createStack,
      createPart: createPart,
      createFarSide: createFarSide,
      nearestSortDepth: function () {
        return Math.min.apply(null, items.map(function (item) { return item.sortDepth; }));
      },
      renderInOrder: renderInOrder,
      render: render,
      depth: camera.depthOf(toWorld(performer, [0, 0.9, 0.2])),
    };
  }

  // Points run counterclockwise as seen from the tip of the axis.
  function circlePoints(center, radius, axis, pointCount) {
    const helper = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const firstSide = normalize(cross(helper, axis));
    const secondSide = cross(axis, firstSide);
    const points = [];
    for (let pointIndex = 0; pointIndex < pointCount; pointIndex++) {
      const angle = FULL_TURN * pointIndex / pointCount;
      points.push(add(center, add(scale(firstSide, Math.cos(angle) * radius), scale(secondSide, Math.sin(angle) * radius))));
    }
    return points;
  }

  function drawCylinder(group, topCenter, axis, radius, depth, sideColor, capColor) {
    const top = circlePoints(topCenter, radius, axis, 28);
    const bottom = top.map(function (point) { return subtract(point, scale(axis, depth)); });
    group.prism(top, bottom, sideColor, capColor, 0);
  }

  function drawBox(group, low, high, sideColor, topColor, bias) {
    const top = [[low[0], high[1], high[2]], [high[0], high[1], high[2]], [high[0], high[1], low[2]], [low[0], high[1], low[2]]];
    const bottom = top.map(function (point) { return [point[0], low[1], point[2]]; });
    group.prism(top, bottom, sideColor, topColor, bias);
  }

  // Women wear long hair: braids on Black women, loose hair on the others. Men wear short hair.
  // Big hair is a round cloud, which on women also falls to the shoulders.
  function drawHair(group, look, headCenter, sway) {
    const hairColor = (look.isBlack ? BLACK_LOOK : OTHER_LOOK).hair;
    if (look.hasBigHair) {
      const puffs = look.isWoman
        ? [[0, 0.07, 0.2], [-0.15, -0.05, 0.12], [0.15, -0.05, 0.12], [-0.16, -0.18, 0.1], [0.16, -0.18, 0.1]]
        : [[0, 0.06, 0.2]];
      const placedPuffs = puffs.map(function (puff) {
        return { center: add(headCenter, [puff[0] - sway * 0.5, puff[1], -0.08]), radius: puff[2] };
      });
      placedPuffs.forEach(function (puff) { group.ball(puff.center, puff.radius + HAIR_EDGE_WIDTH, COLOR_HAIR_EDGE, null, -0.01); });
      placedPuffs.forEach(function (puff) { group.ball(puff.center, puff.radius, hairColor, null, 0); });
      return;
    }
    const capCenter = add(headCenter, [0, 0.035, -0.035]);
    group.ball(capCenter, HEAD_RADIUS * 1.04 + HAIR_EDGE_WIDTH, COLOR_HAIR_EDGE, null, -0.01);
    group.ball(capCenter, HEAD_RADIUS * 1.04, hairColor, null, 0);
    if (!look.isWoman) {
      return;
    }
    const strandWidth = look.isBlack ? 0.036 : 0.075;
    const strandOffsets = look.isBlack ? [-0.13, -0.08, -0.03, 0.03, 0.08, 0.13] : [-0.1, -0.035, 0.035, 0.1];
    strandOffsets.forEach(function (offsetX) {
      const strand = [
        add(headCenter, [offsetX * 0.85, 0.05, -0.06]),
        add(headCenter, [offsetX * 1.15, -0.12, -0.09]),
        add(headCenter, [offsetX * 1.25 - sway, -0.34, -0.1]),
      ];
      group.line(strand, strandWidth + 2 * HAIR_EDGE_WIDTH, COLOR_HAIR_EDGE, null, -0.01);
      group.line(strand, strandWidth, hairColor, null, 0);
      if (look.isBlack) {
        group.ball(strand[2], 0.022, COLOR_CYMBAL, null, 0.01);
      }
    });
  }

  function drawFacialHair(group, look, faceCenter) {
    const FACE_BIAS = 0.08;
    const hairColor = (look.isBlack ? BLACK_LOOK : OTHER_LOOK).hair;
    function facePoint(point) { return add(faceCenter, point); }
    if (look.facialHair === BEARD) {
      const jaw = [[-0.105, -0.03, 0.04], [-0.08, -0.09, 0.07], [0, -0.125, 0.09], [0.08, -0.09, 0.07], [0.105, -0.03, 0.04]];
      group.line(jaw.map(facePoint), 0.055, hairColor, null, FACE_BIAS);
      group.line([facePoint([0, -0.12, 0.09]), facePoint([0, -0.16, 0.09])], 0.07, hairColor, null, FACE_BIAS);
    } else if (look.facialHair === MUSTACHE) {
      const lip = [[-0.065, -0.055, 0.11], [-0.03, -0.03, 0.12], [0, -0.038, 0.125], [0.03, -0.03, 0.12], [0.065, -0.055, 0.11]];
      group.line(lip.map(facePoint), 0.028, hairColor, null, FACE_BIAS);
    }
  }

  // armGroup is the group itself, or the stack of the instrument that the hands play.
  // The returned head is the part that holds the hair and the face, to which a caller can add a mouth.
  function drawFigure(group, armGroup, performer, pose) {
    const skinColor = (performer.look.isBlack ? BLACK_LOOK : OTHER_LOOK).skin;
    const neck = add(pose.hip, [pose.sway, TORSO, pose.lean]);
    const headCenter = add(neck, [pose.sway * 0.3, 0.19, pose.lean * 0.4 + pose.nod]);
    group.line([pose.hip, neck, add(neck, [0, 0.08, pose.nod * 0.3])], LIMB_WIDTH, skinColor, COLOR_OUTLINE, 0);
    // The face sits forward and low on the head, so that hair shows around it from any camera.
    const faceCenter = add(headCenter, [0, -0.015, 0.05]);
    const head = group.createPart();
    drawHair(head, performer.look, headCenter, pose.sway);
    head.ball(faceCenter, HEAD_RADIUS, skinColor, COLOR_OUTLINE, 0);
    drawFacialHair(head, performer.look, faceCenter);
    const armItems = [];
    [-1, 1].forEach(function (side, sideIndex) {
      const shoulder = add(neck, [side * SHOULDER_HALF_WIDTH, -0.05, 0]);
      const arm = bendLimb(shoulder, pose.hands[sideIndex], UPPER_ARM, FOREARM, [side * 0.7, -0.6, -0.5]);
      armItems.push(armGroup.line([add(neck, [0, -0.02, 0]), shoulder, arm.joint, arm.end], LIMB_WIDTH, skinColor, COLOR_OUTLINE, pose.armBias));
      const leg = bendLimb(pose.hip, pose.feet[sideIndex], THIGH, SHIN, [side * 0.25, 0.3, 1]);
      group.line([pose.hip, leg.joint, leg.end, add(leg.end, [side * 0.03, -0.02, TOE_LENGTH])], LIMB_WIDTH, skinColor, COLOR_OUTLINE, 0);
    });
    // The arms of a stack are drawn with the stack, so the head goes in front of the whole stack.
    head.placeInFrontOf(armGroup === group ? armItems : [armGroup.sortItem]);
    return { face: faceCenter, neck: neck, head: head };
  }

  function bodyPose(performer, clock, hipY, hipZ) {
    const energy = engagement(performer.allHits, clock, 1);
    const beat = clock.step / STEPS_PER_BEAT;
    const onBeat = 0.5 + 0.5 * Math.cos(FULL_TURN * beat);
    const beatDip = hipY === SEATED_HIP_Y ? 0.006 : 0.035;
    return {
      energy: energy,
      onBeat: onBeat,
      hip: [0, hipY - beatDip * energy * onBeat, hipZ],
      sway: 0.05 * energy * Math.sin(Math.PI * beat / 2 + performer.swaySeed),
      lean: 0.03 + 0.03 * energy,
      nod: 0.05 * energy * onBeat,
      feet: [[-0.15, 0.05, 0.02], [0.15, 0.05 + 0.04 * energy * (1 - onBeat), 0.04]],
      hands: null,
      armBias: 0.02,
    };
  }

  // Draws a stick whose tip follows the motion, and returns where the hand holds it.
  function drawStick(group, motion, shoulder) {
    const towardTarget = normalize([motion.base[0] - shoulder[0], 0, motion.base[2] - shoulder[2]]);
    const tip = add(motion.base, motion.offset);
    const grip = add(add(motion.base, scale(towardTarget, -STICK_LENGTH)), [0, 0.1 + motion.lift * 0.45, 0]);
    group.line([grip, tip], 0.018, COLOR_STICK, null, ARM_BIAS_OVER_SURFACE);
    return grip;
  }

  function drawKit(group, performer, clock) {
    Object.keys(KIT).forEach(function (pieceName) {
      const piece = KIT[pieceName];
      const isUsed = performer.usedPieces.has(pieceName);
      if (piece.onlyWhenUsed && !isUsed) {
        return;
      }
      const flash = isUsed ? flashLevel(performer.pieceHits[pieceName], clock) : 0;
      const standFoot = [piece.at[0], 0.02, piece.at[2]];
      if (piece.cymbal) {
        const wobble = 0.22 * flash * Math.sin(clock.step * clock.stepSeconds * 40);
        const axis = normalize([-piece.at[0] * 0.25 + wobble, 1, -0.25]);
        group.line([standFoot, piece.at], 0.02, COLOR_METAL, null, 0);
        if (pieceName === 'hat') {
          group.polygon(circlePoints(add(piece.at, [0, -0.035, 0]), piece.radius, [0, 1, 0], 20), mixColor(COLOR_CYMBAL, COLOR_OUTLINE, 0.35), -0.02);
        }
        group.polygon(circlePoints(piece.at, piece.radius, axis, 20), mixColor(COLOR_CYMBAL, COLOR_HIT_FLASH, flash), 0);
        return;
      }
      const headColor = mixColor(COLOR_DRUM_HEAD, performer.color, 0.75 * flash);
      if (pieceName === 'kick') {
        drawCylinder(group, add(piece.at, [0, 0, piece.depth / 2]), [0, 0, 1], piece.radius * (1 + 0.03 * flash), piece.depth, performer.color, headColor);
        return;
      }
      const isMountedTom = pieceName === 'highTom' || pieceName === 'midTom';
      if (pieceName === 'snare' || pieceName === 'floorTom') {
        group.line([standFoot, add(piece.at, [0, -piece.depth, 0])], 0.025, COLOR_METAL, null, 0);
      }
      drawCylinder(group, piece.at, isMountedTom ? normalize([0, 1, -0.35]) : [0, 1, 0], piece.radius, piece.depth,
        pieceName === 'cowbell' ? COLOR_METAL : performer.color, headColor);
    });
  }

  function drawDrummer(group, performer, clock) {
    drawKit(group, performer, clock);
    drawCylinder(group, [0, SEATED_HIP_Y - 0.06, -0.05], [0, 1, 0], 0.15, 0.07, COLOR_DARK_PART, COLOR_DARK_PART);
    group.line([[0, 0.02, -0.05], [0, SEATED_HIP_Y - 0.12, -0.05]], 0.04, COLOR_METAL, null, 0);

    const pose = bodyPose(performer, clock, SEATED_HIP_Y, -0.05);
    const kickFoot = handMotion(performer.kickHits, clock, KICK_PEDAL, 0.09, 0);
    pose.feet = [[-0.38, 0.05 + 0.05 * pose.energy * (1 - pose.onBeat), 0.4], add(kickFoot.base, kickFoot.offset)];
    pose.lean = 0.08;
    pose.armBias = ARM_BIAS_OVER_SURFACE;
    pose.hands = [-1, 1].map(function (side, handIndex) {
      const motion = handMotion(performer.hands[handIndex], clock, [side * 0.2, 0.72, 0.36], 0.24, 0.07);
      return drawStick(group, motion, [side * 0.3, 1, 0]);
    });
    drawFigure(group, group, performer, pose);
  }

  function drawHangingTriangle(group, piece, size, flash, clock) {
    const poleX = piece.at[0] + size.halfWidth + 0.08;
    const hook = add(piece.at, [0, 0.09, 0]);
    group.line([[poleX, 0.02, piece.at[2]], [poleX, hook[1], piece.at[2]], hook], 0.02, COLOR_METAL, null, -0.05);
    group.line([hook, piece.at], 0.006, COLOR_DRUM_HEAD, null, 0);
    const swing = 0.2 * flash * Math.sin(clock.step * clock.stepSeconds * 40);
    function corner(offsetX, offsetY) { return add(piece.at, [offsetX, offsetY, offsetY * swing]); }
    // The rod is one bent piece of metal whose ends do not meet, so one bottom corner stays open.
    const rod = [
      corner(-size.halfWidth * 0.88, -size.depth * 0.88),
      corner(0, 0),
      corner(size.halfWidth, -size.depth),
      corner(-size.halfWidth * 0.8, -size.depth),
    ];
    group.line(rod, 0.02, mixColor(COLOR_METAL, COLOR_HIT_FLASH, 0.35 + 0.65 * flash), COLOR_OUTLINE, 0);
  }

  function drawPercussionPiece(group, piece, performer, clock) {
    const size = PERCUSSION_PIECES[piece.shape];
    const flash = flashLevel(piece.hits, clock);
    if (piece.shape === 'triangle') {
      drawHangingTriangle(group, piece, size, flash, clock);
      return;
    }
    const woodColor = mixColor(COLOR_WOOD, COLOR_HIT_FLASH, 0.6 * flash);
    if (piece.shape === 'block' || piece.shape === 'clave') {
      group.line([[piece.at[0], 0.02, piece.at[2]], add(piece.at, [0, -0.05, 0])], 0.02, COLOR_METAL, null, -0.05);
    }
    if (piece.shape === 'block') {
      drawBox(group, add(piece.at, [-size.halfWidth, -size.depth, -size.halfLength]), add(piece.at, [size.halfWidth, 0, size.halfLength]),
        COLOR_WOOD, woodColor, 0);
      return;
    }
    if (piece.shape === 'clave') {
      drawCylinder(group, add(piece.at, [size.halfWidth, -size.radius, 0]), [1, 0, 0], size.radius, 2 * size.halfWidth, woodColor, COLOR_WOOD);
      return;
    }
    [-1, 1].forEach(function (side) {
      const legFoot = [piece.at[0] + side * 0.14, 0.02, piece.at[2]];
      group.line([legFoot, add(piece.at, [side * size.radius / 2, -size.depth, 0])], 0.02, COLOR_METAL, null, -0.05);
    });
    drawCylinder(group, piece.at, [0, 1, 0], size.radius, size.depth, performer.color, mixColor(COLOR_DRUM_HEAD, performer.color, 0.75 * flash));
  }

  function drawAgogo(group, performer, clock) {
    const hub = add(AGOGO.grip, [0, 0.03, 0]);
    performer.agogoBells.forEach(function (bell) {
      const flash = flashLevel(bell.hits, clock);
      const mouth = circlePoints(agogoBellPoint(bell, bell.length, 0), bell.mouthRadius, bell.axis, 16);
      const narrowEnd = circlePoints(bell.apex, bell.mouthRadius * 0.3, bell.axis, 16);
      group.prism(mouth, narrowEnd, mixColor(COLOR_METAL, COLOR_HIT_FLASH, flash), COLOR_OUTLINE, 0.02);
      group.line([bell.apex, hub], 0.012, COLOR_METAL, null, 0.02);
    });
    group.line([AGOGO.grip, add(AGOGO.grip, [0, -0.06, 0])], 0.018, COLOR_METAL, null, 0.02);
  }

  function drawPercussionist(group, performer, clock) {
    if (isAgogoStyle(performer.style)) {
      drawAgogo(group, performer, clock);
    } else {
      performer.pieces.forEach(function (piece) { drawPercussionPiece(group, piece, performer, clock); });
    }
    const pose = bodyPose(performer, clock, STANDING_HIP_Y, 0);
    pose.armBias = ARM_BIAS_OVER_SURFACE;
    pose.hands = [-1, 1].map(function (side, handIndex) {
      if (isAgogoStyle(performer.style) && handIndex === 1) {
        return AGOGO.grip;
      }
      const motion = handMotion(performer.hands[handIndex], clock, [side * 0.24, 1.0, 0.24], 0.17, 0.05);
      const hand = add(motion.base, motion.offset);
      if (motion.hit && motion.hit.isShaker) {
        group.ball(add(hand, [0, 0.03, 0.05]), 0.06, performer.color, COLOR_OUTLINE, 0.03);
      }
      if (motion.hit && motion.hit.beater) {
        const isMetalBeater = motion.hit.beater === PERCUSSION_PIECES.triangle.beater;
        group.line([hand, add(hand, motion.hit.beater)], 0.016, isMetalBeater ? COLOR_METAL : COLOR_STICK, null, ARM_BIAS_OVER_SURFACE);
      }
      return hand;
    });
    drawFigure(group, group, performer, pose);
  }

  function flatQuad(centerX, halfWidth, nearZ, farZ, y) {
    return [[centerX - halfWidth, y, farZ], [centerX - halfWidth, y, nearZ], [centerX + halfWidth, y, nearZ], [centerX + halfWidth, y, farZ]];
  }

  function drawKeys(group, performer, clock) {
    const layout = performer.keyboard;
    const isMallet = performer.kind === 'mallet';
    const keyHalfWidth = layout.halfWidth / (layout.highMidi - layout.lowMidi);
    const soundingMidi = new Set();
    performer.allHits.forEach(function (note) {
      const litSteps = isMallet ? HIT_FLASH_SECONDS / clock.stepSeconds : note.until - note.step;
      if (clock.started && note.midi !== null && clock.step >= note.step && clock.step < note.step + litSteps) {
        soundingMidi.add(clamp(note.midi, layout.lowMidi, layout.highMidi));
      }
    });
    const pieces = [];
    if (!isMallet) {
      pieces.push({ points: flatQuad(0, layout.halfWidth, layout.nearZ, layout.farZ, layout.surfaceY), color: COLOR_WHITE_KEYS });
    }
    for (let midi = layout.lowMidi; midi <= layout.highMidi; midi++) {
      const isBlack = BLACK_PITCH_CLASSES.includes(midi % 12);
      const isSounding = soundingMidi.has(midi);
      const centerX = keyX(layout, midi);
      if (isMallet) {
        const barRatio = (midi - layout.lowMidi) / (layout.highMidi - layout.lowMidi);
        const halfLength = 0.2 - 0.1 * barRatio;
        const centerZ = (layout.nearZ + layout.farZ) / 2;
        pieces.push({
          points: flatQuad(centerX, keyHalfWidth * 0.8, centerZ - halfLength, centerZ + halfLength, layout.surfaceY),
          color: isSounding ? performer.color : COLOR_WOOD,
        });
      } else if (isBlack || isSounding) {
        const nearZ = isBlack ? layout.nearZ + (layout.farZ - layout.nearZ) * 0.4 : layout.nearZ;
        pieces.push({
          points: flatQuad(centerX, keyHalfWidth * (isBlack ? 0.7 : 1), nearZ, layout.farZ, layout.surfaceY + 0.005),
          color: isSounding ? performer.color : COLOR_BLACK_KEY,
        });
      }
    }
    group.mosaic(pieces, 0.1);
  }

  function drawSynthPanel(group, performer, clock) {
    const layout = performer.keyboard;
    const pieces = [{ points: flatQuad(0, layout.halfWidth, layout.nearZ, SYNTH_PANEL.panelFarZ, layout.surfaceY), color: COLOR_BLACK_KEY }];
    const knobRadius = Math.min(0.028, performer.pads[0].halfSize * 0.8);
    performer.pads.forEach(function (pad) {
      const near = clock.started && pad.spans.length > 0 ? findNeighbors(pad.spans, clock) : null;
      const litSpan = near && near.sinceRelease < 0 ? near.previous : null;
      pieces.push({
        points: flatQuad(pad.x, pad.halfSize, SYNTH_PANEL.padZ - pad.halfSize, SYNTH_PANEL.padZ + pad.halfSize, layout.surfaceY + 0.005),
        color: litSpan ? mixColor(performer.color, COLOR_HIT_FLASH, flashLevel(pad.events, clock)) : COLOR_DARK_PART,
      });
      // The knob turns from its low stop to its high stop over a fast run, and waits at its low stop otherwise.
      const turnedRatio = litSpan && litSpan.isFastRun
        ? clamp(near.sinceHit / clock.stepSeconds / (litSpan.until - litSpan.step), 0, 1)
        : 0;
      const pointerAngle = SYNTH_KNOB_HALF_TURN * (2 * turnedRatio - 1);
      const knobTop = [pad.x, layout.surfaceY + SYNTH_PANEL.knobHeight, SYNTH_PANEL.knobZ];
      const knobRim = circlePoints(knobTop, knobRadius, [0, 1, 0], 16);
      group.prism(knobRim, knobRim.map(function (point) { return [point[0], layout.surfaceY, point[2]]; }), COLOR_METAL, COLOR_METAL, SYNTH_KNOB_BIAS);
      group.line(
        [add(knobTop, [0, 0.002, 0]), add(knobTop, [-Math.sin(pointerAngle) * knobRadius, 0.002, Math.cos(pointerAngle) * knobRadius])],
        0.008, COLOR_OUTLINE, null, SYNTH_KNOB_BIAS + 0.02
      );
    });
    group.mosaic(pieces, 0.1);
  }

  function drawGrandPiano(group, performer) {
    const outline = [[-0.7, GRAND_CASE_FRONT_Z], [-0.66, 1.0], [-0.36, 1.18], [-0.02, 1.38], [0.2, 1.72], [0.44, 1.95], [0.7, 1.9], [0.7, GRAND_CASE_FRONT_Z]];
    const top = outline.map(function (point) { return [point[0], 0.98, point[1]]; });
    const bottom = outline.map(function (point) { return [point[0], 0.68, point[1]]; });
    const beyondKeyboard = group.createFarSide([0, 0, GRAND_CASE_FRONT_Z], [0, 0, -1]);
    beyondKeyboard.prism(top, bottom, COLOR_DARK_PART, mixColor(COLOR_WOOD, COLOR_CYMBAL, 0.3), 0);
    beyondKeyboard.polygon([[0.7, 0.99, 0.5], [0.7, 0.99, 1.9], [0.0, 1.75, 1.75], [0.0, 1.75, 0.55]], mixColor(performer.color, COLOR_OUTLINE, 0.25), 0);
    beyondKeyboard.line([[-0.3, 0.98, 1.1], [0.0, 1.75, 1.1]], 0.02, COLOR_METAL, null, 0);
    drawBox(group, [-0.7, 0.64, 0.28], [0.7, 0.735, GRAND_CASE_FRONT_Z], COLOR_DARK_PART, COLOR_DARK_PART, 0);
    [[-0.6, 0.55], [0.6, 0.55], [0.45, 1.75]].forEach(function (legAt) {
      beyondKeyboard.line([[legAt[0], 0.02, legAt[1]], [legAt[0], 0.68, legAt[1]]], 0.06, COLOR_DARK_PART, null, -0.1);
    });
    drawBox(group, [-0.35, SEATED_HIP_Y - 0.13, -0.25], [0.35, SEATED_HIP_Y - 0.05, 0.05], COLOR_DARK_PART, COLOR_DARK_PART, -0.05);
    [-0.3, 0.3].forEach(function (legX) {
      group.line([[legX, 0.02, -0.1], [legX, SEATED_HIP_Y - 0.13, -0.1]], 0.03, COLOR_DARK_PART, null, -0.1);
    });
  }

  function drawKeyboardStand(group, performer) {
    const layout = performer.keyboard;
    const isMallet = performer.kind === 'mallet';
    const caseDepth = isMallet ? 0.02 : 0.09;
    const standZ = (layout.nearZ + layout.farZ) / 2;
    const standX = layout.halfWidth * 0.75;
    [-1, 1].forEach(function (side) {
      group.line([[side * standX, 0.02, standZ], [-side * standX, layout.surfaceY - caseDepth, standZ]], 0.03, COLOR_METAL, null, -0.05);
    });
    if (!isMallet) {
      drawBox(
        group,
        [-layout.halfWidth - 0.05, layout.surfaceY - caseDepth, layout.nearZ - 0.01],
        [layout.halfWidth + 0.05, layout.surfaceY - 0.005, layout.farZ + 0.1],
        performer.color, performer.color, 0
      );
    }
  }

  function drawKeyboardPlayer(group, performer, clock) {
    const layout = performer.keyboard;
    const isPiano = performer.kind === 'piano';
    const isMallet = performer.kind === 'mallet';
    if (isPiano) {
      drawGrandPiano(group, performer);
    } else {
      drawKeyboardStand(group, performer);
    }
    if (performer.kind === 'synth') {
      drawSynthPanel(group, performer, clock);
    } else {
      drawKeys(group, performer, clock);
    }

    const pose = bodyPose(performer, clock, isPiano ? SEATED_HIP_Y : STANDING_HIP_Y, isPiano ? -0.12 : 0);
    if (isPiano) {
      // The pedal foot ends at the front of the case, because the case is drawn as a whole before or after the pianist.
      pose.feet = [[-0.1, 0.05, GRAND_CASE_FRONT_Z - TOE_LENGTH], [0.14, 0.05, 0.3]];
    }
    pose.lean = 0.08 + 0.03 * pose.energy;
    pose.armBias = ARM_BIAS_OVER_SURFACE;
    pose.hands = [-1, 1].map(function (side, handIndex) {
      const rest = [side * 0.2, layout.surfaceY + 0.1, layout.nearZ];
      const motion = handMotion(performer.hands[handIndex], clock, rest, isMallet ? 0.2 : 0.07, isMallet ? 0.08 : 0.035);
      return isMallet
        ? drawStick(group, motion, [side * 0.2, 1.4, 0])
        : add(add(motion.base, motion.offset), [0, 0.03, -0.03]);
    });
    drawFigure(group, group, performer, pose);
  }

  // Corner cutting (Chaikin): each pass replaces every corner with two points, which rounds the outline.
  function roundCorners(outline, passCount) {
    let rounded = outline;
    for (let passIndex = 0; passIndex < passCount; passIndex++) {
      rounded = rounded.reduce(function (points, current, pointIndex, source) {
        const next = source[(pointIndex + 1) % source.length];
        return points.concat([
          [current[0] * 0.75 + next[0] * 0.25, current[1] * 0.75 + next[1] * 0.25],
          [current[0] * 0.25 + next[0] * 0.75, current[1] * 0.25 + next[1] * 0.75],
        ]);
      }, []);
    }
    return rounded;
  }

  const ELECTRIC_BODY_OUTLINE = roundCorners([
    [0.25, 0.2], [0.12, 0.06], [0.02, 0.12], [-0.18, 0.22], [-0.33, 0.13], [-0.33, -0.13],
    [-0.18, -0.23], [0.02, -0.12], [0.1, -0.12], [0.22, -0.2], [0.14, -0.03],
  ], 2);

  // A pinch above 0 narrows the middle into a guitar waist.
  function roundOutline(halfLength, halfHeight, pinch) {
    const points = [];
    for (let pointIndex = 0; pointIndex < 24; pointIndex++) {
      const angle = FULL_TURN * pointIndex / 24;
      const along = Math.cos(angle);
      const waist = 1 - pinch * Math.exp(-Math.pow((along - 0.15) / 0.3, 2));
      points.push([along * halfLength, Math.sin(angle) * halfHeight * waist]);
    }
    return points;
  }

  const STRING_BODY_OUTLINES = {
    electric: ELECTRIC_BODY_OUTLINE,
    bass: ELECTRIC_BODY_OUTLINE,
    acoustic: roundOutline(0.27, 0.19, 0.22),
    banjo: roundOutline(0.17, 0.17, 0),
  };

  // Each strum crosses the strings at its note's time, alternating down and up.
  function strumPosition(performer, clock) {
    if (!clock.started || performer.frets.length === 0) {
      return STRUM_HALF_TRAVEL;
    }
    const near = findNeighbors(performer.frets, clock);
    const side = near.previousIndex % 2 === 0 ? -1 : 1;
    if (near.sinceHit < STRUM_HALF_SECONDS) {
      return STRUM_HALF_TRAVEL * side * (2 * smooth(0.5 + 0.5 * near.sinceHit / STRUM_HALF_SECONDS) - 1);
    }
    if (near.untilNext < STRUM_HALF_SECONDS) {
      return STRUM_HALF_TRAVEL * side * (1 - 2 * smooth(0.5 - 0.5 * near.untilNext / STRUM_HALF_SECONDS));
    }
    return STRUM_HALF_TRAVEL * side;
  }

  function drawStringPlayer(group, performer, clock) {
    const pose = bodyPose(performer, clock, STANDING_HIP_Y, 0);
    const bodyShift = [pose.sway * 0.5, pose.hip[1] - STANDING_HIP_Y, 0];
    const neck = performer.neck;
    const acrossNeck = normalize([-neck.axis[1], neck.axis[0], 0]);
    const bodyCenter = add([-0.1, 0.99, 0.19], bodyShift);
    function bodyPoint(along, across, z) {
      return add(add(bodyCenter, scale(neck.axis, along)), add(scale(acrossNeck, across), [0, 0, z]));
    }
    const outline = STRING_BODY_OUTLINES[performer.style];
    const bodyFront = outline.map(function (point) { return bodyPoint(point[0], point[1], 0.03); });
    // The anchor lies in front of the guitar, so that a camera at the side does not draw the torso over it.
    const guitar = group.createStack(bodyFront, bodyPoint(0, 0, 0.2));
    guitar.prism(
      bodyFront,
      outline.map(function (point) { return bodyPoint(point[0], point[1], -0.03); }),
      mixColor(performer.color, COLOR_OUTLINE, 0.4), performer.color, 0
    );
    if (performer.style === 'acoustic') {
      guitar.polygon(circlePoints(bodyPoint(0.06, 0, 0.035), 0.05, [0, 0, 1], 16), COLOR_OUTLINE, 0);
    }
    const neckEnd = add(neck.end, bodyShift);
    const stringColor = mixColor(COLOR_METAL, COLOR_HIT_FLASH, flashLevel(performer.frets, clock));
    guitar.line([bodyPoint(0.14, 0, 0.035), neckEnd], 0.045, COLOR_WOOD, null, 0);
    guitar.line([neckEnd, add(neckEnd, scale(neck.axis, 0.13))], 0.075, performer.color, null, 0);
    guitar.line([bodyPoint(-0.14, 0, 0.04), add(neckEnd, [0, 0, 0.02])], 0.012, stringColor, null, 0);

    const fretHand = handMotion(performer.frets, clock, lerp(neck.base, neck.end, 0.6), 0, 0);
    pose.hands = [
      bodyPoint(-0.05, strumPosition(performer, clock), 0.08),
      add(add(fretHand.base, bodyShift), [0, 0, 0.03]),
    ];
    const joints = drawFigure(group, guitar, performer, pose);
    group.line([bodyPoint(-0.22, 0.05, 0), add(joints.neck, [0.06, -0.01, 0.04]), bodyPoint(0.18, 0.1, 0)], 0.02, COLOR_DARK_PART, null, 0.03);
  }

  function drawHornPlayer(group, performer, clock) {
    const pose = bodyPose(performer, clock, STANDING_HIP_Y, 0);
    const raised = engagement(performer.allHits, clock, 0.25);
    const flash = flashLevel(performer.allHits, clock);
    const mouthpiece = add(lerp([0, 1.12, 0.22], HORN_RAISED_MOUTHPIECE, raised), [pose.sway, 0, pose.nod]);
    const direction = normalize(lerp([0.1, -0.8, 0.5], [0, HORN_RAISED_SLOPE + 0.12 * flash, 1], raised));
    const bell = add(mouthpiece, scale(direction, 0.48));
    const grip = add(mouthpiece, scale(direction, HORN_GRIP_DISTANCE));
    group.line([mouthpiece, bell], 0.035, performer.color, COLOR_OUTLINE, 0.02);
    group.line([add(grip, [0, -0.09, 0]), add(grip, scale(direction, 0.14)), grip], 0.025, performer.color, null, 0.02);
    group.polygon(circlePoints(bell, 0.09, direction, 16), mixColor(performer.color, COLOR_HIT_FLASH, 0.5 * flash), 0.03);
    pose.hands = [add(grip, [-0.04, -0.05, 0]), add(grip, [0.04, -0.08, -0.03])];
    drawFigure(group, group, performer, pose);
  }

  function drawSinger(group, performer, clock) {
    const pose = bodyPose(performer, clock, STANDING_HIP_Y, 0);
    const isSounding = clock.started && performer.allHits.length > 0 && findNeighbors(performer.allHits, clock).sinceRelease < 0;
    const standFoot = [0, 0.03, 0.4];
    const microphone = [0, 1.54, 0.3];
    group.polygon(circlePoints(standFoot, 0.16, [0, 1, 0], 16), COLOR_METAL, -0.05);
    group.line([standFoot, microphone], 0.022, COLOR_METAL, null, 0);
    group.ball(microphone, 0.045, performer.color, COLOR_OUTLINE, 0);
    pose.hands = [[-0.03, 1.4, 0.32], [0.04, 1.28 + 0.1 * pose.energy * (1 - pose.onBeat), 0.34]];
    const joints = drawFigure(group, group, performer, pose);
    joints.head.ball(add(joints.face, [0, -0.07, HEAD_RADIUS]), isSounding ? 0.04 : 0.014, COLOR_OUTLINE, null, 0);
  }

  const PERFORMER_DRAWERS = {
    drums: drawDrummer,
    percussion: drawPercussionist,
    keys: drawKeyboardPlayer,
    synth: drawKeyboardPlayer,
    piano: drawKeyboardPlayer,
    mallet: drawKeyboardPlayer,
    bass: drawStringPlayer,
    guitar: drawStringPlayer,
    horn: drawHornPlayer,
    vocal: drawSinger,
  };

  // --- Cameras ---

  function cameraBasis(forward) {
    const right = normalize(cross(forward, [0, 1, 0]));
    return { forward: forward, right: right, up: cross(right, forward) };
  }

  // Nearest camera position along a direction that keeps every point inside the frame, for any window shape.
  function frameShot(points, direction, aspect) {
    const target = [0, 1, 2].map(function (axisIndex) {
      const values = points.map(function (point) { return point[axisIndex]; });
      return (Math.min.apply(null, values) + Math.max.apply(null, values)) / 2;
    });
    const outward = normalize(direction);
    const basis = cameraBasis(scale(outward, -1));
    const halfTangentY = Math.tan(CAMERA_FOV / 2);
    const halfTangentX = halfTangentY * aspect;
    const distance = Math.max.apply(null, points.map(function (point) {
      const offset = subtract(point, target);
      return Math.max(
        Math.abs(dot(offset, basis.right)) / halfTangentX,
        Math.abs(dot(offset, basis.up)) / halfTangentY
      ) - dot(offset, basis.forward);
    }));
    return { position: add(target, scale(outward, distance * CAMERA_FRAME_MARGIN)), target: target };
  }

  function createProjector(shot, width, height) {
    const basis = cameraBasis(normalize(subtract(shot.target, shot.position)));
    const focalPixels = height / 2 / Math.tan(CAMERA_FOV / 2);
    function depthOf(point) {
      return dot(subtract(point, shot.position), basis.forward);
    }
    // Returns null for a point behind the camera's near plane, which has no place on screen.
    function project(point) {
      const depth = depthOf(point);
      if (depth < CAMERA_NEAR) {
        return null;
      }
      const offset = subtract(point, shot.position);
      return [
        width / 2 + dot(offset, basis.right) * focalPixels / depth,
        height / 2 - dot(offset, basis.up) * focalPixels / depth,
        depth,
      ];
    }
    return { project: project, depthOf: depthOf, focalPixels: focalPixels, position: shot.position };
  }

  function clipToNear(points, camera) {
    const clipDepth = CAMERA_NEAR * 1.01;
    const clipped = [];
    points.forEach(function (current, pointIndex) {
      const next = points[(pointIndex + 1) % points.length];
      const currentDepth = camera.depthOf(current) - clipDepth;
      const nextDepth = camera.depthOf(next) - clipDepth;
      if (currentDepth >= 0) {
        clipped.push(current);
      }
      if ((currentDepth >= 0) !== (nextDepth >= 0)) {
        clipped.push(lerp(current, next, currentDepth / (currentDepth - nextDepth)));
      }
    });
    return clipped;
  }

  // Alternates a stage camera with a close-up of someone who plays during that shot. The cut list depends only
  // on the song, so that everyone who opens the same link sees the same cuts.
  function buildDirectorShots(performers, totalSteps) {
    const shots = [];
    let lastCloseUpId = '';
    for (let startStep = 0; startStep < totalSteps; startStep += DIRECTOR_SHOT_STEPS) {
      const pairIndex = Math.floor(shots.length / 2);
      const playing = performers.filter(function (performer) {
        return performer.allHits.some(function (hit) {
          return hit.step >= startStep && hit.step < startStep + DIRECTOR_SHOT_STEPS;
        });
      });
      const fresh = playing.filter(function (performer) { return performer.id !== lastCloseUpId; });
      const candidates = fresh.length > 0 ? fresh : playing;
      if (shots.length % 2 === 0 || candidates.length === 0) {
        shots.push(DIRECTOR_WIDE_SHOTS[pairIndex % DIRECTOR_WIDE_SHOTS.length]);
      } else {
        lastCloseUpId = candidates[pairIndex % candidates.length].id;
        shots.push(lastCloseUpId);
      }
    }
    return shots;
  }

  const AUDIENCE_SPACING = 0.58;
  const AUDIENCE_DROP = 1.65;
  const AUDIENCE_COLORS = ['#344a70', '#233656', '#182740', '#0e192c'];
  const LIGHT_COLORS = ['#64eaff', '#ffba68', '#fa86c9', '#a29cff'];

  function seatAudience(floor) {
    const spectators = [];
    const columns = Math.ceil(floor.halfWidth / AUDIENCE_SPACING);
    for (let row = 0; row < AUDIENCE_COLORS.length; row++) {
      for (let column = -columns; column <= columns; column++) {
        const random = trait => seededRandom([row, column, trait].join('|'));
        const across = (column + (row % 2) / 2) * AUDIENCE_SPACING;
        const depth = floor.nearZ + (row + 0.65) * AUDIENCE_SPACING;
        spectators.push({
          base: [across, -AUDIENCE_DROP, depth],
          yaw: Math.PI + Math.atan2(across, depth),
          color: AUDIENCE_COLORS[row],
          phase: FULL_TURN * random('phase'),
          height: STANDING_HIP_Y + TORSO + (random('height') - 0.5) * 0.16,
          waving: random('wave') < 0.55,
          side: random('side') < 0.5 ? -1 : 1,
          light: random('light') < 0.55 ? LIGHT_COLORS[Math.floor(random('color') * LIGHT_COLORS.length)] : null,
        });
      }
    }
    return spectators;
  }

  function audiencePose(person, beat) {
    const sway = 0.075 * Math.sin(beat * Math.PI / 2 + person.phase);
    const bounce = 0.035 * Math.cos(beat * FULL_TURN + person.phase * 0.25);
    const neck = [sway, person.height + bounce, 0];
    return { sway, bounce, neck };
  }

  function audienceArm(pose, side, raised) {
    const shoulder = add(pose.neck, [side * SHOULDER_HALF_WIDTH, -0.07, 0]);
    const hand = add(shoulder, raised
      ? [side * 0.14 + pose.sway * 1.8, 0.46 + pose.bounce, 0.13]
      : [side * 0.03, -0.41, 0.23]);
    const arm = bendLimb(shoulder, hand, UPPER_ARM, FOREARM, [side, -0.5, -1]);
    return { shoulder, ...arm };
  }

  function drawSpectator(group, person, beat, raisedArm) {
    const pose = audiencePose(person, beat);
    const { sway, neck, bounce } = pose;
    const hip = [0, STANDING_HIP_Y + bounce, 0];
    const rim = '#54749b';
    for (const side of [-1, 1]) {
      const raised = raisedArm && side === person.side;
      const arm = audienceArm(pose, side, raised);
      group.line([neck, arm.shoulder, arm.joint, arm.end], 0.082, person.color, null, 0);
      group.line([hip, [side * 0.13, 0.06, 0]], 0.13, person.color, null, 0);
      if (raised && person.light) {
        group.line([arm.end, add(arm.end, [sway, 0.19, 0])], 0.034, person.light, null, 0);
      }
    }
    group.line([hip, add(neck, [0, -0.14, 0])], 0.35, person.color, null, 0);
    group.line([neck, add(neck, [0, 0.12, 0])], 0.12, person.color, null, 0);
    group.ball(add(neck, [0, 0.17, 0]), HEAD_RADIUS, person.color, rim, 0.1);
  }

  const ARM_RAISED_SECONDS = 0.32;
  const FLIGHT_SECONDS = 1.12;
  const GRAVITY = 9.81;
  const BALL_RADIUS = 0.09;
  const LANDING_SECONDS = 0.35;
  const THROW_COLORS = ['#ff624f', '#ffbb46', '#94e6a8'];

  function drawThrows(throws, camera, floor, groups) {
    for (const { person, time, index } of throws) {
      const release = audiencePose(person, 0);
      const origin = toWorld(person, audienceArm(release, person.side, true).end);
      const target = [(seededRandom('aim' + index) - 0.5) * floor.halfWidth, BALL_RADIUS, floor.nearZ - FLOOR_MARGIN];
      const progress = Math.min(1, time / FLIGHT_SECONDS);
      const position = lerp(origin, target, progress);
      position[1] += GRAVITY * time * Math.max(0, FLIGHT_SECONDS - time) / 2;
      const object = createGroup({ base: position, yaw: time * FULL_TURN }, camera);
      const radius = BALL_RADIUS * (1 - Math.max(0, time - FLIGHT_SECONDS) / LANDING_SECONDS);
      object.ball([0, 0, 0], radius, THROW_COLORS[index % THROW_COLORS.length], COLOR_OUTLINE, 0);
      object.ball([radius * 0.45, radius * 0.65, 0], radius * 0.32, '#fff1c6', null, 0.03);
      groups.push(object);
    }
  }

  // options.canvas: the canvas element to draw on.
  // options.getPlayback(): returns { started, loops, audience, aldo, elapsedSteps, stepSeconds }.
  // options.onLiveCameraChange(cameraId): reports which camera the picture comes from.
  // options.onLiveBarChange(barIndex): reports the bar, counted from 0, that the picture shows.
  function createPerformanceView(options) {
    const canvas = options.canvas;
    const context = canvas.getContext('2d');
    const prefersReducedMotion = rootScope.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let performers = [];
    let totalSteps = 0;
    let stagePoints = [];
    let audience = [];
    let throws = [];
    let throwIndex = 0;

    function seatFan(index, count) {
      const person = audience[Math.floor((index + 0.5) * audience.length / count)];
      person.light = null;
      const aisle = audience[audience.length - 1].base[0];
      return {
        pan: person.base[0] / aisle,
        throwAt(context, start) {
          if (!prefersReducedMotion) throws.push({ person, context, start, index: throwIndex++ });
        },
      };
    }

    function clearThrows() {
      throws = [];
    }
    let concertPoints = [];
    let floor = null;
    let directorShots = [];
    let cameraId = DEFAULT_CAMERA;
    let liveCameraId = '';
    let liveBarIndex = -1;
    let moveFromShot = null;
    let moveStartMs = 0;
    let lastShot = null;
    let frameRequestId = null;

    function setSong(performance, mutedInstruments) {
      totalSteps = performance.totalSteps;
      performers = assignPerformers(performance.instruments.map(function (instrument) {
        return Object.assign({ muted: mutedInstruments.includes(instrument.name) }, instrument);
      }), performance.songId);
      layoutStage(performers);
      performers.forEach(function (performer) {
        const notes = collectNotes(performer);
        performer.allHits = notes.map(function (note) {
          return { step: note.step, until: note.step + note.durationSteps, midi: note.midi };
        });
        const choreograph = CHOREOGRAPHERS[performer.kind];
        if (choreograph) {
          choreograph(performer, notes, performance.stepSeconds);
        }
      });
      stagePoints = performers.reduce(function (corners, performer) {
        return corners.concat(performerBoxCorners(performer));
      }, performers.length === 0 ? EMPTY_STAGE_CORNERS : []);
      const stageZ = stagePoints.map(function (point) { return point[2]; });
      floor = {
        halfWidth: Math.ceil(Math.max.apply(null, stagePoints.map(function (point) { return Math.abs(point[0]); })) + FLOOR_MARGIN),
        nearZ: Math.ceil(Math.max.apply(null, stageZ) + FLOOR_MARGIN),
        farZ: Math.floor(Math.min.apply(null, stageZ) - FLOOR_MARGIN),
      };
      audience = seatAudience(floor);
      clearThrows();
      concertPoints = stagePoints.concat([[0, -0.52, floor.nearZ + AUDIENCE_SPACING]]);
      directorShots = buildDirectorShots(performers, totalSteps);
      if (!hasCamera(cameraId)) {
        cameraId = DEFAULT_CAMERA;
      }
      liveCameraId = '';
      liveBarIndex = -1;
      lastShot = null;
      moveFromShot = null;
    }

    function getCameras() {
      return STAGE_CAMERAS.map(function (camera) {
        return { id: camera.id, label: camera.label, title: camera.title, color: null, instrumentNames: null };
      }).concat(performers.map(function (performer) {
        const names = performer.instruments.map(function (instrument) { return instrument.name; });
        return { id: performer.id, label: performer.label, title: 'Close-up: ' + names.join(', '), color: performer.color, instrumentNames: names };
      }));
    }

    function hasCamera(candidateId) {
      return getCameras().some(function (camera) { return camera.id === candidateId; });
    }

    function setCamera(nextCameraId) {
      if (!hasCamera(nextCameraId)) {
        throw new Error('Unknown camera: ' + nextCameraId);
      }
      if (nextCameraId === cameraId) {
        return;
      }
      cameraId = nextCameraId;
      moveFromShot = prefersReducedMotion ? null : lastShot;
      moveStartMs = rootScope.performance.now();
    }

    function resolveShot(shotCameraId, aspect, nowMs, widePoints) {
      if (shotCameraId === CAMERA_ORBIT) {
        const angle = nowMs / 1000 * ORBIT_RADIANS_PER_SECOND;
        return frameShot(widePoints, [Math.sin(angle), 0.35, Math.cos(angle)], aspect);
      }
      const stageCamera = STAGE_CAMERAS.find(function (camera) { return camera.id === shotCameraId; });
      if (stageCamera) {
        return frameShot(widePoints, stageCamera.direction, aspect);
      }
      const performer = performers.find(function (candidate) { return candidate.id === shotCameraId; });
      return frameShot(performerBoxCorners(performer), rotateToWorld(performer, KINDS[performer.kind].closeUp), aspect);
    }

    function readClock() {
      const playback = options.getPlayback();
      const step = playback.loops
        ? playback.elapsedSteps % totalSteps
        : Math.min(playback.elapsedSteps, totalSteps - 0.001);
      return { started: playback.started, audience: playback.audience, aldo: playback.aldo, step: step, totalSteps: totalSteps, stepSeconds: playback.stepSeconds };
    }

    function fitCanvas() {
      const pixelRatio = Math.min(MAX_PIXEL_RATIO, rootScope.devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * pixelRatio);
      const height = Math.round(canvas.clientHeight * pixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      return width > 0 && height > 0;
    }

    function drawBackdrop() {
      const backdrop = context.createLinearGradient(0, 0, 0, canvas.height);
      backdrop.addColorStop(0, COLOR_BACKDROP_TOP);
      backdrop.addColorStop(1, COLOR_BACKDROP_BOTTOM);
      context.fillStyle = backdrop;
      context.fillRect(0, 0, canvas.width, canvas.height);

    }

    function drawFloor(camera) {
      function traceFloorShape(points) {
        const visible = clipToNear(points, camera).map(camera.project);
        if (visible.length < 2) {
          return false;
        }
        tracePath(context, visible);
        context.closePath();
        return true;
      }

      const halfWidth = floor.halfWidth;
      if (traceFloorShape([[-halfWidth, 0, floor.nearZ], [halfWidth, 0, floor.nearZ], [halfWidth, 0, floor.farZ], [-halfWidth, 0, floor.farZ]])) {
        context.fillStyle = COLOR_FLOOR;
        context.fill();
      }
      context.strokeStyle = COLOR_FLOOR_LINE;
      context.lineWidth = 1;
      for (let lineX = -halfWidth; lineX <= halfWidth; lineX++) {
        if (traceFloorShape([[lineX, 0, floor.nearZ], [lineX, 0, floor.farZ]])) {
          context.stroke();
        }
      }
      for (let lineZ = floor.farZ; lineZ <= floor.nearZ; lineZ++) {
        if (traceFloorShape([[-halfWidth, 0, lineZ], [halfWidth, 0, lineZ]])) {
          context.stroke();
        }
      }
    }

    function chooseShot(clock, nowMs) {
      const shotCameraId = cameraId === CAMERA_DIRECTOR
        ? directorShots[Math.floor(clock.step / DIRECTOR_SHOT_STEPS)]
        : cameraId;
      if (shotCameraId !== liveCameraId) {
        liveCameraId = shotCameraId;
        options.onLiveCameraChange(liveCameraId);
      }
      const shot = resolveShot(shotCameraId, canvas.width / canvas.height, nowMs, clock.audience ? concertPoints : stagePoints);
      const moveRatio = (nowMs - moveStartMs) / 1000 / CAMERA_MOVE_SECONDS;
      if (!moveFromShot || moveRatio >= 1) {
        moveFromShot = null;
        return shot;
      }
      return {
        position: lerp(moveFromShot.position, shot.position, smooth(moveRatio)),
        target: lerp(moveFromShot.target, shot.target, smooth(moveRatio)),
      };
    }

    function drawFrame(nowMs) {
      if (!fitCanvas()) {
        return;
      }
      const clock = readClock();
      const barIndex = Math.floor(clock.step / STEPS_PER_BAR);
      if (barIndex !== liveBarIndex) {
        liveBarIndex = barIndex;
        options.onLiveBarChange(liveBarIndex);
      }
      lastShot = chooseShot(clock, nowMs);
      const camera = createProjector(lastShot, canvas.width, canvas.height);
      context.lineCap = 'round';
      context.lineJoin = 'round';
      drawBackdrop();
      const groups = performers.map(function (performer) {
        const group = createGroup(performer, camera);
        const spotColor = mixColor(COLOR_FLOOR, performer.color, 0.1 + 0.3 * flashLevel(performer.allHits, clock));
        if (performer.kind === 'drums') {
          drawBox(group, [-1.0, -RISER_HEIGHT, -0.6], [1.0, 0, 1.2], COLOR_RISER_SIDE, COLOR_RISER_TOP, UNDERLAY);
        }
        group.polygon(circlePoints([0, 0.005, 0.3], KINDS[performer.kind].spotRadius, [0, 1, 0], 28), spotColor, UNDERLAY);
        PERFORMER_DRAWERS[performer.kind](group, performer, clock);
        return group;
      });
      const closeUpIndex = performers.findIndex(function (performer) { return performer.id === liveCameraId; });
      const closeUpDepth = closeUpIndex === -1 ? -Infinity : groups[closeUpIndex].depth;
      const belowStage = [];
      for (const event of throws) event.time = event.context.currentTime - event.start;
      if (throws.length) throws = throws.filter(event => event.time < FLIGHT_SECONDS + LANDING_SECONDS);
      const visibleThrows = throws.filter(event => event.time >= 0);
      if (clock.audience && closeUpIndex === -1) {
        const beat = clock.aldo || prefersReducedMotion ? 0 : clock.step / STEPS_PER_BEAT;
        for (const person of audience) {
          const group = createGroup(person, camera);
          const raisedArm = clock.aldo
            ? visibleThrows.some(event => event.person === person && event.time < ARM_RAISED_SECONDS)
            : person.waving;
          drawSpectator(group, person, beat, raisedArm);
          if (camera.position[2] < floor.nearZ) belowStage.push(group);
          else groups.push(group);
        }
      }
      belowStage.sort((first, second) => second.depth - first.depth).forEach(group => group.render(context));
      drawFloor(camera);
      if (clock.aldo && !prefersReducedMotion && closeUpIndex === -1) {
        drawThrows(visibleThrows, camera, floor, groups);
      }
      const drawOrder = groups.slice().sort(function (first, second) { return second.depth - first.depth; });
      drawOrder.forEach(function (group) {
        // In a close-up, whoever stands between the camera and its subject turns into a ghost.
        context.globalAlpha = group.depth < closeUpDepth ? GHOST_ALPHA : 1;
        group.render(context);
      });
      context.globalAlpha = 1;
    }

    function runFrame(nowMs) {
      frameRequestId = rootScope.requestAnimationFrame(runFrame);
      drawFrame(nowMs);
    }

    function start() {
      if (floor === null) {
        throw new Error('Call setSong before starting the performance view.');
      }
      if (frameRequestId === null) {
        frameRequestId = rootScope.requestAnimationFrame(runFrame);
      }
    }

    function stop() {
      if (frameRequestId !== null) {
        rootScope.cancelAnimationFrame(frameRequestId);
        frameRequestId = null;
      }
    }

    return {
      seatFan,
      clearThrows,
      setSong: setSong,
      getCameras: getCameras,
      hasCamera: hasCamera,
      getCamera: function () { return cameraId; },
      setCamera: setCamera,
      start: start,
      stop: stop,
    };
  }

  rootScope.PerformanceView = { create: createPerformanceView, DEFAULT_CAMERA: DEFAULT_CAMERA };
}(window));

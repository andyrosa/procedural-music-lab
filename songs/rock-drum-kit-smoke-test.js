(function (rootScope) {
  'use strict';

  rootScope.AudioEngine.registerSong({
    id: 'rock-drum-kit-smoke-test',
    title: 'Rock Drum Kit Smoke Test',
    keyLabel: 'Unpitched',
    description: 'Thirteen-voice rock drum kit with cowbell and ride edge swept left to right, one section per drum piece',
    metrics: { engineHash: 'faf9387f', songHash: '17c4c5b4', integratedLufs: -17.2, maxMomentaryLufs: -9.6, bandPower: [[0, 0, 47], [0, 19, 60], [0, 39, 59], [71, 66, 0], [44, 60, 60], [0, 69, 22], [100, 59, 0], [79, 56, 0], [11, 75, 3], [84, 43, 0], [0, 26, 46], [0, 66, 43], [0, 54, 58]] },
    reverbSend: 0.22,
    delaySend: 0.0,
    instruments: {
      ...rootScope.AudioEngine.getRockDrumKit(),
      rideEdge: { preset: 'rock-ride-edge' },
    },
    score: {
      bpm: 120,
      patterns: {
        hihatClosedDemo: { inst: 'hihatClosed', vel: 0.22, durSec: 0.06, accentDurSec: 0.09, play: 'X.x. x.x. X.x. ....' },
        hihatOpenDemo: { inst: 'hihatOpen', vel: 0.22, durSec: 0.45, play: 'X... .... X... ....' },
        crashDemo: { inst: 'crash', vel: 0.22, durSec: 0.85, play: 'X... .... .... ....' },
        highTomDemo: { inst: 'highTom', vel: 0.34, durSec: 0.20, play: 'X... x... X... ....' },
        snareDemo: { inst: 'snare', vel: 0.32, durSec: 0.15, play: 'X... x... X... ....' },
        snareRimDemo: { inst: 'snareRim', vel: 0.32, durSec: 0.08, play: 'X... x... X... ....' },
        kickDemo: { inst: 'kick', vel: 0.44, durSec: 0.18, play: 'X... x... X... ....' },
        midTomDemo: { inst: 'midTom', vel: 0.34, durSec: 0.22, play: 'X... x... X... ....' },
        cowbellDemo: { inst: 'cowbell', vel: 0.34, durSec: 0.18, play: 'X... x... X.x. ....' },
        floorTomDemo: { inst: 'floorTom', vel: 0.38, durSec: 0.26, play: 'X... x... X... ....' },
        rideDemo: { inst: 'ride', vel: 0.22, durSec: 0.28, accentDurSec: 0.36, play: 'X... x... X... ....' },
        rideBellDemo: { inst: 'rideBell', vel: 0.28, durSec: 0.34, accentDurSec: 0.44, play: 'X... x... X... ....' },
        rideEdgeDemo: { inst: 'rideEdge', vel: 0.24, durSec: 0.68, accentDurSec: 0.82, play: 'X... .... x... ....' },
      },
      sections: [
        { name: 'Hi-Hat Closed', bars: 1, tracks: ['hihatClosedDemo'] },
        { name: 'Hi-Hat Open', bars: 1, tracks: ['hihatOpenDemo'] },
        { name: 'Crash', bars: 1, tracks: ['crashDemo'] },
        { name: 'High Tom', bars: 1, tracks: ['highTomDemo'] },
        { name: 'Snare', bars: 1, tracks: ['snareDemo'] },
        { name: 'Snare Rim', bars: 1, tracks: ['snareRimDemo'] },
        { name: 'Kick', bars: 1, tracks: ['kickDemo'] },
        { name: 'Mid Tom', bars: 1, tracks: ['midTomDemo'] },
        { name: 'Cowbell', bars: 1, tracks: ['cowbellDemo'] },
        { name: 'Floor Tom', bars: 1, tracks: ['floorTomDemo'] },
        { name: 'Ride', bars: 1, tracks: ['rideDemo'] },
        { name: 'Ride Bell', bars: 1, tracks: ['rideBellDemo'] },
        { name: 'Ride Edge', bars: 1, tracks: ['rideEdgeDemo'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

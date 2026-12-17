(function (rootScope) {
  'use strict';

  // Bars 45–46 of Shout at the original tempo. Keep both passes identical
  // in the score so only the routing changes between them.
  function soloPhrase(inst) {
    const events = [
      { at: 0, note: 65, dur: .92, vel: .27 },
      { at: 1, note: 65, dur: 1, vel: .31, graceOffset: .009 },
      { at: 2, note: 67, dur: 1.78, vel: .34, graceOffset: .009 },
      { at: 4, note: 72, dur: 1.89, vel: .32 },
      { at: 6, note: 72, dur: 7.9, vel: .37, bendTo: 74.25, bendSec: .028, vibratoCents: 6 },
      { at: 14, note: 65, dur: 1.85, vel: .28, graceOffset: .009 },
      { at: 16, note: 65, dur: 1.65, vel: .28 },
      { at: 18, note: 67, dur: 1.84, vel: .32, graceOffset: .009 },
      { at: 20, note: 69, dur: 4.53, vel: .34, bendTo: 70.16, bendSec: .063, vibratoCents: 4 },
      { at: 25, note: 67, dur: 1.79, vel: .28, graceOffset: .009 },
      { at: 27, note: 69.8, dur: 4.69, vel: .34, bendTo: 70.12, bendSec: .084, vibratoCents: 6 },
    ];
    return { bars: 2, events: events.map(event => ({ inst, ...event })) };
  }

  rootScope.AudioEngine.registerSong({
    id: 'electric-guitar-smoke-test',
    title: 'Electric Guitar Smoke Test',
    keyLabel: 'G minor',
    description: 'Direct electric guitar with the amp and cabinet bypassed. The Shout phrase plays dry at bar 7 and with reverb and delay at bar 9.',
    metrics: { engineHash: 'b8962171', songHash: '2a3ac4c7', integratedLufs: -15.5, maxMomentaryLufs: -10.5, bandPower: [[80, 93, 40], [51, 96, 52], [89, 98, 40], [87, 97, 41], [21, 89, 46], [23, 90, 44], [55, 99, 56], [53, 98, 52], [56, 100, 56], [55, 99, 53], [13, 95, 54], [49, 96, 50]] },
    reverbSend: .36,
    delaySend: .26,
    instruments: {
      dry: { preset: 'electric-lead-direct', bus: 'dry' },
      echo: { preset: 'electric-lead-direct', bus: 'delay' },
    },
    score: {
      bpm: 98,
      patterns: {
        picks: {
          inst: 'dry', vel: .34, gate: .78,
          notes: 'G2:2 .2 D3:2 .2 G3:2 .2 D4:2 .2 | G4:2@.16 .2 G4:2@.27 .2 G4:2@.4 .2 G4:2@.52 .2',
        },
        riff: {
          inst: 'dry', vel: .3, gate: .82, strum: .009,
          notes: '[G2,D3]:3 .1 G2:2 G2:2 [Bb2,F3]:3 .1 [C3,G3]:4 | [D3,A3]:3 .1 C3:2 Bb2:2 [G2,D3,G3]:6 .2',
        },
        steady: { bars: 1, events: [
          { inst: 'dry', at: 0, note: 74, dur: 13, vel: .37, vibratoCents: 0 },
        ] },
        bend: { bars: 1, events: [
          { inst: 'dry', at: 0, note: 72, dur: 13, vel: .37, bendTo: 74, bendSec: .14, vibratoCents: 6 },
        ] },
        drySolo: soloPhrase('dry'),
        echoSolo: soloPhrase('echo'),
        finish: { bars: 2, events: [
          { inst: 'echo', at: 0, note: 77, dur: 15.61, vel: .53, bendTo: 79.09, bendSec: .084, vibratoCents: 17 },
          { inst: 'echo', at: 16, note: 74, dur: 1.85, vel: .32 },
          { inst: 'echo', at: 18, note: 70, dur: 1.75, vel: .28 },
          { inst: 'echo', at: 20, note: 67, dur: 6, vel: .35 },
        ] },
      },
      sections: [
        { name: 'Single notes and pick strength', bars: 2, tracks: ['picks'] },
        { name: 'Power chords', bars: 2, tracks: ['riff'] },
        { name: 'Held note', bars: 1, tracks: ['steady'] },
        { name: 'Bend to the same note', bars: 1, tracks: ['bend'] },
        { name: 'Shout solo – dry', bars: 2, tracks: ['drySolo'] },
        { name: 'Shout solo – reverb and delay', bars: 2, tracks: ['echoSolo'] },
        { name: 'High bend and release', bars: 2, tracks: ['finish'] },
      ],
    },
  });
}(typeof window !== 'undefined' ? window : globalThis));

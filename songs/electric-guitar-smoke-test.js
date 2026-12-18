(function (rootScope) {
  'use strict';

  // Bars 45 and 46 of Shout at the original tempo. Both passes play the same line,
  // so that only the routing changes between them.
  const SHOUT_PHRASE =
    'F4:.92+1@.27 F4:1@.31&9 G4:1.78+2&9 C5:1.89+2@.32 C5>D5+25c:7.9+8@.37%6 F4:1.85+2@.28&9 | ' +
    'F4:1.65+2@.28 G4:1.84+2@.32&9 A4>Bb4+16c~.063:4.53+5%4 G4:1.79+2@.28&9 Bb4-20c>Bb4+12c~.084:4.69+5%6';

  rootScope.AudioEngine.registerSong({
    id: 'electric-guitar-smoke-test',
    title: 'Electric Guitar Smoke Test',
    keyLabel: 'G minor',
    description: 'Direct electric guitar with the amp and cabinet bypassed. The Shout phrase plays dry at bar 7 and with reverb and delay at bar 9.',
    metrics: { engineHash: 'faf9387f', songHash: 'c420dd1a', integratedLufs: -15.5, maxMomentaryLufs: -10.5, bandPower: [[80, 93, 40], [51, 96, 52], [89, 98, 40], [87, 97, 41], [21, 89, 46], [23, 90, 44], [55, 99, 56], [53, 98, 52], [56, 100, 56], [55, 99, 53], [13, 95, 54], [49, 96, 50]] },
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
          play: 'G2:2 .2 D3:2 .2 G3:2 .2 D4:2 .2 | G4:2@.16 .2 G4:2@.27 .2 G4:2@.4 .2 G4:2@.52 .2',
        },
        riff: {
          inst: 'dry', vel: .3, gate: .82, strum: .009,
          play: '[G2,D3]:3 .1 G2:2 G2:2 [Bb2,F3]:3 .1 [C3,G3]:4 | [D3,A3]:3 .1 C3:2 Bb2:2 [G2,D3,G3]:6 .2',
        },
        steady: { inst: 'dry', vel: .37, vibrato: 0, play: 'D5:13+16' },
        bend: { inst: 'dry', vel: .37, vibrato: 6, bendSec: .14, play: 'C5>D5:13+16' },
        drySolo: { inst: 'dry', vel: .34, bendSec: .028, play: SHOUT_PHRASE },
        echoSolo: { inst: 'echo', vel: .34, bendSec: .028, play: SHOUT_PHRASE },
        finish: { inst: 'echo', vel: .53, bendSec: .084, play: 'F5>G5+9c:15.61+16%17 | D5:1.85+2@.32 Bb4:1.75+2@.28 G4:6+12@.35' },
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

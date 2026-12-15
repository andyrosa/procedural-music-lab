'use strict';

const path = require('node:path');
const { createSongLoader, listSongs } = require('./song-loader');

function main(args) {
  let dir = path.join(__dirname, 'songs');
  if (args.length) {
    if (args.length !== 2 || args[0] !== '--songs-dir') {
      throw new Error('Usage: node check-songs.js [--songs-dir <directory>]');
    }
    dir = path.resolve(args[1]);
  }
  const files = listSongs(dir);
  if (!files.length) throw new Error('No song files found in ' + dir);
  let count = 0;
  for (const file of files) {
    try {
      // Isolate files so a broken song cannot affect later checks.
      const { engine, load } = createSongLoader();
      const song = load(path.join(dir, file));
      for (const issue of engine.lintSong(song.index)) {
        console.error(file + ': ' + issue);
        count++;
      }
    } catch (error) {
      console.error(file + ': ' + error.message);
      count++;
    }
  }
  console.log('Checked ' + files.length + ' song(s), found ' + count + ' issue(s).');
  if (count) process.exitCode = 1;
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

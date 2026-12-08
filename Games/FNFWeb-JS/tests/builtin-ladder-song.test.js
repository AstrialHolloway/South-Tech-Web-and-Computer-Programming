const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const songsSource = fs.readFileSync(path.join(directory, 'songs.js'), 'utf8');
const songsEnd = songsSource.indexOf('    AppState.activeSong =');
const context = vm.createContext({ AppState: {} });
vm.runInContext(`${songsSource.slice(0, songsEnd)}\nthis.BUILT_IN_SONGS = BUILT_IN_SONGS;`, context);

test('Ladder Climb is a built-in level 75 synth song', () => {
  const song = context.BUILT_IN_SONGS.find(item => item.id === 'builtin-ladder-climb');
  assert.ok(song);
  assert.equal(song.title, 'Ladder Climb');
  assert.equal(song.difficultyNum, 75);
  assert.equal(song.difficultyName, 'Insane');
  assert.equal(song.mediaType, 'synth');
  assert.equal(song.audioUrl, undefined);
});

test('Ladder Climb is one dense, uninterrupted ladder without holds or doubles', () => {
  const song = context.BUILT_IN_SONGS.find(item => item.id === 'builtin-ladder-climb');
  const stepMs = 15000 / song.bpm;
  assert.ok(song.notes.length > 800);
  assert.ok(song.notes.every(note => note.sustain === 0));
  assert.ok(song.notes.every(note => note.side === 1));
  assert.equal(new Set(song.notes.map(note => note.time)).size, song.notes.length);
  for (let i = 1; i < song.notes.length; i++) {
    const gap = song.notes[i].time - song.notes[i - 1].time;
    assert.ok(Math.abs(gap - stepMs) < 1, `unexpected note gap at index ${i}: ${gap}`);
    assert.ok(Math.abs(song.notes[i].lane - song.notes[i - 1].lane) <= 1);
  }
});

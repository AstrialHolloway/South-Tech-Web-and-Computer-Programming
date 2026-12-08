const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const mediaSource = fs.readFileSync(path.join(directory, 'media.js'), 'utf8');

function createHarness() {
  let now = 2000;
  const seeks = [];
  let vocalTime = 10;
  const audioEl = { readyState: 4, seeking: false };
  const voicesEl = {
    paused: false, readyState: 4, seeking: false,
    get currentTime() { return vocalTime; },
    set currentTime(value) { seeks.push(value); }
  };
  const context = vm.createContext({
    AppState: { activeSong: {}, screen: 'game', options: { volume: 1 } },
    SoundEngine: {},
    audioEl,
    voicesEl,
    performance: { now: () => now },
    console
  });
  const start = mediaSource.indexOf('    const MediaController = {');
  const end = mediaSource.indexOf("    window.addEventListener('message'", start);
  vm.runInContext(`${mediaSource.slice(start, end)}\nthis.MediaController = MediaController;`, context);
  context.MediaController.mode = 'audio';
  context.MediaController.isPlaying = true;
  context.MediaController.hasVoices = true;
  return {
    audioEl, voicesEl, seeks, controller: context.MediaController,
    setNow(value) { now = value; }
  };
}

test('vocal sync ignores small drift and throttles large corrections', () => {
  const h = createHarness();
  h.controller.syncVoicesClock(10.05);
  assert.deepEqual(h.seeks, []);

  h.controller.syncVoicesClock(10.1);
  assert.deepEqual(h.seeks, [10.1]);
  h.setNow(2500);
  h.controller.syncVoicesClock(10.1);
  assert.deepEqual(h.seeks, [10.1]);
  h.setNow(3001);
  h.controller.syncVoicesClock(10.1);
  assert.deepEqual(h.seeks, [10.1, 10.1]);
});

test('vocal sync waits until both stems are ready and idle', () => {
  const h = createHarness();
  h.voicesEl.readyState = 1;
  h.controller.syncVoicesClock(10.1);
  h.voicesEl.readyState = 4;
  h.voicesEl.seeking = true;
  h.controller.syncVoicesClock(10.1);
  h.voicesEl.seeking = false;
  h.audioEl.seeking = true;
  h.controller.syncVoicesClock(10.1);
  assert.deepEqual(h.seeks, []);
});

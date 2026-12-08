const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const gameplaySource = fs.readFileSync(path.join(directory, 'gameplay.js'), 'utf8');

function extract(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(start, -1, `missing source marker: ${startMarker}`);
  assert.notEqual(end, -1, `missing source marker: ${endMarker}`);
  return source.slice(start, end);
}

test('countdown cues play 3, 2, 1, GO at the song beat rate', async () => {
  const played = [];
  const labels = [];
  const timerDelays = [];
  const overlayClasses = new Set(['hidden']);
  const label = { textContent: '' };
  let now = 0;
  class FakeAudio {
    constructor() {
      this.listeners = {};
      this.readyState = 4;
      this.playbackRate = 1;
      this.volume = 1;
    }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    removeEventListener(name) { delete this.listeners[name]; }
    load() {}
    play() {
      played.push({ src: this.src, playbackRate: this.playbackRate, volume: this.volume, startedAt: now });
      labels.push(label.textContent);
      return Promise.resolve();
    }
  }
  const context = vm.createContext({
    AppState: { options: { songSpeed: 1.5, volume: 0.7 } },
    getSongPlaybackRate: song => song.mediaType === 'youtube' ? 1 : 1.5,
    setTimeout(callback, delay) {
      timerDelays.push(delay);
      now += delay;
      queueMicrotask(callback);
    },
    document: {
      getElementById(id) {
        return id === 'game-countdown-overlay'
          ? { classList: { add: name => overlayClasses.add(name), remove: name => overlayClasses.delete(name) } }
          : label;
      }
    },
    Audio: FakeAudio
  });
  const countdownSource = extract(
    gameplaySource,
    '    const GAMEPLAY_COUNTDOWN_CUES = [',
    '    const gameplayVisualizer = {'
  );
  vm.runInContext(`${countdownSource}\nthis.playGameplayCountdown = playGameplayCountdown;`, context);

  await context.playGameplayCountdown({ bpm: 175, mediaType: 'synth' });

  assert.deepEqual(labels, ['3', '2', '1', 'GO']);
  assert.deepEqual(played.map(cue => cue.src), [
    'songs/intro3.ogg', 'songs/intro2.ogg', 'songs/intro1.ogg', 'songs/introGo.ogg'
  ]);
  assert.ok(played.every(cue => cue.playbackRate === 1 && cue.volume === 0.7));
  const beatDurationMs = 60000 / (175 * 1.5);
  assert.ok(played.slice(1).every((cue, index) =>
    Math.abs(cue.startedAt - played[index].startedAt - beatDurationMs) < 0.001));
  assert.ok(played[3].startedAt - played[2].startedAt < 500);
  assert.ok(timerDelays.every(delay => Math.abs(delay - beatDurationMs) < 0.001));
  assert.ok(overlayClasses.has('hidden'));
});

test('song playback waits until the countdown has finished', async () => {
  const events = [];
  let finishCountdown;
  const GameState = { running: false, starting: false, notes: [] };
  const AppState = { screen: 'menu', activeSong: { bpm: 120, notes: [] } };
  const element = { classList: { add() {}, remove() {} } };
  const context = vm.createContext({
    AppState,
    GameState,
    MediaController: { play() { events.push('song'); return true; } },
    heldLaneKeys: new Set(),
    validateActiveMedia: async () => ({ valid: true }),
    switchScreen(screen) { AppState.screen = screen; },
    showInvalidAudioError() {},
    showToast() {},
    document: { getElementById: () => element },
    playGameplayCountdown() {
      events.push('countdown');
      return new Promise(resolve => { finishCountdown = resolve; });
    },
    startGameplayVisualizer() { events.push('visualizer'); },
    gameLoop() {},
    requestAnimationFrame() { events.push('game-loop'); },
    console
  });
  const startSource = extract(
    gameplaySource,
    '    async function startGameplay() {',
    '    function pauseGameplay() {'
  );
  vm.runInContext(`${startSource}\nthis.startGameplay = startGameplay;`, context);

  const starting = context.startGameplay();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['game-loop', 'countdown']);
  assert.equal(GameState.running, false);

  finishCountdown();
  await starting;
  assert.deepEqual(events, ['game-loop', 'countdown', 'song', 'visualizer']);
  assert.equal(GameState.running, true);
});

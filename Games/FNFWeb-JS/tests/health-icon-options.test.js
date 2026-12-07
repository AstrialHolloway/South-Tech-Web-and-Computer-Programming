const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(directory, file), 'utf8');

test('gameplay positions each icon independently while retaining pulse and HUD scaling', () => {
  const gameplay = read('gameplay.js');
  const rendering = read('rendering.js');
  const calls = [];
  const bar = [];
  const song = { healthIcons: { player: { scale: 1.5, offsetX: 10, offsetY: -5 } } };
  const context = vm.createContext({
    GameState: { cameraZoom: 1.05, health: 50 },
    viewW: 2560, viewH: 1440, downscroll: false, song,
    ctx: { save() {}, restore() {}, fillRect() {}, strokeRect(...args) { bar.push(args); } },
    getHealthIcon: (s, side) => s.healthIcons[side] || {},
    drawHealthBarIcon(...args) { calls.push(args); }
  });
  vm.runInContext(rendering.slice(
    rendering.indexOf('    function drawPositionedHealthBarIcon'),
    rendering.indexOf('    const healthIconImages')
  ), context);
  vm.runInContext(gameplay.slice(
    gameplay.indexOf('      const hudScale ='),
    gameplay.indexOf('      // Score & Time Text')
  ), context);
  assert.equal(calls.length, 2);
  assert.deepEqual(bar[0], [1020, 1324, 520, 36]);
  assert.deepEqual(calls.map(call => call.slice(1, 3)), [[1232, 1342], [1348, 1332]]);
  assert.ok(Math.abs(calls[0][3] - 2.4) < 1e-10);
  assert.ok(Math.abs(calls[1][3] - 3.6) < 1e-10);
  assert.deepEqual(calls.map(call => call[4]), [false, true]);
});

test('GIF icons are split down the middle and the losing half is drawn from the right', () => {
  const rendering = read('rendering.js');
  const calls = [];
  const ctx = {
    fillStyle: '', save() {}, restore() {}, translate() {}, scale() {},
    fillRect() {}, strokeRect() {},
    drawImage(image, ...args) { calls.push(['image', image.src, ...args]); }
  };
  const song = { style: 'fresh', healthIcons: { opponent: { preset: 'custom', image: 'data:image/gif;base64,R0lGODlh' } } };
  const context = vm.createContext({
    isSkidAndPumpSong: () => false,
    getHealthIconImage: src => ({ src, complete: true, naturalWidth: 542, naturalHeight: 184 })
  });
  vm.runInContext(rendering.slice(
    rendering.indexOf('    function isGifHealthIcon'),
    rendering.indexOf('    function isValidHealthIconImage')
  ), context);
  vm.runInContext(rendering.slice(
    rendering.indexOf('    const healthIconPresetBaseUrl'),
    rendering.indexOf('    const healthIconImages')
  ), context);
  vm.runInContext(rendering.slice(rendering.indexOf('    function drawHealthBarIcon')), context);
  context.drawHealthBarIcon(ctx, 0, 0, 1, false, song, true);
  const [, src, sx, sy, sw, sh] = calls[0];
  assert.equal(src, 'data:image/gif;base64,R0lGODlh');
  assert.deepEqual([sx, sy, sw, sh], [271, 0, 271, 184]);
});

test('health icons use antialiasing by default but honor explicit disable', () => {
  const rendering = read('rendering.js');
  const calls = [];
  const ctx = {
    fillStyle: '', imageSmoothingEnabled: null,
    save() {}, restore() {}, translate() {}, scale() {},
    fillRect() {}, strokeRect() {},
    drawImage(image, ...args) { calls.push(['image', ...args]); }
  };
  const song = { healthIcons: {
    player: { preset: 'custom', image: 'data:image/png;base64,AA==' },
    opponent: { preset: 'custom', image: 'data:image/png;base64,AA==', noAntialias: true }
  } };
  const context = vm.createContext({
    isSkidAndPumpSong: () => false,
    getHealthIconImage: src => ({ src, complete: true, naturalWidth: 100, naturalHeight: 100 })
  });
  vm.runInContext(rendering.slice(
    rendering.indexOf('    function isGifHealthIcon'),
    rendering.indexOf('    function isValidHealthIconImage')
  ), context);
  vm.runInContext(rendering.slice(
    rendering.indexOf('    const healthIconPresetBaseUrl'),
    rendering.indexOf('    const healthIconImages')
  ), context);
  vm.runInContext(rendering.slice(rendering.indexOf('    function drawHealthBarIcon')), context);
  context.drawHealthBarIcon(ctx, 0, 0, 1, true, song, false);
  assert.equal(ctx.imageSmoothingEnabled, true);
  context.drawHealthBarIcon(ctx, 0, 0, 1, false, song, false);
  assert.equal(ctx.imageSmoothingEnabled, false);
  assert.equal(calls.length, 2);
});

test('default icons draw the requested sheet variants, flip and bar colors', () => {
  const rendering = read('rendering.js');
  const calls = [];
  const ctx = {
    fillStyle: '', save() {}, restore() {}, translate() {},
    scale(...args) { calls.push(['scale', ...args]); },
    fillRect(...args) { calls.push(['fill', this.fillStyle, ...args]); },
    strokeRect() {},
    drawImage(image, ...args) { calls.push(['image', image.src, ...args]); }
  };
  const song = { style: 'fresh' };
  const context = vm.createContext({
    isSkidAndPumpSong: s => s?.style === 'fresh',
    getHealthIconImage: src => ({ src, complete: true, naturalWidth: 300, naturalHeight: 150 })
  });
  vm.runInContext(rendering.slice(
    rendering.indexOf('    function isGifHealthIcon'),
    rendering.indexOf('    function isValidHealthIconImage')
  ), context);
  vm.runInContext(rendering.slice(
    rendering.indexOf('    const healthIconPresetBaseUrl'),
    rendering.indexOf('    const healthIconImages')
  ), context);
  vm.runInContext(rendering.slice(rendering.indexOf('    function drawHealthBarIcon')), context);
  context.drawHealthBar(ctx, song, {
    x: 0, y: 0, width: 520, height: 18, hudScale: 1, health: 50, iconPulse: 1,
    opponentLosing: true, playerLosing: false
  });
  assert.deepEqual(calls.filter(call => call[0] === 'fill').map(call => call[1]), ['#d57e00', '#31b0d1']);
  const images = calls.filter(call => call[0] === 'image');
  assert.ok(images[0][1].endsWith('/spooky-icon.png'));
  assert.equal(images[0][2], 150);
  assert.ok(images[1][1].endsWith('/bf-icon.png'));
  assert.equal(images[1][2], 0);
  assert.deepEqual(calls.filter(call => call[0] === 'scale'), [
    ['scale', 2, 2], ['scale', 2, 2], ['scale', -1, 1]
  ]);
});

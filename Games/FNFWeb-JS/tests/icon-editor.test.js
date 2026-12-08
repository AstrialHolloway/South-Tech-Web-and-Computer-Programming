const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const editorSource = fs.readFileSync(path.join(directory, 'chart-editor.js'), 'utf8');
const renderingSource = fs.readFileSync(path.join(directory, 'rendering.js'), 'utf8');

function createHarness() {
  const elements = new Map();
  const encodedImages = new Map();
  const canvases = [];
  const toasts = [];
  const iconDraws = [];
  let encodedCount = 0;
  let uploadedImage = { naturalWidth: 300, naturalHeight: 150 };

  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: '', checked: false, style: {}, listeners: {},
        addEventListener(type, callback) { this.listeners[type] = callback; },
        replaceChildren() {}, appendChild() {}, click() {}
      });
    }
    return elements.get(id);
  }

  function canvas() {
    const result = {
      width: 64, height: 64, style: {}, listeners: {}, calls: [], drawAlphas: [],
      addEventListener(type, callback) { this.listeners[type] = callback; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 300 }; },
      setPointerCapture() {},
      toDataURL() {
        const data = `data:image/png;base64,${Buffer.from(`image-${++encodedCount}`).toString('base64')}`;
        encodedImages.set(data, { naturalWidth: this.width, naturalHeight: this.height });
        return data;
      }
    };
    const ctx = {
      globalAlpha: 1,
      drawImage(...args) {
        result.calls.push(['drawImage', ...args]);
        result.drawAlphas.push(this.globalAlpha);
      },
      clearRect(...args) { result.calls.push(['clearRect', ...args]); },
      fillRect(...args) { result.calls.push(['fillRect', ...args]); },
      strokeRect(...args) { result.calls.push(['strokeRect', ...args]); },
      getImageData(...args) {
        result.calls.push(['getImageData', ...args]);
        return { width: args[2], height: args[3], data: new Uint8ClampedArray(args[2] * args[3] * 4) };
      },
      putImageData(...args) { result.calls.push(['putImageData', ...args]); },
      save() {}, restore() {}
    };
    result.getContext = () => ctx;
    canvases.push(result);
    return result;
  }

  const editorCanvas = canvas();
  elements.set('icon-editor-canvas', editorCanvas);
  const ghostCanvas = canvas();
  elements.set('icon-ghost-canvas', ghostCanvas);
  const previewCanvas = canvas();
  previewCanvas.width = 560;
  previewCanvas.height = 320;
  elements.set('icon-preview-canvas', previewCanvas);
  element('icon-target').value = 'player';
  element('icon-variant').value = 'neutral';
  element('icon-tool').value = 'brush';
  element('icon-brush').value = '2';
  element('icon-color').value = '#ff2a85';

  const song = {};
  class MockImage {
    set src(value) {
      const dimensions = value === 'blob:upload' ? uploadedImage : encodedImages.get(value);
      Object.assign(this, dimensions);
      this.complete = true;
      if (this.onload) this.onload();
    }
  }
  class MockURL extends URL {
    static createObjectURL() { return 'blob:upload'; }
    static revokeObjectURL() {}
  }
  const context = vm.createContext({
    AppState: { activeSong: song },
    EditorState: { activeTab: 'icon', undoStack: [], redoStack: [] },
    document: {
      getElementById: element,
      createElement(tag) { return tag === 'canvas' ? canvas() : element('created-' + tag); }
    },
    Image: MockImage,
    URL: MockURL,
    console, Uint8ClampedArray,
    isSkidAndPumpSong: activeSong => activeSong?.style === 'fresh',
    getHealthIconImage(src) {
      const dimensions = encodedImages.get(src) || uploadedImage;
      return { ...dimensions, complete: true, src };
    },
    normalizeGitHubAudioUrl: url => url.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/'),
    drawHealthBarIcon(...args) { iconDraws.push(args); }, updateStudioCustomBadge() {},
    updateActiveSongHeader() {}, updateEditorNoteCount() {},
    showToast(message) { toasts.push(message); }
  });
  vm.runInContext(renderingSource.slice(
    renderingSource.indexOf('    const MAX_HEALTH_ICON_BYTES'),
    renderingSource.indexOf('    const healthIconPresetBaseUrl')
  ), context);
  vm.runInContext(renderingSource.slice(
    renderingSource.indexOf('    const healthIconPresetBaseUrl'),
    renderingSource.indexOf('    const healthIconImages')
  ), context);
  vm.runInContext(editorSource.slice(
    editorSource.indexOf('    function createStudioSnapshot()'),
    editorSource.indexOf('    function switchStudioTab(')
  ), context);
  vm.runInContext(editorSource.slice(
    editorSource.indexOf("    const iconCanvas = document.getElementById('icon-editor-canvas')"),
    editorSource.indexOf('    function ensureSongStageInitialized()')
  ), context);
  return { context, element, editorCanvas, ghostCanvas, canvases, song, toasts, iconDraws,
    historyRecords: () => context.EditorState.undoStack.length, setDimensions: size => { uploadedImage = size; } };
}

test('icon controls change only the selected side across both variants', () => {
  const h = createHarness();
  h.element('icon-global-scale').listeners.input({ target: { value: '1.5' } });
  h.element('icon-global-scale').listeners.change();
  h.element('icon-global-offset-x').listeners.input({ target: { value: '-20' } });
  h.element('icon-global-offset-x').listeners.change();
  h.element('icon-global-offset-y').listeners.input({ target: { value: '30' } });
  h.element('icon-global-offset-y').listeners.change();
  assert.equal(h.song.customCharacters.characterIcons.player.scale, 1.5);
  assert.equal(h.song.customCharacters.characterIcons.player.offsetX, -20);
  assert.equal(h.song.customCharacters.characterIcons.player.offsetY, 30);
  assert.equal(h.song.customCharacters.characterIcons.opponent, undefined);
  assert.equal(h.historyRecords(), 3);
  assert.equal(h.element('icon-global-scale-val').textContent, '1.50x');
  assert.equal(h.element('icon-global-offset-x-val').textContent, '-20 px');
  assert.deepEqual(h.iconDraws.slice(-2).map(args => args.slice(1, 5)), [
    [249, 160, 2, false], [284, 190, 1.5, true]
  ]);
  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  assert.deepEqual(h.iconDraws.slice(-1)[0].slice(1, 5), [284, 205, 1.5, true]);
  assert.equal(h.iconDraws.at(-1)[6], true);
  h.element('icon-target').value = 'opponent';
  h.element('icon-target').listeners.change();
  assert.equal(h.element('icon-global-scale').value, 2);
  assert.equal(h.element('icon-global-offset-x').value, -7);
  h.element('icon-global-scale').listeners.input({ target: { value: '0.75' } });
  h.element('icon-global-scale').listeners.change();
  assert.equal(h.song.customCharacters.characterIcons.opponent.scale, 0.75);
  assert.equal(h.song.customCharacters.characterIcons.player.scale, 1.5);
  assert.deepEqual(h.iconDraws.slice(-2).map(args => args.slice(1, 5)), [
    [249, 160, 0.75, false], [284, 190, 1.5, true]
  ]);
  assert.equal(h.iconDraws.at(-2)[6], true);
});

test('antialiasing is enabled by default and explicit disable preference is preserved', () => {
  const h = createHarness();
  h.context.syncIconEditor();
  assert.equal(h.element('icon-no-antialias').checked, false);
  assert.equal(h.editorCanvas.getContext('2d').imageSmoothingEnabled, true);
  assert.equal(h.editorCanvas.style.imageRendering, 'auto');

  h.song.healthIcons = {
    player: { preset: 'custom', image: 'data:image/png;base64,AA==', noAntialias: true }
  };
  h.context.syncIconEditor();
  assert.equal(h.element('icon-no-antialias').checked, true);
  assert.equal(h.editorCanvas.getContext('2d').imageSmoothingEnabled, false);
  assert.equal(h.editorCanvas.style.imageRendering, 'pixelated');
});

test('undo and redo restore per-side icon layout and start a fresh slider edit', () => {
  const h = createHarness();
  const slider = h.element('icon-global-scale');
  slider.listeners.input({ target: { value: '1.2' } });
  slider.listeners.input({ target: { value: '1.5' } });
  assert.equal(h.historyRecords(), 1);
  h.context.performStudioUndo();
  assert.equal(h.song.healthIcons, null);
  h.context.performStudioRedo();
  assert.equal(h.song.customCharacters.characterIcons.player.scale, 1.5);
  slider.listeners.input({ target: { value: '1.8' } });
  h.context.performStudioUndo();
  assert.equal(h.song.customCharacters.characterIcons.player.scale, 1.5);
});

test('saved icons carry layout to the selected side; legacy saved icons use defaults', () => {
  const h = createHarness();
  h.element('icon-global-scale').listeners.input({ target: { value: '1.5' } });
  h.element('icon-global-scale').listeners.change();
  h.element('icon-global-offset-x').listeners.input({ target: { value: '-20' } });
  h.element('icon-global-offset-x').listeners.change();
  h.element('icon-variant-offset-x').listeners.input({ target: { value: '12' } });
  h.element('icon-variant-offset-x').listeners.change();
  h.element('icon-name').value = 'Test';
  h.element('icon-save').listeners.click();
  assert.equal(h.song.healthIcons.library[0].scale, 1.5);
  assert.equal(h.song.healthIcons.library[0].offsetX, -20);
  assert.equal(h.song.healthIcons.library[0].variantOffsets.neutral.x, 12);
  h.element('icon-target').value = 'opponent';
  h.element('icon-target').listeners.change();
  h.element('icon-library').value = 'Test';
  h.element('icon-use-saved').listeners.click();
  assert.equal(h.song.customCharacters.characterIcons.opponent.scale, 1.5);
  assert.equal(h.song.customCharacters.characterIcons.opponent.offsetX, -20);
  assert.equal(h.song.customCharacters.characterIcons.opponent.variantOffsets.neutral.x, 12);
  h.song.healthIcons.library.push({ name: 'Legacy', image: h.song.healthIcons.library[0].image });
  h.element('icon-library').value = 'Legacy';
  h.element('icon-use-saved').listeners.click();
  assert.equal(h.song.customCharacters.characterIcons.opponent.scale, 1);
  assert.equal(h.song.customCharacters.characterIcons.opponent.offsetX, 0);
  assert.equal(h.song.customCharacters.characterIcons.opponent.variantOffsets, undefined);
  assert.equal(h.song.customCharacters.characterIcons.player.scale, 1.5);
});

test('variant offsets affect only the selected neutral or losing icon', () => {
  const h = createHarness();
  h.context.syncIconEditor();
  const neutralBase = h.iconDraws.at(-1).slice(1, 3);

  h.element('icon-variant-offset-x').listeners.input({ target: { value: '15' } });
  h.element('icon-variant-offset-x').listeners.change();
  h.element('icon-variant-offset-y').listeners.input({ target: { value: '-8' } });
  h.element('icon-variant-offset-y').listeners.change();
  assert.deepEqual(h.iconDraws.at(-1).slice(1, 3), [neutralBase[0] + 15, neutralBase[1] - 8]);
  assert.deepEqual(JSON.parse(JSON.stringify(h.song.customCharacters.characterIcons.player.variantOffsets.neutral)), { x: 15, y: -8 });
  assert.equal(h.editorCanvas.style.transform, 'translate(22.5px, -12px)');

  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  const losingBase = h.iconDraws.at(-1).slice(1, 3);
  assert.equal(h.element('icon-variant-offset-x').value, 0);
  assert.equal(h.element('icon-variant-offset-y').value, 15);
  h.element('icon-variant-offset-x').listeners.input({ target: { value: '-4' } });
  h.element('icon-variant-offset-x').listeners.change();
  assert.deepEqual(h.iconDraws.at(-1).slice(1, 3), [losingBase[0] - 4, losingBase[1]]);
  assert.deepEqual(JSON.parse(JSON.stringify(h.song.customCharacters.characterIcons.player.variantOffsets.losing)), { x: -4, y: 15 });
  assert.equal(h.editorCanvas.style.transform, 'translate(-6px, 22.5px)');
  assert.equal(h.ghostCanvas.style.transform, 'translate(22.5px, -12px)');

  h.element('icon-variant').value = 'neutral';
  h.element('icon-variant').listeners.change();
  assert.equal(h.element('icon-variant-offset-x').value, 15);
  assert.equal(h.element('icon-variant-offset-y').value, -8);
});

test('per-icon settings do not affect the editing canvas', () => {
  const h = createHarness();
  h.song.healthIcons = { player: { preset: 'bf', scale: 1.5, offsetX: 8, offsetY: -4 } };
  h.context.renderIconPreview();
  const draws = h.iconDraws.slice(-2);
  assert.deepEqual(draws.map(args => args.slice(1, 5)), [
    [249, 160, 2, false], [312, 156, 1.5, true]
  ]);
  h.context.syncIconEditor();
  assert.equal(h.editorCanvas.width, 150);
  assert.deepEqual(h.editorCanvas.calls.at(-1).slice(2), [0, 0, 150, 150, 0, 0, 150, 150]);
});

test('default presets match their character, can be selected, and preserve explicit overrides', () => {
  const h = createHarness();
  for (const [preset, side, color, offset, flipped] of [
    ['bf', 'player', '#31b0d1', 13, true],
    ['dad', 'opponent', '#af66ce', -7, false],
    ['spooky', 'opponent', '#d57e00', -9, false]
  ]) {
    h.element('icon-target').value = side;
    h.element('icon-preset').listeners.change({ target: { value: preset } });
    const icon = h.context.getHealthIcon(h.song, side);
    assert.equal(icon.preset, preset);
    assert.equal(icon.image, `https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/baseGame/images/Icons/${preset}-icon.png`);
    assert.equal(icon.healthColor, color);
    assert.equal(icon.offsetX, offset);
    assert.equal(icon.offsetY, 0);
    assert.equal(icon.scale, 2);
    assert.equal(icon.flip, flipped);
    assert.equal(h.element('icon-health-color').value, color);
    assert.equal(h.element('icon-global-scale').value, 2);
  }
  assert.equal(h.context.getHealthIcon({ style: 'fresh' }, 'opponent').preset, 'spooky');
  assert.equal(h.context.getHealthIcon({ customCharacters: { opponentPreset: 'bf' } }, 'opponent').preset, 'bf');
  const normalized = h.context.normalizeHealthIcons({
    player: { preset: 'bf', flip: false, scale: 1, offsetX: 0, healthColor: '#123456' }
  });
  const overridden = h.context.getHealthIcon({ healthIcons: normalized }, 'player');
  assert.equal(overridden.flip, false);
  assert.equal(overridden.scale, 1);
  assert.equal(overridden.offsetX, 0);
  assert.equal(overridden.healthColor, '#123456');
});

test('default sheets remain editable at full resolution and preserve the other variant', () => {
  const h = createHarness();
  h.context.syncIconEditor();
  assert.equal(h.editorCanvas.width, 150);
  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  assert.deepEqual(h.editorCanvas.calls.at(-1).slice(2), [150, 0, 150, 150, 0, 0, 150, 150]);
  const pointer = { button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault() {} };
  h.editorCanvas.listeners.pointerdown(pointer);
  h.editorCanvas.listeners.pointerup(pointer);
  const output = h.canvases.at(-1);
  assert.equal(output.width, 300);
  assert.equal(output.height, 150);
  assert.ok(output.calls.some(call => call[0] === 'drawImage' && call[1].src.endsWith('/bf-icon.png')));
  assert.equal(h.song.customCharacters.characterIcons.player.preset, 'custom');
  assert.equal(h.song.customCharacters.characterIcons.player.flip, true);
});

test('saving a default preset retains its image and appearance when assigned elsewhere', () => {
  const h = createHarness();
  h.context.syncIconEditor();
  h.element('icon-name').value = 'Boyfriend';
  h.element('icon-save').listeners.click();
  const library = h.context.normalizeHealthIcons(h.song.healthIcons).library;
  assert.equal(library[0].flip, true);
  assert.equal(library[0].healthColor, '#31b0d1');
  h.song.healthIcons.library = library;
  h.element('icon-target').value = 'opponent';
  h.element('icon-target').listeners.change();
  h.element('icon-library').value = 'Boyfriend';
  h.element('icon-use-saved').listeners.click();
  assert.equal(h.song.customCharacters.characterIcons.opponent.flip, true);
  assert.equal(h.song.customCharacters.characterIcons.opponent.healthColor, '#31b0d1');
  assert.equal(h.song.customCharacters.characterIcons.opponent.scale, 2);
  assert.ok(h.song.customCharacters.characterIcons.opponent.image.endsWith('/bf-icon.png'));
});

test('preview matches gameplay health-bar geometry at rest with per-side layouts', () => {
  const h = createHarness();
  h.song.healthIcons = {
    opponent: { preset: 'dad', scale: 2, offsetX: -100, offsetY: 100 },
    player: { preset: 'bf', scale: 1.5, offsetX: 20, offsetY: -30 }
  };
  h.context.renderIconPreview();
  const previewCanvas = h.element('icon-preview-canvas');
  const previewIcons = h.iconDraws.slice(-2).map(args => args.slice(1, 4));
  const previewBar = previewCanvas.calls.findLast(call => call[0] === 'strokeRect').slice(1);
  h.context.ctx = previewCanvas.getContext('2d');
  h.context.viewW = 1280;
  h.context.viewH = 720;
  h.context.downscroll = false;
  h.context.GameState = { health: 50, cameraZoom: 1 };
  h.context.song = h.song;
  const gameplay = fs.readFileSync(path.join(directory, 'gameplay.js'), 'utf8');
  vm.runInContext(gameplay.slice(
    gameplay.indexOf('      const hudScale ='),
    gameplay.indexOf('      // Score & Time Text')
  ), h.context);
  const gameIcons = h.iconDraws.slice(-2).map(args => args.slice(1, 4));
  const gameBar = previewCanvas.calls.findLast(call => call[0] === 'strokeRect').slice(1);
  assert.deepEqual(previewBar.slice(2), [520, 18]);
  assert.deepEqual(gameBar.slice(2), previewBar.slice(2));
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(
      [previewIcons[i][0] - previewBar[0], previewIcons[i][1] - previewBar[1], previewIcons[i][2]],
      [gameIcons[i][0] - gameBar[0], gameIcons[i][1] - gameBar[1], gameIcons[i][2]]
    );
  }
  assert.ok(previewIcons[0][1] + 50 <= previewCanvas.height);
});

test('uploads and edits a 300x150 sheet without shrinking either variant', () => {
  const h = createHarness();
  h.element('icon-upload').listeners.change({ target: { files: [{ type: 'image/png', size: 100 }] } });
  assert.equal(h.editorCanvas.width, 150);
  assert.equal(h.editorCanvas.height, 150);
  assert.deepEqual(h.editorCanvas.calls.at(-1).slice(2), [0, 0, 150, 150, 0, 0, 150, 150]);
  const uploadCanvas = h.canvases.find(canvas => canvas.width === 300 && canvas.height === 150);
  assert.ok(uploadCanvas);

  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  assert.deepEqual(h.editorCanvas.calls.at(-1).slice(2), [150, 0, 150, 150, 0, 0, 150, 150]);
  const pointer = { button: 0, pointerId: 1, clientX: 200, clientY: 200, preventDefault() {} };
  h.editorCanvas.listeners.pointerdown(pointer);
  h.editorCanvas.listeners.pointerup(pointer);
  assert.ok(h.editorCanvas.calls.some(call => call[0] === 'getImageData' && call[3] === 150 && call[4] === 150));
  assert.ok(h.editorCanvas.calls.some(call => call[0] === 'fillRect' && call[1] === 99 && call[2] === 99));
  const output = h.canvases.at(-1);
  assert.equal(output.width, 300);
  assert.equal(output.height, 150);
  assert.ok(output.calls.some(call => call[0] === 'clearRect' && call[1] === 150 && call[3] === 150));
  assert.equal(h.song.customCharacters.characterIcons.player.preset, 'custom');
});

test('ghost overlay shows the opposite sheet variant at the selected opacity', () => {
  const h = createHarness();
  h.element('icon-ghost-enabled').checked = true;
  h.element('icon-ghost-opacity').value = '25';
  h.element('icon-ghost-opacity').listeners.input({ target: { value: '25' } });
  h.context.syncIconEditor();
  assert.equal(h.ghostCanvas.width, 150);
  assert.equal(h.ghostCanvas.height, 150);
  const neutralGhost = h.ghostCanvas.calls.findLast(call => call[0] === 'drawImage');
  assert.deepEqual(neutralGhost.slice(2), [150, 0, 150, 150, 0, 0, 150, 150]);
  assert.equal(h.ghostCanvas.drawAlphas.at(-1), 0.25);
  assert.equal(h.element('icon-ghost-opacity-val').textContent, '25%');

  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  const losingGhost = h.ghostCanvas.calls.findLast(call => call[0] === 'drawImage');
  assert.deepEqual(losingGhost.slice(2), [0, 0, 150, 150, 0, 0, 150, 150]);
  assert.equal(h.ghostCanvas.drawAlphas.at(-1), 0.25);

  const drawsBeforeDisable = h.ghostCanvas.calls.filter(call => call[0] === 'drawImage').length;
  h.element('icon-ghost-enabled').checked = false;
  h.element('icon-ghost-enabled').listeners.change();
  assert.equal(h.ghostCanvas.calls.filter(call => call[0] === 'drawImage').length, drawsBeforeDisable);
  assert.equal(h.ghostCanvas.calls.at(-1)[0], 'clearRect');
});

test('linked 300x150 sheets show both full-resolution variants', () => {
  const h = createHarness();
  h.element('icon-link').value = 'https://github.com/example/repo/blob/main/icon.png';
  h.element('icon-link-load').listeners.click();
  assert.equal(h.song.customCharacters.characterIcons.player.image, 'https://raw.githubusercontent.com/example/repo/main/icon.png');
  assert.equal(h.editorCanvas.width, 150);
  assert.equal(h.editorCanvas.height, 150);
  assert.equal(h.editorCanvas.style.imageRendering, 'auto');
  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  assert.deepEqual(h.editorCanvas.calls.at(-1).slice(2), [150, 0, 150, 150, 0, 0, 150, 150]);
});

test('a 150x150 upload keeps its dimensions when edited and exported', () => {
  const h = createHarness();
  h.setDimensions({ naturalWidth: 150, naturalHeight: 150 });
  h.element('icon-upload').listeners.change({ target: { files: [{ type: 'image/png', size: 100 }] } });
  assert.equal(h.editorCanvas.width, 150);
  assert.equal(h.editorCanvas.height, 150);

  h.element('icon-variant').value = 'losing';
  h.element('icon-variant').listeners.change();
  const pointer = { button: 0, pointerId: 1, clientX: 100, clientY: 100, preventDefault() {} };
  h.editorCanvas.listeners.pointerdown(pointer);
  h.editorCanvas.listeners.pointerup(pointer);
  const output = h.canvases.at(-1);
  assert.equal(output.width, 300);
  assert.equal(output.height, 150);
  h.element('icon-export-png').listeners.click();
  assert.equal(h.canvases.at(-1).width, 300);
  assert.equal(h.canvases.at(-1).height, 150);
});

test('chart normalization retains high-resolution PNG data and rejects oversized data', () => {
  const h = createHarness();
  const png = 'data:image/png;base64,' + Buffer.alloc(150000, 42).toString('base64');
  const normalized = h.context.normalizeHealthIcons({
    player: { preset: 'custom', image: png, scale: 1.5, offsetX: -20, offsetY: 30,
      variantOffsets: { neutral: { x: 15, y: -8 }, losing: { x: -4 } } },
    library: [{ name: 'HQ', image: png, scale: 1.5, offsetX: -20, offsetY: 30,
      variantOffsets: { neutral: { x: 15, y: -8 }, losing: { x: -4 } } }]
  });
  assert.equal(normalized.player.image, png);
  assert.equal(normalized.library[0].image, png);
  for (const icon of [normalized.player, normalized.library[0]]) {
    assert.equal(icon.scale, 1.5);
    assert.equal(icon.offsetX, -20);
    assert.equal(icon.offsetY, 30);
    assert.deepEqual(JSON.parse(JSON.stringify(icon.variantOffsets)), { neutral: { x: 15, y: -8 }, losing: { x: -4 } });
  }
  const oversized = 'data:image/png;base64,' + Buffer.alloc(4 * 1024 * 1024 + 1).toString('base64');
  assert.equal(h.context.isValidHealthIconImage(oversized), false);
});

test('chart normalization logs and omits invalid layout fields', () => {
  const h = createHarness();
  const warnings = [];
  h.context.console = { warn: (...args) => warnings.push(args) };
  const icons = h.context.normalizeHealthIcons({
    player: { preset: 'bf', scale: 'large', offsetX: -101, offsetY: 100 },
    opponent: { preset: 'dad' },
    library: [{ name: 'Invalid', image: 'https://example.com/icon.png', scale: 2.1, offsetY: null }]
  });
  assert.equal(icons.player.scale, undefined);
  assert.equal(icons.player.offsetX, undefined);
  assert.equal(icons.player.offsetY, 100);
  assert.equal(icons.opponent.scale, undefined);
  assert.equal(icons.library[0].scale, undefined);
  assert.equal(icons.library[0].offsetY, undefined);
  assert.equal(warnings.length, 4);
});

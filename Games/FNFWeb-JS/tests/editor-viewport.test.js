const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const stageSource = fs.readFileSync(path.join(directory, 'stage-character-editor.js'), 'utf8');

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index++) {
    if (source[index] === '{') depth++;
    else if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not find end of ${name}`);
}

function createViewportContext() {
  const context = vm.createContext({
    EditorState: {
      stageView: { zoom: 1, panX: 0, panY: 0 },
      charView: { zoom: 1, panX: 0, panY: 0 }
    },
    document: { getElementById: () => null }
  });
  vm.runInContext(`
    const MIN_EDITOR_VIEW_ZOOM = 0.2;
    const MAX_EDITOR_VIEW_ZOOM = 8;
    const MAX_EDITOR_VIEW_PAN = 4000;
  `, context);
  ['getEditorViewportState', 'computeCanvasViewportTransform', 'panEditorView',
    'zoomEditorViewAtPoint', 'syncEditorViewControls', 'resetEditorView'].forEach(name => {
    vm.runInContext(functionSource(stageSource, name), context);
  });
  return context;
}

test('computeCanvasViewportTransform matches centered fit at default zoom and shifts with pan', () => {
  const context = createViewportContext();
  const base = context.computeCanvasViewportTransform(1000, 500, 1, { zoom: 1, panX: 0, panY: 0 });
  assert.ok(Math.abs(base.scale - 500 / 720) < 1e-9);
  assert.ok(Math.abs(base.offsetY) < 1e-9);
  assert.ok(Math.abs(base.offsetX - (1000 - 1280 * base.scale) / 2) < 1e-9);

  const view = { zoom: 1, panX: 0, panY: 0 };
  context.panEditorView(view, 120, -45);
  const panned = context.computeCanvasViewportTransform(1000, 500, 1, view);
  assert.equal(panned.offsetX, base.offsetX + 120);
  assert.equal(panned.offsetY, base.offsetY - 45);
});

test('zoomEditorViewAtPoint preserves the preview point under the cursor and reset restores defaults', () => {
  const context = createViewportContext();
  const view = context.getEditorViewportState('stage');
  const canvasX = 760;
  const canvasY = 210;

  const before = context.computeCanvasViewportTransform(1000, 600, 0.86, view);
  const previewXBefore = (canvasX - before.offsetX) / before.scale;
  const previewYBefore = (canvasY - before.offsetY) / before.scale;

  context.zoomEditorViewAtPoint(view, 1000, 600, 2.5, canvasX, canvasY);
  const after = context.computeCanvasViewportTransform(1000, 600, 0.86, view);
  const previewXAfter = (canvasX - after.offsetX) / after.scale;
  const previewYAfter = (canvasY - after.offsetY) / after.scale;

  assert.equal(view.zoom, 2.5);
  assert.ok(Math.abs(previewXAfter - previewXBefore) < 1e-9);
  assert.ok(Math.abs(previewYAfter - previewYBefore) < 1e-9);

  context.zoomEditorViewAtPoint(view, 1000, 600, 50, canvasX, canvasY);
  assert.equal(view.zoom, 8);
  context.zoomEditorViewAtPoint(view, 1000, 600, 0.01, canvasX, canvasY);
  assert.equal(view.zoom, 0.2);

  context.resetEditorView('stage');
  assert.deepEqual(JSON.parse(JSON.stringify(view)), { zoom: 1, panX: 0, panY: 0 });
});

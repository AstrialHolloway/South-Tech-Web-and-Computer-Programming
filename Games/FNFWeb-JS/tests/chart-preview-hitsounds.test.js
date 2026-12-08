const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const chartEditorSource = fs.readFileSync(
  path.join(__dirname, '..', 'chart-editor.js'),
  'utf8'
);

function createHarness() {
  const context = vm.createContext({
    EditorState: {
      previewHitsoundNotes: new WeakSet(),
      previewHitsoundTimeMs: null
    }
  });
  const start = chartEditorSource.indexOf('    function resetEditorPreviewHitsounds()');
  const end = chartEditorSource.indexOf('    function updateEditorNoteCount()', start);
  vm.runInContext(
    `${chartEditorSource.slice(start, end)}
      this.resetEditorPreviewHitsounds = resetEditorPreviewHitsounds;
      this.updateEditorPreviewHitsoundPosition = updateEditorPreviewHitsoundPosition;
      this.shouldPlayEditorPreviewHitsound = shouldPlayEditorPreviewHitsound;`,
    context
  );
  return context;
}

test('a preview note hitsound plays once across repeated render frames', () => {
  const h = createHarness();
  const note = { time: 1001 };
  let plays = 0;

  [990, 1003, 1010, 1018].forEach(timeMs => {
    h.updateEditorPreviewHitsoundPosition(timeMs);
    if (h.shouldPlayEditorPreviewHitsound(note, timeMs)) plays++;
  });

  assert.equal(plays, 1);
});

test('rewinding preview playback allows the note to hit again', () => {
  const h = createHarness();
  const note = { time: 1000 };

  h.updateEditorPreviewHitsoundPosition(1000);
  assert.equal(h.shouldPlayEditorPreviewHitsound(note, 1000), true);
  h.updateEditorPreviewHitsoundPosition(1300);
  h.updateEditorPreviewHitsoundPosition(500);
  h.updateEditorPreviewHitsoundPosition(1000);
  assert.equal(h.shouldPlayEditorPreviewHitsound(note, 1000), true);
});

test('small playback clock jitter does not reset a note hitsound', () => {
  const h = createHarness();
  const note = { time: 1000 };

  h.updateEditorPreviewHitsoundPosition(1000);
  assert.equal(h.shouldPlayEditorPreviewHitsound(note, 1000), true);
  h.updateEditorPreviewHitsoundPosition(990);
  assert.equal(h.shouldPlayEditorPreviewHitsound(note, 990), false);
});

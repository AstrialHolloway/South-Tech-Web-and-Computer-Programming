const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const modelSource = fs.readFileSync(path.join(directory, 'strumline-model.js'), 'utf8');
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

function stageContext(song) {
  const context = vm.createContext({ AppState: { activeSong: song } });
  vm.runInContext(modelSource, context);
  vm.runInContext(functionSource(stageSource, 'createPortableStageData'), context);
  vm.runInContext(functionSource(stageSource, 'remapStageStrumLineReferences'), context);
  return context;
}

test('stage exports use portable strumline labels and remap onto another multi-character song', () => {
  const sourceSong = {
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true },
      { id: 'custom-123-abc', attachment: 'custom', playable: true },
      { id: 'custom-456-def', attachment: 'custom', playable: false }
    ]
  };
  const stage = {
    theme: 'main',
    items: [
      { id: 'char-three', type: 'character', role: 'custom', lineId: 'custom-123-abc', name: 'custom-123-abc Character' },
      { id: 'char-four', type: 'character', role: 'custom', lineId: 'custom-456-def', name: 'custom-456-def Character' }
    ]
  };
  const sourceContext = stageContext(sourceSong);
  const portable = sourceContext.createPortableStageData(stage, sourceSong);

  assert.deepEqual(JSON.parse(JSON.stringify(portable.items.map(item => [
    item.lineId, item.strumlineIndex, item.name
  ]))), [
    ['strumline-3', 3, 'Strumline 3 Character'],
    ['strumline-4', 4, 'Strumline 4 Character']
  ]);
  assert.equal(stage.items[0].lineId, 'custom-123-abc');

  const targetSong = {
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true },
      { id: 'target-line-a', attachment: 'custom', playable: true },
      { id: 'target-line-b', attachment: 'custom', playable: false }
    ]
  };
  const targetContext = stageContext(targetSong);
  assert.equal(targetContext.remapStageStrumLineReferences(portable, targetSong), 0);
  assert.deepEqual(JSON.parse(JSON.stringify(portable.items.map(item => item.lineId))), [
    'target-line-a', 'target-line-b'
  ]);
});

test('stage import skips unsupported custom characters when the target has no extra strumlines', () => {
  const song = {
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true }
    ]
  };
  const stage = {
    theme: 'main',
    items: [
      { id: 'bg', type: 'builtInBg', name: 'Background', x: 640, y: 360, scaleX: 1, scaleY: 1 },
      { id: 'char-three', type: 'character', role: 'custom', lineId: 'strumline-3', strumlineIndex: 3, name: 'Strumline 3 Character' }
    ]
  };
  const context = stageContext(song);

  assert.equal(context.remapStageStrumLineReferences(stage, song), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(stage.items.map(item => item.id))), ['bg']);
});

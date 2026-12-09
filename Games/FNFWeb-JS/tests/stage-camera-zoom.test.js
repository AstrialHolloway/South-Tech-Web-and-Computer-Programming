const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const renderingSource = fs.readFileSync(path.join(directory, 'rendering.js'), 'utf8');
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

function createStageTestContext(song = {}) {
  const context = vm.createContext({
    AppState: { activeSong: song },
    isSkidAndPumpSong: () => false,
    isDaddyDearestSong: () => false
  });
  vm.runInContext(modelSource, context);
  vm.runInContext(`
    const MIN_STAGE_CAMERA_ZOOM = 0.2;
    const MAX_STAGE_CAMERA_ZOOM = 3;
    const DEFAULT_STAGE_CAMERA_ZOOM = 1;
  `, context);
  vm.runInContext(functionSource(renderingSource, 'clampStageCameraZoom'), context);
  vm.runInContext(functionSource(renderingSource, 'getStageCameraZoom'), context);
  vm.runInContext(functionSource(renderingSource, 'createDefaultStageData'), context);
  vm.runInContext(functionSource(stageSource, 'validateStageImport'), context);
  vm.runInContext(functionSource(stageSource, 'createPortableStageData'), context);
  return context;
}

test('default stage data initializes cameraZoom to 1 and getStageCameraZoom falls back safely', () => {
  const context = createStageTestContext({ strumLines: [
    { id: 'opponent', attachment: 'opponent', playable: false },
    { id: 'player', attachment: 'player', playable: true }
  ] });
  const stage = context.createDefaultStageData();

  assert.equal(stage.cameraZoom, 1);
  assert.equal(context.getStageCameraZoom({ customStage: stage }), 1);
  assert.equal(context.getStageCameraZoom({ customStage: { cameraZoom: 0.75 } }), 0.75);
  assert.equal(context.getStageCameraZoom({ customStage: { cameraZoom: 0.05 } }), 1);
  assert.equal(context.getStageCameraZoom({ customStage: { cameraZoom: 9 } }), 1);
  assert.equal(context.clampStageCameraZoom(0.05), 0.2);
  assert.equal(context.clampStageCameraZoom(5), 3);
  assert.equal(context.clampStageCameraZoom(0.754), 0.75);
});

test('stage import validation and portable export preserve valid cameraZoom and reject invalid values', () => {
  const song = {
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true }
    ]
  };
  const context = createStageTestContext(song);
  const stage = {
    theme: 'main',
    cameraZoom: 0.65,
    items: [
      { id: 'bg', type: 'builtInBg', name: 'Background', x: 640, y: 360, scaleX: 1, scaleY: 1 }
    ]
  };

  assert.doesNotThrow(() => context.validateStageImport(stage));
  const portable = context.createPortableStageData(stage, song);
  assert.equal(portable.cameraZoom, 0.65);

  assert.throws(
    () => context.validateStageImport({ ...stage, cameraZoom: 0.1 }),
    /cameraZoom must be between 0\.2 and 3/
  );
  assert.throws(
    () => context.validateStageImport({ ...stage, cameraZoom: '1.5' }),
    /cameraZoom must be between 0\.2 and 3/
  );
});

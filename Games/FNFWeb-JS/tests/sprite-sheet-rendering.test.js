const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const renderingSource = fs.readFileSync(path.join(__dirname, '..', 'rendering.js'), 'utf8');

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

test('miss poses use the directional sing miss animation when available', () => {
  const context = vm.createContext({});
  vm.runInContext(functionSource(renderingSource, 'getSpriteAnimationName'), context);
  const directions = ['LEFT', 'DOWN', 'UP', 'RIGHT'];

  directions.forEach((direction, lane) => {
    const sheet = {
      animations: {
        idle: [{}],
        [`sing${direction}miss`]: [{}]
      }
    };
    assert.equal(context.getSpriteAnimationName(sheet, 4, false, lane), `sing${direction}miss`);
  });

  assert.equal(context.getSpriteAnimationName({ animations: { idle: [{}] } }, 4, false, 1), 'idle');
});

test('Sparrow trim offsets position frames inside their centered source frame', () => {
  const context = vm.createContext({
    getImageAsset: () => ({ loaded: true, image: {} }),
    getSpriteAnimationName: () => 'idle'
  });
  vm.runInContext(functionSource(renderingSource, 'drawSpriteSheetCharacter'), context);
  const drawCalls = [];
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage(...args) { drawCalls.push(args); }
  };
  const sheet = {
    pngUrl: 'sprite.png',
    animations: {
      idle: [{
        x: 2718, y: 4973, width: 509, height: 902,
        frameX: -96, frameY: -34, frameWidth: 636, frameHeight: 941
      }]
    }
  };

  context.drawSpriteSheetCharacter(ctx, sheet, 0, 0, -1, 1, 1, 1, 1, { startedAt: 1 });

  assert.equal(drawCalls.length, 1);
  assert.equal(drawCalls[0][5], -222);
  assert.equal(drawCalls[0][6], -436.5);
  assert.equal(drawCalls[0][7], 509);
  assert.equal(drawCalls[0][8], 902);
});

test('flipX mirrors sprite sheet rendering horizontally via negative X scale', () => {
  const context = vm.createContext({
    getImageAsset: () => ({ loaded: true, image: {} }),
    getSpriteAnimationName: () => 'idle'
  });
  vm.runInContext(functionSource(renderingSource, 'drawSpriteSheetCharacter'), context);
  const scaleCalls = [];
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale(sx, sy) { scaleCalls.push([sx, sy]); },
    drawImage() {}
  };
  const sheet = {
    pngUrl: 'sprite.png',
    scaleX: 1.5,
    scaleY: 1.5,
    flipX: true,
    animations: {
      idle: [{ x: 0, y: 0, width: 100, height: 100 }]
    }
  };

  context.drawSpriteSheetCharacter(ctx, sheet, 0, 0, -1, 1, 1, 1, 1, { startedAt: 1 });

  assert.deepEqual(scaleCalls, [[-1.5, 1.5]]);
});

test('sprite sheet animations do not loop unless looped is explicitly true', () => {
  const context = vm.createContext({
    getImageAsset: () => ({ loaded: true, image: {} }),
    getSpriteAnimationName: () => 'singLEFT'
  });
  vm.runInContext(functionSource(renderingSource, 'drawSpriteSheetCharacter'), context);
  const drawnSrcX = [];
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage(_img, sx) { drawnSrcX.push(sx); }
  };
  const frames = [
    { x: 10, y: 0, width: 50, height: 50 },
    { x: 20, y: 0, width: 50, height: 50 }
  ];

  // Unset animationSettings -> clamps to last frame (20) after elapsed > frames
  context.drawSpriteSheetCharacter(
    ctx,
    { pngUrl: 'sprite.png', frameRate: 24, animations: { singLEFT: frames } },
    0, 0, 0, 1, 1, 1, 2, { startedAt: 1 }
  );
  // Explicitly looped: true -> wraps around to frame 0 (10) at 24 frames elapsed
  context.drawSpriteSheetCharacter(
    ctx,
    { pngUrl: 'sprite.png', frameRate: 24, animations: { singLEFT: frames }, animationSettings: { singLEFT: { looped: true } } },
    0, 0, 0, 1, 1, 1, 2, { startedAt: 1 }
  );

  assert.deepEqual(drawnSrcX, [20, 10]);
});

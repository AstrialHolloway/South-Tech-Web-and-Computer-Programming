const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const directory = path.join(__dirname, '..');
const modelSource = fs.readFileSync(path.join(directory, 'strumline-model.js'), 'utf8');
const editorSource = fs.readFileSync(path.join(directory, 'chart-editor.js'), 'utf8');
const menuSource = fs.readFileSync(path.join(directory, 'menu.js'), 'utf8');

function functionSource(source, name, nextName) {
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

function modelContext() {
  const context = vm.createContext({});
  vm.runInContext(modelSource, context);
  return context;
}

test('legacy charts resolve to two original-role lines without mutating their data', () => {
  const h = modelContext();
  const song = { notes: [{ time: 100, lane: 2, side: 0, sustain: 0 }] };
  const lines = h.getSongStrumLines(song);
  assert.equal(lines.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(lines.map(line => [line.id, line.attachment, line.x, line.playable]))), [
    ['opponent', 'opponent', 0.24, false],
    ['player', 'player', 0.76, true]
  ]);
  assert.equal(Object.hasOwn(song, 'strumLines'), false);
  assert.equal(h.getNoteSide(song.notes[0], song), 0);
  assert.equal(h.normalizeDisableMiddleScroll(undefined), false);
  assert.equal(h.normalizeDisableMiddleScroll(true), true);
  assert.throws(() => h.normalizeDisableMiddleScroll('false'), /true or false/);
  const editedLegacy = { notes: [{ time: 200, lane: 0, side: 1, sustain: 0 }] };
  h.ensureSongStrumLines(editedLegacy);
  assert.equal(editedLegacy.notes[0].lineId, 'player');
});

test('strumline model accepts one through five lines and rejects the sixth or malformed settings', () => {
  const h = modelContext();
  for (let count = 1; count <= 5; count++) {
    const lines = Array.from({ length: count }, (_, index) => ({
      id: `line-${index}`, attachment: index % 2 ? 'player' : 'custom',
      x: 0.5, playable: index % 2 === 1
    }));
    assert.equal(h.validateStrumLines(lines), lines);
  }
  const song = {};
  for (let index = 0; index < 3; index++) h.addCustomStrumLine(song);
  assert.equal(song.strumLines.length, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(song.strumLines.slice(2).map(line => line.id))), [
    'strumline-3', 'strumline-4', 'strumline-5'
  ]);
  assert.equal(h.getStrumLineDisplayName(song.strumLines[2], 2), 'Strumline 3');
  assert.equal(h.getStrumLineDisplayName(song.strumLines[4], 4), 'Strumline 5');
  assert.throws(() => h.addCustomStrumLine(song), /at most 5/);
  assert.throws(() => h.validateStrumLines([{ id: 'bad', attachment: 'custom', x: 1.1, playable: true }]), /X coordinate/);
  assert.throws(() => h.validateStrumLines([{ id: 'bad', attachment: 'custom', x: 0.5, playable: 'yes' }]), /playable/);
});

test('line attachment and playable settings map notes to player judgement correctly', () => {
  const h = modelContext();
  const song = { strumLines: [
    { id: 'cpu', attachment: 'opponent', x: 0.24, playable: false },
    { id: 'main-player', attachment: 'player', x: 0.76, playable: true },
    { id: 'custom-playable', attachment: 'custom', x: 0.35, playable: true },
    { id: 'custom-cpu', attachment: 'custom', x: 0.65, playable: false }
  ] };
  assert.equal(h.isPlayerNote({ lineId: 'cpu', side: 1 }, song), false);
  assert.equal(h.isPlayerNote({ lineId: 'main-player', side: 0 }, song), true);
  assert.equal(h.isPlayerNote({ lineId: 'custom-playable', side: 0 }, song), true);
  assert.equal(h.isPlayerNote({ lineId: 'custom-cpu', side: 1 }, song), false);
  assert.equal(h.getStrumLineX(song.strumLines[2], false, 0), 0.35);
  assert.equal(h.getStrumLineX(song.strumLines[2], true, 0), 0.5);
});

test('only the main strumline drives the legacy main-character pose', () => {
  const h = modelContext();
  assert.equal(h.isMainStrumLine({ id: 'opponent', attachment: 'opponent' }, 'opponent'), true);
  assert.equal(h.isMainStrumLine({ id: 'custom-opponent', attachment: 'opponent' }, 'opponent'), false);
  assert.equal(h.isMainStrumLine({ id: 'custom-player', attachment: 'custom', playable: true }, 'player'), false);
  assert.equal(h.isMainStrumLine(null, 'opponent'), true);
});

test('chart grid indexes notes by strumline and keeps legacy sides in their original columns', () => {
  const h = modelContext();
  const song = { strumLines: [
    { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false },
    { id: 'player', attachment: 'player', x: 0.76, playable: true },
    { id: 'extra', attachment: 'custom', x: 0.5, playable: true }
  ] };
  assert.equal(h.getChartStrumLineIndex({ lineId: 'extra', side: 1 }, song), 2);
  assert.equal(h.getChartStrumLineIndex({ side: 0 }, song), 0);
  assert.equal(h.getChartStrumLineIndex({ side: 1 }, song), 1);

  const legacy = { notes: [], strumLines: [
    { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false },
    { id: 'player', attachment: 'player', x: 0.76, playable: true }
  ] };
  assert.equal(h.getChartStrumLineIndex({ side: 0 }, legacy), 0);
  assert.equal(h.getChartStrumLineIndex({ side: 1 }, legacy), 1);
});

test('editor movement snaps normally but preserves exact timing while Shift is held', () => {
  const context = vm.createContext({});
  vm.runInContext(functionSource(editorSource, 'snapEditorNoteTime', 'copySelectedNotes'), context);
  assert.equal(context.snapEditorNoteTime(126, 25), 125);
  assert.equal(context.snapEditorNoteTime(126, 25, true), 126);
  assert.equal(context.snapEditorNoteTime(-12, 25, true), 0);
});

test('paste-to targets a strumline while preserving exact time, lane, and metadata', () => {
  const h = modelContext();
  const song = {
    bpm: 120,
    notes: [],
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true },
      { id: 'extra', attachment: 'custom', playable: false }
    ]
  };
  const context = vm.createContext({
    AppState: { activeSong: song },
    EditorState: { clipboardNotes: [
      { time: 1000, lane: 3, side: 0, sustain: 250, lineId: 'opponent', type: 'no-animation', customData: 'kept' }
    ] },
    MediaController: { getCurrentTimeSec: () => 2 },
    document: { getElementById: () => ({ value: '16' }) },
    getSongStrumLines: h.getSongStrumLines,
    getChartStrumLineIndex: h.getChartStrumLineIndex,
    getNoteSide: h.getNoteSide,
    recordStudioHistory() {},
    setSelectedEditorNotes(notes) { this.selected = notes; },
    updateEditorNoteCount() {},
    snapEditorNoteTime(time, step) { return Math.round(time / step) * step; }
  });
  vm.runInContext(functionSource(editorSource, 'assignEditorNoteToStrumLine', 'snapEditorNoteTime'), context);
  vm.runInContext(functionSource(editorSource, 'pasteCopiedNotes', 'moveSelectedNotesToStrumLine'), context);

  assert.equal(context.pasteCopiedNotes('extra'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(song.notes[0])), {
    time: 1000, lane: 3, side: 0, sustain: 250, lineId: 'extra', type: 'no-animation', customData: 'kept'
  });
  assert.equal(context.pasteCopiedNotes('missing-line'), false);
  assert.equal(song.notes.length, 1);
  assert.equal(context.pasteCopiedNotes(), true);
  assert.equal(song.notes[1].time, 2000);
  assert.equal(song.notes[1].lineId, 'opponent');
});

test('move-to changes only strumline identity, preserving selected note timing and lane', () => {
  const h = modelContext();
  const note = { time: 1375, lane: 2, side: 0, sustain: 125, lineId: 'opponent' };
  const song = {
    notes: [note],
    strumLines: [
      { id: 'opponent', attachment: 'opponent', playable: false },
      { id: 'player', attachment: 'player', playable: true },
      { id: 'extra', attachment: 'custom', playable: false }
    ]
  };
  const context = vm.createContext({
    AppState: { activeSong: song },
    EditorState: { selectedNote: note, selectedNotes: new Set([note]) },
    getSelectedEditorNotes() {
      return [...this.EditorState.selectedNotes].filter(selected => song.notes.includes(selected));
    },
    getSongStrumLines: h.getSongStrumLines,
    getNoteSide: h.getNoteSide,
    assignEditorNoteToStrumLine(noteToMove, line, activeSong) {
      noteToMove.side = h.getNoteSide({ lineId: line.id }, activeSong);
      noteToMove.lineId = line.id;
    },
    recordStudioHistory() {},
    syncStrumLineControls() {},
    updateEditorNoteCount() {}
  });
  vm.runInContext(functionSource(editorSource, 'moveSelectedNotesToStrumLine', 'deleteSelectedNotes'), context);

  assert.equal(context.moveSelectedNotesToStrumLine('extra'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(note)), {
    time: 1375, lane: 2, side: 0, sustain: 125, lineId: 'extra'
  });
});

test('duplicate notes are retained when moved and removed if they remain stacked', () => {
  const h = modelContext();
  const original = { time: 500, lane: 1, side: 0, lineId: 'opponent' };
  const song = {
    notes: [original],
    strumLines: [{ id: 'opponent', attachment: 'opponent', playable: false }]
  };
  const context = vm.createContext({
    AppState: { activeSong: song },
    EditorState: { selectedNote: original, selectedNotes: new Set([original]), pendingDuplicateNotes: new Set() },
    getSelectedEditorNotes() {
      return [...this.EditorState.selectedNotes].filter(note => song.notes.includes(note));
    },
    setSelectedEditorNotes(notes) {
      this.EditorState.selectedNotes = new Set(notes);
      this.EditorState.selectedNote = notes[0] || null;
    },
    getStackedChartNoteGroups: h.getStackedChartNoteGroups,
    recordStudioHistory() {},
    updateEditorNoteCount() {}
  });
  vm.runInContext(functionSource(editorSource, 'duplicateSelectedNotes', 'removeStackedDuplicateNotes'), context);
  vm.runInContext(functionSource(editorSource, 'removeStackedDuplicateNotes', 'pasteCopiedNotes'), context);

  assert.equal(context.duplicateSelectedNotes(), true);
  assert.equal(song.notes.length, 2);
  const duplicate = song.notes[1];
  duplicate.time = 1000;
  assert.equal(context.removeStackedDuplicateNotes(), 0);
  assert.equal(song.notes.length, 2);
  assert.equal(context.duplicateSelectedNotes(), true);
  assert.equal(context.removeStackedDuplicateNotes(), 1);
  assert.equal(song.notes.length, 2);
  assert.ok(song.notes.includes(original));
});

test('stacked-note grouping only matches the same time, lane, and strumline', () => {
  const h = modelContext();
  const song = { strumLines: [
    { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false },
    { id: 'player', attachment: 'player', x: 0.76, playable: true }
  ] };
  const notes = [
    { time: 500, lane: 1, side: 0, lineId: 'opponent' },
    { time: 508, lane: 1, side: 0, lineId: 'opponent' },
    { time: 500, lane: 1, side: 1, lineId: 'player' },
    { time: 509, lane: 1, side: 0, lineId: 'opponent' }
  ];
  const groups = h.getStackedChartNoteGroups(notes, song, 2, 0.24);
  assert.equal(groups.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(groups[0])), JSON.parse(JSON.stringify(notes.slice(0, 2))));
});

test('middle-scroll duplicate notes render once while retaining all character animation targets', () => {
  const h = modelContext();
  const song = { strumLines: [
    { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false },
    { id: 'player', attachment: 'player', x: 0.76, playable: true },
    { id: 'extra', attachment: 'custom', x: 0.5, playable: false }
  ] };
  const notes = [
    { time: 500, lane: 1, lineId: 'opponent', side: 0 },
    { time: 500, lane: 1, lineId: 'extra', side: 0 },
    { time: 500, lane: 1, lineId: 'player', side: 1 }
  ];
  const groups = h.getRenderableNoteGroups(notes, song, true);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].notes.length, 3);
  assert.equal(groups[0].player, true);
  assert.deepEqual(JSON.parse(JSON.stringify(groups[0].notes.map(note => note.lineId))), ['opponent', 'extra', 'player']);
  const linePoses = {};
  const animationTargets = h.dispatchNoteAnimations(notes, song, 1, 0.3, linePoses);
  assert.deepEqual([...animationTargets].sort(), ['extra', 'opponent', 'player']);
  assert.deepEqual(Object.keys(linePoses).sort(), ['extra', 'opponent', 'player']);
  const staticTarget = { time: 500, lane: 1, lineId: 'extra', type: 'no-animation' };
  assert.equal(h.dispatchNoteAnimations([staticTarget], song, 1, 0.3, linePoses).size, 0);
  const altTarget = { time: 700, lane: 2, lineId: 'extra', type: 'alt-animation' };
  h.dispatchNoteAnimations([altTarget], song, 2, 0.3, linePoses);
  assert.equal(linePoses.extra.alt, true);
  assert.equal(h.dispatchChartEvent({
    time: 900, type: 'play-animation', lineId: 'extra', animation: 'hey'
  }, song, linePoses, 4), true);
  assert.equal(linePoses.extra.animation, 'hey');
  assert.equal(linePoses.extra.startedAt, 4);
  assert.equal(h.dispatchChartEvent({
    time: 900, type: 'play-animation', lineId: 'missing', animation: 'hey'
  }, song, linePoses, 4), false);
  const differentTime = h.getRenderableNoteGroups([...notes, { ...notes[0], time: 501 }], song, true);
  assert.equal(differentTime.length, 2);
});

test('no-animation label is editor-only and serialization keeps note metadata', () => {
  const h = modelContext();
  const editorContext = vm.createContext({});
  vm.runInContext(functionSource(editorSource, 'drawEditorNoteTypeLabel', 'getSelectedStrumLine'), editorContext);
  const calls = [];
  const ctx = { save() {}, restore() {}, fillText(...args) { calls.push(args); } };
  editorContext.drawEditorNoteTypeLabel(ctx, { type: 'no-animation' }, 12, 14, 40);
  editorContext.drawEditorNoteTypeLabel(ctx, { type: 'default' }, 12, 14, 40);
  assert.deepEqual(calls, [['1', 12, 14]]);
  const serialized = h.serializeChartNote({
    time: 500, lane: 3, side: 0, sustain: 125, lineId: 'custom', type: 'no-animation', sourceTag: 'kept'
  });
  assert.equal(Array.isArray(serialized), false);
  assert.equal(serialized.type, 'no-animation');
  assert.equal(serialized.sourceTag, 'kept');
  assert.equal(h.parseChartNote(serialized).lineId, 'custom');
});

test('shared chart serialization preserves extended layout and remains compact for legacy notes', () => {
  const h = modelContext();
  const payloadContext = vm.createContext({
    hasCharacterOutlineSettings: () => false,
    serializeChartNote: h.serializeChartNote
  });
  vm.runInContext(functionSource(menuSource, 'getShareChartPayload', 'generateShareExportCode'), payloadContext);
  const legacy = payloadContext.getShareChartPayload({
    title: 'Legacy', bpm: 120, notes: [{ time: 100, lane: 2, side: 0, sustain: 0 }]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(legacy.n)), [[100, 2, 0, 0]]);
  assert.equal('strumLines' in legacy, false);

  const song = {
    title: 'Extended', bpm: 150, notes: [
      { time: 500, lane: 1, side: 0, sustain: 200, lineId: 'extra', type: 'no-animation', customData: 9 }
    ],
    strumLines: [
      { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false, preset: 'dad' },
      { id: 'player', attachment: 'player', x: 0.76, playable: true, preset: 'bf' },
      { id: 'extra', attachment: 'custom', x: 0.35, playable: true, preset: 'spooky' }
    ],
    disableMiddleScroll: true,
    introDuration: 3.5,
    endingDuration: 4.2,
    customCharacters: { lines: { extra: [{ id: 'part' }] }, linesModified: true }
  };
  const payload = payloadContext.getShareChartPayload(song);
  assert.equal(payload.disableMiddleScroll, true);
  assert.equal(payload.introDuration, 3.5);
  assert.equal(payload.endingDuration, 4.2);
  assert.equal(payload.strumLines[2].x, 0.35);
  assert.equal(payload.n[0].lineId, 'extra');
  assert.equal(payload.n[0].customData, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(payload.customCharacters.lines)), { extra: [{ id: 'part' }] });
  assert.deepEqual(JSON.parse(JSON.stringify(h.parseChartNote(payload.n[0]))), JSON.parse(JSON.stringify(payload.n[0])));
});

test('Codename chart parsing retains line identity, playable mapping, and extension metadata', () => {
  const context = modelContext();
  const parseStart = menuSource.indexOf('function parseCodenameEngineChart(');
  const parseEnd = menuSource.indexOf('function isCodenameEngineChartText(', parseStart);
  vm.runInContext(menuSource.slice(parseStart, parseEnd), context);
  const result = context.parseCodenameEngineChart(JSON.stringify({
    events: [{ time: 12, name: 'kept' }],
    noteTypes: [{ name: 'custom type' }],
    fnfWebCustomCharacters: { lines: { 'side-line': [{ id: 'custom-part' }] } },
    fnfWebDisableMiddleScroll: true,
    strumLines: [
      { position: 'dad', characters: ['dad'], notes: [{ time: 100, id: 2, sLen: 0, type: 0, extra: 'note' }] },
      { position: 'boyfriend', characters: ['bf'], notes: [{ time: 200, id: 3, sLen: 25, type: 0 }] },
      { position: 'custom', strumLineId: 'side-line', attachment: 'custom', playable: true,
        preset: 'spooky', strumLinePos: 0.4,
        notes: [{ time: 300, id: 1, sLen: 0, type: 0 }] }
    ]
  }));
  const normalized = JSON.parse(JSON.stringify(result));
  assert.equal(normalized.strumLines.length, 3);
  assert.equal(normalized.strumLines[2].id, 'side-line');
  assert.equal(normalized.strumLines[2].playable, true);
  assert.equal(normalized.notes[2].lineId, 'side-line');
  assert.equal(normalized.notes[0].codenameData.extra, 'note');
  assert.equal(normalized.codenameData.events[0].name, 'kept');
  assert.equal(normalized.codenameData.noteTypes[0].name, 'custom type');
  assert.equal(normalized.disableMiddleScroll, true);
  assert.equal(normalized.customCharacters.lines['side-line'][0].id, 'custom-part');
});

test('active Codename imports preserve FNF Web custom characters', () => {
  const context = modelContext();
  Object.assign(context, {
    AppState: { activeSong: null, options: {} },
    saveOptions() {},
    updateActiveSongHeader() {},
    refreshMenuSongList() {}
  });
  const parseStart = menuSource.indexOf('function parseCodenameEngineChart(');
  const parseEnd = menuSource.indexOf('function isCodenameEngineChartText(', parseStart);
  vm.runInContext([
    menuSource.slice(parseStart, parseEnd),
    functionSource(menuSource, 'isCodenameEngineChartText'),
    functionSource(menuSource, 'importChartFromString')
  ].join('\n'), context);

  context.importChartFromString(JSON.stringify({
    fnfWebCustomCharacters: { lines: { extra: [{ id: 'imported-part' }] }, linesModified: true },
    strumLines: [{
      position: 'custom',
      strumLineId: 'extra',
      attachment: 'custom',
      playable: true,
      notes: [{ time: 100, id: 0, sLen: 0 }]
    }]
  }));

  assert.equal(context.AppState.activeSong.customCharacters.lines.extra[0].id, 'imported-part');
  assert.equal(context.AppState.activeSong.customCharacters.linesModified, true);
});

test('Codename import omits hidden lines and their notes while retaining visible line routing', () => {
  const context = modelContext();
  const parseStart = menuSource.indexOf('function parseCodenameEngineChart(');
  const parseEnd = menuSource.indexOf('function isCodenameEngineChartText(', parseStart);
  vm.runInContext(menuSource.slice(parseStart, parseEnd), context);
  const result = context.parseCodenameEngineChart(JSON.stringify({
    fnfWebCustomCharacters: {
      lines: {
        'hidden-line': [{ id: 'hidden-part' }],
        'side-line': [{ id: 'visible-part' }]
      },
      linesOutline: {
        'hidden-line': { color: '#000000' },
        'side-line': { color: '#ffffff' }
      }
    },
    strumLines: [
      { position: 'dad', characters: ['dad'], visible: true, notes: [{ time: 100, id: 0 }] },
      { position: 'boyfriend', characters: ['bf'], visible: false, notes: [{ time: 150, id: 1 }] },
      { position: 'custom', strumLineId: 'side-line', attachment: 'custom', playable: true,
        visible: true, notes: [{ time: 200, id: 2 }] },
      { position: 'boyfriend', characters: ['bf'], visible: true, notes: [{ time: 300, id: 3 }] }
    ]
  }));
  const normalized = JSON.parse(JSON.stringify(result));
  assert.deepEqual(normalized.strumLines.map(line => line.id), ['opponent', 'side-line', 'player']);
  assert.deepEqual(normalized.notes.map(note => note.time), [100, 200, 300]);
  assert.deepEqual(normalized.notes.map(note => note.lineId), ['opponent', 'side-line', 'player']);
  assert.deepEqual(normalized.notes.map(note => note.side), [0, 1, 1]);
  assert.equal(normalized.customCharacters.lines['hidden-line'], undefined);
  assert.equal(normalized.customCharacters.linesOutline['hidden-line'], undefined);
  assert.equal(normalized.customCharacters.lines['side-line'][0].id, 'visible-part');
});

test('Codename export routes unlinked notes to existing lines by side and playability', () => {
  const context = modelContext();
  let exportedJSON;
  Object.assign(context, {
    AppState: {
      activeSong: {
        title: 'Unlinked Notes',
        notes: [
          { time: 100, lane: 0, side: 0, sustain: 0 },
          { time: 200, lane: 1, side: 1, sustain: 0 },
          { time: 300, lane: 2, side: 0, sustain: 0, lineId: 'hidden-line' }
        ],
        strumLines: [
          { id: 'cpu-line', attachment: 'custom', x: 0.3, playable: false },
          { id: 'player-line', attachment: 'custom', x: 0.7, playable: true },
          { id: 'hidden-line', attachment: 'custom', x: 0.5, playable: false, visible: false }
        ]
      },
      options: { scrollSpeed: 1 }
    },
    Blob: function (parts) { exportedJSON = parts[0]; },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    document: { createElement: () => ({ click() {} }) },
    showToast() {}
  });
  vm.runInContext(functionSource(menuSource, 'exportCodenameEngineJSON'), context);

  context.exportCodenameEngineJSON();

  const lines = JSON.parse(exportedJSON).strumLines;
  assert.equal(lines.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(lines.map(line => line.notes.map(note => note.time)))), [
    [100],
    [200]
  ]);
});

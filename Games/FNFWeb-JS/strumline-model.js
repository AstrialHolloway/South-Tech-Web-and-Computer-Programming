const MAX_STRUMLINES = 5;

function normalizeDisableMiddleScroll(value) {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new Error('disableMiddleScroll must be true or false.');
  return value;
}

function getLegacyStrumLines(song) {
  const opponentPreset = song && song.customCharacters && song.customCharacters.opponentPreset;
  const playerPreset = song && song.customCharacters && song.customCharacters.playerPreset;
  return [
    { id: 'opponent', attachment: 'opponent', x: 0.24, playable: false, preset: opponentPreset || 'dad' },
    { id: 'player', attachment: 'player', x: 0.76, playable: true, preset: playerPreset || 'bf' }
  ];
}

function getSongStrumLines(song) {
  return song && Array.isArray(song.strumLines) ? song.strumLines : getLegacyStrumLines(song);
}

function ensureSongStrumLines(song) {
  if (!Array.isArray(song.strumLines)) {
    song.strumLines = getLegacyStrumLines(song);
    if (Array.isArray(song.notes)) {
      song.notes.forEach(note => {
        if (note.lineId === undefined && note.line === undefined && (note.side === 0 || note.side === 1)) {
          note.lineId = note.side === 1 ? 'player' : 'opponent';
        }
      });
    }
  }
  return song.strumLines;
}

function validateStrumLines(lines) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > MAX_STRUMLINES) {
    throw new Error(`Strumlines must contain between 1 and ${MAX_STRUMLINES} lines.`);
  }
  const ids = new Set();
  lines.forEach((line, index) => {
    if (!line || typeof line !== 'object' || Array.isArray(line)) throw new Error(`Strumline ${index + 1} must be an object.`);
    if (typeof line.id !== 'string' || !line.id.trim() || ids.has(line.id)) throw new Error(`Strumline ${index + 1} needs a unique ID.`);
    ids.add(line.id);
    if (!['opponent', 'player', 'custom'].includes(line.attachment)) throw new Error(`Strumline ${index + 1} has an invalid attachment.`);
    if (typeof line.playable !== 'boolean') throw new Error(`Strumline ${index + 1} playable must be true or false.`);
    if (line.attachment !== 'custom' && line.x !== undefined && (!Number.isFinite(line.x) || line.x < 0 || line.x > 1)) {
      throw new Error(`Strumline ${index + 1} X coordinate must be between 0 and 1.`);
    }
    if (line.attachment === 'custom' && line.x !== undefined && (!Number.isFinite(line.x) || line.x < 0 || line.x > 1)) {
      throw new Error(`Strumline ${index + 1} X coordinate must be between 0 and 1.`);
    }
    if (line.preset !== undefined && !['bf', 'dad', 'spooky', 'custom'].includes(line.preset)) {
      throw new Error(`Strumline ${index + 1} has an unknown character preset.`);
    }
  });
  return lines;
}

function addCustomStrumLine(song) {
  const lines = ensureSongStrumLines(song);
  if (lines.length >= MAX_STRUMLINES) throw new Error(`A song can have at most ${MAX_STRUMLINES} strumlines.`);
  let number = lines.length + 1;
  while (lines.some(line => line.id === `strumline-${number}`)) number++;
  const id = `strumline-${number}`;
  const line = { id, attachment: 'custom', x: 0.5, playable: true, preset: 'dad' };
  lines.push(line);
  return line;
}

function getStrumLineDisplayName(line, index) {
  if (line && line.id === 'opponent') return 'Opponent';
  if (line && line.id === 'player') return 'Player';
  return `Strumline ${index + 1}`;
}

function getNoteStrumLine(note, song) {
  const lines = getSongStrumLines(song);
  if (note && typeof note.lineId === 'string') return lines.find(line => line.id === note.lineId) || null;
  if (note && Number.isInteger(note.line) && note.line >= 0) return lines[note.line] || null;
  return null;
}

function getChartStrumLineIndex(note, song) {
  const lines = getSongStrumLines(song);
  const line = getNoteStrumLine(note, song);
  if (line) return lines.indexOf(line);

  const isPlayer = Boolean(note && note.side === 1);
  const roleLineIndex = lines.findIndex(entry => entry.id === (isPlayer ? 'player' : 'opponent'));
  if (roleLineIndex !== -1) return roleLineIndex;

  const matchingLineIndex = lines.findIndex(entry => isPlayerStrumLine(entry) === isPlayer);
  return matchingLineIndex === -1 ? 0 : matchingLineIndex;
}

function getStackedChartNoteGroups(notes, song, maxDistancePx = 2, pixelsPerMs = 0.24) {
  const columns = new Map();
  notes.forEach((note, index) => {
    const column = `${getChartStrumLineIndex(note, song)}|${note.lane}`;
    if (!columns.has(column)) columns.set(column, []);
    columns.get(column).push({ note, index });
  });
  const stackedGroups = [];
  columns.forEach(entries => {
    entries.sort((a, b) => a.note.time - b.note.time || a.index - b.index);
    let group = [];
    entries.forEach(entry => {
      if (group.length && (entry.note.time - group[0].note.time) * pixelsPerMs > maxDistancePx) {
        if (group.length > 1) stackedGroups.push(group.map(item => item.note));
        group = [];
      }
      group.push(entry);
    });
    if (group.length > 1) stackedGroups.push(group.map(item => item.note));
  });
  return stackedGroups;
}

function isPlayerStrumLine(line) {
  return Boolean(line && (line.attachment === 'player' || (line.attachment === 'custom' && line.playable)));
}

function isMainStrumLine(line, role) {
  return !line || line.id === role;
}

function isPlayerNote(note, song) {
  const line = getNoteStrumLine(note, song);
  return line ? isPlayerStrumLine(line) : Boolean(note && note.side === 1);
}

function getNoteSide(note, song) {
  return isPlayerNote(note, song) ? 1 : 0;
}

function getStrumLineX(line, middleScroll, fallbackX) {
  if (middleScroll) return 0.5;
  if (!line) return fallbackX;
  if (line.attachment === 'opponent') return 0.24;
  if (line.attachment === 'player') return 0.76;
  return Number.isFinite(line.x) ? line.x : 0.5;
}

function serializeChartNote(note) {
  const hasExtendedFields = Object.keys(note).some(key => !['time', 'lane', 'side', 'sustain', '_lastTick'].includes(key));
  if (!hasExtendedFields) return [note.time, note.lane, note.side, note.sustain || 0];
  const serialized = {};
  Object.keys(note).forEach(key => {
    if (key !== '_lastTick') serialized[key] = note[key];
  });
  serialized.sustain = note.sustain || 0;
  return serialized;
}

function getRenderableNoteGroups(notes, song, middleScroll) {
  const groups = new Map();
  notes.forEach(note => {
    const line = getNoteStrumLine(note, song);
    const x = middleScroll ? 0.5 : getStrumLineX(line, middleScroll, getNoteSide(note, song) ? 0.76 : 0.24);
    const key = `${note.time}|${note.lane}|${x}`;
    if (!groups.has(key)) groups.set(key, { time: note.time, lane: note.lane, x, notes: [], player: false });
    const group = groups.get(key);
    group.notes.push(note);
    group.player = group.player || isPlayerNote(note, song);
  });
  return Array.from(groups.values());
}

function dispatchNoteAnimations(notes, song, pose, timer, linePoses) {
  const targets = new Set();
  notes.forEach(note => {
    if (note.type === 'no-animation') return;
    const line = getNoteStrumLine(note, song);
    if (!line) return;
    const prevAlt = Boolean(linePoses[line.id] && !linePoses[line.id].animation && linePoses[line.id].alt);
    linePoses[line.id] = {
      pose,
      timer,
      alt: note.type === 'alt-animation' || (targets.has(line.id) && prevAlt),
      startedAt: typeof performance === 'undefined' ? 0 : performance.now() / 1000
    };
    targets.add(line.id);
  });
  return targets;
}

function dispatchChartEvent(event, song, linePoses, nowSec = typeof performance === 'undefined' ? 0 : performance.now() / 1000, lineAltIdle = null) {
  if (!event) return false;
  if (event.type === 'play-video') {
    if (typeof EventVideoController !== 'undefined') {
      if (event.removeVideo) {
        EventVideoController.stop(event.channel || 'main');
        return true;
      }
      EventVideoController.play(event, song);
      return true;
    }
    return false;
  }
  if (event.type === 'blackout') {
    if (typeof StageBlackoutController !== 'undefined') {
      StageBlackoutController.trigger(event);
      return true;
    }
    return false;
  }
  if (event.type === 'subtitle') {
    if (typeof StageSubtitleController !== 'undefined') {
      StageSubtitleController.trigger(event, song);
      return true;
    }
    return false;
  }
  if (event.type === 'stage-event') {
    if (typeof StageElementTweenController !== 'undefined') {
      const targetId = String(event.stageItemId || '');
      if (targetId.startsWith('group:')) {
        const groups =
          (song && song.customStage && Array.isArray(song.customStage.groups) && song.customStage.groups) ||
          (typeof AppState !== 'undefined' && AppState.activeSong && AppState.activeSong.customStage && Array.isArray(AppState.activeSong.customStage.groups) && AppState.activeSong.customStage.groups) ||
          [];
        const group = groups.find(g => g && `group:${g.id}` === targetId);
        if (!group || !Array.isArray(group.itemIds) || !group.itemIds.length) return false;
        let triggeredAny = false;
        group.itemIds.forEach(itemId => {
          if (StageElementTweenController.trigger({ ...event, stageItemId: itemId }, song)) {
            triggeredAny = true;
          }
        });
        return triggeredAny;
      }
      return StageElementTweenController.trigger(event, song);
    }
    return false;
  }
  if (event.type === 'camera-flash') {
    if (typeof CameraFlashController !== 'undefined') {
      return CameraFlashController.trigger(event);
    }
    return false;
  }
  if (typeof event.lineId !== 'string') return false;
  const line = getSongStrumLines(song).find(entry => entry.id === event.lineId);
  if (!line) return false;
  if (event.type === 'toggle-alt-idle') {
    const targetMap = lineAltIdle || (linePoses && (linePoses._altIdle || (linePoses._altIdle = {})));
    if (!targetMap) return false;
    targetMap[line.id] = !targetMap[line.id];
    if (linePoses && linePoses[line.id] && linePoses[line.id].pose === -1) {
      delete linePoses[line.id];
    }
    return true;
  }
  if (event.type !== 'play-animation' || typeof event.animation !== 'string' || !event.animation) return false;
  const endTime = Number.isFinite(Number(event.endTime)) && Number(event.endTime) > 0 ? Number(event.endTime) : null;
  linePoses[line.id] = {
    pose: -1,
    timer: endTime ?? Infinity,
    endTime,
    revertToIdle: event.revertToIdle !== false,
    animation: event.animation,
    startedAt: nowSec
  };
  return true;
}

function parseChartNote(note) {
  if (!Array.isArray(note)) return note;
  const result = { time: note[0], lane: note[1], side: note[2], sustain: note[3] || 0 };
  if (note.length > 4) {
    if (typeof note[4] === 'string') result.lineId = note[4];
    else if (Number.isInteger(note[4])) result.line = note[4];
    else result.tupleExtras = note.slice(4);
  }
  if (note.length > 5) result.type = note[5];
  if (note.length > 6) result.tupleExtras = (result.tupleExtras || []).concat(note.slice(6));
  return result;
}

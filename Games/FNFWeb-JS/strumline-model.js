const MAX_STRUMLINES = 10;
let lastHardwareKeyboardAt = 0;
let hardwareKeyboardActive = false;

function isHardwareKeyboardWorking() {
  if (typeof window !== 'undefined' && typeof window.isHardwareKeyboardWorking === 'boolean') {
    return window.isHardwareKeyboardWorking;
  }
  return Boolean(hardwareKeyboardActive);
}

function detectMobileDevice() {
  const ua = navigator.userAgent || '';
  const maxTouch = navigator.maxTouchPoints || 0;
  const isIPadPro5thGenOrIPad =
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && maxTouch > 1);
  const isPhoneOrAndroidUA =
    /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const uaDataMobile = Boolean(navigator.userAgentData && navigator.userAgentData.mobile);

  // Desktop PCs with touchscreens or pens still report fine pointer + hover support.
  const hasFinePointer =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(pointer: fine)').matches ||
      window.matchMedia('(hover: hover)').matches);
  const primaryCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = maxTouch > 0 || 'ontouchstart' in window;

  if (isIPadPro5thGenOrIPad || isPhoneOrAndroidUA || uaDataMobile) {
    return true;
  }

  // Only treat touch-only devices as mobile; keep PCs with mouse/trackpad hidden.
  return Boolean(hasTouch && primaryCoarsePointer && !hasFinePointer);
}

function syncMobileTouchControls(inGame) {
  const isMobile = detectMobileDevice();
  document.documentElement.dataset.mobileDevice = isMobile ? 'true' : 'false';
  const touchPad = document.getElementById('mobile-touch-controls');
  if (!touchPad) return;
  const activeGame =
    typeof inGame === 'boolean'
      ? inGame
      : document.getElementById('screen-game')?.classList.contains('hidden') === false;
  const hideForHardwareKeyboard = typeof isHardwareKeyboardWorking === 'function'
    ? Boolean(isHardwareKeyboardWorking())
    : Boolean(hardwareKeyboardActive);
  touchPad.classList.toggle('hidden', !(isMobile && activeGame && !hideForHardwareKeyboard));
}

if (typeof window !== 'undefined') {
  window.detectMobileDevice = detectMobileDevice;
  window.syncMobileTouchControls = syncMobileTouchControls;
  window.addEventListener('DOMContentLoaded', () => syncMobileTouchControls());
  window.addEventListener('resize', () => syncMobileTouchControls());
  window.addEventListener('orientationchange', () => syncMobileTouchControls());
  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.key === 'Unidentified') return;
    lastHardwareKeyboardAt = Date.now();
    hardwareKeyboardActive = true;
    syncMobileTouchControls();
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const touchPad = document.getElementById('mobile-touch-controls');
    if (touchPad && touchPad.contains(e.target)) {
      hardwareKeyboardActive = false;
      syncMobileTouchControls();
    }
  });
}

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

function countNonGfStrumLines(lines) {
  return (Array.isArray(lines) ? lines : []).filter(l => l && l.id !== 'gf' && !l.isGfStrum).length;
}

function validateStrumLines(lines) {
  const nonGfCount = countNonGfStrumLines(lines);
  const gfCount = Array.isArray(lines) ? lines.filter(l => l && (l.id === 'gf' || l.isGfStrum)).length : 0;
  if (!Array.isArray(lines) || lines.length < 1 || nonGfCount > MAX_STRUMLINES || gfCount > 1) {
    throw new Error(`Strumlines must contain between 1 and ${MAX_STRUMLINES} character lines (plus at most 1 GF Strum).`);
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
  if (countNonGfStrumLines(lines) >= MAX_STRUMLINES) throw new Error(`A song can have at most ${MAX_STRUMLINES} character strumlines.`);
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
  if (line && (line.id === 'gf' || line.isGfStrum)) return 'GF';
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

function getGfStrumLine(song) {
  const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
  return lines.find(l => l && (
    l.id === 'gf' ||
    l.isGfStrum ||
    /^gf(?:$|[-_\s])/i.test(String(l.characterName || '').trim()) ||
    /^gf(?:$|[-_\s])/i.test(String(l.preset || '').trim())
  )) || null;
}

function findCharacterAnimationCaseInsensitive(sheet, targetName) {
  if (!sheet || !targetName) return '';
  const merged = typeof getMergedSheetAnimations === 'function'
    ? getMergedSheetAnimations(sheet)
    : (sheet.animations || {});
  const lower = String(targetName).trim().toLowerCase();
  return Object.keys(merged).find(
    k => k.trim().toLowerCase() === lower && Array.isArray(merged[k]) && merged[k].length > 0
  ) || '';
}

function triggerGfReactionAnimation(song, animName, linePoses, durationSec = 1.2) {
  if (!song || !linePoses) return false;
  const gfLine = getGfStrumLine(song);
  if (!gfLine || !gfLine.id) return false;
  const candidateIds = [gfLine.id];

  let matchedId = '';
  let matchedSheet = null;
  let exactAnim = '';
  for (const id of candidateIds) {
    const sh = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, id) : null;
    if (!sh) continue;
    const found = findCharacterAnimationCaseInsensitive(sh, animName);
    if (found) {
      matchedId = id;
      matchedSheet = sh;
      exactAnim = found;
      break;
    }
  }
  if (!matchedId || !exactAnim) return false;

  const merged = typeof getMergedSheetAnimations === 'function'
    ? getMergedSheetAnimations(matchedSheet)
    : (matchedSheet.animations || {});
  const frames = merged[exactAnim] || [];
  const settings = matchedSheet.animationSettings?.[exactAnim] || {};
  const fps = Number(settings.fps) > 0 ? Number(settings.fps) : (Number(matchedSheet.frameRate) > 0 ? Number(matchedSheet.frameRate) : 24);
  const fullAnimSec = frames.length > 0 ? (frames.length / fps) : durationSec;
  const finalDuration = Math.max(durationSec, fullAnimSec);

  const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
  linePoses[matchedId] = {
    pose: -1,
    timer: finalDuration,
    endTime: finalDuration,
    endTimeSec: finalDuration,
    endSec: nowSec + finalDuration,
    revertToIdle: true,
    animation: exactAnim,
    startedAt: nowSec
  };
  return true;
}

const GfComboState = {
  lastCheerMilestone: 0,
  reset() {
    this.lastCheerMilestone = 0;
  },
  onComboHit(newCombo, song, linePoses) {
    if (newCombo === 50 && this.lastCheerMilestone < 50) {
      this.lastCheerMilestone = 50;
      triggerGfReactionAnimation(song, 'Cheer', linePoses, 1.3);
    } else if (newCombo === 200 && this.lastCheerMilestone < 200) {
      this.lastCheerMilestone = 200;
      triggerGfReactionAnimation(song, 'Cheer', linePoses, 1.5);
    }
  },
  onComboBreak(brokenCombo, song, linePoses) {
    this.lastCheerMilestone = 0;
    if (brokenCombo >= 50) {
      triggerGfReactionAnimation(song, 'Crying', linePoses, 1.8);
    }
  }
};

function dispatchNoteAnimations(notes, song, pose, timer, linePoses) {
  const orderedNotes = (Array.isArray(notes) ? notes : [])
    .slice()
    .sort((a, b) => (Number(a?.sustain) || 0) - (Number(b?.sustain) || 0));

  const targets = new Set();
  orderedNotes.forEach(note => {
    if (note.type === 'no-animation') return;
    const line = getNoteStrumLine(note, song);
    if (!line) return;
    const prevAlt = Boolean(linePoses[line.id] && !linePoses[line.id].animation && linePoses[line.id].alt);
    const customSuffix = (typeof note.type === 'string' && note.type.startsWith('suffix:'))
      ? note.type.slice('suffix:'.length)
      : (targets.has(line.id) && linePoses[line.id] ? (linePoses[line.id].suffix || '') : '');
    const resolvedPose = Number.isInteger(note.lane) ? note.lane : pose;
    linePoses[line.id] = {
      pose: resolvedPose,
      timer,
      alt: note.type === 'alt-animation' || (targets.has(line.id) && prevAlt),
      ...(customSuffix ? { suffix: customSuffix } : {}),
      startedAt: typeof performance === 'undefined' ? 0 : performance.now() / 1000
    };
    targets.add(line.id);
  });
  return targets;
}
function isLegacyCameraSystem(song) {
  if (!song || typeof song !== 'object') return true;
  if (song.cameraSystemVersion === 2 || song.customStage?.cameraSystemVersion === 2) {
    return false;
  }
  return true;
}

function getCharacterCameraFocusPoint(song, targetId) {
  const stage = song?.customStage;
  const mode = stage?.cameraMode === 'psych' ? 'psych' : 'vslice';
  const stageItems = Array.isArray(stage?.items) ? stage.items : [];
  const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
  const line = lines.find(l => l && l.id === targetId);
  const isPlayer = targetId === 'player' || Boolean(line && typeof isPlayerStrumLine === 'function' && isPlayerStrumLine(line));
  const isGf = targetId === 'gf' || Boolean(line && (line.id === 'gf' || line.isGfStrum));

  const charItem = stageItems.find(it =>
    it && it.type === 'character' && (
      it.lineId === targetId ||
      (targetId === 'player' && it.role === 'player') ||
      (targetId === 'opponent' && it.role === 'opponent')
    )
  );

  // 1. Graphic Midpoint (live from current stage item position + bounds, so Stage Events move the camera)
  let midX = charItem && Number.isFinite(Number(charItem.x)) ? Number(charItem.x) : (isPlayer ? 1024 : isGf ? 640 : 256);
  let midY = charItem && Number.isFinite(Number(charItem.y)) ? Number(charItem.y) - 180 : 340;
  if (charItem && typeof getStageItemBounds === 'function') {
    const prevSong = typeof AppState !== 'undefined' ? AppState.activeSong : null;
    if (typeof AppState !== 'undefined' && song) AppState.activeSong = song;
    try {
      const bounds = getStageItemBounds(charItem, 0, 0);
      if (bounds && Number.isFinite(bounds.cx) && Number.isFinite(bounds.cy)) {
        midX = bounds.cx;
        midY = bounds.cy;
      }
    } finally {
      if (typeof AppState !== 'undefined') AppState.activeSong = prevSong;
    }
  }

  // 2. Stage-level Character Camera Offset
  const stageOffObj = stage?.charCameraOffsets?.[targetId] || {};
  const stageOffX = Number.isFinite(Number(stageOffObj.x)) ? Number(stageOffObj.x) : 0;
  const stageOffY = Number.isFinite(Number(stageOffObj.y)) ? Number(stageOffObj.y) : 0;

  // 3. Character-level Camera Offset (from Character Editor / Character JSON)
  const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, targetId) : null;
  const charMetaOff = song?.customCharacters?.cameraOffsets?.[targetId];
  const rawCharOff = Array.isArray(sheet?.cameraOffsets) ? sheet.cameraOffsets
    : (Array.isArray(charMetaOff) ? charMetaOff : [0, 0]);
  const charOffX = Number.isFinite(Number(rawCharOff[0])) ? Number(rawCharOff[0]) : 0;
  const charOffY = Number.isFinite(Number(rawCharOff[1])) ? Number(rawCharOff[1]) : 0;

  if (mode === 'psych') {
    // Psych Engine: Hardcoded base shifts + stage offset + (-charOffX for Player, +charOffX for Dad/GF)
    const baseShiftX = isPlayer ? -100 : (isGf ? 0 : 150);
    const baseShiftY = isGf ? 0 : -100;
    const appliedCharX = isPlayer ? -charOffX : charOffX;
    return {
      x: midX + baseShiftX + stageOffX + appliedCharX,
      y: midY + baseShiftY + stageOffY + charOffY
    };
  }

  // V-Slice: Graphic midpoint + stage cameraOffsets + character cameraOffsets (all additive)
  return {
    x: midX + stageOffX + charOffX,
    y: midY + stageOffY + charOffY
  };
}

const CameraController = {
  x: 640,
  y: 360,
  zoom: 1,
  bumpZoomOffset: 0,
  bumpZoomStartSec: 0,
  bumpZoomDuration: 0,
  bumpZoomAmount: 0,
  bumpZoomEase: null,
  mirrorZoom: 1,
  mirrorAngle: 0,
  mirrorIncludeGame: true,
  mirrorIncludeHud: false,
  locked: false,
  tweens: [], // { prop: 'x'|'y'|'zoom'|'mirrorZoom'|'mirrorAngle', start, target, startSec, duration, ease }

  eases: {
    instant: () => 1,
    classic: () => 1,
    linear: t => t,
    quadIn: t => t * t,
    quadOut: t => t * (2 - t),
    quadInOut: t => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
    cubeIn: t => t * t * t,
    cubeOut: t => 1 - Math.pow(1 - t, 3),
    cubeInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    cubicIn: t => t * t * t,
    cubicOut: t => 1 - Math.pow(1 - t, 3),
    cubicInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    quartIn: t => t * t * t * t,
    quartOut: t => 1 - Math.pow(1 - t, 4),
    quartInOut: t => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
    quintIn: t => t * t * t * t * t,
    quintOut: t => 1 - Math.pow(1 - t, 5),
    quintInOut: t => (t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2),
    sineIn: t => 1 - Math.cos((t * Math.PI) / 2),
    sineOut: t => Math.sin((t * Math.PI) / 2),
    sineInOut: t => -(Math.cos(Math.PI * t) - 1) / 2,
    expoIn: t => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
    expoOut: t => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    expoInOut: t => (t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
    circIn: t => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
    circOut: t => Math.sqrt(Math.max(0, 1 - Math.pow(t - 1, 2))),
    circInOut: t => (t < 0.5 ? (1 - Math.sqrt(Math.max(0, 1 - Math.pow(2 * t, 2)))) / 2 : (Math.sqrt(Math.max(0, 1 - Math.pow(-2 * t + 2, 2))) + 1) / 2),
    backIn: t => { const c1 = 1.70158; const c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
    backOut: t => { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    backInOut: t => {
      const c1 = 1.70158; const c2 = c1 * 1.525;
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
    },
    elasticIn: t => {
      const c4 = (2 * Math.PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4);
    },
    elasticOut: t => {
      const c4 = (2 * Math.PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    },
    elasticInOut: t => {
      const c5 = (2 * Math.PI) / 4.5;
      return t === 0 ? 0 : t === 1 ? 1 : t < 0.5
        ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * c5)) / 2
        : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * c5)) / 2 + 1;
    },
    bounceOut: t => {
      const n1 = 7.5625; const d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
    bounceIn: t => 1 - CameraController.eases.bounceOut(1 - t),
    bounceInOut: t => (t < 0.5 ? (1 - CameraController.eases.bounceOut(1 - 2 * t)) / 2 : (1 + CameraController.eases.bounceOut(2 * t - 1)) / 2),
    smoothStepIn: t => 2 * (t * 0.5) * (t * 0.5) * (3 - 2 * (t * 0.5)),
    smoothStepOut: t => { const x = t * 0.5 + 0.5; return 2 * x * x * (3 - 2 * x) - 1; },
    smoothStepInOut: t => t * t * (3 - 2 * t)
  },

  reset(song) {
    const stage = song && song.customStage ? song.customStage : null;
    if (!isLegacyCameraSystem(song)) {
      const startFocus = getCharacterCameraFocusPoint(song, 'opponent');
      this.x = stage && Number.isFinite(Number(stage.cameraX)) ? Number(stage.cameraX) : startFocus.x;
      this.y = stage && Number.isFinite(Number(stage.cameraY)) ? Number(stage.cameraY) : startFocus.y;
    } else {
      const centerPos = stage && stage.cameraPositions && stage.cameraPositions.center;
      this.x = stage && Number.isFinite(Number(stage.cameraX))
        ? Number(stage.cameraX)
        : (centerPos && Number.isFinite(Number(centerPos.x)) ? Number(centerPos.x) : 640);
      this.y = stage && Number.isFinite(Number(stage.cameraY))
        ? Number(stage.cameraY)
        : (centerPos && Number.isFinite(Number(centerPos.y)) ? Number(centerPos.y) : 360);
    }
    const stageZoom = Number(song && song.customStage && song.customStage.cameraZoom);
    const rawZoom = (Number.isFinite(stageZoom) && stageZoom > 0)
      ? stageZoom
      : (typeof getStageCameraZoom === 'function' ? Number(getStageCameraZoom(song)) : 1);
    const finiteZoom = Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1;
    this.zoom = typeof clampStageCameraZoom === 'function' ? clampStageCameraZoom(finiteZoom) : finiteZoom;
    this.bumpZoomOffset = 0;
    this.bumpZoomStartSec = 0;
    this.bumpZoomDuration = 0;
    this.bumpZoomAmount = 0;
    this.bumpZoomEase = null;
    this.mirrorZoom = 1;
    this.mirrorAngle = 0;
    this.mirrorIncludeGame = true;
    this.mirrorIncludeHud = false;
    this.locked = false;
    this.tweens = [];
  },

  tweenTo(prop, targetVal, durationSec = 0, easeName = 'quadOut', nowSec = performance.now() / 1000) {
    if (!Number.isFinite(targetVal)) return;
    // Remove any existing tween on the same property
    this.tweens = this.tweens.filter(tw => tw.prop !== prop);
    if (easeName === 'instant' || easeName === 'classic' || !Number.isFinite(durationSec) || durationSec <= 0) {
      this[prop] = targetVal;
      return;
    }
    this.tweens.push({
      prop,
      start: this[prop],
      target: targetVal,
      startSec: nowSec,
      duration: durationSec,
      ease: this.eases[easeName] || this.eases.quadOut
    });
  },

  update(nowSec = performance.now() / 1000, paused = false) {
    if (paused) return;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      const rawT = Math.min(1, Math.max(0, (nowSec - tw.startSec) / tw.duration));
      const easedT = tw.ease(rawT);
      this[tw.prop] = tw.start + (tw.target - tw.start) * easedT;
      if (rawT >= 1) this.tweens.splice(i, 1);
    }
    if (this.bumpZoomDuration > 0 && Math.abs(this.bumpZoomAmount) > 0.0001) {
      const rawT = Math.max(0, Math.min(1, (nowSec - this.bumpZoomStartSec) / this.bumpZoomDuration));
      const easedT = typeof this.bumpZoomEase === 'function' ? this.bumpZoomEase(rawT) : rawT;
      this.bumpZoomOffset = this.bumpZoomAmount * (1 - easedT);
      if (rawT >= 1) {
        this.bumpZoomOffset = 0;
        this.bumpZoomDuration = 0;
        this.bumpZoomAmount = 0;
      }
    } else {
      this.bumpZoomOffset = 0;
    }
  },

  getCharacterTarget(song, targetId) {
    if (!isLegacyCameraSystem(song)) {
      return getCharacterCameraFocusPoint(song, targetId);
    }
    const stageItems = (song && song.customStage && Array.isArray(song.customStage.items))
      ? song.customStage.items
      : [];
    const match = stageItems.find(it =>
      it && it.type === 'character' && (
        it.lineId === targetId ||
        (targetId === 'player' && it.role === 'player') ||
        (targetId === 'opponent' && it.role === 'opponent')
      )
    );
    if (!match) {
      const camPos = song && song.customStage && song.customStage.cameraPositions
        ? song.customStage.cameraPositions[targetId]
        : null;
      if (camPos && Number.isFinite(Number(camPos.x)) && Number.isFinite(Number(camPos.y))) {
        return { x: Number(camPos.x), y: Number(camPos.y) };
      }
      return { x: 640, y: 360 };
    }
    const baseX = Number.isFinite(Number(match.x)) ? Number(match.x) : 640;
    const baseY = Number.isFinite(Number(match.y)) ? Number(match.y) : 360;

    // Support V-Slice cameraOffsets: [x, y] or explicit camOffsetX / camOffsetY
    const camOffX = Array.isArray(match.cameraOffsets) && Number.isFinite(Number(match.cameraOffsets[0]))
      ? Number(match.cameraOffsets[0])
      : (Number.isFinite(Number(match.camOffsetX)) ? Number(match.camOffsetX) : 0);

    const camOffY = Array.isArray(match.cameraOffsets) && Number.isFinite(Number(match.cameraOffsets[1]))
      ? Number(match.cameraOffsets[1])
      : (Number.isFinite(Number(match.camOffsetY)) ? Number(match.camOffsetY) : -100);

    return {
      x: baseX + camOffX,
      y: baseY + camOffY
    };
  }
};
function dispatchChartEvent(event, song, linePoses, nowSec = typeof performance === 'undefined' ? 0 : performance.now() / 1000, lineAltIdle = null) {
  if (!event) return false;
  if (event.type === 'notes-burst') {
    if (typeof NotesBurstEventController !== 'undefined') {
      return NotesBurstEventController.trigger(event);
    }
    return false;
  }
  if (event.type === 'saw-attack') {
    if (typeof SawAttackController !== 'undefined') {
      SawAttackController.trigger(event, song);
      return true;
    }
    return false;
  }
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
  if (event.type === 'pixelate-black') {
    if (typeof PixelateToBlackController !== 'undefined') {
      PixelateToBlackController.trigger(event);
      return true;
    }
    return false;
  }
  if (event.type === 'black-bars') {
    if (typeof CinematicBlackBarsController !== 'undefined') {
      CinematicBlackBarsController.trigger(event);
      return true;
    }
    return false;
  }
  if (event.type === 'cover-slide') {
    if (typeof StageCoverSlideController !== 'undefined') {
      StageCoverSlideController.trigger(event);
      return true;
    }
    return false;
  }
  if (event.type === 'change-shader') {
    if (typeof StageShaderTweenController !== 'undefined') {
      const targetId = String(event.stageItemId || '');
      if (targetId.startsWith('group:') && (!Array.isArray(event.stageItemIds) || !event.stageItemIds.length)) {
        const groups =
          (song && song.customStage && Array.isArray(song.customStage.groups) && song.customStage.groups) ||
          (typeof AppState !== 'undefined' && AppState.activeSong?.customStage?.groups) ||
          new Array();
        const group = groups.find(g => g && `group:${g.id}` === targetId);
        if (!group || !Array.isArray(group.itemIds) || !group.itemIds.length) return false;
        return StageShaderTweenController.trigger({ ...event, stageItemIds: group.itemIds }, song);
      }
      return StageShaderTweenController.trigger(event, song);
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
  if (event.type === 'element-flash') {
    if (typeof StageElementTweenController !== 'undefined') {
      const peakOp = Number.isFinite(Number(event.flashOpacity)) ? Math.max(0, Math.min(1, Number(event.flashOpacity))) : 1;
      const dur = event.ease === 'instant' ? 0 : Math.max(0, Number(event.duration) || 0);
      const items = song?.customStage?.items;
      if (!Array.isArray(items) || !items.length) return false;

      // Pick ONE random color per event trigger so every attached element receives the exact same color
      let sharedChosenColor = null;
      if (event.flashColorEnabled) {
        if (event.flashRandomColorEnabled && Array.isArray(event.flashRandomColors) && event.flashRandomColors.length > 0) {
          const validColors = event.flashRandomColors.filter(c => typeof c === 'string' && c.trim().length > 0);
          if (validColors.length > 0) {
            sharedChosenColor = validColors[Math.floor(Math.random() * validColors.length)];
          }
        } else if (event.flashColor) {
          sharedChosenColor = event.flashColor;
        }
      }

      const applyFlashToItem = item => {
        if (!item) return false;
        item.opacity = peakOp;
        if (sharedChosenColor) {
          if (item.type === 'shape') item.fillColor = sharedChosenColor;
          else item.runtimeColorTint = sharedChosenColor;
        }
        return StageElementTweenController.trigger({
          stageItemId: item.id,
          changeOpacity: true,
          opacity: 0,
          opacityEase: event.ease || 'linear',
          opacityTime: dur
        }, song);
      };

      if (event.flashMultiEnabled && Array.isArray(event.flashTargetIds)) {
        const idSet = new Set(event.flashTargetIds);
        let triggeredAny = false;
        items.filter(it => it && idSet.has(it.id)).forEach(it => {
          if (applyFlashToItem(it)) triggeredAny = true;
        });
        return triggeredAny;
      }

      const targetId = String(event.stageItemId || '');
      if (targetId.startsWith('group:')) {
        const groups = song?.customStage?.groups || AppState?.activeSong?.customStage?.groups || [];
        const group = groups.find(g => g && `group:${g.id}` === targetId);
        if (!group || !Array.isArray(group.itemIds) || !group.itemIds.length) return false;
        let triggeredAny = false;
        group.itemIds.forEach(id => {
          const it = items.find(entry => entry && entry.id === id);
          if (applyFlashToItem(it)) triggeredAny = true;
        });
        return triggeredAny;
      }

      const singleItem = items.find(it => it && (it.id === targetId || (event.stageItemName && it.name === event.stageItemName)));
      return applyFlashToItem(singleItem);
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
  if (event.type === 'character-focus' || event.type === 'camera-movement') {
    if (event.allowCameraMovement === false) return true;
    if (typeof CameraController !== 'undefined') {
      CameraController.locked = false;
      CameraController.tweens = CameraController.tweens.filter(tw => tw.prop !== 'x' && tw.prop !== 'y');
      return true;
    }
    return false;
  }
  if (event.type === 'camera-position') {
    if (typeof CameraController !== 'undefined') {
      const camSpeed = typeof getStageCamSpeed === 'function' ? Math.max(0.1, Number(getStageCamSpeed(song)) || 1) : 1;
      const dur = Number.isFinite(Number(event.duration)) ? Number(event.duration) : (0.4 / camSpeed);
      const ease = event.ease || 'quadOut';
      if (event.lock !== undefined) CameraController.locked = Boolean(event.lock);
      if (Number.isFinite(Number(event.x))) CameraController.tweenTo('x', Number(event.x), dur, ease, nowSec);
      if (Number.isFinite(Number(event.y))) CameraController.tweenTo('y', Number(event.y), dur, ease, nowSec);
      return true;
    }
    return false;
  }
  if (event.type === 'add-camera-zoom') {
    const bump = Number(event.zoom);
    if (!Number.isFinite(bump) || bump === 0) return false;
    const dur = Number.isFinite(Number(event.duration)) ? Math.max(0, Number(event.duration)) : 0.35;
    const easeName = event.ease || 'quadOut';
    if (typeof CameraController !== 'undefined') {
      CameraController.bumpZoomAmount = bump;
      CameraController.bumpZoomStartSec = nowSec;
      CameraController.bumpZoomDuration = dur;
      CameraController.bumpZoomEase = CameraController.eases?.[easeName] || (t => t);
      return true;
    }
    return false;
  }
  if (event.type === 'camera-zoom') {
    if (typeof CameraController !== 'undefined') {
      const camSpeed = typeof getStageCamSpeed === 'function' ? Math.max(0.1, Number(getStageCamSpeed(song)) || 1) : 1;
      const dur = Number.isFinite(Number(event.duration)) ? Number(event.duration) : (0.35 / camSpeed);
      const ease = event.ease || 'quadOut';

      if (event.mirrorLensDisable) {
        CameraController.tweenTo('mirrorZoom', 1, dur, ease, nowSec);
        CameraController.tweenTo('mirrorAngle', 0, dur, ease, nowSec);
        return true;
      }

      const rawZoom = Number(event.zoom);
      if (!Number.isFinite(rawZoom)) return false;
      const baseCtrlZoom = Number.isFinite(Number(CameraController.zoom)) ? Number(CameraController.zoom) : 1;
      const targetZoom = event.relative ? baseCtrlZoom + rawZoom : rawZoom;
      const minZoom = typeof MIN_STAGE_CAMERA_ZOOM === 'number' ? MIN_STAGE_CAMERA_ZOOM : 0.2;
      const maxZoom = typeof MAX_STAGE_CAMERA_ZOOM === 'number' ? MAX_STAGE_CAMERA_ZOOM : 3;
      const clampedZoom = typeof clampStageCameraZoom === 'function'
        ? clampStageCameraZoom(targetZoom)
        : Math.max(minZoom, Math.min(maxZoom, targetZoom));
      CameraController.tweenTo('zoom', clampedZoom, dur, ease, nowSec);

      if (event.mirrorLensEnabled) {
        CameraController.mirrorIncludeGame = event.mirrorIncludeGame !== false;
        CameraController.mirrorIncludeHud = Boolean(event.mirrorIncludeHud);
        const mZoom = Number(event.mirrorZoom);
        const mAngle = Number(event.mirrorAngle);
        if (Number.isFinite(mZoom) && mZoom > 0) {
          CameraController.tweenTo('mirrorZoom', Math.max(0.1, Math.min(5, mZoom)), dur, ease, nowSec);
        }
        if (Number.isFinite(mAngle)) {
          CameraController.tweenTo('mirrorAngle', mAngle, dur, ease, nowSec);
        }
      }
      return true;
    }
    return false;
  }
  if (typeof event.lineId !== 'string') return false;
  if (event.lineId.startsWith('att:') && event.type === 'play-animation' && typeof event.animation === 'string' && event.animation) {
    const parts = event.lineId.split(':');
    const ownerLineId = parts[1];
    const attId = parts.slice(2).join(':');
    const ownerSheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, ownerLineId) : null;
    const att = Array.isArray(ownerSheet?.attachments)
      ? ownerSheet.attachments.find(a => a && (a.id === attId || a.name === attId))
      : null;
    if (!att) return false;
    delete att._holdFirstFrame;
    att._activeAnimation = event.animation;
    att._activeLooping = event.looping !== undefined ? Boolean(event.looping) : (att.looping !== false);
    att._revertToIdle = event.revertToIdle !== false;
    att._startedAt = nowSec;
    return true;
  }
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

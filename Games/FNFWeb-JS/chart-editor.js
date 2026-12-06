    // =========================================================================
    // 9. FNF CREATOR STUDIO (CHART EDITOR, STAGE EDITOR, & CHARACTER EDITOR)
    // =========================================================================
    const EditorState = {
      activeTab: 'chart', // 'chart' | 'stage' | 'char' | 'icon'
      selectedNote: null,
      lastMetronomeBeat: -1,
      animId: null,
      liveHoldNotes: {},
      selectedStageId: null,
      selectedCharTarget: 'opponent', // 'opponent' | 'player'
      selectedCharShapeId: null,
      charTestPose: -1,
      draggingItem: null,
      dragOffsetX: 0,
      dragOffsetY: 0,
      draggedLayerIdx: null,
      undoStack: [],
      redoStack: []
    };

    function createStudioSnapshot() {
      const s = AppState.activeSong;
      return JSON.stringify({
        title: s.title,
        bpm: s.bpm,
        opponent: s.opponent,
        category: s.category,
        difficultyNum: s.difficultyNum,
        difficultyName: s.difficultyName,
        notes: s.notes,
        customStage: s.customStage || null,
        customCharacters: s.customCharacters || null,
        healthIcons: s.healthIcons || null
      });
    }

    function updateUndoRedoButtons() {
      const undoBtn = document.getElementById('btn-ed-undo');
      const redoBtn = document.getElementById('btn-ed-redo');
      if (undoBtn) undoBtn.disabled = EditorState.undoStack.length === 0;
      if (redoBtn) redoBtn.disabled = EditorState.redoStack.length === 0;
    }

    function recordStudioHistory(preSnapshot = null) {
      const snap = preSnapshot || createStudioSnapshot();
      if (EditorState.undoStack.length && EditorState.undoStack[EditorState.undoStack.length - 1] === snap) return;
      EditorState.undoStack.push(snap);
      if (EditorState.undoStack.length > 60) EditorState.undoStack.shift();
      EditorState.redoStack = [];
      updateUndoRedoButtons();
    }

    function applyStudioSnapshot(snapStr) {
      const parsed = JSON.parse(snapStr);
      const s = AppState.activeSong;
      s.title = parsed.title;
      s.bpm = parsed.bpm;
      s.opponent = parsed.opponent || s.opponent;
      s.category = parsed.category || s.category;
      s.difficultyNum = parsed.difficultyNum || s.difficultyNum;
      s.difficultyName = parsed.difficultyName || s.difficultyName;
      s.notes = parsed.notes || [];
      s.customStage = parsed.customStage;
      s.customCharacters = parsed.customCharacters;
      s.healthIcons = parsed.healthIcons || null;
      document.getElementById('ed-song-title').value = s.title;
      document.getElementById('ed-bpm').value = s.bpm;
      updateActiveSongHeader();
      EditorState.selectedNote = null;
      updateEditorNoteCount();
      updateStudioCustomBadge();
      if (EditorState.activeTab === 'stage') {
        EditorState.selectedStageId = null;
        renderStageLayerList();
        syncStagePropPanel();
      } else if (EditorState.activeTab === 'char') {
        EditorState.selectedCharShapeId = null;
        renderCharLayerList();
        syncCharPropPanel();
      } else if (EditorState.activeTab === 'icon') {
        syncIconEditor();
      }
    }

    function performStudioUndo() {
      if (!EditorState.undoStack.length) return;
      EditorState.redoStack.push(createStudioSnapshot());
      applyStudioSnapshot(EditorState.undoStack.pop());
      updateUndoRedoButtons();
      showToast('Undid last edit', '#00f0ff');
    }

    function performStudioRedo() {
      if (!EditorState.redoStack.length) return;
      EditorState.undoStack.push(createStudioSnapshot());
      applyStudioSnapshot(EditorState.redoStack.pop());
      updateUndoRedoButtons();
      showToast('Redid edit', '#26ff6b');
    }

    function switchStudioTab(tab) {
      EditorState.activeTab = tab;
      ['chart', 'stage', 'char', 'icon'].forEach(t => {
        const view = document.getElementById(`studio-view-${t}`);
        const btn = document.getElementById(`tab-studio-${t}`);
        if (!view || !btn) return;
        if (t === tab) {
          view.classList.remove('hidden');
          view.classList.add('grid');
          btn.className = 'btn-fnf px-3.5 py-1 rounded-lg bg-[#ff2a85] text-white font-display text-xs';
        } else {
          view.classList.add('hidden');
          view.classList.remove('grid');
          btn.className = 'btn-fnf px-3.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-display text-xs';
        }
      });

      if (tab === 'stage') {
        ensureSongStageInitialized();
        renderStageLayerList();
        syncStagePropPanel();
      } else if (tab === 'char') {
        ensureSongCharactersInitialized();
        renderCharLayerList();
        syncCharPropPanel();
      } else if (tab === 'icon') {
        syncIconEditor();
      }
    }

    document.getElementById('tab-studio-chart').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      switchStudioTab('chart');
    });
    document.getElementById('tab-studio-stage').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      switchStudioTab('stage');
    });
    document.getElementById('tab-studio-char').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      switchStudioTab('char');
    });
    document.getElementById('tab-studio-icon').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      switchStudioTab('icon');
    });

    const iconCanvas = document.getElementById('icon-editor-canvas');
    const iconContext = iconCanvas.getContext('2d');
    let iconDrawing = null;
    let iconCanvasLoading = false;
    let iconEditorVersion = 0;

    function setSongHealthIcon(song, side, icon) {
      if (!song.healthIcons) song.healthIcons = {};
      song.healthIcons[side] = icon;
      updateStudioCustomBadge();
    }

    function renderIconPreview() {
      const canvas = document.getElementById('icon-preview-canvas');
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(20, 45, 100, 10);
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(120, 45, 100, 10);
      drawHealthBarIcon(ctx, 95, 50, 1.25, false, AppState.activeSong, false);
      drawHealthBarIcon(ctx, 145, 50, 1.25, true, AppState.activeSong, false);
    }

    function syncIconLibrary() {
      const select = document.getElementById('icon-library');
      const selected = select.value;
      const library = AppState.activeSong.healthIcons?.library || [];
      select.replaceChildren();
      if (!library.length) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No saved icons';
        select.appendChild(option);
      } else {
        library.forEach(icon => {
          const option = document.createElement('option');
          option.value = icon.name;
          option.textContent = icon.name;
          select.appendChild(option);
        });
        if (library.some(icon => icon.name === selected)) select.value = selected;
      }
      document.getElementById('icon-use-saved').disabled = !library.length;
      document.getElementById('icon-delete-saved').disabled = !library.length;
    }

    function syncIconEditor() {
      const version = ++iconEditorVersion;
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(song, side);
      document.getElementById('icon-preset').value = icon.preset;
      iconContext.clearRect(0, 0, 64, 64);
      iconCanvasLoading = false;
      if (icon.preset === 'custom' && icon.image) {
        const image = getHealthIconImage(icon.image, side);
        const draw = () => {
          if (version !== iconEditorVersion || AppState.activeSong !== song || EditorState.activeTab !== 'icon' ||
              document.getElementById('icon-target').value !== side ||
              getHealthIcon(song, side).image !== icon.image || getHealthIcon(song, side).preset !== 'custom') return;
          iconCanvasLoading = false;
          iconContext.clearRect(0, 0, 64, 64);
          iconContext.drawImage(image, 0, 0, 64, 64);
        };
        if (image.complete && image.naturalWidth) draw();
        else if (!image.complete) {
          iconCanvasLoading = true;
          image.addEventListener('load', draw, { once: true });
          image.addEventListener('error', () => {
            if (version === iconEditorVersion) iconCanvasLoading = false;
          }, { once: true });
        }
      } else {
        drawHealthBarIcon(iconContext, 32, 32, 1.25, side === 'player', song, false);
      }
      syncIconLibrary();
      renderIconPreview();
    }

    document.getElementById('icon-target').addEventListener('change', syncIconEditor);
    document.getElementById('icon-preset').addEventListener('change', e => {
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const current = getHealthIcon(song, side);
      recordStudioHistory();
      let image = current.image;
      if (e.target.value === 'custom' && !image) {
        const blank = document.createElement('canvas');
        blank.width = blank.height = 64;
        image = blank.toDataURL('image/png');
      }
      setSongHealthIcon(song, side, { preset: e.target.value, image });
      syncIconEditor();
    });
    document.getElementById('icon-brush').addEventListener('input', e => {
      document.getElementById('icon-brush-value').textContent = e.target.value;
    });
    document.getElementById('icon-new').addEventListener('click', () => {
      recordStudioHistory();
      iconContext.clearRect(0, 0, 64, 64);
      setSongHealthIcon(AppState.activeSong, document.getElementById('icon-target').value,
        { preset: 'custom', image: iconCanvas.toDataURL('image/png') });
      syncIconEditor();
    });
    document.getElementById('icon-save').addEventListener('click', () => {
      const name = document.getElementById('icon-name').value.trim();
      if (!name) {
        showToast('Enter a name for your icon', '#ff3355');
        return;
      }
      if (iconCanvasLoading) {
        showToast('Wait for the icon to finish loading', '#ff3355');
        return;
      }
      const song = AppState.activeSong;
      const library = song.healthIcons?.library || [];
      const index = library.findIndex(icon => icon.name === name);
      if (index < 0 && library.length >= 20) {
        showToast('This chart can save up to 20 custom icons', '#ff3355');
        return;
      }
      recordStudioHistory();
      if (!song.healthIcons) song.healthIcons = {};
      if (!song.healthIcons.library) song.healthIcons.library = [];
      const icon = { name, image: iconCanvas.toDataURL('image/png') };
      if (index < 0) song.healthIcons.library.push(icon);
      else song.healthIcons.library[index] = icon;
      updateStudioCustomBadge();
      syncIconLibrary();
      document.getElementById('icon-library').value = name;
      showToast('Icon saved to this chart', '#26ff6b');
    });
    document.getElementById('icon-use-saved').addEventListener('click', () => {
      const song = AppState.activeSong;
      const name = document.getElementById('icon-library').value;
      const icon = song.healthIcons?.library?.find(item => item.name === name);
      if (!icon) {
        showToast('Select a saved icon first', '#ff3355');
        return;
      }
      recordStudioHistory();
      setSongHealthIcon(song, document.getElementById('icon-target').value, { preset: 'custom', image: icon.image });
      syncIconEditor();
    });
    document.getElementById('icon-delete-saved').addEventListener('click', () => {
      const song = AppState.activeSong;
      const name = document.getElementById('icon-library').value;
      const library = song.healthIcons?.library;
      const index = library ? library.findIndex(icon => icon.name === name) : -1;
      if (index < 0) {
        showToast('Select a saved icon first', '#ff3355');
        return;
      }
      recordStudioHistory();
      library.splice(index, 1);
      if (!library.length) delete song.healthIcons.library;
      if (!Object.keys(song.healthIcons).length) song.healthIcons = null;
      updateStudioCustomBadge();
      syncIconLibrary();
    });

    function paintIconPoint(e) {
      const rect = iconCanvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) * 64 / rect.width);
      const y = Math.floor((e.clientY - rect.top) * 64 / rect.height);
      if (x < 0 || x >= 64 || y < 0 || y >= 64) {
        iconDrawing.last = null;
        return;
      }
      const last = iconDrawing.last || { x, y };
      const distance = Math.max(Math.abs(x - last.x), Math.abs(y - last.y));
      const size = Number(document.getElementById('icon-brush').value);
      const erase = document.getElementById('icon-erase').checked;
      iconContext.fillStyle = document.getElementById('icon-color').value;
      for (let i = 0; i <= distance; i++) {
        const px = Math.round(last.x + (x - last.x) * (distance ? i / distance : 0)) - Math.floor(size / 2);
        const py = Math.round(last.y + (y - last.y) * (distance ? i / distance : 0)) - Math.floor(size / 2);
        if (erase) iconContext.clearRect(px, py, size, size);
        else iconContext.fillRect(px, py, size, size);
      }
      iconDrawing.last = { x, y };
    }

    iconCanvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || iconCanvasLoading || iconDrawing) return;
      e.preventDefault();
      recordStudioHistory();
      iconDrawing = { pointerId: e.pointerId, song: AppState.activeSong, side: document.getElementById('icon-target').value, last: null };
      iconCanvas.setPointerCapture(e.pointerId);
      paintIconPoint(e);
    });
    iconCanvas.addEventListener('pointermove', e => {
      if (iconDrawing && e.pointerId === iconDrawing.pointerId) paintIconPoint(e);
    });
    function finishIconDrawing(e) {
      if (!iconDrawing || e.pointerId !== iconDrawing.pointerId) return;
      const drawing = iconDrawing;
      iconDrawing = null;
      setSongHealthIcon(drawing.song, drawing.side, { preset: 'custom', image: iconCanvas.toDataURL('image/png') });
      syncIconEditor();
    }
    iconCanvas.addEventListener('pointerup', finishIconDrawing);
    iconCanvas.addEventListener('pointercancel', finishIconDrawing);
    iconCanvas.addEventListener('lostpointercapture', finishIconDrawing);

    document.getElementById('icon-upload').addEventListener('change', e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
        showToast('Choose a PNG, JPEG or WebP image under 4 MB', '#ff3355');
        return;
      }
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const previousIcon = JSON.stringify(getHealthIcon(song, side));
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        if (AppState.activeSong !== song) {
          showToast('Icon upload cancelled because the active song changed', '#ff3355');
          return;
        }
        if (JSON.stringify(getHealthIcon(song, side)) !== previousIcon) {
          showToast('Icon upload cancelled because the icon changed', '#ff3355');
          return;
        }
        if (image.naturalWidth > 4096 || image.naturalHeight > 4096) {
          showToast('Icon images must be at most 4096 × 4096 pixels', '#ff3355');
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext('2d');
        const scale = Math.min(64 / image.naturalWidth, 64 / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        ctx.drawImage(image, (64 - width) / 2, (64 - height) / 2, width, height);
        recordStudioHistory();
        setSongHealthIcon(song, side, { preset: 'custom', image: canvas.toDataURL('image/png') });
        if (EditorState.activeTab === 'icon') syncIconEditor();
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        showToast('Could not read the icon image', '#ff3355');
      };
      image.src = url;
    });

    function ensureSongStageInitialized() {
      const song = AppState.activeSong;
      if (!song.customStage || !Array.isArray(song.customStage.items)) {
        song.customStage = createDefaultStageData(song);
      }
      if (!song.customStage.theme) song.customStage.theme = 'auto';
      document.getElementById('select-stage-preset').value = song.customStage.theme;
      if (!EditorState.selectedStageId && song.customStage.items.length > 0) {
        EditorState.selectedStageId = song.customStage.items[0].id;
      }
      updateStudioCustomBadge();
    }

    function ensureSongCharactersInitialized() {
      const song = AppState.activeSong;
      if (!song.customCharacters) {
        song.customCharacters = {
          opponent: createDefaultCharacterParts('opponent', song),
          player: createDefaultCharacterParts('player', song),
          opponentPreset: isSkidAndPumpSong(song) ? 'spooky' : 'dad',
          playerPreset: 'bf',
          opponentModified: false,
          playerModified: false,
          opponentOutline: createDefaultCharacterOutline(),
          playerOutline: createDefaultCharacterOutline()
        };
      } else {
        if (!song.customCharacters.opponent || song.customCharacters.opponent.length === 0) {
          song.customCharacters.opponent = createDefaultCharacterParts('opponent', song);
          song.customCharacters.opponentPreset = isSkidAndPumpSong(song) ? 'spooky' : 'dad';
        }
        if (!song.customCharacters.player || song.customCharacters.player.length === 0) {
          song.customCharacters.player = createDefaultCharacterParts('player', song);
          song.customCharacters.playerPreset = 'bf';
        }
      }
      if (!song.customCharacters.opponentOutline) song.customCharacters.opponentOutline = createDefaultCharacterOutline();
      if (!song.customCharacters.playerOutline) song.customCharacters.playerOutline = createDefaultCharacterOutline();
      const presetKey = EditorState.selectedCharTarget + 'Preset';
      document.getElementById('select-char-preset').value = song.customCharacters[presetKey] || 'custom';
      const list = song.customCharacters[EditorState.selectedCharTarget];
      if ((!EditorState.selectedCharShapeId || !list.find(s => s.id === EditorState.selectedCharShapeId)) && list.length > 0) {
        EditorState.selectedCharShapeId = list[list.length - 1].id;
      }
      syncCharOutlineUI();
      updateStudioCustomBadge();
    }

    function createDefaultCharacterOutline() {
      return { enabled: false, color: '#00f0ff', width: 6 };
    }

    function normalizeCharacterOutline(outline) {
      if (outline === undefined || outline === null) return undefined;
      const defaults = createDefaultCharacterOutline();
      if (typeof outline !== 'object' || Array.isArray(outline)) {
        console.warn('Invalid character outline settings:', outline);
        return defaults;
      }
      const validEnabled = outline.enabled === undefined || typeof outline.enabled === 'boolean';
      const validColor = outline.color === undefined || (typeof outline.color === 'string' && /^#[0-9a-f]{6}$/i.test(outline.color));
      const validWidth = outline.width === undefined || (Number.isInteger(outline.width) && outline.width >= 1 && outline.width <= 24);
      if (!validEnabled || !validColor || !validWidth) console.warn('Invalid character outline settings:', outline);
      return {
        enabled: validEnabled && outline.enabled !== undefined ? outline.enabled : defaults.enabled,
        color: validColor && outline.color !== undefined ? outline.color.toLowerCase() : defaults.color,
        width: validWidth && outline.width !== undefined ? outline.width : defaults.width
      };
    }

    function hasCharacterOutlineSettings(outline) {
      return Boolean(outline && (outline.enabled || outline.color !== '#00f0ff' || outline.width !== 6));
    }

    function syncCharOutlineUI() {
      const characters = AppState.activeSong.customCharacters;
      if (!characters) return;
      const outline = characters[EditorState.selectedCharTarget + 'Outline'];
      if (!outline) return;
      document.getElementById('ch-outer-outline-enabled').checked = outline.enabled;
      document.getElementById('ch-outer-outline-color').value = outline.color;
      document.getElementById('ch-outer-outline-width').value = outline.width;
      document.getElementById('ch-outer-outline-width-val').textContent = `${outline.width}px`;
    }

    let outlineEditInProgress = false;
    ['ch-outer-outline-enabled', 'ch-outer-outline-color', 'ch-outer-outline-width'].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener('input', () => {
        if (!outlineEditInProgress) {
          recordStudioHistory();
          outlineEditInProgress = true;
        }
        const outline = AppState.activeSong.customCharacters[EditorState.selectedCharTarget + 'Outline'];
        if (id === 'ch-outer-outline-enabled') outline.enabled = el.checked;
        else if (id === 'ch-outer-outline-color') outline.color = el.value;
        else outline.width = Number(el.value);
        syncCharOutlineUI();
        updateStudioCustomBadge();
      });
      el.addEventListener('change', () => { outlineEditInProgress = false; });
      el.addEventListener('blur', () => { outlineEditInProgress = false; });
    });

    function updateStudioCustomBadge() {
      const song = AppState.activeSong;
      const badge = document.getElementById('studio-custom-badge');
      if (!badge || !song) return;
      const hasStage = song.customStage && song.customStage.modified;
      const hasOpp = song.customCharacters && (song.customCharacters.opponentModified || hasCharacterOutlineSettings(song.customCharacters.opponentOutline));
      const hasBf = song.customCharacters && (song.customCharacters.playerModified || hasCharacterOutlineSettings(song.customCharacters.playerOutline));
      const tags = [];
      if (hasStage) tags.push('Custom Stage');
      if (hasOpp) tags.push('Custom Opponent');
      if (hasBf) tags.push('Custom BF');
      if (song.healthIcons) tags.push('Health Icons');
      if (tags.length > 0) {
        badge.textContent = `Embedded in Export: ${tags.join(' + ')}`;
        badge.className = 'ml-auto text-[11px] font-mono-code text-emerald-400 font-bold';
      } else {
        badge.textContent = 'Using Default Stage & Characters';
        badge.className = 'ml-auto text-[11px] font-mono-code text-slate-400';
      }
    }

    function initEditorScreen() {
      MediaController.stopAll();
      const song = AppState.activeSong;
      document.getElementById('ed-song-title').value = song.title;
      document.getElementById('ed-bpm').value = song.bpm;
      document.getElementById('ed-timeline-scrubber').max = song.duration || 60;
      document.getElementById('ed-timeline-scrubber').value = 0;
      EditorState.selectedNote = null;
      EditorState.lastMetronomeBeat = -1;
      EditorState.liveHoldNotes = {};
      EditorState.selectedStageId = null;
      EditorState.selectedCharShapeId = null;
      EditorState.undoStack = [];
      EditorState.redoStack = [];
      updateUndoRedoButtons();
      updateEditorNoteCount();
      updateStudioCustomBadge();
      switchStudioTab('chart');

      const waveformLoading = prepareActiveSongWaveform();
      if (!waveformLoading && !AppState.waveformPeaks && song.mediaType === 'audio' && song.audioUrl) {
        loadWaveformFromUrl(song.audioUrl);
      }

      if (EditorState.animId) cancelAnimationFrame(EditorState.animId);
      editorLoop();
    }

    function updateEditorNoteCount() {
      document.getElementById('ed-note-count').textContent = `${AppState.activeSong.notes.length} Notes`;
    }

    function editorLoop() {
      if (AppState.screen !== 'editor') return;

      if (EditorState.activeTab === 'stage') {
        renderStageEditorCanvas();
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      if (EditorState.activeTab === 'char') {
        renderCharEditorCanvas();
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      if (EditorState.activeTab === 'icon') {
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      const canvas = document.getElementById('editor-canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;

      const song = AppState.activeSong;
      const curSec = MediaController.getCurrentTimeSec();
      const curMs = curSec * 1000;
      const durationSec = MediaController.getDurationSec();

      // Update live-recorded hold notes while holding keys [1-8] during playback
      if (MediaController.isPlaying) {
        Object.keys(EditorState.liveHoldNotes).forEach(colStr => {
          const noteObj = EditorState.liveHoldNotes[colStr];
          if (noteObj) {
            const heldDuration = Math.max(0, Math.round(curMs - noteObj.time));
            const beatMs = 60000 / song.bpm;
            const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
            const snapStepMs = beatMs / (snapDiv / 4);
            noteObj.sustain = heldDuration >= snapStepMs * 0.75
              ? Math.round(heldDuration / snapStepMs) * Math.round(snapStepMs)
              : 0;
            if (EditorState.selectedNote === noteObj) {
              document.getElementById('ed-sustain-val').textContent = `${noteObj.sustain} ms`;
            }
          }
        });
      }

      // Update scrubber & time label
      document.getElementById('ed-timeline-scrubber').value = curSec;
      document.getElementById('ed-time-display').textContent = `${formatTime(curSec)} / ${formatTime(durationSec)}`;

      // Metronome tick during playback
      if (MediaController.isPlaying && document.getElementById('ed-metronome').checked) {
        const beat = Math.floor(curSec / (60 / song.bpm));
        if (beat !== EditorState.lastMetronomeBeat && beat >= 0) {
          EditorState.lastMetronomeBeat = beat;
          SoundEngine.playMenuSFX('metronome');
        }
      }

      // Draw 8-Column Grid
      const cols = 8;
      const colW = canvas.width / cols;
      const playheadY = canvas.height * 0.22;
      const pxPerMs = 0.24;

      ctx.fillStyle = '#090712';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Alternating lane shading
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.008)';
        ctx.fillRect(c * colW, 0, colW, canvas.height);

        ctx.strokeStyle = c === 4 ? '#ff2a85' : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = c === 4 ? 3 : 1;
        ctx.beginPath();
        ctx.moveTo(c * colW, 0);
        ctx.lineTo(c * colW, canvas.height);
        ctx.stroke();
      }

      const showWaveformEl = document.getElementById('ed-show-waveform');
      if (showWaveformEl && showWaveformEl.checked && AppState.waveformPeaks) {
        const { peaks, slicesPerSec } = AppState.waveformPeaks;
        const centerX = canvas.width / 2;
        const maxHalfW = canvas.width * 0.44;
        const startTimeSec = Math.max(0, (curMs - playheadY / pxPerMs) / 1000);
        const endTimeSec = (curMs + (canvas.height - playheadY) / pxPerMs) / 1000;
        const startIdx = Math.max(0, Math.floor(startTimeSec * slicesPerSec));
        const endIdx = Math.min(peaks.length - 1, Math.ceil(endTimeSec * slicesPerSec));
        ctx.save();
        ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
        ctx.strokeStyle = 'rgba(255, 42, 133, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = startIdx; i <= endIdx; i++) {
          const y = playheadY + ((i / slicesPerSec) * 1000 - curMs) * pxPerMs;
          const w = peaks[i] * maxHalfW;
          if (i === startIdx) ctx.moveTo(centerX - w, y); else ctx.lineTo(centerX - w, y);
        }
        for (let i = endIdx; i >= startIdx; i--) {
          const y = playheadY + ((i / slicesPerSec) * 1000 - curMs) * pxPerMs;
          ctx.lineTo(centerX + peaks[i] * maxHalfW, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Beat & Snap Grid Lines
      const beatMs = (60 / song.bpm) * 1000;
      const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);

      const startMs = Math.max(0, curMs - playheadY / pxPerMs);
      const endMs = curMs + (canvas.height - playheadY) / pxPerMs;
      const firstStep = Math.floor(startMs / stepMs);
      const lastStep = Math.ceil(endMs / stepMs);

      for (let s = firstStep; s <= lastStep; s++) {
        const t = s * stepMs;
        const y = playheadY + (t - curMs) * pxPerMs;
        const isMeasure = Math.abs((t / beatMs) % 4) < 0.01;
        const isBeat = Math.abs((t / beatMs) % 1) < 0.01;

        ctx.strokeStyle = isMeasure
          ? 'rgba(0, 240, 255, 0.5)'
          : isBeat
          ? 'rgba(255, 255, 255, 0.22)'
          : 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = isMeasure ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();

        if (isMeasure) {
          ctx.fillStyle = '#00f0ff';
          ctx.font = 'bold 11px "JetBrains Mono", monospace';
          ctx.fillText(`M${Math.round(t / (beatMs * 4)) + 1}`, 6, y - 4);
        }
      }

      // Draw Placed Notes
      const arrowSize = Math.min(colW * 0.72, 46);
      for (const n of song.notes) {
        const col = n.side * 4 + n.lane;
        const x = (col + 0.5) * colW;
        const y = playheadY + (n.time - curMs) * pxPerMs;
        if (y < -200 || y > canvas.height + 200) continue;

        if (n.sustain > 0) {
          ctx.save();
          ctx.strokeStyle = LANE_COLORS[n.lane];
          ctx.lineWidth = arrowSize * 0.34;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + n.sustain * pxPerMs);
          ctx.stroke();
          ctx.restore();
        }

        const isSelected = EditorState.selectedNote === n;
        drawArrowShape(
          ctx,
          x,
          y,
          arrowSize,
          n.lane,
          LANE_COLORS[n.lane],
          isSelected ? '#ffe600' : '#0b0814',
          1
        );

        // Hitsound trigger when crossing playhead during playback
        if (
          MediaController.isPlaying &&
          document.getElementById('ed-hitsounds').checked &&
          Math.abs(n.time - curMs) < 18 &&
          n._lastTick !== Math.floor(curMs / 50)
        ) {
          n._lastTick = Math.floor(curMs / 50);
          SoundEngine.playMenuSFX('hit');
        }
      }

      // Playhead Receptor Line
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, playheadY);
      ctx.lineTo(canvas.width, playheadY);
      ctx.stroke();

      for (let c = 0; c < cols; c++) {
        const lane = c % 4;
        const isHeld = Boolean(EditorState.liveHoldNotes[c]);
        drawArrowShape(
          ctx,
          (c + 0.5) * colW,
          playheadY,
          isHeld ? arrowSize * 1.12 : arrowSize * 0.92,
          lane,
          isHeld ? LANE_COLORS[lane] : 'rgba(255,255,255,0.12)',
          isHeld ? '#ffffff' : 'rgba(255,255,255,0.45)',
          isHeld ? 1 : 0.8
        );
      }

      EditorState.animId = requestAnimationFrame(editorLoop);
    }


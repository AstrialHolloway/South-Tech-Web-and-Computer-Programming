    // =========================================================================
    // 9. FNF CREATOR STUDIO (CHART EDITOR, STAGE EDITOR, & CHARACTER EDITOR)
    // =========================================================================
    const EditorState = {
      activeTab: 'chart', // 'chart' | 'stage' | 'char' | 'icon'
      selectedNote: null,
      selectedNotes: new Set(),
      clipboardNotes: [],
      pendingDuplicateNotes: new Set(),
      notePointerState: null,
      noteSelectionBox: null,
      selectedEventTime: null,
      selectedEvents: new Set(),
      clipboardEvents: [],
      eventPointerState: null,
      selectedStrumLineId: 'opponent',
      lastMetronomeBeat: -1,
      previewHitsoundNotes: new WeakSet(),
      previewSoundEvents: new WeakSet(),
      previewHitsoundTimeMs: null,
      animId: null, 
      liveHoldNotes: {},
      selectedStageId: null,
      selectedCamTarget: 'opponent', // 'opponent' | 'center' | 'player'
      selectedCharTarget: 'opponent', // 'opponent' | 'player'
      selectedCharShapeId: null,
      charTestPose: -1,
      stageView: { zoom: 1, panX: 0, panY: 0 },
      charView: { zoom: 1, panX: 0, panY: 0 },
      charPreviewWindows: {},
      draggingItem: null,
      dragOffsetX: 0,
      dragOffsetY: 0,
      draggedLayerIdx: null,
      undoStack: [],
      redoStack: []
    };

    const savedStudioCharts = new WeakMap();
    const STUDIO_DRAFT_STORAGE_KEY = 'fnf_studio_chart_draft';
    const STUDIO_BACKUP_STORAGE_KEY = 'fnf_studio_chart_backup_v1';

    const STUDIO_DRAFT_DB_NAME = 'fnf_studio_drafts_db';
    const STUDIO_DRAFT_STORE_NAME = 'drafts';

    function openStudioDraftDB() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
        const req = indexedDB.open(STUDIO_DRAFT_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STUDIO_DRAFT_STORE_NAME)) {
            db.createObjectStore(STUDIO_DRAFT_STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    async function writeStudioDraftIDB(payload) {
      const db = await openStudioDraftDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STUDIO_DRAFT_STORE_NAME, 'readwrite');
        tx.objectStore(STUDIO_DRAFT_STORE_NAME).put(payload, STUDIO_DRAFT_STORAGE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }

    async function readStudioDraftIDB() {
      const db = await openStudioDraftDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STUDIO_DRAFT_STORE_NAME, 'readonly');
        const req = tx.objectStore(STUDIO_DRAFT_STORE_NAME).get(STUDIO_DRAFT_STORAGE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    }

    async function clearStudioDraftIDB() {
      try {
        const db = await openStudioDraftDB();
        const tx = db.transaction(STUDIO_DRAFT_STORE_NAME, 'readwrite');
        tx.objectStore(STUDIO_DRAFT_STORE_NAME).delete(STUDIO_DRAFT_STORAGE_KEY);
      } catch (_) {}
    }

    function validateStudioDraft(draft) {
      if (!draft || draft.version !== 1 || !draft.song ||
          typeof draft.song.title !== 'string' || !Number.isFinite(draft.song.bpm) ||
          !Array.isArray(draft.song.notes) || typeof draft.savedChart !== 'string') {
        throw new Error('Saved chart draft has an invalid format.');
      }
      return draft;
    }

    function readStudioDraft() {
      for (const key of [STUDIO_DRAFT_STORAGE_KEY, STUDIO_BACKUP_STORAGE_KEY]) {
        try {
          const stored = localStorage.getItem(key);
          if (!stored) continue;
          const parsed = validateStudioDraft(JSON.parse(stored));
          if (parsed && ((parsed.song.notes && parsed.song.notes.length > 0) || (parsed.song.events && parsed.song.events.length > 0))) {
            return parsed;
          }
        } catch (error) {
          console.warn(`Could not load saved chart draft from ${key}:`, error);
          try {
            localStorage.removeItem(key);
          } catch (_) {}
        }
      }
      return null;
    }

    let pendingStudioDraft = readStudioDraft();
    let studioDraftPrompted = false;
    let studioDraftSaveTimer = null;

    if (!pendingStudioDraft) {
      readStudioDraftIDB().then(draft => {
        if (draft && !pendingStudioDraft) {
          pendingStudioDraft = validateStudioDraft(draft);
        }
      }).catch(() => clearStudioDraftIDB());
    }

    function persistStudioDraft(song = AppState.activeSong) {
      if (!song) return false;
      const savedChart = savedStudioCharts.get(song) || JSON.stringify(getShareChartPayload(song));
      const hasContent = (Array.isArray(song.notes) && song.notes.length > 0) ||
        (Array.isArray(song.events) && song.events.length > 0);

      const songSnapshot = JSON.parse(JSON.stringify(song));
      if (songSnapshot.audioUrl && songSnapshot.audioUrl.startsWith('blob:')) {
        songSnapshot.audioUrl = null;
        songSnapshot.mediaType = 'synth';
      }
      if (songSnapshot.voicesUrl && songSnapshot.voicesUrl.startsWith('blob:')) {
        songSnapshot.voicesUrl = null;
      }
      const draftPayload = {
        version: 1,
        song: songSnapshot,
        savedChart,
        savedAt: Date.now()
      };
      const serialized = JSON.stringify(draftPayload);

      if (hasContent) {
        try {
          localStorage.setItem(STUDIO_BACKUP_STORAGE_KEY, serialized);
        } catch (_) {}
      }

      if (savedChart === JSON.stringify(getShareChartPayload(song))) {
        try {
          localStorage.removeItem(STUDIO_DRAFT_STORAGE_KEY);
        } catch (error) {
          console.warn('Could not clear saved chart draft:', error);
        }
        clearStudioDraftIDB();
        return false;
      }

      try {
        localStorage.setItem(STUDIO_DRAFT_STORAGE_KEY, serialized);
        clearStudioDraftIDB();
        return true;
      } catch (_) {
        try { localStorage.removeItem(STUDIO_DRAFT_STORAGE_KEY); } catch (__) {}
        writeStudioDraftIDB(draftPayload).catch(err => {
          console.warn('Could not save chart draft:', err);
          if (AppState.screen === 'editor') showToast('Chart recovery draft could not be saved in this browser.', '#ff3355');
        });
        return true;
      }
    }

    let chartReadyPulseTimer = null;

    function setEditorPlaytestReadyState(state, customText = null) {
      const pill = document.getElementById('ed-playtest-status-pill');
      const dot = document.getElementById('ed-playtest-status-dot');
      const text = document.getElementById('ed-playtest-status-text');
      const playtestBtn = document.getElementById('btn-ed-playtest');
      if (!pill || !dot || !text) return;

      clearTimeout(chartReadyPulseTimer);

      if (state === 'syncing') {
        pill.className = 'px-3 py-1 rounded-xl bg-amber-950/95 border border-amber-400 text-[11px] font-mono-code font-bold text-amber-200 flex items-center gap-1.5 transition-all duration-150';
        dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-ping';
        text.textContent = customText || 'SYNCING CHART...';
        if (playtestBtn) playtestBtn.classList.add('opacity-75');
      } else {
        pill.className = 'px-3 py-1 rounded-xl bg-emerald-950/95 border border-emerald-400 text-[11px] font-mono-code font-bold text-emerald-300 flex items-center gap-1.5 shadow-[0_0_12px_rgba(38,255,107,0.35)] scale-105 transition-all duration-150';
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
        text.textContent = customText || '✓ READY TO TEST!';
        if (playtestBtn) playtestBtn.classList.remove('opacity-75');

        chartReadyPulseTimer = setTimeout(() => {
          pill.classList.remove('scale-105', 'shadow-[0_0_12px_rgba(38,255,107,0.35)]');
        }, 900);
      }
    }

    function scheduleStudioDraftSave() {
      setEditorPlaytestReadyState('syncing', 'SAVING EDITS...');
      clearTimeout(studioDraftSaveTimer);
      studioDraftSaveTimer = setTimeout(() => {
        if (AppState.activeSong && Array.isArray(AppState.activeSong.notes)) {
          AppState.activeSong.notes.sort((a, b) => a.time - b.time);
        }
        if (AppState.activeSong && Array.isArray(AppState.activeSong.events)) {
          AppState.activeSong.events.sort((a, b) => a.time - b.time);
        }
        persistStudioDraft();
        setEditorPlaytestReadyState('ready', '✓ CHART SAVED — READY TO TEST!');
      }, 120);
    }

    function syncEditorIntroEndingDurations(commitHistory = false) {
      const song = AppState.activeSong;
      const introEl = document.getElementById('ed-intro-duration');
      const endingEl = document.getElementById('ed-ending-duration');
      if (!song) return;

      const nextIntro = Math.max(0, Math.min(120, Number(introEl?.value) || 0));
      const nextEnding = Math.max(0, Math.min(120, Number(endingEl?.value) || 0));
      const prevIntro = Math.max(0, Number(song.introDuration) || 0);
      const prevEnding = Math.max(0, Number(song.endingDuration) || 0);

      if (nextIntro !== prevIntro || nextEnding !== prevEnding) {
        if (commitHistory) recordStudioHistory();
        song.introDuration = nextIntro;
        song.endingDuration = nextEnding;
        scheduleStudioDraftSave();
      }
    }

    document.getElementById('ed-intro-duration')?.addEventListener('input', () => syncEditorIntroEndingDurations(false));
    document.getElementById('ed-intro-duration')?.addEventListener('change', () => syncEditorIntroEndingDurations(true));
    document.getElementById('ed-ending-duration')?.addEventListener('input', () => syncEditorIntroEndingDurations(false));
    document.getElementById('ed-ending-duration')?.addEventListener('change', () => syncEditorIntroEndingDurations(true));

    // Flush any pending save immediately if Playtest is clicked before the 120ms debounce finishes
    document.getElementById('btn-ed-playtest')?.addEventListener('pointerdown', () => {
      syncEditorIntroEndingDurations(false);
      clearTimeout(studioDraftSaveTimer);
      if (AppState.activeSong && Array.isArray(AppState.activeSong.notes)) {
        AppState.activeSong.notes.sort((a, b) => a.time - b.time);
      }
      if (AppState.activeSong && Array.isArray(AppState.activeSong.events)) {
        AppState.activeSong.events.sort((a, b) => a.time - b.time);
      }
      persistStudioDraft();
      setEditorPlaytestReadyState('ready', '✓ READY TO TEST!');
    }, true);

    function promptToRestoreStudioDraft() {
      if (!pendingStudioDraft || studioDraftPrompted) return false;
      const modal = document.getElementById('modal-studio-draft');
      if (!modal) {
        console.error('Chart recovery dialog is missing.');
        return false;
      }
      studioDraftPrompted = true;
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      return true;
    }

    function closeStudioDraftPrompt() {
      const modal = document.getElementById('modal-studio-draft');
      if (!modal) return;
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    document.getElementById('btn-studio-draft-load').addEventListener('click', () => {
      if (!pendingStudioDraft) return;
      AppState.activeSong = JSON.parse(JSON.stringify(pendingStudioDraft.song));
      AppState.audioBuffer = null;
      AppState.voicesBuffer = null;
      AppState.waveformPeaks = null;
      if (typeof pendingStudioDraft.song.githubDifficulty === 'string') {
        setPreferredDifficulty(pendingStudioDraft.song.githubDifficulty);
      }
      markStudioChartSaved(AppState.activeSong, pendingStudioDraft.savedChart);
      pendingStudioDraft = null;
      closeStudioDraftPrompt();
      openChartEditorWithLoading(AppState.activeSong);
    });

    document.getElementById('btn-studio-draft-discard').addEventListener('click', () => {
      pendingStudioDraft = null;
      clearStudioDraftIDB();
      try {
        localStorage.removeItem(STUDIO_DRAFT_STORAGE_KEY);
        localStorage.removeItem(STUDIO_BACKUP_STORAGE_KEY);
      } catch (error) {
        console.warn('Could not discard saved chart draft:', error);
        showToast('Previous chart edits could not be discarded from browser storage.', '#ff3355');
      }
      closeStudioDraftPrompt();
      openChartEditorWithLoading(AppState.activeSong);
    });

    function markStudioChartSaved(song, json = JSON.stringify(getShareChartPayload(song))) {
      savedStudioCharts.set(song, json);
    }

    window.addEventListener('beforeunload', e => {
      const song = AppState.activeSong;
      if (!song || !savedStudioCharts.has(song)) return;
      if (savedStudioCharts.get(song) === JSON.stringify(getShareChartPayload(song))) {
        persistStudioDraft(song);
        return;
      }
      persistStudioDraft(song);
      e.preventDefault();
      e.returnValue = '';
    });

    const DEFAULT_LOADING_SCREEN_IMG = [
      'https:/',
      'raw.' + 'githubusercontent.com',
      'AstrialHolloway',
      'South-Tech-Web-and-Computer-Programming',
      'main',
      'Games',
      'songs',
      'images',
      'loading.png'
    ].join('/');


    function normalizeLoadingBgHex(rawColor) {
      const val = String(rawColor || '').trim();
      if (!val) return '#000000';
      if (typeof window.normalizeAnyColorToHex === 'function') {
        return window.normalizeAnyColorToHex(val, '#000000');
      }
      if (/^#[0-9a-f]{6}$/i.test(val)) return val.toLowerCase();
      if (/^[0-9a-f]{6}$/i.test(val)) return `#${val.toLowerCase()}`;
      if (/^#[0-9a-f]{3}$/i.test(val)) {
        return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`.toLowerCase();
      }
      return '#000000';
    }

    function normalizeCustomLoadingScreen(raw) {
      if (!raw || typeof raw !== 'object') {
        return { enabled: false, imageUrl: '', bgColor: '#000000', boxX: 50, boxY: 82 };
      }
      const cleanUrl = typeof raw.imageUrl === 'string'
        ? (typeof convertGitHubLinkToRaw === 'function' ? convertGitHubLinkToRaw(raw.imageUrl) : raw.imageUrl.trim())
        : '';
      const bx = Number(raw.boxX);
      const by = Number(raw.boxY);
      return {
        enabled: Boolean(raw.enabled),
        imageUrl: cleanUrl,
        bgColor: normalizeLoadingBgHex(raw.bgColor),
        boxX: Number.isFinite(bx) ? Math.max(0, Math.min(100, bx)) : 50,
        boxY: Number.isFinite(by) ? Math.max(0, Math.min(100, by)) : 82
      };
    }

    function getContainedImageRect(containerW, containerH, naturalW, naturalH) {
      const cw = Math.max(1, containerW);
      const ch = Math.max(1, containerH);
      const nw = Number(naturalW);
      const nh = Number(naturalH);
      if (!Number.isFinite(nw) || !Number.isFinite(nh) || nw <= 0 || nh <= 0) {
        return { x: 0, y: 0, w: cw, h: ch };
      }
      const containerAspect = cw / ch;
      const imgAspect = nw / nh;
      if (imgAspect > containerAspect) {
        // Wider than container -> letterbox bars on top & bottom
        const w = cw;
        const h = cw / imgAspect;
        return { x: 0, y: (ch - h) / 2, w, h };
      } else {
        // Taller than container -> pillarbox bars on left & right
        const h = ch;
        const w = ch * imgAspect;
        return { x: (cw - w) / 2, y: 0, w, h };
      }
    }

    function applyCustomLoadingScreenLayout(song = AppState.activeSong, overrideCfg = null) {
      const overlay = document.getElementById('game-loading-overlay');
      if (!overlay) return;

      const cfg = overrideCfg || normalizeCustomLoadingScreen(song?.customLoadingScreen);
      overlay.style.backgroundColor = cfg.enabled ? cfg.bgColor : '#000000';

      // Locate the exact inner loading card (the styled box wrapping the progress track, NOT the full-screen inset-0 overlay layer)
      const barEl = document.getElementById('game-loading-bar');
      let boxEl = barEl ? barEl.parentElement?.parentElement : null;
      if (!boxEl || boxEl === overlay || boxEl.classList.contains('inset-0')) {
        boxEl = barEl ? barEl.parentElement : null;
      }

      const imgEl = overlay.querySelector('img');
      const positionCardWithinImage = () => {
        if (!boxEl || boxEl === overlay || !cfg.enabled) return;
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 720;
        const rect = getContainedImageRect(vw, vh, imgEl?.naturalWidth, imgEl?.naturalHeight);
        const targetLeft = rect.x + (cfg.boxX / 100) * rect.w;
        const targetTop = rect.y + (cfg.boxY / 100) * rect.h;
        const cardW = Math.max(180, Math.min(rect.w * 0.92, rect.w * 0.34, 460));

        boxEl.style.position = 'fixed';
        boxEl.style.inset = 'auto';
        boxEl.style.right = 'auto';
        boxEl.style.bottom = 'auto';
        boxEl.style.left = `${Math.round(targetLeft)}px`;
        boxEl.style.top = `${Math.round(targetTop)}px`;
        boxEl.style.transform = 'translate(-50%, -50%)';
        boxEl.style.width = `${Math.round(cardW)}px`;
        boxEl.style.maxWidth = `${Math.round(rect.w * 0.94)}px`;
        boxEl.style.height = 'auto';
        boxEl.style.minHeight = '0';
        boxEl.style.maxHeight = 'none';
        boxEl.style.margin = '0';
        boxEl.style.zIndex = '210';
      };

      if (imgEl) {
        const targetSrc = (cfg.enabled && cfg.imageUrl) ? cfg.imageUrl : DEFAULT_LOADING_SCREEN_IMG;
        imgEl.onload = () => {
          if (cfg.enabled) positionCardWithinImage();
        };
        if (imgEl.src !== targetSrc) imgEl.src = targetSrc;
        imgEl.style.objectFit = cfg.enabled ? 'contain' : '';
      }

      if (!window._customLoadingResizeBound) {
        window._customLoadingResizeBound = true;
        window.addEventListener('resize', () => {
          const ov = document.getElementById('game-loading-overlay');
          if (ov && !ov.classList.contains('hidden') && AppState.activeSong?.customLoadingScreen?.enabled) {
            applyCustomLoadingScreenLayout(AppState.activeSong);
          }
        });
      }

      if (boxEl && boxEl !== overlay) {
        if (cfg.enabled) {
          positionCardWithinImage();
        } else {
          boxEl.style.position = '';
          boxEl.style.inset = '';
          boxEl.style.right = '';
          boxEl.style.bottom = '';
          boxEl.style.left = '';
          boxEl.style.top = '';
          boxEl.style.transform = '';
          boxEl.style.width = '';
          boxEl.style.maxWidth = '';
          boxEl.style.height = '';
          boxEl.style.minHeight = '';
          boxEl.style.maxHeight = '';
          boxEl.style.margin = '';
          boxEl.style.zIndex = '';
        }
      }
    }

    function getSongMetadataModalElement() {
      const byId = document.getElementById('modal-metadata') || document.getElementById('modal-song-metadata');
      if (byId) return byId;
      const saveBtn = document.getElementById('btn-meta-save');
      if (!saveBtn) return null;
      let node = saveBtn.parentElement;
      while (node && node !== document.body) {
        if (node.classList.contains('fixed') || (node.id && /modal/i.test(node.id))) return node;
        node = node.parentElement;
      }
      return saveBtn.closest('div.rounded-2xl, div.rounded-3xl')?.parentElement || null;
    }

    function ensureMetadataLoadingScreenControls() {
      const modal = getSongMetadataModalElement();
      if (!modal || document.getElementById('meta-custom-loading-panel')) return;

      const dialog = modal.firstElementChild || modal;
      const saveBtn = document.getElementById('btn-meta-save');
      const actionRow = saveBtn ? saveBtn.parentElement : null;
      const unlistedChk = document.getElementById('meta-unlisted') || modal.querySelector('input[type="checkbox"]');
      const unlistedRow = unlistedChk ? (unlistedChk.closest('label, div') || unlistedChk) : null;
      if (!actionRow && !unlistedRow && !dialog) return;

      const panel = document.createElement('div');
      panel.id = 'meta-custom-loading-panel';
      panel.className = 'mt-3 space-y-2.5 rounded-xl border-2 border-cyan-500/50 bg-cyan-950/25 p-3 text-xs';
      panel.innerHTML = `
        <label class="flex items-center justify-between gap-2 font-bold text-cyan-200 cursor-pointer">
          <span>🖼 Custom Loading Screen</span>
          <input id="meta-loading-enabled" type="checkbox" class="h-4 w-4 accent-cyan-400 cursor-pointer" />
        </label>
        <div id="meta-loading-fields" class="hidden space-y-2 pt-2 border-t border-cyan-500/30">
          <label class="block space-y-1 text-[11px] text-slate-200">
            <span>Loading Background Image URL (GitHub / Direct PNG/JPG/GIF)</span>
            <input id="meta-loading-img-url" type="text" placeholder="https://githubusercontent.com"
              class="w-full rounded-lg border border-slate-600 bg-black px-2.5 py-1.5 text-xs text-white" />
          </label>
          <label class="block space-y-1 text-[11px] text-slate-200">
            <span>Background Color Behind Image</span>
            <div class="flex items-center gap-2">
              <input id="meta-loading-bg-color" type="color" value="#000000"
                class="h-8 w-11 cursor-pointer rounded border border-slate-600 bg-black p-0.5" />
              <input id="meta-loading-bg-hex" type="text" value="#000000" maxlength="7" placeholder="#000000"
                class="flex-1 rounded-lg border border-slate-600 bg-black px-2.5 py-1 font-mono-code text-xs text-white uppercase" />
            </div>
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="block space-y-1 text-[11px] text-slate-200">
              <span>Loading Box X Position (0–100%)</span>
              <input id="meta-loading-box-x" type="number" min="0" max="100" step="1" value="50"
                class="w-full rounded-lg border border-slate-600 bg-black px-2 py-1 text-xs text-white" />
            </label>
            <label class="block space-y-1 text-[11px] text-slate-200">
              <span>Loading Box Y Position (0–100%)</span>
              <input id="meta-loading-box-y" type="number" min="0" max="100" step="1" value="82"
                class="w-full rounded-lg border border-slate-600 bg-black px-2 py-1 text-xs text-white" />
            </label>
          </div>
          <p class="text-[10px] text-cyan-300/90">
            Live preview appears beside this window while enabled. Drag X/Y to position the progress box!
          </p>
        </div>
      `;

      if (actionRow && actionRow.parentElement) {
        actionRow.parentElement.insertBefore(panel, actionRow);
      } else if (unlistedRow) {
        unlistedRow.insertAdjacentElement('afterend', panel);
      } else {
        dialog.appendChild(panel);
      }

      // Build side-by-side 16:9 Live Preview Window next to the Song Metadata dialog
      let previewBox = document.getElementById('meta-loading-side-preview');
      if (!previewBox) {
        previewBox = document.createElement('div');
        previewBox.id = 'meta-loading-side-preview';
        previewBox.className = 'hidden fixed z-[145] flex-col rounded-2xl border-2 border-[#00f0ff] bg-[#06040c] shadow-2xl overflow-hidden select-none';
        previewBox.style.cssText = 'right: 20px; top: 50%; transform: translateY(-50%); width: min(44vw, 560px); aspect-ratio: 16 / 9;';
        previewBox.innerHTML = `
          <div class="flex items-center justify-between px-3 py-1.5 bg-[#0e152b] border-b border-cyan-500/40 text-[10px] font-display text-cyan-300">
            <span>LOADING SCREEN LIVE PREVIEW (16:9)</span>
            <span id="meta-loading-preview-coords" class="font-mono-code text-amber-300">BOX: 50%, 82%</span>
          </div>
          <div id="meta-loading-preview-stage" class="relative w-full aspect-video bg-black overflow-hidden">
            <img id="meta-loading-preview-img" src="${DEFAULT_LOADING_SCREEN_IMG}" alt="Loading Preview"
              class="absolute inset-0 w-full h-full object-contain" />
            <div id="meta-loading-preview-card"
              class="absolute w-[25%] rounded border border-slate-700/90 bg-[#12131a]/90 px-1.5 py-1 shadow-lg text-left space-y-0.5"
              style="left: 50%; top: 82%; transform: translate(-50%, -50%);">
              <div id="meta-loading-preview-title" class="font-display text-[5.5px] leading-none text-white truncate">SONG TITLE (120 BPM)</div>
              <div class="w-full h-1 rounded-full bg-slate-900 overflow-hidden">
                <div class="h-full w-[68%] bg-gradient-to-r from-[#ff2a85] via-[#ffe600] to-[#00f0ff]"></div>
              </div>
              <div class="font-mono-code text-[4.5px] leading-none text-slate-300 truncate">68% • Decoding sprites...</div>
            </div>
          </div>
        `;
        document.body.appendChild(previewBox);
      }

      const updateSidePreview = () => {
        const enabled = Boolean(document.getElementById('meta-loading-enabled')?.checked);
        const fieldsWrap = document.getElementById('meta-loading-fields');
        const sidePrev = document.getElementById('meta-loading-side-preview');
        const isModalOpen = modal && !modal.classList.contains('hidden');

        if (fieldsWrap) fieldsWrap.classList.toggle('hidden', !enabled);
        if (sidePrev) {
          const showPreview = enabled && isModalOpen;
          sidePrev.classList.toggle('hidden', !showPreview);
          sidePrev.classList.toggle('flex', showPreview);
          // Shift metadata dialog slightly left on desktop so both windows sit side-by-side without overlapping
          if (dialog) {
            dialog.style.marginRight = showPreview && window.innerWidth >= 1024 ? 'min(45vw, 570px)' : '';
          }
        }

        if (!enabled) return;
        const rawUrl = document.getElementById('meta-loading-img-url')?.value.trim() || '';
        const resolvedUrl = rawUrl
          ? (typeof convertGitHubLinkToRaw === 'function' ? convertGitHubLinkToRaw(rawUrl) : rawUrl)
          : DEFAULT_LOADING_SCREEN_IMG;
        const bgColor = normalizeLoadingBgHex(document.getElementById('meta-loading-bg-hex')?.value || document.getElementById('meta-loading-bg-color')?.value);
        const bx = Math.max(0, Math.min(100, Number(document.getElementById('meta-loading-box-x')?.value) || 0));
        const by = Math.max(0, Math.min(100, Number(document.getElementById('meta-loading-box-y')?.value) || 0));

        const prevStage = document.getElementById('meta-loading-preview-stage');
        const prevImg = document.getElementById('meta-loading-preview-img');
        const prevCard = document.getElementById('meta-loading-preview-card');
        const prevCoords = document.getElementById('meta-loading-preview-coords');
        const prevTitle = document.getElementById('meta-loading-preview-title');

        const syncPreviewCardToImage = () => {
          if (!prevStage || !prevCard) return;
          const nw = Number(prevImg?.naturalWidth);
          const nh = Number(prevImg?.naturalHeight);
          if (Number.isFinite(nw) && Number.isFinite(nh) && nw > 0 && nh > 0) {
            prevStage.style.aspectRatio = `${nw} / ${nh}`;
            prevStage.style.maxHeight = '420px';
          } else {
            prevStage.style.aspectRatio = '16 / 9';
          }
          const sw = prevStage.clientWidth || 560;
          const sh = prevStage.clientHeight || 315;
          const rect = getContainedImageRect(sw, sh, nw, nh);
          const leftPx = rect.x + (bx / 100) * rect.w;
          const topPx = rect.y + (by / 100) * rect.h;
          const cardW = Math.max(80, Math.min(rect.w * 0.92, rect.w * 0.34));
          prevCard.style.left = `${leftPx}px`;
          prevCard.style.top = `${topPx}px`;
          prevCard.style.width = `${cardW}px`;
        };

        if (prevStage) prevStage.style.backgroundColor = bgColor;
        if (prevImg) {
          prevImg.onload = syncPreviewCardToImage;
          if (prevImg.src !== resolvedUrl) prevImg.src = resolvedUrl;
        }
        syncPreviewCardToImage();
        if (prevCoords) prevCoords.textContent = `BOX: ${Math.round(bx)}%, ${Math.round(by)}%`;
        if (prevTitle && AppState.activeSong) {
          prevTitle.textContent = `${AppState.activeSong.title || 'TRACK'} (${AppState.activeSong.bpm || 120} BPM)`;
        }
      };

      window._updateMetadataLoadingPreview = updateSidePreview;

      const enabledChk = document.getElementById('meta-loading-enabled');
      const urlInp = document.getElementById('meta-loading-img-url');
      const bxInp = document.getElementById('meta-loading-box-x');
      const byInp = document.getElementById('meta-loading-box-y');

      enabledChk.addEventListener('change', updateSidePreview);
      urlInp.addEventListener('input', updateSidePreview);
      urlInp.addEventListener('change', () => {
        if (urlInp.value.trim() && typeof convertGitHubLinkToRaw === 'function') {
          urlInp.value = convertGitHubLinkToRaw(urlInp.value.trim());
        }
        updateSidePreview();
      });
      const bgColorInp = document.getElementById('meta-loading-bg-color');
      const bgHexInp = document.getElementById('meta-loading-bg-hex');
      if (bgColorInp && bgHexInp) {
        bgColorInp.addEventListener('input', () => {
          bgHexInp.value = bgColorInp.value.toUpperCase();
          updateSidePreview();
        });
        bgHexInp.addEventListener('input', () => {
          const clean = bgHexInp.value.trim();
          if (/^#?[0-9a-f]{6}$/i.test(clean)) {
            bgColorInp.value = normalizeLoadingBgHex(clean);
            updateSidePreview();
          }
        });
        bgHexInp.addEventListener('change', () => {
          const hex = normalizeLoadingBgHex(bgHexInp.value);
          bgHexInp.value = hex.toUpperCase();
          bgColorInp.value = hex;
          updateSidePreview();
        });
      }
      bxInp.addEventListener('input', updateSidePreview);
      byInp.addEventListener('input', updateSidePreview);
      // Watch modal visibility (both class and inline style) so opening/closing updates the side preview
      const observer = new MutationObserver(() => updateSidePreview());
      observer.observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    function syncMetadataLoadingScreenControls(song = AppState.activeSong) {
      ensureMetadataLoadingScreenControls();
      const cfg = normalizeCustomLoadingScreen(song?.customLoadingScreen);
      const enabledChk = document.getElementById('meta-loading-enabled');
      const urlInp = document.getElementById('meta-loading-img-url');
      const bgColorInp = document.getElementById('meta-loading-bg-color');
      const bgHexInp = document.getElementById('meta-loading-bg-hex');
      const bxInp = document.getElementById('meta-loading-box-x');
      const byInp = document.getElementById('meta-loading-box-y');
      if (enabledChk) enabledChk.checked = cfg.enabled;
      if (urlInp) urlInp.value = cfg.imageUrl;
      if (bgColorInp) bgColorInp.value = cfg.bgColor;
      if (bgHexInp) bgHexInp.value = cfg.bgColor.toUpperCase();
      if (bxInp) bxInp.value = cfg.boxX;
      if (byInp) byInp.value = cfg.boxY;
      if (typeof window._updateMetadataLoadingPreview === 'function') {
        window._updateMetadataLoadingPreview();
      }
    }

    function readMetadataLoadingScreenControls() {
      const enabled = Boolean(document.getElementById('meta-loading-enabled')?.checked);
      const rawUrl = document.getElementById('meta-loading-img-url')?.value.trim() || '';
      const bgColor = normalizeLoadingBgHex(
        document.getElementById('meta-loading-bg-hex')?.value ||
        document.getElementById('meta-loading-bg-color')?.value
      );
      const bx = Number(document.getElementById('meta-loading-box-x')?.value);
      const by = Number(document.getElementById('meta-loading-box-y')?.value);
      return normalizeCustomLoadingScreen({
        enabled,
        imageUrl: rawUrl,
        bgColor,
        boxX: Number.isFinite(bx) ? bx : 50,
        boxY: Number.isFinite(by) ? by : 82
      });
    }
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.id === 'btn-ed-metadata' || /song\s*metadata/i.test(btn.textContent || '')) {
    setTimeout(() => syncMetadataLoadingScreenControls(AppState.activeSong), 0);
  }
}, true);

(function bindSongMetadataLoadingObserver() {
  const attachObserver = () => {
    const metaModalEl = getSongMetadataModalElement();
    if (!metaModalEl || metaModalEl.dataset.loadingObserverBound === '1') return;
    metaModalEl.dataset.loadingObserverBound = '1';
    const metaOpenObserver = new MutationObserver(() => {
      const isVisible = !metaModalEl.classList.contains('hidden') && metaModalEl.style.display !== 'none';
      if (isVisible) {
        syncMetadataLoadingScreenControls(AppState.activeSong);
      }
    });
    metaOpenObserver.observe(metaModalEl, { attributes: true, attributeFilter: ['class', 'style'] });
    if (!metaModalEl.classList.contains('hidden') && metaModalEl.style.display !== 'none') {
      syncMetadataLoadingScreenControls(AppState.activeSong);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachObserver);
  } else {
    attachObserver();
  }
})();
    document.getElementById('btn-meta-save')?.addEventListener('click', () => {
      if (!AppState.activeSong) return;
      const cfg = readMetadataLoadingScreenControls();
      if (cfg.enabled || cfg.imageUrl || cfg.bgColor !== '#000000' || cfg.boxX !== 50 || cfg.boxY !== 82) {
        AppState.activeSong.customLoadingScreen = cfg;
      } else {
        delete AppState.activeSong.customLoadingScreen;
      }
      if (typeof window._updateMetadataLoadingPreview === 'function') {
        setTimeout(() => window._updateMetadataLoadingPreview(), 0);
      }
      scheduleStudioDraftSave();
    });
function createStudioSnapshot() {
const s = AppState.activeSong;
return JSON.stringify({
title: s.title,
bpm: s.bpm,
opponent: s.opponent,
category: s.category,
difficultyNum: s.difficultyNum,
difficultyName: s.difficultyName,        introDuration: Number(s.introDuration) || 0,
        endingDuration: Number(s.endingDuration) || 0,
        skipCountdownAfterIntro: Boolean(s.skipCountdownAfterIntro),
        showUiAfterIntro: s.showUiAfterIntro !== false,
        startIntroNoUi: Boolean(s.startIntroNoUi),
        initialCamPos: s.initialCamPos ? { ...s.initialCamPos } : null,
        customLoadingScreen: s.customLoadingScreen ? { ...s.customLoadingScreen } : null,
        notes: s.notes,
        events: s.events || [],
        strumLines: s.strumLines || null,
        audioTracks: s.audioTracks || null,
        disableMiddleScroll: Boolean(s.disableMiddleScroll),
        startBlackout: Boolean(s.startBlackout),
        startBlackBars: Boolean(s.startBlackBars),
        spritesOnly: Boolean(s.spritesOnly),
        stagePreset: s.stagePreset || null,
        characterPresets: s.characterPresets || null,
        customStage: s.customStage || null,
        customCharacters: s.customCharacters || null,
        healthIcons: s.healthIcons || null,
        customNoteSkin: s.customNoteSkin || null,
        customSplashSkin: s.customSplashSkin || null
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
      scheduleStudioDraftSave();
    }

    function getSelectedEditorNotes() {
      const song = AppState.activeSong;
      const selected = Array.from(EditorState.selectedNotes || []).filter(note => song.notes.includes(note));
      if (selected.length) return selected;
      return EditorState.selectedNote && song.notes.includes(EditorState.selectedNote) ? [EditorState.selectedNote] : [];
    }

    function normalizeCustomNoteSuffix(raw) {
      const trimmed = String(raw || '').trim();
      if (!trimmed) return '';
      return trimmed.startsWith('-') ? trimmed : `-${trimmed}`;
    }

    function getSongCustomNoteTypes(song = AppState.activeSong) {
      if (!song) return [];
      const set = new Set(Array.isArray(song.customNoteTypes) ? song.customNoteTypes : []);
      if (Array.isArray(song.notes)) {
        song.notes.forEach(n => {
          if (n && typeof n.type === 'string' && n.type.startsWith('suffix:')) {
            set.add(n.type.slice('suffix:'.length));
          }
        });
      }
      song.customNoteTypes = Array.from(set).filter(Boolean);
      return song.customNoteTypes;
    }

    function ensureCustomNoteSuffixControls() {
      const noteType = document.getElementById('ed-note-type');
      if (!noteType) return;

      if (!document.getElementById('ed-custom-suffix-row')) {
        const row = document.createElement('div');
        row.id = 'ed-custom-suffix-row';
        row.className = 'flex items-center gap-1.5 pt-1.5';

        const inp = document.createElement('input');
        inp.id = 'input-custom-note-suffix';
        inp.type = 'text';
        inp.placeholder = 'Add suffix (e.g. -hey, -alt2)';
        inp.className = 'min-w-0 flex-1 rounded-lg border border-purple-500/60 bg-black px-2 py-1 text-[11px] font-mono-code text-cyan-200';

        const addBtn = document.createElement('button');
        addBtn.id = 'btn-add-custom-note-suffix';
        addBtn.type = 'button';
        addBtn.className = 'btn-fnf shrink-0 rounded-lg bg-purple-600 hover:bg-purple-500 px-2.5 py-1 font-display text-[10px] text-white';
        addBtn.textContent = '+ ADD';

        addBtn.addEventListener('click', () => {
          const song = AppState.activeSong;
          if (!song) return;
          const suffix = normalizeCustomNoteSuffix(inp.value);
          if (!suffix) {
            showToast('Enter a suffix first (e.g. -hey or -alt2).', '#ffe600');
            return;
          }
          const list = getSongCustomNoteTypes(song);
          if (!list.includes(suffix)) {
            recordStudioHistory();
            list.push(suffix);
          }
          inp.value = '';
          ensureCustomNoteSuffixControls();
          const val = `suffix:${suffix}`;
          noteType.value = val;
          noteType.dispatchEvent(new Event('change'));
          scheduleStudioDraftSave();
          showToast(`Added "${suffix}" to Note Type list!`, '#26ff6b');
        });

        inp.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addBtn.click();
          }
        });

        row.append(inp, addBtn);
        const anchor = noteType.parentElement || noteType;
        anchor.insertAdjacentElement('afterend', row);
      }

      const prevVal = noteType.value;
      const customSuffixes = getSongCustomNoteTypes();
      noteType.replaceChildren();
      [
        ['default', 'Default'],
        ['no-animation', 'No animation'],
        ['alt-animation', 'Alt animation']
      ].forEach(([val, label]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        noteType.appendChild(opt);
      });

      customSuffixes.forEach(suffix => {
        const opt = document.createElement('option');
        opt.value = `suffix:${suffix}`;
        opt.textContent = `Custom (${suffix})`;
        noteType.appendChild(opt);
      });

      if (Array.from(noteType.options).some(o => o.value === prevVal)) {
        noteType.value = prevVal;
      }
    }

    function syncSelectedNoteControls() {
      ensureCustomNoteSuffixControls();
      const note = EditorState.selectedNote;
      const sustain = document.getElementById('ed-sustain-val');
      const noteType = document.getElementById('ed-note-type');
      if (sustain) sustain.textContent = `${note ? note.sustain || 0 : 0} ms`;
      if (noteType) {
        const t = note?.type;
        if (t === 'no-animation' || t === 'alt-animation' || (typeof t === 'string' && t.startsWith('suffix:'))) {
          noteType.value = t;
        } else {
          noteType.value = 'default';
        }
      }
    }

    function setSelectedEditorNotes(notes, primary = notes[0] || null) {
      EditorState.selectedNotes = new Set(notes);
      EditorState.selectedNote = primary;
      if (notes.length) {
        EditorState.selectedEvents.clear();
        EditorState.selectedEventTime = null;
      }
      syncSelectedNoteControls();
    }

    function getSelectedEditorEvents() {
      const song = AppState.activeSong;
      const allEvents = Array.isArray(song?.events) ? song.events : [];
      const selected = Array.from(EditorState.selectedEvents || []).filter(ev => allEvents.includes(ev));
      if (selected.length) return selected;
      if (EditorState.selectedEventTime !== null) {
        return allEvents.filter(ev => Math.abs(ev.time - EditorState.selectedEventTime) <= 2);
      }
      if (activeEventEditTime !== null) {
        return allEvents.filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
      }
      return [];
    }

    function setSelectedEditorEvents(events, primaryTime = null) {
      const list = Array.isArray(events) ? events : [];
      EditorState.selectedEvents = new Set(list);
      EditorState.selectedEventTime = primaryTime !== null ? primaryTime : (list[0] ? list[0].time : null);
      if (list.length) {
        EditorState.selectedNotes.clear();
        EditorState.selectedNote = null;
        syncSelectedNoteControls();
      }
    }

    function clearSelectedEditorEvents() {
      EditorState.selectedEvents.clear();
      EditorState.selectedEventTime = null;
    }

    function copySelectedEvents() {
      const selected = getSelectedEditorEvents();
      if (!selected.length) return false;
      EditorState.clipboardEvents = selected
        .map(ev => JSON.parse(JSON.stringify(ev)))
        .sort((a, b) => a.time - b.time);
      SoundEngine.playEditorSFX('scroll');
      showToast(
        `Copied ${EditorState.clipboardEvents.length} event${EditorState.clipboardEvents.length === 1 ? '' : 's'}!`,
        '#ffe600'
      );
      return true;
    }

    function pasteCopiedEvents(targetTimeMs = null) {
      if (!Array.isArray(EditorState.clipboardEvents) || !EditorState.clipboardEvents.length) return false;
      const song = AppState.activeSong;
      if (!song) return false;
      if (!Array.isArray(song.events)) song.events = [];

      const beatMs = 60000 / song.bpm;
      const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);
      const earliest = Math.min(...EditorState.clipboardEvents.map(ev => Number(ev.time) || 0));
      const introMs = Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const minEventMs = -introMs;
      const roundChartMs = ms => Math.round(ms * 1000) / 1000;
      const baseTime = targetTimeMs !== null
        ? Math.max(minEventMs, roundChartMs(targetTimeMs))
        : snapEditorEventTime(MediaController.getCurrentTimeSec() * 1000, stepMs, song);
      const offset = baseTime - earliest;

      recordStudioHistory();
      const maxSongMs = getEditorMaxSongMs(song);
      const pasted = EditorState.clipboardEvents.map(source => {
        const clone = JSON.parse(JSON.stringify(source));
        clone.time = Math.max(minEventMs, Math.min(maxSongMs, roundChartMs((Number(clone.time) || 0) + offset)));
        return clone;
      });

      song.events.push(...pasted);
      song.events.sort((a, b) => a.time - b.time);
      setSelectedEditorEvents(pasted, baseTime);
      if (activeEventEditTime !== null) {
        activeEventEditTime = baseTime;
        activeEventEditIndex = 0;
        renderCodenameEventPopover();
      }
      scheduleStudioDraftSave();
      SoundEngine.playEditorSFX('notePlace');
      showToast(
        `Pasted ${pasted.length} event${pasted.length === 1 ? '' : 's'} at ${baseTime} ms!`,
        '#26ff6b'
      );
      return true;
    }

    const VALID_CHART_EVENT_TYPES = new Set([
      'play-animation',
      'toggle-alt-idle',
      'play-video',
      'play-sound',
      'blackout',
      'black-bars',
      'camera-flash',
      'camera-position',
      'camera-zoom',
      'add-camera-zoom',
      'character-focus',
      'camera-movement',
      'subtitle',
      'stage-event',
      'saw-attack',
      'cover-slide',
      'pixelate-black',
      'change-shader',
      'icon-change',
      'strumline-editor',
      'element-flash',
      'notes-burst'
    ]);


    function isBrokenChartEvent(ev) {
      if (!ev || typeof ev !== 'object') return true;
      if (!Number.isFinite(Number(ev.time))) return true;
      if (typeof ev.type !== 'string' || !VALID_CHART_EVENT_TYPES.has(ev.type)) return true;
      return false;
    }

    function removeBrokenChartEvents() {
      const song = AppState.activeSong;
      if (!song || !Array.isArray(song.events)) return 0;
      const brokenCount = song.events.filter(isBrokenChartEvent).length;
      if (!brokenCount) {
        showToast('No broken or unknown events found!', '#00f0ff');
        return 0;
      }
      recordStudioHistory();
      song.events = song.events.filter(ev => !isBrokenChartEvent(ev));
      clearSelectedEditorEvents();
      if (activeEventEditTime !== null) {
        const remaining = song.events.filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
        if (!remaining.length) closeCodenameEventPopover();
        else renderCodenameEventPopover();
      }
      scheduleStudioDraftSave();
      SoundEngine.playEditorSFX('noteDelete');
      showToast(`Removed ${brokenCount} broken/unknown event${brokenCount === 1 ? '' : 's'}!`, '#ff3355');
      return brokenCount;
    }

    function deleteSelectedEvents() {
      const selected = getSelectedEditorEvents();
      if (!selected.length) return false;
      const song = AppState.activeSong;
      const selectedSet = new Set(selected);
      recordStudioHistory();
      song.events = (song.events || []).filter(ev => !selectedSet.has(ev));
      clearSelectedEditorEvents();
      if (activeEventEditTime !== null) {
        const remaining = (song.events || []).filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
        if (!remaining.length) closeCodenameEventPopover();
        else renderCodenameEventPopover();
      }
      scheduleStudioDraftSave();
      SoundEngine.playEditorSFX('noteDelete');
      showToast(`Deleted ${selected.length} event${selected.length === 1 ? '' : 's'}.`, '#ff3355');
      return true;
    }

    function moveEventGroupToTime(sourceTimeMs, targetTimeMs) {
      const song = AppState.activeSong;
      if (!song || !Array.isArray(song.events)) return false;
      const minEventMs = -Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const clampedTarget = Math.max(minEventMs, Math.min(getEditorMaxSongMs(song), Math.round(targetTimeMs * 1000) / 1000));
      const group = song.events.filter(ev => Math.abs(ev.time - sourceTimeMs) <= 2);
      if (!group.length || Math.abs(clampedTarget - sourceTimeMs) < 0.001) return false;
      group.forEach(ev => {
        ev.time = clampedTarget;
      });
      song.events.sort((a, b) => a.time - b.time);
      setSelectedEditorEvents(group, clampedTarget);
      if (activeEventEditTime !== null && Math.abs(activeEventEditTime - sourceTimeMs) <= 2) {
        activeEventEditTime = clampedTarget;
        renderCodenameEventPopover();
      }
      return true;
    }

    function assignEditorNoteToStrumLine(note, line, song) {
      note.side = getNoteSide({ lineId: line.id }, song);
      if (song.strumLines || (line.id !== 'opponent' && line.id !== 'player')) note.lineId = line.id;
      else delete note.lineId;
    }

    function getEditorMaxSongMs(song = AppState.activeSong) {
      const durSec = typeof MediaController !== 'undefined' && MediaController.getDurationSec
        ? MediaController.getDurationSec()
        : (song && Number.isFinite(song.duration) && song.duration > 0 ? song.duration : 60);
      const endingSec = Math.max(0, Number(song?.endingDuration) || 0);
      return Math.max(0, Math.round((durSec + endingSec) * 1000 * 1000) / 1000);
    }

    function getEditorEventMaxSongMs(song = AppState.activeSong) {
      return getEditorMaxSongMs(song);
    }

    function isTimeInIntroOrEndingZone(timeMs, song = AppState.activeSong) {
      if (!song) return false;
      const endingMs = Math.max(0, Number(song.endingDuration) || 0) * 1000;
      const songDurMs = (typeof MediaController !== 'undefined' && MediaController.getDurationSec
        ? MediaController.getDurationSec()
        : (Number.isFinite(song.duration) && song.duration > 0 ? song.duration : 60)) * 1000;
      if (timeMs < 0) return true;
      if (endingMs > 0 && timeMs >= songDurMs) return true;
      return false;
    }

    function snapEditorEventTime(timeMs, stepMs, song = AppState.activeSong, freeMove = false) {
      const roundChartMs = ms => Math.round(ms * 1000) / 1000;
      const minMs = -Math.max(0, (Number(song?.introDuration) || 0) * 1000);
      const maxMs = getEditorMaxSongMs(song);
      const target = freeMove ? timeMs : Math.round(timeMs / stepMs) * stepMs;
      return Math.max(minMs, Math.min(maxMs, roundChartMs(target)));
    }

    function snapEditorNoteTime(timeMs, stepMs, freeMove = false) {
      const roundChartMs = ms => Math.round(ms * 1000) / 1000;
      const maxMs = getEditorMaxSongMs();
      const target = freeMove ? timeMs : Math.round(timeMs / stepMs) * stepMs;
      const clamped = Math.max(0, Math.min(maxMs, roundChartMs(target)));
      if (!freeMove && clamped > maxMs && stepMs > 0) {
        return Math.max(0, roundChartMs(Math.floor(maxMs / stepMs) * stepMs));
      }
      return clamped;
    }

    function copySelectedNotes() {
      const selected = getSelectedEditorNotes();
      if (!selected.length) return false;
      EditorState.clipboardNotes = selected.map(note => {
        const copy = JSON.parse(JSON.stringify(note));
        delete copy._lastTick;
        return copy;
      });
      return true;
    }

    function duplicateSelectedNotes() {
      const selected = getSelectedEditorNotes();
      if (!selected.length) return false;
      recordStudioHistory();
      const duplicates = selected.map(note => {
        const duplicate = JSON.parse(JSON.stringify(note));
        delete duplicate._lastTick;
        EditorState.pendingDuplicateNotes.add(duplicate);
        return duplicate;
      });
      const song = AppState.activeSong;
      song.notes.push(...duplicates);
      song.notes.sort((a, b) => a.time - b.time);
      setSelectedEditorNotes(duplicates);
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('notePlace');
      return true;
    }

    function removeStackedDuplicateNotes() {
      const song = AppState.activeSong;
      const pending = EditorState.pendingDuplicateNotes;
      if (!pending.size) return 0;
      const removed = new Set();
      getStackedChartNoteGroups(song.notes, song, 2, 0.24).forEach(group => {
        const existing = group.find(note => !pending.has(note));
        group.filter(note => pending.has(note))
          .slice(existing ? 0 : 1)
          .forEach(note => removed.add(note));
      });
      EditorState.pendingDuplicateNotes.clear();
      if (!removed.size) return 0;
      song.notes = song.notes.filter(note => !removed.has(note));
      const remainingSelection = getSelectedEditorNotes().filter(note => !removed.has(note));
      setSelectedEditorNotes(remainingSelection);
      updateEditorNoteCount();
      return removed.size;
    }

    function pasteCopiedNotes(targetLineId = null) {
      if (!EditorState.clipboardNotes.length) return false;
      const song = AppState.activeSong;
      const beatMs = 60000 / song.bpm;
      const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);
      const earliest = Math.min(...EditorState.clipboardNotes.map(note => note.time));
      const pasteTime = snapEditorNoteTime(MediaController.getCurrentTimeSec() * 1000, stepMs);
      const lines = getSongStrumLines(song);
      const targetLine = targetLineId ? lines.find(line => line.id === targetLineId) : null;
      if (targetLineId && !targetLine) return false;
      const offset = targetLine ? 0 : pasteTime - earliest;
      recordStudioHistory();
      const maxSongMs = getEditorMaxSongMs(song);
      const roundChartMs = ms => Math.round(ms * 1000) / 1000;
      const pasted = EditorState.clipboardNotes.map(source => {
        const note = JSON.parse(JSON.stringify(source));
        delete note._lastTick;
        note.time = Math.max(0, Math.min(maxSongMs, roundChartMs(note.time + offset)));
        if (note.sustain > 0) {
          note.sustain = Math.max(0, Math.min(roundChartMs(note.sustain), roundChartMs(maxSongMs - note.time)));
        }
        const line = targetLine || lines[getChartStrumLineIndex(note, song)] || lines[0];
        assignEditorNoteToStrumLine(note, line, song);
        return note;
      });
      song.notes.push(...pasted);
      song.notes.sort((a, b) => a.time - b.time);
      setSelectedEditorNotes(pasted);
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('notePlace');
      return true;
    }

    function moveSelectedNotesToStrumLine(targetLineId) {
      const selected = getSelectedEditorNotes();
      const song = AppState.activeSong;
      const line = getSongStrumLines(song).find(item => item.id === targetLineId);
      if (!selected.length || !line) return false;
      recordStudioHistory();
      selected.forEach(note => assignEditorNoteToStrumLine(note, line, song));
      song.notes.sort((a, b) => a.time - b.time);
      EditorState.selectedStrumLineId = line.id;
      syncStrumLineControls();
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('notePlace');
      return true;
    }

    function deleteSelectedNotes() {
      const selected = getSelectedEditorNotes();
      if (!selected.length) return false;
      const selectedSet = new Set(selected);
      recordStudioHistory();
      AppState.activeSong.notes = AppState.activeSong.notes.filter(note => !selectedSet.has(note));
      setSelectedEditorNotes([]);
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('noteDelete');
      return true;
    }

    function removeStackedNotes() {
      const song = AppState.activeSong;
      const groups = getStackedChartNoteGroups(song.notes, song, 2, 0.24);
      if (!groups.length) {
        showToast('No stacked notes found.', '#00f0ff');
        return 0;
      }

      const selectedBefore = new Set(getSelectedEditorNotes());
      const duplicates = new Set();
      recordStudioHistory();
      groups.forEach(group => {
        const keep = group[0];
        keep.sustain = Math.max(...group.map(note => note.sustain || 0));
        if (group.some(note => note.type !== 'no-animation')) delete keep.type;
        else keep.type = 'no-animation';
        group.slice(1).forEach(note => duplicates.add(note));
      });

      song.notes = song.notes.filter(note => !duplicates.has(note));
      const nextSelection = new Set(Array.from(selectedBefore).filter(note => !duplicates.has(note)));
      groups.forEach(group => {
        if (group.some(note => selectedBefore.has(note))) nextSelection.add(group[0]);
      });
      let primary = EditorState.selectedNote;
      const removedGroup = groups.find(group => group.includes(primary));
      if (removedGroup && duplicates.has(primary)) primary = removedGroup[0];
      if (!nextSelection.has(primary)) primary = Array.from(nextSelection)[0] || null;
      setSelectedEditorNotes(Array.from(nextSelection), primary);
      updateEditorNoteCount();
      const removedCount = duplicates.size;
      if (removedCount) SoundEngine.playEditorSFX('noteDelete');
      showToast(`Removed ${removedCount} stacked note${removedCount === 1 ? '' : 's'} within 2 px; kept the longest hold.`, '#00f0ff');
      return removedCount;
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
      s.introDuration = Math.max(0, Number(parsed.introDuration) || 0);
      s.endingDuration = Math.max(0, Number(parsed.endingDuration) || 0);
      s.skipCountdownAfterIntro = Boolean(parsed.skipCountdownAfterIntro);
      s.showUiAfterIntro = parsed.showUiAfterIntro !== false;
      s.startIntroNoUi = Boolean(parsed.startIntroNoUi);
      s.initialCamPos = parsed.initialCamPos ? { ...parsed.initialCamPos } : null;
      s.customLoadingScreen = parsed.customLoadingScreen ? { ...parsed.customLoadingScreen } : null;
      s.notes = parsed.notes || [];
      s.events = parsed.events || [];
      if (parsed.strumLines) s.strumLines = parsed.strumLines;
      else delete s.strumLines;
      if (parsed.audioTracks) {
        s.audioTracks = parsed.audioTracks;
        if (typeof syncLegacySongAudioFields === 'function') syncLegacySongAudioFields(s);
      }
      s.disableMiddleScroll = Boolean(parsed.disableMiddleScroll);
      s.startBlackout = Boolean(parsed.startBlackout);
      s.startBlackBars = Boolean(parsed.startBlackBars);
      s.spritesOnly = Boolean(parsed.spritesOnly);
      s.stagePreset = parsed.stagePreset || null;
      s.characterPresets = parsed.characterPresets || null;
      s.customStage = parsed.customStage;
      s.customCharacters = parsed.customCharacters;
      s.healthIcons = parsed.healthIcons || null;
      s.customNoteSkin = parsed.customNoteSkin || null;
      s.customSplashSkin = parsed.customSplashSkin || null;
      if (typeof getSongStrumLines === 'function') {
        const lines = getSongStrumLines(s);
        if (!lines.some(line => line.id === EditorState.selectedStrumLineId)) {
          EditorState.selectedStrumLineId = lines[0].id;
        }
        if (EditorState.selectedCharTarget !== 'opponent' && EditorState.selectedCharTarget !== 'player' &&
            !lines.some(line => line.id === EditorState.selectedCharTarget)) {
          EditorState.selectedCharTarget = 'opponent';
        }
        if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
      }
      if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
      document.getElementById('ed-song-title').value = s.title;
      document.getElementById('ed-bpm').value = s.bpm;
      const edIntroInput = document.getElementById('ed-intro-duration');
      const edEndingInput = document.getElementById('ed-ending-duration');
      if (edIntroInput) edIntroInput.value = Math.max(0, Number(s.introDuration) || 0);
      if (edEndingInput) edEndingInput.value = Math.max(0, Number(s.endingDuration) || 0);
      const edSkipCd = document.getElementById('ed-skip-countdown-after-intro');
      const edShowUi = document.getElementById('ed-show-ui-after-intro');
      const edNoUi = document.getElementById('ed-start-intro-no-ui');
      if (edSkipCd) edSkipCd.checked = Boolean(s.skipCountdownAfterIntro);
      if (edShowUi) edShowUi.checked = s.showUiAfterIntro !== false;
      if (edNoUi) edNoUi.checked = Boolean(s.startIntroNoUi);
      updateActiveSongHeader();
      EditorState.selectedNote = null;
      EditorState.selectedNotes = new Set();
      EditorState.notePointerState = null;
      EditorState.noteSelectionBox = null;
      clearSelectedEditorEvents();
      EditorState.eventPointerState = null;
      updateEditorNoteCount();
      updateStudioCustomBadge();
      if (EditorState.activeTab === 'stage') {
        EditorState.selectedStageId = null;
        ensureSongStageInitialized();
        renderStageLayerList();
        syncStagePropPanel();
      } else if (EditorState.activeTab === 'char') {
        EditorState.selectedCharShapeId = null;
        if (typeof syncSpriteSheetControls === 'function') syncSpriteSheetControls();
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
      if (tab !== 'chart') {
        closeCodenameEventPopover();
        if (typeof EventSoundController !== 'undefined') EventSoundController.stopAll();
      }
      EditorState.activeTab = tab;
      if (typeof syncChartCharPreviewVisibility === 'function') syncChartCharPreviewVisibility();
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

      if (typeof window.syncFunkinStyleEditorUI === 'function') {
        window.syncFunkinStyleEditorUI();
      }
      const cornerLbl = document.getElementById('fnf-vslice-status-readout');
      if (cornerLbl) {
        const titles = {
          stage: 'W-Slice | Stage Editor',
          char: 'W-Slice | Character Editor',
          chart: 'W-Slice | Chart Editor',
          icon: 'W-Slice | Icon Editor'
        };
        cornerLbl.textContent = titles[tab] || 'W-Slice | Stage Editor';
      }

      if (tab === 'chart') {
        if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
      } else if (tab === 'stage') {
        ensureSongStageInitialized();
        renderStageLayerList();
        syncStagePropPanel();
      } else if (tab === 'char') {
        ensureSongCharactersInitialized();
        syncSpriteSheetControls();
        renderCharLayerList();
        syncCharPropPanel();
      } else if (tab === 'icon') {
        syncIconEditor();
      }
    }

    document.getElementById('tab-studio-chart').addEventListener('click', () => {
      SoundEngine.playEditorSFX('scroll');
      switchStudioTab('chart');
    });
    document.getElementById('tab-studio-stage').addEventListener('click', () => {
      SoundEngine.playEditorSFX('scroll');
      switchStudioTab('stage');
    });
    document.getElementById('tab-studio-char').addEventListener('click', () => {
      SoundEngine.playEditorSFX('scroll');
      switchStudioTab('char');
    });
    document.getElementById('tab-studio-icon').addEventListener('click', () => {
      SoundEngine.playEditorSFX('scroll');
      switchStudioTab('icon');
    });

    (function initFunkinNoteAndSplashEditors() {
      const LANE_META = new Array(
        { key: 'left', color: '#c24bff' },
        { key: 'down', color: '#00f0ff' },
        { key: 'up', color: '#26ff6b' },
        { key: 'right', color: '#ff3355' }
      );
      const FOUR_LANES = new Array(0, 1, 2, 3);

      function zeroOffsets() {
        return {
          left: new Array(0, 0),
          down: new Array(0, 0),
          up: new Array(0, 0),
          right: new Array(0, 0)
        };
      }

      function createDefaultNoteSkin() {
        return {
          version: 1,
          type: 'noteSkin',
          name: 'Custom Note Skin',
          xmlUrl: (typeof FUNKIN_NOTE_ASSETS !== 'undefined' && FUNKIN_NOTE_ASSETS.notesXml) || '',
          pngUrl: (typeof FUNKIN_NOTE_ASSETS !== 'undefined' && FUNKIN_NOTE_ASSETS.notesPng) || '',
          scale: 1.0,
          fps: 24,
          noAntialias: false,
          prefixes: {
            note:      { left: 'purple', down: 'blue', up: 'green', right: 'red' },
            static:    { left: 'arrowLEFT', down: 'arrowDOWN', up: 'arrowUP', right: 'arrowRIGHT' },
            press:     { left: 'left press', down: 'down press', up: 'up press', right: 'right press' },
            confirm:   { left: 'left confirm', down: 'down confirm', up: 'up confirm', right: 'right confirm' },
            holdPiece: { left: 'purple hold piece', down: 'blue hold piece', up: 'green hold piece', right: 'red hold piece' },
            holdEnd:   { left: 'pruple end hold', down: 'blue hold end', up: 'green hold end', right: 'red hold end' }
          },
          offsets: {
            note: zeroOffsets(),
            static: zeroOffsets(),
            press: { left: new Array(0, 0), down: new Array(0, 0), up: new Array(0, 0), right: new Array(0, -1) },
            confirm: { left: new Array(-1, 0), down: new Array(1, 1), up: new Array(0, 0), right: new Array(-1, 0) },
            holdPiece: zeroOffsets(),
            holdEnd: zeroOffsets()
          }
        };
      }
      function createDefaultSplashSkin() {
        return {
          version: 1,
          type: 'noteSplashSkin',
          name: 'Custom Note Splash',
          xmlUrl: (typeof FUNKIN_NOTE_ASSETS !== 'undefined' && FUNKIN_NOTE_ASSETS.splashesXml) || '',
          pngUrl: (typeof FUNKIN_NOTE_ASSETS !== 'undefined' && FUNKIN_NOTE_ASSETS.splashesPng) || '',
          scale: 1.0,
          fps: 24,
          alpha: 0.92,
          noAntialias: false,
          prefixes: {
            left: 'note impact 1 purple',
            down: 'note impact 1 blue',
            up: 'note impact 1 green',
            right: 'note impact 1 red'
          },
          offsets: zeroOffsets()
        };
      }

      function ensureSongNoteSkin(song = AppState.activeSong) {
        if (!song) return createDefaultNoteSkin();
        const linkedName = typeof song.customNoteSkin === 'string'
          ? song.customNoteSkin
          : (typeof song.noteSkin === 'string' ? song.noteSkin : '');
        if (!song.customNoteSkin || typeof song.customNoteSkin !== 'object') {
          const resolved = linkedName && typeof FunkinNoteSprites !== 'undefined'
            ? FunkinNoteSprites.resolveNamedSkin(linkedName, 'note')
            : null;
          song.customNoteSkin = resolved ? { ...createDefaultNoteSkin(), ...resolved } : createDefaultNoteSkin();
          if (linkedName && !resolved) song.customNoteSkin.name = linkedName;
        }
        return song.customNoteSkin;
      }

      function ensureSongSplashSkin(song = AppState.activeSong) {
        if (!song) return createDefaultSplashSkin();
        const linkedName = typeof song.customSplashSkin === 'string'
          ? song.customSplashSkin
          : (typeof song.splashSkin === 'string' ? song.splashSkin : '');
        if (!song.customSplashSkin || typeof song.customSplashSkin !== 'object') {
          const resolved = linkedName && typeof FunkinNoteSprites !== 'undefined'
            ? FunkinNoteSprites.resolveNamedSkin(linkedName, 'splash')
            : null;
          song.customSplashSkin = resolved ? { ...createDefaultSplashSkin(), ...resolved } : createDefaultSplashSkin();
          if (linkedName && !resolved) song.customSplashSkin.name = linkedName;
        }
        return song.customSplashSkin;
      }
      const NoteTestState = {
        selectedLane: 'left',
        pressBehavior: 'hit',
        showFallingNotes: true,
        laneStates: new Array('static', 'static', 'static', 'static'),
        laneTimers: new Array(0, 0, 0, 0),
        laneElapsed: new Array(0, 0, 0, 0),
        heldLanes: new Array(false, false, false, false),
        splashes: new Array(),
        lastTime: performance.now(),
        loadedNoteAtlas: null,
        loadedNotePng: ''
      };

      const SplashTestState = {
        selectedLane: 'left',
        autoLoop: false,
        loopTimer: 0,
        splashes: new Array(),
        lastTime: performance.now(),
        loadedSplashAtlas: null,
        loadedSplashPng: ''
      };

      function triggerTestLane(laneIdx) {
        NoteTestState.heldLanes[laneIdx] = true;
        NoteTestState.laneElapsed[laneIdx] = 0;
        if (NoteTestState.pressBehavior === 'hit') {
          NoteTestState.laneStates[laneIdx] = 'confirm';
          NoteTestState.laneTimers[laneIdx] = 0.22;
          NoteTestState.splashes.push({ lane: laneIdx, timer: 0.28, duration: 0.28, variant: Math.random() < 0.5 ? 0 : 1 });
          if (typeof SoundEngine !== 'undefined') SoundEngine.playMenuSFX('hit');
        } else {
          NoteTestState.laneStates[laneIdx] = 'press';
          NoteTestState.laneTimers[laneIdx] = 0;
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
        }
      }
      function releaseTestLane(laneIdx) {
        NoteTestState.heldLanes[laneIdx] = false;
        if (NoteTestState.laneStates[laneIdx] === 'press') {
          NoteTestState.laneStates[laneIdx] = 'static';
          NoteTestState.laneElapsed[laneIdx] = 0;
        }
      }

      function triggerSplashTest(laneIdx) {
        SplashTestState.splashes.push({ lane: laneIdx, timer: 0.30, duration: 0.30, variant: Math.random() < 0.5 ? 0 : 1 });
        if (typeof SoundEngine !== 'undefined') SoundEngine.playMenuSFX('hit');
      }

      async function loadSparrowSkinFromUrls(xmlUrlRaw, pngUrlRaw) {
        const xmlUrl = normalizeGitHubAudioUrl(xmlUrlRaw.trim());
        const pngUrl = normalizeGitHubAudioUrl(pngUrlRaw.trim());
        if (!xmlUrl || !pngUrl) throw new Error('Enter both XML and PNG URLs.');
        const res = await fetch(xmlUrl);
        if (!res.ok) throw new Error('XML HTTP ' + res.status);
        const atlas = parseSparrowAtlas(await res.text());
        const asset = getImageAsset(pngUrl);
        if (!asset) throw new Error('Invalid PNG URL.');
        if (!asset.loaded) {
          await new Promise((resolve, reject) => {
            asset.image.addEventListener('load', resolve, { once: true });
            asset.image.addEventListener('error', () => reject(new Error('Failed to load PNG image.')), { once: true });
          });
        }
        return { atlas, xmlUrl, pngUrl };
      }
      function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
      }

      function makeInputField(labelText, id, type, placeholder, attrs) {
        const lbl = el('label', 'block space-y-1 text-[10px] text-slate-300', labelText);
        const inp = el('input', 'w-full');
        inp.id = id;
        inp.type = type;
        if (placeholder) inp.placeholder = placeholder;
        if (attrs) Object.entries(attrs).forEach(([k, v]) => inp.setAttribute(k, v));
        lbl.appendChild(inp);
        return lbl;
      }

      function makeCheckField(labelText, id) {
        const lbl = el('label', 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer');
        const chk = el('input', 'accent-[#00f0ff]');
        chk.type = 'checkbox';
        chk.id = id;
        lbl.append(chk, document.createTextNode(labelText));
        return lbl;
      }

      function setupStudioTabsAndViews() {
        const iconTabBtn = document.getElementById('tab-studio-icon');
        const iconView = document.getElementById('studio-view-icon');
        if (!iconTabBtn || !iconView || document.getElementById('tab-studio-note')) return;

        const noteTabBtn = el('button', 'btn-fnf px-3.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-display text-xs', 'NOTE EDITOR');
        noteTabBtn.type = 'button';
        noteTabBtn.id = 'tab-studio-note';

        const splashTabBtn = el('button', 'btn-fnf px-3.5 py-1 rounded-lg bg-slate-800 text-slate-200 font-display text-xs', 'SPLASH EDITOR');
        splashTabBtn.type = 'button';
        splashTabBtn.id = 'tab-studio-splash';

        iconTabBtn.insertAdjacentElement('afterend', noteTabBtn);
        noteTabBtn.insertAdjacentElement('afterend', splashTabBtn);
        const noteView = el('div', 'hidden flex-1 min-h-0 grid-cols-1 lg:grid-cols-[395px_minmax(0,1fr)] gap-3 p-2.5 bg-[radial-gradient(circle_at_80%_20%,#0d2238_0%,#070612_75%)] overflow-hidden');
        noteView.id = 'studio-view-note';

        const noteDock = el('aside', 'flex flex-col min-h-0 rounded-2xl border-2 border-[#00f0ff] bg-[#0c1124] shadow-[4px_4px_0_#050712] overflow-hidden');
        const noteHead = el('div', 'p-2.5 bg-[#070b18] border-b-2 border-[#00f0ff]/50 flex items-center justify-between gap-2');
        noteHead.append(
          el('span', 'font-display text-xs text-[#00f0ff]', 'CUSTOM NOTE SKIN'),
          el('span', 'px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/50 text-[10px] text-cyan-200', "FUNKIN' UI")
        );

        const noteScroll = el('div', 'flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-xs');

        const noteLinksCard = el('div', 'space-y-2 rounded-xl border-2 border-[#00f0ff]/40 bg-[#070b18] p-3');
        const loadNoteBtn = el('button', 'btn-fnf w-full py-2 rounded-lg bg-[#00f0ff] hover:bg-cyan-300 text-black font-display text-[11px]', 'LOAD NOTE SPRITESHEET');
        loadNoteBtn.type = 'button';
        loadNoteBtn.id = 'btn-ne-load-sheet';
        const noteStatus = el('div', 'text-[10px] text-slate-400', "Uses Funkin' UI default.xml unless custom URLs are loaded.");
        noteStatus.id = 'ne-status';
        const nePresetWrap = el('label', 'block space-y-1 text-[10px] text-cyan-300 font-bold', 'GitHub GUI Note Preset');
        const nePresetSel = el('select', 'w-full');
        nePresetSel.id = 'ne-preset-select';
        const neDefOpt = el('option', '', 'Default / Custom');
        neDefOpt.value = '';
        nePresetSel.appendChild(neDefOpt);
        nePresetWrap.appendChild(nePresetSel);

        noteLinksCard.append(
          el('div', 'font-display text-[11px] text-[#00f0ff]', 'SPRITE SHEET LINKS (XML + PNG)'),
          nePresetWrap,
          makeInputField('Skin Name', 'ne-skin-name', 'text', 'e.g. Pixel / Custom Arrows'),
          makeInputField('Notes XML URL', 'ne-xml-url', 'text', 'https://.../NOTE_assets.xml'),
          makeInputField('Notes PNG URL', 'ne-png-url', 'text', 'https://.../NOTE_assets.png'),
          loadNoteBtn,
          noteStatus
        );

        const noteScaleCard = el('div', 'space-y-2 rounded-xl border-2 border-purple-500/40 bg-[#070b18] p-3');
        const noteScaleGrid = el('div', 'grid grid-cols-3 gap-2');
        noteScaleGrid.append(
          makeInputField('Scale', 'ne-scale', 'number', '1.0', { step: '0.05', min: '0.2', max: '4' }),
          makeInputField('FPS', 'ne-fps', 'number', '24', { step: '1', min: '1', max: '120' }),
          makeInputField('Hold Overlap', 'ne-hold-overlap', 'number', '4', { step: '1', min: '-40', max: '120' })
        );
        noteScaleCard.append(
          el('div', 'font-display text-[11px] text-purple-300', 'GLOBAL SCALE, FPS & PIXEL MODE'),
          noteScaleGrid,
          makeCheckField('Crisp Pixel Art (No Antialiasing)', 'ne-no-antialias')
        );
        const noteLaneCard = el('div', 'space-y-2 rounded-xl border-2 border-amber-400/40 bg-[#070b18] p-3');
        const noteLaneRow = el('div', 'grid grid-cols-4 gap-1.5');
        LANE_META.forEach(m => {
          const b = el('button', 'ne-lane-btn btn-fnf py-1.5 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]', m.key.toUpperCase());
          b.type = 'button';
          b.dataset.neLane = m.key;
          noteLaneRow.appendChild(b);
        });
        const offGrid = el('div', 'grid grid-cols-3 gap-1.5 items-end');
        const stateLbl = el('label', 'block space-y-1 text-[10px] text-slate-300', 'Offset State');
        const stateSel = el('select', 'w-full');
        stateSel.id = 'ne-offset-state';
        new Array(
          new Array('confirm', 'Confirm'),
          new Array('press', 'Press'),
          new Array('static', 'Static'),
          new Array('note', 'Note'),
          new Array('holdPiece', 'Hold Piece'),
          new Array('holdEnd', 'Hold End')
        ).forEach(pair => {
          const o = el('option', '', pair[1]);
          o.value = pair[0];
          stateSel.appendChild(o);
        });
        stateLbl.appendChild(stateSel);
        offGrid.append(
          stateLbl,
          makeInputField('Offset X', 'ne-off-x', 'number', '0', { step: '1' }),
          makeInputField('Offset Y', 'ne-off-y', 'number', '0', { step: '1' })
        );
        const prefGrid = el('div', 'grid grid-cols-2 gap-1.5');
        prefGrid.append(
          makeInputField('Note Prefix', 'ne-pref-note', 'text', 'purple'),
          makeInputField('Static Prefix', 'ne-pref-static', 'text', 'arrowLEFT'),
          makeInputField('Press Prefix', 'ne-pref-press', 'text', 'left press'),
          makeInputField('Confirm Prefix', 'ne-pref-confirm', 'text', 'left confirm'),
          makeInputField('Hold Piece Prefix', 'ne-pref-hold', 'text', 'purple hold piece'),
          makeInputField('Hold End Prefix', 'ne-pref-end', 'text', 'pruple end hold')
        );
        noteLaneCard.append(el('div', 'font-display text-[11px] text-amber-300', 'LANE PREFIXES & OFFSETS'), noteLaneRow, offGrid, prefGrid);

        const noteJsonCard = el('div', 'space-y-2 rounded-xl border-2 border-emerald-500/40 bg-[#070b18] p-3');
        const noteJsonRow = el('div', 'grid grid-cols-2 gap-2');
        const neExportBtn = el('button', 'btn-fnf py-2 rounded-lg bg-[#00f0ff] text-black font-display text-[10px]', 'EXPORT JSON');
        neExportBtn.type = 'button';
        neExportBtn.id = 'btn-ne-export';
        const neImportBtn = el('button', 'btn-fnf py-2 rounded-lg bg-emerald-400 text-black font-display text-[10px]', 'IMPORT JSON');
        neImportBtn.type = 'button';
        neImportBtn.id = 'btn-ne-import';
        const neImportInp = el('input', 'hidden');
        neImportInp.type = 'file';
        neImportInp.id = 'input-ne-import';
        neImportInp.accept = '.json,application/json';
        const neResetBtn = el('button', 'btn-fnf w-full py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-display text-[10px]', "RESET TO DEFAULT FUNKIN' NOTES");
        neResetBtn.type = 'button';
        neResetBtn.id = 'btn-ne-reset';
        noteJsonRow.append(neExportBtn, neImportBtn, neImportInp);
        noteJsonCard.append(el('div', 'font-display text-[11px] text-emerald-300', 'NOTE SKIN JSON'), noteJsonRow, neResetBtn);

        noteScroll.append(noteLinksCard, noteScaleCard, noteLaneCard, noteJsonCard);
        noteDock.append(noteHead, noteScroll);
        const noteStage = el('div', 'relative flex flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#00f0ff]/75 bg-[#06040c] overflow-hidden');
        const noteHud = el('div', 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#110b22]/95 border-b-2 border-[#2b1e4a]');
        const noteHudLeft = el('div', 'flex items-center gap-2');
        noteHudLeft.append(
          el('span', 'px-2 py-0.5 rounded bg-[#00f0ff] text-black font-display text-[10px]', 'STRUMLINE TEST'),
          el('span', 'text-[11px] text-slate-300', 'PRESS D/F/J/K, ARROWS, OR CLICK RECEPTORS')
        );
        const noteHudRight = el('div', 'flex flex-wrap items-center gap-2 text-[11px]');
        const btnHitMode = el('button', 'btn-fnf px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-bold', 'NOTE HIT (CONFIRM + SPLASH)');
        btnHitMode.type = 'button';
        btnHitMode.id = 'btn-ne-mode-hit';
        const btnEmptyMode = el('button', 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold', 'EMPTY PRESS');
        btnEmptyMode.type = 'button';
        btnEmptyMode.id = 'btn-ne-mode-empty';
        const showNotesChkWrap = makeCheckField('Show Sample Notes & Holds', 'chk-ne-show-notes');
        showNotesChkWrap.querySelector('input').checked = true;
        noteHudRight.append(el('span', 'text-amber-300 font-bold', 'KEY PRESS ACTION:'), btnHitMode, btnEmptyMode, showNotesChkWrap);
        noteHud.append(noteHudLeft, noteHudRight);

        const noteCanvasWrap = el('div', 'relative flex-1 min-h-0 bg-[radial-gradient(circle_at_center,#140e29_0%,#06040c_75%)]');
        const noteCanvas = el('canvas', 'w-full h-full block cursor-pointer');
        noteCanvas.id = 'note-editor-canvas';
        noteCanvasWrap.appendChild(noteCanvas);
        noteStage.append(noteHud, noteCanvasWrap);
        noteView.append(noteDock, noteStage);

        const splashView = el('div', 'hidden flex-1 min-h-0 grid-cols-1 lg:grid-cols-[395px_minmax(0,1fr)] gap-3 p-2.5 bg-[radial-gradient(circle_at_80%_20%,#1b0d2e_0%,#070612_75%)] overflow-hidden');
        splashView.id = 'studio-view-splash';

        const splashDock = el('aside', 'flex flex-col min-h-0 rounded-2xl border-2 border-[#ff2a85] bg-[#0c1124] shadow-[4px_4px_0_#050712] overflow-hidden');
        const splashHead = el('div', 'p-2.5 bg-[#070b18] border-b-2 border-[#ff2a85]/50 flex items-center justify-between gap-2');
        splashHead.append(
          el('span', 'font-display text-xs text-[#ff2a85]', 'CUSTOM NOTE SPLASHES'),
          el('span', 'px-2 py-0.5 rounded bg-pink-950 border border-pink-500/50 text-[10px] text-pink-200', "FUNKIN' UI")
        );

        const splashScroll = el('div', 'flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-xs');

        const splashLinksCard = el('div', 'space-y-2 rounded-xl border-2 border-[#ff2a85]/40 bg-[#070b18] p-3');
        const loadSplashBtn = el('button', 'btn-fnf w-full py-2 rounded-lg bg-[#ff2a85] hover:bg-pink-500 text-white font-display text-[11px]', 'LOAD SPLASH SPRITESHEET');
        loadSplashBtn.type = 'button';
        loadSplashBtn.id = 'btn-se-load-sheet';
        const splashStatus = el('div', 'text-[10px] text-slate-400', "Uses Funkin' UI noteSplashes.xml unless custom URLs are loaded.");
        splashStatus.id = 'se-status';
        const sePresetWrap = el('label', 'block space-y-1 text-[10px] text-pink-300 font-bold', 'GitHub GUI Splash Preset (*splash.json)');
        const sePresetSel = el('select', 'w-full');
        sePresetSel.id = 'se-preset-select';
        const seDefOpt = el('option', '', 'Default / Custom');
        seDefOpt.value = '';
        sePresetSel.appendChild(seDefOpt);
        sePresetWrap.appendChild(sePresetSel);

        splashLinksCard.append(
          el('div', 'font-display text-[11px] text-[#ff2a85]', 'SPLASH SPRITESHEET LINKS (XML + PNG)'),
          sePresetWrap,
          makeInputField('Splash Skin Name', 'se-skin-name', 'text', 'e.g. Pixel Splashes'),
          makeInputField('Splashes XML URL', 'se-xml-url', 'text', 'https://.../noteSplashes.xml'),
          makeInputField('Splashes PNG URL', 'se-png-url', 'text', 'https://.../noteSplashes.png'),
          loadSplashBtn,
          splashStatus
        );
        const splashScaleCard = el('div', 'space-y-2 rounded-xl border-2 border-purple-500/40 bg-[#070b18] p-3');
        const splashScaleGrid = el('div', 'grid grid-cols-3 gap-2');
        splashScaleGrid.append(
          makeInputField('Scale', 'se-scale', 'number', '1.0', { step: '0.05', min: '0.2', max: '4' }),
          makeInputField('Opacity', 'se-alpha', 'number', '0.92', { step: '0.05', min: '0.1', max: '1' }),
          makeInputField('FPS', 'se-fps', 'number', '24', { step: '1', min: '1', max: '120' })
        );
        splashScaleCard.append(
          el('div', 'font-display text-[11px] text-purple-300', 'SPLASH SCALE, OPACITY & FPS'),
          splashScaleGrid,
          makeCheckField('Crisp Pixel Art (No Antialiasing)', 'se-no-antialias')
        );

        const splashLaneCard = el('div', 'space-y-2 rounded-xl border-2 border-cyan-400/40 bg-[#070b18] p-3');
        const splashLaneRow = el('div', 'grid grid-cols-4 gap-1.5');
        LANE_META.forEach(m => {
          const b = el('button', 'se-lane-btn btn-fnf py-1.5 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]', m.key.toUpperCase());
          b.type = 'button';
          b.dataset.seLane = m.key;
          splashLaneRow.appendChild(b);
        });
        const splashOffGrid = el('div', 'grid grid-cols-2 gap-2');
        splashOffGrid.append(
          makeInputField('Offset X', 'se-off-x', 'number', '0', { step: '1' }),
          makeInputField('Offset Y', 'se-off-y', 'number', '0', { step: '1' })
        );
        const burstBtn = el('button', 'btn-fnf w-full py-2 rounded-lg bg-[#00f0ff] hover:bg-cyan-300 text-black font-display text-[11px]', 'BURST ALL 4 SPLASHES');
        burstBtn.type = 'button';
        burstBtn.id = 'btn-se-trigger-all';
        splashLaneCard.append(
          el('div', 'font-display text-[11px] text-cyan-300', 'PER-LANE SPLASH PREFIX & OFFSET'),
          splashLaneRow,
          makeInputField('Splash XML Animation Prefix', 'se-pref-lane', 'text', 'note impact 1 purple'),
          splashOffGrid,
          burstBtn
        );

        const splashJsonCard = el('div', 'space-y-2 rounded-xl border-2 border-emerald-500/40 bg-[#070b18] p-3');
        const splashJsonRow = el('div', 'grid grid-cols-2 gap-2');
        const seExportBtn = el('button', 'btn-fnf py-2 rounded-lg bg-[#00f0ff] text-black font-display text-[10px]', 'EXPORT JSON');
        seExportBtn.type = 'button';
        seExportBtn.id = 'btn-se-export';
        const seImportBtn = el('button', 'btn-fnf py-2 rounded-lg bg-emerald-400 text-black font-display text-[10px]', 'IMPORT JSON');
        seImportBtn.type = 'button';
        seImportBtn.id = 'btn-se-import';
        const seImportInp = el('input', 'hidden');
        seImportInp.type = 'file';
        seImportInp.id = 'input-se-import';
        seImportInp.accept = '.json,application/json';
        const seResetBtn = el('button', 'btn-fnf w-full py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-display text-[10px]', 'RESET TO DEFAULT SPLASHES');
        seResetBtn.type = 'button';
        seResetBtn.id = 'btn-se-reset';
        splashJsonRow.append(seExportBtn, seImportBtn, seImportInp);
        splashJsonCard.append(el('div', 'font-display text-[11px] text-emerald-300', 'SPLASH SKIN JSON'), splashJsonRow, seResetBtn);

        splashScroll.append(splashLinksCard, splashScaleCard, splashLaneCard, splashJsonCard);
        splashDock.append(splashHead, splashScroll);

        const splashStage = el('div', 'relative flex flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#ff2a85]/75 bg-[#06040c] overflow-hidden');
        const splashHud = el('div', 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#110b22]/95 border-b-2 border-[#2b1e4a]');
        const splashHudLeft = el('div', 'flex items-center gap-2');
        splashHudLeft.append(
          el('span', 'px-2 py-0.5 rounded bg-[#ff2a85] text-white font-display text-[10px]', 'SPLASH TEST'),
          el('span', 'text-[11px] text-slate-300', 'PRESS D/F/J/K, ARROWS, OR CLICK RECEPTORS TO TRIGGER SPLASH')
        );
        splashHud.append(splashHudLeft, makeCheckField('Auto-Loop Splashes', 'chk-se-auto-loop'));

        const splashCanvasWrap = el('div', 'relative flex-1 min-h-0 bg-[radial-gradient(circle_at_center,#1d0d2e_0%,#06040c_75%)]');
        const splashCanvas = el('canvas', 'w-full h-full block cursor-pointer');
        splashCanvas.id = 'note-splash-editor-canvas';
        splashCanvasWrap.appendChild(splashCanvas);
        splashStage.append(splashHud, splashCanvasWrap);
        splashView.append(splashDock, splashStage);

        iconView.insertAdjacentElement('afterend', noteView);
        noteView.insertAdjacentElement('afterend', splashView);
        const ALL_STUDIO_TABS = new Array('chart', 'stage', 'char', 'icon', 'note', 'splash');
        window.switchStudioTab = function(tab) {
          if (tab !== 'chart' && tab !== 'stage') {
            if (typeof closeCodenameEventPopover === 'function') closeCodenameEventPopover();
            if (typeof EventSoundController !== 'undefined') EventSoundController.stopAll();
          }
          EditorState.activeTab = tab;
          if (tab === 'chart') {
            EditorState.previewFocusCharacterId = null;
          } else if (tab === 'char' && typeof focusPreviewAndGameplayCameraOnCharacter === 'function') {
            focusPreviewAndGameplayCameraOnCharacter(EditorState.selectedCharTarget || 'opponent');
          }
          if (typeof syncChartCharPreviewVisibility === 'function') syncChartCharPreviewVisibility();

          ALL_STUDIO_TABS.forEach(t => {
            const view = document.getElementById('studio-view-' + t);
            const btn = document.getElementById('tab-studio-' + t);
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

          if (typeof window.syncFunkinStyleEditorUI === 'function') window.syncFunkinStyleEditorUI();
          const cornerLbl = document.getElementById('fnf-vslice-status-readout');
          if (cornerLbl) {
            const titles = {
              stage: 'W-Slice | Stage Editor',
              char: 'W-Slice | Character Editor',
              chart: 'W-Slice | Chart Editor',
              icon: 'W-Slice | Icon Editor',
              note: 'W-Slice | Note Editor',
              splash: 'W-Slice | Note Splash Editor'
            };
            cornerLbl.textContent = titles[tab] || 'W-Slice | Chart Editor';
          }

          if (tab === 'chart' && typeof syncStrumLineControls === 'function') syncStrumLineControls();
          else if (tab === 'stage') { ensureSongStageInitialized(); renderStageLayerList(); syncStagePropPanel(); }
          else if (tab === 'char') { ensureSongCharactersInitialized(); syncSpriteSheetControls(); renderCharLayerList(); syncCharPropPanel(); }
          else if (tab === 'icon') syncIconEditor();
          else if (tab === 'note') syncNoteEditorUI();
          else if (tab === 'splash') syncSplashEditorUI();
        };

        async function populateGuiSkinPresetDropdowns(forceReload = false) {
          if (typeof FunkinNoteSprites === 'undefined' || typeof FunkinNoteSprites.loadGuiSkinCatalog !== 'function') return;
          if (forceReload) {
            FunkinNoteSprites.guiJsonCatalog = null;
            FunkinNoteSprites.guiJsonPromise = null;
          }
          const catalog = await FunkinNoteSprites.loadGuiSkinCatalog();
          const noteEntries = catalog.filter(e => e.kind === 'note');
          const splashEntries = catalog.filter(e => e.kind === 'splash');

          const fillSelect = (sel, entries, currentName) => {
            if (!sel) return;
            const prev = sel.value;
            sel.replaceChildren();
            const defOpt = el('option', '', 'Default / Custom');
            defOpt.value = '';
            sel.appendChild(defOpt);
            entries.forEach(entry => {
              const opt = el('option', '', entry.name);
              opt.value = entry.url;
              opt.dataset.skinName = entry.name;
              sel.appendChild(opt);
            });
            const matchByName = currentName
              ? entries.find(e => e.name.toLowerCase() === currentName.toLowerCase())
              : null;
            sel.value = matchByName ? matchByName.url : (Array.from(sel.options).some(o => o.value === prev) ? prev : '');
          };

          fillSelect(nePresetSel, noteEntries, AppState.activeSong?.customNoteSkin?.name || AppState.activeSong?.noteSkin || '');
          fillSelect(sePresetSel, splashEntries, AppState.activeSong?.customSplashSkin?.name || AppState.activeSong?.splashSkin || '');
        }

        nePresetSel.addEventListener('change', async () => {
          const url = nePresetSel.value;
          if (!url) {
            neResetBtn.click();
            return;
          }
          const opt = nePresetSel.options[nePresetSel.selectedIndex];
          const skinName = opt?.dataset?.skinName || opt?.textContent || 'Custom Note Skin';
          try {
            noteStatus.textContent = 'Fetching ' + skinName + '.json...';
            const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const parsed = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
            AppState.activeSong.customNoteSkin = { ...createDefaultNoteSkin(), ...parsed, name: parsed.name || skinName };
            AppState.activeSong.noteSkin = skinName;
            syncNoteEditorUI();
            await loadNoteBtn.click();

            // Auto-pair matching [noteNameHere]splash.json if present in gui/
            const catalog = await FunkinNoteSprites.loadGuiSkinCatalog();
            const pairedSplash = catalog.find(e => e.kind === 'splash' && e.baseName.toLowerCase() === skinName.toLowerCase());
            if (pairedSplash) {
              const spRes = await fetch(`${pairedSplash.url}${pairedSplash.url.includes('?') ? '&' : '?'}_t=${Date.now()}`, { cache: 'no-store' });
              if (spRes.ok) {
                const spParsed = JSON.parse((await spRes.text()).replace(/^\uFEFF/, ''));
                AppState.activeSong.customSplashSkin = { ...createDefaultSplashSkin(), ...spParsed, name: spParsed.name || pairedSplash.name };
                AppState.activeSong.splashSkin = pairedSplash.name;
                if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.customSplashCache.clear();
                showToast(`Loaded "${skinName}" + paired "${pairedSplash.name}"!`, '#26ff6b');
              }
            }
          } catch (err) {
            noteStatus.textContent = 'Error: ' + err.message;
            showToast('Could not load preset: ' + err.message, '#ff3355');
          }
        });

        sePresetSel.addEventListener('change', async () => {
          const url = sePresetSel.value;
          if (!url) {
            seResetBtn.click();
            return;
          }
          const opt = sePresetSel.options[sePresetSel.selectedIndex];
          const skinName = opt?.dataset?.skinName || opt?.textContent || 'Custom Note Splash';
          try {
            splashStatus.textContent = 'Fetching ' + skinName + '.json...';
            const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const parsed = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
            AppState.activeSong.customSplashSkin = { ...createDefaultSplashSkin(), ...parsed, name: parsed.name || skinName };
            AppState.activeSong.splashSkin = skinName;
            syncSplashEditorUI();
            await loadSplashBtn.click();
          } catch (err) {
            splashStatus.textContent = 'Error: ' + err.message;
            showToast('Could not load splash preset: ' + err.message, '#ff3355');
          }
        });

        noteTabBtn.addEventListener('click', () => {
          SoundEngine.playEditorSFX('scroll');
          window.switchStudioTab('note');
          populateGuiSkinPresetDropdowns(true);
        });
        splashTabBtn.addEventListener('click', () => {
          SoundEngine.playEditorSFX('scroll');
          window.switchStudioTab('splash');
          populateGuiSkinPresetDropdowns(true);
        });
        populateGuiSkinPresetDropdowns(false);

        function syncNoteEditorUI() {
          const skin = ensureSongNoteSkin();
          if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.ensureLoaded();
          document.getElementById('ne-skin-name').value = skin.name || '';
          document.getElementById('ne-xml-url').value = skin.xmlUrl || '';
          document.getElementById('ne-png-url').value = skin.pngUrl || '';
          document.getElementById('ne-scale').value = skin.scale ?? 1;
          document.getElementById('ne-fps').value = skin.fps ?? 24;
          document.getElementById('ne-hold-overlap').value = skin.holdOverlap ?? 4;
          document.getElementById('ne-no-antialias').checked = Boolean(skin.noAntialias);

          const lane = NoteTestState.selectedLane;
          const state = document.getElementById('ne-offset-state').value || 'confirm';
          document.querySelectorAll('.ne-lane-btn').forEach(btn => {
            const active = btn.dataset.neLane === lane;
            const meta = LANE_META.find(m => m.key === btn.dataset.neLane);
            btn.style.backgroundColor = active ? (meta ? meta.color : '#00f0ff') : '';
            btn.className = active
              ? 'ne-lane-btn btn-fnf py-1.5 rounded-lg text-black font-display text-[10px]'
              : 'ne-lane-btn btn-fnf py-1.5 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]';
          });

          const off = (skin.offsets && skin.offsets[state] && skin.offsets[state][lane]) || new Array(0, 0);
          document.getElementById('ne-off-x').value = off[0] || 0;
          document.getElementById('ne-off-y').value = off[1] || 0;
          document.getElementById('ne-pref-note').value = (skin.prefixes && skin.prefixes.note && skin.prefixes.note[lane]) || '';
          document.getElementById('ne-pref-static').value = (skin.prefixes && skin.prefixes.static && skin.prefixes.static[lane]) || '';
          document.getElementById('ne-pref-press').value = (skin.prefixes && skin.prefixes.press && skin.prefixes.press[lane]) || '';
          document.getElementById('ne-pref-confirm').value = (skin.prefixes && skin.prefixes.confirm && skin.prefixes.confirm[lane]) || '';
          document.getElementById('ne-pref-hold').value = (skin.prefixes && skin.prefixes.holdPiece && skin.prefixes.holdPiece[lane]) || '';
          document.getElementById('ne-pref-end').value = (skin.prefixes && skin.prefixes.holdEnd && skin.prefixes.holdEnd[lane]) || '';
        }
        document.querySelectorAll('.ne-lane-btn').forEach(btn => {
          btn.addEventListener('click', () => { NoteTestState.selectedLane = btn.dataset.neLane; syncNoteEditorUI(); });
        });
        document.getElementById('ne-offset-state').addEventListener('change', syncNoteEditorUI);

        new Array('ne-off-x', 'ne-off-y').forEach((id, axis) => {
          document.getElementById(id).addEventListener('input', e => {
            const skin = ensureSongNoteSkin();
            const state = document.getElementById('ne-offset-state').value || 'confirm';
            const lane = NoteTestState.selectedLane;
            if (!skin.offsets) skin.offsets = {};
            if (!skin.offsets[state]) skin.offsets[state] = zeroOffsets();
            if (!Array.isArray(skin.offsets[state][lane])) skin.offsets[state][lane] = new Array(0, 0);
            skin.offsets[state][lane][axis] = Number(e.target.value) || 0;
            updateStudioCustomBadge();
            scheduleStudioDraftSave();
          });
        });

        new Array(
          new Array('ne-pref-note', 'note'), new Array('ne-pref-static', 'static'), new Array('ne-pref-press', 'press'),
          new Array('ne-pref-confirm', 'confirm'), new Array('ne-pref-hold', 'holdPiece'), new Array('ne-pref-end', 'holdEnd')
        ).forEach(pair => {
          document.getElementById(pair[0]).addEventListener('input', e => {
            const skin = ensureSongNoteSkin();
            if (!skin.prefixes) skin.prefixes = {};
            if (!skin.prefixes[pair[1]]) skin.prefixes[pair[1]] = {};
            skin.prefixes[pair[1]][NoteTestState.selectedLane] = e.target.value;
            updateStudioCustomBadge();
            scheduleStudioDraftSave();
          });
        });

        document.getElementById('ne-skin-name').addEventListener('input', e => { ensureSongNoteSkin().name = e.target.value; updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('ne-scale').addEventListener('input', e => { ensureSongNoteSkin().scale = Math.max(0.2, Number(e.target.value) || 1); updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('ne-fps').addEventListener('input', e => { ensureSongNoteSkin().fps = Math.max(1, Number(e.target.value) || 24); updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('ne-hold-overlap').addEventListener('input', e => { ensureSongNoteSkin().holdOverlap = Number(e.target.value) || 0; updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('ne-no-antialias').addEventListener('change', e => { ensureSongNoteSkin().noAntialias = e.target.checked; updateStudioCustomBadge(); scheduleStudioDraftSave(); });

        loadNoteBtn.addEventListener('click', async () => {
          const skin = ensureSongNoteSkin();
          try {
            noteStatus.textContent = 'Loading Note XML & PNG...';
            const { atlas, xmlUrl, pngUrl } = await loadSparrowSkinFromUrls(
              document.getElementById('ne-xml-url').value,
              document.getElementById('ne-png-url').value
            );
            skin.xmlUrl = xmlUrl;
            skin.pngUrl = pngUrl;
            NoteTestState.loadedNoteAtlas = atlas;
            NoteTestState.loadedNotePng = pngUrl;
            if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.customNoteCache.clear();
            noteStatus.textContent = 'Loaded ' + Object.keys(atlas.animations).length + ' animations!';
            updateStudioCustomBadge();
            showToast('Custom Note Spritesheet loaded!', '#26ff6b');
            scheduleStudioDraftSave();
          } catch (err) {
            noteStatus.textContent = 'Error: ' + err.message;
            showToast('Note sheet error: ' + err.message, '#ff3355');
          }
        });

        btnHitMode.addEventListener('click', () => {
          NoteTestState.pressBehavior = 'hit';
          btnHitMode.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-bold';
          btnEmptyMode.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold';
        });
        btnEmptyMode.addEventListener('click', () => {
          NoteTestState.pressBehavior = 'empty';
          btnEmptyMode.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-amber-400 text-black font-bold';
          btnHitMode.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold';
        });
        document.getElementById('chk-ne-show-notes').addEventListener('change', e => { NoteTestState.showFallingNotes = e.target.checked; });

        neExportBtn.addEventListener('click', () => {
          const skin = ensureSongNoteSkin();
          const blob = new Blob([JSON.stringify(skin, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = (skin.name || 'custom_notes').replace(/[^a-z0-9_-]/gi, '_').toLowerCase() + '.json';
          a.click();
          URL.revokeObjectURL(url);
          showToast('Exported Note Skin JSON!', '#00f0ff');
        });

        neImportBtn.addEventListener('click', () => neImportInp.click());
        neImportInp.addEventListener('change', async () => {
          const file = neImportInp.files[0];
          neImportInp.value = '';
          if (!file) return;
          try {
            const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
            if (!parsed || typeof parsed !== 'object' || !parsed.xmlUrl || !parsed.pngUrl) {
              throw new Error('JSON must include xmlUrl and pngUrl.');
            }
            AppState.activeSong.customNoteSkin = { ...createDefaultNoteSkin(), ...parsed };
            syncNoteEditorUI();
            loadNoteBtn.click();
          } catch (err) {
            showToast('Import failed: ' + err.message, '#ff3355');
          }
        });

        neResetBtn.addEventListener('click', () => {
          delete AppState.activeSong.customNoteSkin;
          NoteTestState.loadedNoteAtlas = null;
          if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.customNoteCache.clear();
          syncNoteEditorUI();
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
          showToast('Reset Note Skin to default.', '#00f0ff');
        });
        function syncSplashEditorUI() {
          const skin = ensureSongSplashSkin();
          if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.ensureLoaded();
          document.getElementById('se-skin-name').value = skin.name || '';
          document.getElementById('se-xml-url').value = skin.xmlUrl || '';
          document.getElementById('se-png-url').value = skin.pngUrl || '';
          document.getElementById('se-scale').value = skin.scale ?? 1;
          document.getElementById('se-alpha').value = skin.alpha ?? 0.92;
          document.getElementById('se-fps').value = skin.fps ?? 24;
          document.getElementById('se-no-antialias').checked = Boolean(skin.noAntialias);

          const lane = SplashTestState.selectedLane;
          document.querySelectorAll('.se-lane-btn').forEach(btn => {
            const active = btn.dataset.seLane === lane;
            const meta = LANE_META.find(m => m.key === btn.dataset.seLane);
            btn.style.backgroundColor = active ? (meta ? meta.color : '#ff2a85') : '';
            btn.className = active
              ? 'se-lane-btn btn-fnf py-1.5 rounded-lg text-black font-display text-[10px]'
              : 'se-lane-btn btn-fnf py-1.5 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]';
          });

          document.getElementById('se-pref-lane').value = (skin.prefixes && skin.prefixes[lane]) || '';
          const off = (skin.offsets && skin.offsets[lane]) || new Array(0, 0);
          document.getElementById('se-off-x').value = off[0] || 0;
          document.getElementById('se-off-y').value = off[1] || 0;
        }

        document.querySelectorAll('.se-lane-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            SplashTestState.selectedLane = btn.dataset.seLane;
            syncSplashEditorUI();
            const idx = LANE_META.findIndex(m => m.key === SplashTestState.selectedLane);
            if (idx >= 0) triggerSplashTest(idx);
          });
        });

        new Array('se-off-x', 'se-off-y').forEach((id, axis) => {
          document.getElementById(id).addEventListener('input', e => {
            const skin = ensureSongSplashSkin();
            const lane = SplashTestState.selectedLane;
            if (!skin.offsets) skin.offsets = zeroOffsets();
            if (!Array.isArray(skin.offsets[lane])) skin.offsets[lane] = new Array(0, 0);
            skin.offsets[lane][axis] = Number(e.target.value) || 0;
            updateStudioCustomBadge();
            scheduleStudioDraftSave();
          });
        });

        document.getElementById('se-pref-lane').addEventListener('input', e => {
          const skin = ensureSongSplashSkin();
          if (!skin.prefixes) skin.prefixes = {};
          skin.prefixes[SplashTestState.selectedLane] = e.target.value;
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
        });

        document.getElementById('se-skin-name').addEventListener('input', e => { ensureSongSplashSkin().name = e.target.value; updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('se-scale').addEventListener('input', e => { ensureSongSplashSkin().scale = Math.max(0.2, Number(e.target.value) || 1); updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('se-alpha').addEventListener('input', e => { ensureSongSplashSkin().alpha = Math.max(0.1, Math.min(1, Number(e.target.value) || 0.92)); updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('se-fps').addEventListener('input', e => { ensureSongSplashSkin().fps = Math.max(1, Number(e.target.value) || 24); updateStudioCustomBadge(); scheduleStudioDraftSave(); });
        document.getElementById('se-no-antialias').addEventListener('change', e => { ensureSongSplashSkin().noAntialias = e.target.checked; updateStudioCustomBadge(); scheduleStudioDraftSave(); });

        loadSplashBtn.addEventListener('click', async () => {
          const skin = ensureSongSplashSkin();
          try {
            splashStatus.textContent = 'Loading Splash XML & PNG...';
            const { atlas, xmlUrl, pngUrl } = await loadSparrowSkinFromUrls(
              document.getElementById('se-xml-url').value,
              document.getElementById('se-png-url').value
            );
            skin.xmlUrl = xmlUrl;
            skin.pngUrl = pngUrl;
            SplashTestState.loadedSplashAtlas = atlas;
            SplashTestState.loadedSplashPng = pngUrl;
            if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.customSplashCache.clear();
            splashStatus.textContent = 'Loaded ' + Object.keys(atlas.animations).length + ' splash animations!';
            updateStudioCustomBadge();
            showToast('Custom Note Splash Spritesheet loaded!', '#26ff6b');
            FOUR_LANES.forEach(i => triggerSplashTest(i));
            scheduleStudioDraftSave();
          } catch (err) {
            splashStatus.textContent = 'Error: ' + err.message;
            showToast('Splash sheet error: ' + err.message, '#ff3355');
          }
        });

        burstBtn.addEventListener('click', () => FOUR_LANES.forEach(i => triggerSplashTest(i)));
        document.getElementById('chk-se-auto-loop').addEventListener('change', e => { SplashTestState.autoLoop = e.target.checked; });

        seExportBtn.addEventListener('click', () => {
          const skin = ensureSongSplashSkin();
          const blob = new Blob([JSON.stringify(skin, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = (skin.name || 'custom_splashes').replace(/[^a-z0-9_-]/gi, '_').toLowerCase() + '.json';
          a.click();
          URL.revokeObjectURL(url);
          showToast('Exported Splash Skin JSON!', '#ff2a85');
        });

        seImportBtn.addEventListener('click', () => seImportInp.click());
        seImportInp.addEventListener('change', async () => {
          const file = seImportInp.files[0];
          seImportInp.value = '';
          if (!file) return;
          try {
            const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
            if (!parsed || typeof parsed !== 'object' || !parsed.xmlUrl || !parsed.pngUrl) {
              throw new Error('JSON must include xmlUrl and pngUrl.');
            }
            AppState.activeSong.customSplashSkin = { ...createDefaultSplashSkin(), ...parsed };
            syncSplashEditorUI();
            loadSplashBtn.click();
          } catch (err) {
            showToast('Import failed: ' + err.message, '#ff3355');
          }
        });

        seResetBtn.addEventListener('click', () => {
          delete AppState.activeSong.customSplashSkin;
          SplashTestState.loadedSplashAtlas = null;
          if (typeof FunkinNoteSprites !== 'undefined') FunkinNoteSprites.customSplashCache.clear();
          syncSplashEditorUI();
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
          showToast('Reset Splash Skin to default.', '#ff2a85');
        });
        function getStrumGeometry(canvas) {
          const w = canvas.width;
          const h = canvas.height;
          const laneGap = Math.min(130, w * 0.16);
          const arrowSize = laneGap * 0.88;
          return { w, h, laneGap, arrowSize, centerX: w * 0.5, receptorY: h * 0.25 };
        }

        function bindStrumCanvasClicks(canvas, onDown, onUp) {
          canvas.addEventListener('pointerdown', e => {
            const rect = canvas.getBoundingClientRect();
            const px = (e.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
            const { laneGap, centerX } = getStrumGeometry(canvas);
            for (let lane = 0; lane < 4; lane++) {
              if (Math.abs(px - (centerX + (lane - 1.5) * laneGap)) <= laneGap * 0.5) {
                onDown(lane);
                break;
              }
            }
          });
          window.addEventListener('pointerup', () => { if (onUp) FOUR_LANES.forEach(onUp); });
        }

        bindStrumCanvasClicks(noteCanvas, lane => triggerTestLane(lane), lane => releaseTestLane(lane));
        bindStrumCanvasClicks(splashCanvas, lane => triggerSplashTest(lane), null);

        const KEY_MAP = { KeyD: 0, ArrowLeft: 0, KeyF: 1, ArrowDown: 1, KeyJ: 2, ArrowUp: 2, KeyK: 3, ArrowRight: 3 };
        window.addEventListener('keydown', e => {
          if (AppState.screen !== 'editor' || e.repeat) return;
          if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
          if (EditorState.activeTab !== 'note' && EditorState.activeTab !== 'splash') return;
          const lane = KEY_MAP[e.code];
          if (lane === undefined) return;
          e.preventDefault();
          if (EditorState.activeTab === 'note') triggerTestLane(lane);
          else triggerSplashTest(lane);
        });
        window.addEventListener('keyup', e => {
          if (AppState.screen !== 'editor' || EditorState.activeTab !== 'note') return;
          const lane = KEY_MAP[e.code];
          if (lane !== undefined) releaseTestLane(lane);
        });

        function renderNoteAndSplashLoop(now) {
          if (AppState.screen === 'editor' && EditorState.activeTab === 'note') {
            const dt = Math.min(0.05, Math.max(0, (now - NoteTestState.lastTime) / 1000));
            NoteTestState.lastTime = now;
            if (noteCanvas.width !== noteCanvas.parentElement.clientWidth || noteCanvas.height !== noteCanvas.parentElement.clientHeight) {
              noteCanvas.width = noteCanvas.parentElement.clientWidth;
              noteCanvas.height = noteCanvas.parentElement.clientHeight;
            }
            const ctx = noteCanvas.getContext('2d');
            const { w, h, laneGap, arrowSize, centerX, receptorY } = getStrumGeometry(noteCanvas);
            ctx.clearRect(0, 0, w, h);

            const bgW = laneGap * 4.4;
            ctx.fillStyle = 'rgba(10, 8, 22, 0.72)';
            ctx.fillRect(centerX - bgW / 2, 0, bgW, h);
            ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
            ctx.lineWidth = 2;
            ctx.strokeRect(centerX - bgW / 2, 0, bgW, h);

            const skin = ensureSongNoteSkin();
            const skinOverride = NoteTestState.loadedNoteAtlas
              ? { ...skin, atlas: NoteTestState.loadedNoteAtlas, resolvedPngUrl: NoteTestState.loadedNotePng }
              : (typeof FunkinNoteSprites !== 'undefined' ? FunkinNoteSprites.getActiveNoteSkin() : null);
            const splashOverride = typeof FunkinNoteSprites !== 'undefined' ? FunkinNoteSprites.getActiveSplashSkin() : null;

            for (let lane = 0; lane < 4; lane++) {
              const cx = centerX + (lane - 1.5) * laneGap;
              if (NoteTestState.laneTimers[lane] > 0) {
                NoteTestState.laneTimers[lane] = Math.max(0, NoteTestState.laneTimers[lane] - dt);
                NoteTestState.laneElapsed[lane] += dt;
                if (NoteTestState.laneTimers[lane] <= 0) {
                  NoteTestState.laneStates[lane] = NoteTestState.heldLanes[lane] ? 'press' : 'static';
                  NoteTestState.laneElapsed[lane] = 0;
                }
              } else if (NoteTestState.laneStates[lane] === 'press') {
                NoteTestState.laneElapsed[lane] += dt;
              }
              const state = NoteTestState.laneStates[lane];
              if (!FunkinNoteSprites.drawNoteOrReceptor(ctx, cx, receptorY, arrowSize, lane, 1.0, true, state, NoteTestState.laneElapsed[lane], skinOverride)) {
                drawArrowShape(ctx, cx, receptorY, arrowSize, lane, state === 'static' ? 'rgba(20,16,38,0.8)' : LANE_COLORS[lane], '#ffffff', 1);
              }
              if (NoteTestState.showFallingNotes) {
                const sampleY = receptorY + laneGap * 1.45;
                const holdY = sampleY + laneGap * 1.15;
                const endY = holdY + laneGap * 1.5;
                FunkinNoteSprites.drawHoldTrail(ctx, cx, holdY, endY, arrowSize, lane, 1.0, false, skinOverride);
                FunkinNoteSprites.drawNoteOrReceptor(ctx, cx, sampleY, arrowSize, lane, 1.0, false, 'static', 0, skinOverride);
                FunkinNoteSprites.drawNoteOrReceptor(ctx, cx, holdY, arrowSize, lane, 1.0, false, 'static', 0, skinOverride);
              }
            }

            for (let i = NoteTestState.splashes.length - 1; i >= 0; i--) {
              const sp = NoteTestState.splashes[i];
              sp.timer -= dt;
              if (sp.timer <= 0) { NoteTestState.splashes.splice(i, 1); continue; }
              const sx = centerX + (sp.lane - 1.5) * laneGap;
              const prog = Math.min(1, Math.max(0, 1 - sp.timer / sp.duration));
              if (!FunkinNoteSprites.drawSplash(ctx, sx, receptorY, arrowSize, sp.lane, prog, sp.variant, splashOverride)) {
                drawNoteSplashEffect(ctx, sx, receptorY, arrowSize, sp.lane, prog, sp.variant, 0);
              }
            }
          }

          if (AppState.screen === 'editor' && EditorState.activeTab === 'splash') {
            const dt = Math.min(0.05, Math.max(0, (now - SplashTestState.lastTime) / 1000));
            SplashTestState.lastTime = now;
            if (splashCanvas.width !== splashCanvas.parentElement.clientWidth || splashCanvas.height !== splashCanvas.parentElement.clientHeight) {
              splashCanvas.width = splashCanvas.parentElement.clientWidth;
              splashCanvas.height = splashCanvas.parentElement.clientHeight;
            }
            const ctx = splashCanvas.getContext('2d');
            const { w, h, laneGap, arrowSize, centerX } = getStrumGeometry(splashCanvas);
            const receptorY = h * 0.48;
            ctx.clearRect(0, 0, w, h);

            if (SplashTestState.autoLoop) {
              SplashTestState.loopTimer -= dt;
              if (SplashTestState.loopTimer <= 0) {
                SplashTestState.loopTimer = 0.55;
                FOUR_LANES.forEach(i => triggerSplashTest(i));
              }
            }

            const noteOverride = typeof FunkinNoteSprites !== 'undefined' ? FunkinNoteSprites.getActiveNoteSkin() : null;
            const splashSkin = ensureSongSplashSkin();
            const splashOverride = SplashTestState.loadedSplashAtlas
              ? { ...splashSkin, atlas: SplashTestState.loadedSplashAtlas, resolvedPngUrl: SplashTestState.loadedSplashPng }
              : (typeof FunkinNoteSprites !== 'undefined' ? FunkinNoteSprites.getActiveSplashSkin() : null);

            const laneKeys = ['left', 'down', 'up', 'right'];
            const splashScaleMult = Number(splashSkin?.scale) > 0 ? Number(splashSkin.scale) : 1.0;
            const splashSpriteScale = (arrowSize / 156) * 1.15 * splashScaleMult;

            for (let lane = 0; lane < 4; lane++) {
              const cx = centerX + (lane - 1.5) * laneGap;
              if (!FunkinNoteSprites.drawNoteOrReceptor(ctx, cx, receptorY, arrowSize, lane, 0.85, true, 'static', 0, noteOverride)) {
                drawArrowShape(ctx, cx, receptorY, arrowSize, lane, 'rgba(20,16,38,0.8)', '#ffffff', 0.85);
              }

              // Cyan center dot + crosshair on the receptor note
              ctx.save();
              ctx.strokeStyle = 'rgba(0, 240, 255, 0.65)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(cx - 10, receptorY);
              ctx.lineTo(cx + 10, receptorY);
              ctx.moveTo(cx, receptorY - 10);
              ctx.lineTo(cx, receptorY + 10);
              ctx.stroke();

              ctx.fillStyle = '#00f0ff';
              ctx.strokeStyle = '#000000';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(cx, receptorY, 4, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }

            for (let i = SplashTestState.splashes.length - 1; i >= 0; i--) {
              const sp = SplashTestState.splashes[i];
              sp.timer -= dt;
              if (sp.timer <= 0) { SplashTestState.splashes.splice(i, 1); continue; }
              const sx = centerX + (sp.lane - 1.5) * laneGap;
              const prog = Math.min(1, Math.max(0, 1 - sp.timer / sp.duration));
              if (!FunkinNoteSprites.drawSplash(ctx, sx, receptorY, arrowSize, sp.lane, prog, sp.variant, splashOverride)) {
                drawNoteSplashEffect(ctx, sx, receptorY, arrowSize, sp.lane, prog, sp.variant, 0);
              }

              // Bright pink/yellow dot showing the splash's shifted center point
              const laneKey = laneKeys[sp.lane % 4];
              const customOff = splashSkin?.offsets?.[laneKey];
              const offX = Array.isArray(customOff) ? (Number(customOff[0]) || 0) : 0;
              const offY = Array.isArray(customOff) ? (Number(customOff[1]) || 0) : 0;
              const dotX = sx + offX * splashSpriteScale;
              const dotY = receptorY + offY * splashSpriteScale;

              ctx.save();
              ctx.fillStyle = '#ff2a85';
              ctx.strokeStyle = '#ffe600';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }

          requestAnimationFrame(renderNoteAndSplashLoop);
        }
        requestAnimationFrame(renderNoteAndSplashLoop);
      }

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupStudioTabsAndViews);
      else setupStudioTabsAndViews();

    })();
    const iconCanvas = document.getElementById('icon-editor-canvas');
    const iconContext = iconCanvas.getContext('2d');
    const iconGhostCanvas = document.getElementById('icon-ghost-canvas');
    const iconGhostContext = iconGhostCanvas.getContext('2d');
    let iconDrawing = null;
    let iconCanvasLoading = false;
    let iconEditorVersion = 0;
    let iconGhostSource = null;

    function setSongHealthIcon(song, side, icon) {
      if (!song.customCharacters) song.customCharacters = {};
      if (!song.customCharacters.characterIcons) song.customCharacters.characterIcons = {};
      song.customCharacters.characterIcons[side] = icon;
      if (song.healthIcons) {
        delete song.healthIcons[side];
        if (!Object.keys(song.healthIcons).length) song.healthIcons = null;
      }
      updateStudioCustomBadge();
    }

    function syncIconTargetOptions() {
      const select = document.getElementById('icon-target');
      if (!select) return;
      const current = select.value || 'opponent';
      const lines = getSongStrumLines(AppState.activeSong);
      select.replaceChildren();
      lines.forEach((line, index) => {
        const option = document.createElement('option');
        const characterName = line.characterName || line.preset ||
          (line.id === 'opponent' ? AppState.activeSong.opponent : line.id === 'player' ? 'Boyfriend' : 'Character');
        option.value = line.id;
        option.textContent = `${getStrumLineDisplayName(line, index)} — ${characterName}`;
        select.appendChild(option);
      });
      select.value = lines.some(line => line.id === current) ? current : lines[0].id;
    }

    function renderIconPreview() {
      const canvas = document.getElementById('icon-preview-canvas');
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const target = document.getElementById('icon-target').value;
      const losing = document.getElementById('icon-variant').value === 'losing';
      if (target === 'opponent' || target === 'player') {
        drawHealthBar(ctx, AppState.activeSong, {
          x: (canvas.width - 520) / 2, y: (canvas.height - 18) / 2, width: 520, height: 18,
          hudScale: 1, health: 50, iconPulse: 1,
          opponentLosing: target === 'opponent' && losing, playerLosing: target === 'player' && losing
        });
        if (isGifHealthIcon(getHealthIcon(AppState.activeSong, 'player').image) ||
            isGifHealthIcon(getHealthIcon(AppState.activeSong, 'opponent').image)) scheduleIconPreviewAnimation();
      } else {
        drawHealthBarIcon(ctx, canvas.width / 2, canvas.height / 2, 1.5, target, AppState.activeSong, losing);
        if (isGifHealthIcon(getHealthIcon(AppState.activeSong, target).image)) scheduleIconPreviewAnimation();
      }
    }

    let iconPreviewAnimationFrame = 0;
    function scheduleIconPreviewAnimation() {
      if (iconPreviewAnimationFrame) return;
      iconPreviewAnimationFrame = requestAnimationFrame(() => {
        iconPreviewAnimationFrame = 0;
        if (AppState.screen === 'editor' && EditorState.activeTab === 'icon') renderIconPreview();
      });
    }

    function syncIconPositionControls() {
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(AppState.activeSong, side);
      const variant = document.getElementById('icon-variant').value;
      const scale = icon.scale ?? 1;
      document.getElementById('icon-global-scale').value = scale;
      document.getElementById('icon-global-scale-val').textContent = `${scale.toFixed(2)}x`;
      ['x', 'y'].forEach(axis => {
        const offset = icon[axis === 'x' ? 'offsetX' : 'offsetY'] ?? 0;
        document.getElementById(`icon-global-offset-${axis}`).value = offset;
        document.getElementById(`icon-global-offset-${axis}-val`).textContent = `${offset} px`;
      });
      ['x', 'y'].forEach(axis => {
        const offset = icon.variantOffsets?.[variant]?.[axis] ?? 0;
        document.getElementById(`icon-variant-offset-${axis}`).value = offset;
        document.getElementById(`icon-variant-offset-${axis}-val`).textContent = `${offset} px`;
      });
    }

    let iconPositionEditInProgress = false;
    [['icon-global-scale', 'scale'], ['icon-global-offset-x', 'offsetX'],
      ['icon-global-offset-y', 'offsetY']].forEach(([id, property]) => {
      const input = document.getElementById(id);
      input.addEventListener('input', e => {
        const song = AppState.activeSong;
        const side = document.getElementById('icon-target').value;
        if (!iconPositionEditInProgress) {
          recordStudioHistory();
          iconPositionEditInProgress = true;
        }
        setSongHealthIcon(song, side, { ...getHealthIcon(song, side), [property]: Number(e.target.value) });
        syncIconCanvasOffsets();
        syncIconPositionControls();
        renderIconPreview();
      });
      input.addEventListener('change', () => { iconPositionEditInProgress = false; });
      input.addEventListener('blur', () => { iconPositionEditInProgress = false; });
    });
    [['icon-variant-offset-x', 'x'], ['icon-variant-offset-y', 'y']].forEach(([id, axis]) => {
      const input = document.getElementById(id);
      input.addEventListener('input', e => {
        const song = AppState.activeSong;
        const side = document.getElementById('icon-target').value;
        const variant = document.getElementById('icon-variant').value;
        if (!iconPositionEditInProgress) {
          recordStudioHistory();
          iconPositionEditInProgress = true;
        }
        const icon = getHealthIcon(song, side);
        setSongHealthIcon(song, side, {
          ...icon,
          variantOffsets: {
            ...icon.variantOffsets,
            [variant]: { ...icon.variantOffsets?.[variant], [axis]: Number(e.target.value) }
          }
        });
        syncIconCanvasOffsets();
        syncIconPositionControls();
        renderIconPreview();
      });
      input.addEventListener('change', () => { iconPositionEditInProgress = false; });
      input.addEventListener('blur', () => { iconPositionEditInProgress = false; });
    });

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

    function syncIconCanvasOffsets() {
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(AppState.activeSong, side);
      const variant = document.getElementById('icon-variant').value;
      const scale = Number.isFinite(icon.scale) && icon.scale >= 0.5 && icon.scale <= 2 ? icon.scale : 1;
      const pixelsPerGamePixel = iconCanvas.width / (50 * scale);
      const transformForVariant = variantName => {
        const offsets = icon.variantOffsets?.[variantName];
        const x = Number.isFinite(offsets?.x) && Math.abs(offsets.x) <= 100 ? offsets.x : 0;
        const y = Number.isFinite(offsets?.y) && Math.abs(offsets.y) <= 100 ? offsets.y : 0;
        return `translate(${x * pixelsPerGamePixel}px, ${y * pixelsPerGamePixel}px)`;
      };
      iconCanvas.style.transform = transformForVariant(variant);
      iconGhostCanvas.style.transform = transformForVariant(variant === 'losing' ? 'neutral' : 'losing');
    }

        let iconMetaEditInProgress = false;
    function ensureIconOrganizationAndJsonControls() {
      const presetSel = document.getElementById('icon-preset');
      const anchor = presetSel ? (presetSel.closest('div, label') || presetSel) : null;
      if (!anchor || document.getElementById('icon-organization-panel')) return;

      const wrap = document.createElement('div');
      wrap.id = 'icon-organization-panel';
      wrap.className = 'mt-2 space-y-2 rounded-xl border border-pink-500/40 bg-pink-950/20 p-2.5 text-xs';
      wrap.innerHTML = [
        '<div class="font-bold text-pink-300 text-[11px] uppercase tracking-wide">Icon Organization &amp; JSON</div>',
        '<div class="grid grid-cols-2 gap-2">',
        '  <label class="block text-[10px] font-bold text-slate-300">Icon Name',
        '    <input id="icon-meta-name" type="text" placeholder="e.g. Boyfriend" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-slate-300">Category',
        '    <input id="icon-meta-category" type="text" placeholder="e.g. Base Game" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '</div>',
        '<div class="grid grid-cols-2 gap-2 pt-1">',
        '  <button type="button" id="btn-icon-export-json" class="btn-fnf py-1.5 rounded-lg bg-[#00f0ff] text-black font-display text-[10px]">EXPORT JSON</button>',
        '  <button type="button" id="btn-icon-import-json" class="btn-fnf py-1.5 rounded-lg bg-emerald-400 text-black font-display text-[10px]">IMPORT JSON</button>',
        '  <input type="file" id="input-icon-import-json" accept=".json,application/json" class="hidden" />',
        '</div>'
      ].join('');

      anchor.insertAdjacentElement('afterend', wrap);

      [
        ['icon-meta-name', 'iconName'],
        ['icon-meta-category', 'category']
      ].forEach(([id, key]) => {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('input', () => {
          const song = AppState.activeSong;
          const side = document.getElementById('icon-target').value;
          if (!song || !side) return;
          if (!iconMetaEditInProgress) {
            recordStudioHistory();
            iconMetaEditInProgress = true;
          }
          const cur = { ...getHealthIcon(song, side) };
          if (input.value.trim()) cur[key] = input.value;
          else delete cur[key];
          setSongHealthIcon(song, side, cur);
          scheduleStudioDraftSave();
        });
        input.addEventListener('change', () => { iconMetaEditInProgress = false; });
        input.addEventListener('blur', () => { iconMetaEditInProgress = false; });
      });

      document.getElementById('btn-icon-export-json').addEventListener('click', () => {
        const song = AppState.activeSong;
        const side = document.getElementById('icon-target').value;
        const icon = getHealthIcon(song, side);
        const iconName = (document.getElementById('icon-meta-name')?.value || icon.iconName || side).trim();
        const category = (document.getElementById('icon-meta-category')?.value || icon.category || '').trim();
        const payload = {
          version: 1,
          ...(iconName ? { iconName } : {}),
          ...(category ? { category } : {}),
          icon: {
            preset: icon.preset || 'custom',
            image: icon.image || iconCanvas.toDataURL('image/png'),
            scale: icon.scale ?? 1,
            offsetX: icon.offsetX ?? 0,
            offsetY: icon.offsetY ?? 0,
            ...(icon.variantOffsets ? { variantOffsets: icon.variantOffsets } : {}),
            flip: Boolean(icon.flip),
            ...(icon.healthColor ? { healthColor: icon.healthColor } : {}),
            ...(icon.noAntialias !== undefined ? { noAntialias: Boolean(icon.noAntialias) } : {})
          }
        };
        const safeFile = (iconName || side).replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'icon';
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeFile}_icon.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Downloaded icon JSON!', '#00f0ff');
      });

      const importInput = document.getElementById('input-icon-import-json');
      document.getElementById('btn-icon-import-json').addEventListener('click', () => importInput.click());
      importInput.addEventListener('change', async () => {
        const file = importInput.files[0];
        importInput.value = '';
        if (!file) return;
        const song = AppState.activeSong;
        const side = document.getElementById('icon-target').value;
        try {
          const raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
          const iconObj = (raw && typeof raw.icon === 'object' && !Array.isArray(raw.icon)) ? raw.icon : raw;
          const normalized = normalizeCharacterIcons({ [side]: iconObj })[side];
          if (!normalized) throw new Error('Invalid icon JSON format or image URL.');
          const iconName = (raw.iconName || iconObj.iconName || file.name.replace(/\.json$/i, '')).trim();
          const category = (raw.category || raw.sectionName || iconObj.category || '').trim();
          recordStudioHistory();
          setSongHealthIcon(song, side, {
            ...normalized,
            ...(iconName ? { iconName } : {}),
            ...(category ? { category } : {})
          });
          syncIconEditor();
          SoundEngine.playMenuSFX('confirm');
          showToast(`Imported icon "${iconName}"!`, '#26ff6b');
        } catch (err) {
          console.warn('Could not import icon JSON:', err);
          showToast(`Could not import icon: ${err.message}`, '#ff3355');
        }
      });
    }

    function syncIconOrganizationControls(icon) {
      ensureIconOrganizationAndJsonControls();
      const nameInput = document.getElementById('icon-meta-name');
      const catInput = document.getElementById('icon-meta-category');
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = typeof icon?.iconName === 'string' ? icon.iconName : '';
      }
      if (catInput && document.activeElement !== catInput) {
        catInput.value = typeof icon?.category === 'string' ? icon.category : '';
      }
    }

    function syncIconEditor() {
      iconDrawing = null;
      iconPositionEditInProgress = false;
      iconGhostSource = null;
      const version = ++iconEditorVersion;
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(song, side);
      const variant = document.getElementById('icon-variant').value;
      syncIconOrganizationControls(icon);
      const presetSel = document.getElementById('icon-preset');
      presetSel.value = Array.from(presetSel.options).some(o => o.value === icon.preset) ? icon.preset : 'custom';
      document.getElementById('icon-link').value = icon.preset === 'custom' && icon.image && isHttpsUrl(icon.image)
        ? normalizeGitHubAudioUrl(icon.image) : '';
      document.getElementById('icon-flip').textContent = `FLIP: ${icon.flip ? 'ON' : 'OFF'}`;
      const line = getSongStrumLines(song).find(entry => entry.id === side);
      const isPlayer = line ? isPlayerStrumLine(line) : side === 'player';
      document.getElementById('icon-health-color').value = icon.healthColor || (isPlayer ? '#26ff6b' : '#a855f7');
      document.getElementById('icon-no-antialias').checked = icon.noAntialias === true;
      iconCanvas.style.imageRendering = icon.noAntialias === true ? 'pixelated' : 'auto';
      iconCanvas.width = iconCanvas.height = 64;
      iconGhostCanvas.width = iconGhostCanvas.height = 64;
      iconGhostContext.clearRect(0, 0, iconGhostCanvas.width, iconGhostCanvas.height);
      iconCanvasLoading = false;
      if (icon.image) {
        const image = getHealthIconImage(icon.image, side);
        const draw = () => {
          if (version !== iconEditorVersion || AppState.activeSong !== song || EditorState.activeTab !== 'icon' ||
              document.getElementById('icon-target').value !== side ||
              getHealthIcon(song, side).image !== icon.image || getHealthIcon(song, side).preset !== icon.preset) return;
          iconCanvasLoading = false;
          const gif = isGifHealthIcon(icon.image);
          const sheet = gif || image.naturalWidth === image.naturalHeight * 2;
          const width = sheet ? (gif ? Math.floor(image.naturalWidth / 2) : image.naturalHeight) : image.naturalWidth;
          if (width > 4096 || image.naturalHeight > 4096) {
            showToast('Icon images must be at most 4096 × 4096 pixels per variant in the editor.', '#ff3355');
            return;
          }
          iconCanvas.width = width;
          iconCanvas.height = image.naturalHeight;
          iconCanvas.style.imageRendering = icon.noAntialias === true ? 'pixelated' : 'auto';
          iconContext.imageSmoothingEnabled = icon.noAntialias !== true;
          iconContext.drawImage(image, sheet && variant === 'losing' ? width : 0, 0, width, image.naturalHeight, 0, 0, width, image.naturalHeight);
          iconGhostCanvas.width = iconCanvas.width;
          iconGhostCanvas.height = iconCanvas.height;
          syncIconCanvasOffsets();
          iconGhostSource = { image, sheet, width, height: image.naturalHeight, variant, side, song, version };
          renderIconGhost();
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
        drawHealthBarIcon(iconContext, 32, 32, 1.25, side, song, variant === 'losing');
        syncIconCanvasOffsets();
        iconGhostSource = { image: null, variant, side, song, version };
        renderIconGhost();
      }
      syncIconLibrary();
      syncIconPositionControls();
      renderIconPreview();
    }

    (function upgradeIconEditorToFnfStyle() {
      if (!document.getElementById('fnf-icon-editor-styles')) {
        const style = document.createElement('style');
        style.id = 'fnf-icon-editor-styles';
        style.textContent = `
          @font-face {
            font-family: "VCR OSD Mono";
            src: url("./fonts/vcr.ttf") format("truetype"),
                 url("https://githubusercontent.com") format("truetype");
            font-weight: normal;
            font-style: normal;
            font-display: swap;
          }
          #screen-editor,
          #screen-editor *,
          #codename-event-popover,
          #codename-event-popover * {
            font-family: "VCR OSD Mono", "JetBrains Mono", monospace !important;
          }
          #screen-editor input[type="text"],
          #screen-editor input[type="number"],
          #screen-editor input[type="url"],
          #screen-editor input[type="search"],
          #screen-editor textarea,
          #screen-editor select,
          #codename-event-popover input[type="text"],
          #codename-event-popover input[type="number"],
          #codename-event-popover input[type="search"],
          #codename-event-popover select {
            background-color: #060812 !important;
            color: #ffffff !important;
            -webkit-text-fill-color: #ffffff !important;
            caret-color: #00f0ff !important;
            border: 2px solid #233554 !important;
            border-radius: 8px !important;
            padding: 6px 9px !important;
            font-size: 12px !important;
            color-scheme: dark;
          }
          #screen-editor input::placeholder,
          #screen-editor textarea::placeholder,
          #codename-event-popover input::placeholder {
            color: #64748b !important;
            -webkit-text-fill-color: #64748b !important;
            opacity: 1 !important;
          }
          #screen-editor input[type="text"]:focus,
          #screen-editor input[type="number"]:focus,
          #screen-editor input[type="url"]:focus,
          #screen-editor input[type="search"]:focus,
          #screen-editor textarea:focus,
          #screen-editor select:focus,
          #codename-event-popover input:focus,
          #codename-event-popover select:focus {
            outline: none !important;
            background-color: #090d1f !important;
            border-color: #ff2a85 !important;
            box-shadow: 0 0 0 2px rgba(255, 42, 133, 0.28) !important;
          }
          #screen-editor select option,
          #codename-event-popover select option {
            background-color: #060812 !important;
            color: #ffffff !important;
          }
          #studio-view-icon {
            display: grid !important;
            grid-template-columns: 385px minmax(0, 1fr) !important;
            gap: 12px !important;
            padding: 10px !important;
            background: radial-gradient(circle at 80% 20%, #0d2238 0%, #070612 75%) !important;
          }
          #studio-view-icon.hidden {
            display: none !important;
          }
          @media (max-width: 1024px) {
            #studio-view-icon {
              grid-template-columns: 1fr !important;
              grid-template-rows: auto minmax(380px, 1fr) !important;
            }
          }
          #studio-view-icon .fnf-icon-scroll::-webkit-scrollbar {
            width: 6px;
          }
          #studio-view-icon .fnf-icon-scroll::-webkit-scrollbar-track {
            background: #070612;
          }
          #studio-view-icon .fnf-icon-scroll::-webkit-scrollbar-thumb {
            background: #00f0ff;
            border-radius: 3px;
          }
        `;
        document.head.appendChild(style);
      }

      function applyFnfIconEditorLayout() {
        const iconView = document.getElementById('studio-view-icon');
        const drawCanvas = document.getElementById('icon-editor-canvas');
        const ghostCanvas = document.getElementById('icon-ghost-canvas');
        const previewCanvas = document.getElementById('icon-preview-canvas');
        if (!iconView || !drawCanvas || iconView.dataset.fnfUpgraded === '1') return;
        iconView.dataset.fnfUpgraded = '1';

        if (typeof ensureIconOrganizationAndJsonControls === 'function') {
          ensureIconOrganizationAndJsonControls();
        }

        // Capture existing elements & canvas wrapper before restructuring
        const canvasStageParent = ghostCanvas ? ghostCanvas.parentElement : drawCanvas.parentElement;

        // 1. Build Left 385px Inspector Dock
        const dock = document.createElement('aside');
        dock.id = 'fnf-icon-inspector-dock';
        dock.className = 'flex flex-col min-h-0 rounded-2xl border-2 border-[#00f0ff] bg-[#0c1124] shadow-[4px_4px_0_#050712] overflow-hidden';

        // Persistent Target & Variant Header
        const targetBar = document.createElement('div');
        targetBar.className = 'p-2.5 bg-[#070b18] border-b-2 border-[#00f0ff]/50 space-y-2';

        const targetSel = document.getElementById('icon-target');
        const variantSel = document.getElementById('icon-variant');
        if (targetSel) {
          targetSel.className = 'w-full';
          targetBar.appendChild(targetSel);
        }

        const variantRow = document.createElement('div');
        variantRow.className = 'grid grid-cols-2 gap-1.5 items-center';
        if (variantSel) {
          variantSel.className = 'w-full';
          variantRow.appendChild(variantSel);
        }
        const flipBtn = document.getElementById('icon-flip');
        if (flipBtn) {
          flipBtn.className = 'btn-fnf py-1.5 px-2 rounded-lg bg-[#141d38] hover:bg-[#ff2a85] border-2 border-[#ff2a85]/60 text-pink-200 hover:text-white font-display text-[10px]';
          variantRow.appendChild(flipBtn);
        }
        if (variantRow.children.length) targetBar.appendChild(variantRow);

        // 3 Tabs matching Character Editor
        const tabHeader = document.createElement('div');
        tabHeader.className = 'grid grid-cols-3 gap-1.5 p-2 bg-[#090e1f] border-b-2 border-slate-800';

        const tabs = [
          { id: 'draw', label: 'DRAW & STYLE' },
          { id: 'offsets', label: 'OFFSETS & BAR' },
          { id: 'preset', label: 'PRESET & IO' }
        ];

        const panes = {};
        const tabButtons = {};

        tabs.forEach(t => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.fnfIconTab = t.id;
          btn.textContent = t.label;
          tabButtons[t.id] = btn;
          tabHeader.appendChild(btn);

          const pane = document.createElement('div');
          pane.id = `fnf-icon-pane-${t.id}`;
          pane.className = 'fnf-icon-scroll flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5';
          panes[t.id] = pane;
        });

        const setActiveIconDockTab = (tabId) => {
          tabs.forEach(t => {
            const active = t.id === tabId;
            tabButtons[t.id].className = active
              ? 'btn-fnf py-2 px-1.5 rounded-xl bg-[#00f0ff] text-black font-display text-[10px] tracking-wide shadow-[2px_2px_0_#000]'
              : 'btn-fnf py-2 px-1.5 rounded-xl bg-[#141d38] hover:bg-[#1e2b52] text-slate-300 font-display text-[10px] tracking-wide border border-slate-700';
            panes[t.id].classList.toggle('hidden', !active);
          });
        };

        tabs.forEach(t => {
          tabButtons[t.id].addEventListener('click', () => {
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            setActiveIconDockTab(t.id);
          });
        });

        // --- PANE 1: DRAW & STYLE ---
        const brushBox = document.createElement('div');
        brushBox.className = 'space-y-2.5 rounded-xl border-2 border-[#00f0ff]/40 bg-[#070b18] p-3';
        brushBox.innerHTML = '<div class="font-display text-[11px] text-[#00f0ff]">PIXEL &amp; SHAPE TOOLS</div>';

        const toolSel = document.getElementById('icon-tool');
        if (toolSel) {
          toolSel.className = 'w-full';
          brushBox.appendChild(toolSel);
        }

        const colorAndSizeRow = document.createElement('div');
        colorAndSizeRow.className = 'flex items-center justify-between gap-2 pt-1';
        const brushColor = document.getElementById('icon-color');
        if (brushColor) {
          brushColor.className = 'h-8 w-10 rounded cursor-pointer border-2 border-slate-600 bg-black';
          colorAndSizeRow.appendChild(brushColor);
        }
        const brushSlider = document.getElementById('icon-brush');
        const brushVal = document.getElementById('icon-brush-value');
        if (brushSlider) {
          const sliderWrap = document.createElement('div');
          sliderWrap.className = 'flex-1 space-y-1';
          const lblRow = document.createElement('div');
          lblRow.className = 'flex justify-between text-[10px] font-mono-code text-slate-300';
          lblRow.innerHTML = '<span>BRUSH SIZE</span>';
          if (brushVal) lblRow.appendChild(brushVal);
          brushSlider.className = 'w-full accent-[#00f0ff]';
          sliderWrap.append(lblRow, brushSlider);
          colorAndSizeRow.appendChild(sliderWrap);
        }
        if (colorAndSizeRow.children.length) brushBox.appendChild(colorAndSizeRow);

        const eraseChk = document.getElementById('icon-erase');
        const noAaChk = document.getElementById('icon-no-antialias');
        const checksCol = document.createElement('div');
        checksCol.className = 'space-y-1.5 pt-1 border-t border-slate-800';
        [
          [eraseChk, 'Eraser Mode'],
          [noAaChk, 'Pixel / Crisp (No Antialiasing)']
        ].forEach(([chk, labelText]) => {
          if (!chk) return;
          const lbl = chk.closest('label') || document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          if (!lbl.contains(chk)) lbl.append(chk, document.createTextNode(labelText));
          checksCol.appendChild(lbl);
        });
        if (checksCol.children.length) brushBox.appendChild(checksCol);

        const newBlankBtn = document.getElementById('icon-new');
        if (newBlankBtn) {
          newBlankBtn.className = 'btn-fnf w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-display text-[10px]';
          brushBox.appendChild(newBlankBtn);
        }
        panes.draw.appendChild(brushBox);

        // Onion-Skin Ghost Card
        const ghostEnabled = document.getElementById('icon-ghost-enabled');
        const ghostOpacity = document.getElementById('icon-ghost-opacity');
        const ghostVal = document.getElementById('icon-ghost-opacity-val');
        if (ghostEnabled || ghostOpacity) {
          const ghostBox = document.createElement('div');
          ghostBox.className = 'space-y-2 rounded-xl border-2 border-purple-500/40 bg-[#070b18] p-3';
ghostBox.innerHTML = 'ONION-SKIN GHOST';
if (ghostEnabled) {
const gLbl = ghostEnabled.closest('label') || document.createElement('label');
gLbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
if (!gLbl.contains(ghostEnabled)) gLbl.append(ghostEnabled, document.createTextNode('Show Opposite Variant Ghost'));
ghostBox.appendChild(gLbl);
}
if (ghostOpacity) {
const row = document.createElement('div');
row.className = 'space-y-1';
const top = document.createElement('div');
top.className = 'flex justify-between text-[10px] font-mono-code text-slate-300';
top.innerHTML = 'GHOST OPACITY';
if (ghostVal) top.appendChild(ghostVal);
ghostOpacity.className = 'w-full accent-purple-400';
row.append(top, ghostOpacity);
ghostBox.appendChild(row);
}
panes.draw.appendChild(ghostBox);
}
// --- PANE 2: OFFSETS & BAR ---
const healthColorInput = document.getElementById('icon-health-color');
if (healthColorInput) {
const barColorBox = document.createElement('div');
barColorBox.className = 'space-y-2 rounded-xl border-2 border-emerald-500/40 bg-[#070b18] p-3';
barColorBox.innerHTML = 'HEALTH BAR COLOR';
const row = document.createElement('div');
row.className = 'flex items-center gap-2';
healthColorInput.className = 'h-8 w-10 rounded cursor-pointer border-2 border-slate-600 bg-black';
row.appendChild(healthColorInput);
barColorBox.appendChild(row);
panes.offsets.appendChild(barColorBox);
}
const buildSliderCard = (title, accentBorder, titleColor, items) => {
const box = document.createElement('div');
box.className = 'space-y-2.5 rounded-xl border-2 ' + accentBorder + ' bg-[#070b18] p-3';
box.innerHTML = '<div class="font-display text-[11px] ' + titleColor + '">' + title + '</div>';
items.forEach(([inputId, valId, label]) => {
const inp = document.getElementById(inputId);
const val = document.getElementById(valId);
if (!inp) return;
const wrap = document.createElement('div');
wrap.className = 'space-y-1';
const head = document.createElement('div');
head.className = 'flex justify-between text-[10px] font-mono-code text-slate-300';
head.innerHTML = '<span>' + label + '</span>';
if (val) head.appendChild(val);
inp.className = 'w-full accent-[#00f0ff]';
wrap.append(head, inp);
box.appendChild(wrap);
});
return box;
};
panes.offsets.appendChild(
buildSliderCard('GLOBAL SCALE & POSITION', 'border-[#00f0ff]/40', 'text-[#00f0ff]', [
['icon-global-scale', 'icon-global-scale-val', 'ICON SCALE'],
['icon-global-offset-x', 'icon-global-offset-x-val', 'GLOBAL OFFSET X'],
['icon-global-offset-y', 'icon-global-offset-y-val', 'GLOBAL OFFSET Y']
])
);
panes.offsets.appendChild(
buildSliderCard('VARIANT-SPECIFIC OFFSET', 'border-amber-400/40', 'text-amber-300', [
['icon-variant-offset-x', 'icon-variant-offset-x-val', 'VARIANT OFFSET X'],
['icon-variant-offset-y', 'icon-variant-offset-y-val', 'VARIANT OFFSET Y']
])
);
// --- PANE 3: PRESET & IO ---
const presetSel = document.getElementById('icon-preset');
if (presetSel) {
const presetBox = document.createElement('div');
presetBox.className = 'space-y-2 rounded-xl border-2 border-purple-500/50 bg-[#070b18] p-3';
presetBox.innerHTML = 'ICON PRESET';
presetSel.className = 'w-full';
presetBox.appendChild(presetSel);
const orgPanel = document.getElementById('icon-organization-panel');
if (orgPanel) presetBox.appendChild(orgPanel);
panes.preset.appendChild(presetBox);
}
// Image Link / Upload / PNG Export Card
const linkInput = document.getElementById('icon-link');
const linkLoadBtn = document.getElementById('icon-link-load');
const uploadInput = document.getElementById('icon-upload');
const exportPngBtn = document.getElementById('icon-export-png');
if (linkInput || uploadInput || exportPngBtn) {
const imgIoBox = document.createElement('div');
imgIoBox.className = 'space-y-2 rounded-xl border-2 border-cyan-500/40 bg-[#070b18] p-3';
imgIoBox.innerHTML = 'IMAGE SOURCE & PNG';
if (linkInput && linkLoadBtn) {
linkInput.className = 'w-full';
linkLoadBtn.className = 'btn-fnf w-full py-1.5 rounded-lg bg-[#00f0ff] hover:bg-cyan-300 text-black font-display text-[10px]';
imgIoBox.append(linkInput, linkLoadBtn);
}
if (uploadInput) {
const upLbl = uploadInput.closest('label') || document.createElement('label');
upLbl.className = 'btn-fnf block w-full py-2 px-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-display text-[10px] text-center cursor-pointer';
if (!upLbl.contains(uploadInput)) {
upLbl.textContent = 'UPLOAD PNG / GIF';
upLbl.appendChild(uploadInput);
}
imgIoBox.appendChild(upLbl);
}
if (exportPngBtn) {
exportPngBtn.className = 'btn-fnf w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display text-[10px]';
imgIoBox.appendChild(exportPngBtn);
}
panes.preset.appendChild(imgIoBox);
}
// Chart Saved Icon Library Card
const libName = document.getElementById('icon-name');
const libSave = document.getElementById('icon-save');
const libSel = document.getElementById('icon-library');
const libUse = document.getElementById('icon-use-saved');
const libDel = document.getElementById('icon-delete-saved');
if (libSel && libSave) {
const libBox = document.createElement('div');
libBox.className = 'space-y-2 rounded-xl border-2 border-slate-700 bg-[#070b18] p-3';
libBox.innerHTML = 'CHART ICON LIBRARY';
if (libName) {
libName.className = 'w-full';
libBox.appendChild(libName);
}
libSave.className = 'btn-fnf w-full py-1.5 rounded-lg bg-[#ff2a85] hover:bg-pink-500 text-white font-display text-[10px]';
libBox.appendChild(libSave);
libSel.className = 'w-full';
libBox.appendChild(libSel);
const libBtns = document.createElement('div');
libBtns.className = 'grid grid-cols-2 gap-2';
if (libUse) {
libUse.className = 'btn-fnf py-1.5 rounded-lg bg-cyan-400 text-black font-display text-[10px]';
libBtns.appendChild(libUse);
}
if (libDel) {
libDel.className = 'btn-fnf py-1.5 rounded-lg bg-rose-700 text-white font-display text-[10px]';
libBtns.appendChild(libDel);
}
libBox.appendChild(libBtns);
panes.preset.appendChild(libBox);
}
dock.append(targetBar, tabHeader, panes.draw, panes.offsets, panes.preset);
// 2. Build Wide Right Viewport (Pixel Canvas + Live Health Bar Preview)
const viewportWrap = document.createElement('div');
viewportWrap.id = 'fnf-icon-viewport-wrap';
viewportWrap.className = 'relative flex flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#ff2a85]/75 bg-[#06040c] shadow-[0_0_28px_rgba(255,42,133,0.14)] overflow-hidden';
const hudBar = document.createElement('div');
hudBar.className = 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#110b22]/95 border-b-2 border-[#2b1e4a] z-10';
hudBar.innerHTML = '<div class="flex items-center gap-2"><span class="px-2 py-0.5 rounded bg-[#ff2a85] text-white font-display text-[10px] tracking-wider shadow-[2px_2px_0_#000]">ICON</span><span class="font-display text-xs text-pink-300 tracking-wide">ICON PIXEL CANVAS &amp; LIVE HEALTH BAR PREVIEW</span></div><span class="font-mono-code text-[11px] text-cyan-300">LEFT-CLICK TO DRAW · 150×150 / 300×150 SHEET</span>';
const stageArea = document.createElement('div');
stageArea.className = 'flex-1 min-h-0 flex flex-col items-center justify-center gap-5 p-6 bg-[radial-gradient(circle_at_center,#140e29_0%,#06040c_75%)] overflow-y-auto';
// Crisp checkerboard canvas frame
const canvasFrame = document.createElement('div');
canvasFrame.className = 'relative flex items-center justify-center rounded-2xl border-2 border-[#00f0ff]/80 bg-[#0b0816] p-4 shadow-[0_0_30px_rgba(0,240,255,0.18)]';
canvasFrame.style.backgroundImage = 'linear-gradient(45deg, #130f26 25%, transparent 25%), linear-gradient(-45deg, #130f26 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #130f26 75%), linear-gradient(-45deg, transparent 75%, #130f26 75%)';
canvasFrame.style.backgroundSize = '24px 24px';
canvasFrame.style.backgroundPosition = '0 0, 0 12px, 12px -12px, -12px 0';
if (canvasStageParent && canvasStageParent !== iconView) {
canvasStageParent.classList.add('relative', 'flex', 'items-center', 'justify-center');
canvasFrame.appendChild(canvasStageParent);
} else {
const stack = document.createElement('div');
stack.className = 'relative w-64 h-64 flex items-center justify-center';
if (ghostCanvas) {
ghostCanvas.className = 'absolute inset-0 w-full h-full pointer-events-none';
stack.appendChild(ghostCanvas);
}
drawCanvas.className = 'relative w-full h-full cursor-crosshair';
stack.appendChild(drawCanvas);
canvasFrame.appendChild(stack);
}
stageArea.appendChild(canvasFrame);
// Live Health Bar Preview Card at Bottom of Viewport
if (previewCanvas) {
const previewCard = document.createElement('div');
previewCard.className = 'w-full max-w-2xl rounded-2xl border-2 border-amber-400/60 bg-[#0b0817]/95 p-3 shadow-xl space-y-1.5';
previewCard.innerHTML = '<div class="flex items-center justify-between text-[11px] font-display text-amber-300"><span>IN-GAME HEALTH BAR PREVIEW</span><span class="font-mono-code text-cyan-300">50% HEALTH</span></div>';
previewCanvas.className = 'w-full h-auto rounded-xl bg-[#06040c] border border-slate-800 block';
previewCard.appendChild(previewCanvas);
stageArea.appendChild(previewCard);
}
viewportWrap.append(hudBar, stageArea);
iconView.replaceChildren(dock, viewportWrap);
setActiveIconDockTab('draw');
}
if (document.readyState === 'loading') {
document.addEventListener('DOMContentLoaded', applyFnfIconEditorLayout);
} else {
applyFnfIconEditorLayout();
}
})();
    function renderIconGhost() {
      iconGhostContext.clearRect(0, 0, iconGhostCanvas.width, iconGhostCanvas.height);
      if (!document.getElementById('icon-ghost-enabled').checked || !iconGhostSource ||
          iconGhostSource.version !== iconEditorVersion) return;
      const opacity = Number(document.getElementById('icon-ghost-opacity').value);
      if (!Number.isFinite(opacity) || opacity <= 0) return;
      iconGhostContext.globalAlpha = opacity / 100;
      if (iconGhostSource.image) {
        const { image, sheet, width, height, variant } = iconGhostSource;
        if (!image.complete || !image.naturalWidth) return;
        const sourceX = sheet && variant === 'neutral' ? width : 0;
        iconGhostContext.imageSmoothingEnabled = iconContext.imageSmoothingEnabled;
        iconGhostContext.drawImage(image, sourceX, 0, width, height, 0, 0, iconGhostCanvas.width, iconGhostCanvas.height);
      } else {
        const { side, song, variant } = iconGhostSource;
        drawHealthBarIcon(iconGhostContext, iconGhostCanvas.width / 2, iconGhostCanvas.height / 2,
          1.25, side, song, variant !== 'losing');
      }
      iconGhostContext.globalAlpha = 1;
    }

    document.getElementById('icon-target').addEventListener('change', syncIconEditor);
    document.getElementById('icon-variant').addEventListener('change', syncIconEditor);
    document.getElementById('icon-ghost-enabled').addEventListener('change', renderIconGhost);
    document.getElementById('icon-ghost-opacity').addEventListener('input', e => {
      document.getElementById('icon-ghost-opacity-val').textContent = `${e.target.value}%`;
      renderIconGhost();
    });
    document.getElementById('icon-link-load').addEventListener('click', () => {
      const inputUrl = document.getElementById('icon-link').value.trim();
      const url = normalizeGitHubAudioUrl(inputUrl);
      if (inputUrl.length > 2000 || !isHttpsUrl(url)) {
        showToast('Enter a valid HTTPS image link', '#ff3355');
        return;
      }
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      recordStudioHistory();
      setSongHealthIcon(song, side, { ...getHealthIcon(song, side), preset: 'custom', image: url });
      syncIconEditor();
    });
    document.getElementById('icon-flip').addEventListener('click', () => {
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(song, side);
      recordStudioHistory();
      setSongHealthIcon(song, side, { ...icon, flip: !icon.flip });
      syncIconEditor();
    });
    function updateIconOption(key, value) {
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      recordStudioHistory();
      setSongHealthIcon(song, side, { ...getHealthIcon(song, side), [key]: value });
      syncIconEditor();
    }
    document.getElementById('icon-health-color').addEventListener('change', e => updateIconOption('healthColor', e.target.value));
    document.getElementById('icon-no-antialias').addEventListener('change', e => updateIconOption('noAntialias', e.target.checked));
    document.getElementById('icon-export-png').addEventListener('click', () => {
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const icon = getHealthIcon(song, side);
      const download = canvas => {
        try {
          const link = document.createElement('a');
          link.download = `${side}-icon.png`;
          link.href = canvas.toDataURL('image/png');
          link.click();
        } catch (error) {
          console.warn('Could not export icon:', error);
          showToast('Could not export this image; its host must allow CORS', '#ff3355');
        }
      };
      if (!icon.image) {
        download(iconCanvas);
        return;
      }
      const image = new Image();
      if (isHttpsUrl(icon.image)) image.crossOrigin = 'anonymous';
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        download(canvas);
      };
      image.onerror = () => showToast('Could not export this image; its host must allow CORS', '#ff3355');
      image.src = icon.image;
    });
    document.getElementById('icon-preset').addEventListener('change', e => {
      const song = AppState.activeSong;
      const side = document.getElementById('icon-target').value;
      const current = getHealthIcon(song, side);
      const val = e.target.value;
      if (val.startsWith('gh-icon:')) {
        const entry = typeof githubPresetCatalog !== 'undefined'
          ? githubPresetCatalog.icons?.find(i => i.id === val)
          : null;
        if (!entry) return;
        const iconObj = (entry.data && typeof entry.data.icon === 'object') ? entry.data.icon : entry.data;
        const normalized = normalizeCharacterIcons({ [side]: iconObj })[side];
        if (!normalized) {
          showToast(`Could not load icon "${entry.name}".`, '#ff3355');
          return;
        }
        recordStudioHistory();
        setSongHealthIcon(song, side, {
          ...normalized,
          preset: val,
          iconName: entry.name,
          ...(entry.section && entry.section !== 'Uncategorized' ? { category: entry.section } : {})
        });
        syncIconEditor();
        SoundEngine.playMenuSFX('confirm');
        showToast(`Loaded icon "${entry.name}"!`, '#26ff6b');
        return;
      }
      recordStudioHistory();
      if (val !== 'custom') {
        setSongHealthIcon(song, side, { ...healthIconPresets[val] });
        syncIconEditor();
        return;
      }
      let image = current.preset === 'custom' ? current.image : null;
      if (!image) {
        const blank = document.createElement('canvas');
        blank.width = blank.height = 64;
        image = blank.toDataURL('image/png');
      }
      setSongHealthIcon(song, side, { ...current, preset: e.target.value, image });
      syncIconEditor();
    });
    document.getElementById('icon-brush').addEventListener('input', e => {
      document.getElementById('icon-brush-value').textContent = e.target.value;
    });
    document.getElementById('icon-new').addEventListener('click', () => {
      recordStudioHistory();
      iconCanvas.width = iconCanvas.height = 64;
      const side = document.getElementById('icon-target').value;
      setSongHealthIcon(AppState.activeSong, side,
        { ...getHealthIcon(AppState.activeSong, side), preset: 'custom', image: iconCanvas.toDataURL('image/png') });
      syncIconEditor();
    });
    document.getElementById('icon-save').addEventListener('click', () => {
      const name = document.getElementById('icon-name').value.trim();
      if (!name) {
        showToast('Enter a name for your icon', '#ff3355');
        return;
      }
      const current = getHealthIcon(AppState.activeSong, document.getElementById('icon-target').value);
      if (iconCanvasLoading && !(current.preset === 'custom' && current.image && isHttpsUrl(current.image))) {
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
      const icon = { name, image: current.image || iconCanvas.toDataURL('image/png'),
        scale: current.scale ?? 1, offsetX: current.offsetX ?? 0, offsetY: current.offsetY ?? 0,
        variantOffsets: current.variantOffsets, flip: !!current.flip, healthColor: current.healthColor,
        noAntialias: current.noAntialias };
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
      const side = document.getElementById('icon-target').value;
      setSongHealthIcon(song, side, { ...getHealthIcon(song, side), preset: 'custom', image: icon.image,
        scale: icon.scale ?? 1, offsetX: icon.offsetX ?? 0, offsetY: icon.offsetY ?? 0,
        variantOffsets: icon.variantOffsets,
        flip: icon.flip ?? false, healthColor: icon.healthColor ?? getHealthIcon(song, side).healthColor,
        noAntialias: icon.noAntialias ?? getHealthIcon(song, side).noAntialias });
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

    function iconPoint(e) {
      const rect = iconCanvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) * iconCanvas.width / rect.width);
      const y = Math.floor((e.clientY - rect.top) * iconCanvas.height / rect.height);
      return { x, y };
    }
    function paintIconPoint(e) {
      const { x, y } = iconPoint(e);
      if (x < 0 || x >= iconCanvas.width || y < 0 || y >= iconCanvas.height) {
        iconDrawing.last = null;
        return;
      }
      const tool = document.getElementById('icon-tool').value;
      if (tool !== 'brush') {
        iconContext.putImageData(iconDrawing.before, 0, 0);
        const start = iconDrawing.start;
        const layer = document.createElement('canvas');
        layer.width = iconCanvas.width;
        layer.height = iconCanvas.height;
        const ctx = layer.getContext('2d');
        ctx.fillStyle = ctx.strokeStyle = document.getElementById('icon-color').value;
        ctx.lineWidth = Number(document.getElementById('icon-brush').value);
        ctx.beginPath();
        if (tool === 'line') {
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        } else {
          const left = Math.min(start.x, x), top = Math.min(start.y, y);
          const width = Math.abs(x - start.x), height = Math.abs(y - start.y);
          if (tool === 'rect') ctx.rect(left, top, width, height);
          if (tool === 'circle') ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
          if (tool === 'triangle') {
            ctx.moveTo(left + width / 2, top);
            ctx.lineTo(left + width, top + height);
            ctx.lineTo(left, top + height);
            ctx.closePath();
          }
          ctx.fill();
        }
        if (document.getElementById('icon-no-antialias').checked) {
          const pixels = ctx.getImageData(0, 0, layer.width, layer.height);
          for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = pixels.data[i] >= 128 ? 255 : 0;
          ctx.putImageData(pixels, 0, 0);
        }
        iconContext.save();
        iconContext.globalCompositeOperation = document.getElementById('icon-erase').checked ? 'destination-out' : 'source-over';
        iconContext.drawImage(layer, 0, 0);
        iconContext.restore();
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
      if (e.button !== 0 || iconDrawing) return;
      e.preventDefault();
      const icon = getHealthIcon(AppState.activeSong, document.getElementById('icon-target').value);
      if (isGifHealthIcon(icon.image)) {
        showToast('GIF icons are view-only for now.', '#ff3355');
        return;
      }
      if (icon.preset === 'custom' && icon.image && isHttpsUrl(icon.image)) {
        return;
      }
      if (iconCanvasLoading) {
        showToast('Wait for the icon to finish loading', '#ff3355');
        return;
      }
      recordStudioHistory();
      iconDrawing = { pointerId: e.pointerId, song: AppState.activeSong, side: document.getElementById('icon-target').value,
        variant: document.getElementById('icon-variant').value, icon, last: null, start: iconPoint(e),
        before: iconContext.getImageData(0, 0, iconCanvas.width, iconCanvas.height) };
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
      const image = drawing.icon.image ? getHealthIconImage(drawing.icon.image, drawing.side) : null;
      const sheet = image && image.complete && image.naturalWidth === image.naturalHeight * 2;
      let output = iconCanvas;
      if (sheet || drawing.variant === 'losing') {
        output = document.createElement('canvas');
        output.width = iconCanvas.width * 2;
        output.height = iconCanvas.height;
        const ctx = output.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        if (image && image.complete && image.naturalWidth) {
          ctx.drawImage(image, 0, 0);
          if (!sheet) ctx.drawImage(image, iconCanvas.width, 0);
        } else {
          ctx.putImageData(drawing.before, drawing.variant === 'losing' ? 0 : iconCanvas.width, 0);
        }
        ctx.clearRect(drawing.variant === 'losing' ? iconCanvas.width : 0, 0, iconCanvas.width, iconCanvas.height);
        ctx.drawImage(iconCanvas, drawing.variant === 'losing' ? iconCanvas.width : 0, 0);
      }
      const dataUrl = output.toDataURL('image/png');
      if (!isValidHealthIconImage(dataUrl)) {
        showToast('Edited icon exceeds the 4 MB PNG limit; changes were not saved.', '#ff3355');
        syncIconEditor();
        return;
      }
      setSongHealthIcon(drawing.song, drawing.side, { ...drawing.icon, preset: 'custom', image: dataUrl });
      syncIconEditor();
    }
    iconCanvas.addEventListener('pointerup', finishIconDrawing);
    iconCanvas.addEventListener('pointercancel', finishIconDrawing);
    iconCanvas.addEventListener('lostpointercapture', finishIconDrawing);

    document.getElementById('icon-upload').addEventListener('change', e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > MAX_HEALTH_ICON_BYTES) {
        showToast('Choose a PNG, JPEG, WebP or GIF image under 4 MB', '#ff3355');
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
        const isGif = file.type === 'image/gif';
        if (!isGif && image.naturalWidth !== image.naturalHeight && image.naturalWidth !== image.naturalHeight * 2) {
          showToast('Icon images must be square or twice as wide as they are tall', '#ff3355');
          return;
        }
        const applyUploadedIcon = dataUrl => {
          if (!isValidHealthIconImage(dataUrl)) {
            showToast('Converted icon exceeds the 4 MB PNG limit.', '#ff3355');
            return;
          }
          recordStudioHistory();
          setSongHealthIcon(song, side, { ...getHealthIcon(song, side), preset: 'custom', image: dataUrl });
          if (EditorState.activeTab === 'icon') syncIconEditor();
        };
        if (isGif) {
          // Keep the original bytes so the animation is preserved.
          const reader = new FileReader();
          reader.onload = () => applyUploadedIcon(reader.result);
          reader.readAsDataURL(file);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        applyUploadedIcon(canvas.toDataURL('image/png'));
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        showToast('Could not read the icon image', '#ff3355');
      };
      image.src = url;
    });

    function ensureStageLightningControls() {
      const presetSel = document.getElementById('select-stage-preset');
      const anchor = presetSel ? presetSel.closest('div, label') : document.getElementById('stage-prop-form');
      if (!anchor || document.getElementById('st-lightning-panel')) return;

      const wrap = document.createElement('div');
      wrap.id = 'st-lightning-panel';
      wrap.className = 'mt-2 space-y-2 rounded-xl border border-indigo-500/50 bg-indigo-950/30 p-2.5 text-xs';
      wrap.innerHTML = [
        '<label class="flex items-center justify-between gap-2 font-bold text-indigo-200 cursor-pointer">',
        '  <span>⚡ Lightning events?</span>',
        '  <input id="st-lightning-enabled" type="checkbox" class="h-4 w-4 accent-indigo-400 cursor-pointer" />',
        '</label>',
        '<div id="st-lightning-mode-wrap" class="hidden space-y-1 pt-1.5 border-t border-indigo-500/30">',
        '  <label class="block text-[10px] font-bold text-slate-300">Lightning Stage Style</label>',
        '  <select id="st-lightning-mode" class="w-full rounded-lg border border-indigo-500/60 bg-black px-2 py-1 text-xs text-white">',
        '    <option value="normal">Normal</option>',
        '    <option value="erect">Erect</option>',
        '  </select>',
        '</div>'
      ].join('');

      if (presetSel && presetSel.closest('div, label')) {
        anchor.insertAdjacentElement('afterend', wrap);
      } else {
        anchor.insertAdjacentElement('beforebegin', wrap);
      }

      const chk = document.getElementById('st-lightning-enabled');
      const modeWrap = document.getElementById('st-lightning-mode-wrap');
      const modeSel = document.getElementById('st-lightning-mode');

      chk.addEventListener('change', () => {
        const song = AppState.activeSong;
        if (!song) return;
        if (!song.customStage) song.customStage = createDefaultStageData(song);
        recordStudioHistory();
        song.customStage.lightningEnabled = chk.checked;
        if (!song.customStage.lightningMode) song.customStage.lightningMode = 'normal';
        song.customStage.modified = true;
        modeWrap.classList.toggle('hidden', !chk.checked);
        updateStudioCustomBadge();
        if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
        renderStageEditorCanvas();
      });

      modeSel.addEventListener('change', () => {
        const song = AppState.activeSong;
        if (!song || !song.customStage) return;
        recordStudioHistory();
        song.customStage.lightningMode = modeSel.value;
        song.customStage.modified = true;
        updateStudioCustomBadge();
        if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
        renderStageEditorCanvas();
      });
    }

    let stageMetaEditInProgress = false;
    function ensureStageOrganizationControls() {
      const presetSel = document.getElementById('select-stage-preset');
      const lightningPanel = document.getElementById('st-lightning-panel');
      const targetAnchor = lightningPanel || presetSel;
      if (!targetAnchor || document.getElementById('st-organization-panel')) return;

      const wrap = document.createElement('div');
      wrap.id = 'st-organization-panel';
      wrap.className = 'mt-2 space-y-2 rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-2.5 text-xs';
      wrap.innerHTML = [
        '<div class="font-bold text-cyan-300 text-[11px] uppercase tracking-wide">Stage Organization</div>',
        '<div class="grid grid-cols-2 gap-2">',
        '  <label class="block text-[10px] font-bold text-slate-300">Stage Name',
        '    <input id="st-meta-stage-name" type="text" placeholder="e.g. Spooky Mansion" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-slate-300">Section Name',
        '    <input id="st-meta-section-name" type="text" placeholder="e.g. Week 2" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-slate-300 col-span-2">Sub-Category (Optional)',
        '    <input id="st-meta-sub-category" type="text" placeholder="e.g. Erect / Nightmare" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '</div>'
      ].join('');

      targetAnchor.insertAdjacentElement('afterend', wrap);

      [
        ['st-meta-stage-name', 'stageName'],
        ['st-meta-section-name', 'sectionName'],
        ['st-meta-sub-category', 'subCategory']
      ].forEach(([id, key]) => {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('input', () => {
          const song = AppState.activeSong;
          if (!song) return;
          if (!song.customStage) song.customStage = createDefaultStageData(song);
          if (!stageMetaEditInProgress) {
            recordStudioHistory();
            stageMetaEditInProgress = true;
          }
          const val = input.value;
          if (val.trim()) song.customStage[key] = val;
          else delete song.customStage[key];
          song.customStage.modified = true;
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
        });
        input.addEventListener('change', () => { stageMetaEditInProgress = false; });
        input.addEventListener('blur', () => { stageMetaEditInProgress = false; });
      });
    }

    function syncStageOrganizationControls() {
      ensureStageOrganizationControls();
      const st = AppState.activeSong?.customStage;
      const stageNameInput = document.getElementById('st-meta-stage-name');
      const sectionNameInput = document.getElementById('st-meta-section-name');
      const subCategoryInput = document.getElementById('st-meta-sub-category');
      if (stageNameInput && document.activeElement !== stageNameInput) {
        stageNameInput.value = typeof st?.stageName === 'string' ? st.stageName : '';
      }
      if (sectionNameInput && document.activeElement !== sectionNameInput) {
        sectionNameInput.value = typeof st?.sectionName === 'string' ? st.sectionName : '';
      }
      if (subCategoryInput && document.activeElement !== subCategoryInput) {
        subCategoryInput.value = typeof st?.subCategory === 'string' ? st.subCategory : '';
      }
    }

    function syncStageLightningControls() {
      ensureStageLightningControls();
      const st = AppState.activeSong?.customStage;
      const enabled = Boolean(st && st.lightningEnabled);
      const mode = (st && st.lightningMode === 'erect') ? 'erect' : 'normal';
      const chk = document.getElementById('st-lightning-enabled');
      const modeWrap = document.getElementById('st-lightning-mode-wrap');
      const modeSel = document.getElementById('st-lightning-mode');
      if (chk) chk.checked = enabled;
      if (modeSel) modeSel.value = mode;
      if (modeWrap) modeWrap.classList.toggle('hidden', !enabled);
      syncStageOrganizationControls();
    }

    function ensureSongStageInitialized() {
      const song = AppState.activeSong;
      if (!song.customStage || !Array.isArray(song.customStage.items)) {
        song.customStage = createDefaultStageData(song);
      }
      syncStageLightningControls();
      getSongStrumLines(song).forEach((line, index) => {
        if (line.id === 'opponent' || line.id === 'player') return;
        const existing = song.customStage.items.find(item => item.type === 'character' && item.lineId === line.id);
        if (existing) {
          if (existing.name === `${line.id} Character`) {
            existing.name = `${getStrumLineDisplayName(line, index)} Character`;
          }
          return;
        }
        const defaults = createDefaultStageData(song).items;
        const item = defaults.find(entry => entry.type === 'character' && entry.lineId === line.id);
        if (item) song.customStage.items.push(item);
      });
      if (!song.customStage.theme) song.customStage.theme = 'auto';
      const rawZoom = Number(song.customStage.cameraZoom);
      song.customStage.cameraZoom = Number.isFinite(rawZoom) && rawZoom > 0
        ? rawZoom
        : getStageCameraZoom(song);

      // Ensure V-Slice compatible stage metadata (scroll factors & camera/scale defaults) exist on every item
      if (Array.isArray(song.customStage.items)) {
        song.customStage.items.forEach((item, idx) => {
          if (!item || typeof item !== 'object') return;
          item.zIndex = idx + 1;
          const sx = (item.scrollX !== undefined && item.scrollX !== null && String(item.scrollX).trim() !== '') ? Number(item.scrollX) : NaN;
          const sy = (item.scrollY !== undefined && item.scrollY !== null && String(item.scrollY).trim() !== '') ? Number(item.scrollY) : NaN;
          item.scrollX = Number.isFinite(sx) ? sx : 1;
          item.scrollY = Number.isFinite(sy) ? sy : 1;
          if (!Number.isFinite(Number(item.scaleX))) item.scaleX = 1;
          if (!Number.isFinite(Number(item.scaleY))) item.scaleY = 1;
          if (!Number.isFinite(Number(item.x))) item.x = 0;
          if (!Number.isFinite(Number(item.y))) item.y = 0;
          if (!item.coordinateSpace) item.coordinateSpace = 'vslice';
          if (typeof item.blend !== 'string' || !item.blend) item.blend = 'normal';
        });
      }
      if (!song.customStage.cameraPositions || typeof song.customStage.cameraPositions !== 'object') {
        song.customStage.cameraPositions = {
          opponent: { x: 460, y: 360 },
          center: { x: 640, y: 360 },
          player: { x: 820, y: 360 }
        };
      } else {
        const defaults = { opponent: { x: 460, y: 360 }, center: { x: 640, y: 360 }, player: { x: 820, y: 360 } };
        ['opponent', 'center', 'player'].forEach(k => {
          const entry = song.customStage.cameraPositions[k];
          if (!entry || !Number.isFinite(Number(entry.x)) || !Number.isFinite(Number(entry.y))) {
            song.customStage.cameraPositions[k] = { ...defaults[k] };
          } else {
            entry.x = Number(entry.x);
            entry.y = Number(entry.y);
          }
        });
      }

      const stagePresetSel = document.getElementById('select-stage-preset');
      if (stagePresetSel) {
        const desiredPresetVal = song.customStage.presetId || song.customStage.theme;
        stagePresetSel.value = Array.from(stagePresetSel.options).some(o => o.value === desiredPresetVal)
          ? desiredPresetVal
          : song.customStage.theme;
      }
      if (typeof syncStageCameraZoomControls === 'function') syncStageCameraZoomControls();
      if (typeof syncStageCameraPositionControls === 'function') syncStageCameraPositionControls();
      if (!EditorState.selectedStageId && song.customStage.items.length > 0) {
        EditorState.selectedStageId = song.customStage.items[0].id;
      }
      updateStudioCustomBadge();
    }

    function ensureSongCharactersInitialized() {
      const song = AppState.activeSong;
      const currentLines = getSongStrumLines(song);
      const rawTarget = String(EditorState.selectedCharTarget || 'opponent');
      const baseTarget = rawTarget.startsWith('cov-') ? rawTarget.slice(4) : rawTarget;
      if (baseTarget !== 'opponent' && baseTarget !== 'player' &&
          !currentLines.some(line => line.id === baseTarget)) {
        EditorState.selectedCharTarget = 'opponent';
      }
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
      if (!song.customCharacters.lines) song.customCharacters.lines = {};
      if (!song.customCharacters.spriteSheets) song.customCharacters.spriteSheets = {};
      const selectedLine = (baseTarget === 'opponent' || baseTarget === 'player')
        ? null : (Array.isArray(currentLines) ? currentLines.find(line => line.id === baseTarget) : null);
      const preset = selectedLine ? selectedLine.preset
        : song.customCharacters[baseTarget + 'Preset'];
      const charPresetSel = document.getElementById('select-char-preset');
      if (charPresetSel) {
        const storedPresetId = song.customCharacters?.meta?.[rawTarget]?.presetId ||
          song.customCharacters?.spriteSheets?.[rawTarget]?.presetId ||
          preset || 'custom';
        charPresetSel.value = Array.from(charPresetSel.options).some(o => o.value === storedPresetId)
          ? storedPresetId
          : (preset || 'custom');
      }
      const list = selectedLine
        ? (song.customCharacters.lines[selectedLine.id] || (song.customCharacters.lines[selectedLine.id] = createDefaultCharacterParts(selectedLine.preset || 'dad', song)))
        : (song.customCharacters[baseTarget] || (song.customCharacters[baseTarget] = createDefaultCharacterParts(baseTarget, song)));
      if (selectedLine) {
        if (!song.customCharacters.linesOutline) song.customCharacters.linesOutline = {};
        if (!song.customCharacters.linesOutline[selectedLine.id]) {
          song.customCharacters.linesOutline[selectedLine.id] = createDefaultCharacterOutline();
        }
      }
      if ((!EditorState.selectedCharShapeId || !list.find(s => s.id === EditorState.selectedCharShapeId)) && list.length > 0) {
        EditorState.selectedCharShapeId = list[list.length - 1].id;
      }
      syncCharOutlineUI();
      if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
      if (typeof syncLinkedSpriteSheetsUI === 'function') syncLinkedSpriteSheetsUI();
      updateStudioCustomBadge();
    }
    function syncStageCameraPositionControls() {
      const stage = AppState.activeSong?.customStage;
      if (!stage || !stage.cameraPositions) return;
      const target = EditorState.selectedCamTarget || 'opponent';
      const pos = stage.cameraPositions[target] || { x: 640, y: 360 };
      const xInput = document.getElementById('stage-cam-pos-x');
      const yInput = document.getElementById('stage-cam-pos-y');
      if (xInput && document.activeElement !== xInput) xInput.value = Math.round(pos.x);
      if (yInput && document.activeElement !== yInput) yInput.value = Math.round(pos.y);

      document.querySelectorAll('.stage-cam-target-btn').forEach(btn => {
        const active = btn.dataset.camTarget === target;
        btn.className = active
          ? 'stage-cam-target-btn btn-fnf py-1 rounded-lg bg-[#c24bff] text-white font-display text-[10px]'
          : 'stage-cam-target-btn btn-fnf py-1 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]';
      });
    }

    document.querySelectorAll('.stage-cam-target-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        EditorState.selectedCamTarget = btn.dataset.camTarget || 'opponent';
        syncStageCameraPositionControls();
      });
    });

    ['stage-cam-pos-x', 'stage-cam-pos-y'].forEach(id => {
      const input = document.getElementById(id);
      if (!input) return;
      input.addEventListener('input', () => {
        const stage = AppState.activeSong?.customStage;
        if (!stage) return;
        ensureSongStageInitialized();
        const target = EditorState.selectedCamTarget || 'opponent';
        const val = parseFloat(input.value);
        if (!Number.isFinite(val)) return;
        if (id === 'stage-cam-pos-x') stage.cameraPositions[target].x = val;
        else stage.cameraPositions[target].y = val;
        stage.modified = true;
        scheduleStudioDraftSave();
      });
      input.addEventListener('change', () => {
        recordStudioHistory();
        syncStageCameraPositionControls();
      });
    });

    document.getElementById('btn-stage-cam-pos-reset')?.addEventListener('click', () => {
      const stage = AppState.activeSong?.customStage;
      if (!stage) return;
      recordStudioHistory();
      stage.cameraPositions = {
        opponent: { x: 460, y: 360 },
        center: { x: 640, y: 360 },
        player: { x: 820, y: 360 }
      };
      stage.modified = true;
      syncStageCameraPositionControls();
      scheduleStudioDraftSave();
    });


    function parseAtlasXmlOrJsonToAnimations(rawText) {
      const trimmed = rawText.trim();
      const animations = {};
      if (trimmed.startsWith('<')) {
        const doc = new DOMParser().parseFromString(trimmed, 'application/xml');
        doc.querySelectorAll('SubTexture').forEach(node => {
          const fullName = node.getAttribute('name') || '';
          const prefix = fullName.replace(/\d+$/, '').trim() || fullName;
          if (!prefix) return;
          if (!animations[prefix]) animations[prefix] = [];
          animations[prefix].push({
            name: fullName,
            x: parseInt(node.getAttribute('x'), 10) || 0,
            y: parseInt(node.getAttribute('y'), 10) || 0,
            width: parseInt(node.getAttribute('width'), 10) || 0,
            height: parseInt(node.getAttribute('height'), 10) || 0,
            frameX: parseInt(node.getAttribute('frameX'), 10) || 0,
            frameY: parseInt(node.getAttribute('frameY'), 10) || 0,
            frameWidth: parseInt(node.getAttribute('frameWidth'), 10) || parseInt(node.getAttribute('width'), 10) || 0,
            frameHeight: parseInt(node.getAttribute('frameHeight'), 10) || parseInt(node.getAttribute('height'), 10) || 0
          });
        });
      } else {
        const parsed = JSON.parse(trimmed);
        // Support Sparrow JSON / TexturePacker JSON / Adobe Animate spritemap1.json
        const sprites = parsed.ATLAS?.SPRITES || parsed.frames || parsed.SubTexture || [];
        if (Array.isArray(sprites)) {
          sprites.forEach(entry => {
            const s = entry.SPRITE || entry;
            const fullName = s.name || s.filename || '';
            const prefix = fullName.replace(/\d+$/, '').trim() || fullName;
            if (!prefix) return;
            if (!animations[prefix]) animations[prefix] = [];
            animations[prefix].push({
              name: fullName,
              x: Number(s.x ?? s.frame?.x) || 0,
              y: Number(s.y ?? s.frame?.y) || 0,
              width: Number(s.w ?? s.width ?? s.frame?.w) || 0,
              height: Number(s.h ?? s.height ?? s.frame?.h) || 0,
              frameX: Number(s.frameX ?? s.spriteSourceSize?.x) || 0,
              frameY: Number(s.frameY ?? s.spriteSourceSize?.y) || 0,
              frameWidth: Number(s.frameWidth ?? s.sourceSize?.w ?? s.w ?? s.width) || 0,
              frameHeight: Number(s.frameHeight ?? s.sourceSize?.h ?? s.h ?? s.height) || 0
            });
          });
        } else if (sprites && typeof sprites === 'object') {
          Object.entries(sprites).forEach(([fullName, data]) => {
            const prefix = fullName.replace(/\d+$/, '').trim() || fullName;
            if (!animations[prefix]) animations[prefix] = [];
            const f = data.frame || data;
            animations[prefix].push({
              name: fullName,
              x: Number(f.x) || 0,
              y: Number(f.y) || 0,
              width: Number(f.w ?? f.width) || 0,
              height: Number(f.h ?? f.height) || 0,
              frameX: Number(data.spriteSourceSize?.x ?? f.frameX) || 0,
              frameY: Number(data.spriteSourceSize?.y ?? f.frameY) || 0,
              frameWidth: Number(data.sourceSize?.w ?? f.frameWidth ?? f.w) || 0,
              frameHeight: Number(data.sourceSize?.h ?? f.frameHeight ?? f.h) || 0
            });
          });
        }
      }
      return animations;
    }

    function syncLinkedSpriteSheetsUI() {
      const song = AppState.activeSong;
      const target = EditorState.selectedCharTarget;
      const anchor = document.getElementById('ch-outer-outline-enabled')?.closest('div');
      if (!song || !anchor) return;

      let panel = document.getElementById('ch-linked-sheets-panel');
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'ch-linked-sheets-panel';
        panel.className = 'mt-3 space-y-2 rounded-xl border border-cyan-500/40 bg-slate-900/90 p-2.5 text-xs';
        anchor.insertAdjacentElement('afterend', panel);
      }

      const primarySheet = getCharacterSpriteSheet(song, target);
      panel.replaceChildren();

      const header = document.createElement('div');
      header.className = 'flex items-center justify-between';
      header.innerHTML = `<span class="font-bold text-cyan-300">Linked Sprite Sheets (Alt / Erect)</span>`;
      panel.appendChild(header);

      if (!primarySheet) {
        const hint = document.createElement('p');
        hint.className = 'text-[11px] text-slate-400';
        hint.textContent = 'Load a primary character sprite sheet first to link extra sheets (e.g., Erect/Alt dances).';
        panel.appendChild(hint);
        return;
      }

      if (!Array.isArray(primarySheet.linkedSheets)) primarySheet.linkedSheets = [];

      // List currently linked sheets
      primarySheet.linkedSheets.forEach((linked, idx) => {
        const item = document.createElement('div');
        item.className = 'flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-black/70 px-2 py-1.5';
        const animCount = Object.keys(linked.animations || {}).length;
        const info = document.createElement('div');
        info.className = 'min-w-0 flex-1 truncate text-[11px] text-slate-200';
        info.textContent = `${linked.name || `Linked Sheet #${idx + 1}`} (${animCount} anims)`;

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'rounded bg-rose-800 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700';
        removeBtn.textContent = 'Unlink';
        removeBtn.addEventListener('click', () => {
          recordStudioHistory();
          primarySheet.linkedSheets.splice(idx, 1);
          syncLinkedSpriteSheetsUI();
          if (typeof syncSpriteSheetControls === 'function') syncSpriteSheetControls();
          showToast('Unlinked sprite sheet.', '#ff3355');
        });
        item.append(info, removeBtn);
        panel.appendChild(item);
      });

      // Form to link a new sheet (PNG + XML/JSON)
      const form = document.createElement('div');
      form.className = 'space-y-1.5 pt-1 border-t border-slate-800';

      const pngInput = document.createElement('input');
      pngInput.type = 'file';
      pngInput.accept = 'image/png,image/webp';
      pngInput.className = 'block w-full text-[11px] text-slate-300';

      const formatSelect = document.createElement('select');
      formatSelect.className = 'w-full rounded border border-slate-600 bg-black px-2 py-1 text-[11px] text-cyan-200';
      formatSelect.innerHTML = `
        <option value="sparrow">Sparrow / 2-File Atlas (1 PNG + 1 XML/JSON)</option>
        <option value="animate3">3-File Texture Atlas (1 PNG + 2 JSONs)</option>
      `;

      const dataLabel = document.createElement('div');
      dataLabel.className = 'text-[11px] text-slate-300';
      dataLabel.textContent = '2. Atlas XML / JSON:';

      const dataInput = document.createElement('input');
      dataInput.type = 'file';
      dataInput.accept = '.xml,.json,text/xml,application/json';
      dataInput.multiple = false;
      dataInput.className = 'block w-full text-[11px] text-slate-300';

      const secondJsonLabel = document.createElement('div');
      secondJsonLabel.className = 'hidden text-[11px] text-slate-300';
      secondJsonLabel.textContent = '3. Spritemap JSON (spritemap1.json):';

      const secondJsonInput = document.createElement('input');
      secondJsonInput.type = 'file';
      secondJsonInput.accept = '.json,application/json';
      secondJsonInput.className = 'hidden block w-full text-[11px] text-slate-300';

      formatSelect.addEventListener('change', () => {
        const isAnimate3 = formatSelect.value === 'animate3';
        dataInput.value = '';
        secondJsonInput.value = '';
        dataLabel.textContent = isAnimate3
          ? '2. Animation JSON (Animation.json):'
          : '2. Atlas XML / JSON:';
        dataInput.accept = isAnimate3 ? '.json,application/json' : '.xml,.json,text/xml,application/json';
        secondJsonLabel.classList.toggle('hidden', !isAnimate3);
        secondJsonInput.classList.toggle('hidden', !isAnimate3);
      });

      const altPrefixWrap = document.createElement('label');
      altPrefixWrap.className = 'flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer';
      const altPrefixChk = document.createElement('input');
      altPrefixChk.type = 'checkbox';
      altPrefixChk.checked = true;
      altPrefixChk.className = 'accent-amber-400';
      altPrefixWrap.append(altPrefixChk, document.createTextNode('Auto-append "-alt" to poses (for Erect / Alt toggle)'));

      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'w-full rounded-lg bg-cyan-600 px-2.5 py-1.5 font-bold text-black hover:bg-cyan-500';
      linkBtn.textContent = '+ Link Extra Sheet';
      linkBtn.addEventListener('click', async () => {
        const pngFile = pngInput.files?.[0];
        const firstDataFile = dataInput.files?.[0];
        const secondDataFile = secondJsonInput.files?.[0];
        const isAnimate3 = formatSelect.value === 'animate3';

        if (!pngFile || !firstDataFile || (isAnimate3 && !secondDataFile)) {
          showToast(
            isAnimate3
              ? '3-File Texture Atlas requires 1 PNG and 2 JSON files (Animation.json + spritemap1.json).'
              : 'Select 1 PNG image and 1 XML/JSON atlas file.',
            '#ff3355'
          );
          return;
        }
        try {
          let parsedAnims = {};
          if (isAnimate3) {
            const parsedA = JSON.parse(await firstDataFile.text());
            const parsedB = JSON.parse(await secondDataFile.text());
            const animJson = (parsedA.ANIMATION || parsedA.SYMBOL_DICTIONARY) ? parsedA : parsedB;
            const mapJson = parsedA.ATLAS ? parsedA : parsedB;
            if (!animJson.ANIMATION && !animJson.SYMBOL_DICTIONARY) {
              throw new Error('Missing Animation.json (expected ANIMATION or SYMBOL_DICTIONARY).');
            }
            if (!mapJson.ATLAS) {
              throw new Error('Missing spritemap1.json (expected ATLAS).');
            }
            parsedAnims = typeof parseAdobeAnimate3FileAtlas === 'function'
              ? parseAdobeAnimate3FileAtlas(animJson, mapJson)
              : parseAtlasXmlOrJsonToAnimations(JSON.stringify(mapJson));
          } else {
            const text = await firstDataFile.text();
            parsedAnims = parseAtlasXmlOrJsonToAnimations(text);
          }

          const animKeys = Object.keys(parsedAnims);
          if (!animKeys.length) {
            showToast('No animation frames found in that XML/JSON file.', '#ff3355');
            return;
          }

          const finalAnims = {};
          animKeys.forEach(key => {
            const targetKey = altPrefixChk.checked && !key.toLowerCase().includes('alt')
              ? `${key}-alt`
              : key;
            finalAnims[targetKey] = parsedAnims[key];
          });

          const pngUrl = URL.createObjectURL(pngFile);
          recordStudioHistory();
          primarySheet.linkedSheets.push({
            name: pngFile.name.replace(/\.[^.]+$/, ''),
            pngUrl,
            animations: finalAnims,
            animationSettings: {},
            frameRate: primarySheet.frameRate || 24,
            offsetX: primarySheet.offsetX || 0,
            offsetY: primarySheet.offsetY || 0,
            scaleX: primarySheet.scaleX || 1,
            scaleY: primarySheet.scaleY || 1,
            flipX: Boolean(primarySheet.flipX)
          });

          pngInput.value = '';
          dataInput.value = '';
          secondJsonInput.value = '';
          syncLinkedSpriteSheetsUI();
          if (typeof syncSpriteSheetControls === 'function') syncSpriteSheetControls();
          updateStudioCustomBadge();
          showToast(`Linked ${Object.keys(finalAnims).length} animations from ${pngFile.name}!`, '#26ff6b');
        } catch (err) {
          console.error('Failed to link sprite sheet:', err);
          showToast(`Link failed: ${err.message}`, '#ff3355');
        }
      });

      form.append(
        formatSelect,
        document.createTextNode('1. Extra Sheet PNG:'), pngInput,
        dataLabel, dataInput,
        secondJsonLabel, secondJsonInput,
        altPrefixWrap, linkBtn
      );
      panel.appendChild(form);
    }

    function getStrumLineCharacterLabel(song, line, index = 0) {
      if (!line) return `Strumline ${index + 1}`;
      const metaName = song?.customCharacters?.meta?.[line.id]?.characterName;
      const sheetName = song?.customCharacters?.spriteSheets?.[line.id]?.characterName;
      const customCharName = (metaName || sheetName || '').trim();
      if (customCharName) return customCharName;
      if (line.characterName && line.characterName.trim()) return line.characterName.trim();
      if (line.id === 'opponent') return song?.opponent || 'Opponent';
      if (line.id === 'player') return 'Boyfriend';
      if (line.id === 'gf' || line.isGfStrum) return 'GF';
      return getStrumLineDisplayName(line, index);
    }

    function syncStrumLineControls() {
      const song = AppState.activeSong;
      const lines = getSongStrumLines(song);
      const select = document.getElementById('ed-strumline-select');
      const headers = document.getElementById('ed-strumline-headers');
      const targetSelections = {};
      ['ed-paste-to-line', 'ed-move-to-line'].forEach(id => {
        const targetSelect = document.getElementById(id);
        if (targetSelect) targetSelections[id] = targetSelect.value;
      });
      select.replaceChildren();
      headers.replaceChildren();
      ['ed-paste-to-line', 'ed-move-to-line'].forEach(id => {
        const targetSelect = document.getElementById(id);
        if (targetSelect) targetSelect.replaceChildren();
      });
      if (!lines.some(line => line.id === EditorState.selectedStrumLineId)) {
        EditorState.selectedStrumLineId = lines[0].id;
      }
      lines.forEach((line, index) => {
        const option = document.createElement('option');
        option.value = line.id;
        option.textContent = `${index + 1}. ${getStrumLineDisplayName(line, index)} (${line.attachment}${line.playable ? ', playable' : ''})`;
        select.appendChild(option);
        ['ed-paste-to-line', 'ed-move-to-line'].forEach(id => {
          const targetSelect = document.getElementById(id);
          if (!targetSelect) return;
          const targetOption = document.createElement('option');
          targetOption.value = line.id;
          targetOption.textContent = `${index + 1}. ${getStrumLineDisplayName(line, index)}`;
          targetSelect.appendChild(targetOption);
        });

        const header = document.createElement('div');
        const isSelected = line.id === EditorState.selectedStrumLineId;
        const color = line.attachment === 'player' ? 'text-cyan-300' : line.attachment === 'custom' ? 'text-amber-300' : 'text-purple-300';
        header.className = `flex-[4] min-w-0 text-center border-r border-slate-700 ${color} ${isSelected ? 'bg-white/10' : ''}`;
        const iconWrap = document.createElement('div');
        iconWrap.className = 'flex h-9 items-center justify-center gap-1.5 pt-1.5';
        const iconImage = document.createElement('img');
        const iconFallback = document.createElement('span');
        const iconConfig = getHealthIcon(song, line.id);
        const characterName = getStrumLineCharacterLabel(song, line, index);
        iconImage.className = 'h-8 w-8 rounded-md border border-slate-600 bg-black/50 object-cover object-left';
        iconImage.alt = `${characterName} character icon`;
        iconImage.draggable = false;
        iconImage.addEventListener('error', () => {
          iconImage.classList.add('hidden');
          iconFallback.classList.remove('hidden');
        }, { once: true });
        iconFallback.className = 'hidden h-8 w-8 rounded-md border border-slate-600 bg-slate-800 text-white font-bold leading-8';
        iconFallback.textContent = characterName.slice(0, 1).toUpperCase();
        if (iconConfig.image) iconImage.src = iconConfig.image;
        else {
          iconImage.classList.add('hidden');
          iconFallback.classList.remove('hidden');
        }
        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        const isPreviewOpen = Boolean(EditorState.charPreviewWindows && EditorState.charPreviewWindows[line.id]?.open);
        previewBtn.title = `Toggle ${characterName} animation window`;
        previewBtn.setAttribute('aria-pressed', String(isPreviewOpen));
        previewBtn.className = `h-7 px-1.5 rounded-md border text-[10px] font-mono-code font-bold transition-colors ${
          isPreviewOpen
            ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
            : 'bg-slate-900/90 border-slate-600 text-slate-300 hover:border-slate-400 hover:text-white'
        }`;
        previewBtn.textContent = 'ANIM';
        previewBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleChartCharPreviewWindow(line.id, index);
        });
        iconWrap.append(iconImage, iconFallback, previewBtn);
        const title = document.createElement('div');
        title.className = 'px-2 pt-1.5 font-bold truncate';
        const role = getStrumLineCharacterLabel(song, line, index).toUpperCase();
        const status = line.attachment === 'custom' ? line.playable ? 'PLAYABLE' : 'CPU' : '';
        title.textContent = `STRUM ${index + 1} · ${role}${status ? ` · ${status}` : ''}`;
        const lanes = document.createElement('div');
        lanes.className = 'grid grid-cols-4 py-1 text-[10px] text-slate-400';
        ['1', '2', '3', '4'].forEach(label => {
          const lane = document.createElement('span');
          lane.textContent = label;
          lanes.appendChild(lane);
        });
        header.append(iconWrap, title, lanes);
        headers.appendChild(header);
      });
      const eventHeader = document.createElement('div');
      eventHeader.className = 'sticky right-0 z-20 bg-[#120e24] w-[56px] min-w-[56px] max-w-[56px] shrink-0 text-center border-l-2 border-amber-400/70 text-amber-300 shadow-[-4px_0_10px_rgba(0,0,0,0.65)]';
      eventHeader.innerHTML = '<div class="px-1 pt-1.5 font-bold">EVENTS</div><div class="py-1 text-[10px]">●</div>';
      headers.appendChild(eventHeader);
      syncIconTargetOptions();
      select.value = EditorState.selectedStrumLineId;
      ['ed-paste-to-line', 'ed-move-to-line'].forEach(id => {
        const targetSelect = document.getElementById(id);
        if (!targetSelect) return;
        const targetId = targetSelections[id];
        targetSelect.value = lines.some(line => line.id === targetId) ? targetId : EditorState.selectedStrumLineId;
      });
      const line = lines.find(item => item.id === EditorState.selectedStrumLineId) || lines[0];
      document.getElementById('ed-line-attachment').value = line.attachment;
      document.getElementById('ed-line-playable').checked = line.playable;
      document.getElementById('ed-line-playable').disabled = line.attachment !== 'custom';
      document.getElementById('ed-line-x').value = Math.round((line.x ?? (line.attachment === 'opponent' ? 0.24 : line.attachment === 'player' ? 0.76 : 0.5)) * 100);
      document.getElementById('ed-line-x').disabled = line.attachment !== 'custom';
      const linePreset = line.id === 'opponent'
        ? song.customCharacters && song.customCharacters.opponentPreset || line.preset
        : line.id === 'player'
          ? song.customCharacters && song.customCharacters.playerPreset || line.preset
          : line.preset;
      document.getElementById('ed-line-character-preset').value = linePreset || (line.attachment === 'player' ? 'bf' : 'dad');
      const midScrollEl = document.getElementById('ed-disable-middle-scroll');
      midScrollEl.checked = Boolean(song.disableMiddleScroll);

      // Linked Audio Track selector for the currently selected strumline character
      let trackLinkWrap = document.getElementById('ed-strumline-audio-wrap');
      if (!trackLinkWrap && midScrollEl && midScrollEl.parentElement) {
        trackLinkWrap = document.createElement('label');
        trackLinkWrap.id = 'ed-strumline-audio-wrap';
        trackLinkWrap.className = 'flex items-center gap-1.5 text-xs text-slate-200';
        const labelSpan = document.createElement('span');
        labelSpan.className = 'text-emerald-300 font-bold';
        labelSpan.textContent = 'Linked Audio:';
        const trackSel = document.createElement('select');
        trackSel.id = 'ed-strumline-audio-select';
        trackSel.className = 'rounded-lg border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-white';
        trackSel.addEventListener('change', e => {
          const curSong = AppState.activeSong;
          const activeLine = getSelectedStrumLine();
          if (!curSong || !activeLine) return;
          recordStudioHistory();
          const chosenTrackId = e.target.value;
          const tracks = ensureSongAudioTracks(curSong);
          tracks.forEach(t => {
            if (t.strumLineId === activeLine.id) t.strumLineId = '';
          });
          if (chosenTrackId) {
            const chosen = tracks.find(t => t.id === chosenTrackId);
            if (chosen) chosen.strumLineId = activeLine.id;
          }
          activeLine.audioTrackId = chosenTrackId || '';
          scheduleStudioDraftSave();
        });
        trackLinkWrap.append(labelSpan, trackSel);
        midScrollEl.parentElement.insertAdjacentElement('beforebegin', trackLinkWrap);
      }

      const trackSelEl = document.getElementById('ed-strumline-audio-select');
      if (trackSelEl) {
        const tracks = ensureSongAudioTracks(song);
        trackSelEl.replaceChildren();
        const noneOpt = document.createElement('option');
        noneOpt.value = '';
        noneOpt.textContent = 'None (No Mute on Miss)';
        trackSelEl.appendChild(noneOpt);

        tracks.forEach((track, idx) => {
          const opt = document.createElement('option');
          opt.value = track.id;
          const label = track.name || (idx === 0 ? 'Inst' : idx === 1 ? 'Vocals' : `Track ${idx + 1}`);
          opt.textContent = `${idx + 1}. ${label}`;
          trackSelEl.appendChild(opt);
        });

        const linkedTrack = tracks.find(t => t.strumLineId === line.id || t.id === line.audioTrackId);
        trackSelEl.value = linkedTrack ? linkedTrack.id : '';
      }
      let startBlackoutEl = document.getElementById('ed-start-blackout');
      if (!startBlackoutEl && midScrollEl && midScrollEl.parentElement) {
        const lbl = document.createElement('label');
        lbl.className = midScrollEl.parentElement.className || 'flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer';
        startBlackoutEl = document.createElement('input');
        startBlackoutEl.type = 'checkbox';
        startBlackoutEl.id = 'ed-start-blackout';
        startBlackoutEl.className = midScrollEl.className;
        startBlackoutEl.addEventListener('change', e => {
          recordStudioHistory();
          AppState.activeSong.startBlackout = e.target.checked;
        });
        lbl.append(startBlackoutEl, document.createTextNode('Start Blackout'));
        midScrollEl.parentElement.insertAdjacentElement('afterend', lbl);
      }
      if (startBlackoutEl) startBlackoutEl.checked = Boolean(song.startBlackout);

      let startBarsEl = document.getElementById('ed-start-black-bars');
      if (!startBarsEl && startBlackoutEl && startBlackoutEl.parentElement) {
        const lbl = document.createElement('label');
        lbl.className = startBlackoutEl.parentElement.className || 'flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer';
        startBarsEl = document.createElement('input');
        startBarsEl.type = 'checkbox';
        startBarsEl.id = 'ed-start-black-bars';
        startBarsEl.className = startBlackoutEl.className;
        startBarsEl.addEventListener('change', e => {
          recordStudioHistory();
          AppState.activeSong.startBlackBars = e.target.checked;
          scheduleStudioDraftSave();
        });
        lbl.append(startBarsEl, document.createTextNode('Start Black Bars'));
        startBlackoutEl.parentElement.insertAdjacentElement('afterend', lbl);
      }
      if (startBarsEl) startBarsEl.checked = Boolean(song.startBlackBars);
      const spritesOnlyEl = document.getElementById('ed-sprites-only');
      if (spritesOnlyEl) spritesOnlyEl.closest('label')?.remove();

      const nonGfCount = typeof countNonGfStrumLines === 'function'
        ? countNonGfStrumLines(lines)
        : lines.filter(l => l && l.id !== 'gf' && !l.isGfStrum).length;
      const addStrumBtn = document.getElementById('ed-add-strumline');
      if (addStrumBtn) addStrumBtn.disabled = nonGfCount >= MAX_STRUMLINES;
      document.getElementById('ed-remove-strumline').disabled = lines.length <= 1;

      if (addStrumBtn && !document.getElementById('ed-add-gf-strum')) {
        const gfBtn = document.createElement('button');
        gfBtn.type = 'button';
        gfBtn.id = 'ed-add-gf-strum';
        gfBtn.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-500 text-white font-mono-code font-bold text-xs disabled:opacity-40';
        gfBtn.textContent = '+ GF STRUM';
        gfBtn.addEventListener('click', openGfStrumModal);
        addStrumBtn.insertAdjacentElement('afterend', gfBtn);
      }
      const gfBtnEl = document.getElementById('ed-add-gf-strum');
      if (gfBtnEl) {
        const hasGf = lines.some(l => l && (l.id === 'gf' || l.isGfStrum));
        gfBtnEl.disabled = hasGf;
        gfBtnEl.textContent = hasGf ? 'GF STRUM ADDED' : '+ GF STRUM';
      }

      let gfVisWrap = document.getElementById('ed-gf-visible-wrap');
      const isGfSelected = Boolean(line && (line.id === 'gf' || line.isGfStrum));
      if (!gfVisWrap && midScrollEl && midScrollEl.parentElement) {
        gfVisWrap = document.createElement('label');
        gfVisWrap.id = 'ed-gf-visible-wrap';
        gfVisWrap.className = 'hidden flex items-center gap-1.5 text-xs text-pink-200 cursor-pointer';
        const gfVisChk = document.createElement('input');
        gfVisChk.type = 'checkbox';
        gfVisChk.id = 'ed-gf-visible';
        gfVisChk.className = midScrollEl.className;
        gfVisChk.addEventListener('change', e => {
          const activeLine = getSelectedStrumLine();
          if (!activeLine) return;
          recordStudioHistory();
          activeLine.visible = e.target.checked;
          scheduleStudioDraftSave();
        });
        gfVisWrap.append(gfVisChk, document.createTextNode('GF Strum Visible'));
        midScrollEl.parentElement.insertAdjacentElement('afterend', gfVisWrap);
      }
      if (gfVisWrap) {
        gfVisWrap.classList.toggle('hidden', !isGfSelected);
        const gfVisChk = document.getElementById('ed-gf-visible');
        if (gfVisChk) gfVisChk.checked = line.visible !== false;
      }

      syncEventControls();
    }

    function addGfStrumLineToSong(visibleInGame = false) {
      const song = AppState.activeSong;
      if (!song) return;
      const lines = ensureSongStrumLines(song);
      if (lines.some(l => l && (l.id === 'gf' || l.isGfStrum))) {
        showToast('Only one GF Strum is allowed per song.', '#ffe600');
        return;
      }

      recordStudioHistory();
      const gfLine = {
        id: 'gf',
        isGfStrum: true,
        attachment: 'custom',
        x: 0.5,
        playable: false,
        visible: Boolean(visibleInGame),
        preset: 'dad',
        characterName: 'gf'
      };
      const playerIdx = lines.findIndex(l => l && l.id === 'player');
      if (playerIdx > 0) lines.splice(playerIdx, 0, gfLine);
      else lines.push(gfLine);

      if (!song.customCharacters) song.customCharacters = {};
      if (!song.customCharacters.lines) song.customCharacters.lines = {};
      song.customCharacters.lines.gf = createDefaultCharacterParts('dad', song);
      song.customCharacters.linesModified = true;

      if (!song.customStage || !Array.isArray(song.customStage.items)) {
        song.customStage = createDefaultStageData(song);
      }
      if (!song.customStage.items.some(item => item && item.lineId === 'gf')) {
        const oppIdx = song.customStage.items.findIndex(it => it && it.type === 'character');
        const gfStageItem = {
          id: 'char-gf',
          type: 'character',
          role: 'custom',
          lineId: 'gf',
          name: 'GF Character',
          x: 640,
          y: 500,
          scaleX: 1,
          scaleY: 1,
          scrollX: 1,
          scrollY: 1,
          opacity: 1,
          coordinateSpace: 'vslice'
        };
        if (oppIdx >= 0) song.customStage.items.splice(oppIdx, 0, gfStageItem);
        else song.customStage.items.push(gfStageItem);
      }
      song.customStage.modified = true;

      EditorState.selectedStrumLineId = 'gf';
      syncStrumLineControls();
      if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
      updateStudioCustomBadge();
      SoundEngine.playEditorSFX('strumUnlock');
      showToast(
        `Added GF Strum (${visibleInGame ? 'Visible' : 'Hidden'} in gameplay)! Edit GF in the Character tab.`,
        '#ff2a85'
      );
    }

    function openGfStrumModal() {
      const song = AppState.activeSong;
      if (!song) return;
      const lines = getSongStrumLines(song);
      if (lines.some(l => l && (l.id === 'gf' || l.isGfStrum))) {
        showToast('Only one GF Strum is allowed per song.', '#ffe600');
        return;
      }

      let modal = document.getElementById('modal-gf-strum-setup');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-gf-strum-setup';
        modal.className = 'fixed inset-0 z-[130] hidden items-center justify-center bg-black/80 p-4 backdrop-blur-sm';
        modal.innerHTML = `
          <div class="w-full max-w-sm rounded-2xl border-2 border-pink-500 bg-[#120e24] p-5 text-white shadow-2xl space-y-4">
            <div class="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 class="font-display text-base text-pink-400">ADD GF STRUM</h3>
              <button type="button" id="btn-gf-modal-close" class="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300 hover:bg-rose-600 hover:text-white">✕</button>
            </div>
            <p class="text-xs text-slate-300 leading-relaxed">
              Should the <strong class="text-pink-300">GF Strumline</strong> receptors and notes be visible on screen during gameplay?
              <span class="block mt-1 text-[11px] text-slate-400">(Hidden GF strums still play GF's animations in the background without showing arrows.)</span>
            </p>
            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <button type="button" id="btn-gf-strum-visible" class="btn-fnf py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-display text-xs">
                VISIBLE
              </button>
              <button type="button" id="btn-gf-strum-hidden" class="btn-fnf py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-pink-500/60 text-pink-200 font-display text-xs">
                HIDDEN
              </button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);

        const closeModal = () => {
          modal.classList.add('hidden');
          modal.classList.remove('flex');
        };
        document.getElementById('btn-gf-modal-close').addEventListener('click', closeModal);
        document.getElementById('btn-gf-strum-visible').addEventListener('click', () => {
          closeModal();
          addGfStrumLineToSong(true);
        });
        document.getElementById('btn-gf-strum-hidden').addEventListener('click', () => {
          closeModal();
          addGfStrumLineToSong(false);
        });
      }

      modal.classList.remove('hidden');
      modal.classList.add('flex');
      SoundEngine.playEditorSFX('scroll');
    }

    function getSelectedStrumLine() {
      return getSongStrumLines(AppState.activeSong).find(line => line.id === EditorState.selectedStrumLineId) || null;
    }

    //aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
    const CODENAME_EVENT_ICONS = {
      'play-animation': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Play%20Animation.png',
      'toggle-alt-idle': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Alt%20Animation%20Toggle.png',
      'play-video': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Video%20Event.png',
      'play-sound': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Playsound.png',
      'blackout': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/blackout%20toggle.png',
      'black-bars': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/cinematicBars.png',
      'cover-slide': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/coverSlide.png',
      'pixelate-black': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/pixelateToBlack.png',
      'subtitle': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Subtitle.png',
      'subtitle': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Subtitle.png',
      'stage-event': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/stageEvent.png',
      'camera-flash': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Camera%20Flash.png',
      'camera-movement': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Camera%20Movement.png',
      'camera-position': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Camera%20Position.png',
      'camera-zoom': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Camera%20Zoom.png',
      'saw-attack': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/sawAttack.png',
      'change-shader': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/shader.png',
      'strumline-editor': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Strumline%20Editor.png',
      'icon-change': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/iconSwitch.png',
      'add-camera-zoom': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Add%20Camera%20Zoom.png',
      'character-focus': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/cameraFocus.png',
      'notes-burst': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/noteBurst.png',
      'element-flash': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/elementFlash.png',
      '__unknown__': 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/images/editor/charter/event-icons/Unknown.png'
    };

    const loadedEventIconCache = {};
    function getCodenameEventIcon(type) {
      const key = CODENAME_EVENT_ICONS[type] ? type : '__unknown__';
      const url = CODENAME_EVENT_ICONS[key];
      if (!loadedEventIconCache[key]) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = url;
        loadedEventIconCache[key] = img;
      }
      return loadedEventIconCache[key];
    }
    Object.keys(CODENAME_EVENT_ICONS).forEach(getCodenameEventIcon);

    function getEventDisplayIconSource(ev, song = AppState.activeSong) {
      if (ev && ev.type === 'character-focus' && ev.lineId === 'center') {
        const centerUrl = CODENAME_EVENT_ICONS['camera-movement'] || CODENAME_EVENT_ICONS['camera-position'];
        return { url: centerUrl, img: getCodenameEventIcon('camera-movement'), isSheet: false, side: null };
      }
      if (ev && ev.type === 'character-focus' && song) {
        const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
        const targetId = lines.some(l => l.id === ev.lineId) ? ev.lineId : (lines[0]?.id || 'opponent');
        const iconCfg = typeof getHealthIcon === 'function' ? getHealthIcon(song, targetId) : null;
        if (iconCfg && iconCfg.image) {
          const img = typeof getHealthIconImage === 'function' ? getHealthIconImage(iconCfg.image, targetId) : null;
          const isSheet = Boolean(
            iconCfg.preset === 'dad' || iconCfg.preset === 'bf' || iconCfg.preset === 'spooky' ||
            (img && img.complete && img.naturalWidth > 0 &&
              (isGifHealthIcon(iconCfg.image) || img.naturalWidth === img.naturalHeight * 2))
          );
          return { url: iconCfg.image, img, isSheet, side: targetId };
        }
      }
      const fallbackUrl = CODENAME_EVENT_ICONS[ev?.type] || CODENAME_EVENT_ICONS['__unknown__'];
      return { url: fallbackUrl, img: getCodenameEventIcon(ev?.type), isSheet: false, side: null };
    }

    const EVENT_TIMELINE_META = {
      'play-animation': {
        color: '#26ff6b',
        colorName: 'Green',
        label: 'Character Animation Duration'
      },
      'play-video': {
        color: '#ff2a85',
        colorName: 'Pink',
        label: 'Video Playback Duration'
      },
      'blackout': {
        color: '#ffe600',
        colorName: 'Yellow',
        label: 'Blackout Fade Time'
      },
      'black-bars': {
        color: '#94a3b8',
        colorName: 'Silver',
        label: 'Black Bars Slide Duration'
      },
      'subtitle': {
        color: '#00f0ff',
        colorName: 'Cyan',
        label: 'Subtitle Time (Seconds)'
      },
      'play-sound': {
        color: '#38bdf8',
        colorName: 'Sky Blue',
        label: 'Sound Effect Duration'
      },
      'camera-flash': {
        color: '#ff5555',
        colorName: 'Red',
        label: 'Flash Duration'
      },
      'stage-event': {
        color: '#ffffff',
        colorName: 'White',
        label: 'Stage Opacity / Position / Anim Time (Purple = Position)'
      },
      'character-focus': {
        color: '#38bdf8',
        colorName: 'Cyan',
        label: 'Character Focus Pan Duration'
      },
      'camera-movement': {
        color: '#38bdf8',
        colorName: 'Cyan',
        label: 'Camera Pan Duration'
      },
      'camera-position': {
        color: '#22d3ee',
        colorName: 'Cyan',
        label: 'Camera Position Tween Duration'
      },
      'camera-zoom': {
        color: '#34d399',
        colorName: 'Emerald',
        label: 'Camera Zoom Tween Duration'
      },
      'add-camera-zoom': {
        color: '#fbbf24',
        colorName: 'Amber',
        label: 'Add Camera Zoom Return Duration'
      },
      'saw-attack': {
        color: '#ff3355',
        colorName: 'Red',
        label: 'Saw Sequence Duration (Beats)'
      },
      'cover-slide': {
        color: '#a855f7',
        colorName: 'Purple',
        label: 'Cover Slide Duration (Time ÷ Speed)'
      },
      'pixelate-black': {
        color: '#f59e0b',
        colorName: 'Amber',
        label: 'Pixelate to Black Duration'
      },
      'change-shader': {
        color: '#e879f9',
        colorName: 'Magenta',
        label: 'Shader Tween Duration'
      },
      'icon-change': {
        color: '#38bdf8',
        colorName: 'Sky Blue',
        label: 'Health Bar Icon Swap'
      },
      'strumline-editor': {
        color: '#fb923c',
        colorName: 'Orange',
        label: 'Strumline Position / Opacity Tween'
      },
      'element-flash': {
        color: '#38bdf8',
        colorName: 'Sky Blue',
        label: 'Element Flash Fade-Out Time'
      },
      'notes-burst': {
        color: '#c24bff',
        colorName: 'Purple',
        label: 'Notes Burst Duration (0.8s)'
      }
    };


    const eventSoundDurationCache = new Map();
    function getCachedEventSoundDurationMs(url) {
      if (!url || typeof url !== 'string') return 0;
      const entry = eventSoundDurationCache.get(url);
      if (entry) return entry.durationMs || 0;

      const record = { durationMs: 0 };
      eventSoundDurationCache.set(url, record);
      const aud = new Audio();
      aud.preload = 'metadata';
      aud.src = url;
      aud.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(aud.duration) && aud.duration > 0) {
          record.durationMs = aud.duration * 1000;
        }
      }, { once: true });
      return 0;
    }

    const eventVideoDurationCache = new Map();
    function getCachedEventVideoDurationMs(url) {
      if (!url || typeof url !== 'string') return 0;
      const entry = eventVideoDurationCache.get(url);
      if (entry) return entry.durationMs || 0;

      const record = { durationMs: 0 };
      eventVideoDurationCache.set(url, record);
      const vid = document.createElement('video');
      vid.preload = 'metadata';
      vid.muted = true;
      vid.src = url;
      vid.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          record.durationMs = vid.duration * 1000;
        }
      }, { once: true });
      return 0;
    }

    function getTimedEventSegments(ev, song, stageItems) {
      if (!ev || !ev.type) return [];
      const segments = [];

      if (ev.type === 'play-animation') {
        let sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, ev.lineId) : null;
        if (typeof ev.lineId === 'string' && ev.lineId.startsWith('att:')) {
          const parts = ev.lineId.split(':');
          const ownerSheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, parts[1]) : null;
          const attId = parts.slice(2).join(':');
          sheet = Array.isArray(ownerSheet?.attachments)
            ? ownerSheet.attachments.find(a => a && (a.id === attId || a.name === attId)) || null
            : null;
        }
        const animName = ev.animation || 'idle';
        const animSettings = sheet && sheet.animationSettings ? sheet.animationSettings[animName] : null;
        const isLooped = Boolean(animSettings && animSettings.looped === true);
        const endSec = Number(ev.endTime);

        if (isLooped && Number.isFinite(endSec) && endSec > 0) {
          segments.push({
            ...EVENT_TIMELINE_META['play-animation'],
            label: 'Looped Animation End Time',
            durationMs: endSec * 1000
          });
        } else {
          const mergedAnims = typeof getMergedSheetAnimations === 'function'
            ? getMergedSheetAnimations(sheet)
            : (sheet && sheet.animations ? sheet.animations : null);
          const frames = mergedAnims ? mergedAnims[animName] : null;
          if (Array.isArray(frames) && frames.length > 0) {
            const sourceSheet = typeof resolveAnimationSourceSheet === 'function'
              ? resolveAnimationSourceSheet(sheet, animName)
              : sheet;
            const fps = Number(animSettings && animSettings.fps) > 0
              ? Number(animSettings.fps)
              : (Number(sourceSheet.fps || sourceSheet.frameRate) > 0 ? Number(sourceSheet.fps || sourceSheet.frameRate) : 24);
            const ms = (frames.length / fps) * 1000;
            if (ms > 0) {
              segments.push({ ...EVENT_TIMELINE_META['play-animation'], durationMs: ms });
            }
          }
        }
      } else if (ev.type === 'play-video') {
        const ms = getCachedEventVideoDurationMs(ev.videoUrl);
        if (ms > 0) {
          segments.push({ ...EVENT_TIMELINE_META['play-video'], durationMs: ms });
        }
      } else if (ev.type === 'play-sound') {
        if (!ev.stopSounds) {
          const pitch = Number(ev.pitch) > 0 ? Number(ev.pitch) : 1;
          const ms = getCachedEventSoundDurationMs(ev.soundUrl) / pitch;
          if (ms > 0) {
            segments.push({ ...EVENT_TIMELINE_META['play-sound'], durationMs: ms });
          }
        }
      } else if (ev.type === 'blackout') {
        const fadeSec = Number(ev.fadeTime);
        if (Number.isFinite(fadeSec) && fadeSec > 0) {
          segments.push({ ...EVENT_TIMELINE_META['blackout'], durationMs: fadeSec * 1000 });
        }
      } else if (ev.type === 'pixelate-black') {
        const durSec = Number(ev.duration);
        if (!ev.disable && Number.isFinite(durSec) && durSec > 0) {
          segments.push({ ...EVENT_TIMELINE_META['pixelate-black'], durationMs: durSec * 1000 });
        }
      } else if (ev.type === 'cover-slide') {
        const rawSec = Number(ev.duration ?? 0.6);
        const speed = Number(ev.speed) > 0 ? Number(ev.speed) : 1;
        const effectiveSec = rawSec / speed;
        if (Number.isFinite(effectiveSec) && effectiveSec > 0) {
          segments.push({ ...EVENT_TIMELINE_META['cover-slide'], durationMs: effectiveSec * 1000 });
        }
      } else if (ev.type === 'change-shader') {
        const durSec = Number(ev.duration);
        if (Number.isFinite(durSec) && durSec > 0 && ev.ease !== 'instant') {
          segments.push({ ...EVENT_TIMELINE_META['change-shader'], durationMs: durSec * 1000 });
        }
      } else if (ev.type === 'strumline-editor') {
        if (ev.editPos && Number(ev.posSpeed) > 0 && ev.posEase !== 'instant') {
          segments.push({ color: '#fb923c', colorName: 'Orange', label: 'Strumline Move Time', durationMs: Number(ev.posSpeed) * 1000 });
        }
        if (ev.editOpacity && Number(ev.opacitySpeed) > 0 && ev.opacityEase !== 'instant') {
          segments.push({ color: '#00f0ff', colorName: 'Cyan', label: 'Strumline Opacity Time', durationMs: Number(ev.opacitySpeed) * 1000 });
        }
      } else if (ev.type === 'element-flash') {
        const durSec = Number(ev.duration);
        if (Number.isFinite(durSec) && durSec > 0 && ev.ease !== 'instant') {
          segments.push({ ...EVENT_TIMELINE_META['element-flash'], durationMs: durSec * 1000 });
        }
      } else if (ev.type === 'notes-burst') {
        const durSec = Number.isFinite(Number(ev.duration)) && Number(ev.duration) > 0 ? Number(ev.duration) : 0.8;
        segments.push({ ...EVENT_TIMELINE_META['notes-burst'], durationMs: durSec * 1000 });
      } else if (ev.type === 'icon-change' && ev.changeHealthbarOpacity) {
        const durSec = Number(ev.hbDuration);
        if (Number.isFinite(durSec) && durSec > 0 && ev.hbEase !== 'instant') {
          segments.push({ color: '#38bdf8', colorName: 'Sky Blue', label: 'Healthbar & Text Opacity Time', durationMs: durSec * 1000 });
        }

      } else if (ev.type === 'subtitle') {
        const durSec = Number(ev.duration);
        if (Number.isFinite(durSec) && durSec > 0) {
          segments.push({ ...EVENT_TIMELINE_META['subtitle'], durationMs: durSec * 1000 });
        }
      } else if (ev.type === 'camera-flash') {
        const flashSec = Number(ev.duration);
        if (Number.isFinite(flashSec) && flashSec > 0) {
          segments.push({
            color: ev.color || EVENT_TIMELINE_META['camera-flash'].color,
            colorName: 'Flash Color',
            label: 'Flash Duration',
            durationMs: flashSec * 1000
          });
        }
      } else if (ev.type === 'saw-attack') {
        const beatMs = (60 / (Number(song?.bpm) || 120)) * 1000;
        const count = Number(ev.numSawblades) || 1;
        const totalSteps = count === 3 ? 5 : count === 2 ? 3 : 2;
        const hasGapMs = ev.gapMs !== '' && ev.gapMs != null && Number.isFinite(Number(ev.gapMs)) && Number(ev.gapMs) > 0;
        const hasGapBeats = ev.gapBeats !== '' && ev.gapBeats != null && Number.isFinite(Number(ev.gapBeats)) && Number(ev.gapBeats) > 0;
        const stepMs = hasGapMs
          ? Number(ev.gapMs)
          : hasGapBeats
            ? beatMs * Number(ev.gapBeats)
            : beatMs;
        const hasAttackDelay = ev.attackDelayMs !== '' && ev.attackDelayMs != null && Number.isFinite(Number(ev.attackDelayMs)) && Number(ev.attackDelayMs) >= 0;
        const extraDelayMs = hasAttackDelay ? (Number(ev.attackDelayMs) - stepMs * 0.5) : 0;
        const totalDurationMs = Math.max(stepMs, stepMs * totalSteps + extraDelayMs);
        segments.push({
          ...EVENT_TIMELINE_META['saw-attack'],
          label: `Saw Attack (${count === 3 ? 'Triple' : count === 2 ? 'Double' : 'Single'})`,
          durationMs: totalDurationMs
        });
      } else if (ev.type === 'stage-event') {
        if (ev.changeOpacity && Number(ev.opacityTime) > 0 && ev.opacityEase !== 'instant') {
          segments.push({
            color: '#ffffff',
            colorName: 'White',
            label: 'Opacity Change Time',
            durationMs: Number(ev.opacityTime) * 1000
          });
        }
        if (ev.changePosition && Number(ev.positionTime) > 0 && ev.positionEase !== 'instant') {
          segments.push({
            color: '#c24bff',
            colorName: 'Purple',
            label: 'Position Change Time',
            durationMs: Number(ev.positionTime) * 1000
          });
        }
        if (ev.changeColor && Number(ev.colorTime) > 0 && ev.colorEase !== 'instant') {
          segments.push({
            color: ev.stageColor || '#38bdf8',
            colorName: 'Target Color',
            label: 'Color Change Time',
            durationMs: Number(ev.colorTime) * 1000
          });
        }
        if (ev.stageAnimation) {
          const stageGroups = Array.isArray(song?.customStage?.groups) ? song.customStage.groups : [];
          const targetGroup = String(ev.stageItemId || '').startsWith('group:')
            ? stageGroups.find(g => `group:${g.id}` === ev.stageItemId)
            : null;
          const targetItems = targetGroup
            ? stageItems.filter(it => Array.isArray(targetGroup.itemIds) && targetGroup.itemIds.includes(it.id))
            : stageItems.filter(it => it.id === ev.stageItemId);
          let maxAnimMs = 0;
          targetItems.forEach(item => {
            if (item && item.type === 'spritesheet' && item.animations) {
              const frames = item.animations[ev.stageAnimation];
              if (Array.isArray(frames) && frames.length > 0) {
                const fps = Number(item.fps || item.frameRate) > 0 ? Number(item.fps || item.frameRate) : 24;
                maxAnimMs = Math.max(maxAnimMs, (frames.length / fps) * 1000);
              }
            }
          });
          if (maxAnimMs > 0) {
            segments.push({
              color: '#ff9d00',
              colorName: 'Orange',
              label: 'Stage Animation Duration',
              durationMs: maxAnimMs
            });
          }
        }
      } else if (ev.type === 'character-focus' || ev.type === 'camera-movement') {
        if (ev.allowCameraMovement !== false) {
          const baseSpeed = typeof getStageCamSpeed === 'function' ? Math.max(0.1, Number(getStageCamSpeed(song)) || 4) : 4;
          const speedMult = Number.isFinite(Number(ev.camSpeed)) && Number(ev.camSpeed) > 0 ? Number(ev.camSpeed) : 1;
          const effectiveSpeed = baseSpeed * speedMult;
          // Exponential camera follow reaches ~99% of its target at ln(100) / effectiveSpeed (~4.605 / speed)
          const panSec = Math.max(0.08, Math.log(100) / effectiveSpeed);
          segments.push({
            ...(EVENT_TIMELINE_META[ev.type] || EVENT_TIMELINE_META['character-focus']),
            durationMs: panSec * 1000
          });
        }
      } else if (ev.type === 'camera-position' || ev.type === 'camera-zoom' || ev.type === 'add-camera-zoom') {
        const durSec = Number(ev.duration);
        if (Number.isFinite(durSec) && durSec > 0 && ev.ease !== 'instant' && ev.ease !== 'classic') {
          segments.push({
            ...EVENT_TIMELINE_META[ev.type],
            durationMs: durSec * 1000
          });
        }
      } else if (ev.type === 'black-bars') {
        const durSec = Number(ev.duration);
        if (Number.isFinite(durSec) && durSec > 0 && ev.ease !== 'instant') {
          segments.push({
            ...EVENT_TIMELINE_META['black-bars'],
            durationMs: durSec * 1000
          });
        }
      } else if (ev.type === 'stage-event') {
        // Also measure video-set-time / restart if present
        if (ev.changeOpacity && Number(ev.opacityTime) > 0 && ev.opacityEase !== 'instant') {
          segments.push({ color: '#ffffff', colorName: 'White', label: 'Opacity Change Time', durationMs: Number(ev.opacityTime) * 1000 });
        }
        if (ev.changePosition && Number(ev.positionTime) > 0 && ev.positionEase !== 'instant') {
          segments.push({ color: '#c24bff', colorName: 'Purple', label: 'Position Change Time', durationMs: Number(ev.positionTime) * 1000 });
        }
        if (ev.changeColor && Number(ev.colorTime) > 0 && ev.colorEase !== 'instant') {
          segments.push({ color: ev.stageColor || '#38bdf8', colorName: 'Target Color', label: 'Color Change Time', durationMs: Number(ev.colorTime) * 1000 });
        }
      } else {
        const genericSec = Number(ev.duration ?? ev.fadeTime);
        if (Number.isFinite(genericSec) && genericSec > 0) {
          segments.push({
            color: '#00f0ff',
            colorName: 'Cyan',
            label: 'Event Duration',
            durationMs: genericSec * 1000
          });
        }
      }

      return segments;
    }

    function getPreviousEventEndMs(song, beforeTimeMs) {
      if (!song || !Array.isArray(song.events)) return null;
      const stageItems = (song.customStage && Array.isArray(song.customStage.items) && song.customStage.items.length)
        ? song.customStage.items
        : (typeof createDefaultStageData === 'function' ? createDefaultStageData(song).items : []);

      const priorEvents = song.events
        .filter(ev => ev && Number.isFinite(Number(ev.time)) && Number(ev.time) < beforeTimeMs - 0.5);
      if (!priorEvents.length) return null;

      // Find the most recent previous event timestamp
      const latestStartMs = Math.max(...priorEvents.map(ev => Number(ev.time)));
      const latestGroup = priorEvents.filter(ev => Math.abs(Number(ev.time) - latestStartMs) <= 2);

      // Use the longest duration among events at that timestamp (or 0ms if instantaneous)
      let maxDurMs = 0;
      latestGroup.forEach(ev => {
        const segs = getTimedEventSegments(ev, song, stageItems);
        const segMax = segs.reduce((max, seg) => Math.max(max, Number(seg.durationMs) || 0), 0);
        if (segMax > maxDurMs) maxDurMs = segMax;
      });

      return Math.round((latestStartMs + maxDurMs) * 1000) / 1000;
    }

    function formatStrumLineLabel(line, index) {
      const charName = getStrumLineCharacterLabel(AppState.activeSong, line, index);
      return `Strumline #${index + 1} (${charName})`;
    }

    let activeEventEditTime = null;
    let activeEventEditIndex = 0;
    let showEventTimingBars = true;
    let showEditorConfirmAnims = true;
    EditorState.receptorConfirmTimers = {};

    (function injectEditorConfirmAnimCheckbox() {
      const wfChk = document.getElementById('ed-show-waveform');
      const wfLabel = wfChk ? wfChk.closest('label') : null;
      if (wfLabel && !document.getElementById('ed-receptor-confirm')) {
        const lbl = document.createElement('label');
        lbl.className = wfLabel.className || 'flex items-center gap-1.5 text-xs text-cyan-200 cursor-pointer';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'ed-receptor-confirm';
        chk.checked = showEditorConfirmAnims;
        chk.className = wfChk.className || 'rounded accent-cyan-400';
        chk.addEventListener('change', e => {
          showEditorConfirmAnims = Boolean(e.target.checked);
          if (!showEditorConfirmAnims) EditorState.receptorConfirmTimers = {};
        });
        lbl.append(chk, document.createTextNode('Receptor Confirm Anim'));
        wfLabel.insertAdjacentElement('afterend', lbl);
      }
    })();

    (function injectStagePreviewToggleButton() {
      const barsBtn = document.getElementById('btn-ed-toggle-event-bars');
      if (barsBtn && !document.getElementById('btn-ed-toggle-stage-preview')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'btn-ed-toggle-stage-preview';
        btn.setAttribute('aria-pressed', 'false');
        btn.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-pink-300 border border-pink-500/40 font-mono-code font-bold text-xs';
        btn.textContent = '🎬 STAGE PREVIEW';
        btn.addEventListener('click', () => {
          SoundEngine.playEditorSFX('scroll');
          toggleChartStagePreviewWindow();
        });
        barsBtn.insertAdjacentElement('afterend', btn);
      }
    })();

    document.getElementById('btn-ed-toggle-event-bars')?.addEventListener('click', e => {
      showEventTimingBars = !showEventTimingBars;
      const btn = e.currentTarget;
      btn.setAttribute('aria-pressed', String(showEventTimingBars));
      btn.textContent = `EVENT TIMING BARS: ${showEventTimingBars ? 'ON' : 'OFF'}`;
      btn.className = showEventTimingBars
        ? 'btn-fnf px-2.5 py-1 rounded-lg bg-amber-400 text-black font-mono-code font-bold text-xs'
        : 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-mono-code font-bold text-xs';
      SoundEngine.playEditorSFX('scroll');
    });

    function sanitizeExportedEventList(events) {
      return (Array.isArray(events) ? events : [])
        .filter(ev => ev && typeof ev === 'object' && Number.isFinite(Number(ev.time)))
        .map(ev => {
          const clone = JSON.parse(JSON.stringify(ev));
          clone.time = Math.round(Number(clone.time) * 1000) / 1000;
          if (typeof clone.videoUrl === 'string' && clone.videoUrl.startsWith('blob:')) {
            clone.videoUrl = '';
          }
          if (typeof clone.soundUrl === 'string' && clone.soundUrl.startsWith('blob:')) {
            clone.soundUrl = '';
          }
          return clone;
        })
        .sort((a, b) => a.time - b.time);
    }

    function parseImportedEventsPayload(parsed, song) {
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON structure.');
      }

      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.events)
          ? parsed.events
          : Array.isArray(parsed.song?.events)
            ? parsed.song.events
            : null;

      if (!rawList) {
        throw new Error('No "events" array found in JSON.');
      }

      const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
      const fallbackLineId = lines[0]?.id || 'opponent';

      return rawList
        .filter(ev => ev && typeof ev === 'object' && Number.isFinite(Number(ev.time)))
        .map(ev => {
          // Support Codename Engine native event objects ({ name, time, params })
          if (typeof ev.name === 'string' && Array.isArray(ev.params)) {
            const time = Math.max(0, Math.round(Number(ev.time) * 1000) / 1000);
            const targetLine = lines[Number(ev.params[0])]?.id || fallbackLineId;
            if (ev.name === 'Play Animation') {
              return {
                time,
                type: 'play-animation',
                lineId: targetLine,
                animation: String(ev.params[1] || 'idle'),
                forced: ev.params[2] !== false,
                context: String(ev.params[3] || 'NONE')
              };
            }
            if (ev.name === 'Alt Animation Toggle') {
              return {
                time,
                type: 'toggle-alt-idle',
                enableSing: ev.params[0] !== false,
                enableIdle: ev.params[1] !== false,
                lineId: lines[Number(ev.params[2])]?.id || fallbackLineId
              };
            }
            if (ev.name === 'Camera Movement') {
              return {
                time,
                type: 'character-focus',
                lineId: targetLine
              };
            }
          }

          const minEvMs = -Math.max(0, (Number(song?.introDuration) || 0) * 1000);
          const clean = JSON.parse(JSON.stringify(ev));
          clean.time = Math.max(minEvMs, Math.round(Number(clean.time) * 1000) / 1000);
          if (!clean.type || typeof clean.type !== 'string') {
            clean.type = 'play-animation';
          }
          if (
            clean.lineId &&
            !((clean.type === 'character-focus' || clean.type === 'camera-movement') && clean.lineId === 'center') &&
            lines.length &&
            !lines.some(l => l.id === clean.lineId)
          ) {
            clean.lineId = fallbackLineId;
          }
          return clean;
        })
        .sort((a, b) => a.time - b.time);
    }

    (function injectRemoveBrokenEventsButton() {
      const importEventsInput = document.getElementById('input-ed-import-events');
      const importLabel = importEventsInput ? importEventsInput.closest('label, button') : null;
      const row = importLabel ? importLabel.parentElement : null;
      if (row && !document.getElementById('btn-ed-clean-broken-events')) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'btn-ed-clean-broken-events';
        btn.className = 'btn-fnf w-full mt-1.5 py-1.5 px-2.5 rounded-lg bg-rose-950/90 border border-rose-500/70 hover:bg-rose-800 text-rose-200 font-mono-code font-bold text-[11px]';
        btn.textContent = '🧹 REMOVE BROKEN EVENTS';
        btn.addEventListener('click', () => removeBrokenChartEvents());
        row.insertAdjacentElement('afterend', btn);
      }
    })();

    document.getElementById('btn-ed-export-events')?.addEventListener('click', () => {
      const song = AppState.activeSong;
      if (!song) return;
      const events = sanitizeExportedEventList(song.events);
      const payload = {
        format: 'FNF_EVENTS_V1',
        title: song.title || 'Untitled',
        bpm: song.bpm || 120,
        exportedAt: new Date().toISOString(),
        events
      };

      const safeName = (song.title || 'chart')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'chart';

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeName}-events.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      SoundEngine.playEditorSFX('notePlace');
      showToast(`Exported ${events.length} event${events.length === 1 ? '' : 's'} to ${safeName}-events.json`, '#26ff6b');
    });

    document.getElementById('input-ed-import-events')?.addEventListener('change', async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const song = AppState.activeSong;
      if (!song) return;

      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const importedEvents = parseImportedEventsPayload(parsed, song);

        const existingCount = Array.isArray(song.events) ? song.events.length : 0;
        let shouldMerge = false;
        if (existingCount > 0) {
          shouldMerge = window.confirm(
            `This chart already has ${existingCount} event(s).\n\nClick OK to MERGE the ${importedEvents.length} imported event(s) with existing events, or Cancel to REPLACE them.`
          );
        }

        recordStudioHistory();
        closeCodenameEventPopover();

        if (shouldMerge) {
          song.events = [...(song.events || []), ...importedEvents].sort((a, b) => a.time - b.time);
        } else {
          song.events = importedEvents;
        }

        scheduleStudioDraftSave();
        SoundEngine.playEditorSFX('notePlace');
        showToast(
          `${shouldMerge ? 'Merged' : 'Imported'} ${importedEvents.length} event${importedEvents.length === 1 ? '' : 's'}!`,
          '#00f0ff'
        );
      } catch (err) {
        console.error('Failed to import events JSON:', err);
        showToast(`Event import failed: ${err.message || 'Invalid JSON file'}`, '#ff3355');
      }
    });

    function clampCodenameEventPopoverPosition() {
      const pop = document.getElementById('codename-event-popover');
      if (!pop || pop.classList.contains('hidden')) return;
      const margin = 12;
      const rect = pop.getBoundingClientRect();
      const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
      const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
      const curLeft = parseFloat(pop.style.left) || rect.left || margin;
      const curTop = parseFloat(pop.style.top) || rect.top || margin;
      pop.style.left = `${Math.max(margin, Math.min(maxLeft, Math.round(curLeft)))}px`;
      pop.style.top = `${Math.max(margin, Math.min(maxTop, Math.round(curTop)))}px`;
      pop.style.maxHeight = `${Math.max(220, window.innerHeight - margin * 2)}px`;
    }

    function closeCodenameEventPopover() {
      activeEventEditTime = null;
      const pop = document.getElementById('codename-event-popover');
      if (pop) pop.classList.add('hidden');
    }

    function ensureCodenameEventPopover() {
      let pop = document.getElementById('codename-event-popover');
      if (pop) return pop;
      pop = document.createElement('div');
      pop.id = 'codename-event-popover';
      pop.className = 'hidden fixed z-50 w-[360px] select-none font-mono-code text-white shadow-2xl';
      pop.innerHTML = `
        <div class="flex items-center justify-between">
          <div class="flex items-center">
            <div id="cne-tab-icons" class="flex items-center gap-1.5 rounded-tl-lg border border-b-0 border-amber-500/70 bg-gradient-to-b from-amber-700/95 to-amber-900/95 px-2.5 py-1.5 min-h-[28px]"></div>
            <div class="rounded-tr-lg border border-b-0 border-l-0 border-amber-500/70 bg-gradient-to-b from-amber-600/95 to-amber-800/95 px-4 py-1.5 text-xs font-bold tracking-wide text-amber-100">Edit</div>
          </div>
          <div class="mr-1 flex items-center gap-1">
            <button id="cne-copy-btn" type="button" title="Copy events at this timestamp (Ctrl+C)" class="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-600 hover:text-black">Copy</button>
            <button id="cne-paste-btn" type="button" title="Paste copied events at playhead (Ctrl+V)" class="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-600 hover:text-black">Paste</button>
            <button id="cne-close-btn" type="button" class="rounded bg-slate-800/90 px-2 py-0.5 text-xs text-slate-300 hover:bg-rose-700 hover:text-white">✕</button>
          </div>
        </div>
        <div class="grid grid-cols-[64px_1fr] items-stretch gap-3 rounded-b-xl rounded-tr-xl border border-slate-600 bg-[#141418]/95 p-3">
          <div class="flex min-h-0 flex-col gap-1.5">
            <div id="cne-stack-list" class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto"></div>
            <button id="cne-add-btn" type="button" title="Add event at this timestamp" class="flex h-8 shrink-0 w-full items-center justify-center rounded-md border border-emerald-500 bg-emerald-950/90 text-lg font-bold text-emerald-400 hover:bg-emerald-800/70">+</button>
          </div>
          <div id="cne-form-body" class="min-w-0 space-y-2.5"></div>
        </div>
      `;
      document.body.appendChild(pop);
      document.getElementById('cne-copy-btn').addEventListener('click', () => {
        if (activeEventEditTime === null) return;
        const group = (AppState.activeSong?.events || []).filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
        if (group.length) setSelectedEditorEvents(group, activeEventEditTime);
        copySelectedEvents();
      });
      document.getElementById('cne-paste-btn').addEventListener('click', () => {
        pasteCopiedEvents();
      });
      document.getElementById('cne-close-btn').addEventListener('click', closeCodenameEventPopover);
      document.getElementById('cne-add-btn').addEventListener('click', () => {
        if (activeEventEditTime === null) return;
        const song = AppState.activeSong;
        if (!Array.isArray(song.events)) song.events = [];
        recordStudioHistory();
        const defaultLine = getSongStrumLines(song)[0]?.id || 'opponent';
        const created = {
          time: activeEventEditTime,
          type: 'play-animation',
          lineId: defaultLine,
          animation: 'animation',
          forced: true,
          revertToIdle: true,
          context: 'NONE'
        };
        song.events.push(created);
        song.events.sort((a, b) => a.time - b.time);
        const sameTimeEvents = song.events.filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
        activeEventEditIndex = Math.max(0, sameTimeEvents.length - 1);
        renderCodenameEventPopover();
      });
      return pop;
    }

    function openCodenameEventPopover(timeMs, clientX, clientY) {
      const song = AppState.activeSong;
      if (!Array.isArray(song.events)) song.events = [];
      let group = song.events.filter(ev => Math.abs(ev.time - timeMs) <= 2);
      if (!group.length) {
        recordStudioHistory();
        const defaultLine = getSongStrumLines(song)[0]?.id || 'opponent';
        const created = {
          time: timeMs,
          type: 'play-animation',
          lineId: defaultLine,
          animation: 'animation',
          forced: true,
          revertToIdle: true,
          context: 'NONE'
        };
        song.events.push(created);
        song.events.sort((a, b) => a.time - b.time);
        group = [created];
      }
      activeEventEditTime = group[0].time;
      activeEventEditIndex = 0;
      setSelectedEditorEvents(group, activeEventEditTime);

      const pop = ensureCodenameEventPopover();
      pop.classList.remove('hidden');

      // Anchor right next to the EVENTS column on the left side of the click
      const canvasRect = document.getElementById('editor-canvas')?.getBoundingClientRect();
      const anchorRight = canvasRect ? canvasRect.right - 64 : clientX - 24;
      const left = Math.max(12, Math.min(window.innerWidth - 380, anchorRight - 360));
      const top = Math.max(56, Math.min(window.innerHeight - 310, clientY - 40));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      renderCodenameEventPopover();
      clampCodenameEventPopoverPosition();
    }

    function renderCodenameEventPopover() {
      if (activeEventEditTime === null) return;
      const song = AppState.activeSong;
      const group = (song.events || []).filter(ev => Math.abs(ev.time - activeEventEditTime) <= 2);
      if (!group.length) {
        closeCodenameEventPopover();
        return;
      }
      if (activeEventEditIndex >= group.length) activeEventEditIndex = group.length - 1;
      const currentEvent = group[activeEventEditIndex];

      // Top tab icon strip
      const tabIcons = document.getElementById('cne-tab-icons');
      tabIcons.replaceChildren();
      group.forEach(ev => {
        const iconInfo = getEventDisplayIconSource(ev, song);
        const img = document.createElement('img');
        img.src = iconInfo.url;
        img.className = iconInfo.isSheet
          ? 'h-4 w-4 object-cover object-left rounded-sm'
          : 'h-4 w-4 object-contain';
        img.style.imageRendering = 'pixelated';
        tabIcons.appendChild(img);
      });

      // Left stacked event list with red trash buttons
      const stackList = document.getElementById('cne-stack-list');
      stackList.replaceChildren();
      group.forEach((ev, idx) => {
        const row = document.createElement('div');
        row.className = `flex items-center justify-between rounded-md border px-1.5 py-1 cursor-pointer ${
          idx === activeEventEditIndex ? 'border-amber-400 bg-slate-800' : 'border-slate-700 bg-black/70 hover:border-slate-500'
        }`;
        const iconInfo = getEventDisplayIconSource(ev, song);
        const icon = document.createElement('img');
        icon.src = iconInfo.url;
        icon.className = iconInfo.isSheet
          ? 'h-5 w-5 object-cover object-left rounded-sm'
          : 'h-5 w-5 object-contain';
        icon.style.imageRendering = 'pixelated';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.title = 'Delete this event';
        delBtn.className = 'flex h-6 w-6 items-center justify-center rounded border border-red-800 bg-red-950/80 text-xs text-red-400 hover:bg-red-800 hover:text-white';
        delBtn.textContent = '🗑';
        delBtn.addEventListener('click', e => {
          e.stopPropagation();
          recordStudioHistory();
          const globalIdx = song.events.indexOf(ev);
          if (globalIdx !== -1) song.events.splice(globalIdx, 1);
          renderCodenameEventPopover();
        });

        row.addEventListener('click', () => {
          activeEventEditIndex = idx;
          renderCodenameEventPopover();
        });
        row.append(icon, delBtn);
        stackList.appendChild(row);
      });

      // Right inspector form matching Codename Engine
      const formBody = document.getElementById('cne-form-body');
      formBody.replaceChildren();

      const createFlexibleColorControl = (initialVal, fallbackHex, onCommit, compact = false) => {
        const normalizeHex = (raw, fb) => {
          if (typeof window.normalizeAnyColorToHex === 'function') {
            return window.normalizeAnyColorToHex(raw, fb);
          }
          const clean = String(raw || '').trim();
          const ox = /^0x([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(clean);
          if (ox) return '#' + (ox[1].length === 8 ? ox[1].slice(2) : ox[1]).toLowerCase();
          const hx = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(clean);
          if (hx) {
            let h = hx[1];
            if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
            else if (h.length === 8) h = h.slice(2);
            return '#' + h.toLowerCase();
          }
          const rgb = /^rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)/i.exec(clean);
          if (rgb) {
            const b = n => Math.max(0, Math.min(255, Math.round(Number(n) || 0))).toString(16).padStart(2, '0');
            return '#' + b(rgb[1]) + b(rgb[2]) + b(rgb[3]);
          }
          return fb;
        };

        const startHex = normalizeHex(initialVal, fallbackHex);
        const wrap = document.createElement('div');
        wrap.className = compact ? 'flex items-center gap-1' : 'flex items-center gap-1.5 w-full';

        const picker = document.createElement('input');
        picker.type = 'color';
        picker.dataset.flexColorEnhanced = '1';
        picker.value = startHex;
        picker.className = compact
          ? 'h-6 w-8 shrink-0 cursor-pointer rounded border border-slate-600 bg-black'
          : 'h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-500 bg-black px-0.5';

        const textInp = document.createElement('input');
        textInp.type = 'text';
        textInp.value = startHex.toUpperCase();
        textInp.placeholder = '#B09AB1 / 0xFFB09AB1 / rgb(...)';
        textInp.title = 'Accepts #RRGGBB, 0xAARRGGBB, or rgb(r, g, b)';
        textInp.className = compact
          ? 'w-24 rounded border border-slate-600 bg-black px-1.5 py-0.5 font-mono text-[11px] text-white'
          : 'min-w-0 flex-1 rounded-md border border-slate-500 bg-black px-2 py-1 font-mono text-xs text-white';

        picker.addEventListener('focus', () => recordStudioHistory(), { once: true });
        picker.addEventListener('input', () => {
          textInp.value = picker.value.toUpperCase();
          onCommit(picker.value);
        });
        picker.addEventListener('change', () => {
          textInp.value = picker.value.toUpperCase();
          onCommit(picker.value);
          scheduleStudioDraftSave();
        });

        textInp.addEventListener('focus', () => recordStudioHistory(), { once: true });
        textInp.addEventListener('input', () => {
          const parsed = normalizeHex(textInp.value, '');
          if (parsed) {
            picker.value = parsed;
            onCommit(parsed);
          }
        });
        textInp.addEventListener('change', () => {
          const parsed = normalizeHex(textInp.value, picker.value);
          picker.value = parsed;
          textInp.value = parsed.toUpperCase();
          onCommit(parsed);
          scheduleStudioDraftSave();
        });

        wrap.append(picker, textInp);
        return wrap;
      };

      const headerRow = document.createElement('div');
      headerRow.className = 'flex items-center justify-between gap-2';
      const titleEl = document.createElement('div');
      titleEl.className = 'text-base font-bold tracking-tight text-white';
      titleEl.textContent = currentEvent.type === 'toggle-alt-idle'
        ? 'Alt Animation Toggle'
        : currentEvent.type === 'play-video'
          ? 'Play Video'
          : currentEvent.type === 'play-sound'
            ? 'Playsound'
            : currentEvent.type === 'blackout'
              ? 'Blackout'
              : currentEvent.type === 'pixelate-black'
                ? 'Pixelate to Black'
                : currentEvent.type === 'black-bars'
                ? 'Black Bars'
              : currentEvent.type === 'subtitle'
                ? 'Subtitle'
                : currentEvent.type === 'stage-event'
                  ? 'Stage Event'
                  : currentEvent.type === 'camera-flash'
                    ? 'Camera Flash'
                    : currentEvent.type === 'character-focus'
                      ? 'Character Focus'
                      : currentEvent.type === 'camera-movement'
                        ? 'Camera Movement'
                        : currentEvent.type === 'camera-position'
                          ? 'Camera Position'
                          : currentEvent.type === 'camera-zoom'
                            ? 'Camera Zoom'
                            : currentEvent.type === 'add-camera-zoom'
                              ? 'Add Camera Zoom'
                            : currentEvent.type === 'saw-attack'
                              ? 'Sawblade Attack (QT)'
                              : currentEvent.type === 'cover-slide'
                                ? 'Cover Slide'
                                : currentEvent.type === 'change-shader'
                                  ? 'Change Shader'
                                  : currentEvent.type === 'icon-change'
                                    ? 'Icon Change'
                                    : currentEvent.type === 'strumline-editor'
                                      ? 'Strumline Editor'
                                      : currentEvent.type === 'element-flash'
                                        ? 'Element Flash'
                                        : currentEvent.type === 'notes-burst'
                                          ? 'Notes Burst'
                                          : 'Play Animation';

      const EVENT_TYPE_CHOICES = [
        ['play-animation', 'Play Animation'],
        ['toggle-alt-idle', 'Alt Animation Toggle'],
        ['play-video', 'Play Video'],
        ['play-sound', 'Playsound'],
        ['blackout', 'Blackout'],
        ['pixelate-black', 'Pixelate to Black'],
        ['black-bars', 'Black Bars (Cinematic)'],
        ['cover-slide', 'Cover Slide'],
        ['change-shader', 'Change Shader'],
        ['camera-flash', 'Camera Flash'],
        ['camera-position', 'Camera Position'],
        ['camera-zoom', 'Camera Zoom'],
        ['add-camera-zoom', 'Add Camera Zoom'],
        ['character-focus', 'Character Focus'],
        ['subtitle', 'Subtitle'],
        ['stage-event', 'Stage Event'],
        ['saw-attack', 'Sawblade Attack (QT)'],
        ['icon-change', 'Icon Change'],
        ['strumline-editor', 'Strumline Editor'],
        ['element-flash', 'Element Flash'],
        ['notes-burst', 'Notes Burst']
      ];

      const applyEventTypeChange = (nextType) => {
        if (!nextType || nextType === currentEvent.type) return;
        recordStudioHistory();
        currentEvent.type = nextType;
        delete currentEvent.animation;
        delete currentEvent.forced;
        delete currentEvent.context;
        delete currentEvent.revertToIdle;
        delete currentEvent.holdFirstFrameBefore;
        delete currentEvent.endTime;
        delete currentEvent.enableSing;
        delete currentEvent.enableIdle;
        delete currentEvent.removeVideo;
        delete currentEvent.videoUrl;
        delete currentEvent.videoName;
        delete currentEvent.soundUrl;
        delete currentEvent.soundName;
        delete currentEvent.volume;
        delete currentEvent.pitch;
        delete currentEvent.stopSounds;
        delete currentEvent.loop;
        delete currentEvent.muteAudio;
        delete currentEvent.fit;
        delete currentEvent.fitBetweenBlackBars;
        delete currentEvent.fadeIn;
        delete currentEvent.fadeOut;
        delete currentEvent.fadeTime;
        delete currentEvent.disable;
        delete currentEvent.slideIn;
        delete currentEvent.slideOut;
        delete currentEvent.barHeightPct;
        delete currentEvent.color;
        delete currentEvent.reversed;
        delete currentEvent.text;
        delete currentEvent.duration;
        delete currentEvent.useIconColor;
        delete currentEvent.strumLineIndex;
        delete currentEvent.charIndex;
        delete currentEvent.customColorEnabled;
        delete currentEvent.customColor;
        delete currentEvent.fontName;
        delete currentEvent.fontExt;
        delete currentEvent.textSize;
        delete currentEvent.stageItemId;
        delete currentEvent.changeOpacity;
        delete currentEvent.opacity;
        delete currentEvent.opacityEase;
        delete currentEvent.opacityTime;
        delete currentEvent.changePosition;
        delete currentEvent.isOffset;
        delete currentEvent.newX;
        delete currentEvent.newY;
        delete currentEvent.positionEase;
        delete currentEvent.positionTime;
        delete currentEvent.changeColor;
        delete currentEvent.stageColor;
        delete currentEvent.colorEase;
        delete currentEvent.colorTime;
        delete currentEvent.stageAnimation;
        delete currentEvent.stageAnimResetOnEnd;
        delete currentEvent.videoToggleLoop;
        delete currentEvent.videoToggleAudio;
        delete currentEvent.videoRestart;
        delete currentEvent.videoSetTime;
        delete currentEvent.videoTime;
        delete currentEvent.x;
        delete currentEvent.y;
        delete currentEvent.useCharacterPos;
        delete currentEvent.targetCharacterId;
        delete currentEvent.charOffsetX;
        delete currentEvent.charOffsetY;
        delete currentEvent.zoom;
        delete currentEvent.ease;
        delete currentEvent.mirrorLensEnabled;
        delete currentEvent.mirrorLensDisable;
        delete currentEvent.mirrorZoom;
        delete currentEvent.mirrorAngle;
        delete currentEvent.mirrorIncludeGame;
        delete currentEvent.mirrorIncludeHud;
        delete currentEvent.allowCameraMovement;
        delete currentEvent.camSpeed;
        delete currentEvent.camOffsetX;
        delete currentEvent.camOffsetY;
        delete currentEvent.numSawblades;
        delete currentEvent.gapBeats;
        delete currentEvent.gapMs;
        delete currentEvent.gapSec;
        delete currentEvent.attackDelayMs;
        delete currentEvent.erectFinal;
        delete currentEvent.direction;
        delete currentEvent.blur;
        delete currentEvent.speed;
        delete currentEvent.aboveVideoEvents;
        delete currentEvent.disableAfter;
        delete currentEvent.reverse;
        delete currentEvent.changeColorFx;
        delete currentEvent.blur;
        delete currentEvent.hue;
        delete currentEvent.saturation;
        delete currentEvent.brightness;
        delete currentEvent.contrast;
        delete currentEvent.changeBloom;
        delete currentEvent.bloomEnabled;
        delete currentEvent.bloomIntensity;
        delete currentEvent.bloomRadius;
        delete currentEvent.changeTint;
        delete currentEvent.tintEnabled;
        delete currentEvent.tintColor;
        delete currentEvent.tintAlpha;
        delete currentEvent.changeRim;
        delete currentEvent.rimEnabled;
        delete currentEvent.rimColor;
        delete currentEvent.rimAngle;
        delete currentEvent.rimDistance;
        delete currentEvent.rimFeather;
        delete currentEvent.rimIntensity;
        delete currentEvent.ignoreBlack;
        delete currentEvent.changeBlend;
        delete currentEvent.blend;
        delete currentEvent.changeStatic;
        delete currentEvent.staticEnabled;
        delete currentEvent.staticIntensity;
        delete currentEvent.changeIcon;
        delete currentEvent.targetIconLineId;
        delete currentEvent.sourceIconLineId;
        delete currentEvent.updateIconColor;
        delete currentEvent.changeHealthbarOpacity;
        delete currentEvent.hbOpacity;
        delete currentEvent.hbEase;
        delete currentEvent.hbDuration;
        delete currentEvent.strumLineId;
        delete currentEvent.editPos;
        delete currentEvent.posX;
        delete currentEvent.posEase;
        delete currentEvent.posSpeed;
        delete currentEvent.editOpacity;
        delete currentEvent.opacity;
        delete currentEvent.opacityEase;
        delete currentEvent.opacitySpeed;
        delete currentEvent.flashOpacity;
        if (currentEvent.type === 'element-flash') {
          const stageItems = (song.customStage && Array.isArray(song.customStage.items) && song.customStage.items.length)
            ? song.customStage.items
            : createDefaultStageData(song).items;
          currentEvent.stageItemId = stageItems[0] ? stageItems[0].id : '';
          currentEvent.stageItemName = stageItems[0] ? (stageItems[0].name || '') : '';
          currentEvent.stageItemIndex = stageItems[0] ? 0 : -1;
          currentEvent.flashMultiEnabled = false;
          currentEvent.flashTargetIds = stageItems[0] ? [stageItems[0].id] : [];
          currentEvent.flashColorEnabled = false;
          currentEvent.flashColor = '#ffffff';
          currentEvent.flashRandomColorEnabled = false;
          currentEvent.flashRandomColors = ['#ff2a85', '#00f0ff', '#ffe600', '#26ff6b'];
          currentEvent.flashOpacity = 1;
          currentEvent.duration = 0.8;
          currentEvent.ease = 'linear';
        } else if (currentEvent.type === 'icon-change') {
          const allLines = getSongStrumLines(song);
          currentEvent.changeIcon = true;
          currentEvent.targetIconLineId = allLines[0]?.id || 'opponent';
          currentEvent.sourceIconLineId = allLines[1]?.id || allLines[0]?.id || 'player';
          currentEvent.updateIconColor = true;
          currentEvent.changeHealthbarOpacity = false;
          currentEvent.hbOpacity = 1;
          currentEvent.hbEase = 'linear';
          currentEvent.hbDuration = 0.5;
        } else if (currentEvent.type === 'strumline-editor') {
          const allLines = getSongStrumLines(song);
          currentEvent.strumLineId = allLines[0]?.id || 'opponent';
          currentEvent.editPos = true;
          currentEvent.posX = 0.5;
          currentEvent.posEase = 'expoOut';
          currentEvent.posSpeed = 0.5;
          currentEvent.editOpacity = false;
          currentEvent.opacity = 1;
          currentEvent.opacityEase = 'linear';
          currentEvent.opacitySpeed = 0.5;
        } else if (currentEvent.type === 'toggle-alt-idle') {

          currentEvent.enableSing = true;
          currentEvent.enableIdle = true;
        } else if (currentEvent.type === 'play-video') {
          currentEvent.videoUrl = '';
          currentEvent.videoName = '';
          currentEvent.loop = false;
          currentEvent.muteAudio = false;
          currentEvent.fit = 'cover';
          currentEvent.fitBetweenBlackBars = true;
        } else if (currentEvent.type === 'play-sound') {
          currentEvent.soundUrl = '';
          currentEvent.soundName = '';
          currentEvent.volume = 1;
          currentEvent.pitch = 1;
          currentEvent.loop = false;
          currentEvent.stopSounds = false;
        } else if (currentEvent.type === 'blackout') {
          currentEvent.fadeIn = false;
          currentEvent.fadeOut = true;
          currentEvent.fadeTime = 1;
        } else if (currentEvent.type === 'pixelate-black') {
          currentEvent.duration = 1.0;
          currentEvent.disable = false;
        } else if (currentEvent.type === 'black-bars') {
          currentEvent.slideIn = true;
          currentEvent.slideOut = false;
          currentEvent.barHeightPct = 15;
          currentEvent.duration = 0.5;
          currentEvent.ease = 'expoOut';
        } else if (currentEvent.type === 'camera-flash') {
          currentEvent.color = '#ffffff';
          currentEvent.duration = 0.5;
          currentEvent.reversed = false;
        } else if (currentEvent.type === 'character-focus') {
          currentEvent.lineId = getSongStrumLines(song)[0]?.id || 'opponent';
          currentEvent.allowCameraMovement = true;
          currentEvent.camSpeed = 1;
        } else if (currentEvent.type === 'camera-position') {
          currentEvent.x = 640;
          currentEvent.y = 360;
          currentEvent.duration = 0.5;
          currentEvent.ease = 'quadInOut';
                } else if (currentEvent.type === 'notes-burst') {
          currentEvent.sets = 9;
          currentEvent.duration = 0.8;
        } else if (currentEvent.type === 'saw-attack') {
          currentEvent.numSawblades = 1;
        } else if (currentEvent.type === 'cover-slide') {
          currentEvent.direction = 'left';
          currentEvent.color = '#000000';
          currentEvent.blur = 40;
          currentEvent.duration = 0.6;
          currentEvent.speed = 1.0;
          currentEvent.ease = 'expoOut';
          currentEvent.aboveVideoEvents = false;
          currentEvent.disableAfter = false;
        } else if (currentEvent.type === 'camera-zoom') {
          currentEvent.zoom = 1.0;
          currentEvent.duration = 0.5;
          currentEvent.ease = 'quadInOut';
        } else if (currentEvent.type === 'add-camera-zoom') {
          currentEvent.zoom = 0.03;
          currentEvent.duration = 0.35;
          currentEvent.ease = 'quadOut';
        } else if (currentEvent.type === 'subtitle') {
          currentEvent.text = '';
          currentEvent.duration = 2.0;
          currentEvent.useIconColor = false;
          currentEvent.strumLineIndex = 0;
          currentEvent.charIndex = 0;
          currentEvent.customColorEnabled = false;
          currentEvent.customColor = '#FFFFFF';
          currentEvent.fontName = 'pixel';
          currentEvent.fontExt = 'otf';
          currentEvent.textSize = 24;
        
        } else if (currentEvent.type === 'stage-event') {
          const stageItems = (song.customStage && Array.isArray(song.customStage.items) && song.customStage.items.length)
            ? song.customStage.items
            : createDefaultStageData(song).items;
          const firstItem = stageItems[0] || null;
          currentEvent.stageItemId = firstItem ? firstItem.id : '';
          currentEvent.changeOpacity = false;
          currentEvent.opacity = firstItem && Number.isFinite(firstItem.opacity) ? firstItem.opacity : 1;
          currentEvent.opacityEase = 'linear';
          currentEvent.opacityTime = 1;
          currentEvent.changePosition = false;
          currentEvent.isOffset = false;
          currentEvent.newX = firstItem && Number.isFinite(firstItem.x) ? firstItem.x : 0;
          currentEvent.newY = firstItem && Number.isFinite(firstItem.y) ? firstItem.y : 0;
          currentEvent.positionEase = 'linear';
          currentEvent.positionTime = 1;
          currentEvent.stageAnimation = '';
          currentEvent.stageAnimResetOnEnd = false;
          currentEvent.videoToggleLoop = false;
          currentEvent.videoToggleAudio = false;
          currentEvent.videoRestart = false;
          currentEvent.videoSetTime = false;
          currentEvent.videoTime = 0;
        } else {
          currentEvent.animation = 'animation';
          currentEvent.forced = true;
          currentEvent.revertToIdle = true;
          currentEvent.context = 'NONE';
        }
        renderCodenameEventPopover();
      };

      const typePickerWrap = document.createElement('div');
      typePickerWrap.className = 'relative shrink-0 max-w-[165px]';

      const curChoice = EVENT_TYPE_CHOICES.find(([v]) => v === currentEvent.type) || [currentEvent.type, titleEl.textContent];
      const curIconUrl = CODENAME_EVENT_ICONS[curChoice[0]] || CODENAME_EVENT_ICONS['__unknown__'];

      const typeTrigger = document.createElement('button');
      typeTrigger.type = 'button';
      typeTrigger.className = 'flex w-full items-center justify-between gap-1.5 rounded-lg border-2 border-[#ff2a85]/80 bg-[#060812] px-2 py-1 text-left text-[11px] font-bold text-amber-200 hover:border-[#00f0ff]';
      typeTrigger.innerHTML = `
        <img src="${curIconUrl}" class="h-4 w-4 shrink-0 object-contain" style="image-rendering: pixelated;" />
        <span class="min-w-0 flex-1 truncate">${curChoice[1]}</span>
        <span class="shrink-0 text-[9px] text-slate-400">▼</span>
      `;

      const typeMenu = document.createElement('div');
      typeMenu.className = 'hidden fixed z-[160] w-[248px] rounded-xl border-2 border-[#ff2a85] bg-[#080a16] p-1.5 shadow-2xl space-y-1';

      const typeSearch = document.createElement('input');
      typeSearch.type = 'search';
      typeSearch.placeholder = 'Search events...';
      typeSearch.className = 'w-full rounded border border-slate-600 bg-black px-2 py-1 text-xs text-white focus:border-[#00f0ff] focus:outline-none';
      typeSearch.addEventListener('click', e => e.stopPropagation());

      const typeList = document.createElement('div');
      typeList.className = 'max-h-[240px] overflow-y-auto space-y-0.5 pr-0.5';

      const menuItems = EVENT_TYPE_CHOICES.map(([val, label]) => {
        const itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        const isSelected = val === currentEvent.type;
        const iconUrl = CODENAME_EVENT_ICONS[val] || CODENAME_EVENT_ICONS['__unknown__'];
        itemBtn.className = isSelected
          ? 'flex w-full items-center gap-2 rounded-lg border border-cyan-400/70 bg-cyan-950/70 px-2 py-1.5 text-left text-xs font-bold text-cyan-200'
          : 'flex w-full items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800/90 hover:text-white';
        itemBtn.innerHTML = `
          <img src="${iconUrl}" class="h-4 w-4 shrink-0 object-contain" style="image-rendering: pixelated;" />
          <span class="truncate">${label}</span>
        `;
        itemBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          typeMenu.remove();
          applyEventTypeChange(val);
        });
        typeList.appendChild(itemBtn);
        return { el: itemBtn, key: `${label} ${val}`.toLowerCase() };
      });

      typeSearch.addEventListener('input', () => {
        const q = typeSearch.value.trim().toLowerCase();
        menuItems.forEach(({ el, key }) => {
          el.classList.toggle('hidden', Boolean(q && !key.includes(q)));
        });
      });

      typeMenu.append(typeSearch, typeList);

      const closeTypeMenu = () => {
        typeMenu.classList.add('hidden');
        if (typeMenu.parentElement === document.body) typeMenu.remove();
        document.removeEventListener('mousedown', handleOutsideMenuClick, true);
      };

      const handleOutsideMenuClick = (ev) => {
        if (!typeMenu.contains(ev.target) && !typeTrigger.contains(ev.target)) {
          closeTypeMenu();
        }
      };

      typeTrigger.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (!typeMenu.classList.contains('hidden')) {
          closeTypeMenu();
          return;
        }
        document.body.appendChild(typeMenu);
        typeMenu.classList.remove('hidden');

        // Position aligned inside the right edge of the popover so it never overflows off-screen
        const trigRect = typeTrigger.getBoundingClientRect();
        const popEl = document.getElementById('codename-event-popover');
        const popRect = popEl ? popEl.getBoundingClientRect() : trigRect;
        const menuW = 248;
        const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, popRect.right - menuW - 10));
        const maxBelow = window.innerHeight - trigRect.bottom - 12;
        const top = maxBelow >= 180
          ? trigRect.bottom + 4
          : Math.max(8, trigRect.top - Math.min(290, trigRect.top - 12));

        typeMenu.style.left = `${Math.round(left)}px`;
        typeMenu.style.top = `${Math.round(top)}px`;
        typeSearch.value = '';
        typeSearch.dispatchEvent(new Event('input'));
        setTimeout(() => typeSearch.focus(), 0);
        document.addEventListener('mousedown', handleOutsideMenuClick, true);
      });

      typePickerWrap.appendChild(typeTrigger);
      headerRow.append(titleEl, typePickerWrap);
      formBody.appendChild(headerRow);

      const timeMoveRow = document.createElement('div');
      timeMoveRow.className = 'flex items-center justify-between gap-2 rounded-md border border-slate-700 bg-black/75 px-2 py-1 text-[11px] text-slate-300';
      const timeLabel = document.createElement('span');
      timeLabel.textContent = 'Event Time (ms):';
      const minEventMs = -Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const timeMoverInput = document.createElement('input');
      timeMoverInput.type = 'number';
      timeMoverInput.min = String(minEventMs);
      timeMoverInput.step = 'any';
      timeMoverInput.value = Math.round(activeEventEditTime * 1000) / 1000;
      timeMoverInput.className = 'w-28 rounded border border-slate-600 bg-slate-950 px-1.5 py-0.5 text-right text-xs text-amber-300';
      timeMoverInput.addEventListener('change', () => {
        const nextMs = parseFloat(timeMoverInput.value);
        if (!Number.isFinite(nextMs) || nextMs < minEventMs) {
          timeMoverInput.value = Math.round(activeEventEditTime * 1000) / 1000;
          return;
        }
        recordStudioHistory();
        if (moveEventGroupToTime(activeEventEditTime, nextMs)) {
          scheduleStudioDraftSave();
          SoundEngine.playEditorSFX('notePlace');
        }
      });
      timeMoveRow.append(timeLabel, timeMoverInput);
      formBody.appendChild(timeMoveRow);

      // Section Position Helper (Calculates chart ms from section-relative ms or s)
      const sectionBox = document.createElement('div');
      sectionBox.className = 'space-y-1.5 rounded-md border border-cyan-500/40 bg-slate-900/80 px-2 py-1.5 text-[11px] text-slate-300';

      const sectionTopRow = document.createElement('div');
      sectionTopRow.className = 'flex items-center justify-between gap-1';
      const sectionTitle = document.createElement('span');
      sectionTitle.className = 'font-bold text-cyan-300';
      sectionTitle.textContent = 'What Section:';

      const btnGroup = document.createElement('div');
      btnGroup.className = 'flex items-center gap-1';

      const sectionReadout = document.createElement('div');
      sectionReadout.className = 'flex items-center justify-between rounded bg-black/70 px-2 py-1 text-[10px] text-slate-300';

      const sectionJumpRow = document.createElement('div');
      sectionJumpRow.className = 'flex items-center justify-between gap-1.5 rounded bg-black/70 px-2 py-1 text-[10px] text-slate-300';
      const sectionJumpLabel = document.createElement('span');
      sectionJumpLabel.className = 'text-cyan-200';
      sectionJumpLabel.textContent = 'Set Section Time:';

      const sectionJumpControls = document.createElement('div');
      sectionJumpControls.className = 'flex items-center gap-1';

      const sectionJumpInput = document.createElement('input');
      sectionJumpInput.type = 'number';
      sectionJumpInput.step = 'any';
      sectionJumpInput.placeholder = '0';
      sectionJumpInput.className = 'w-20 rounded border border-cyan-500/60 bg-slate-950 px-1.5 py-0.5 text-right text-xs text-cyan-200 focus:border-cyan-300 focus:outline-none';

      const sectionUnitSelect = document.createElement('select');
      sectionUnitSelect.className = 'rounded border border-cyan-500/60 bg-slate-950 px-1 py-0.5 text-[10px] font-bold text-cyan-300 focus:border-cyan-300 focus:outline-none';
      sectionUnitSelect.innerHTML = `
        <option value="ms">ms</option>
        <option value="s">s</option>
      `;
      sectionUnitSelect.value = currentEvent.sectionTimeUnit === 's' ? 's' : 'ms';

      const getSectionMetrics = () => {
        const introMs = Math.max(0, (Number(song.introDuration) || 0) * 1000);
        const songDurSec = typeof MediaController !== 'undefined' && MediaController.getDurationSec
          ? MediaController.getDurationSec()
          : (Number.isFinite(song.duration) && song.duration > 0 ? song.duration : 60);
        const songDurMs = Math.max(0, songDurSec * 1000);
        const maxMs = typeof getEditorMaxSongMs === 'function'
          ? getEditorMaxSongMs(song)
          : Math.max(0, songDurMs + Math.max(0, (Number(song.endingDuration) || 0) * 1000));
        return { introMs, songDurMs, minMs: -introMs, maxMs };
      };

      const roundChartMs = v => Math.round(v * 1000) / 1000;
      const roundDisplaySec = v => Math.round(v * 1000) / 1000;

      const sectionToChartMs = (sectionId, sectionTimeMs) => {
        const { introMs, songDurMs } = getSectionMetrics();
        if (sectionId === 'intro') return sectionTimeMs - introMs;
        if (sectionId === 'ending') return songDurMs + sectionTimeMs;
        return sectionTimeMs;
      };

      const chartToSectionMs = (sectionId, chartTimeMs) => {
        const { introMs, songDurMs } = getSectionMetrics();
        if (sectionId === 'intro') return roundChartMs(chartTimeMs + introMs);
        if (sectionId === 'ending') return roundChartMs(chartTimeMs - songDurMs);
        return roundChartMs(chartTimeMs);
      };

      const formatSectionValue = (sectionMs, unit) => {
        return unit === 's' ? `${roundDisplaySec(sectionMs / 1000)} s` : `${roundChartMs(sectionMs)} ms`;
      };

      const formatSectionInputValue = (sectionMs, unit) => {
        return String(unit === 's' ? roundDisplaySec(sectionMs / 1000) : roundChartMs(sectionMs));
      };

      const unitToSectionMs = (rawValue, unit) => {
        return unit === 's' ? rawValue * 1000 : rawValue;
      };

      const updateSectionReadout = () => {
        const selectedSection = currentEvent.sectionHint || '';
        const unit = sectionUnitSelect.value === 's' ? 's' : 'ms';
        Array.from(btnGroup.children).forEach(btn => {
          const isActive = btn.dataset.section === selectedSection;
          btn.className = isActive
            ? 'rounded border border-cyan-400 bg-cyan-600 px-1.5 py-0.5 text-[10px] font-bold text-black'
            : 'rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-400 hover:text-white';
        });

        if (!selectedSection) {
          sectionReadout.classList.add('hidden');
          sectionJumpRow.classList.add('hidden');
          return;
        }

        const displayMs = chartToSectionMs(selectedSection, activeEventEditTime);
        const labelText = selectedSection === 'intro'
          ? 'Intro Section Time:'
          : selectedSection === 'ending'
            ? 'Ending Section Time:'
            : 'Song Section Time:';

        sectionReadout.classList.remove('hidden');
        sectionReadout.innerHTML = `<span>${labelText}</span><span class="font-bold text-cyan-200">${formatSectionValue(displayMs, unit)}</span>`;

        sectionJumpRow.classList.remove('hidden');
        sectionJumpLabel.textContent = selectedSection === 'intro'
          ? 'Intro Offset:'
          : selectedSection === 'ending'
            ? 'Ending Offset:'
            : 'Song Time:';
        if (document.activeElement !== sectionJumpInput) {
          sectionJumpInput.value = formatSectionInputValue(displayMs, unit);
        }
      };

      const applySectionJumpValue = () => {
        const selectedSection = currentEvent.sectionHint || '';
        if (!selectedSection) return;
        const unit = sectionUnitSelect.value === 's' ? 's' : 'ms';
        const parsed = parseFloat(sectionJumpInput.value);
        const { minMs, maxMs } = getSectionMetrics();
        const currentSectionMs = chartToSectionMs(selectedSection, activeEventEditTime);
        if (!Number.isFinite(parsed)) {
          sectionJumpInput.value = formatSectionInputValue(currentSectionMs, unit);
          return;
        }
        const sectionMs = unitToSectionMs(parsed, unit);
        const rawChartMs = sectionToChartMs(selectedSection, sectionMs);
        const clampedChartMs = Math.max(minMs, Math.min(maxMs, roundChartMs(rawChartMs)));
        const clampedSectionMs = chartToSectionMs(selectedSection, clampedChartMs);
        sectionJumpInput.value = formatSectionInputValue(clampedSectionMs, unit);
        if (Math.abs(clampedChartMs - activeEventEditTime) < 0.001) return;

        recordStudioHistory();
        if (moveEventGroupToTime(activeEventEditTime, clampedChartMs)) {
          timeMoverInput.value = String(roundChartMs(activeEventEditTime));
          updateSectionReadout();
          scheduleStudioDraftSave();
          SoundEngine.playEditorSFX('notePlace');
        }
      };

      sectionUnitSelect.addEventListener('change', () => {
        recordStudioHistory();
        currentEvent.sectionTimeUnit = sectionUnitSelect.value === 's' ? 's' : 'ms';
        const selectedSection = currentEvent.sectionHint || '';
        if (selectedSection) {
          const currentSectionMs = chartToSectionMs(selectedSection, activeEventEditTime);
          sectionJumpInput.value = formatSectionInputValue(currentSectionMs, sectionUnitSelect.value);
        }
        updateSectionReadout();
        scheduleStudioDraftSave();
        SoundEngine.playEditorSFX('scroll');
      });

      sectionJumpInput.addEventListener('input', applySectionJumpValue);
      sectionJumpInput.addEventListener('change', applySectionJumpValue);

      [
        { id: '', label: 'None' },
        { id: 'intro', label: 'Intro' },
        { id: 'song', label: 'Song' },
        { id: 'ending', label: 'Ending' }
      ].forEach(sec => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.section = sec.id;
        btn.textContent = sec.label;
        btn.addEventListener('click', () => {
          recordStudioHistory();
          if (!sec.id) delete currentEvent.sectionHint;
          else currentEvent.sectionHint = sec.id;
          updateSectionReadout();
          scheduleStudioDraftSave();
          SoundEngine.playEditorSFX('scroll');
        });
        btnGroup.appendChild(btn);
      });

      sectionJumpControls.append(sectionJumpInput, sectionUnitSelect);
      sectionJumpRow.append(sectionJumpLabel, sectionJumpControls);
      sectionTopRow.append(sectionTitle, btnGroup);
      sectionBox.append(sectionTopRow, sectionReadout, sectionJumpRow);
      formBody.appendChild(sectionBox);
      updateSectionReadout();

      const prevTargetEndMs = getPreviousEventEndMs(song, activeEventEditTime);
      const snapLabel = '⏭ Snap to Prev Event End';

      const snapPrevAnimBtn = document.createElement('button');
      snapPrevAnimBtn.type = 'button';
      snapPrevAnimBtn.className = prevTargetEndMs !== null
        ? 'w-full rounded-md border border-emerald-500/70 bg-emerald-950/75 px-2.5 py-1.5 text-left text-[11px] font-bold text-emerald-300 hover:bg-emerald-800/70 hover:text-white transition flex items-center justify-between'
        : 'w-full rounded-md border border-slate-700 bg-slate-900/50 px-2.5 py-1.5 text-left text-[11px] font-bold text-slate-500 cursor-not-allowed flex items-center justify-between';
      snapPrevAnimBtn.disabled = prevTargetEndMs === null;
      snapPrevAnimBtn.title = prevTargetEndMs !== null
        ? 'Move this event to the exact end timestamp of the previous event (0 ms gap)'
        : 'No earlier event found in this chart';
      snapPrevAnimBtn.innerHTML = prevTargetEndMs !== null
        ? `<span>${snapLabel}</span><span class="font-mono text-emerald-200">${prevTargetEndMs} ms</span>`
        : `<span>${snapLabel}</span><span>None</span>`;

      snapPrevAnimBtn.addEventListener('click', () => {
        const targetEndMs = getPreviousEventEndMs(song, activeEventEditTime);
        if (targetEndMs === null) {
          showToast('No earlier event found in this chart.', '#ff3355');
          return;
        }
        if (Math.abs(targetEndMs - activeEventEditTime) < 0.001) {
          showToast(`Already aligned seamlessly at ${targetEndMs} ms!`, '#00f0ff');
          return;
        }
        recordStudioHistory();
        if (moveEventGroupToTime(activeEventEditTime, targetEndMs)) {
          scheduleStudioDraftSave();
          SoundEngine.playEditorSFX('notePlace');
          showToast(`Snapped seamlessly to previous event end (${targetEndMs} ms)!`, '#26ff6b');
        }
      });
      formBody.appendChild(snapPrevAnimBtn);

      const brokenTotal = (song.events || []).filter(isBrokenChartEvent).length;
      const cleanBrokenBtn = document.createElement('button');
      cleanBrokenBtn.type = 'button';
      cleanBrokenBtn.className = brokenTotal > 0
        ? 'w-full rounded-md border border-rose-500/80 bg-rose-950/80 px-2.5 py-1.5 text-left text-[11px] font-bold text-rose-200 hover:bg-rose-800/80 hover:text-white transition flex items-center justify-between'
        : 'w-full rounded-md border border-slate-700 bg-slate-900/50 px-2.5 py-1.5 text-left text-[11px] font-bold text-slate-500 cursor-not-allowed flex items-center justify-between';
      cleanBrokenBtn.disabled = brokenTotal === 0;
      cleanBrokenBtn.title = brokenTotal > 0
        ? 'Delete all broken or unknown events across the entire chart'
        : 'No broken or unknown events in this chart';
      cleanBrokenBtn.innerHTML = brokenTotal > 0
        ? `<span>🧹 Remove Broken Events</span><span class="font-mono text-rose-300">${brokenTotal}</span>`
        : `<span>🧹 Remove Broken Events</span><span>0</span>`;
      cleanBrokenBtn.addEventListener('click', () => removeBrokenChartEvents());
      formBody.appendChild(cleanBrokenBtn);

      const timelineMeta = EVENT_TIMELINE_META[currentEvent.type];
      if (timelineMeta) {
        const colorLegend = document.createElement('div');
        colorLegend.className = 'flex items-center gap-2 rounded-md border border-slate-700 bg-black/75 px-2 py-1 text-[10px] text-slate-300';
        const swatch = document.createElement('span');
        swatch.className = 'inline-block h-2.5 w-2.5 shrink-0 rounded-full';
        swatch.style.backgroundColor = timelineMeta.color;
        swatch.style.boxShadow = `0 0 6px ${timelineMeta.color}`;
        const label = document.createElement('span');
        label.innerHTML = `<strong style="color:${timelineMeta.color}">${timelineMeta.colorName} Line</strong> = ${timelineMeta.label}`;
        colorLegend.append(swatch, label);
        formBody.appendChild(colorLegend);
      }

      const lines = getSongStrumLines(song);
      const characterExtras = [];
      lines.forEach((line, index) => {
        const ownerSheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, line.id) : null;
        if (Array.isArray(ownerSheet?.attachments)) {
          ownerSheet.attachments.forEach((att, attIdx) => {
            if (!att) return;
            const attKey = att.id || att.name || `att-${attIdx}`;
            characterExtras.push({
              value: `att:${line.id}:${attKey}`,
              label: `${att.name || `Attachment ${attIdx + 1}`} (${formatStrumLineLabel(line, index)})`,
              sheet: att
            });
          });
        }
      });

      const makeStrumlineSelect = (labelText, includeExtras = false) => {
        const wrap = document.createElement('label');
        wrap.className = 'block space-y-1 text-xs text-slate-200';
        wrap.appendChild(document.createTextNode(labelText));
        const select = document.createElement('select');
        select.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';

        if (includeExtras && characterExtras.length > 0) {
          const charGroup = document.createElement('optgroup');
          charGroup.label = 'Characters';
          lines.forEach((line, index) => {
            const opt = document.createElement('option');
            opt.value = line.id;
            opt.textContent = formatStrumLineLabel(line, index);
            charGroup.appendChild(opt);
          });
          select.appendChild(charGroup);

          const extrasGroup = document.createElement('optgroup');
          extrasGroup.label = 'Character Extras';
          characterExtras.forEach(extra => {
            const opt = document.createElement('option');
            opt.value = extra.value;
            opt.textContent = extra.label;
            extrasGroup.appendChild(opt);
          });
          select.appendChild(extrasGroup);
        } else {
          lines.forEach((line, index) => {
            const opt = document.createElement('option');
            opt.value = line.id;
            opt.textContent = formatStrumLineLabel(line, index);
            select.appendChild(opt);
          });
        }

        const isKnownExtra = includeExtras && characterExtras.some(e => e.value === currentEvent.lineId);
        select.value = (isKnownExtra || lines.some(l => l.id === currentEvent.lineId))
          ? currentEvent.lineId
          : lines[0].id;
        select.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.lineId = select.value;
          renderCodenameEventPopover();
        });
        wrap.appendChild(select);
        return wrap;
      };

      if (currentEvent.type === 'play-animation') {
        formBody.appendChild(makeStrumlineSelect('Character', true));

        // Gather all animations from the character's (or Character Extra's) primary & linked sprite sheets
        const animSet = new Set();
        const selectedExtra = characterExtras.find(e => e.value === currentEvent.lineId);
        const sheet = selectedExtra ? selectedExtra.sheet : getCharacterSpriteSheet(song, currentEvent.lineId);
        const allSheets = typeof getAllCharacterSheetSources === 'function'
          ? getAllCharacterSheetSources(sheet)
          : (sheet ? [sheet] : []);
        allSheets.forEach(src => {
          if (src && src.animations) {
            Object.keys(src.animations).forEach(name => {
              if (name) animSet.add(name);
            });
          }
          if (src && Array.isArray(src.frames)) {
            src.frames.forEach(f => {
              const raw = (f.name || '').replace(/\d+$/, '').trim();
              if (raw) animSet.add(raw);
            });
          }
        });
        // Fallback standard character poses if no custom sprite sheet is loaded (or in addition to it)
        if (animSet.size === 0) {
          ['idle', 'singLEFT', 'singDOWN', 'singUP', 'singRIGHT', 'singLEFTmiss', 'singDOWNmiss', 'singUPmiss', 'singRIGHTmiss', 'hey', 'cheer'].forEach(a => animSet.add(a));
        }

        const animNames = Array.from(animSet);
        const animWrap = document.createElement('label');
        animWrap.className = 'block space-y-1 text-xs text-slate-200';
        animWrap.appendChild(document.createTextNode('Animation'));

        const animSelect = document.createElement('select');
        animSelect.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';

        animNames.forEach(animName => {
          const opt = document.createElement('option');
          opt.value = animName;
          opt.textContent = animName;
          animSelect.appendChild(opt);
        });

        const customOpt = document.createElement('option');
        customOpt.value = '__custom__';
        customOpt.textContent = 'Custom animation name...';
        animSelect.appendChild(customOpt);

        const customInput = document.createElement('input');
        customInput.type = 'text';
        customInput.placeholder = 'Enter animation name';
        customInput.className = 'mt-1.5 w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';

        const currentAnim = currentEvent.animation || '';
        const isKnownAnim = animNames.includes(currentAnim);
        if (isKnownAnim) {
          animSelect.value = currentAnim;
          customInput.classList.add('hidden');
        } else if (currentAnim && currentAnim !== 'animation') {
          animSelect.value = '__custom__';
          customInput.value = currentAnim;
          customInput.classList.remove('hidden');
        } else {
          // Default to first available animation on the selected character
          currentEvent.animation = animNames[0] || 'idle';
          animSelect.value = currentEvent.animation;
          customInput.classList.add('hidden');
        }

        const endTimeWrap = document.createElement('label');
        endTimeWrap.className = 'block space-y-1 rounded-md border border-emerald-500/40 bg-emerald-950/25 p-2 text-xs text-emerald-200';
        endTimeWrap.appendChild(document.createTextNode('Animation End Time (Seconds, 0 = Infinite Loop)'));

        const endTimeInput = document.createElement('input');
        endTimeInput.type = 'number';
        endTimeInput.min = '0';
        endTimeInput.max = '999';
        endTimeInput.step = '0.05';
        endTimeInput.placeholder = '0 (loop until next pose)';
        endTimeInput.className = 'w-full rounded-md border border-emerald-500/60 bg-black px-2 py-1 text-xs text-white';
        const initialEndTime = parseFloat(currentEvent.endTime);
        endTimeInput.value = Number.isFinite(initialEndTime) && initialEndTime > 0 ? initialEndTime : '';

        endTimeInput.addEventListener('focus', () => recordStudioHistory(), { once: true });
        endTimeInput.addEventListener('input', () => {
          const parsed = parseFloat(endTimeInput.value);
          if (Number.isFinite(parsed) && parsed > 0) {
            currentEvent.endTime = Math.min(999, parsed);
          } else {
            delete currentEvent.endTime;
          }
        });
        endTimeInput.addEventListener('change', () => {
          const parsed = parseFloat(endTimeInput.value);
          if (Number.isFinite(parsed) && parsed > 0) {
            const clamped = Math.min(999, parsed);
            endTimeInput.value = clamped;
            currentEvent.endTime = clamped;
          } else {
            endTimeInput.value = '';
            delete currentEvent.endTime;
          }
          scheduleStudioDraftSave();
        });
        endTimeWrap.appendChild(endTimeInput);

        const syncLoopEndTimeVisibility = (clearIfNotLooped = false) => {
          const selectedName = animSelect.value === '__custom__'
            ? customInput.value.trim()
            : animSelect.value;
          const animSettingsInfo = sheet && sheet.animationSettings ? sheet.animationSettings[selectedName] : null;
          const animDirectInfo = sheet && sheet.animations ? sheet.animations[selectedName] : null;
          const hasExistingEndTime = Number.isFinite(Number(currentEvent.endTime)) && Number(currentEvent.endTime) > 0;
          const isLooped = Boolean(
            (animSettingsInfo && (animSettingsInfo.looped === true || animSettingsInfo.loop === true)) ||
            (animDirectInfo && !Array.isArray(animDirectInfo) && (animDirectInfo.looped === true || animDirectInfo.loop === true)) ||
            hasExistingEndTime
          );
          endTimeWrap.classList.toggle('hidden', !isLooped);
          if (!isLooped && clearIfNotLooped) {
            delete currentEvent.endTime;
          }
        };

        animSelect.addEventListener('change', () => {
          recordStudioHistory();
          if (animSelect.value === '__custom__') {
            customInput.classList.remove('hidden');
            customInput.focus();
            currentEvent.animation = customInput.value.trim() || 'animation';
          } else {
            customInput.classList.add('hidden');
            currentEvent.animation = animSelect.value;
          }
          syncLoopEndTimeVisibility();
          scheduleStudioDraftSave();
        });

        customInput.addEventListener('input', () => {
          currentEvent.animation = customInput.value;
          syncLoopEndTimeVisibility();
        });
        customInput.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.animation = customInput.value.trim() || 'animation';
          syncLoopEndTimeVisibility();
          scheduleStudioDraftSave();
        });

        syncLoopEndTimeVisibility();
        animWrap.append(animSelect, customInput);
        formBody.append(animWrap, endTimeWrap);

        const forcedLabel = document.createElement('label');
        forcedLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
        const forcedCheck = document.createElement('input');
        forcedCheck.type = 'checkbox';
        forcedCheck.checked = currentEvent.forced !== false;
        forcedCheck.className = 'h-4 w-4 accent-purple-500';
        forcedCheck.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.forced = forcedCheck.checked;
        });
        forcedLabel.append(forcedCheck, document.createTextNode('Is forced?'));
        formBody.appendChild(forcedLabel);

        const ctxWrap = document.createElement('label');
        ctxWrap.className = 'block space-y-1 text-xs text-slate-200';
        ctxWrap.appendChild(document.createTextNode('Animation Context'));
        const ctxSelect = document.createElement('select');
        ctxSelect.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';
        ['NONE', 'SING', 'DANCE', 'MISS', 'LOCK'].forEach(ctxVal => {
          const opt = document.createElement('option');
          opt.value = ctxVal;
          opt.textContent = ctxVal;
          ctxSelect.appendChild(opt);
        });
        ctxSelect.value = currentEvent.context || 'NONE';
        ctxSelect.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.context = ctxSelect.value;
        });
        ctxWrap.appendChild(ctxSelect);
        formBody.appendChild(ctxWrap);

        const revertIdleLabel = document.createElement('label');
        revertIdleLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
        const revertIdleCheck = document.createElement('input');
        revertIdleCheck.type = 'checkbox';
        revertIdleCheck.checked = currentEvent.revertToIdle === false;
        revertIdleCheck.className = 'h-4 w-4 accent-emerald-400';
        revertIdleCheck.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.revertToIdle = !revertIdleCheck.checked;
          scheduleStudioDraftSave();
        });
        revertIdleLabel.append(revertIdleCheck, document.createTextNode('Dont Revert To Idle'));
        formBody.appendChild(revertIdleLabel);

        const holdFirstLabel = document.createElement('label');
        holdFirstLabel.className = 'flex items-center gap-2 text-xs text-cyan-200 cursor-pointer';
        const holdFirstCheck = document.createElement('input');
        holdFirstCheck.type = 'checkbox';
        holdFirstCheck.checked = Boolean(currentEvent.holdFirstFrameBefore);
        holdFirstCheck.className = 'h-4 w-4 accent-cyan-400';
        holdFirstCheck.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.holdFirstFrameBefore = holdFirstCheck.checked;
          scheduleStudioDraftSave();
        });
        holdFirstLabel.append(holdFirstCheck, document.createTextNode('Hold First Frame Before Event'));
        formBody.appendChild(holdFirstLabel);
      } else if (currentEvent.type === 'toggle-alt-idle') {
        const makeCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = currentEvent[key] !== false;
          chk.className = 'h-4 w-4 accent-purple-500';
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };
        formBody.append(
          makeCheck('Enable On Sing Poses', 'enableSing'),
          makeCheck('Enable On Idle', 'enableIdle'),
          makeStrumlineSelect('Strumline')
        );
      } else if (currentEvent.type === 'play-video') {
        const removeVideoLabel = document.createElement('label');
        removeVideoLabel.className = 'flex items-center gap-2 text-xs font-semibold text-rose-300 cursor-pointer';
        const removeVideoChk = document.createElement('input');
        removeVideoChk.type = 'checkbox';
        removeVideoChk.checked = Boolean(currentEvent.removeVideo);
        removeVideoChk.className = 'h-4 w-4 accent-rose-500';
        removeVideoChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.removeVideo = removeVideoChk.checked;
          renderCodenameEventPopover();
        });
        removeVideoLabel.append(removeVideoChk, document.createTextNode('Remove Current Video'));
        formBody.appendChild(removeVideoLabel);

        if (currentEvent.removeVideo) {
          const hint = document.createElement('p');
          hint.className = 'text-[11px] text-slate-400';
          hint.textContent = 'Stops and removes the video currently playing from the Video Event.';
          formBody.appendChild(hint);
        } else {
          const fileWrap = document.createElement('div');
          fileWrap.className = 'space-y-1.5 text-xs text-slate-200';
          const fileTitle = document.createElement('div');
          fileTitle.textContent = 'Video File (.mp4 / .webm)';

          const fileBtn = document.createElement('label');
          fileBtn.className = 'block w-full cursor-pointer rounded-md border border-cyan-500/70 bg-cyan-950/60 px-2.5 py-1.5 text-center font-bold text-cyan-200 hover:bg-cyan-900/70 truncate';
          fileBtn.textContent = currentEvent.videoName || (currentEvent.videoUrl ? 'Loaded Video File' : 'Choose Local Video File...');

          const fileInput = document.createElement('input');
          fileInput.type = 'file';
          fileInput.accept = 'video/mp4,video/webm,video/ogg,video/*';
          fileInput.className = 'hidden';
          fileInput.addEventListener('change', e => {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            recordStudioHistory();
            currentEvent.videoUrl = URL.createObjectURL(file);
            currentEvent.videoName = file.name;
            EventVideoController.preload(currentEvent.videoUrl);
            renderCodenameEventPopover();
          });
          fileBtn.appendChild(fileInput);

          const urlInput = document.createElement('input');
          urlInput.type = 'text';
          urlInput.placeholder = 'Or GitHub / direct .mp4/.webm URL (no YouTube)';
          urlInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-[11px] text-white';
          urlInput.value = currentEvent.videoUrl && !currentEvent.videoUrl.startsWith('blob:') ? currentEvent.videoUrl : '';
          urlInput.addEventListener('change', () => {
            const raw = urlInput.value.trim();
            if (extractYouTubeID(raw)) {
              showToast('YouTube links are not supported for Video Events. Use a video file.', '#ff3355');
              urlInput.value = '';
              return;
            }
            const converted = raw && typeof normalizeGitHubAudioUrl === 'function'
              ? normalizeGitHubAudioUrl(raw)
              : raw.replace(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
            urlInput.value = converted;
            recordStudioHistory();
            currentEvent.videoUrl = converted;
            currentEvent.videoName = converted ? decodeURIComponent(converted.split('/').pop().split('?')[0]) : '';
            if (converted) EventVideoController.preload(converted);
            renderCodenameEventPopover();
          });

          fileWrap.append(fileTitle, fileBtn, urlInput);
          formBody.appendChild(fileWrap);

          const makeVideoCheck = (labelText, key) => {
            const lbl = document.createElement('label');
            lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.checked = Boolean(currentEvent[key]);
            chk.className = 'h-4 w-4 accent-cyan-400';
            chk.addEventListener('change', () => {
              recordStudioHistory();
              currentEvent[key] = chk.checked;
            });
            lbl.append(chk, document.createTextNode(labelText));
            return lbl;
          };

          const fitWrap = document.createElement('label');
          fitWrap.className = 'block space-y-1 text-xs text-slate-200';
          fitWrap.appendChild(document.createTextNode('Fit Mode'));
          const fitSelect = document.createElement('select');
          fitSelect.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          fitSelect.innerHTML = `
            <option value="cover">Cover (Fill 16:9 Stage)</option>
            <option value="contain">Contain (Letterbox)</option>
            <option value="stretch">Stretch</option>
          `;
          fitSelect.value = currentEvent.fit || 'cover';
          fitSelect.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.fit = fitSelect.value;
          });
          fitWrap.appendChild(fitSelect);

          const fitBlackBarsLabel = document.createElement('label');
          fitBlackBarsLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const fitBlackBarsChk = document.createElement('input');
          fitBlackBarsChk.type = 'checkbox';
          fitBlackBarsChk.checked = currentEvent.fitBetweenBlackBars !== false;
          fitBlackBarsChk.className = 'h-4 w-4 accent-cyan-400';
          fitBlackBarsChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.fitBetweenBlackBars = fitBlackBarsChk.checked;
          });
          fitBlackBarsLabel.append(fitBlackBarsChk, document.createTextNode('Fit Between Top & Bottom Black Bars'));

          formBody.append(
            makeVideoCheck('Loop Video', 'loop'),
            makeVideoCheck('Mute Video Audio', 'muteAudio'),
            fitBlackBarsLabel,
            fitWrap
          );
        }
      } else if (currentEvent.type === 'play-sound') {
        const stopSoundsLabel = document.createElement('label');
        stopSoundsLabel.className = 'flex items-center gap-2 text-xs font-semibold text-rose-300 cursor-pointer';
        const stopSoundsChk = document.createElement('input');
        stopSoundsChk.type = 'checkbox';
        stopSoundsChk.checked = Boolean(currentEvent.stopSounds);
        stopSoundsChk.className = 'h-4 w-4 accent-rose-500';
        stopSoundsChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.stopSounds = stopSoundsChk.checked;
          renderCodenameEventPopover();
        });
        stopSoundsLabel.append(stopSoundsChk, document.createTextNode('Stop Active Event Sounds'));
        formBody.appendChild(stopSoundsLabel);

        if (currentEvent.stopSounds) {
          const hint = document.createElement('p');
          hint.className = 'text-[11px] text-slate-400';
          hint.textContent = 'Stops all sound effects currently playing from Playsound events.';
          formBody.appendChild(hint);
        } else {
          const fileWrap = document.createElement('div');
          fileWrap.className = 'space-y-1.5 text-xs text-slate-200';
          const fileTitle = document.createElement('div');
          fileTitle.textContent = 'Sound File (.ogg / .mp3 / .wav)';

          const fileBtn = document.createElement('label');
          fileBtn.className = 'block w-full cursor-pointer rounded-md border border-sky-500/70 bg-sky-950/60 px-2.5 py-1.5 text-center font-bold text-sky-200 hover:bg-sky-900/70 truncate';
          fileBtn.textContent = currentEvent.soundName || (currentEvent.soundUrl ? 'Loaded Sound File' : 'Choose Local Sound File...');

          const fileInput = document.createElement('input');
          fileInput.type = 'file';
          fileInput.accept = 'audio/ogg,audio/mpeg,audio/wav,audio/mp3,audio/*';
          fileInput.className = 'hidden';
          fileInput.addEventListener('change', e => {
            const file = e.target.files && e.target.files[0];
            e.target.value = '';
            if (!file) return;
            recordStudioHistory();
            currentEvent.soundUrl = URL.createObjectURL(file);
            currentEvent.soundName = file.name;
            if (typeof EventSoundController !== 'undefined') EventSoundController.preload(currentEvent.soundUrl);
            getCachedEventSoundDurationMs(currentEvent.soundUrl);
            renderCodenameEventPopover();
          });
          fileBtn.appendChild(fileInput);

          const toRawGitHubUrl = rawInput => {
            const trimmed = rawInput.trim();
            if (!trimmed) return '';
            if (typeof normalizeGitHubAudioUrl === 'function') {
              const normalized = normalizeGitHubAudioUrl(trimmed);
              if (normalized !== trimmed) return normalized;
            }
            return trimmed
              .replace(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3')
              .replace(/^https?:\/\/raw\.github\.com\/([^/]+)\/([^/]+)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
          };

          const urlInput = document.createElement('input');
          urlInput.type = 'text';
          urlInput.placeholder = 'Or GitHub / direct .ogg / .mp3 / .wav URL';
          urlInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-[11px] text-white';
          urlInput.value = currentEvent.soundUrl && !currentEvent.soundUrl.startsWith('blob:') ? currentEvent.soundUrl : '';
          urlInput.addEventListener('change', () => {
            const raw = urlInput.value.trim();
            if (extractYouTubeID(raw)) {
              showToast('YouTube links are not supported for Playsound events. Use an audio file.', '#ff3355');
              urlInput.value = '';
              return;
            }
            const converted = toRawGitHubUrl(raw);
            urlInput.value = converted;
            recordStudioHistory();
            currentEvent.soundUrl = converted;
            currentEvent.soundName = converted ? decodeURIComponent(converted.split('/').pop().split('?')[0]) : '';
            if (converted) {
              if (typeof EventSoundController !== 'undefined') EventSoundController.preload(converted);
              getCachedEventSoundDurationMs(converted);
            }
            renderCodenameEventPopover();
          });

          fileWrap.append(fileTitle, fileBtn, urlInput);
          formBody.appendChild(fileWrap);

          const volWrap = document.createElement('label');
          volWrap.className = 'block space-y-1 text-xs text-slate-200';
          const initialVol = Number.isFinite(parseFloat(currentEvent.volume)) ? Math.max(0, Math.min(2, parseFloat(currentEvent.volume))) : 1;
          const volHeader = document.createElement('div');
          volHeader.className = 'flex justify-between';
          volHeader.innerHTML = `<span>Volume</span><span class="text-sky-300">${Math.round(initialVol * 100)}%</span>`;
          const volInput = document.createElement('input');
          volInput.type = 'range';
          volInput.min = '0';
          volInput.max = '2';
          volInput.step = '0.05';
          volInput.value = initialVol;
          volInput.className = 'w-full accent-sky-400';
          volInput.addEventListener('focus', () => recordStudioHistory(), { once: true });
          volInput.addEventListener('input', () => {
            const val = parseFloat(volInput.value);
            currentEvent.volume = Number.isFinite(val) ? val : 1;
            volHeader.lastElementChild.textContent = `${Math.round(currentEvent.volume * 100)}%`;
          });
          volWrap.append(volHeader, volInput);

          const pitchWrap = document.createElement('label');
          pitchWrap.className = 'block space-y-1 text-xs text-slate-200';
          const initialPitch = Number.isFinite(parseFloat(currentEvent.pitch)) ? Math.max(0.25, Math.min(3, parseFloat(currentEvent.pitch))) : 1;
          pitchWrap.appendChild(document.createTextNode('Pitch / Playback Speed (0.25–3.0)'));
          const pitchInput = document.createElement('input');
          pitchInput.type = 'number';
          pitchInput.min = '0.25';
          pitchInput.max = '3';
          pitchInput.step = '0.05';
          pitchInput.value = initialPitch;
          pitchInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          pitchInput.addEventListener('change', () => {
            const parsed = parseFloat(pitchInput.value);
            const clamped = Number.isFinite(parsed) ? Math.max(0.25, Math.min(3, parsed)) : 1;
            pitchInput.value = clamped;
            recordStudioHistory();
            currentEvent.pitch = clamped;
          });
          pitchWrap.appendChild(pitchInput);

          const loopLabel = document.createElement('label');
          loopLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const loopChk = document.createElement('input');
          loopChk.type = 'checkbox';
          loopChk.checked = Boolean(currentEvent.loop);
          loopChk.className = 'h-4 w-4 accent-sky-400';
          loopChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.loop = loopChk.checked;
          });
          loopLabel.append(loopChk, document.createTextNode('Loop Sound'));

          formBody.append(volWrap, pitchWrap, loopLabel);
        }
      } else if (currentEvent.type === 'camera-flash') {
        const colorWrap = document.createElement('div');
        colorWrap.className = 'space-y-1 text-xs text-slate-200';
        const colorLbl = document.createElement('div');
        colorLbl.textContent = 'Flash Color (#Hex / 0xFF... / rgb)';
        colorWrap.append(colorLbl, createFlexibleColorControl(currentEvent.color, '#ffffff', val => {
          currentEvent.color = val;
        }));

        const durWrap = document.createElement('label');
        durWrap.className = 'block space-y-1 text-xs text-slate-200';
        durWrap.appendChild(document.createTextNode('Flash Duration (seconds, 0–99)'));
        const durInput = document.createElement('input');
        durInput.type = 'number';
        durInput.min = '0';
        durInput.max = '99';
        durInput.step = '0.05';
        durInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        const initialDur = parseFloat(currentEvent.duration);
        durInput.value = Number.isFinite(initialDur) ? Math.max(0, Math.min(99, initialDur)) : 0.5;
        durInput.addEventListener('input', () => {
          const parsed = parseFloat(durInput.value);
          if (Number.isFinite(parsed)) {
            currentEvent.duration = Math.max(0, Math.min(99, parsed));
          }
        });
        durInput.addEventListener('change', () => {
          const parsed = parseFloat(durInput.value);
          const clamped = Number.isFinite(parsed) ? Math.max(0, Math.min(99, parsed)) : 0.5;
          durInput.value = clamped;
          recordStudioHistory();
          currentEvent.duration = clamped;
        });
        durWrap.appendChild(durInput);

        const revLabel = document.createElement('label');
        revLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
        const revChk = document.createElement('input');
        revChk.type = 'checkbox';
        revChk.checked = Boolean(currentEvent.reversed);
        revChk.className = 'h-4 w-4 accent-rose-400';
        revChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.reversed = revChk.checked;
        });
        revLabel.append(revChk, document.createTextNode('Reversed? (Fade in, hold until end)'));

        formBody.append(colorWrap, durWrap, revLabel);
      } else if (currentEvent.type === 'character-focus' || currentEvent.type === 'camera-movement') {
        // Treat legacy camera-movement events as character-focus
        if (currentEvent.type === 'camera-movement') {
          currentEvent.type = 'character-focus';
          if (currentEvent.allowCameraMovement === undefined) currentEvent.allowCameraMovement = true;
          if (!Number.isFinite(Number(currentEvent.camSpeed))) currentEvent.camSpeed = 1;
        }

        const focusWrap = document.createElement('label');
        focusWrap.className = 'block space-y-1 text-xs text-slate-200';
        focusWrap.appendChild(document.createTextNode('Focus Target'));
        const focusSelect = document.createElement('select');
        focusSelect.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';

        const isV2Cam = !isLegacyCameraSystem(song);
        if (!isV2Cam) {
          const centerOpt = document.createElement('option');
          centerOpt.value = 'center';
          centerOpt.textContent = 'Center (Stage Middle)';
          focusSelect.appendChild(centerOpt);
        }

        lines.forEach((line, index) => {
          const opt = document.createElement('option');
          opt.value = line.id;
          opt.textContent = formatStrumLineLabel(line, index);
          focusSelect.appendChild(opt);
        });

        if (isV2Cam && currentEvent.lineId === 'center') {
          currentEvent.lineId = lines[0]?.id || 'opponent';
        }
        focusSelect.value = (!isV2Cam && currentEvent.lineId === 'center')
          ? 'center'
          : (lines.some(l => l.id === currentEvent.lineId) ? currentEvent.lineId : lines[0].id);

        focusSelect.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.lineId = focusSelect.value;
          renderCodenameEventPopover();
        });
        focusWrap.appendChild(focusSelect);
        formBody.appendChild(focusWrap);

        const allowCamLabel = document.createElement('label');
        allowCamLabel.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
        const allowCamChk = document.createElement('input');
        allowCamChk.type = 'checkbox';
        allowCamChk.checked = currentEvent.allowCameraMovement !== false;
        allowCamChk.className = 'h-4 w-4 accent-cyan-400';
        allowCamLabel.append(allowCamChk, document.createTextNode('Allow Camera Movement'));
        formBody.appendChild(allowCamLabel);

        const speedWrap = document.createElement('label');
        speedWrap.className = 'block space-y-1 text-xs text-slate-200';
        speedWrap.appendChild(document.createTextNode('Camera Speed (1 = default stage speed)'));
        const speedInput = document.createElement('input');
        speedInput.type = 'number';
        speedInput.min = '0.05';
        speedInput.max = '20';
        speedInput.step = '0.1';
        speedInput.value = Number.isFinite(Number(currentEvent.camSpeed)) && Number(currentEvent.camSpeed) > 0
          ? Number(currentEvent.camSpeed)
          : 1;
        speedInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        speedInput.addEventListener('focus', () => recordStudioHistory(), { once: true });
        speedInput.addEventListener('input', () => {
          const parsed = parseFloat(speedInput.value);
          if (Number.isFinite(parsed) && parsed > 0) currentEvent.camSpeed = parsed;
        });
        speedInput.addEventListener('change', () => {
          const parsed = parseFloat(speedInput.value);
          currentEvent.camSpeed = Number.isFinite(parsed) && parsed > 0 ? Math.max(0.05, Math.min(20, parsed)) : 1;
          speedInput.value = currentEvent.camSpeed;
          scheduleStudioDraftSave();
        });
        speedWrap.appendChild(speedInput);
        speedWrap.classList.toggle('hidden', !allowCamChk.checked);
        formBody.appendChild(speedWrap);

        const offsetWrap = document.createElement('div');
        offsetWrap.className = 'grid grid-cols-2 gap-1.5';
        const makeFocusOffset = (labelText, key) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-xs text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.step = '5';
          inp.placeholder = '0';
          inp.value = Number.isFinite(Number(currentEvent[key])) && Number(currentEvent[key]) !== 0
            ? Number(currentEvent[key])
            : '';
          inp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          inp.addEventListener('focus', () => recordStudioHistory(), { once: true });
          inp.addEventListener('input', () => {
            const parsed = parseFloat(inp.value);
            if (Number.isFinite(parsed) && parsed !== 0) currentEvent[key] = parsed;
            else delete currentEvent[key];
          });
          inp.addEventListener('change', () => {
            const parsed = parseFloat(inp.value);
            if (Number.isFinite(parsed) && parsed !== 0) {
              currentEvent[key] = parsed;
              inp.value = parsed;
            } else {
              delete currentEvent[key];
              inp.value = '';
            }
            scheduleStudioDraftSave();
          });
          wrap.appendChild(inp);
          return wrap;
        };
        offsetWrap.append(
          makeFocusOffset('Cam Offset X', 'camOffsetX'),
          makeFocusOffset('Cam Offset Y', 'camOffsetY')
        );
        offsetWrap.classList.toggle('hidden', !allowCamChk.checked);
        formBody.appendChild(offsetWrap);

        allowCamChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.allowCameraMovement = allowCamChk.checked;
          speedWrap.classList.toggle('hidden', !allowCamChk.checked);
          offsetWrap.classList.toggle('hidden', !allowCamChk.checked);
          scheduleStudioDraftSave();
        });
      } else if (
        currentEvent.type === 'camera-position' ||
        currentEvent.type === 'camera-zoom' ||
        currentEvent.type === 'add-camera-zoom'
      ) {
        const makeCamNum = (labelText, key, defaultVal, attrs = {}) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-xs text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = 'number';
          input.value = Number.isFinite(Number(currentEvent[key])) ? currentEvent[key] : defaultVal;
          input.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => recordStudioHistory(), { once: true });
          input.addEventListener('input', () => {
            const parsed = parseFloat(input.value);
            if (Number.isFinite(parsed)) currentEvent[key] = parsed;
          });
          input.addEventListener('change', () => {
            const parsed = parseFloat(input.value);
            currentEvent[key] = Number.isFinite(parsed) ? parsed : defaultVal;
            input.value = currentEvent[key];
            scheduleStudioDraftSave();
          });
          wrap.appendChild(input);
          return wrap;
        };

        const easeWrap = document.createElement('label');
        easeWrap.className = 'block space-y-1 text-xs text-slate-200';
        easeWrap.appendChild(document.createTextNode('Ease'));
        const easeSel = document.createElement('select');
        easeSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        easeSel.innerHTML = `
          <option value="linear">Linear</option>
          <option value="instant">Instant</option>
          <option value="quadIn">Quad In</option>
          <option value="quadOut">Quad Out</option>
          <option value="quadInOut">Quad In/Out</option>
          <option value="cubeIn">Cube In</option>
          <option value="cubeOut">Cube Out</option>
          <option value="cubeInOut">Cube In/Out</option>
          <option value="quartIn">Quart In</option>
          <option value="quartOut">Quart Out</option>
          <option value="quartInOut">Quart In/Out</option>
          <option value="quintIn">Quint In</option>
          <option value="quintOut">Quint Out</option>
          <option value="quintInOut">Quint In/Out</option>
          <option value="sineIn">Sine In</option>
          <option value="sineOut">Sine Out</option>
          <option value="sineInOut">Sine In/Out</option>
          <option value="expoIn">Expo In</option>
          <option value="expoOut">Expo Out</option>
          <option value="expoInOut">Expo In/Out</option>
          <option value="circIn">Circ In</option>
          <option value="circOut">Circ Out</option>
          <option value="circInOut">Circ In/Out</option>
          <option value="backIn">Back In</option>
          <option value="backOut">Back Out</option>
          <option value="backInOut">Back In/Out</option>
          <option value="elasticIn">Elastic In</option>
          <option value="elasticOut">Elastic Out</option>
          <option value="elasticInOut">Elastic In/Out</option>
          <option value="bounceIn">Bounce In</option>
          <option value="bounceOut">Bounce Out</option>
          <option value="bounceInOut">Bounce In/Out</option>
          <option value="smoothStepIn">SmoothStep In</option>
          <option value="smoothStepOut">SmoothStep Out</option>
          <option value="smoothStepInOut">SmoothStep In/Out</option>
        `;
        easeSel.value = currentEvent.ease || 'quadInOut';
        easeSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.ease = easeSel.value;
          scheduleStudioDraftSave();
        });
        easeWrap.appendChild(easeSel);

        if (currentEvent.type === 'camera-movement') {
          formBody.appendChild(makeStrumlineSelect('Target Character'));
        } else if (currentEvent.type === 'camera-position') {
          const resolveCharCamCoords = (targetId) => {
            if (!isLegacyCameraSystem(song)) {
              const id = targetId && targetId !== 'center' ? targetId : 'opponent';
              const pt = getCharacterCameraFocusPoint(song, id);
              return { x: Math.round(pt.x), y: Math.round(pt.y) };
            }
            const targetLine = lines.find(l => l.id === targetId);
            const camPositions = song?.customStage?.cameraPositions || {};
            let key = 'center';
            if (targetId === 'player' || targetLine?.attachment === 'player') key = 'player';
            else if (targetId === 'opponent' || targetLine?.attachment === 'opponent') key = 'opponent';
            const pos = camPositions[targetId] || camPositions[key] || camPositions.center || { x: 640, y: 360 };
            return { x: Math.round(Number(pos.x) || 640), y: Math.round(Number(pos.y) || 360) };
          };

          const useCharLbl = document.createElement('label');
          useCharLbl.className = 'flex items-center gap-2 text-xs font-bold text-cyan-200 cursor-pointer';
          const useCharChk = document.createElement('input');
          useCharChk.type = 'checkbox';
          useCharChk.checked = Boolean(currentEvent.useCharacterPos);
          useCharChk.className = 'h-4 w-4 accent-cyan-400';
          useCharLbl.append(useCharChk, document.createTextNode('Use Character Camera Position?'));

          const charPickWrap = document.createElement('label');
          charPickWrap.className = `block space-y-1 text-xs text-slate-200${useCharChk.checked ? '' : ' hidden'}`;
          charPickWrap.appendChild(document.createTextNode('Target Character'));
          const charPickSel = document.createElement('select');
          charPickSel.className = 'w-full rounded-md border border-cyan-500/70 bg-black px-2 py-1 text-xs text-white';

          if (isLegacyCameraSystem(song)) {
            const centerOpt = document.createElement('option');
            centerOpt.value = 'center';
            centerOpt.textContent = 'Center (Stage Middle)';
            charPickSel.appendChild(centerOpt);
          }
          lines.forEach((line, index) => {
            const opt = document.createElement('option');
            opt.value = line.id;
            opt.textContent = formatStrumLineLabel(line, index);
            charPickSel.appendChild(opt);
          });

          const defaultTarget = currentEvent.targetCharacterId || lines[0]?.id || 'opponent';
          charPickSel.value = (isLegacyCameraSystem(song) && defaultTarget === 'center')
            ? 'center'
            : (lines.some(l => l.id === defaultTarget) ? defaultTarget : (lines[0]?.id || 'opponent'));
          if (useCharChk.checked) currentEvent.targetCharacterId = charPickSel.value;

          const xFieldWrap = makeCamNum('Camera X', 'x', 640, { step: '10' });
          const yFieldWrap = makeCamNum('Camera Y', 'y', 360, { step: '10' });
          const xInp = xFieldWrap.querySelector('input');
          const yInp = yFieldWrap.querySelector('input');

          const offsetRow = document.createElement('div');
          offsetRow.className = `grid grid-cols-2 gap-1.5${useCharChk.checked ? '' : ' hidden'}`;
          const offXWrap = makeCamNum('Extra Offset X', 'charOffsetX', 0, { step: '5' });
          const offYWrap = makeCamNum('Extra Offset Y', 'charOffsetY', 0, { step: '5' });
          offsetRow.append(offXWrap, offYWrap);

          const syncCoordsFromChar = () => {
            const base = resolveCharCamCoords(charPickSel.value);
            const ox = Number.isFinite(Number(currentEvent.charOffsetX)) ? Number(currentEvent.charOffsetX) : 0;
            const oy = Number.isFinite(Number(currentEvent.charOffsetY)) ? Number(currentEvent.charOffsetY) : 0;
            currentEvent.x = base.x + ox;
            currentEvent.y = base.y + oy;
            if (xInp) xInp.value = currentEvent.x;
            if (yInp) yInp.value = currentEvent.y;
          };

          if (useCharChk.checked) {
            syncCoordsFromChar();
          }

          useCharChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.useCharacterPos = useCharChk.checked;
            charPickWrap.classList.toggle('hidden', !useCharChk.checked);
            offsetRow.classList.toggle('hidden', !useCharChk.checked);
            if (useCharChk.checked) {
              currentEvent.targetCharacterId = charPickSel.value;
              syncCoordsFromChar();
            }
            scheduleStudioDraftSave();
          });

          charPickSel.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.targetCharacterId = charPickSel.value;
            syncCoordsFromChar();
            scheduleStudioDraftSave();
          });

          [offXWrap.querySelector('input'), offYWrap.querySelector('input')].forEach(inp => {
            if (!inp) return;
            inp.addEventListener('input', () => { if (useCharChk.checked) syncCoordsFromChar(); });
            inp.addEventListener('change', () => { if (useCharChk.checked) syncCoordsFromChar(); });
          });

          charPickWrap.appendChild(charPickSel);
          formBody.append(useCharLbl, charPickWrap, offsetRow, xFieldWrap, yFieldWrap);
        } else if (currentEvent.type === 'camera-zoom') {
          const zoomLevelWrap = makeCamNum('Zoom Level (0.2–5.0)', 'zoom', 1.0, { min: '0.2', max: '5', step: '0.05' });
          zoomLevelWrap.classList.toggle('hidden', Boolean(currentEvent.mirrorLensDisable));
          formBody.appendChild(zoomLevelWrap);

          const mirrorBox = document.createElement('div');
          mirrorBox.className = 'space-y-2 rounded-md border border-cyan-500/40 bg-cyan-950/20 p-2';

          const mirrorToggleLbl = document.createElement('label');
          mirrorToggleLbl.className = 'flex items-center gap-2 text-xs font-bold text-cyan-200 cursor-pointer';
          const mirrorToggleChk = document.createElement('input');
          mirrorToggleChk.type = 'checkbox';
          mirrorToggleChk.checked = Boolean(currentEvent.mirrorLensEnabled);
          mirrorToggleChk.className = 'h-4 w-4 accent-cyan-400';

          const mirrorDisableLbl = document.createElement('label');
          mirrorDisableLbl.className = 'flex items-center gap-2 text-xs font-bold text-rose-300 cursor-pointer';
          const mirrorDisableChk = document.createElement('input');
          mirrorDisableChk.type = 'checkbox';
          mirrorDisableChk.checked = Boolean(currentEvent.mirrorLensDisable);
          mirrorDisableChk.className = 'h-4 w-4 accent-rose-400';

          const mirrorBody = document.createElement('div');
          mirrorBody.className = `space-y-1.5 pt-1 border-t border-cyan-500/25${(mirrorToggleChk.checked && !mirrorDisableChk.checked) ? '' : ' hidden'}`;

          const makeMirrorCheck = (labelText, key, defaultVal) => {
            if (currentEvent[key] === undefined) currentEvent[key] = defaultVal;
            const lbl = document.createElement('label');
            lbl.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer';
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.checked = Boolean(currentEvent[key]);
            chk.className = 'h-3.5 w-3.5 accent-cyan-400';
            chk.addEventListener('change', () => {
              recordStudioHistory();
              currentEvent[key] = chk.checked;
              scheduleStudioDraftSave();
            });
            lbl.append(chk, document.createTextNode(labelText));
            return lbl;
          };

          mirrorBody.append(
            makeCamNum('Lens Warp Zoom (1.0 = normal, >1 = pinch/pull)', 'mirrorZoom', 1.0, { min: '0.1', max: '5', step: '0.05' }),
            makeCamNum('Lens Angle (°)', 'mirrorAngle', 0, { min: '-360', max: '360', step: '1' }),
            makeMirrorCheck('Include Game (Stage & Characters)', 'mirrorIncludeGame', true),
            makeMirrorCheck('Include HUD (Strumlines & Healthbar)', 'mirrorIncludeHud', false)
          );

          mirrorToggleChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.mirrorLensEnabled = mirrorToggleChk.checked;
            if (mirrorToggleChk.checked) {
              currentEvent.mirrorLensDisable = false;
              mirrorDisableChk.checked = false;
              zoomLevelWrap.classList.remove('hidden');
              if (currentEvent.mirrorZoom === undefined) currentEvent.mirrorZoom = 1.0;
              if (currentEvent.mirrorAngle === undefined) currentEvent.mirrorAngle = 0;
              if (currentEvent.mirrorIncludeGame === undefined) currentEvent.mirrorIncludeGame = true;
              if (currentEvent.mirrorIncludeHud === undefined) currentEvent.mirrorIncludeHud = false;
            }
            mirrorBody.classList.toggle('hidden', !mirrorToggleChk.checked);
            scheduleStudioDraftSave();
          });

          mirrorDisableChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.mirrorLensDisable = mirrorDisableChk.checked;
            if (mirrorDisableChk.checked) {
              currentEvent.mirrorLensEnabled = false;
              mirrorToggleChk.checked = false;
              mirrorBody.classList.add('hidden');
            }
            zoomLevelWrap.classList.toggle('hidden', mirrorDisableChk.checked);
            scheduleStudioDraftSave();
          });

          mirrorToggleLbl.append(mirrorToggleChk, document.createTextNode('Mirror Repeat / Lens Warp?'));
          mirrorDisableLbl.append(mirrorDisableChk, document.createTextNode('Disable Lens Warp (No Camera Zoom)'));
          mirrorBox.append(mirrorToggleLbl, mirrorDisableLbl, mirrorBody);
          formBody.appendChild(mirrorBox);
        } else if (currentEvent.type === 'add-camera-zoom') {
          formBody.appendChild(
            makeCamNum('Zoom Amount (+ = zoom in, - = zoom out)', 'zoom', 0.03, { min: '-2', max: '3', step: '0.01' })
          );
        }

        formBody.append(
          makeCamNum(
            currentEvent.type === 'add-camera-zoom' ? 'Return Time (seconds)' : 'Duration (seconds, 0 = instant)',
            'duration',
            currentEvent.type === 'add-camera-zoom' ? 0.35 : 0.5,
            { min: '0', max: '30', step: '0.05' }
          ),
          easeWrap
        );
      } else if (currentEvent.type === 'blackout') {
        const blackoutCheckboxes = {};
        const makeBlackoutCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-4 w-4 accent-amber-400';
          blackoutCheckboxes[key] = chk;
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            if (chk.checked) {
              const oppositeKey = key === 'fadeIn' ? 'fadeOut' : 'fadeIn';
              currentEvent[oppositeKey] = false;
              if (blackoutCheckboxes[oppositeKey]) blackoutCheckboxes[oppositeKey].checked = false;
            }
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        const timeWrap = document.createElement('label');
        timeWrap.className = 'block space-y-1 text-xs text-slate-200';
        timeWrap.appendChild(document.createTextNode('Fade time (seconds, 0–99)'));
        const timeInput = document.createElement('input');
        timeInput.type = 'number';
        timeInput.min = '0';
        timeInput.max = '99';
        timeInput.step = '0.1';
        timeInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        const initialTime = parseFloat(currentEvent.fadeTime);
        timeInput.value = Number.isFinite(initialTime) ? Math.max(0, Math.min(99, initialTime)) : 0;
        timeInput.addEventListener('change', () => {
          const parsed = parseFloat(timeInput.value);
          const clamped = Number.isFinite(parsed) ? Math.max(0, Math.min(99, parsed)) : 0;
          timeInput.value = clamped;
          recordStudioHistory();
          currentEvent.fadeTime = clamped;
        });
        timeWrap.appendChild(timeInput);

        formBody.append(
          makeBlackoutCheck('Fade in', 'fadeIn'),
          makeBlackoutCheck('Fade out', 'fadeOut'),
          timeWrap
        );
      } else if (currentEvent.type === 'pixelate-black') {
        const disableLbl = document.createElement('label');
        disableLbl.className = 'flex items-center gap-2 text-xs font-bold text-rose-300 cursor-pointer';
        const disableChk = document.createElement('input');
        disableChk.type = 'checkbox';
        disableChk.checked = Boolean(currentEvent.disable);
        disableChk.className = 'h-4 w-4 accent-rose-500';
        disableLbl.append(disableChk, document.createTextNode('Disable (Remove Black Screen)'));

        const timeWrap = document.createElement('label');
        timeWrap.className = `block space-y-1 text-xs text-slate-200${disableChk.checked ? ' hidden' : ''}`;
        timeWrap.appendChild(document.createTextNode('Time to Go Black (seconds, 0 = instant)'));
        const timeInput = document.createElement('input');
        timeInput.type = 'number';
        timeInput.min = '0';
        timeInput.max = '99';
        timeInput.step = '0.05';
        timeInput.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        const initDur = parseFloat(currentEvent.duration);
        timeInput.value = Number.isFinite(initDur) ? Math.max(0, Math.min(99, initDur)) : 1.0;

        timeInput.addEventListener('focus', () => recordStudioHistory(), { once: true });
        timeInput.addEventListener('input', () => {
          const parsed = parseFloat(timeInput.value);
          if (Number.isFinite(parsed)) currentEvent.duration = Math.max(0, Math.min(99, parsed));
        });
        timeInput.addEventListener('change', () => {
          const parsed = parseFloat(timeInput.value);
          const clamped = Number.isFinite(parsed) ? Math.max(0, Math.min(99, parsed)) : 1.0;
          timeInput.value = clamped;
          currentEvent.duration = clamped;
          scheduleStudioDraftSave();
        });
        timeWrap.appendChild(timeInput);

        disableChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.disable = disableChk.checked;
          timeWrap.classList.toggle('hidden', disableChk.checked);
          scheduleStudioDraftSave();
        });

        formBody.append(disableLbl, timeWrap);
      } else if (currentEvent.type === 'black-bars') {
        const barCheckboxes = {};
        const makeBarCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-4 w-4 accent-cyan-400';
          barCheckboxes[key] = chk;
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            if (chk.checked) {
              const opp = key === 'slideIn' ? 'slideOut' : 'slideIn';
              currentEvent[opp] = false;
              if (barCheckboxes[opp]) barCheckboxes[opp].checked = false;
            }
            scheduleStudioDraftSave();
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        const sizeWrap = document.createElement('label');
        sizeWrap.className = 'block space-y-1 text-xs text-slate-200';
        sizeWrap.appendChild(document.createTextNode('Bar Size (% of screen height, each)'));
        const sizeInp = document.createElement('input');
        sizeInp.type = 'number';
        sizeInp.min = '2';
        sizeInp.max = '45';
        sizeInp.step = '1';
        sizeInp.value = Number.isFinite(Number(currentEvent.barHeightPct)) ? currentEvent.barHeightPct : 15;
        sizeInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        sizeInp.addEventListener('change', () => {
          const v = parseFloat(sizeInp.value);
          currentEvent.barHeightPct = Number.isFinite(v) ? Math.max(2, Math.min(45, v)) : 15;
          sizeInp.value = currentEvent.barHeightPct;
          recordStudioHistory();
          scheduleStudioDraftSave();
        });
        sizeWrap.appendChild(sizeInp);

        const durWrap = document.createElement('label');
        durWrap.className = 'block space-y-1 text-xs text-slate-200';
        durWrap.appendChild(document.createTextNode('Slide Duration (seconds, 0 = instant)'));
        const durInp = document.createElement('input');
        durInp.type = 'number';
        durInp.min = '0';
        durInp.max = '30';
        durInp.step = '0.05';
        durInp.value = Number.isFinite(Number(currentEvent.duration)) ? currentEvent.duration : 0.5;
        durInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        durInp.addEventListener('change', () => {
          const v = parseFloat(durInp.value);
          currentEvent.duration = Number.isFinite(v) ? Math.max(0, Math.min(30, v)) : 0.5;
          durInp.value = currentEvent.duration;
          recordStudioHistory();
          scheduleStudioDraftSave();
        });
        durWrap.appendChild(durInp);

        const easeWrap = document.createElement('label');
        easeWrap.className = 'block space-y-1 text-xs text-slate-200';
        easeWrap.appendChild(document.createTextNode('Ease'));
        const easeSel = document.createElement('select');
        easeSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        easeSel.innerHTML = `
          <option value="expoOut">Expo Out</option>
          <option value="expoIn">Expo In</option>
          <option value="expoInOut">Expo In/Out</option>
          <option value="quadOut">Quad Out</option>
          <option value="quadIn">Quad In</option>
          <option value="quadInOut">Quad In/Out</option>
          <option value="cubeOut">Cube Out</option>
          <option value="cubeIn">Cube In</option>
          <option value="linear">Linear</option>
        `;
        easeSel.value = currentEvent.ease || 'expoOut';
        easeSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.ease = easeSel.value;
          scheduleStudioDraftSave();
        });
        easeWrap.appendChild(easeSel);

        formBody.append(
          makeBarCheck('Slide In (Appear)', 'slideIn'),
          makeBarCheck('Slide Out (Go Away)', 'slideOut'),
          sizeWrap,
          durWrap,
          easeWrap
        );
      } else if (currentEvent.type === 'subtitle') {
        const subContainer = document.createElement('div');
        subContainer.className = 'max-h-[250px] space-y-2 overflow-y-auto pr-1';

        const makeSubInput = (labelText, type, key, defaultVal, attrs = {}) => {
          if (type === 'color') {
            const wrap = document.createElement('div');
            wrap.className = 'space-y-1 text-[11px] text-slate-200';
            const lbl = document.createElement('div');
            lbl.textContent = labelText;
            wrap.append(lbl, createFlexibleColorControl(currentEvent[key], defaultVal, val => {
              currentEvent[key] = val;
            }));
            return wrap;
          }
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-[11px] text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = type;
          input.value = currentEvent[key] !== undefined ? currentEvent[key] : defaultVal;
          input.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => {
            recordStudioHistory();
          }, { once: true });
          const syncField = (clampInput = false) => {
            if (type === 'number') {
              const parsed = parseFloat(input.value);
              if (!Number.isFinite(parsed)) {
                if (clampInput) {
                  input.value = defaultVal;
                  currentEvent[key] = defaultVal;
                }
                return;
              }
              const min = attrs.min !== undefined ? parseFloat(attrs.min) : -Infinity;
              const max = attrs.max !== undefined ? parseFloat(attrs.max) : Infinity;
              const clamped = Math.max(min, Math.min(max, parsed));
              if (clampInput) input.value = clamped;
              currentEvent[key] = clamped;
            } else {
              currentEvent[key] = input.value;
            }
          };
          input.addEventListener('input', () => syncField(false));
          input.addEventListener('change', () => syncField(true));
          wrap.appendChild(input);
          return wrap;
        };

        const subCheckboxes = {};
        const makeSubCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-3.5 w-3.5 accent-amber-400';
          subCheckboxes[key] = chk;
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            if (chk.checked && (key === 'useIconColor' || key === 'customColorEnabled')) {
              const oppositeKey = key === 'useIconColor' ? 'customColorEnabled' : 'useIconColor';
              currentEvent[oppositeKey] = false;
              if (subCheckboxes[oppositeKey]) subCheckboxes[oppositeKey].checked = false;
            }
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        const strumWrap = document.createElement('label');
        strumWrap.className = 'block space-y-1 text-[11px] text-slate-200';
        strumWrap.appendChild(document.createTextNode('StrumLine of Character (if using icon color)'));
        const strumSel = document.createElement('select');
        strumSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        lines.forEach((line, index) => {
          const opt = document.createElement('option');
          opt.value = String(index);
          opt.textContent = formatStrumLineLabel(line, index);
          strumSel.appendChild(opt);
        });
        const savedIdx = Number.isInteger(currentEvent.strumLineIndex) ? currentEvent.strumLineIndex : 0;
        strumSel.value = String(Math.max(0, Math.min(lines.length - 1, savedIdx)));
        strumSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.strumLineIndex = parseInt(strumSel.value, 10) || 0;
        });
        strumWrap.appendChild(strumSel);

        // Auto-load & cache font list from Games/fonts (served from ./fonts/ relative to this HTML)
        if (!window._subtitleFontListPromise) {
          const GH_API_URL = 'https://api.github.com/repos/AstrialHolloway/South-Tech-Web-and-Computer-Programming/contents/Games/fonts?ref=main';
          const LOCAL_FONTS_BASE = './fonts/';
          const FALLBACK_FONTS = [
            { name: 'pixel', ext: 'otf', file: 'pixel.otf', url: `${LOCAL_FONTS_BASE}pixel.otf` },
            { name: 'vcr', ext: 'ttf', file: 'vcr.ttf', url: `${LOCAL_FONTS_BASE}vcr.ttf` }
          ];
          window._loadedSubtitleFonts = window._loadedSubtitleFonts || new Set();

          window._subtitleFontListPromise = fetch(GH_API_URL)
            .then(r => (r.ok ? r.json() : Promise.reject(new Error('GitHub API failed'))))
            .then(items => {
              if (!Array.isArray(items)) return FALLBACK_FONTS;
              const fonts = items
                .filter(it => it.type === 'file' && /\.(otf|ttf|woff2?)$/i.test(it.name))
                .map(it => {
                  const m = it.name.match(/^(.+)\.(otf|ttf|woff2?)$/i);
                  return {
                    name: m[1],
                    ext: m[2].toLowerCase(),
                    file: it.name,
                    url: `${LOCAL_FONTS_BASE}${encodeURIComponent(it.name)}`
                  };
                })
                .sort((a, b) => a.name.localeCompare(b.name));
              return fonts.length ? fonts : FALLBACK_FONTS;
            })
            .catch(() => FALLBACK_FONTS);
        }

        const ensureSubtitleFontLoaded = fontEntry => {
          const familyName = `subfont_${fontEntry.name}_${fontEntry.ext}`.replace(/[^a-zA-Z0-9_-]/g, '_');
          if (window._loadedSubtitleFonts.has(familyName)) return familyName;
          window._loadedSubtitleFonts.add(familyName);
          if (typeof FontFace !== 'undefined') {
            const ff = new FontFace(familyName, `url("${fontEntry.url}")`);
            ff.load().then(loaded => document.fonts.add(loaded)).catch(() => {});
          }
          return familyName;
        };

        const fontExtWrap = document.createElement('label');
        fontExtWrap.className = 'block space-y-1 text-[11px] text-slate-200';
        fontExtWrap.appendChild(document.createTextNode('Font File Type'));
        const fontExtSel = document.createElement('select');
        fontExtSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        fontExtSel.innerHTML = `<option value="otf">otf</option><option value="ttf">ttf</option><option value="woff">woff</option><option value="woff2">woff2</option>`;
        fontExtSel.value = currentEvent.fontExt || 'otf';
        fontExtSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.fontExt = fontExtSel.value;
          scheduleStudioDraftSave();
        });
        fontExtWrap.appendChild(fontExtSel);

        // Custom previewable Font Dropdown
        const fontPickerWrap = document.createElement('div');
        fontPickerWrap.className = 'relative space-y-1 text-[11px] text-slate-200';
        const fontPickerLabel = document.createElement('div');
        fontPickerLabel.textContent = 'Font Name (from fonts folder)';

        const fontTrigger = document.createElement('button');
        fontTrigger.type = 'button';
        fontTrigger.className = 'flex w-full items-center justify-between rounded-md border border-slate-500 bg-black px-2 py-1.5 text-left text-xs text-white hover:border-cyan-400';

        const fontTriggerText = document.createElement('span');
        fontTriggerText.className = 'truncate';
        fontTriggerText.textContent = `${currentEvent.fontName || 'pixel'}.${currentEvent.fontExt || 'otf'}`;

        const fontTriggerArrow = document.createElement('span');
        fontTriggerArrow.className = 'ml-2 shrink-0 text-[10px] text-slate-400';
        fontTriggerArrow.textContent = '▼';
        fontTrigger.append(fontTriggerText, fontTriggerArrow);

        const fontMenu = document.createElement('div');
        fontMenu.className = 'hidden max-h-[150px] w-full overflow-y-auto rounded-md border border-cyan-500/60 bg-[#0d0d12] p-1 shadow-xl space-y-0.5';

        const loadingNote = document.createElement('div');
        loadingNote.className = 'px-2 py-1 text-[11px] text-slate-400';
        loadingNote.textContent = 'Loading fonts...';
        fontMenu.appendChild(loadingNote);

        const customFontInput = document.createElement('input');
        customFontInput.type = 'text';
        customFontInput.placeholder = 'Custom font name (no extension)';
        customFontInput.value = currentEvent.fontName || 'pixel';
        customFontInput.className = 'hidden mt-1 w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
        customFontInput.addEventListener('focus', () => recordStudioHistory(), { once: true });
        customFontInput.addEventListener('input', () => {
          currentEvent.fontName = customFontInput.value.trim() || 'pixel';
          fontTriggerText.textContent = `${currentEvent.fontName}.${currentEvent.fontExt || 'otf'}`;
          fontTriggerText.style.fontFamily = '';
        });
        customFontInput.addEventListener('change', () => scheduleStudioDraftSave());

        const fontSearchInput = document.createElement('input');
        fontSearchInput.type = 'search';
        fontSearchInput.placeholder = 'Search fonts...';
        fontSearchInput.className = 'sticky top-0 z-10 mb-1 w-full rounded border border-slate-600 bg-black px-2 py-1 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none';
        fontSearchInput.addEventListener('click', e => e.stopPropagation());

        fontTrigger.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          const willOpen = fontMenu.classList.contains('hidden');
          fontMenu.classList.toggle('hidden');
          if (willOpen) {
            fontSearchInput.value = '';
            fontSearchInput.dispatchEvent(new Event('input'));
            setTimeout(() => fontSearchInput.focus(), 0);
          }
        });

        window._subtitleFontListPromise.then(fonts => {
          fontMenu.replaceChildren();
          fontMenu.appendChild(fontSearchInput);

          const currentMatch = fonts.find(
            f => f.name === (currentEvent.fontName || 'pixel') && f.ext === (currentEvent.fontExt || 'otf')
          ) || fonts.find(f => f.name === (currentEvent.fontName || 'pixel'));

          if (currentMatch) {
            const fam = ensureSubtitleFontLoaded(currentMatch);
            fontTriggerText.textContent = currentMatch.file;
            fontTriggerText.style.fontFamily = `"${fam}", sans-serif`;
          }

          const fontItems = fonts.map(fontEntry => {
            const fam = ensureSubtitleFontLoaded(fontEntry);
            const item = document.createElement('button');
            item.type = 'button';
            const isSelected = currentEvent.fontName === fontEntry.name && (currentEvent.fontExt || 'otf') === fontEntry.ext;
            item.className = `flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition ${
              isSelected
                ? 'bg-cyan-600/30 text-cyan-200 border border-cyan-500/60'
                : 'text-white hover:bg-slate-800 border border-transparent'
            }`;

            const previewSpan = document.createElement('span');
            previewSpan.className = 'truncate text-sm';
            previewSpan.style.fontFamily = `"${fam}", sans-serif`;
            previewSpan.textContent = fontEntry.name;

            const extBadge = document.createElement('span');
            extBadge.className = 'ml-2 shrink-0 rounded bg-slate-900 px-1 py-0.5 text-[9px] font-mono text-slate-400 uppercase';
            extBadge.textContent = fontEntry.ext;

            item.append(previewSpan, extBadge);
            item.addEventListener('click', e => {
              e.preventDefault();
              e.stopPropagation();
              recordStudioHistory();
              currentEvent.fontName = fontEntry.name;
              currentEvent.fontExt = fontEntry.ext;
              fontExtSel.value = fontEntry.ext;
              fontTriggerText.textContent = fontEntry.file;
              fontTriggerText.style.fontFamily = `"${fam}", sans-serif`;
              customFontInput.classList.add('hidden');
              fontMenu.classList.add('hidden');
              scheduleStudioDraftSave();
            });
            fontMenu.appendChild(item);
            return { el: item, key: `${fontEntry.name} ${fontEntry.file}`.toLowerCase() };
          });

          const noMatchNote = document.createElement('div');
          noMatchNote.className = 'hidden px-2 py-1.5 text-[11px] text-slate-400 italic';
          noMatchNote.textContent = 'No matching fonts found';
          fontMenu.appendChild(noMatchNote);

          const applyFontFilter = () => {
            const q = fontSearchInput.value.trim().toLowerCase();
            let visibleCount = 0;
            fontItems.forEach(({ el, key }) => {
              const match = !q || key.includes(q);
              el.classList.toggle('hidden', !match);
              if (match) visibleCount++;
            });
            noMatchNote.classList.toggle('hidden', visibleCount > 0);
          };

          fontSearchInput.addEventListener('input', applyFontFilter);

          // Manual fallback option
          const customBtn = document.createElement('button');
          customBtn.type = 'button';
          customBtn.className = 'mt-1 w-full rounded border-t border-slate-700 px-2 py-1 text-left text-[11px] text-amber-300 hover:bg-slate-800';
          customBtn.textContent = '+ Custom font name...';
          customBtn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            customFontInput.classList.remove('hidden');
            customFontInput.focus();
            fontMenu.classList.add('hidden');
          });
          fontMenu.appendChild(customBtn);
        });

        fontPickerWrap.append(fontPickerLabel, fontTrigger, fontMenu, customFontInput);

        subContainer.append(
          makeSubInput('Text', 'text', 'text', ''),
          makeSubInput('Time (Seconds)', 'number', 'duration', 2.0, { min: '0', max: '99', step: '0.1' }),
          makeSubCheck('Use Icon Color?', 'useIconColor'),
          strumWrap,
          makeSubInput('Character In Strumline (if using icon color)', 'number', 'charIndex', 0, { min: '0', max: '99', step: '1' }),
          makeSubCheck('Custom Color?', 'customColorEnabled'),
          makeSubInput('Custom Color', 'color', 'customColor', '#FFFFFF'),
          fontPickerWrap,
          fontExtWrap,
          makeSubInput('Text Size (Default is 24)', 'number', 'textSize', 24, { min: '1', max: '9999', step: '1' })
        );
        formBody.appendChild(subContainer);
      } else if (currentEvent.type === 'stage-event') {
        const stageContainer = document.createElement('div');
        stageContainer.className = 'max-h-[250px] space-y-2 overflow-y-auto pr-1';

        if (!song.customStage || !Array.isArray(song.customStage.items)) {
          song.customStage = createDefaultStageData(song);
        }
        if (!Array.isArray(song.customStage.groups)) {
          song.customStage.groups = [];
        }

        const stageItems = song.customStage.items;
        const stageGroups = song.customStage.groups;

        const isValidGroupTarget = stageGroups.some(g => `group:${g.id}` === currentEvent.stageItemId);
        const isValidItemTarget = stageItems.some(it => it.id === currentEvent.stageItemId);
        if (!isValidGroupTarget && !isValidItemTarget) {
          currentEvent.stageItemId = stageItems[0] ? stageItems[0].id : '';
        }

        const selectedGroup = isValidGroupTarget
          ? stageGroups.find(g => `group:${g.id}` === currentEvent.stageItemId)
          : null;
        const targetItems = selectedGroup
          ? stageItems.filter(it => Array.isArray(selectedGroup.itemIds) && selectedGroup.itemIds.includes(it.id))
          : stageItems.filter(it => it.id === currentEvent.stageItemId);
        const selectedItem = targetItems[0] || stageItems[0] || null;

        const itemWrap = document.createElement('label');
        itemWrap.className = 'block space-y-1 text-[11px] text-slate-200';
        itemWrap.appendChild(document.createTextNode('Stage Item / Group'));
        const itemSel = document.createElement('select');
        itemSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';

        if (stageGroups.length > 0) {
          const groupOptGroup = document.createElement('optgroup');
          groupOptGroup.label = 'Groups (Multi-Edit)';
          stageGroups.forEach(grp => {
            const count = Array.isArray(grp.itemIds) ? grp.itemIds.filter(id => stageItems.some(it => it.id === id)).length : 0;
            const opt = document.createElement('option');
            opt.value = `group:${grp.id}`;
            opt.textContent = `📁 ${grp.name || 'Unnamed Group'} (${count} items)`;
            groupOptGroup.appendChild(opt);
          });
          itemSel.appendChild(groupOptGroup);
        }

        const singleOptGroup = document.createElement('optgroup');
        singleOptGroup.label = 'Individual Stage Items';
        stageItems.forEach((it, idx) => {
          const opt = document.createElement('option');
          opt.value = it.id;
          opt.textContent = it.name || `${it.type || 'Element'} #${idx + 1}`;
          singleOptGroup.appendChild(opt);
        });
        itemSel.appendChild(singleOptGroup);

        itemSel.value = currentEvent.stageItemId;
        if (!currentEvent.stageItemName && selectedItem) {
          currentEvent.stageItemName = selectedItem.name || '';
          currentEvent.stageItemIndex = stageItems.indexOf(selectedItem);
        }
        itemSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.stageItemId = itemSel.value;
          const nextIsGroup = itemSel.value.startsWith('group:');
          if (nextIsGroup) {
            const grp = stageGroups.find(g => `group:${g.id}` === itemSel.value);
            currentEvent.stageItemName = grp ? grp.name : '';
            currentEvent.stageItemIndex = -1;
            currentEvent.isOffset = true;
            currentEvent.newX = 0;
            currentEvent.newY = 0;
          } else {
            const nextIdx = stageItems.findIndex(it => it.id === itemSel.value);
            const nextItem = nextIdx >= 0 ? stageItems[nextIdx] : null;
            currentEvent.stageItemName = nextItem ? (nextItem.name || '') : '';
            currentEvent.stageItemIndex = nextIdx;
            if (nextItem && !currentEvent.isOffset) {
              currentEvent.newX = Number.isFinite(Number(nextItem.x)) ? Number(nextItem.x) : 0;
              currentEvent.newY = Number.isFinite(Number(nextItem.y)) ? Number(nextItem.y) : 0;
            }
          }
          renderCodenameEventPopover();
        });
        itemWrap.appendChild(itemSel);
        stageContainer.appendChild(itemWrap);

        // Collapsible Group Manager so you can create/edit multi-edit groups right here
        const groupDetails = document.createElement('details');
        groupDetails.className = 'rounded-md border border-purple-500/40 bg-purple-950/25 p-1.5 text-[11px]';
        if (selectedGroup) groupDetails.open = true;

        const groupSummary = document.createElement('summary');
        groupSummary.className = 'cursor-pointer font-bold text-purple-300 select-none';
        groupSummary.textContent = `Manage Groups (${stageGroups.length})`;
        groupDetails.appendChild(groupSummary);

        const groupBody = document.createElement('div');
        groupBody.className = 'mt-2 space-y-2';

        const createRow = document.createElement('div');
        createRow.className = 'flex gap-1';
        const newGroupInput = document.createElement('input');
        newGroupInput.type = 'text';
        newGroupInput.placeholder = 'New group name...';
        newGroupInput.className = 'min-w-0 flex-1 rounded border border-slate-600 bg-black px-2 py-1 text-xs text-white';

        const createGroupBtn = document.createElement('button');
        createGroupBtn.type = 'button';
        createGroupBtn.className = 'rounded bg-purple-600 px-2 py-1 text-xs font-bold text-white hover:bg-purple-500';
        createGroupBtn.textContent = '+ Group';
        createGroupBtn.addEventListener('click', () => {
          const name = newGroupInput.value.trim() || `Group ${stageGroups.length + 1}`;
          recordStudioHistory();
          const newId = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const initialMembers = (!selectedGroup && selectedItem) ? [selectedItem.id] : [];
          stageGroups.push({ id: newId, name, itemIds: initialMembers });
          song.customStage.modified = true;
          currentEvent.stageItemId = `group:${newId}`;
          currentEvent.isOffset = true;
          currentEvent.newX = 0;
          currentEvent.newY = 0;
          if (typeof renderStageLayerList === 'function') renderStageLayerList();
          renderCodenameEventPopover();
        });
        createRow.append(newGroupInput, createGroupBtn);
        groupBody.appendChild(createRow);

        if (selectedGroup) {
          const editHeader = document.createElement('div');
          editHeader.className = 'flex items-center gap-1';
          const renameInput = document.createElement('input');
          renameInput.type = 'text';
          renameInput.value = selectedGroup.name || '';
          renameInput.className = 'min-w-0 flex-1 rounded border border-slate-600 bg-black px-2 py-0.5 text-xs text-white';
          renameInput.addEventListener('change', () => {
            recordStudioHistory();
            selectedGroup.name = renameInput.value.trim() || 'Unnamed Group';
            song.customStage.modified = true;
            renderCodenameEventPopover();
          });

          const delGroupBtn = document.createElement('button');
          delGroupBtn.type = 'button';
          delGroupBtn.title = 'Delete Group';
          delGroupBtn.className = 'rounded bg-rose-700 px-2 py-0.5 text-xs font-bold text-white hover:bg-rose-600';
          delGroupBtn.textContent = '🗑';
          delGroupBtn.addEventListener('click', () => {
            recordStudioHistory();
            const idx = stageGroups.indexOf(selectedGroup);
            if (idx !== -1) stageGroups.splice(idx, 1);
            currentEvent.stageItemId = stageItems[0] ? stageItems[0].id : '';
            if (EditorState.selectedStageId === `group:${selectedGroup.id}`) {
              EditorState.selectedStageId = stageItems[0] ? stageItems[0].id : null;
            }
            if (typeof renderStageLayerList === 'function') renderStageLayerList();
            if (typeof syncStagePropPanel === 'function') syncStagePropPanel();
            renderCodenameEventPopover();
          });
          editHeader.append(renameInput, delGroupBtn);
          groupBody.appendChild(editHeader);

          const memberList = document.createElement('div');
          memberList.className = 'max-h-[110px] space-y-1 overflow-y-auto rounded border border-slate-700 bg-black/70 p-1.5';
          if (!Array.isArray(selectedGroup.itemIds)) selectedGroup.itemIds = [];

          stageItems.forEach((it, idx) => {
            const mLbl = document.createElement('label');
            mLbl.className = 'flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer hover:text-white';
            const mChk = document.createElement('input');
            mChk.type = 'checkbox';
            mChk.checked = selectedGroup.itemIds.includes(it.id);
            mChk.className = 'h-3 w-3 accent-purple-400';
            mChk.addEventListener('change', () => {
              recordStudioHistory();
              if (mChk.checked) {
                if (!selectedGroup.itemIds.includes(it.id)) selectedGroup.itemIds.push(it.id);
              } else {
                selectedGroup.itemIds = selectedGroup.itemIds.filter(id => id !== it.id);
              }
              song.customStage.modified = true;
              if (typeof renderStageLayerList === 'function') renderStageLayerList();
              if (typeof syncStagePropPanel === 'function') syncStagePropPanel();
              renderCodenameEventPopover();
            });
            const mName = document.createElement('span');
            mName.className = 'truncate';
            mName.textContent = it.name || `${it.type || 'Element'} #${idx + 1}`;
            mLbl.append(mChk, mName);
            memberList.appendChild(mLbl);
          });
          groupBody.appendChild(memberList);
        }

        groupDetails.appendChild(groupBody);
        stageContainer.appendChild(groupDetails);

        const makeStageCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-3.5 w-3.5 accent-amber-400';
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            if (key === 'changePosition' && chk.checked) {
              if (currentEvent.newX === undefined) {
                currentEvent.newX = currentEvent.isOffset ? 0 : (Number.isFinite(Number(selectedItem?.x)) ? Number(selectedItem.x) : 0);
              }
              if (currentEvent.newY === undefined) {
                currentEvent.newY = currentEvent.isOffset ? 0 : (Number.isFinite(Number(selectedItem?.y)) ? Number(selectedItem.y) : 0);
              }
              if (currentEvent.positionTime === undefined) currentEvent.positionTime = 1;
              if (!currentEvent.positionEase) currentEvent.positionEase = 'linear';
            } else if (key === 'changeOpacity' && chk.checked) {
              if (currentEvent.opacity === undefined) currentEvent.opacity = 1;
              if (currentEvent.opacityTime === undefined) currentEvent.opacityTime = 1;
              if (!currentEvent.opacityEase) currentEvent.opacityEase = 'linear';
            } else if (key === 'changeColor' && chk.checked) {
              if (!currentEvent.stageColor) currentEvent.stageColor = selectedItem?.fillColor || '#ffffff';
              if (currentEvent.colorTime === undefined) currentEvent.colorTime = 1;
              if (!currentEvent.colorEase) currentEvent.colorEase = 'linear';
            } else if (key === 'isOffset' && selectedItem) {
              if (chk.checked) {
                currentEvent.newX = 0;
                currentEvent.newY = 0;
              } else {
                currentEvent.newX = Number.isFinite(Number(selectedItem.x)) ? Number(selectedItem.x) : 0;
                currentEvent.newY = Number.isFinite(Number(selectedItem.y)) ? Number(selectedItem.y) : 0;
              }
              renderCodenameEventPopover();
            }
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        const makeStageNumber = (labelText, key, defaultVal, attrs = {}) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-[11px] text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = 'number';
          input.value = currentEvent[key] !== undefined ? currentEvent[key] : defaultVal;
          input.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => {
            recordStudioHistory();
          }, { once: true });
          const syncNum = (clampInput = false) => {
            const parsed = parseFloat(input.value);
            if (!Number.isFinite(parsed)) {
              if (clampInput) {
                input.value = defaultVal;
                currentEvent[key] = defaultVal;
              }
              return;
            }
            const min = attrs.min !== undefined ? parseFloat(attrs.min) : -Infinity;
            const max = attrs.max !== undefined ? parseFloat(attrs.max) : Infinity;
            const clamped = Math.max(min, Math.min(max, parsed));
            if (clampInput) input.value = clamped;
            currentEvent[key] = clamped;
          };
          input.addEventListener('input', () => syncNum(false));
          input.addEventListener('change', () => syncNum(true));
          wrap.appendChild(input);
          return wrap;
        };

        const EASE_OPTIONS = [
          ['linear', 'Linear'],
          ['instant', 'Instant'],
          ['quadIn', 'Quad In'],
          ['quadOut', 'Quad Out'],
          ['quadInOut', 'Quad In/Out'],
          ['cubeIn', 'Cube In'],
          ['cubeOut', 'Cube Out'],
          ['cubeInOut', 'Cube In/Out'],
          ['sineIn', 'Sine In'],
          ['sineOut', 'Sine Out'],
          ['sineInOut', 'Sine In/Out'],
          ['backOut', 'Back Out'],
          ['bounceOut', 'Bounce Out']
        ];

        const makeEaseSelect = (labelText, key) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-[11px] text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const sel = document.createElement('select');
          sel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          EASE_OPTIONS.forEach(([val, text]) => {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = text;
            sel.appendChild(opt);
          });
          sel.value = currentEvent[key] || 'linear';
          sel.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = sel.value;
          });
          wrap.appendChild(sel);
          return wrap;
        };

        const stageColorWrap = document.createElement('div');
        stageColorWrap.className = 'space-y-1 text-[11px] text-slate-200';
        const stageColorLbl = document.createElement('div');
        stageColorLbl.textContent = 'Target Color (#Hex / 0xFF... / rgb)';
        stageColorWrap.append(
          stageColorLbl,
          createFlexibleColorControl(
            currentEvent.stageColor || selectedItem?.color || '#ffffff',
            '#ffffff',
            val => { currentEvent.stageColor = val; }
          )
        );

        stageContainer.append(
          makeStageCheck('Change Opacity?', 'changeOpacity'),
          makeStageNumber('Opacity (0–1)', 'opacity', 1, { min: '0', max: '1', step: '0.05' }),
          makeEaseSelect('Opacity Change', 'opacityEase'),
          makeStageNumber('Opacity Change Time (0–99s)', 'opacityTime', 1, { min: '0', max: '99', step: '0.1' }),
          makeStageCheck('Change Position?', 'changePosition'),
          makeStageCheck('Offset?', 'isOffset'),
          makeStageNumber('New X', 'newX', 0, { step: '1' }),
          makeStageNumber('New Y', 'newY', 0, { step: '1' }),
          makeEaseSelect('Position Change', 'positionEase'),
          makeStageNumber('Position Change Time (0–99s)', 'positionTime', 1, { min: '0', max: '99', step: '0.1' }),
          makeStageCheck('Change Color?', 'changeColor'),
          stageColorWrap,
          makeEaseSelect('Color Change', 'colorEase'),
          makeStageNumber('Color Change Time (0–99s)', 'colorTime', 1, { min: '0', max: '99', step: '0.1' })
        );

        // Animation dropdown: visible if any targeted element is a spritesheet
        const spriteTargets = targetItems.filter(it => it && it.type === 'spritesheet');
        if (spriteTargets.length > 0) {
          const animWrap = document.createElement('label');
          animWrap.className = 'block space-y-1 text-[11px] text-slate-200';
          animWrap.appendChild(document.createTextNode('Animation'));
          const animSel = document.createElement('select');
          animSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';

          const noneOpt = document.createElement('option');
          noneOpt.value = '';
          noneOpt.textContent = '(Keep Current)';
          animSel.appendChild(noneOpt);

          const animSet = new Set();
          spriteTargets.forEach(sp => {
            if (sp.animations && typeof sp.animations === 'object') {
              Object.keys(sp.animations).forEach(k => {
                if (Array.isArray(sp.animations[k]) && sp.animations[k].length > 0) animSet.add(k);
              });
            }
          });
          const animKeys = Array.from(animSet);
          animKeys.forEach(animName => {
            const opt = document.createElement('option');
            opt.value = animName;
            opt.textContent = animName;
            animSel.appendChild(opt);
          });

          animSel.value = animKeys.includes(currentEvent.stageAnimation) ? currentEvent.stageAnimation : '';
          const resetAnimChk = makeStageCheck('Reset to previous animation when finished?', 'stageAnimResetOnEnd');
          resetAnimChk.classList.toggle('hidden', !animSel.value);

          animSel.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.stageAnimation = animSel.value;
            resetAnimChk.classList.toggle('hidden', !animSel.value);
          });
          animWrap.appendChild(animSel);
          stageContainer.append(animWrap, resetAnimChk);
        }

        // Video controls: visible if any targeted element is a video
        if (targetItems.some(it => it && it.type === 'video')) {
          const videoSection = document.createElement('div');
          videoSection.className = 'mt-1.5 space-y-2 rounded-md border border-cyan-500/40 bg-cyan-950/30 p-2';

          const videoHeader = document.createElement('div');
          videoHeader.className = 'text-[10px] font-bold uppercase tracking-wider text-cyan-300';
          videoHeader.textContent = 'Video Element Controls';
          videoSection.appendChild(videoHeader);

          const setTimeChk = makeStageCheck('Set Video Time?', 'videoSetTime');
          const timeInputWrap = makeStageNumber('Video Time (Seconds)', 'videoTime', 0, { min: '0', max: '9999', step: '0.1' });
          timeInputWrap.classList.toggle('hidden', !currentEvent.videoSetTime);

          setTimeChk.querySelector('input').addEventListener('change', e => {
            timeInputWrap.classList.toggle('hidden', !e.target.checked);
          });

          videoSection.append(
            makeStageCheck('Toggle Loop', 'videoToggleLoop'),
            makeStageCheck('Toggle Audio', 'videoToggleAudio'),
            makeStageCheck('Restart Video', 'videoRestart'),
            setTimeChk,
            timeInputWrap
          );

          stageContainer.appendChild(videoSection);
        }

        formBody.appendChild(stageContainer);
      } else if (currentEvent.type === 'saw-attack') {
        const seqWrap = document.createElement('label');
        seqWrap.className = 'block space-y-1 text-xs text-slate-200';
        seqWrap.appendChild(document.createTextNode('Attack Sequence'));

        const seqSel = document.createElement('select');
        seqSel.className = 'w-full rounded-md border border-rose-500/70 bg-black px-2 py-1.5 text-xs text-white';
        seqSel.innerHTML = `
          <option value="1">Single (2 Beats)</option>
          <option value="2">Double (3 Beats)</option>
          <option value="3">Triple (5 Beats)</option>
        `;
        const curVal = [1, 2, 3].includes(Number(currentEvent.numSawblades)) ? Number(currentEvent.numSawblades) : 1;
        currentEvent.numSawblades = curVal;
        seqSel.value = String(curVal);
        seqSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.numSawblades = parseInt(seqSel.value, 10) || 1;
          scheduleStudioDraftSave();
        });
        seqWrap.appendChild(seqSel);

        const makeSawNumber = (labelText, key, placeholder, attrs = {}) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-[11px] text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = 'number';
          input.placeholder = placeholder;
          input.value = Number.isFinite(Number(currentEvent[key])) && currentEvent[key] !== '' && currentEvent[key] != null
            ? currentEvent[key]
            : '';
          input.className = 'w-full rounded-md border border-rose-500/60 bg-black px-2 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => recordStudioHistory(), { once: true });
          const syncVal = (cleanup = false) => {
            const raw = input.value.trim();
            if (!raw) {
              delete currentEvent[key];
              if (cleanup) scheduleStudioDraftSave();
              return;
            }
            const parsed = parseFloat(raw);
            if (!Number.isFinite(parsed)) return;
            const min = attrs.min !== undefined ? parseFloat(attrs.min) : -Infinity;
            const max = attrs.max !== undefined ? parseFloat(attrs.max) : Infinity;
            const clamped = Math.max(min, Math.min(max, parsed));
            currentEvent[key] = clamped;
            if (cleanup) {
              input.value = clamped;
              scheduleStudioDraftSave();
            }
          };
          input.addEventListener('input', () => syncVal(false));
          input.addEventListener('change', () => syncVal(true));
          wrap.appendChild(input);
          return wrap;
        };

        const gapBeatsWrap = makeSawNumber(
          'Sound Gap (Beats — 0.5 = 2× faster, 1 = normal)',
          'gapBeats',
          '1.0 (default)',
          { min: '0.1', max: '8', step: '0.05' }
        );

        const gapMsWrap = makeSawNumber(
          'Exact Gap Override (ms, optional — overrides Beats)',
          'gapMs',
          'Leave empty to use Beats',
          { min: '10', max: '10000', step: '10' }
        );

        const attackDelayWrap = makeSawNumber(
          'Attack Strike Delay (ms, optional — windup before hit)',
          'attackDelayMs',
          'Auto (half gap)',
          { min: '0', max: '5000', step: '10' }
        );

        const erectFinalLabel = document.createElement('label');
        erectFinalLabel.className = 'flex items-center gap-2 text-xs text-purple-200 cursor-pointer';
        const erectFinalChk = document.createElement('input');
        erectFinalChk.type = 'checkbox';
        erectFinalChk.checked = Boolean(currentEvent.erectFinal);
        erectFinalChk.className = 'h-4 w-4 accent-purple-400';
        erectFinalChk.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.erectFinal = erectFinalChk.checked;
          scheduleStudioDraftSave();
        });
        erectFinalLabel.append(erectFinalChk, document.createTextNode('Erect Final (Front Saw, No Dodge Anim, Hold Hurt End)'));

        const hint = document.createElement('p');
        hint.className = 'rounded border border-rose-500/40 bg-rose-950/30 p-2 text-[10px] text-rose-200';
        hint.textContent = 'Plays QT warning alerts and saw sweeps synced to song BPM. Press SPACE to dodge during gameplay.';

        formBody.append(seqWrap, erectFinalLabel, gapBeatsWrap, gapMsWrap, attackDelayWrap, hint);
      } else if (currentEvent.type === 'cover-slide') {
        const dirWrap = document.createElement('label');
        dirWrap.className = 'block space-y-1 text-xs text-slate-200';
        dirWrap.appendChild(document.createTextNode('Slide Direction (Moves In From)'));
        const dirSel = document.createElement('select');
        dirSel.className = 'w-full rounded-md border border-purple-500/70 bg-black px-2 py-1.5 text-xs text-white';
        dirSel.innerHTML = `
          <option value="top">Top / Up</option>
          <option value="bottom">Bottom / Down</option>
          <option value="left">Left</option>
          <option value="right">Right</option>
        `;
        dirSel.value = ['top', 'bottom', 'left', 'right'].includes(currentEvent.direction) ? currentEvent.direction : 'left';
        dirSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.direction = dirSel.value;
          scheduleStudioDraftSave();
        });
        dirWrap.appendChild(dirSel);

        const colorWrap = document.createElement('div');
        colorWrap.className = 'space-y-1 text-xs text-slate-200';
        const colorLbl = document.createElement('div');
        colorLbl.textContent = 'Cover Color (#Hex / 0xFF... / rgb)';
        colorWrap.append(colorLbl, createFlexibleColorControl(currentEvent.color, '#000000', val => {
          currentEvent.color = val;
        }));

        const makeCoverNum = (labelText, key, defaultVal, attrs = {}) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-1 text-[11px] text-slate-200';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = 'number';
          input.value = Number.isFinite(Number(currentEvent[key])) ? currentEvent[key] : defaultVal;
          input.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => recordStudioHistory(), { once: true });
          input.addEventListener('input', () => {
            const parsed = parseFloat(input.value);
            if (Number.isFinite(parsed)) currentEvent[key] = parsed;
          });
          input.addEventListener('change', () => {
            const parsed = parseFloat(input.value);
            currentEvent[key] = Number.isFinite(parsed) ? parsed : defaultVal;
            input.value = currentEvent[key];
            scheduleStudioDraftSave();
          });
          wrap.appendChild(input);
          return wrap;
        };

        const easeWrap = document.createElement('label');
        easeWrap.className = 'block space-y-1 text-xs text-slate-200';
        easeWrap.appendChild(document.createTextNode('Move Animation Type (Ease)'));
        const easeSel = document.createElement('select');
        easeSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';
        easeSel.innerHTML = `
          <option value="linear">Linear</option>
          <option value="quadIn">Quad In</option>
          <option value="quadOut">Quad Out</option>
          <option value="quadInOut">Quad In/Out</option>
          <option value="cubeIn">Cube In</option>
          <option value="cubeOut">Cube Out</option>
          <option value="cubeInOut">Cube In/Out</option>
          <option value="expoIn">Expo In</option>
          <option value="expoOut">Expo Out</option>
          <option value="expoInOut">Expo In/Out</option>
        `;
        easeSel.value = currentEvent.ease || 'expoOut';
        easeSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.ease = easeSel.value;
          scheduleStudioDraftSave();
        });
        easeWrap.appendChild(easeSel);

        const makeCoverCheck = (labelText, key) => {
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-xs text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-4 w-4 accent-purple-400';
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            scheduleStudioDraftSave();
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        formBody.append(
          dirWrap,
          colorWrap,
          makeCoverNum('Edge Blur Amount (px)', 'blur', 40, { min: '0', max: '500', step: '5' }),
          makeCoverNum('Time (seconds, 0 = instant)', 'duration', 0.6, { min: '0', max: '60', step: '0.05' }),
          makeCoverNum('Speed Multiplier (1.0 = normal)', 'speed', 1.0, { min: '0.1', max: '20', step: '0.1' }),
          easeWrap,
          makeCoverCheck('Reverse? (Reveal Screen Instead of Covering)', 'reverse'),
          makeCoverCheck('Cover Video Events?', 'aboveVideoEvents'),
          makeCoverCheck('Disable / Remove Cover After Slide Completes', 'disableAfter')
        );
      } else if (currentEvent.type === 'change-shader') {
        const shaderContainer = document.createElement('div');
        shaderContainer.className = 'max-h-[260px] space-y-2 overflow-y-auto pr-1';

        if (!song.customStage || !Array.isArray(song.customStage.items)) {
          song.customStage = createDefaultStageData(song);
        }
        const stageItems = song.customStage.items.filter(
          it => it && ['image', 'spritesheet', 'character', 'shape'].includes(it.type)
        );
        const stageGroups = Array.isArray(song.customStage.groups) ? song.customStage.groups : [];

        // Hydrate multi-select IDs (supports legacy single stageItemId, group:id, and stageItemIds[])
        const selectedIds = new Set();
        if (Array.isArray(currentEvent.stageItemIds)) {
          currentEvent.stageItemIds.forEach(id => {
            if (typeof id === 'string' && id) selectedIds.add(id);
          });
        }
        if (typeof currentEvent.stageItemId === 'string' && currentEvent.stageItemId) {
          if (currentEvent.stageItemId.startsWith('group:')) {
            const grp = stageGroups.find(g => `group:${g.id}` === currentEvent.stageItemId);
            if (grp && Array.isArray(grp.itemIds)) {
              grp.itemIds.forEach(id => selectedIds.add(id));
            }
          } else {
            selectedIds.add(currentEvent.stageItemId);
          }
        }
        if (!selectedIds.size && stageItems[0]) {
          selectedIds.add(stageItems[0].id);
        }

        const syncSelectedTargets = () => {
          const arr = Array.from(selectedIds);
          currentEvent.stageItemIds = arr;
          currentEvent.stageItemId = arr[0] || '';
        };
        syncSelectedTargets();

        const revertAllBox = document.createElement('div');
        revertAllBox.className = 'rounded-md border border-emerald-500/50 bg-emerald-950/30 p-2';
        const revertAllLbl = document.createElement('label');
        revertAllLbl.className = 'flex items-center gap-2 text-xs font-bold text-emerald-200 cursor-pointer';
        const revertAllChk = document.createElement('input');
        revertAllChk.type = 'checkbox';
        revertAllChk.checked = Boolean(currentEvent.revertAllShaders);
        revertAllChk.className = 'h-4 w-4 accent-emerald-400';
        revertAllLbl.append(revertAllChk, document.createTextNode('Revert all elements to original shaders'));
        revertAllBox.appendChild(revertAllLbl);
        shaderContainer.appendChild(revertAllBox);

        const targetWrap = document.createElement('div');
        targetWrap.className = 'space-y-1.5 rounded-md border border-purple-500/50 bg-black/65 p-2';

        const topBar = document.createElement('div');
        topBar.className = 'flex items-center justify-between gap-1 text-[10px]';
        const topTitle = document.createElement('span');
        topTitle.className = 'font-bold text-purple-300';
        topTitle.textContent = `Targets (${selectedIds.size})`;

        const quickRow = document.createElement('div');
        quickRow.className = 'flex gap-1';
        const checkboxes = [];

        const applyQuickSet = (ids) => {
          recordStudioHistory();
          selectedIds.clear();
          ids.forEach(id => selectedIds.add(id));
          checkboxes.forEach(({ id, chk }) => { chk.checked = selectedIds.has(id); });
          topTitle.textContent = `Targets (${selectedIds.size})`;
          syncSelectedTargets();
          scheduleStudioDraftSave();
        };

        const quickPresets = [
          ['All', () => stageItems.map(i => i.id)],
          ['Chars', () => stageItems.filter(i => i.type === 'character').map(i => i.id)],
          ['Props', () => stageItems.filter(i => i.type !== 'character').map(i => i.id)],
          ['None', () => []]
        ];
        stageGroups.forEach(grp => {
          if (grp && Array.isArray(grp.itemIds) && grp.itemIds.length) {
            quickPresets.push([`📁 ${grp.name || 'Group'}`, () => grp.itemIds.slice()]);
          }
        });
        quickPresets.forEach(([lbl, fn]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'rounded bg-slate-800 hover:bg-purple-700 px-1.5 py-0.5 text-[9px] font-bold text-slate-200';
          b.textContent = lbl;
          b.addEventListener('click', () => applyQuickSet(fn()));
          quickRow.appendChild(b);
        });
        topBar.append(topTitle, quickRow);

        const listBox = document.createElement('div');
        listBox.className = 'max-h-24 overflow-y-auto space-y-1 pr-1';

        stageItems.forEach((it, idx) => {
          const row = document.createElement('label');
          row.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer hover:text-white';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = selectedIds.has(it.id);
          chk.className = 'h-3.5 w-3.5 accent-purple-400';
          chk.addEventListener('change', () => {
            recordStudioHistory();
            if (chk.checked) selectedIds.add(it.id);
            else selectedIds.delete(it.id);
            topTitle.textContent = `Targets (${selectedIds.size})`;
            syncSelectedTargets();
            scheduleStudioDraftSave();
          });
          const tag = it.type === 'character' ? '[CHAR]' : it.type === 'spritesheet' ? '[XML]' : '[IMG]';
          const nameSpan = document.createElement('span');
          nameSpan.className = 'truncate';
          nameSpan.textContent = `${tag} ${it.name || `${it.type || 'Element'} #${idx + 1}`}`;
          row.append(chk, nameSpan);
          listBox.appendChild(row);
          checkboxes.push({ id: it.id, chk });
        });

        targetWrap.append(topBar, listBox);
        shaderContainer.appendChild(targetWrap);

        const makeNum = (labelText, key, defaultVal, attrs = {}) => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-0.5 text-[10px] text-slate-300';
          wrap.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = 'number';
          input.value = Number.isFinite(Number(currentEvent[key])) ? currentEvent[key] : defaultVal;
          input.className = 'w-full rounded border border-slate-600 bg-black px-1.5 py-1 text-xs text-white';
          Object.entries(attrs).forEach(([k, v]) => input.setAttribute(k, v));
          input.addEventListener('focus', () => recordStudioHistory(), { once: true });
          input.addEventListener('input', () => {
            const parsed = parseFloat(input.value);
            if (Number.isFinite(parsed)) currentEvent[key] = parsed;
          });
          input.addEventListener('change', () => {
            const parsed = parseFloat(input.value);
            currentEvent[key] = Number.isFinite(parsed) ? parsed : defaultVal;
            input.value = currentEvent[key];
            scheduleStudioDraftSave();
          });
          wrap.appendChild(input);
          return wrap;
        };

        const makeColor = (key, defaultHex) => createFlexibleColorControl(
          currentEvent[key],
          defaultHex,
          val => { currentEvent[key] = val; },
          true
        );

        const makeCheck = (labelText, key, defaultVal = false) => {
          if (currentEvent[key] === undefined) currentEvent[key] = defaultVal;
          const lbl = document.createElement('label');
          lbl.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = Boolean(currentEvent[key]);
          chk.className = 'h-3.5 w-3.5 accent-purple-400';
          chk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[key] = chk.checked;
            scheduleStudioDraftSave();
          });
          lbl.append(chk, document.createTextNode(labelText));
          return lbl;
        };

        const timingGrid = document.createElement('div');
        timingGrid.className = 'grid grid-cols-2 gap-1.5 rounded-md border border-slate-700 bg-black/60 p-2';
        const easeWrap = document.createElement('label');
        easeWrap.className = 'block space-y-0.5 text-[10px] text-slate-300';
        easeWrap.appendChild(document.createTextNode('Ease'));
        const easeSel = document.createElement('select');
        easeSel.className = 'w-full rounded border border-slate-600 bg-black px-1.5 py-1 text-xs text-white';
        easeSel.innerHTML = `
          <option value="linear">Linear</option>
          <option value="instant">Instant</option>
          <option value="quadInOut">Quad In/Out</option>
          <option value="cubeInOut">Cube In/Out</option>
          <option value="sineInOut">Sine In/Out</option>
        `;
        easeSel.value = currentEvent.ease || 'linear';
        easeSel.addEventListener('change', () => {
          recordStudioHistory();
          currentEvent.ease = easeSel.value;
          scheduleStudioDraftSave();
        });
        easeWrap.appendChild(easeSel);
        timingGrid.append(
          makeNum('Time (0–99s, 0 = instant)', 'duration', 0.5, { min: '0', max: '99', step: '0.1' }),
          easeWrap
        );
        shaderContainer.appendChild(timingGrid);

        const buildShaderSection = (toggleLabel, toggleKey, accentClass, buildBodyFn) => {
          const box = document.createElement('div');
          box.className = `space-y-1.5 rounded-md border ${accentClass} bg-black/65 p-2`;

          const headLbl = document.createElement('label');
          headLbl.className = 'flex items-center gap-2 text-xs font-bold text-white cursor-pointer';
          const headChk = document.createElement('input');
          headChk.type = 'checkbox';
          headChk.checked = Boolean(currentEvent[toggleKey]);
          headChk.className = 'h-4 w-4 accent-purple-400';
          headLbl.append(headChk, document.createTextNode(toggleLabel));

          const body = document.createElement('div');
          body.className = `space-y-1.5 pt-1 border-t border-slate-800${headChk.checked ? '' : ' hidden'}`;
          buildBodyFn(body);

          headChk.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent[toggleKey] = headChk.checked;
            body.classList.toggle('hidden', !headChk.checked);
            scheduleStudioDraftSave();
          });

          box.append(headLbl, body);
          return box;
        };

        shaderContainer.appendChild(buildShaderSection('Change Color Grading / Blur?', 'changeColorFx', 'border-purple-500/40', body => {
          const grid = document.createElement('div');
          grid.className = 'grid grid-cols-2 gap-1.5';
          grid.append(
            makeNum('DOF / Blur (px)', 'blur', 0, { min: '0', max: '40', step: '0.5' }),
            makeNum('Hue (°)', 'hue', 0, { min: '-180', max: '180', step: '1' }),
            makeNum('Saturation (%)', 'saturation', 0, { min: '-100', max: '100', step: '1' }),
            makeNum('Brightness (%)', 'brightness', 0, { min: '-100', max: '100', step: '1' }),
            makeNum('Contrast (%)', 'contrast', 0, { min: '-100', max: '100', step: '1' })
          );
          body.appendChild(grid);
        }));

        shaderContainer.appendChild(buildShaderSection('Change Bloom Glow?', 'changeBloom', 'border-cyan-500/40', body => {
          const grid = document.createElement('div');
          grid.className = 'grid grid-cols-2 gap-1.5';
          grid.append(
            makeNum('Bloom Glow (0–1)', 'bloomIntensity', 0.45, { min: '0', max: '1', step: '0.05' }),
            makeNum('Bloom Radius (px)', 'bloomRadius', 16, { min: '2', max: '60', step: '1' })
          );
          body.append(makeCheck('Enable Bloom Glow', 'bloomEnabled', true), grid);
        }));

        shaderContainer.appendChild(buildShaderSection('Change Color Tint?', 'changeTint', 'border-pink-500/40', body => {
          const topRow = document.createElement('div');
          topRow.className = 'flex items-center justify-between gap-2';
          topRow.append(makeCheck('Enable Color Tint', 'tintEnabled', true), makeColor('tintColor', '#2e1a47'));
          body.append(topRow, makeNum('Tint Strength (0–1)', 'tintAlpha', 0.25, { min: '0', max: '1', step: '0.05' }));
        }));

shaderContainer.appendChild(buildShaderSection('Change Rim Light?', 'changeRim', 'border-amber-500/40', body => {
const topRow = document.createElement('div');
topRow.className = 'flex items-center justify-between gap-2';
topRow.append(makeCheck('Enable Rim Light', 'rimEnabled', true), makeColor('rimColor', '#e2e8f0'));
const grid = document.createElement('div');
grid.className = 'grid grid-cols-2 gap-1.5';
grid.append(
makeNum('Angle (°)', 'rimAngle', -90, { min: '-180', max: '180', step: '5' }),
makeNum('Width (px)', 'rimDistance', 4, { min: '1', max: '40', step: '1' }),
makeNum('Rim Blur (px)', 'rimFeather', 1.5, { min: '0', max: '20', step: '0.5' }),
makeNum('Glow (0–1)', 'rimIntensity', 0.75, { min: '0', max: '1', step: '0.05' }),
makeNum('Threshold (0–1)', 'rimThreshold', 0.1, { min: '0', max: '1', step: '0.01' })
);
body.append(topRow, grid, makeCheck('Keep Black Lineart Dark', 'ignoreBlack', true));
}));

        shaderContainer.appendChild(buildShaderSection('Change Blend Mode?', 'changeBlend', 'border-sky-500/40', body => {
          const wrap = document.createElement('label');
          wrap.className = 'block space-y-0.5 text-[10px] text-slate-300';
          wrap.appendChild(document.createTextNode('Blend Mode'));
          const sel = document.createElement('select');
          sel.className = 'w-full rounded border border-slate-600 bg-black px-1.5 py-1 text-xs text-white';
          const BLEND_OPTIONS = [
            ['normal', 'Normal'],
            ['add', 'Add (Linear Dodge)'],
            ['multiply', 'Multiply'],
            ['screen', 'Screen'],
            ['overlay', 'Overlay'],
            ['darken', 'Darken'],
            ['lighten', 'Lighten'],
            ['color-dodge', 'Color Dodge'],
            ['color-burn', 'Color Burn'],
            ['hard-light', 'Hard Light'],
            ['soft-light', 'Soft Light'],
            ['difference', 'Difference'],
            ['exclusion', 'Exclusion']
          ];
          BLEND_OPTIONS.forEach(([val, label]) => {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = label;
            sel.appendChild(opt);
          });
          sel.value = currentEvent.blend || 'add';
          if (!currentEvent.blend) currentEvent.blend = 'add';
          sel.addEventListener('change', () => {
            recordStudioHistory();
            currentEvent.blend = sel.value;
            scheduleStudioDraftSave();
          });
          wrap.appendChild(sel);
          body.appendChild(wrap);
        }));

        shaderContainer.appendChild(buildShaderSection('Change TV Static? (static.frag)', 'changeStatic', 'border-cyan-500/40', body => {
          body.append(
            makeCheck('Enable TV Static', 'staticEnabled', true),
            makeNum('Static Opacity / Mix (0–1)', 'staticIntensity', 1.0, { min: '0', max: '1', step: '0.05' })
          );
        }));

const syncRevertAllVisibility = () => {
  const isRevert = Boolean(currentEvent.revertAllShaders);
  targetWrap.classList.toggle('hidden', isRevert);
  Array.from(shaderContainer.children).forEach(child => {
    if (child !== revertAllBox && child !== timingGrid && child !== targetWrap) {
      child.classList.toggle('hidden', isRevert);
    }
  });
};
syncRevertAllVisibility();
revertAllChk.addEventListener('change', () => {
  recordStudioHistory();
  currentEvent.revertAllShaders = revertAllChk.checked;
  syncRevertAllVisibility();
  scheduleStudioDraftSave();
});

formBody.appendChild(shaderContainer);
} else if (currentEvent.type === 'icon-change') {
  const container = document.createElement('div');
  container.className = 'max-h-[260px] space-y-2.5 overflow-y-auto pr-1';

  const buildLineSelect = (labelText, key, fallbackIdx) => {
    const wrap = document.createElement('label');
    wrap.className = 'block space-y-1 text-[11px] text-slate-200';
    wrap.appendChild(document.createTextNode(labelText));
    const sel = document.createElement('select');
    sel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
    lines.forEach((line, index) => {
      const opt = document.createElement('option');
      opt.value = line.id;
      opt.textContent = formatStrumLineLabel(line, index);
      sel.appendChild(opt);
    });
    const fallbackId = lines[fallbackIdx]?.id || lines[0]?.id || 'opponent';
    sel.value = lines.some(l => l.id === currentEvent[key]) ? currentEvent[key] : fallbackId;
    currentEvent[key] = sel.value;
    sel.addEventListener('change', () => {
      recordStudioHistory();
      currentEvent[key] = sel.value;
      scheduleStudioDraftSave();
    });
    wrap.appendChild(sel);
    return wrap;
  };

  // Section 1: Swap Icon
  const iconCard = document.createElement('div');
  iconCard.className = 'space-y-2 rounded-md border border-sky-500/40 bg-black/65 p-2';
  const swapChkLbl = document.createElement('label');
  swapChkLbl.className = 'flex items-center gap-2 text-xs font-bold text-white cursor-pointer';
  const swapChk = document.createElement('input');
  swapChk.type = 'checkbox';
  swapChk.checked = currentEvent.changeIcon !== false;
  swapChk.className = 'h-4 w-4 accent-sky-400';
  const swapBody = document.createElement('div');
  swapBody.className = `space-y-1.5 pt-1 border-t border-slate-800${swapChk.checked ? '' : ' hidden'}`;

  const colorChkLbl = document.createElement('label');
  colorChkLbl.className = 'flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer pt-0.5';
  const colorChk = document.createElement('input');
  colorChk.type = 'checkbox';
  colorChk.checked = currentEvent.updateIconColor !== false;
  colorChk.className = 'h-3.5 w-3.5 accent-sky-400';
  colorChk.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.updateIconColor = colorChk.checked;
    scheduleStudioDraftSave();
  });
  colorChkLbl.append(colorChk, document.createTextNode('Update Icon Color?'));

  swapBody.append(
    buildLineSelect('What icon to change:', 'targetIconLineId', 0),
    buildLineSelect('What to change it to:', 'sourceIconLineId', 1),
    colorChkLbl
  );
  swapChk.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.changeIcon = swapChk.checked;
    swapBody.classList.toggle('hidden', !swapChk.checked);
    scheduleStudioDraftSave();
  });
  swapChkLbl.append(swapChk, document.createTextNode('Swap Character Icon?'));
  iconCard.append(swapChkLbl, swapBody);

  // Section 2: Change Healthbar Opacity (including text)
  const hbCard = document.createElement('div');
  hbCard.className = 'space-y-2 rounded-md border border-emerald-500/40 bg-black/65 p-2';
  const hbChkLbl = document.createElement('label');
  hbChkLbl.className = 'flex items-center gap-2 text-xs font-bold text-white cursor-pointer';
  const hbChk = document.createElement('input');
  hbChk.type = 'checkbox';
  hbChk.checked = Boolean(currentEvent.changeHealthbarOpacity);
  hbChk.className = 'h-4 w-4 accent-emerald-400';
  const hbBody = document.createElement('div');
  hbBody.className = `space-y-1.5 pt-1 border-t border-slate-800${hbChk.checked ? '' : ' hidden'}`;

  const opWrap = document.createElement('label');
  opWrap.className = 'block space-y-1 text-[11px] text-slate-200';
  opWrap.appendChild(document.createTextNode('Healthbar & Text Opacity (0–1)'));
  const opInp = document.createElement('input');
  opInp.type = 'number';
  opInp.min = '0';
  opInp.max = '1';
  opInp.step = '0.05';
  opInp.value = Number.isFinite(Number(currentEvent.hbOpacity)) ? currentEvent.hbOpacity : 1;
  opInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
  opInp.addEventListener('focus', () => recordStudioHistory(), { once: true });
  opInp.addEventListener('input', () => {
    const v = parseFloat(opInp.value);
    if (Number.isFinite(v)) currentEvent.hbOpacity = Math.max(0, Math.min(1, v));
  });
  opInp.addEventListener('change', () => {
    const v = parseFloat(opInp.value);
    currentEvent.hbOpacity = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    opInp.value = currentEvent.hbOpacity;
    scheduleStudioDraftSave();
  });
  opWrap.appendChild(opInp);

  const easeWrap = document.createElement('label');
  easeWrap.className = 'block space-y-1 text-[11px] text-slate-200';
  easeWrap.appendChild(document.createTextNode('Movement Type (Ease)'));
  const easeSel = document.createElement('select');
  easeSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
  [
    ['linear', 'Linear'], ['instant', 'Instant'],
    ['quadIn', 'Quad In'], ['quadOut', 'Quad Out'], ['quadInOut', 'Quad In/Out'],
    ['cubeIn', 'Cube In'], ['cubeOut', 'Cube Out'], ['cubeInOut', 'Cube In/Out'],
    ['sineIn', 'Sine In'], ['sineOut', 'Sine Out'], ['sineInOut', 'Sine In/Out'],
    ['expoIn', 'Expo In'], ['expoOut', 'Expo Out'], ['expoInOut', 'Expo In/Out']
  ].forEach(([v, t]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    easeSel.appendChild(o);
  });
  easeSel.value = currentEvent.hbEase || 'linear';
  easeSel.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.hbEase = easeSel.value;
    scheduleStudioDraftSave();
  });
  easeWrap.appendChild(easeSel);

  const durWrap = document.createElement('label');
  durWrap.className = 'block space-y-1 text-[11px] text-slate-200';
  durWrap.appendChild(document.createTextNode('Tween Duration (0–99s, 0 = instant)'));
  const durInp = document.createElement('input');
  durInp.type = 'number';
  durInp.min = '0';
  durInp.max = '99';
  durInp.step = '0.05';
  durInp.value = Number.isFinite(Number(currentEvent.hbDuration)) ? currentEvent.hbDuration : 0.5;
  durInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
  durInp.addEventListener('focus', () => recordStudioHistory(), { once: true });
  durInp.addEventListener('input', () => {
    const v = parseFloat(durInp.value);
    if (Number.isFinite(v)) currentEvent.hbDuration = Math.max(0, Math.min(99, v));
  });
  durInp.addEventListener('change', () => {
    const v = parseFloat(durInp.value);
    currentEvent.hbDuration = Number.isFinite(v) ? Math.max(0, Math.min(99, v)) : 0.5;
    durInp.value = currentEvent.hbDuration;
    scheduleStudioDraftSave();
  });
  durWrap.appendChild(durInp);

  hbBody.append(opWrap, easeWrap, durWrap);
  hbChk.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.changeHealthbarOpacity = hbChk.checked;
    hbBody.classList.toggle('hidden', !hbChk.checked);
    scheduleStudioDraftSave();
  });
  hbChkLbl.append(hbChk, document.createTextNode('Change Healthbar Opacity? (Incl. Text)'));
  hbCard.append(hbChkLbl, hbBody);

  container.append(iconCard, hbCard);
  formBody.appendChild(container);
} else if (currentEvent.type === 'strumline-editor') {
  const box = document.createElement('div');
  box.className = 'max-h-[260px] space-y-2.5 overflow-y-auto pr-1';

  const lineWrap = document.createElement('label');
  lineWrap.className = 'block space-y-1 text-xs text-slate-200';
  lineWrap.appendChild(document.createTextNode('Target Strumline'));
  const lineSel = document.createElement('select');
  lineSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';
  lines.forEach((line, index) => {
    const opt = document.createElement('option');
    opt.value = line.id;
    opt.textContent = formatStrumLineLabel(line, index);
    lineSel.appendChild(opt);
  });
  lineSel.value = lines.some(l => l.id === currentEvent.strumLineId) ? currentEvent.strumLineId : (lines[0]?.id || 'opponent');
  currentEvent.strumLineId = lineSel.value;
  lineSel.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.strumLineId = lineSel.value;
    scheduleStudioDraftSave();
  });
  lineWrap.appendChild(lineSel);
  box.appendChild(lineWrap);

  const EASE_LIST = [
    ['linear', 'Linear'], ['instant', 'Instant'],
    ['quadIn', 'Quad In'], ['quadOut', 'Quad Out'], ['quadInOut', 'Quad In/Out'],
    ['cubeIn', 'Cube In'], ['cubeOut', 'Cube Out'], ['cubeInOut', 'Cube In/Out'],
    ['sineIn', 'Sine In'], ['sineOut', 'Sine Out'], ['sineInOut', 'Sine In/Out'],
    ['expoIn', 'Expo In'], ['expoOut', 'Expo Out'], ['expoInOut', 'Expo In/Out'],
    ['backOut', 'Back Out'], ['bounceOut', 'Bounce Out']
  ];

  const makeEase = (labelText, key, defVal) => {
    const wrap = document.createElement('label');
    wrap.className = 'block space-y-1 text-[11px] text-slate-200';
    wrap.appendChild(document.createTextNode(labelText));
    const sel = document.createElement('select');
    sel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
    EASE_LIST.forEach(([v, t]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      sel.appendChild(o);
    });
    sel.value = currentEvent[key] || defVal;
    sel.addEventListener('change', () => {
      recordStudioHistory();
      currentEvent[key] = sel.value;
      scheduleStudioDraftSave();
    });
    wrap.appendChild(sel);
    return wrap;
  };

  const makeNum = (labelText, key, defVal, min, max, step) => {
    const wrap = document.createElement('label');
    wrap.className = 'block space-y-1 text-[11px] text-slate-200';
    wrap.appendChild(document.createTextNode(labelText));
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = Number.isFinite(Number(currentEvent[key])) ? currentEvent[key] : defVal;
    inp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
    inp.addEventListener('focus', () => recordStudioHistory(), { once: true });
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (Number.isFinite(v)) currentEvent[key] = Math.max(min, Math.min(max, v));
    });
    inp.addEventListener('change', () => {
      const v = parseFloat(inp.value);
      currentEvent[key] = Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : defVal;
      inp.value = currentEvent[key];
      scheduleStudioDraftSave();
    });
    wrap.appendChild(inp);
    return wrap;
  };

  const buildToggleSection = (title, chkKey, accentClass, children) => {
    const card = document.createElement('div');
    card.className = `space-y-2 rounded-md border ${accentClass} bg-black/65 p-2`;
    const lbl = document.createElement('label');
    lbl.className = 'flex items-center gap-2 text-xs font-bold text-white cursor-pointer';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(currentEvent[chkKey]);
    chk.className = 'h-4 w-4 accent-amber-400';
    const body = document.createElement('div');
    body.className = `space-y-1.5 pt-1 border-t border-slate-800${chk.checked ? '' : ' hidden'}`;
    children.forEach(c => body.appendChild(c));
    chk.addEventListener('change', () => {
      recordStudioHistory();
      currentEvent[chkKey] = chk.checked;
      body.classList.toggle('hidden', !chk.checked);
      scheduleStudioDraftSave();
    });
    lbl.append(chk, document.createTextNode(title));
    card.append(lbl, body);
    return card;
  };

  box.append(
    buildToggleSection('Edit Strumline Pos?', 'editPos', 'border-amber-500/40', [
      makeNum('X Pos (0–1, 0.5 = middle)', 'posX', 0.5, 0, 1, 0.01),
      makeEase('Movement Type', 'posEase', 'expoOut'),
      makeNum('Movement Speed (0–99s)', 'posSpeed', 0.5, 0, 99, 0.05)
    ]),
    buildToggleSection('Edit Opacity?', 'editOpacity', 'border-cyan-500/40', [
      makeNum('New opacity (0–1)', 'opacity', 1, 0, 1, 0.05),
      makeEase('Movement Type', 'opacityEase', 'linear'),
      makeNum('Movement Speed (0–99s)', 'opacitySpeed', 0.5, 0, 99, 0.05)
    ])
  );
  formBody.appendChild(box);
} else if (currentEvent.type === 'element-flash') {
  const container = document.createElement('div');
  container.className = 'max-h-[260px] space-y-2.5 overflow-y-auto pr-1';

  if (!song.customStage || !Array.isArray(song.customStage.items)) {
    song.customStage = createDefaultStageData(song);
  }
  const stageItems = song.customStage.items;
  const stageGroups = Array.isArray(song.customStage.groups) ? song.customStage.groups : [];

  const isValidGroup = stageGroups.some(g => `group:${g.id}` === currentEvent.stageItemId);
  const isValidItem = stageItems.some(it => it.id === currentEvent.stageItemId);
  if (!isValidGroup && !isValidItem) {
    currentEvent.stageItemId = stageItems[0] ? stageItems[0].id : '';
  }
  if (!Array.isArray(currentEvent.flashTargetIds)) {
    currentEvent.flashTargetIds = currentEvent.stageItemId ? [currentEvent.stageItemId] : [];
  }
  if (!Array.isArray(currentEvent.flashRandomColors) || !currentEvent.flashRandomColors.length) {
    currentEvent.flashRandomColors = ['#ff2a85', '#00f0ff', '#ffe600', '#26ff6b'];
  }

  // 1. Multi-Element Toggle
  const multiLbl = document.createElement('label');
  multiLbl.className = 'flex items-center gap-2 text-xs font-bold text-cyan-200 cursor-pointer';
  const multiChk = document.createElement('input');
  multiChk.type = 'checkbox';
  multiChk.checked = Boolean(currentEvent.flashMultiEnabled);
  multiChk.className = 'h-4 w-4 accent-cyan-400';
  multiLbl.append(multiChk, document.createTextNode('Flash Multiple Elements'));
  container.appendChild(multiLbl);

  // Single Target Dropdown
  const targetWrap = document.createElement('label');
  targetWrap.className = `block space-y-1 text-xs text-slate-200${multiChk.checked ? ' hidden' : ''}`;
  targetWrap.appendChild(document.createTextNode('Target Stage Element / Group'));
  const targetSel = document.createElement('select');
  targetSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1.5 text-xs text-white';

  if (stageGroups.length > 0) {
    const grpOg = document.createElement('optgroup');
    grpOg.label = 'Groups';
    stageGroups.forEach(grp => {
      const opt = document.createElement('option');
      opt.value = `group:${grp.id}`;
      opt.textContent = `📁 ${grp.name || 'Unnamed Group'}`;
      grpOg.appendChild(opt);
    });
    targetSel.appendChild(grpOg);
  }

  const itemOg = document.createElement('optgroup');
  itemOg.label = 'Stage Elements';
  stageItems.forEach((it, idx) => {
    const opt = document.createElement('option');
    opt.value = it.id;
    opt.textContent = it.name || `${it.type || 'Element'} #${idx + 1}`;
    itemOg.appendChild(opt);
  });
  targetSel.appendChild(itemOg);

  targetSel.value = currentEvent.stageItemId;
  targetSel.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.stageItemId = targetSel.value;
    if (targetSel.value.startsWith('group:')) {
      const grp = stageGroups.find(g => `group:${g.id}` === targetSel.value);
      currentEvent.stageItemName = grp ? grp.name : '';
      currentEvent.stageItemIndex = -1;
    } else {
      const idx = stageItems.findIndex(it => it.id === targetSel.value);
      const it = idx >= 0 ? stageItems[idx] : null;
      currentEvent.stageItemName = it ? (it.name || '') : '';
      currentEvent.stageItemIndex = idx;
    }
    scheduleStudioDraftSave();
  });
  targetWrap.appendChild(targetSel);
  container.appendChild(targetWrap);

  // Multi-Element Checklist
  const multiWrap = document.createElement('div');
  multiWrap.className = `space-y-1.5 rounded-md border border-cyan-500/40 bg-black/60 p-2${multiChk.checked ? '' : ' hidden'}`;
  const multiHeader = document.createElement('div');
  multiHeader.className = 'flex items-center justify-between text-[11px] font-bold text-cyan-300';
  multiHeader.innerHTML = `<span>Select Elements (${currentEvent.flashTargetIds.length})</span>`;

  const quickBtns = document.createElement('div');
  quickBtns.className = 'flex gap-1';
  const selAllBtn = document.createElement('button');
  selAllBtn.type = 'button';
  selAllBtn.className = 'rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200';
  selAllBtn.textContent = 'All';
  selAllBtn.addEventListener('click', () => {
    recordStudioHistory();
    currentEvent.flashTargetIds = stageItems.map(it => it.id);
    scheduleStudioDraftSave();
    renderCodenameEventPopover();
  });
  const clrAllBtn = document.createElement('button');
  clrAllBtn.type = 'button';
  clrAllBtn.className = 'rounded bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200';
  clrAllBtn.textContent = 'None';
  clrAllBtn.addEventListener('click', () => {
    recordStudioHistory();
    currentEvent.flashTargetIds = [];
    scheduleStudioDraftSave();
    renderCodenameEventPopover();
  });
  quickBtns.append(selAllBtn, clrAllBtn);
  multiHeader.appendChild(quickBtns);

  const multiList = document.createElement('div');
  multiList.className = 'max-h-24 overflow-y-auto space-y-1 pr-1';
  stageItems.forEach((it, idx) => {
    const rowLbl = document.createElement('label');
    rowLbl.className = 'flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer hover:text-white';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = currentEvent.flashTargetIds.includes(it.id);
    chk.className = 'h-3.5 w-3.5 accent-cyan-400';
    chk.addEventListener('change', () => {
      recordStudioHistory();
      if (chk.checked) {
        if (!currentEvent.flashTargetIds.includes(it.id)) currentEvent.flashTargetIds.push(it.id);
      } else {
        currentEvent.flashTargetIds = currentEvent.flashTargetIds.filter(id => id !== it.id);
      }
      multiHeader.firstElementChild.textContent = `Select Elements (${currentEvent.flashTargetIds.length})`;
      scheduleStudioDraftSave();
    });
    const nameSpan = document.createElement('span');
    nameSpan.className = 'truncate';
    nameSpan.textContent = `${it.name || `Element #${idx + 1}`} (${it.type})`;
    rowLbl.append(chk, nameSpan);
    multiList.appendChild(rowLbl);
  });
  multiWrap.append(multiHeader, multiList);
  container.appendChild(multiWrap);

  multiChk.addEventListener('change', () => {
    recordStudioHistory();
    currentEvent.flashMultiEnabled = multiChk.checked;
    if (multiChk.checked && !currentEvent.flashTargetIds.length && currentEvent.stageItemId) {
      currentEvent.flashTargetIds = [currentEvent.stageItemId];
    }
    targetWrap.classList.toggle('hidden', multiChk.checked);
    multiWrap.classList.toggle('hidden', !multiChk.checked);
    scheduleStudioDraftSave();
  });

  // 2. Set Element Color Toggle + Nested Random Color List Toggle
  const colorBox = document.createElement('div');
  colorBox.className = 'space-y-2 rounded-md border border-purple-500/40 bg-black/50 p-2';

  const colorToggleLbl = document.createElement('label');
  colorToggleLbl.className = 'flex items-center gap-2 text-xs font-bold text-purple-200 cursor-pointer';
  const colorToggleChk = document.createElement('input');
  colorToggleChk.type = 'checkbox';
  colorToggleChk.checked = Boolean(currentEvent.flashColorEnabled);
  colorToggleChk.className = 'h-4 w-4 accent-purple-400';
  colorToggleLbl.append(colorToggleChk, document.createTextNode('Set Element Color'));
  colorBox.appendChild(colorToggleLbl);

  const colorBody = document.createElement('div');
  colorBody.className = `space-y-2 pl-2 border-l-2 border-purple-500/40${colorToggleChk.checked ? '' : ' hidden'}`;

  const singleColorWrap = document.createElement('div');
  singleColorWrap.className = `space-y-1 text-xs text-slate-200${currentEvent.flashRandomColorEnabled ? ' hidden' : ''}`;
  singleColorWrap.append(
    document.createTextNode('Flash Color'),
    createFlexibleColorControl(currentEvent.flashColor || '#ffffff', '#ffffff', val => {
      currentEvent.flashColor = val;
    })
  );
  colorBody.appendChild(singleColorWrap);

  const rndToggleLbl = document.createElement('label');
  rndToggleLbl.className = 'flex items-center gap-2 text-xs font-bold text-amber-200 cursor-pointer';
  const rndToggleChk = document.createElement('input');
  rndToggleChk.type = 'checkbox';
  rndToggleChk.checked = Boolean(currentEvent.flashRandomColorEnabled);
  rndToggleChk.className = 'h-4 w-4 accent-amber-400';
  rndToggleLbl.append(rndToggleChk, document.createTextNode('Random Color List'));
  colorBody.appendChild(rndToggleLbl);

  const rndListWrap = document.createElement('div');
  rndListWrap.className = `space-y-1.5${rndToggleChk.checked ? '' : ' hidden'}`;
  const rndHint = document.createElement('div');
  rndHint.className = 'text-[10px] text-slate-400';
  rndHint.textContent = 'Picks 1 random color per trigger and applies it to all selected elements:';
  rndListWrap.appendChild(rndHint);

  const swatchesContainer = document.createElement('div');
  swatchesContainer.className = 'space-y-1 max-h-24 overflow-y-auto pr-1';

  const rebuildSwatches = () => {
    swatchesContainer.replaceChildren();
    currentEvent.flashRandomColors.forEach((hex, idx) => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-1.5';
      const colorCtrl = createFlexibleColorControl(hex, '#ffffff', val => {
        currentEvent.flashRandomColors[idx] = val;
      }, true);
      const remBtn = document.createElement('button');
      remBtn.type = 'button';
      remBtn.className = 'rounded bg-rose-900/70 hover:bg-rose-700 px-1.5 py-0.5 text-[10px] text-white';
      remBtn.textContent = '✕';
      remBtn.disabled = currentEvent.flashRandomColors.length <= 1;
      remBtn.addEventListener('click', () => {
        if (currentEvent.flashRandomColors.length <= 1) return;
        recordStudioHistory();
        currentEvent.flashRandomColors.splice(idx, 1);
        scheduleStudioDraftSave();
        rebuildSwatches();
      });
      row.append(colorCtrl, remBtn);
swatchesContainer.appendChild(row);
});
};
rebuildSwatches();
const addColorBtn = document.createElement('button');
addColorBtn.type = 'button';
addColorBtn.className = 'w-full rounded border border-amber-500/60 bg-amber-950/50 hover:bg-amber-900/60 py-1 text-[11px] font-bold text-amber-200';
addColorBtn.textContent = '+ Add Color to List';
addColorBtn.addEventListener('click', () => {
recordStudioHistory();
const palette = ['#ff2a85', '#00f0ff', '#ffe600', '#26ff6b', '#a855f7', '#ff6b2b'];
currentEvent.flashRandomColors.push(palette[currentEvent.flashRandomColors.length % palette.length]);
scheduleStudioDraftSave();
rebuildSwatches();
});
rndListWrap.append(swatchesContainer, addColorBtn);
colorBody.appendChild(rndListWrap);
colorBox.appendChild(colorBody);
container.appendChild(colorBox);
colorToggleChk.addEventListener('change', () => {
recordStudioHistory();
currentEvent.flashColorEnabled = colorToggleChk.checked;
colorBody.classList.toggle('hidden', !colorToggleChk.checked);
scheduleStudioDraftSave();
});
rndToggleChk.addEventListener('change', () => {
recordStudioHistory();
currentEvent.flashRandomColorEnabled = rndToggleChk.checked;
singleColorWrap.classList.toggle('hidden', rndToggleChk.checked);
rndListWrap.classList.toggle('hidden', !rndToggleChk.checked);
scheduleStudioDraftSave();
});
// 3. Peak Opacity, Fade Out Time & Ease
const peakWrap = document.createElement('label');
peakWrap.className = 'block space-y-1 text-xs text-slate-200';
peakWrap.appendChild(document.createTextNode('Flash Peak Opacity (0–1, default 1)'));
const peakInp = document.createElement('input');
peakInp.type = 'number';
peakInp.min = '0';
peakInp.max = '1';
peakInp.step = '0.05';
peakInp.value = Number.isFinite(Number(currentEvent.flashOpacity)) ? currentEvent.flashOpacity : 1;
peakInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
peakInp.addEventListener('focus', () => recordStudioHistory(), { once: true });
peakInp.addEventListener('input', () => {
const v = parseFloat(peakInp.value);
if (Number.isFinite(v)) currentEvent.flashOpacity = Math.max(0, Math.min(1, v));
});
peakInp.addEventListener('change', () => {
const v = parseFloat(peakInp.value);
currentEvent.flashOpacity = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
peakInp.value = currentEvent.flashOpacity;
scheduleStudioDraftSave();
});
peakWrap.appendChild(peakInp);
const durWrap = document.createElement('label');
durWrap.className = 'block space-y-1 text-xs text-slate-200';
durWrap.appendChild(document.createTextNode('Fade Out Time (seconds, 0–99)'));
const durInp = document.createElement('input');
durInp.type = 'number';
durInp.min = '0';
durInp.max = '99';
durInp.step = '0.05';
durInp.value = Number.isFinite(Number(currentEvent.duration)) ? currentEvent.duration : 0.8;
durInp.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
durInp.addEventListener('focus', () => recordStudioHistory(), { once: true });
durInp.addEventListener('input', () => {
const v = parseFloat(durInp.value);
if (Number.isFinite(v)) currentEvent.duration = Math.max(0, Math.min(99, v));
});
durInp.addEventListener('change', () => {
const v = parseFloat(durInp.value);
currentEvent.duration = Number.isFinite(v) ? Math.max(0, Math.min(99, v)) : 0.8;
durInp.value = currentEvent.duration;
scheduleStudioDraftSave();
});
durWrap.appendChild(durInp);
const easeWrap = document.createElement('label');
easeWrap.className = 'block space-y-1 text-xs text-slate-200';
easeWrap.appendChild(document.createTextNode('Fade Out Ease'));
const easeSel = document.createElement('select');
easeSel.className = 'w-full rounded-md border border-slate-500 bg-black px-2 py-1 text-xs text-white';
[
['linear', 'Linear'], ['instant', 'Instant'],
['quadIn', 'Quad In'], ['quadOut', 'Quad Out'], ['quadInOut', 'Quad In/Out'],
['cubeIn', 'Cube In'], ['cubeOut', 'Cube Out'], ['cubeInOut', 'Cube In/Out'],
['sineIn', 'Sine In'], ['sineOut', 'Sine Out'], ['sineInOut', 'Sine In/Out'],
['expoIn', 'Expo In'], ['expoOut', 'Expo Out'], ['expoInOut', 'Expo In/Out']
].forEach(([v, t]) => {
const o = document.createElement('option');
o.value = v;
o.textContent = t;
easeSel.appendChild(o);
});
easeSel.value = currentEvent.ease || 'linear';
easeSel.addEventListener('change', () => {
recordStudioHistory();
currentEvent.ease = easeSel.value;
scheduleStudioDraftSave();
});
easeWrap.appendChild(easeSel);
container.append(peakWrap, durWrap, easeWrap);
formBody.appendChild(container);
} else if (currentEvent.type === 'notes-burst') {
  const hint = document.createElement('p');
  hint.className = 'rounded border border-purple-500/40 bg-purple-950/30 p-2 text-[11px] text-purple-200';
  hint.textContent = 'Spawns 9 sets of Left/Down/Up/Right notes from the bottom of the stage with random scales, Y targets (400–1000), rotations (100°–360°), and 0.8s expoOut fade.';
  formBody.appendChild(hint);
}scheduleStudioDraftSave();
      clampCodenameEventPopoverPosition();
    }

    function syncEventControls() {
      const legacyBox = document.getElementById('ed-event-type')?.closest('div');
      if (legacyBox) legacyBox.classList.add('hidden');
      if (activeEventEditTime !== null) renderCodenameEventPopover();
    }

    function addEditorEventAtPoint(point, nativeEvent) {
      const song = AppState.activeSong;
      const beatMs = 60000 / song.bpm;
      const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);
      const curMs = MediaController.getCurrentTimeSec() * 1000;
      const playheadY = editorCanvas.height * 0.22;
      const minEventMs = -Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const maxSongMs = getEditorMaxSongMs(song);
      const rawTimeMs = curMs + (point.y - playheadY) / 0.24;
      if (rawTimeMs < minEventMs || rawTimeMs > maxSongMs) return false;
      const snappedMs = snapEditorEventTime(rawTimeMs, stepMs, song);
      if (snappedMs < minEventMs || snappedMs > maxSongMs) return false;
      openCodenameEventPopover(snappedMs, nativeEvent?.clientX || 480, nativeEvent?.clientY || 240);
      return true;
    }

    function findEditorEventGroupAtPoint(point, song, eventColumnLeft) {
      if (point.x < eventColumnLeft) return null;
      const curMs = MediaController.getCurrentTimeSec() * 1000;
      const playheadY = editorCanvas.height * 0.22;
      let targetTime = null;
      let closestDistance = Infinity;
      (song.events || []).forEach(event => {
        const y = playheadY + (event.time - curMs) * 0.24;
        const distance = Math.abs(point.y - y);
        if (distance <= 14 && distance < closestDistance) {
          targetTime = event.time;
          closestDistance = distance;
        }
      });
      if (targetTime === null) return null;
      const events = (song.events || []).filter(ev => Math.abs(ev.time - targetTime) <= 2);
      return events.length ? { time: targetTime, events } : null;
    }

    function removeEditorEventAtPoint(point, song, eventColumnLeft) {
      const hit = findEditorEventGroupAtPoint(point, song, eventColumnLeft);
      if (!hit) return false;
      recordStudioHistory();
      song.events = song.events.filter(ev => Math.abs(ev.time - hit.time) > 2);
      clearSelectedEditorEvents();
      if (activeEventEditTime !== null && Math.abs(activeEventEditTime - hit.time) <= 2) {
        closeCodenameEventPopover();
      }
      scheduleStudioDraftSave();
      return true;
    }

    function findEditorEventGroupAtPoint(point, song, eventColumnLeft) {
      if (point.x < eventColumnLeft) return null;
      const curMs = MediaController.getCurrentTimeSec() * 1000;
      const playheadY = editorCanvas.height * 0.22;
      let targetTime = null;
      let closestDistance = Infinity;
      (song.events || []).forEach(event => {
        const y = playheadY + (event.time - curMs) * 0.24;
        const distance = Math.abs(point.y - y);
        if (distance <= 14 && distance < closestDistance) {
          targetTime = event.time;
          closestDistance = distance;
        }
      });
      if (targetTime === null) return null;
      const events = (song.events || []).filter(ev => Math.abs(ev.time - targetTime) <= 2);
      return events.length ? { time: targetTime, events } : null;
    }

    function removeEditorEventAtPoint(point, song, eventColumnLeft) {
      const hit = findEditorEventGroupAtPoint(point, song, eventColumnLeft);
      if (!hit) return false;
      recordStudioHistory();
      song.events = song.events.filter(ev => Math.abs(ev.time - hit.time) > 2);
      clearSelectedEditorEvents();
      if (activeEventEditTime !== null && Math.abs(activeEventEditTime - hit.time) <= 2) {
        closeCodenameEventPopover();
      }
      scheduleStudioDraftSave();
      return true;
    }

    function drawEditorNoteTypeLabel(ctx, note, x, y, size) {
      const isCustomSuffix = typeof note.type === 'string' && note.type.startsWith('suffix:');
      if (!['no-animation', 'alt-animation'].includes(note.type) && !isCustomSuffix) return;
      ctx.save();
      ctx.fillStyle = isCustomSuffix ? '#00f0ff' : '#ffffff';
      ctx.strokeStyle = '#0b0814';
      ctx.lineWidth = 2.5;
      const fontSize = isCustomSuffix ? Math.max(8, Math.round(size * 0.28)) : Math.max(10, Math.round(size * 0.38));
      ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = note.type === 'alt-animation'
        ? 'A'
        : note.type === 'no-animation'
          ? '1'
          : note.type.slice('suffix:'.length).toUpperCase();
      if (isCustomSuffix) ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
      ctx.restore();
    }

    document.getElementById('ed-strumline-select').addEventListener('change', event => {
      EditorState.selectedStrumLineId = event.target.value;
      syncStrumLineControls();
      const targetSelect = document.getElementById('char-target-line');
      if (targetSelect && EditorState.activeTab === 'char') {
        targetSelect.value = event.target.value;
        setCharEditorTarget(event.target.value);
      }
    });

    document.getElementById('ed-add-strumline').addEventListener('click', () => {
      recordStudioHistory();
      const line = addCustomStrumLine(AppState.activeSong);
      if (!AppState.activeSong.customCharacters) AppState.activeSong.customCharacters = {};
      if (!AppState.activeSong.customCharacters.lines) AppState.activeSong.customCharacters.lines = {};
      AppState.activeSong.customCharacters.lines[line.id] = createDefaultCharacterParts(line.preset, AppState.activeSong);
      AppState.activeSong.customCharacters.linesModified = true;
      if (!AppState.activeSong.customStage) AppState.activeSong.customStage = createDefaultStageData(AppState.activeSong);
      if (!AppState.activeSong.customStage.items.some(item => item.lineId === line.id)) {
        AppState.activeSong.customStage.items.push({
          id: `char-${line.id}`,
          type: 'character',
          role: 'custom',
          lineId: line.id,
          name: `Strumline ${getSongStrumLines(AppState.activeSong).length} Character`,
          x: line.x * 1280,
          y: 518,
          scaleX: 1,
          scaleY: 1,
          scrollX: 1,
          scrollY: 1,
          opacity: 1,
          coordinateSpace: 'vslice'
        });
      }
      AppState.activeSong.customStage.modified = true;
      EditorState.selectedStrumLineId = line.id;
      syncStrumLineControls();
      updateStudioCustomBadge();
      SoundEngine.playEditorSFX('strumUnlock');
      showToast('Added a custom strumline. Edit its character in the Character tab.', '#c24bff');
    });
    document.getElementById('ed-remove-strumline').addEventListener('click', () => {
      const song = AppState.activeSong;
      if (getSongStrumLines(song).length <= 1) return;
      recordStudioHistory();
      const lines = ensureSongStrumLines(song);
      if (lines.length <= 1) return;
      const removed = lines.find(line => line.id === EditorState.selectedStrumLineId);
      if (!removed) return;
      const removedSide = removed.attachment === 'player' || (removed.attachment === 'custom' && removed.playable) ? 1 : 0;
      const affectedNotes = new Set(song.notes.filter(note => {
        const noteLine = getNoteStrumLine(note, song);
        return noteLine ? noteLine.id === removed.id : note.side === removedSide;
      }));
      lines.splice(lines.indexOf(removed), 1);
      const fallback = lines[0];
      song.notes.forEach(note => {
        if (affectedNotes.has(note)) {
          note.lineId = fallback.id;
          note.side = getNoteSide({ lineId: fallback.id }, song);
        }
      });
      if (song.customCharacters && song.customCharacters.lines) delete song.customCharacters.lines[removed.id];
      if (song.customCharacters && song.customCharacters.linesOutline) delete song.customCharacters.linesOutline[removed.id];
      if (song.customStage) song.customStage.items = song.customStage.items.filter(item => item.lineId !== removed.id);
      EditorState.selectedStrumLineId = fallback.id;
      syncStrumLineControls();
      updateStudioCustomBadge();
      SoundEngine.playEditorSFX('strumLock');
    });
    document.getElementById('ed-line-attachment').addEventListener('change', event => {
      const selectedId = EditorState.selectedStrumLineId;
      if (!getSelectedStrumLine()) return;
      recordStudioHistory();
      const line = ensureSongStrumLines(AppState.activeSong).find(item => item.id === selectedId);
      const wasPlayable = line.playable;
      line.attachment = event.target.value;
      line.playable = line.attachment === 'player' ? true : line.attachment === 'opponent' ? false : line.playable;
      if (line.playable !== wasPlayable) SoundEngine.playEditorSFX(line.playable ? 'strumUnlock' : 'strumLock');
      syncStrumLineControls();
    });
    document.getElementById('ed-line-playable').addEventListener('change', event => {
      if (!getSelectedStrumLine() || getSelectedStrumLine().attachment !== 'custom') return;
      recordStudioHistory();
      const line = ensureSongStrumLines(AppState.activeSong).find(item => item.id === EditorState.selectedStrumLineId);
      line.playable = event.target.checked;
      SoundEngine.playEditorSFX(line.playable ? 'strumUnlock' : 'strumLock');
      syncStrumLineControls();
    });
    document.getElementById('ed-line-x').addEventListener('change', event => {
      const selectedLine = getSelectedStrumLine();
      if (!selectedLine || selectedLine.attachment !== 'custom') return;
      const percent = Number(event.target.value);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        showToast('Custom line X must be from 0 to 100%.', '#ff3355');
        syncStrumLineControls();
        return;
      }
      recordStudioHistory();
      const line = ensureSongStrumLines(AppState.activeSong).find(item => item.id === selectedLine.id);
      line.x = percent / 100;
      if (line.codenameData) line.codenameData.strumLinePos = line.x;
      const item = AppState.activeSong.customStage && AppState.activeSong.customStage.items.find(entry => entry.lineId === line.id);
      if (item) item.x = line.x * 1280;
    });
    document.getElementById('ed-line-character-preset').addEventListener('change', event => {
      const selectedId = EditorState.selectedStrumLineId;
      if (!getSelectedStrumLine()) return;
      recordStudioHistory();
      const line = ensureSongStrumLines(AppState.activeSong).find(item => item.id === selectedId);
      line.preset = event.target.value;
      line.characterName = line.preset;
      if (AppState.activeSong.customCharacters && AppState.activeSong.customCharacters.spriteSheets) {
        delete AppState.activeSong.customCharacters.spriteSheets[selectedId];
      }
      if (line.preset === 'custom') {
        syncStrumLineControls();
        if (EditorState.activeTab === 'char') syncSpriteSheetControls();
        updateStudioCustomBadge();
        return;
      }
      ensureSongCharactersInitialized();
      const parts = createDefaultCharacterParts(line.preset, AppState.activeSong);
      if (line.id === 'opponent' || line.id === 'player') {
        const role = line.id;
        AppState.activeSong.customCharacters[role] = parts;
        AppState.activeSong.customCharacters[role + 'Preset'] = line.preset;
        AppState.activeSong.customCharacters[role + 'Modified'] = true;
      } else {
        if (!AppState.activeSong.customCharacters.lines) AppState.activeSong.customCharacters.lines = {};
        AppState.activeSong.customCharacters.lines[line.id] = parts;
        AppState.activeSong.customCharacters.linesModified = true;
      }
      syncStrumLineControls();
      if (EditorState.activeTab === 'char') syncSpriteSheetControls();
    });
    document.getElementById('ed-disable-middle-scroll').addEventListener('change', event => {
      recordStudioHistory();
      AppState.activeSong.disableMiddleScroll = event.target.checked;
    });
    document.getElementById('ed-intro-duration')?.addEventListener('change', event => {
      const song = AppState.activeSong;
      if (!song) return;
      recordStudioHistory();
      const val = Math.max(0, Number(event.target.value) || 0);
      song.introDuration = val;
      event.target.value = val;
      scheduleStudioDraftSave();
    });
    document.getElementById('ed-ending-duration')?.addEventListener('change', event => {
      const song = AppState.activeSong;
      if (!song) return;
      recordStudioHistory();
      const val = Math.max(0, Number(event.target.value) || 0);
      song.endingDuration = val;
      event.target.value = val;
      const scrubber = document.getElementById('ed-timeline-scrubber');
      const durationSec = MediaController.getDurationSec() || song.duration || 60;
      const introSec = Math.max(0, Number(song.introDuration) || 0);
      const minEditorSec = -introSec;
      const totalEditorSec = durationSec + val;
      const curSec = Math.max(minEditorSec, Math.min(totalEditorSec, MediaController.getCurrentTimeSec()));
      if (scrubber) {
        scrubber.min = minEditorSec;
        scrubber.max = totalEditorSec;
        scrubber.value = curSec;
      }
      const timeDisplay = document.getElementById('ed-time-display');
      if (timeDisplay) timeDisplay.textContent = `${formatTime(curSec)} / ${formatTime(totalEditorSec)}`;
      scheduleStudioDraftSave();
    });
    document.getElementById('ed-sprites-only')?.addEventListener('change', event => {
      recordStudioHistory();
      AppState.activeSong.spritesOnly = event.target.checked;
    });
    document.getElementById('ed-note-type').addEventListener('change', event => {
      const selected = getSelectedEditorNotes();
      if (!selected.length) return;
      recordStudioHistory();
      selected.forEach(note => {
        if (event.target.value !== 'default') note.type = event.target.value;
        else delete note.type;
      });
    });
    document.getElementById('ed-snap').addEventListener('change', () => SoundEngine.playEditorSFX('snappingChange'));

    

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
      const line = EditorState.selectedCharTarget === 'opponent' || EditorState.selectedCharTarget === 'player'
        ? null : getSongStrumLines(AppState.activeSong).find(entry => entry.id === EditorState.selectedCharTarget);
      const outline = line ? characters.linesOutline && characters.linesOutline[line.id]
        : characters[EditorState.selectedCharTarget + 'Outline'];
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
        const line = EditorState.selectedCharTarget === 'opponent' || EditorState.selectedCharTarget === 'player'
          ? null : getSongStrumLines(AppState.activeSong).find(entry => entry.id === EditorState.selectedCharTarget);
        const outline = line
          ? AppState.activeSong.customCharacters.linesOutline[line.id]
          : AppState.activeSong.customCharacters[EditorState.selectedCharTarget + 'Outline'];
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
      const hasLineChars = song.customCharacters && song.customCharacters.linesModified;
      const tags = [];
      if (hasStage) tags.push('Custom Stage');
      if (hasOpp) tags.push('Custom Opponent');
      if (hasBf) tags.push('Custom BF');
      if (hasLineChars) tags.push('Custom Strumline Characters');
      if (song.healthIcons) tags.push('Health Icons');
      if (song.customCharacters?.characterIcons && Object.keys(song.customCharacters.characterIcons).length) tags.push('Character Icons');
      if (song.customNoteSkin) tags.push('Custom Note Skin');
      if (song.customSplashSkin) tags.push('Custom Splash Skin');
      if (tags.length > 0) {
        badge.textContent = `Embedded in Export: ${tags.join(' + ')}`;
        badge.className = 'ml-auto text-[11px] font-mono-code text-emerald-400 font-bold';
      } else {
        badge.textContent = 'Using Default Stage & Characters';
        badge.className = 'ml-auto text-[11px] font-mono-code text-slate-400';
      }
    }
        function initChartSidebarTabs() {
      const chartView = document.getElementById('studio-view-chart');
      const strumSelect = document.getElementById('ed-strumline-select');
      const susPlus = document.getElementById('btn-ed-sus-plus');
      const autoBtn = document.getElementById('btn-ed-autochart');
      if (!chartView || !strumSelect || chartView.dataset.tabsInitialized === '1') return;

      // Locate the right-hand sidebar container holding the chart tool cards
      let sidebar = strumSelect.parentElement;
      while (sidebar && sidebar !== chartView && (!sidebar.contains(susPlus) || !sidebar.contains(autoBtn))) {
        sidebar = sidebar.parentElement;
      }
      if (!sidebar || sidebar === chartView) return;
      chartView.dataset.tabsInitialized = '1';

      const cards = Array.from(sidebar.children).filter(el => el.tagName === 'DIV' || el.tagName === 'SECTION');
      if (cards.length < 2) return;

      // Tab bar header
      const tabBar = document.createElement('div');
      tabBar.className = 'grid grid-cols-3 gap-1.5 rounded-xl border-2 border-[#00f0ff]/60 bg-[#0b0717] p-1.5 mb-2 shrink-0';

      const tabs = [
        { id: 'strums', label: 'STRUMS', accent: 'bg-[#c24bff] text-white shadow-[2px_2px_0_#000]' },
        { id: 'notes', label: 'NOTES', accent: 'bg-[#00f0ff] text-black shadow-[2px_2px_0_#000]' },
        { id: 'chart', label: 'CHART', accent: 'bg-[#ff2a85] text-white shadow-[2px_2px_0_#000]' }
      ];

      const panes = {};
      const buttons = {};

      tabs.forEach(t => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = t.label;
        buttons[t.id] = btn;
        tabBar.appendChild(btn);

        const pane = document.createElement('div');
        pane.className = 'space-y-2.5 overflow-y-auto pr-0.5';
        panes[t.id] = pane;
      });

      const activateTab = (tabId) => {
        tabs.forEach(t => {
          const active = t.id === tabId;
          buttons[t.id].className = active
            ? `btn-fnf py-1.5 rounded-lg font-display text-[11px] tracking-wide ${t.accent}`
            : 'btn-fnf py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 font-display text-[11px] tracking-wide';
          panes[t.id].classList.toggle('hidden', !active);
        });
      };

      tabs.forEach(t => {
        btn = buttons[t.id];
        btn.addEventListener('click', () => {
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
          activateTab(t.id);
        });
      });

      // Find the exact section block inside `card` for any element ID
      const findSectionBlock = (anchorId, cardRoot) => {
        const el = document.getElementById(anchorId);
        if (!el || !cardRoot.contains(el)) return null;
        let node = el;
        while (node && node.parentElement !== cardRoot) {
          node = node.parentElement;
        }
        return node && node !== cardRoot ? node : null;
      };

      const cardStyle = 'rounded-xl border-2 border-slate-700/80 bg-[#100b21]/95 p-3 shadow-md space-y-2';
      const wrapAsCard = (el, headingText = '') => {
        if (!el) return null;
        const box = document.createElement('div');
        box.className = cardStyle;
        if (headingText) {
          const h = document.createElement('div');
          h.className = 'font-display text-[11px] text-cyan-300';
          h.textContent = headingText;
          box.appendChild(h);
        }
        box.appendChild(el);
        return box;
      };

      const bigCard = cards.find(c => c.contains(strumSelect));
      if (bigCard) {
        const gridBlock = findSectionBlock('ed-bpm', bigCard);
        const strumBlock = findSectionBlock('ed-strumline-select', bigCard);
        const copyBlock = findSectionBlock('ed-copy-notes', bigCard);
        const noteTypeBlock = findSectionBlock('ed-note-type', bigCard);
        const audioEventBlock = findSectionBlock('ed-metronome', bigCard) || findSectionBlock('btn-ed-export-events', bigCard);

        // 1. STRUMS tab gets Grid & Timing, Strumline Layout, and Audio/Event Tools
        [gridBlock, strumBlock, audioEventBlock].forEach(blk => {
          if (blk) panes.strums.appendChild(wrapAsCard(blk));
        });

        // 2. NOTES tab gets Quick Copy & Editor Note Type
        if (copyBlock) panes.notes.appendChild(wrapAsCard(copyBlock));
        if (noteTypeBlock) panes.notes.appendChild(wrapAsCard(noteTypeBlock, 'EDITOR NOTE TYPE'));

        // Move any leftover visible children from bigCard into STRUMS (skip hidden legacy event box)
        Array.from(bigCard.children).forEach(rem => {
          if (rem.classList.contains('hidden') || rem.querySelector('#ed-event-type')) return;
          if (rem.textContent.trim() || rem.querySelector('input, select, button')) {
            panes.strums.appendChild(wrapAsCard(rem));
          }
        });
        bigCard.remove();
      }

      // Locate the "HOW TO CHART:" help card so it stays pinned at the bottom across all tabs
      let howToChartCard = null;

      // Route remaining standalone cards (Sustain -> NOTES, Quick Chart Tools -> CHART)
      cards.forEach(card => {
        if (!card.parentElement) return;
        card.className = `${card.className} ${cardStyle}`;
        if (/how\s*to\s*chart/i.test(card.textContent || '')) {
          howToChartCard = card;
        } else if (card.contains(susPlus)) {
          panes.notes.appendChild(card);
        } else {
          panes.chart.appendChild(card);
        }
      });

      // Also check if HOW TO CHART was nested inside one of the panes
      if (!howToChartCard) {
        const candidate = Array.from(sidebar.querySelectorAll('div')).find(
          el => el.children.length > 0 && /^\s*how\s*to\s*chart/i.test(el.textContent || '') && !el.querySelector('button, input, select')
        );
        if (candidate) {
          howToChartCard = candidate.parentElement && candidate.parentElement !== sidebar && !candidate.parentElement.querySelector('button, input, select')
            ? candidate.parentElement
            : candidate;
          howToChartCard.className = `${howToChartCard.className} ${cardStyle}`;
        }
      }

      const clearNotesBtn = document.getElementById('btn-ed-clear');
      if (clearNotesBtn) {
        clearNotesBtn.classList.add('col-span-2', 'w-full');
      }

      // Make Quick Copy top buttons (COPY / PASTE / DUPLICATE) span full width evenly
      const copyBtn = document.getElementById('ed-copy-notes');
      if (copyBtn && copyBtn.parentElement) {
        copyBtn.parentElement.classList.add('grid', 'grid-cols-3', 'gap-1.5', 'w-full');
        ['ed-copy-notes', 'ed-paste-notes', 'ed-duplicate-notes'].forEach(id => {
          const b = document.getElementById(id);
          if (b) b.classList.add('w-full', 'text-center');
        });
      }

      sidebar.prepend(tabBar, panes.strums, panes.notes, panes.chart);
      if (howToChartCard) {
        howToChartCard.classList.add('mt-2.5', 'shrink-0');
        sidebar.appendChild(howToChartCard);
      }
      activateTab('strums');
    }

    let _isOpeningEditorWithLoading = false;

    async function openChartEditorWithLoading(song = AppState.activeSong) {
      if (!song || _isOpeningEditorWithLoading) return;

      // If an unprompted recovery draft exists, show the prompt immediately with NO loading screen
      if (typeof promptToRestoreStudioDraft === 'function' && promptToRestoreStudioDraft()) {
        return;
      }

      _isOpeningEditorWithLoading = true;

      const overlay = document.getElementById('game-loading-overlay');
      const songLabel = document.getElementById('game-loading-song');
      const detailEl = document.getElementById('game-loading-detail');
      const barEl = document.getElementById('game-loading-bar');

      if (overlay && overlay.parentElement !== document.body) {
        document.body.appendChild(overlay);
      }
      if (typeof applyCustomLoadingScreenLayout === 'function') {
        applyCustomLoadingScreenLayout(song);
      }

      const setEditorLoadUI = (pct, msg) => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        if (overlay) {
          overlay.classList.remove('hidden');
          overlay.classList.add('flex');
          overlay.style.position = 'fixed';
          overlay.style.inset = '0';
          overlay.style.zIndex = '200';
          overlay.style.display = 'flex';
        }
        if (songLabel) songLabel.textContent = `CHART EDITOR • ${song.title || 'TRACK'} (${song.bpm || 120} BPM)`;
        if (detailEl) detailEl.textContent = `${clamped}% • ${msg || 'Loading'}`;
        if (barEl) barEl.style.width = `${clamped}%`;
      };

      try {
        if (typeof MediaController !== 'undefined') MediaController.stopAll();
        if (typeof GameState !== 'undefined' && GameState.running) {
          GameState.running = false;
          GameState.paused = false;
        }

        setEditorLoadUI(5, `Preparing ${song.title || 'chart'} assets...`);
        await new Promise(r => requestAnimationFrame(r));

        if (typeof preloadSongAssets === 'function') {
          await preloadSongAssets(song);
        }

        if (typeof loadGithubStageAndCharacterPresets === 'function') {
          setEditorLoadUI(88, 'Syncing stage & character presets...');
          await loadGithubStageAndCharacterPresets(false).catch(() => {});
        }

        if (typeof loadGithubIconPresets === 'function') {
          setEditorLoadUI(95, 'Syncing health icons...');
          await loadGithubIconPresets(false).catch(() => {});
        }

        setEditorLoadUI(100, 'Opening Chart Editor...');
        await new Promise(r => setTimeout(r, 100));
      } catch (err) {
        console.warn('Chart Editor preload warning:', err);
        if (typeof showToast === 'function') {
          showToast('Some editor assets failed to load; opening editor anyway.', '#ffe600');
        }
      } finally {
        if (overlay) {
          overlay.classList.add('hidden');
          overlay.classList.remove('flex');
          overlay.style.display = '';
        }
        _isOpeningEditorWithLoading = false;
        switchScreen('editor');
      }
    }

    function initEditorScreen() {
      initChartSidebarTabs();
      closeCodenameEventPopover();
      MediaController.stopAll();
      const song = AppState.activeSong;
      if (!savedStudioCharts.has(song)) markStudioChartSaved(song);
      document.getElementById('ed-song-title').value = song.title;
      document.getElementById('ed-bpm').value = song.bpm;
      const introSec = Math.max(0, Number(song.introDuration) || 0);
      const endingSec = Math.max(0, Number(song.endingDuration) || 0);
      const edIntroInput = document.getElementById('ed-intro-duration');
      const edEndingInput = document.getElementById('ed-ending-duration');
      if (edIntroInput) edIntroInput.value = introSec;
      if (edEndingInput) edEndingInput.value = endingSec;

      if (edEndingInput && !document.getElementById('ed-skip-countdown-after-intro')) {
        const anchor = edEndingInput.closest('label') || edEndingInput.parentElement;
        if (anchor) {
          const skipLbl = document.createElement('label');
          skipLbl.className = 'flex items-center gap-1.5 text-xs font-mono-code text-cyan-200 cursor-pointer pt-1';
          skipLbl.title = 'Skip the 3, 2, 1, GO! countdown once the intro finishes';
          const skipChk = document.createElement('input');
          skipChk.type = 'checkbox';
          skipChk.id = 'ed-skip-countdown-after-intro';
          skipChk.className = 'rounded accent-cyan-400';
          skipChk.addEventListener('change', e => {
            if (!AppState.activeSong) return;
            recordStudioHistory();
            AppState.activeSong.skipCountdownAfterIntro = Boolean(e.target.checked);
            scheduleStudioDraftSave();
          });
          skipLbl.append(skipChk, document.createTextNode('Skip Countdown After Intro'));

          const uiLbl = document.createElement('label');
          uiLbl.className = 'flex items-center gap-1.5 text-xs font-mono-code text-cyan-200 cursor-pointer';
          uiLbl.title = 'Keep HUD hidden during the intro and fade it in once the intro finishes';
          const uiChk = document.createElement('input');
          uiChk.type = 'checkbox';
          uiChk.id = 'ed-show-ui-after-intro';
          uiChk.className = 'rounded accent-cyan-400';
          uiChk.addEventListener('change', e => {
            if (!AppState.activeSong) return;
            recordStudioHistory();
            AppState.activeSong.showUiAfterIntro = Boolean(e.target.checked);
            scheduleStudioDraftSave();
          });
          uiLbl.append(uiChk, document.createTextNode('Show UI After Intro'));

          const noUiLbl = document.createElement('label');
          noUiLbl.className = 'flex items-center gap-1.5 text-xs font-mono-code text-amber-200 cursor-pointer';
          noUiLbl.title = 'Start the intro with all UI hidden (healthbar, text & strumlines stay hidden until an event reveals them)';
          const noUiChk = document.createElement('input');
          noUiChk.type = 'checkbox';
          noUiChk.id = 'ed-start-intro-no-ui';
          noUiChk.className = 'rounded accent-amber-400';
          noUiChk.addEventListener('change', e => {
            if (!AppState.activeSong) return;
            recordStudioHistory();
            AppState.activeSong.startIntroNoUi = Boolean(e.target.checked);
            scheduleStudioDraftSave();
          });
          noUiLbl.append(noUiChk, document.createTextNode('Start Intro With No UI'));

          anchor.insertAdjacentElement('afterend', skipLbl);
          skipLbl.insertAdjacentElement('afterend', uiLbl);
          uiLbl.insertAdjacentElement('afterend', noUiLbl);
        }
      }

      const edNoUiAnchor = document.getElementById('ed-start-intro-no-ui')?.closest('label');
      if (edNoUiAnchor && !document.getElementById('ed-initial-cam-enabled')) {
        const camWrap = document.createElement('div');
        camWrap.className = 'flex flex-wrap items-center gap-1.5 pt-1 text-xs font-mono-code text-purple-200';

        const camLbl = document.createElement('label');
        camLbl.className = 'flex items-center gap-1.5 cursor-pointer';
        camLbl.title = 'Start the song with the camera locked at a custom X/Y coordinate until a camera event moves it';
        const camChk = document.createElement('input');
        camChk.type = 'checkbox';
        camChk.id = 'ed-initial-cam-enabled';
        camChk.className = 'rounded accent-purple-400';
        camLbl.append(camChk, document.createTextNode('Initial Cam Pos'));

        const coordsBox = document.createElement('div');
        coordsBox.id = 'ed-initial-cam-coords';
        coordsBox.className = 'hidden flex items-center gap-1';

        const xInp = document.createElement('input');
        xInp.type = 'number';
        xInp.id = 'ed-initial-cam-x';
        xInp.step = '10';
        xInp.placeholder = 'X';
        xInp.className = 'w-16 px-1.5 py-0.5 rounded bg-black border border-purple-500/60 text-white font-bold text-center';

        const yInp = document.createElement('input');
        yInp.type = 'number';
        yInp.id = 'ed-initial-cam-y';
        yInp.step = '10';
        yInp.placeholder = 'Y';
        yInp.className = 'w-16 px-1.5 py-0.5 rounded bg-black border border-purple-500/60 text-white font-bold text-center';

        const updateInitialCam = () => {
          const s = AppState.activeSong;
          if (!s) return;
          if (!camChk.checked) {
            delete s.initialCamPos;
          } else {
            const cx = Number.isFinite(parseFloat(xInp.value)) ? parseFloat(xInp.value) : 640;
            const cy = Number.isFinite(parseFloat(yInp.value)) ? parseFloat(yInp.value) : 360;
            s.initialCamPos = { enabled: true, x: cx, y: cy };
          }
          scheduleStudioDraftSave();
        };

        camChk.addEventListener('change', () => {
          recordStudioHistory();
          coordsBox.classList.toggle('hidden', !camChk.checked);
          if (camChk.checked) {
            const center = AppState.activeSong?.customStage?.cameraPositions?.center || { x: 640, y: 360 };
            if (!xInp.value) xInp.value = Math.round(center.x);
            if (!yInp.value) yInp.value = Math.round(center.y);
          }
          updateInitialCam();
        });
        xInp.addEventListener('input', updateInitialCam);
        yInp.addEventListener('input', updateInitialCam);
        xInp.addEventListener('change', () => { recordStudioHistory(); updateInitialCam(); });
        yInp.addEventListener('change', () => { recordStudioHistory(); updateInitialCam(); });

        coordsBox.append(
          document.createTextNode('X:'), xInp,
          document.createTextNode('Y:'), yInp
        );
        camWrap.append(camLbl, coordsBox);
        edNoUiAnchor.insertAdjacentElement('afterend', camWrap);
      }

      const edSkipCd = document.getElementById('ed-skip-countdown-after-intro');
      const edShowUi = document.getElementById('ed-show-ui-after-intro');
      const edNoUi = document.getElementById('ed-start-intro-no-ui');
      const edInitCamChk = document.getElementById('ed-initial-cam-enabled');
      const edInitCamCoords = document.getElementById('ed-initial-cam-coords');
      const edInitCamX = document.getElementById('ed-initial-cam-x');
      const edInitCamY = document.getElementById('ed-initial-cam-y');
      if (edSkipCd) edSkipCd.checked = Boolean(song.skipCountdownAfterIntro);
      if (edShowUi) edShowUi.checked = song.showUiAfterIntro !== false;
      if (edNoUi) edNoUi.checked = Boolean(song.startIntroNoUi);
      if (edInitCamChk && edInitCamCoords && edInitCamX && edInitCamY) {
        const hasInitCam = Boolean(song.initialCamPos && song.initialCamPos.enabled);
        edInitCamChk.checked = hasInitCam;
        edInitCamCoords.classList.toggle('hidden', !hasInitCam);
        const center = song.customStage?.cameraPositions?.center || { x: 640, y: 360 };
        edInitCamX.value = hasInitCam && Number.isFinite(Number(song.initialCamPos.x)) ? Number(song.initialCamPos.x) : Math.round(center.x);
        edInitCamY.value = hasInitCam && Number.isFinite(Number(song.initialCamPos.y)) ? Number(song.initialCamPos.y) : Math.round(center.y);
      }
      const baseDurSec = typeof MediaController !== 'undefined' && MediaController.getDurationSec
        ? MediaController.getDurationSec()
        : (song.duration || 60);
      const scrubber = document.getElementById('ed-timeline-scrubber');
      scrubber.min = -introSec;
      scrubber.max = baseDurSec + endingSec;
      scrubber.value = -introSec;
      MediaController.seek(-introSec);
      EditorState.selectedNote = null;
      if (typeof ensureCustomNoteSuffixControls === 'function') ensureCustomNoteSuffixControls();
      EditorState.lastMetronomeBeat = -1;
      resetEditorPreviewHitsounds();
      EditorState.liveHoldNotes = {};
      EditorState.selectedStageId = null;
      EditorState.selectedCharShapeId = null;
      EditorState.stageView = { zoom: 1, panX: 0, panY: 0 };
      EditorState.charView = { zoom: 1, panX: 0, panY: 0 };
      // [CTRL-F: INIT_EDITOR_STAGE_ZOOM_PRESERVE]
      if (song && song.customStage && typeof getStageCameraZoom === 'function') {
        const currentZoom = Number(song.customStage.cameraZoom);
        if (!Number.isFinite(currentZoom) || currentZoom <= 0) {
          song.customStage.cameraZoom = getStageCameraZoom(song);
        }
        if (typeof syncStageCameraZoomControls === 'function') syncStageCameraZoomControls();
      }
      if (typeof syncEditorViewControls === 'function') syncEditorViewControls();
      EditorState.undoStack = [];
      EditorState.redoStack = [];
      updateUndoRedoButtons();
      updateEditorNoteCount();
      updateStudioCustomBadge();
      setEditorPlaytestReadyState('ready', '✓ READY TO TEST');
      switchStudioTab('chart');
      syncStrumLineControls();
      if (typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled()) {
        FunkinNoteSprites.ensureLoaded();
        if (typeof FunkinNoteSprites.preloadForSong === 'function') {
          FunkinNoteSprites.preloadForSong(song);
        }
      }
      const sbEl = document.getElementById('ed-start-blackout');
      if (sbEl) sbEl.checked = Boolean(AppState.activeSong && AppState.activeSong.startBlackout);
      const soEl = document.getElementById('ed-sprites-only');
      if (soEl) soEl.checked = Boolean(AppState.activeSong && AppState.activeSong.spritesOnly);

      const waveformLoading = prepareActiveSongWaveform();
      if (!waveformLoading && !AppState.waveformPeaks && song.mediaType === 'audio' && song.audioUrl) {
        loadWaveformFromUrl(song.audioUrl);
      }

      if (typeof EventSoundController !== 'undefined' && Array.isArray(song?.events)) {
        song.events.forEach(ev => {
          if (ev && ev.type === 'play-sound' && !ev.stopSounds && typeof ev.soundUrl === 'string' && ev.soundUrl) {
            EventSoundController.preload(ev.soundUrl);
          }
        });
      }

      if (EditorState.animId) cancelAnimationFrame(EditorState.animId);
      if (typeof restoreSavedPreviewWindows === 'function') restoreSavedPreviewWindows();
      else if (typeof syncChartCharPreviewVisibility === 'function') syncChartCharPreviewVisibility();
      editorLoop();
    }

    function resetEditorPreviewHitsounds(stopActiveSounds = false) {
      EditorState.previewHitsoundNotes = new WeakSet();
      EditorState.previewSoundEvents = new WeakSet();
      EditorState.previewHitsoundTimeMs = null;
      if (stopActiveSounds && typeof EventSoundController !== 'undefined') EventSoundController.stopAll();
    }

    const EDITOR_HITSOUND_LOOKAHEAD_MS = 30;

    function updateEditorPreviewHitsoundPosition(timeMs) {
      if (EditorState.previewHitsoundTimeMs !== null &&
          timeMs < EditorState.previewHitsoundTimeMs - 20) {
        EditorState.previewHitsoundNotes = new WeakSet();
        EditorState.previewSoundEvents = new WeakSet();
        if (typeof EventSoundController !== 'undefined') EventSoundController.stopAll();
      }
      EditorState.previewHitsoundTimeMs = timeMs;
    }

    function getEditorPreviewHitsoundDelaySec(note, timeMs) {
      const deltaMs = note.time - timeMs;
      if (deltaMs > EDITOR_HITSOUND_LOOKAHEAD_MS || deltaMs < -18 || EditorState.previewHitsoundNotes.has(note)) {
        return null;
      }
      EditorState.previewHitsoundNotes.add(note);
      return Math.max(0, deltaMs / 1000);
    }

    function updateEditorNoteCount() {
      document.getElementById('ed-note-count').textContent = `${AppState.activeSong.notes.length} Notes`;
    }

    function hexToRgba(hex, alpha) {
      const cleaned = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
      if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return `rgba(255, 255, 255, ${alpha})`;
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function getFocusedStrumLineInfoAtTime(song, lines, timeMs) {
      const events = Array.isArray(song?.events) ? song.events : [];
      let activeFocusEvent = null;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev || ev.type !== 'character-focus') continue;
        if (ev.time <= timeMs) {
          if (!activeFocusEvent || ev.time >= activeFocusEvent.time) {
            activeFocusEvent = ev;
          }
        }
      }
      if (!activeFocusEvent) return null;
      const targetId = activeFocusEvent.lineId || lines[0]?.id || 'opponent';
      const lineIndex = lines.findIndex(line => line.id === targetId);
      if (lineIndex < 0) return null;
      const line = lines[lineIndex];
      const icon = typeof getHealthIcon === 'function' ? getHealthIcon(song, line.id) : null;
      const fallbackColor = line.attachment === 'player' ? '#26ff6b' : line.attachment === 'custom' ? '#ffe600' : '#a855f7';
      return {
        lineIndex,
        lineId: line.id,
        color: (icon && icon.healthColor) || fallbackColor
      };
    }

    function editorLoop() {
      if (AppState.screen !== 'editor') {
        closeCodenameEventPopover();
        if (typeof syncChartCharPreviewVisibility === 'function') syncChartCharPreviewVisibility();
        return;
      }

      if (EditorState.activeTab === 'stage') {
        renderStageEditorCanvas();
        const curStageMs = MediaController.getCurrentTimeSec() * 1000;
        updateEditorPreviewHitsoundPosition(curStageMs);
        if (MediaController.isPlaying && typeof EventSoundController !== 'undefined' && AppState.activeSong) {
          (AppState.activeSong.events || []).forEach(chartEvent => {
            if (!chartEvent || chartEvent.type !== 'play-sound') return;
            if (EditorState.previewSoundEvents.has(chartEvent)) return;
            if (chartEvent.time <= curStageMs && curStageMs - chartEvent.time <= 120) {
              EditorState.previewSoundEvents.add(chartEvent);
              EventSoundController.play(chartEvent, AppState.activeSong);
            }
          });
        }
        if (typeof renderStageEditorEventStrip === 'function' && AppState.activeSong) {
          renderStageEditorEventStrip(AppState.activeSong, curStageMs);
        }
        if (typeof renderOpenChartStagePreviewWindow === 'function' && AppState.activeSong) {
          renderOpenChartStagePreviewWindow(
            AppState.activeSong,
            getSongStrumLines(AppState.activeSong),
            curStageMs
          );
        }
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      if (EditorState.activeTab === 'char') {
        renderCharEditorCanvas();
        if (typeof renderOpenChartStagePreviewWindow === 'function' && AppState.activeSong) {
          renderOpenChartStagePreviewWindow(
            AppState.activeSong,
            getSongStrumLines(AppState.activeSong),
            MediaController.getCurrentTimeSec() * 1000
          );
        }
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      if (EditorState.activeTab === 'icon') {
        EditorState.animId = requestAnimationFrame(editorLoop);
        return;
      }

      const canvas = document.getElementById('editor-canvas');
      const ctx = canvas.getContext('2d');
      const song = AppState.activeSong;
      const lines = getSongStrumLines(song);
      const gridScroll = document.getElementById('editor-grid-scroll');
      const gridContent = document.getElementById('editor-grid-content');
      const headers = document.getElementById('ed-strumline-headers');
      const eventColumnWidth = 56;
      const gridWidth = Math.max(gridScroll.clientWidth, lines.length * 4 * 56 + eventColumnWidth);
      const gridHeight = Math.max(1, gridScroll.clientHeight - headers.offsetHeight);
      gridContent.style.width = `${gridWidth}px`;
      headers.style.width = `${gridWidth}px`;
      if (canvas.width !== gridWidth) canvas.width = gridWidth;
    if (canvas.height !== gridHeight) canvas.height = gridHeight;
      canvas.style.width = `${gridWidth}px`;
      canvas.style.height = `${gridHeight}px`;

      const durationSec = MediaController.getDurationSec();
      const durationMs = Math.max(0, Math.floor(durationSec * 1000));
      const introSec = Math.max(0, Number(song.introDuration) || 0);
      const endingSec = Math.max(0, Number(song.endingDuration) || 0);
      const minEditorSec = -introSec;
      const totalEditorSec = durationSec + endingSec;
      let curSec = Math.max(minEditorSec, MediaController.getCurrentTimeSec());

      if (curSec >= totalEditorSec) {
        curSec = totalEditorSec;
        if (MediaController.isPlaying) {
          MediaController.isPlaying = false;
          MediaController.playGeneration++;
          if (typeof MediaController._stopWebAudioNodes === 'function') MediaController._stopWebAudioNodes();
          MediaController.pausedAtSec = totalEditorSec;
          const playBtn = document.getElementById('btn-ed-play');
          if (playBtn) playBtn.textContent = '▶ PLAY';
        }
      } else if (MediaController.isPlaying && curSec >= 0) {
        MediaController.syncVoicesClock(curSec);
      }

      const curMs = curSec * 1000;
      updateEditorPreviewHitsoundPosition(curMs);

      // Update live-recorded hold notes while holding keys [1-8] during playback
      if (MediaController.isPlaying) {
        Object.keys(EditorState.liveHoldNotes).forEach(colStr => {
          const noteObj = EditorState.liveHoldNotes[colStr];
          if (noteObj) {
            const maxSustain = Math.max(0, durationMs - noteObj.time);
            const roundChartMs = ms => Math.round(ms * 1000) / 1000;
            const heldDuration = Math.max(0, Math.min(maxSustain, roundChartMs(curMs - noteObj.time)));
            const beatMs = 60000 / song.bpm;
            const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
            const snapStepMs = beatMs / (snapDiv / 4);
            const snappedSustain = heldDuration >= snapStepMs * 0.75
              ? roundChartMs(Math.round(heldDuration / snapStepMs) * snapStepMs)
              : 0;
            noteObj.sustain = Math.min(maxSustain, snappedSustain);
            if (EditorState.selectedNote === noteObj) {
              document.getElementById('ed-sustain-val').textContent = `${noteObj.sustain} ms`;
            }
          }
        });
      }

      // Update scrubber & time label (allows scrolling back into intro time: -introDuration .. 0 .. duration + endingDuration)
      const scrubber = document.getElementById('ed-timeline-scrubber');
      scrubber.min = minEditorSec;
      scrubber.max = totalEditorSec;
      scrubber.value = Math.max(minEditorSec, Math.min(totalEditorSec, curSec));
      document.getElementById('ed-time-display').textContent = `${formatTime(curSec)} / ${formatTime(totalEditorSec)}`;

      // Metronome tick during playback
      if (MediaController.isPlaying && document.getElementById('ed-metronome').checked) {
        const beat = Math.floor(curSec / (60 / song.bpm));
        if (beat !== EditorState.lastMetronomeBeat && beat >= 0) {
          EditorState.lastMetronomeBeat = beat;
          SoundEngine.playEditorSFX('metronome');
        }
      }

      // Draw four lanes for every strumline.
      const cols = lines.length * 4;
      const noteGridWidth = canvas.width - eventColumnWidth;
      const visibleRight = Math.min(canvas.width, (gridScroll?.scrollLeft || 0) + (gridScroll?.clientWidth || canvas.width));
      const eventColumnLeft = Math.max(0, visibleRight - eventColumnWidth);
      const colW = noteGridWidth / cols;
      const playheadY = canvas.height * 0.22;
      const pxPerMs = 0.24;

      ctx.fillStyle = '#090712';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const focusedInfo = getFocusedStrumLineInfoAtTime(song, lines, curMs);

      // Highlight the matching header tab at the top of the chart grid
      const headerEls = headers.children;
      for (let i = 0; i < lines.length && i < headerEls.length; i++) {
        const isFocusedHeader = focusedInfo && focusedInfo.lineIndex === i;
        headerEls[i].style.backgroundColor = isFocusedHeader ? hexToRgba(focusedInfo.color, 0.22) : '';
        headerEls[i].style.boxShadow = isFocusedHeader ? `inset 0 -3px 0 ${focusedInfo.color}` : '';
      }

      // Alternating lane shading + Codename-style icon-colored focus highlight
      for (let c = 0; c < cols; c++) {
        const lineIdx = Math.floor(c / 4);
        const line = lines[lineIdx];
        const isFocusedLine = focusedInfo && focusedInfo.lineIndex === lineIdx;

        ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.008)';
        ctx.fillRect(c * colW, 0, colW, canvas.height);

        if (isFocusedLine) {
          ctx.fillStyle = c % 2 === 0
            ? hexToRgba(focusedInfo.color, 0.16)
            : hexToRgba(focusedInfo.color, 0.10);
          ctx.fillRect(c * colW, 0, colW, canvas.height);
        }

        ctx.strokeStyle = c % 4 === 0
          ? (isFocusedLine
              ? focusedInfo.color
              : (line.attachment === 'player' ? '#00f0ff' : line.attachment === 'custom' ? '#ffe600' : '#c24bff'))
          : (isFocusedLine ? hexToRgba(focusedInfo.color, 0.22) : 'rgba(255,255,255,0.08)');
        ctx.lineWidth = c % 4 === 0 ? (isFocusedLine ? 3 : 2) : 1;
        ctx.beginPath();
        ctx.moveTo(c * colW, 0);
        ctx.lineTo(c * colW, canvas.height);
        ctx.stroke();
      }

      // Outer glow border around the focused 4-lane strumline
      if (focusedInfo) {
        const focusLeft = focusedInfo.lineIndex * 4 * colW;
        const focusWidth = 4 * colW;
        const topGlow = ctx.createLinearGradient(0, playheadY - 80, 0, playheadY + 140);
        topGlow.addColorStop(0, hexToRgba(focusedInfo.color, 0.04));
        topGlow.addColorStop(0.36, hexToRgba(focusedInfo.color, 0.24));
        topGlow.addColorStop(1, hexToRgba(focusedInfo.color, 0.02));
        ctx.fillStyle = topGlow;
        ctx.fillRect(focusLeft, 0, focusWidth, canvas.height);

        ctx.strokeStyle = focusedInfo.color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(focusLeft + 1, 1, focusWidth - 2, canvas.height - 2);
      }

      // Solid backdrop behind pinned EVENTS lane so horizontal-scrolling strumlines pass cleanly underneath
      ctx.fillStyle = '#090712';
      ctx.fillRect(eventColumnLeft, 0, eventColumnWidth, canvas.height);
      ctx.fillStyle = 'rgba(255, 230, 0, 0.06)';
      ctx.fillRect(eventColumnLeft, 0, eventColumnWidth, canvas.height);
      ctx.strokeStyle = 'rgba(255, 230, 0, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(eventColumnLeft, 0);
      ctx.lineTo(eventColumnLeft, canvas.height);
      ctx.stroke();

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

      const minGridMs = -Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const startMs = Math.max(minGridMs, curMs - playheadY / pxPerMs);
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
      const useFunkinEditorNotes = typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled();
      for (const n of song.notes) {
        const col = getChartStrumLineIndex(n, song) * 4 + n.lane;
        const x = (col + 0.5) * colW;
        const y = playheadY + (n.time - curMs) * pxPerMs;
        if (y + (n.sustain || 0) * pxPerMs < -200 || y > canvas.height + 200) continue;

        if (n.sustain > 0) {
          const yEnd = y + n.sustain * pxPerMs;
          if (!useFunkinEditorNotes || !FunkinNoteSprites.drawHoldTrail(ctx, x, y, yEnd, arrowSize, n.lane, 1, false)) {
            ctx.save();
            ctx.strokeStyle = LANE_COLORS[n.lane];
            ctx.lineWidth = arrowSize * 0.34;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, yEnd);
            ctx.stroke();
            ctx.restore();
          }
        }

        const isSelected = EditorState.selectedNote === n || EditorState.selectedNotes.has(n);
        const drewSprite = useFunkinEditorNotes && FunkinNoteSprites.drawNoteOrReceptor(ctx, x, y, arrowSize, n.lane, 1, false, 'static', 0);
        if (!drewSprite) {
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
        } else if (isSelected) {
          ctx.save();
          ctx.strokeStyle = '#ffe600';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x - arrowSize * 0.52, y - arrowSize * 0.52, arrowSize * 1.04, arrowSize * 1.04);
          ctx.restore();
        }
        drawEditorNoteTypeLabel(ctx, n, x, y, arrowSize);

        // Trigger playhead receptor confirm animation when notes or holds cross the playhead
        if (MediaController.isPlaying && showEditorConfirmAnims) {
          const isCrossingHead = curMs >= n.time && curMs <= n.time + 150;
          const isCrossingHold = n.sustain > 0 && curMs >= n.time && curMs <= n.time + n.sustain;
          if (isCrossingHead || isCrossingHold) {
            if (!EditorState.receptorConfirmTimers) EditorState.receptorConfirmTimers = {};
            const elapsedSec = Math.max(0, (curMs - n.time) / 1000);
            const prev = EditorState.receptorConfirmTimers[col];
            EditorState.receptorConfirmTimers[col] = {
              remainingMs: 160,
              animSec: prev && isCrossingHold ? prev.animSec : elapsedSec
            };
          }
        }

        // Hitsound trigger scheduled ahead of the playhead for zero-latency sync
        if (MediaController.isPlaying && document.getElementById('ed-hitsounds').checked) {
          const delaySec = getEditorPreviewHitsoundDelaySec(n, curMs);
          if (delaySec !== null) {
            SoundEngine.playEditorSFX('hitsound', delaySec);
          }
        }
      }

      if (MediaController.isPlaying && typeof EventSoundController !== 'undefined') {
        (song.events || []).forEach(chartEvent => {
          if (!chartEvent || chartEvent.type !== 'play-sound') return;
          if (EditorState.previewSoundEvents.has(chartEvent)) return;
          if (chartEvent.time <= curMs && curMs - chartEvent.time <= 120) {
            EditorState.previewSoundEvents.add(chartEvent);
            EventSoundController.play(chartEvent, song);
          }
        });
      }

      if (typeof renderOpenChartCharPreviewWindows === 'function') {
        renderOpenChartCharPreviewWindows(song, lines, curMs);
      }
      if (typeof renderOpenChartStagePreviewWindow === 'function') {
        renderOpenChartStagePreviewWindow(song, lines, curMs);
      }

      const stageItemsForEvents = (song.customStage && Array.isArray(song.customStage.items) && song.customStage.items.length)
        ? song.customStage.items
        : createDefaultStageData(song).items;

      // Group stacked events by timestamp and draw Codename event icons
      const eventGroups = [];
      (song.events || []).forEach(chartEvent => {
        const existing = eventGroups.find(g => Math.abs(g.time - chartEvent.time) <= 2);
        if (existing) existing.events.push(chartEvent);
        else eventGroups.push({ time: chartEvent.time, events: [chartEvent] });
      });

      eventGroups.forEach(group => {
        const y = playheadY + (group.time - curMs) * pxPerMs;
        const allSegments = showEventTimingBars ? [] : [];
        if (showEventTimingBars) {
          group.events.forEach(ev => {
            getTimedEventSegments(ev, song, stageItemsForEvents).forEach(seg => allSegments.push(seg));
          });
        }
        const maxDurationMs = allSegments.reduce((max, seg) => Math.max(max, seg.durationMs), 0);
        const maxEndY = y + maxDurationMs * pxPerMs;
        if (maxEndY < -30 || y > canvas.height + 30) return;

        const count = group.events.length;
        const iconSize = 16;
        const pillW = Math.min(eventColumnWidth - 6, count * (iconSize + 2) + 6);
        const pillH = 20;
        const centerX = eventColumnLeft + eventColumnWidth / 2;
        const isEditingGroup = activeEventEditTime !== null && Math.abs(activeEventEditTime - group.time) <= 2;
        const isSelectedGroup = group.events.some(ev => EditorState.selectedEvents.has(ev)) ||
          (EditorState.selectedEventTime !== null && Math.abs(EditorState.selectedEventTime - group.time) <= 2);

        ctx.save();
        if (showEventTimingBars && allSegments.length > 0) {
          const lineStartY = y + pillH / 2;
          const segCount = allSegments.length;
          const laneSpacing = segCount > 1 ? Math.min(8, (eventColumnWidth - 16) / (segCount - 1)) : 0;
          const firstLineX = centerX - ((segCount - 1) * laneSpacing) / 2;

          allSegments.forEach((seg, sIdx) => {
            const lineX = firstLineX + sIdx * laneSpacing;
            const lineEndY = Math.max(lineStartY, y + seg.durationMs * pxPerMs);
            ctx.strokeStyle = seg.color;
            ctx.lineWidth = segCount > 2 ? 2.5 : 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(lineX, lineStartY);
            ctx.lineTo(lineX, lineEndY);
            ctx.stroke();

            // End cap marker showing exact finish timestamp
            const capHalf = segCount > 1 ? 3.5 : 6;
            ctx.beginPath();
            ctx.moveTo(lineX - capHalf, lineEndY);
            ctx.lineTo(lineX + capHalf, lineEndY);
            ctx.stroke();
          });
        }

        ctx.fillStyle = (isEditingGroup || isSelectedGroup) ? 'rgba(180, 120, 20, 0.95)' : 'rgba(22, 20, 32, 0.92)';
        ctx.strokeStyle = (isEditingGroup || isSelectedGroup) ? '#00f0ff' : 'rgba(255, 230, 0, 0.65)';
        ctx.lineWidth = (isEditingGroup || isSelectedGroup) ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.roundRect(centerX - pillW / 2, y - pillH / 2, pillW, pillH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.imageSmoothingEnabled = false;
        const step = count > 1 ? Math.min(iconSize + 1, (pillW - iconSize - 4) / (count - 1)) : 0;
        const startX = centerX - ((count - 1) * step + iconSize) / 2;
        group.events.forEach((ev, idx) => {
          const iconInfo = getEventDisplayIconSource(ev, song);
          const iconImg = iconInfo.img;
          const drawX = startX + idx * step;
          const drawY = y - iconSize / 2;
          if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
            if (iconInfo.isSheet) {
              const isGif = isGifHealthIcon(iconInfo.url);
              const srcW = isGif ? Math.floor(iconImg.naturalWidth / 2) : iconImg.naturalHeight;
              ctx.drawImage(iconImg, 0, 0, srcW, iconImg.naturalHeight, drawX, drawY, iconSize, iconSize);
            } else {
              ctx.drawImage(iconImg, drawX, drawY, iconSize, iconSize);
            }
          } else if (ev.type === 'character-focus' && typeof drawHealthBarIcon === 'function') {
            drawHealthBarIcon(ctx, drawX + iconSize / 2, drawY + iconSize / 2, iconSize / 48, iconInfo.side || 'opponent', song, false);
          } else {
            ctx.fillStyle = ev.type === 'toggle-alt-idle' ? '#c24bff' : '#26ff6b';
            ctx.fillRect(drawX + 2, drawY + 2, iconSize - 4, iconSize - 4);
          }
        });
        ctx.restore();
      });

      // Draw custom Intro & Ending timeline zones (events allowed, notes blocked)
      const introMs = Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const endingMs = Math.max(0, (Number(song.endingDuration) || 0) * 1000);
      const introStartY = playheadY + (-introMs - curMs) * pxPerMs;
      const introEndY = playheadY + (0 - curMs) * pxPerMs;
      const endingStartY = playheadY + (durationMs - curMs) * pxPerMs;
      const endingEndY = playheadY + (durationMs + endingMs - curMs) * pxPerMs;

      if (introMs > 0 && introEndY > 0 && introStartY < canvas.height) {
        const topY = Math.max(0, introStartY);
        const botY = Math.min(canvas.height, introEndY);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 240, 255, 0.12)';
        ctx.fillRect(0, topY, canvas.width, botY - topY);
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(0, introEndY);
        ctx.lineTo(canvas.width, introEndY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#00f0ff';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.fillText('INTRO ZONE (NO NOTES)', 8, Math.max(14, introEndY - 6));
        ctx.restore();
      }

      // Shade & mark Song End / Ending zone boundary
      const songEndY = endingStartY;
      if (songEndY < canvas.height) {
        if (songEndY > 0) {
          ctx.fillStyle = 'rgba(255, 42, 133, 0.14)';
          ctx.fillRect(0, songEndY, canvas.width, canvas.height - songEndY);
        }
        ctx.save();
        ctx.strokeStyle = '#ff2a85';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(0, songEndY);
        ctx.lineTo(canvas.width, songEndY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ff2a85';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.fillText('END OF SONG', 8, Math.max(14, songEndY - 6));
        ctx.restore();
      }

      if (endingMs > 0 && endingEndY > 0 && endingStartY < canvas.height) {
        const topY = Math.max(0, endingStartY);
        const botY = Math.min(canvas.height, endingEndY);
        ctx.save();
        ctx.fillStyle = 'rgba(194, 75, 255, 0.14)';
        ctx.fillRect(0, topY, canvas.width, botY - topY);
        ctx.strokeStyle = '#c24bff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(0, endingEndY);
        ctx.lineTo(canvas.width, endingEndY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#c24bff';
        ctx.font = 'bold 11px "JetBrains Mono", monospace';
        ctx.fillText('ENDING ZONE (NO NOTES)', 8, Math.max(14, endingEndY - 6));
        ctx.restore();
      }

      // Playhead Receptor Line
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, playheadY);
      ctx.lineTo(canvas.width, playheadY);
      ctx.stroke();

      const nowPerfMs = performance.now();
      const confirmDtMs = EditorState._lastConfirmTickMs ? Math.min(50, nowPerfMs - EditorState._lastConfirmTickMs) : 16;
      EditorState._lastConfirmTickMs = nowPerfMs;

      for (let c = 0; c < cols; c++) {
        const lane = c % 4;
        const lineIndex = Math.floor(c / 4);
        const isHeld = Object.values(EditorState.liveHoldNotes).some(note =>
          note && note.lane === lane && getChartStrumLineIndex(note, song) === lineIndex
        );
        const confirmEntry = showEditorConfirmAnims && EditorState.receptorConfirmTimers
          ? EditorState.receptorConfirmTimers[c]
          : null;
        if (confirmEntry) {
          confirmEntry.remainingMs -= confirmDtMs;
          confirmEntry.animSec += confirmDtMs / 1000;
          if (confirmEntry.remainingMs <= 0 || !MediaController.isPlaying) {
            delete EditorState.receptorConfirmTimers[c];
          }
        }
        const isConfirming = isHeld || Boolean(confirmEntry && confirmEntry.remainingMs > 0);
        const animTimeSec = confirmEntry ? confirmEntry.animSec : 0;
        const rx = (c + 0.5) * colW;
        const drewReceptor = useFunkinEditorNotes && FunkinNoteSprites.drawNoteOrReceptor(
          ctx,
          rx,
          playheadY,
          arrowSize * 0.94,
          lane,
          isConfirming ? 1 : 0.85,
          true,
          isConfirming ? 'confirm' : 'static',
          animTimeSec
        );
        if (!drewReceptor) {
          drawArrowShape(
            ctx,
            rx,
            playheadY,
            isConfirming ? arrowSize * 1.12 : arrowSize * 0.92,
            lane,
            isConfirming ? LANE_COLORS[lane] : 'rgba(255,255,255,0.12)',
            isConfirming ? '#ffffff' : 'rgba(255,255,255,0.45)',
            isConfirming ? 1 : 0.8
          );
        }
      }

      if (EditorState.noteSelectionBox) {
        const box = EditorState.noteSelectionBox;
        const x = Math.min(box.startX, box.endX);
        const y = Math.min(box.startY, box.endY);
        const width = Math.abs(box.endX - box.startX);
        const height = Math.abs(box.endY - box.startY);
        ctx.fillStyle = 'rgba(0, 240, 255, 0.12)';
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x, y, width, height);
        ctx.strokeRect(x, y, width, height);
      }

      EditorState.animId = requestAnimationFrame(editorLoop);
    }

    const PREVIEW_WINDOWS_LAYOUT_KEY = 'fnf_studio_preview_windows_layout_v1';

    function readPreviewWindowsLayout() {
      try {
        const raw = localStorage.getItem(PREVIEW_WINDOWS_LAYOUT_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch (_) {
        return {};
      }
    }

    function savePreviewWindowsLayout() {
      try {
        const layout = readPreviewWindowsLayout();
        const stageWin = EditorState.stagePreviewWindow;
        if (stageWin && stageWin.el) {
          const rect = stageWin.el.getBoundingClientRect();
          const isVis = stageWin.open && rect.width > 0 && rect.height > 0;
          layout.stage = {
            open: Boolean(stageWin.open),
            left: isVis ? Math.round(rect.left) : (parseInt(stageWin.el.style.left, 10) || 28),
            top: isVis ? Math.round(rect.top) : (parseInt(stageWin.el.style.top, 10) || 120),
            width: isVis ? Math.round(rect.width) : (parseInt(stageWin.el.style.width, 10) || 352),
            height: isVis ? Math.round(rect.height) : (parseInt(stageWin.el.style.height, 10) || 226)
          };
        }

        const evStrip = EditorState.stageEventStrip;
        if (evStrip && evStrip.el) {
          const rect = evStrip.el.getBoundingClientRect();
          const isVis = evStrip.open && rect.width > 0 && rect.height > 0;
          layout.stageEvents = {
            open: Boolean(evStrip.open),
            left: isVis ? Math.round(rect.left) : (parseInt(evStrip.el.style.left, 10) || 14),
            top: isVis ? Math.round(rect.top) : (parseInt(evStrip.el.style.top, 10) || 72),
            width: isVis ? Math.round(rect.width) : (parseInt(evStrip.el.style.width, 10) || 96),
            height: isVis ? Math.round(rect.height) : (parseInt(evStrip.el.style.height, 10) || 390)
          };
        }

        if (!layout.chars || typeof layout.chars !== 'object') layout.chars = {};
        Object.entries(EditorState.charPreviewWindows || {}).forEach(([lineId, win]) => {
          if (!win || !win.el) return;
          const rect = win.el.getBoundingClientRect();
          const isVis = win.open && rect.width > 0 && rect.height > 0;
          layout.chars[lineId] = {
            open: Boolean(win.open),
            left: isVis ? Math.round(rect.left) : (parseInt(win.el.style.left, 10) || 24),
            top: isVis ? Math.round(rect.top) : (parseInt(win.el.style.top, 10) || 110),
            width: isVis ? Math.round(rect.width) : (parseInt(win.el.style.width, 10) || 240),
            height: isVis ? Math.round(rect.height) : (parseInt(win.el.style.height, 10) || 260)
          };
        });

        localStorage.setItem(PREVIEW_WINDOWS_LAYOUT_KEY, JSON.stringify(layout));
      } catch (_) {}
    }

    function applySavedBoxGeometry(el, saved, defaults) {
      const w = Math.max(defaults.minW, Math.min(window.innerWidth - 20, Number(saved?.width) || defaults.w));
      const h = Math.max(defaults.minH, Math.min(window.innerHeight - 20, Number(saved?.height) || defaults.h));
      const x = Math.max(0, Math.min(window.innerWidth - Math.min(w, 80), Number.isFinite(Number(saved?.left)) ? Number(saved.left) : defaults.x));
      const y = Math.max(0, Math.min(window.innerHeight - Math.min(h, 50), Number.isFinite(Number(saved?.top)) ? Number(saved.top) : defaults.y));
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;
      el.style.width = `${Math.round(w)}px`;
      el.style.height = `${Math.round(h)}px`;
    }

    function restoreSavedPreviewWindows() {
      const layout = readPreviewWindowsLayout();
      if (layout.stage && layout.stage.open) {
        if (!EditorState.stagePreviewWindow) {
          toggleChartStagePreviewWindow(true);
        }
        if (EditorState.stagePreviewWindow) {
          EditorState.stagePreviewWindow.open = true;
          applySavedBoxGeometry(EditorState.stagePreviewWindow.el, layout.stage, {
            x: 28, y: Math.max(60, window.innerHeight - 270), w: 352, h: 226, minW: 240, minH: 165
          });
        }
      }

      if (layout.stageEvents && layout.stageEvents.open) {
        if (!EditorState.stageEventStrip && typeof toggleStageEditorEventStrip === 'function') {
          toggleStageEditorEventStrip(true);
        }
        if (EditorState.stageEventStrip) {
          EditorState.stageEventStrip.open = true;
          applySavedBoxGeometry(EditorState.stageEventStrip.el, layout.stageEvents, {
            x: 14, y: 72, w: 96, h: 390, minW: 80, minH: 220
          });
        }
      }

      if (layout.chars && typeof layout.chars === 'object' && AppState.activeSong) {
        const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(AppState.activeSong) : [];
        lines.forEach((line, index) => {
          const saved = layout.chars[line.id];
          if (saved && saved.open) {
            if (!EditorState.charPreviewWindows[line.id]) {
              EditorState.charPreviewWindows[line.id] = createChartCharPreviewWindow(line.id, index);
            }
            const win = EditorState.charPreviewWindows[line.id];
            win.open = true;
            applySavedBoxGeometry(win.el, saved, {
              x: 24 + index * 34, y: 110 + index * 30, w: 240, h: 260, minW: 180, minH: 200
            });
          }
        });
      }

      syncChartCharPreviewVisibility();
      if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
    }

    EditorState.stagePreviewWindow = null;

    function toggleChartStagePreviewWindow(forceOpen = null) {
      if (!EditorState.stagePreviewWindow) {
        const host = document.getElementById('screen-editor') || document.body;
        const el = document.createElement('div');
        el.className = 'hidden fixed z-[96] flex-col rounded-2xl bg-[#120e24]/95 border-2 border-[#ff2a85]/80 shadow-2xl overflow-auto backdrop-blur-sm';
        const initX = Math.max(12, Math.min(window.innerWidth - 380, 28));
        const initY = Math.max(60, Math.min(window.innerHeight - 260, window.innerHeight - 270));
        el.style.cssText = `left: ${initX}px; top: ${initY}px; width: 352px; height: 226px; min-width: 240px; min-height: 165px; max-width: 95vw; max-height: 90vh; resize: both;`;
        const savedStage = readPreviewWindowsLayout().stage;
        if (savedStage) {
          applySavedBoxGeometry(el, savedStage, { x: initX, y: initY, w: 352, h: 226, minW: 240, minH: 165 });
        }

        const header = document.createElement('div');
        header.className = 'flex items-center justify-between gap-2 px-3 py-1.5 bg-[#1b1536] border-b border-slate-700 cursor-grab select-none';
        const titleEl = document.createElement('span');
        titleEl.className = 'text-[11px] font-display text-[#ff2a85] truncate';
        titleEl.textContent = 'STAGE & CAMERA PREVIEW';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-600 text-white text-[10px] font-bold';
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          EditorState.stagePreviewWindow.open = false;
          if (EditorState.stagePreviewWindow._previewVideos) {
            EditorState.stagePreviewWindow._previewVideos.forEach(v => {
              try { v.pause(); } catch (_) {}
            });
          }
          if (EditorState.stagePreviewWindow._stagePreviewVideos) {
            EditorState.stagePreviewWindow._stagePreviewVideos.forEach(v => {
              try { v.pause(); } catch (_) {}
            });
          }
          syncChartCharPreviewVisibility();
          savePreviewWindowsLayout();
        });
        header.append(titleEl, closeBtn);

        const canvasWrap = document.createElement('div');
        canvasWrap.className = 'relative flex-1 min-h-0 min-w-0 overflow-hidden bg-[#05040a] flex items-center justify-center';
        const canvas = document.createElement('canvas');
        canvas.className = 'block max-w-full max-h-full';
        canvasWrap.appendChild(canvas);

        const footer = document.createElement('div');
        footer.className = 'px-2.5 py-1.5 pr-5 bg-[#141026] border-t border-slate-800 space-y-1 select-none relative';

        const transportRow = document.createElement('div');
        transportRow.className = 'flex items-center gap-1.5';

        const playPauseBtn = document.createElement('button');
        playPauseBtn.type = 'button';
        playPauseBtn.title = 'Play / Pause song preview';
        playPauseBtn.className = 'shrink-0 px-2 py-0.5 rounded bg-[#ff2a85] hover:bg-pink-500 text-white font-mono-code font-bold text-[10px]';
        playPauseBtn.textContent = '▶';
        playPauseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (typeof MediaController === 'undefined') return;
          if (MediaController.isPlaying) {
            MediaController.pause();
            const mainPlayBtn = document.getElementById('btn-ed-play');
            if (mainPlayBtn) mainPlayBtn.textContent = '▶ PLAY';
          } else {
            const song = AppState.activeSong;
            const durSec = MediaController.getDurationSec() || song?.duration || 60;
            const introSec = Math.max(0, Number(song?.introDuration) || 0);
            const endingSec = Math.max(0, Number(song?.endingDuration) || 0);
            const minSec = -introSec;
            const maxSec = durSec + endingSec;
            let startSec = MediaController.getCurrentTimeSec();
            if (startSec >= maxSec - 0.05) startSec = minSec;
            MediaController.play(startSec);
            const mainPlayBtn = document.getElementById('btn-ed-play');
            if (mainPlayBtn) mainPlayBtn.textContent = '⏸ PAUSE';
          }
        });

        const scrubInput = document.createElement('input');
        scrubInput.type = 'range';
        scrubInput.min = '0';
        scrubInput.max = '60';
        scrubInput.step = '0.01';
        scrubInput.value = '0';
        scrubInput.className = 'min-w-0 flex-1 h-1.5 accent-[#00f0ff] cursor-pointer';
        scrubInput.addEventListener('input', (e) => {
          e.stopPropagation();
          if (typeof MediaController === 'undefined') return;
          const nextSec = parseFloat(scrubInput.value);
          if (!Number.isFinite(nextSec)) return;
          MediaController.seek(nextSec);
          const mainScrubber = document.getElementById('ed-timeline-scrubber');
          if (mainScrubber) mainScrubber.value = nextSec;
        });

        const jumpToEventStep = (dir) => {
          const song = AppState.activeSong;
          if (!song || typeof MediaController === 'undefined') return;
          const uniqueTimes = Array.from(new Set(
            (Array.isArray(song.events) ? song.events : [])
              .map(ev => Number(ev?.time))
              .filter(t => Number.isFinite(t))
          )).sort((a, b) => a - b);
          if (!uniqueTimes.length) return;

          const curMs = MediaController.getCurrentTimeSec() * 1000;
          const EPS = 15;
          let targetMs = null;
          if (dir < 0) {
            for (let i = uniqueTimes.length - 1; i >= 0; i--) {
              if (uniqueTimes[i] < curMs - EPS) { targetMs = uniqueTimes[i]; break; }
            }
            if (targetMs === null) targetMs = uniqueTimes[0];
          } else {
            for (let i = 0; i < uniqueTimes.length; i++) {
              if (uniqueTimes[i] > curMs + EPS) { targetMs = uniqueTimes[i]; break; }
            }
            if (targetMs === null) targetMs = uniqueTimes[uniqueTimes.length - 1];
          }
          const targetSec = targetMs / 1000;
          MediaController.seek(targetSec);
          const mainScrubber = document.getElementById('ed-timeline-scrubber');
          if (mainScrubber) mainScrubber.value = targetSec;
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
        };

        const prevEvBtn = document.createElement('button');
        prevEvBtn.type = 'button';
        prevEvBtn.title = 'Jump to previous event';
        prevEvBtn.className = 'shrink-0 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-600 hover:text-black text-cyan-200 font-mono-code font-bold text-[10px]';
        prevEvBtn.textContent = '⏮';
        prevEvBtn.addEventListener('click', (e) => { e.stopPropagation(); jumpToEventStep(-1); });

        const nextEvBtn = document.createElement('button');
        nextEvBtn.type = 'button';
        nextEvBtn.title = 'Jump to next event';
        nextEvBtn.className = 'shrink-0 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-600 hover:text-black text-cyan-200 font-mono-code font-bold text-[10px]';
        nextEvBtn.textContent = '⏭';
        nextEvBtn.addEventListener('click', (e) => { e.stopPropagation(); jumpToEventStep(1); });

        const timeReadout = document.createElement('span');
        timeReadout.className = 'shrink-0 text-[10px] font-mono-code text-amber-300 tabular-nums';
        timeReadout.textContent = '0:00.0';

        transportRow.append(prevEvBtn, playPauseBtn, nextEvBtn, scrubInput, timeReadout);

        const camInfoEl = document.createElement('div');
        camInfoEl.className = 'text-[10px] font-mono-code text-cyan-300 truncate text-center';
        camInfoEl.textContent = 'ZOOM: 1.00× · CAM: (640, 360)';

        footer.append(transportRow, camInfoEl);

        const resizeGrip = document.createElement('div');
        resizeGrip.title = 'Drag to resize preview window';
        resizeGrip.className = 'absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize z-20 flex items-end justify-end p-0.5 text-[9px] text-pink-400/80 select-none';
        resizeGrip.textContent = '◢';
        let resizeGripState = null;
        resizeGrip.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = el.getBoundingClientRect();
          resizeGripState = { startX: e.clientX, startY: e.clientY, startW: rect.width, startH: rect.height };
          resizeGrip.setPointerCapture(e.pointerId);
        });
        resizeGrip.addEventListener('pointermove', (e) => {
          if (!resizeGripState) return;
          const nextW = Math.max(240, Math.min(window.innerWidth * 0.95, Math.round(resizeGripState.startW + (e.clientX - resizeGripState.startX))));
          const nextH = Math.max(165, Math.min(window.innerHeight * 0.90, Math.round(resizeGripState.startH + (e.clientY - resizeGripState.startY))));
          el.style.width = `${nextW}px`;
          el.style.height = `${nextH}px`;
        });
        const stopGripResize = (e) => {
          if (!resizeGripState) return;
          resizeGripState = null;
          try { resizeGrip.releasePointerCapture(e.pointerId); } catch (_) {}
          savePreviewWindowsLayout();
        };
        resizeGrip.addEventListener('pointerup', stopGripResize);
        resizeGrip.addEventListener('pointercancel', stopGripResize);

        el.append(header, canvasWrap, footer, resizeGrip);
        host.appendChild(el);

        const winState = { open: false, el, canvas, canvasWrap, footer, playPauseBtn, scrubInput, timeReadout, camInfoEl };
        let dragState = null;
        header.addEventListener('mousedown', (e) => {
          if (e.target.closest('button')) return;
          e.preventDefault();
          header.style.cursor = 'grabbing';
          const rect = el.getBoundingClientRect();
          dragState = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
        });
        window.addEventListener('mousemove', (e) => {
          if (!dragState) return;
          el.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dragState.offsetX))}px`;
          el.style.top = `${Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragState.offsetY))}px`;
        });
        window.addEventListener('mouseup', () => {
          if (dragState) {
            dragState = null;
            header.style.cursor = 'grab';
            savePreviewWindowsLayout();
          }
        });

        if (typeof ResizeObserver !== 'undefined') {
          const ro = new ResizeObserver(() => {
            if (winState.open) savePreviewWindowsLayout();
          });
          ro.observe(el);
        }

        EditorState.stagePreviewWindow = winState;
      }

      EditorState.stagePreviewWindow.open = typeof forceOpen === 'boolean'
        ? forceOpen
        : !EditorState.stagePreviewWindow.open;
      syncChartCharPreviewVisibility();
      savePreviewWindowsLayout();
    }

    function renderOpenChartStagePreviewWindow(song, lines, curMs) {
      const win = EditorState.stagePreviewWindow;
      if (!win || !win.open || !win.canvas || !win.canvasWrap) return;

      const headerH = win.el.firstElementChild ? win.el.firstElementChild.offsetHeight : 28;
      const footerH = win.footer ? win.footer.offsetHeight : 44;
      const wrapW = Math.max(1, win.el.clientWidth || win.canvasWrap.clientWidth);
      const wrapH = Math.max(1, (win.el.clientHeight - headerH - footerH) || win.canvasWrap.clientHeight);
      if (wrapW <= 1 || wrapH <= 1) return;

      // Maintain strict 16:9 aspect ratio inside the resizable window
      const TARGET_ASPECT = 16 / 9;
      let viewW = wrapW;
      let viewH = wrapH;
      if (wrapW / Math.max(1, wrapH) > TARGET_ASPECT) {
        viewW = Math.floor(wrapH * TARGET_ASPECT);
      } else {
        viewH = Math.floor(wrapW / TARGET_ASPECT);
      }
      if (win.canvas.width !== viewW) win.canvas.width = viewW;
      if (win.canvas.height !== viewH) win.canvas.height = viewH;

      const ctx = win.canvas.getContext('2d');
      ctx.clearRect(0, 0, viewW, viewH);

      const isPlaying = Boolean(typeof MediaController !== 'undefined' && MediaController.isPlaying);
      const wallNowSec = performance.now() / 1000;
      const liveAnimSec = wallNowSec;

      // 1. Evaluate stateless character poses & alt-idle at curMs
      const previewLinePoses = {};
      const previewAltIdle = {};
      let bfPose = -1;
      let cpuPose = -1;

      lines.forEach(line => {
        const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, line.id) : null;
        const st = getStrumLinePreviewStateAtTime(song, line, curMs, sheet);
        previewAltIdle[line.id] = Boolean(st.altIdle);
        if (st.linePose) {
          previewLinePoses[line.id] = st.linePose;
        } else if (st.pose >= 0) {
          previewLinePoses[line.id] = { pose: st.pose, alt: Boolean(st.altIdle) };
        }
        if (line.id === 'player') bfPose = st.pose;
        if (line.id === 'opponent') cpuPose = st.pose;
      });

      const evalPreviewEase = (easeName, t) => {
        const clamped = Math.max(0, Math.min(1, t));
        if (typeof CameraController !== 'undefined' && CameraController.eases && CameraController.eases[easeName]) {
          return CameraController.eases[easeName](clamped);
        }
        if (typeof StageElementTweenController !== 'undefined' && typeof StageElementTweenController.evalEase === 'function') {
          return StageElementTweenController.evalEase(easeName, clamped);
        }
        if (easeName === 'instant' || easeName === 'classic') return 1;
        return clamped;
      };

      const lerpHexColor = (hexA, hexB, t) => {
        if (typeof StageShaderTweenController !== 'undefined' && typeof StageShaderTweenController.lerpHex === 'function') {
          return StageShaderTweenController.lerpHex(hexA, hexB, t);
        }
        return t >= 0.5 ? hexB : hexA;
      };
      // Apply stage-event position updates first so character camera focus points match live gameplay positions
      const preCamStageItems = Array.isArray(song?.customStage?.items) ? song.customStage.items : [];
      const preCamStageGroups = Array.isArray(song?.customStage?.groups) ? song.customStage.groups : [];
      const preCamSavedPositions = preCamStageItems.map(it => ({ item: it, x: it.x, y: it.y }));
      const preCamEvents = (Array.isArray(song?.events) ? song.events : [])
        .filter(ev => ev && ev.type === 'stage-event' && ev.changePosition && ev.stageItemId && Number(ev.time) <= curMs)
        .slice()
        .sort((a, b) => Number(a.time) - Number(b.time));

      for (const ev of preCamEvents) {
        const elapsedSec = Math.max(0, (curMs - Number(ev.time)) / 1000);
        const dur = Math.max(0, Number(ev.positionTime) || 0);
        const t = dur <= 0 ? 1 : evalPreviewEase(ev.positionEase || 'linear', Math.min(1, elapsedSec / dur));
        const rawTargetId = String(ev.stageItemId || '');
        const targetGroup = rawTargetId.startsWith('group:')
          ? preCamStageGroups.find(g => `group:${g.id}` === rawTargetId)
          : null;
        const targets = targetGroup
          ? preCamStageItems.filter(it => it && Array.isArray(targetGroup.itemIds) && targetGroup.itemIds.includes(it.id))
          : preCamStageItems.filter(it => it && (it.id === rawTargetId || (ev.stageItemName && it.name === ev.stageItemName)));
        targets.forEach(item => {
          const curX = Number(item.x) || 0;
          const curY = Number(item.y) || 0;
          const rawX = Number(ev.newX);
          const rawY = Number(ev.newY);
          const destX = Number.isFinite(rawX) ? (ev.isOffset ? curX + rawX : rawX) : curX;
          const destY = Number.isFinite(rawY) ? (ev.isOffset ? curY + rawY : rawY) : curY;
          item.x = curX + (destX - curX) * t;
          item.y = curY + (destY - curY) * t;
        });
      }

      const isV2Cam = !isLegacyCameraSystem(song);
      const stageZoom = typeof getStageCameraZoom === 'function' ? getStageCameraZoom(song) : 1;
      let camX = 640;
      let camY = 360;
      let camZoom = stageZoom;
      let mirrorZoom = 1;
      let mirrorAngle = 0;
      let mirrorIncludeGame = true;
      let mirrorIncludeHud = false;
      let activeFocusCharId = null;
      let activeFocusOffset = { x: 0, y: 0 };
      let activeFocusTimeMs = 0;
      let activeFocusSpeedMult = 1;
      let activeFocusOrigin = null;
      let blackoutAlpha = song?.startBlackout ? 1 : 0;
      let blackoutColor = '#000000';
      let pixelateBlackProgress = 0;
      let flashAlpha = 0;
      let flashColor = '#ffffff';
      let blackBarsProgress = song?.startBlackBars ? 1 : 0;
      let blackBarsPct = 15;
      let activeCover = null;
      let activeSubtitle = null;
      let activeVideoEvent = null;

      const startNoUi = Boolean(song?.startIntroNoUi);
      const introMs = Math.max(0, (Number(song?.introDuration) || 0) * 1000);
      const endingMs = Math.max(0, (Number(song?.endingDuration) || 0) * 1000);
      const baseDurMs = (typeof MediaController !== 'undefined' && MediaController.getDurationSec
        ? MediaController.getDurationSec()
        : (Number(song?.duration) || 60)) * 1000;

      const events = (Array.isArray(song?.events) ? song.events : [])
        .filter(ev => ev && Number.isFinite(Number(ev.time)) && Number(ev.time) <= curMs)
        .slice()
        .sort((a, b) => Number(a.time) - Number(b.time));

      try {

      const camPositions = song?.customStage?.cameraPositions || {};
      const hasInitCam = Boolean(song?.initialCamPos?.enabled && Number.isFinite(Number(song.initialCamPos.x)) && Number.isFinite(Number(song.initialCamPos.y)));
      const introStartMs = -Math.max(0, Number(song?.introDuration) || 0) * 1000;
      const initialFocusEv = Array.isArray(song?.events)
        ? song.events.find(ev =>
            ev &&
            (ev.type === 'character-focus' || ev.type === 'camera-movement') &&
            ev.allowCameraMovement !== false &&
            (Math.abs(Number(ev.time) || 0) <= 50 || Math.abs((Number(ev.time) || 0) - introStartMs) <= 50)
          )
        : null;

      let resolvedInitFocus = null;
      if (initialFocusEv) {
        const offX = Number.isFinite(Number(initialFocusEv.camOffsetX)) ? Number(initialFocusEv.camOffsetX) : 0;
        const offY = Number.isFinite(Number(initialFocusEv.camOffsetY)) ? Number(initialFocusEv.camOffsetY) : 0;
        if (isV2Cam) {
          const targetId = initialFocusEv.lineId && initialFocusEv.lineId !== 'center' ? initialFocusEv.lineId : 'opponent';
          const pt = getCharacterCameraFocusPoint(song, targetId);
          resolvedInitFocus = { x: pt.x + offX, y: pt.y + offY };
        } else {
          const targetLine = lines.find(l => l.id === initialFocusEv.lineId);
          let targetKey = 'center';
          if (initialFocusEv.lineId === 'player' || targetLine?.attachment === 'player') targetKey = 'player';
          else if (initialFocusEv.lineId === 'opponent' || targetLine?.attachment === 'opponent') targetKey = 'opponent';
          const pos = camPositions[initialFocusEv.lineId] || camPositions[targetKey] || camPositions.center;
          if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
            resolvedInitFocus = { x: Number(pos.x) + offX, y: Number(pos.y) + offY };
          }
        }
      }

      const v2InitFocus = isV2Cam ? getCharacterCameraFocusPoint(song, 'opponent') : null;
      const startCam = resolvedInitFocus
        || (hasInitCam ? { x: Number(song.initialCamPos.x), y: Number(song.initialCamPos.y) } : null)
        || v2InitFocus
        || camPositions.center
        || camPositions.opponent
        || camPositions.player
        || { x: 640, y: 360 };
      camX = Number(startCam.x) || 640;
      camY = Number(startCam.y) || 360;
      activeFocusCharId = initialFocusEv && isV2Cam
        ? (initialFocusEv.lineId && initialFocusEv.lineId !== 'center' ? initialFocusEv.lineId : 'opponent')
        : (isV2Cam && !hasInitCam ? 'opponent' : null);
      activeFocusOffset = initialFocusEv
        ? {
            x: Number.isFinite(Number(initialFocusEv.camOffsetX)) ? Number(initialFocusEv.camOffsetX) : 0,
            y: Number.isFinite(Number(initialFocusEv.camOffsetY)) ? Number(initialFocusEv.camOffsetY) : 0
          }
        : { x: 0, y: 0 };
      activeFocusTimeMs = initialFocusEv ? Number(initialFocusEv.time) || 0 : introStartMs;
      activeFocusSpeedMult = initialFocusEv && Number.isFinite(Number(initialFocusEv.camSpeed)) && Number(initialFocusEv.camSpeed) > 0
        ? Number(initialFocusEv.camSpeed)
        : 1;
      activeFocusOrigin = activeFocusCharId ? { x: camX, y: camY } : null;

      let hudAlpha = (introMs > 0 && curMs < 0 && (startNoUi || song?.showUiAfterIntro !== false)) ? 0 : 1;
      if (endingMs > 0 && curMs >= baseDurMs) {
        hudAlpha = Math.max(0, 1 - (curMs - baseDurMs) / 400);
      }

      let hbOpacity = startNoUi ? 0 : 1;
      const iconOverrides = {};
      const strumState = new Map();
      lines.forEach(line => {
        if (!line || !line.id) return;
        const defX = line.attachment === 'player' ? 0.76 : line.attachment === 'opponent' ? 0.24 : 0.5;
        strumState.set(line.id, {
          x: Number.isFinite(Number(line.x)) ? Number(line.x) : defX,
          opacity: startNoUi ? 0 : (Number.isFinite(Number(line.opacity)) ? Number(line.opacity) : 1),
          moved: false
        });
      });

      for (const ev of events) {
        const elapsedSec = Math.max(0, (curMs - Number(ev.time)) / 1000);
        if (ev.type === 'play-video') {
          if (ev.removeVideo || !ev.videoUrl) {
            activeVideoEvent = null;
          } else {
            activeVideoEvent = { ev, elapsedSec };
          }
        } else if (ev.type === 'character-focus' || ev.type === 'camera-movement') {
          if (ev.allowCameraMovement !== false) {
            const offX = Number.isFinite(Number(ev.camOffsetX)) ? Number(ev.camOffsetX) : 0;
            const offY = Number.isFinite(Number(ev.camOffsetY)) ? Number(ev.camOffsetY) : 0;
            const spdMult = Number.isFinite(Number(ev.camSpeed)) && Number(ev.camSpeed) > 0 ? Number(ev.camSpeed) : 1;
            const spd = Math.max(0.1, (typeof getStageCamSpeed === 'function' ? getStageCamSpeed(song) : 4) * spdMult);
            const t = Math.min(1, 1 - Math.exp(-spd * elapsedSec));
            if (isV2Cam) {
              const targetId = ev.lineId && ev.lineId !== 'center' ? ev.lineId : 'opponent';
              activeFocusOrigin = { x: camX, y: camY };
              activeFocusCharId = targetId;
              activeFocusOffset = { x: offX, y: offY };
              activeFocusTimeMs = Number(ev.time) || 0;
              activeFocusSpeedMult = spdMult;
              const pos = getCharacterCameraFocusPoint(song, targetId);
              camX += (pos.x + offX - camX) * t;
              camY += (pos.y + offY - camY) * t;
            } else {
              activeFocusCharId = null;
              const targetLine = lines.find(l => l.id === ev.lineId);
              let targetKey = 'center';
              if (ev.lineId === 'player' || targetLine?.attachment === 'player') targetKey = 'player';
              else if (ev.lineId === 'opponent' || targetLine?.attachment === 'opponent') targetKey = 'opponent';
              const pos = camPositions[ev.lineId] || camPositions[targetKey] || camPositions.center;
              if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
                camX += (Number(pos.x) + offX - camX) * t;
                camY += (Number(pos.y) + offY - camY) * t;
              }
            }
          }
        } else if (ev.type === 'camera-position') {
          activeFocusCharId = null;
          const dur = Math.max(0, Number(ev.duration) || 0);
          const t = dur <= 0 ? 1 : evalPreviewEase(ev.ease || 'quadOut', Math.min(1, elapsedSec / dur));
          let destX = Number(ev.x);
          let destY = Number(ev.y);
          if (ev.useCharacterPos && ev.targetCharacterId) {
            const ox = Number.isFinite(Number(ev.charOffsetX)) ? Number(ev.charOffsetX) : 0;
            const oy = Number.isFinite(Number(ev.charOffsetY)) ? Number(ev.charOffsetY) : 0;
            if (!isLegacyCameraSystem(song)) {
              const targetId = ev.targetCharacterId !== 'center' ? ev.targetCharacterId : 'opponent';
              const pt = getCharacterCameraFocusPoint(song, targetId);
              destX = pt.x + ox;
              destY = pt.y + oy;
            } else {
              const targetLine = lines.find(l => l.id === ev.targetCharacterId);
              let key = 'center';
              if (ev.targetCharacterId === 'player' || targetLine?.attachment === 'player') key = 'player';
              else if (ev.targetCharacterId === 'opponent' || targetLine?.attachment === 'opponent') key = 'opponent';
              const pos = camPositions[ev.targetCharacterId] || camPositions[key] || camPositions.center;
              if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
                destX = Number(pos.x) + ox;
                destY = Number(pos.y) + oy;
              }
            }
          }
          if (Number.isFinite(destX)) camX += (destX - camX) * t;
          if (Number.isFinite(destY)) camY += (destY - camY) * t;
        } else if (ev.type === 'add-camera-zoom') {
          const bump = Number(ev.zoom);
          const dur = Math.max(0, Number(ev.duration) || 0.35);
          if (Number.isFinite(bump) && bump !== 0 && dur > 0 && elapsedSec < dur) {
            const t = evalPreviewEase(ev.ease || 'quadOut', Math.min(1, elapsedSec / dur));
            camZoom += bump * (1 - t);
          }
        } else if (ev.type === 'camera-zoom') {
          const dur = Math.max(0, Number(ev.duration) || 0);
          const easeName = ev.ease || 'quadOut';
          const t = (dur <= 0 || easeName === 'instant')
            ? 1
            : easeName === 'classic'
              ? Math.min(1, 1 - Math.exp(-(typeof getStageCamSpeed === 'function' ? getStageCamSpeed(song) : 4) * elapsedSec))
              : evalPreviewEase(easeName, Math.min(1, elapsedSec / dur));
          if (ev.mirrorLensDisable) {
            mirrorZoom += (1 - mirrorZoom) * t;
            mirrorAngle += (0 - mirrorAngle) * t;
          } else {
            const rawZ = Number(ev.zoom);
            if (Number.isFinite(rawZ) && (ev.relative ? rawZ !== 0 : rawZ > 0)) {
              const targetZ = ev.relative ? camZoom + rawZ : rawZ;
              camZoom += (targetZ - camZoom) * t;
            }
            if (ev.mirrorLensEnabled) {
              mirrorIncludeGame = ev.mirrorIncludeGame !== false;
              mirrorIncludeHud = Boolean(ev.mirrorIncludeHud);
              const mZoom = Number(ev.mirrorZoom);
              const mAngle = Number(ev.mirrorAngle);
              if (Number.isFinite(mZoom) && mZoom > 0) {
                mirrorZoom += (Math.max(0.1, Math.min(5, mZoom)) - mirrorZoom) * t;
              }
              if (Number.isFinite(mAngle)) {
                mirrorAngle += (mAngle - mirrorAngle) * t;
              }
            }
          }
        } else if (ev.type === 'blackout') {
          const target = (ev.fadeOut && !ev.fadeIn) ? 0 : (ev.fadeIn && !ev.fadeOut) ? 1 : (blackoutAlpha >= 0.5 ? 0 : 1);
          const dur = Math.max(0, Number(ev.fadeTime) || 0);
          const t = dur <= 0 ? 1 : Math.min(1, elapsedSec / dur);
          blackoutAlpha += (target - blackoutAlpha) * t;
          if (ev.color) blackoutColor = ev.color;
        } else if (ev.type === 'pixelate-black') {
          if (ev.disable) {
            pixelateBlackProgress = 0;
          } else {
            const dur = Math.max(0, Number(ev.duration) || 0);
            const t = dur <= 0 ? 1 : Math.min(1, elapsedSec / dur);
            pixelateBlackProgress += (1 - pixelateBlackProgress) * t;
          }
        } else if (ev.type === 'camera-flash') {
          const dur = Math.max(0, Number(ev.duration) || 0);
          flashColor = ev.color || '#ffffff';
          if (dur <= 0) {
            flashAlpha = ev.reversed ? 1 : 0;
          } else if (elapsedSec < dur) {
            const p = Math.min(1, elapsedSec / dur);
            flashAlpha = ev.reversed ? p : (1 - p);
          } else {
            flashAlpha = ev.reversed ? 1 : 0;
          }
        } else if (ev.type === 'black-bars') {
          if (Number.isFinite(Number(ev.barHeightPct))) blackBarsPct = Math.max(2, Math.min(45, Number(ev.barHeightPct)));
          const target = (ev.slideOut && !ev.slideIn) ? 0 : (ev.slideIn && !ev.slideOut) ? 1 : (blackBarsProgress >= 0.5 ? 0 : 1);
          const dur = Math.max(0, Number(ev.duration) || 0);
          const t = dur <= 0 ? 1 : evalPreviewEase(ev.ease || 'expoOut', Math.min(1, elapsedSec / dur));
          blackBarsProgress += (target - blackBarsProgress) * t;
        } else if (ev.type === 'cover-slide') {
          const speed = Number.isFinite(Number(ev.speed)) && Number(ev.speed) > 0 ? Number(ev.speed) : 1;
          const dur = Math.max(0, (Number(ev.duration) || 0.6) / speed);
          const isReverse = Boolean(ev.reverse);
          const rawT = dur <= 0 ? 1 : Math.min(1, elapsedSec / dur);
          const eased = evalPreviewEase(ev.ease || 'expoOut', rawT);
          const progress = isReverse ? (1 - eased) : eased;
          if (rawT >= 1 && (ev.disableAfter || isReverse)) {
            activeCover = null;
          } else {
            activeCover = {
              direction: ['top', 'bottom', 'left', 'right'].includes(ev.direction) ? ev.direction : 'left',
              color: ev.color || '#000000',
              blur: Math.max(0, Number(ev.blur) || 0),
              progress,
              aboveVideoEvents: Boolean(ev.aboveVideoEvents)
            };
          }
        } else if (ev.type === 'subtitle') {
          const hold = Math.max(0, Number(ev.duration) || 0);
          const totalDur = 0.15 + hold + 0.15;
          if (elapsedSec <= totalDur) {
            let subColor = '#FFFFFF';
            if (ev.useIconColor) {
              const targetLine = lines[Math.max(0, Math.min(lines.length - 1, parseInt(ev.strumLineIndex, 10) || 0))];
              if (targetLine && typeof getHealthIcon === 'function') {
                const ic = getHealthIcon(song, targetLine.id);
                if (ic && ic.healthColor) subColor = ic.healthColor;
              }
            }
            if (ev.customColorEnabled && ev.customColor) subColor = ev.customColor;
            let alpha = 1;
            if (elapsedSec < 0.15) alpha = elapsedSec / 0.15;
            else if (elapsedSec > 0.15 + hold) alpha = Math.max(0, 1 - (elapsedSec - 0.15 - hold) / 0.15);
            activeSubtitle = {
              text: String(ev.text || ''),
              color: subColor,
              fontSize: Math.max(8, Number(ev.textSize) || 24),
              alpha
            };
          } else {
            activeSubtitle = null;
          }
        } else if (ev.type === 'icon-change') {
          if (ev.changeIcon !== false) {
            const targetId = ev.targetIconLineId || 'opponent';
            const sourceId = ev.sourceIconLineId || 'player';
            if (targetId === sourceId) delete iconOverrides[targetId];
            else iconOverrides[targetId] = { sourceSide: sourceId, updateColor: ev.updateIconColor !== false };
          }
          if (ev.changeHealthbarOpacity) {
            const targetOp = Math.max(0, Math.min(1, Number.isFinite(Number(ev.hbOpacity)) ? Number(ev.hbOpacity) : 1));
            const dur = ev.hbEase === 'instant' ? 0 : Math.max(0, Number(ev.hbDuration) || 0);
            const t = dur <= 0 ? 1 : evalPreviewEase(ev.hbEase || 'linear', Math.min(1, elapsedSec / dur));
            hbOpacity += (targetOp - hbOpacity) * t;
          }
        } else if (ev.type === 'strumline-editor') {
          const targetLine = lines.find(l => l && l.id === ev.strumLineId) || lines[0];
          if (targetLine && strumState.has(targetLine.id)) {
            const st = strumState.get(targetLine.id);
            if (ev.editPos) {
              if (!st.moved && AppState?.options?.middleScroll && !song.disableMiddleScroll) st.x = 0.5;
              st.moved = true;
              const targetX = Math.max(0, Math.min(1, Number.isFinite(Number(ev.posX)) ? Number(ev.posX) : 0.5));
              const dur = ev.posEase === 'instant' ? 0 : Math.max(0, Number(ev.posSpeed) || 0);
              const t = dur <= 0 ? 1 : evalPreviewEase(ev.posEase || 'expoOut', Math.min(1, elapsedSec / dur));
              st.x += (targetX - st.x) * t;
            }
            if (ev.editOpacity) {
              const targetOp = Math.max(0, Math.min(1, Number.isFinite(Number(ev.opacity)) ? Number(ev.opacity) : 1));
              const dur = ev.opacityEase === 'instant' ? 0 : Math.max(0, Number(ev.opacitySpeed) || 0);
              const t = dur <= 0 ? 1 : evalPreviewEase(ev.opacityEase || 'linear', Math.min(1, elapsedSec / dur));
              st.opacity += (targetOp - st.opacity) * t;
            }
          }
        }
      }
      // Restore pre-camera stage item positions before taking the full stage snapshot
      preCamSavedPositions.forEach(p => {
        p.item.x = p.x;
        p.item.y = p.y;
      });
      } catch (preCamErr) {
        preCamSavedPositions.forEach(p => {
          p.item.x = p.x;
          p.item.y = p.y;
        });
        throw preCamErr;
      }

      // Snapshot stage items so Stage Events & Shaders preview cleanly without overwriting saved data
      const stageItems = Array.isArray(song?.customStage?.items) ? song.customStage.items : [];
      const stageGroups = Array.isArray(song?.customStage?.groups) ? song.customStage.groups : [];
      const savedStageSnapshots = stageItems.map(it => ({
        item: it,
        x: it.x,
        y: it.y,
        opacity: it.opacity,
        blend: it.blend,
        shader: it.shader ? JSON.parse(JSON.stringify(it.shader)) : undefined,
        fillColor: it.fillColor,
        runtimeColorTint: it.runtimeColorTint,
        defaultAnimation: it.defaultAnimation,
        looping: it.looping,
        _startedAt: it._startedAt,
        _resetAnimOnEnd: it._resetAnimOnEnd,
        _prevAnimation: it._prevAnimation
      }));

      const prevAppScreen = typeof AppState !== 'undefined' ? AppState.screen : 'editor';
      const prevGameCamX = typeof GameState !== 'undefined' ? GameState.camX : 640;
      const prevGameCamY = typeof GameState !== 'undefined' ? GameState.camY : 360;
      const prevGameZoom = typeof GameState !== 'undefined' ? GameState.cameraZoom : 1;
      if (typeof AppState !== 'undefined') AppState.screen = 'game';
      if (typeof GameState !== 'undefined') {
        GameState.camX = camX;
        GameState.camY = camY;
        GameState.cameraZoom = camZoom;
      }

      try {
        // Keep looping XML spritesheets animating when playing, and freeze on their exact current frame when paused
        if (!win._previewSpriteClocks) win._previewSpriteClocks = new WeakMap();
        stageItems.forEach(it => {
          if (!it || it.type !== 'spritesheet') return;
          let clk = win._previewSpriteClocks.get(it);
          const animKey = String(it.defaultAnimation || '');
          if (!clk) {
            clk = {
              elapsedSec: 0,
              lastWallSec: wallNowSec,
              lastAnim: animKey
            };
            win._previewSpriteClocks.set(it, clk);
          }

          if (clk.lastAnim !== animKey) {
            clk.elapsedSec = 0;
            clk.lastAnim = animKey;
          }

          if (isPlaying) {
            const dt = Math.max(0, Math.min(0.25, wallNowSec - clk.lastWallSec));
            clk.elapsedSec += dt;
          }
          clk.lastWallSec = wallNowSec;

          it._startedAt = wallNowSec - clk.elapsedSec;
        });

        // Evaluate Stage Video Background items (initial state + stage-event video triggers)
        const previewStageVideos = new Map();
        stageItems.forEach(it => {
          if (!it || it.type !== 'video' || !it.url) return;
          const startAtMs = Number.isFinite(Number(it.startTime)) ? Number(it.startTime) * 1000 : 0;
          previewStageVideos.set(it.id, {
            item: it,
            url: typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(it.url) : it.url,
            looping: Boolean(it.looping),
            playAudio: Boolean(it.playAudio),
            playing: it.playByDefault !== false,
            anchorTimelineMs: startAtMs,
            videoStartOffsetSec: 0
          });
        });

        for (const ev of events) {
          if (!ev || ev.type !== 'stage-event' || !ev.stageItemId) continue;
          const evMs = Number(ev.time);
          const targetGroup = String(ev.stageItemId).startsWith('group:')
            ? stageGroups.find(g => `group:${g.id}` === ev.stageItemId)
            : null;
          const targetIds = targetGroup && Array.isArray(targetGroup.itemIds)
            ? targetGroup.itemIds
            : [ev.stageItemId];

          targetIds.forEach(id => {
            const st = previewStageVideos.get(id);
            if (!st) return;
            if (ev.videoToggleLoop) st.looping = !st.looping;
            if (ev.videoToggleAudio) st.playAudio = !st.playAudio;
            if (ev.videoSetTime) {
              st.videoStartOffsetSec = Math.max(0, parseFloat(ev.videoTime) || 0);
              st.anchorTimelineMs = evMs;
              st.playing = true;
            } else if (ev.videoRestart) {
              st.videoStartOffsetSec = 0;
              st.anchorTimelineMs = evMs;
              st.playing = true;
            }
          });
        }

        if (!win._stagePreviewVideos) win._stagePreviewVideos = new Map();
        const activeStageVideoKeys = new Set();

        previewStageVideos.forEach((st, id) => {
          const cacheKey = `${id}|${st.url}`;
          activeStageVideoKeys.add(cacheKey);
          let vid = win._stagePreviewVideos.get(cacheKey);
          if (!vid) {
            vid = document.createElement('video');
            vid.preload = 'auto';
            vid.playsInline = true;
            vid.muted = true;
            vid.src = st.url;
            vid.addEventListener('loadedmetadata', () => {
              try { vid.currentTime = st.videoStartOffsetSec; } catch (_) {}
            }, { once: true });
            vid.load();
            win._stagePreviewVideos.set(cacheKey, vid);
          }

          vid.loop = st.looping;
          const masterVol = typeof AppState !== 'undefined' && Number.isFinite(Number(AppState.options?.volume))
            ? Number(AppState.options.volume)
            : 1;
          const shouldBePlaying = isPlaying && st.playing && curMs >= st.anchorTimelineMs;
          vid.muted = !st.playAudio || !shouldBePlaying;
          vid.volume = Math.max(0, Math.min(1, masterVol));

          const elapsedSec = Math.max(0, (curMs - st.anchorTimelineMs) / 1000);
          const rawTargetSec = st.videoStartOffsetSec + elapsedSec;
          const vidDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
          const targetTimeSec = vidDur > 0
            ? (st.looping ? (rawTargetSec % vidDur) : Math.min(vidDur - 0.01, rawTargetSec))
            : rawTargetSec;
          const finished = !st.looping && vidDur > 0 && rawTargetSec >= vidDur;

          if (vid.readyState >= 1 && !finished) {
            const drift = Math.abs((vid.currentTime || 0) - targetTimeSec);
            if ((!shouldBePlaying && drift > 0.02) || (shouldBePlaying && drift > 0.35)) {
              try { vid.currentTime = Math.max(0, targetTimeSec); } catch (_) {}
            }
          }

          if (shouldBePlaying && !finished) {
            if (vid.paused && vid.readyState >= 1) vid.play().catch(() => {});
          } else if (!vid.paused) {
            vid.pause();
          }

          st.item._previewVideoEl = vid;
        });

        win._stagePreviewVideos.forEach((vid, key) => {
          if (!activeStageVideoKeys.has(key) && !vid.paused) {
            try { vid.pause(); } catch (_) {}
          }
        });

        for (const ev of events) {
          const elapsedSec = Math.max(0, (curMs - Number(ev.time)) / 1000);
                    if (ev.type === 'element-flash' && (ev.stageItemId || (ev.flashMultiEnabled && Array.isArray(ev.flashTargetIds)))) {
            let targets = [];
            if (ev.flashMultiEnabled && Array.isArray(ev.flashTargetIds)) {
              const idSet = new Set(ev.flashTargetIds);
              targets = stageItems.filter(it => it && idSet.has(it.id));
            } else {
              const targetGroup = String(ev.stageItemId).startsWith('group:')
                ? stageGroups.find(g => `group:${g.id}` === ev.stageItemId)
                : null;
              targets = targetGroup
                ? stageItems.filter(it => Array.isArray(targetGroup.itemIds) && targetGroup.itemIds.includes(it.id))
                : stageItems.filter(it => it && (it.id === ev.stageItemId || (ev.stageItemName && it.name === ev.stageItemName)));
            }

            let chosenColor = null;
            if (ev.flashColorEnabled) {
              if (ev.flashRandomColorEnabled && Array.isArray(ev.flashRandomColors) && ev.flashRandomColors.length > 0) {
                const seed = Math.abs(Math.floor(Number(ev.time) || 0) * 2654435761) >>> 0;
                chosenColor = ev.flashRandomColors[seed % ev.flashRandomColors.length];
              } else if (ev.flashColor) {
                chosenColor = ev.flashColor;
              }
            }

            const peakOp = Number.isFinite(Number(ev.flashOpacity)) ? Math.max(0, Math.min(1, Number(ev.flashOpacity))) : 1;
            const dur = ev.ease === 'instant' ? 0 : Math.max(0, Number(ev.duration) || 0);
            const t = dur <= 0 ? 1 : evalPreviewEase(ev.ease || 'linear', Math.min(1, elapsedSec / dur));
            const nextOp = peakOp * (1 - t);
            targets.forEach(item => {
              if (!item) return;
              item.opacity = nextOp;
              if (chosenColor) {
                if (item.type === 'shape') item.fillColor = chosenColor;
                else item.runtimeColorTint = chosenColor;
              }
            });
          } else if (ev.type === 'stage-event' && ev.stageItemId) {


          const elapsedSec = Math.max(0, (curMs - Number(ev.time)) / 1000);
          const targetGroup = String(ev.stageItemId).startsWith('group:')
            ? stageGroups.find(g => `group:${g.id}` === ev.stageItemId)
            : null;
          const targets = targetGroup
            ? stageItems.filter(it => Array.isArray(targetGroup.itemIds) && targetGroup.itemIds.includes(it.id))
            : stageItems.filter(it => it.id === ev.stageItemId);

          targets.forEach(item => {
            if (!item) return;
            if (ev.changeOpacity && Number.isFinite(Number(ev.opacity))) {
              const targetOp = Math.max(0, Math.min(1, Number(ev.opacity)));
              const dur = Math.max(0, Number(ev.opacityTime) || 0);
              const t = dur <= 0 ? 1 : evalPreviewEase(ev.opacityEase || 'linear', Math.min(1, elapsedSec / dur));
              const curOp = Number.isFinite(Number(item.opacity)) ? Number(item.opacity) : 1;
              item.opacity = curOp + (targetOp - curOp) * t;
            }
            if (ev.changePosition) {
              const dur = Math.max(0, Number(ev.positionTime) || 0);
              const t = dur <= 0 ? 1 : evalPreviewEase(ev.positionEase || 'linear', Math.min(1, elapsedSec / dur));
              const curX = Number(item.x) || 0;
              const curY = Number(item.y) || 0;
              const rawX = Number(ev.newX);
              const rawY = Number(ev.newY);
              const destX = Number.isFinite(rawX) ? (ev.isOffset ? curX + rawX : rawX) : curX;
              const destY = Number.isFinite(rawY) ? (ev.isOffset ? curY + rawY : rawY) : curY;
              item.x = curX + (destX - curX) * t;
              item.y = curY + (destY - curY) * t;
            }
            if (ev.changeColor && ev.stageColor && typeof StageElementTweenController !== 'undefined') {
              const isShape = item.type === 'shape';
              const curHex = isShape ? (item.fillColor || '#ff2a85') : (item.runtimeColorTint || '#ffffff');
              const sRgb = StageElementTweenController.parseRgb(curHex, '#ffffff');
              const tRgb = StageElementTweenController.parseRgb(ev.stageColor, '#ffffff');
              const dur = Math.max(0, Number(ev.colorTime) || 0);
              const t = dur <= 0 ? 1 : evalPreviewEase(ev.colorEase || 'linear', Math.min(1, elapsedSec / dur));
              const hex = StageElementTweenController.rgbToHex([
                sRgb[0] + (tRgb[0] - sRgb[0]) * t,
                sRgb[1] + (tRgb[1] - sRgb[1]) * t,
                sRgb[2] + (tRgb[2] - sRgb[2]) * t
              ]);
              if (isShape) item.fillColor = hex;
              else item.runtimeColorTint = hex;
            }
            if (ev.stageAnimation && item.type === 'spritesheet') {
              if (ev.stageAnimResetOnEnd) {
                if (!item._resetAnimOnEnd) {
                  item._prevAnimation = item.defaultAnimation || Object.keys(item.animations || {})[0] || '';
                }
                item._resetAnimOnEnd = true;
              } else {
                delete item._prevAnimation;
                delete item._resetAnimOnEnd;
              }
              item.defaultAnimation = ev.stageAnimation;
              item._startedAt = liveAnimSec - elapsedSec;
              const evClk = win._previewSpriteClocks?.get(item);
              if (evClk) {
                evClk.elapsedSec = elapsedSec;
                evClk.lastAnim = String(ev.stageAnimation || '');
                evClk.lastStartedAt = item._startedAt;
              }
            }
          });
          } else if (ev.type === 'change-shader') {
            const dur = ev.ease === 'instant' ? 0 : Math.max(0, Number(ev.duration) || 0);
            const t = dur <= 0 ? 1 : evalPreviewEase(ev.ease || 'linear', Math.min(1, elapsedSec / dur));
            const shaderCapable = stageItems.filter(it => it && ['image', 'spritesheet', 'character'].includes(it.type));

            if (ev.revertAllShaders) {
              savedStageSnapshots.forEach(snap => {
                if (!snap.item) return;
                if (snap.blend === undefined) delete snap.item.blend;
                else snap.item.blend = snap.blend;
                if (!snap.shader) {
                  if (t >= 1) delete snap.item.shader;
                  else if (snap.item.shader) {
                    ['tintAlpha', 'bloomIntensity', 'rimIntensity', 'blur', 'hue', 'saturation', 'brightness', 'contrast'].forEach(k => {
                      if (Number.isFinite(Number(snap.item.shader[k]))) snap.item.shader[k] *= (1 - t);
                    });
                  }
                } else {
                  snap.item.shader = JSON.parse(JSON.stringify(snap.shader));
                }
              });
              continue;
            }

            const targetIds = new Set(Array.isArray(ev.stageItemIds) ? ev.stageItemIds : []);
            if (typeof ev.stageItemId === 'string' && ev.stageItemId) {
              if (ev.stageItemId.startsWith('group:')) {
                const grp = stageGroups.find(g => `group:${g.id}` === ev.stageItemId);
                if (grp && Array.isArray(grp.itemIds)) grp.itemIds.forEach(id => targetIds.add(id));
              } else {
                targetIds.add(ev.stageItemId);
              }
            }
            const targets = targetIds.has('__all__')
              ? shaderCapable
              : targetIds.has('__all_chars__')
                ? shaderCapable.filter(it => it.type === 'character')
                : targetIds.has('__all_props__')
                  ? shaderCapable.filter(it => it.type !== 'character')
                  : shaderCapable.filter(it => targetIds.has(it.id));

            targets.forEach(item => {
              if (ev.changeBlend && typeof ev.blend === 'string' && ev.blend) {
                item.blend = ev.blend;
              }
              const defaults = typeof getDefaultStageItemShader === 'function' ? getDefaultStageItemShader() : {};
              if (!item.shader || typeof item.shader !== 'object') item.shader = { ...defaults };
              const fx = item.shader;
              const lerpN = (k, targetVal) => {
                const tv = Number(targetVal);
                if (!Number.isFinite(tv)) return;
                const sv = Number.isFinite(Number(fx[k])) ? Number(fx[k]) : 0;
                fx[k] = sv + (tv - sv) * t;
              };
              if (ev.changeColorFx) {
                lerpN('blur', ev.blur ?? 0);
                lerpN('hue', ev.hue ?? 0);
                lerpN('saturation', ev.saturation ?? 0);
                lerpN('brightness', ev.brightness ?? 0);
                lerpN('contrast', ev.contrast ?? 0);
              }
              if (ev.changeBloom) {
                fx.bloomEnabled = Boolean(ev.bloomEnabled);
                lerpN('bloomIntensity', fx.bloomEnabled ? (ev.bloomIntensity ?? 0.45) : 0);
                lerpN('bloomRadius', ev.bloomRadius ?? 16);
              }
              if (ev.changeTint) {
                const en = Boolean(ev.tintEnabled);
                if (en) fx.tintEnabled = true;
                lerpN('tintAlpha', en ? (Number(ev.tintAlpha) || 0.25) : 0);
                if (ev.tintColor) fx.tintColor = lerpHexColor(fx.tintColor || ev.tintColor, ev.tintColor, t);
                if (t >= 1 && !en) fx.tintEnabled = false;
              }
              if (ev.changeRim) {
                const en = Boolean(ev.rimEnabled);
                if (en) fx.rimEnabled = true;
                fx.ignoreBlack = ev.ignoreBlack !== false;
                lerpN('rimAngle', ev.rimAngle ?? -90);
                lerpN('rimDistance', ev.rimDistance ?? 4);
                lerpN('rimFeather', ev.rimFeather ?? 1.5);
                lerpN('rimIntensity', en ? (Number(ev.rimIntensity) ?? 0.75) : 0);
                if (ev.rimThreshold !== undefined) lerpN('rimThreshold', ev.rimThreshold);
                if (ev.rimColor) fx.rimColor = lerpHexColor(fx.rimColor || ev.rimColor, ev.rimColor, t);
                if (t >= 1 && !en) fx.rimEnabled = false;
              }
              if (ev.changeStatic) {
                const en = Boolean(ev.staticEnabled);
                if (en) fx.staticEnabled = true;
                lerpN('staticIntensity', en ? (Number(ev.staticIntensity) ?? 1.0) : 0);
                if (t >= 1 && !en) fx.staticEnabled = false;
              }
            });
          }
        }

        // Re-evaluate live character camera focus after stage-event position/scale updates using the pre-focus camera origin
        if (isV2Cam && activeFocusCharId && activeFocusOrigin) {
          const livePt = getCharacterCameraFocusPoint(song, activeFocusCharId);
          const focusElapsedSec = Math.max(0, (curMs - activeFocusTimeMs) / 1000);
          const spd = Math.max(0.1, (typeof getStageCamSpeed === 'function' ? getStageCamSpeed(song) : 4) * activeFocusSpeedMult);
          const t = Math.min(1, 1 - Math.exp(-spd * focusElapsedSec));
          const targetX = livePt.x + activeFocusOffset.x;
          const targetY = livePt.y + activeFocusOffset.y;
          camX = activeFocusOrigin.x + (targetX - activeFocusOrigin.x) * t;
          camY = activeFocusOrigin.y + (targetY - activeFocusOrigin.y) * t;
        }

        if (typeof GameState !== 'undefined') {
          GameState.camX = camX;
          GameState.camY = camY;
          GameState.cameraZoom = camZoom;
        }

        const stageScale = viewW / 1280;
        const safeNowSec = liveAnimSec;


        // 3. Render Stage & Characters (belowVideo -> Cover Slide -> aboveVideo -> Cover Slide)
        ctx.save();
        ctx.translate(viewW / 2, viewH / 2);
        ctx.scale(stageScale * camZoom, stageScale * camZoom);
        ctx.translate(-camX, -camY);
        let previewBurstStrength = 0;
        const activeBurstEvents = [];
        if (typeof NotesBurstEventController !== 'undefined') {
          for (const ev of events) {
            if (!ev || ev.type !== 'notes-burst') continue;
            const elapsedSec = (curMs - Number(ev.time)) / 1000;
            const dur = Number.isFinite(Number(ev.duration)) && Number(ev.duration) > 0 ? Number(ev.duration) : 0.8;
            if (elapsedSec < 0 || elapsedSec >= dur) continue;
            const progress = Math.max(0, Math.min(1, elapsedSec / dur));
            const eased = NotesBurstEventController.expoOut(progress);
            const strength = Math.max(0, 1 - progress);
            if (strength > previewBurstStrength) previewBurstStrength = strength;
            activeBurstEvents.push({ ev, eased, alpha: Math.max(0, 1 - eased) });
          }
        }

        if (previewBurstStrength > 0.002) {
          stageItems.forEach(it => {
            if (!it || it.type !== 'character') return;
            const base = it.shader || {};
            it.shader = {
              ...base,
              hue: (Number(base.hue) || 0) - 42 * previewBurstStrength,
              brightness: (Number(base.brightness) || 0) + 18 * previewBurstStrength,
              contrast: (Number(base.contrast) || 0) + 12 * previewBurstStrength
            };
          });
        }

        const prevHiddenAboveBurst = [];
        stageItems.forEach(it => {
          if (it && it.aboveNoteBurst && it.visible !== false) {
            prevHiddenAboveBurst.push(it);
            it.visible = false;
          }
        });
        renderSongStage(ctx, 1280, 720, song, bfPose, cpuPose, safeNowSec, previewLinePoses, previewAltIdle, 'belowVideo', true);
        prevHiddenAboveBurst.forEach(it => { it.visible = true; });

        if (activeBurstEvents.length > 0 && typeof NotesBurstEventController !== 'undefined') {
          for (const { ev, eased, alpha } of activeBurstEvents) {
            const sets = Number.isFinite(Number(ev.sets)) && Number(ev.sets) > 0 ? Math.round(Number(ev.sets)) : 9;
            const baseSeed = Math.abs(Math.floor(Number(ev.time) || 0) * 2654435761) >>> 0;
            const seededRand = (n, min, max) => {
              const h = Math.imul(baseSeed ^ (n * 374761393), 668265263) >>> 0;
              return min + (h % (max - min + 1));
            };
            const stageYOff = Number.isFinite(Number(song?.customStage?.notesBurstYOffset))
              ? Number(song.customStage.notesBurstYOffset)
              : 0;
            for (let i = 0; i < sets; i++) {
              const sizeBool = NotesBurstEventController.sizes[seededRand(i * 17 + 1, 0, NotesBurstEventController.sizes.length - 1)];
              for (let lane = 0; lane < 4; lane++) {
                const idx = i * 4 + lane;
                const sx = seededRand(idx * 31 + 2, -1000, 2000);
                const ey = seededRand(idx * 31 + 3, 400, 1000) + stageYOff;
                const eAng = seededRand(idx * 31 + 4, 100, 360);
                const cy = (1100 + stageYOff) + (ey - (1100 + stageYOff)) * eased;
                const rad = ((eAng * eased) * Math.PI) / 180;
                const dSize = 156 * sizeBool;
                ctx.save();
                ctx.translate(sx, cy);
                ctx.rotate(rad);
                if (typeof FunkinNoteSprites === 'undefined' || !FunkinNoteSprites.isEnabled() ||
                    !FunkinNoteSprites.drawNoteOrReceptor(ctx, 0, 0, dSize, lane, alpha, false, 'static', 0)) {
                  drawArrowShape(ctx, 0, 0, dSize, lane, LANE_COLORS[lane], '#0b0814', alpha);
                }
                ctx.restore();
              }
            }
          }
        }

        if (prevHiddenAboveBurst.length > 0) {
          const prevHiddenBelowBurst = [];
          stageItems.forEach(it => {
            if (it && !it.aboveNoteBurst && it.visible !== false) {
              prevHiddenBelowBurst.push(it);
              it.visible = false;
            }
          });
          renderSongStage(ctx, 1280, 720, song, bfPose, cpuPose, safeNowSec, previewLinePoses, previewAltIdle, 'belowVideo', true);
          prevHiddenBelowBurst.forEach(it => { it.visible = true; });
        }
        ctx.restore();

        if (previewBurstStrength > 0.002) {
          ctx.save();
          const grad = ctx.createLinearGradient(0, viewH, 0, viewH * 0.28);
          grad.addColorStop(0, `rgba(62, 62, 68, ${(0.88 * previewBurstStrength).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(34, 34, 38, ${(0.45 * previewBurstStrength).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, viewW, viewH);
          ctx.restore();
        }

        const drawPreviewCover = (cov) => {
          if (!cov || cov.progress <= 0.001) return;
          const p = cov.progress;
          const blur = cov.blur * stageScale;
          ctx.save();
          ctx.fillStyle = cov.color;
          if (cov.direction === 'left') {
            const w = viewW * p;
            ctx.fillRect(0, 0, w, viewH);
            if (blur > 0 && p < 1) {
              const g = ctx.createLinearGradient(w, 0, w + blur, 0);
              g.addColorStop(0, cov.color); g.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = g; ctx.fillRect(w, 0, blur, viewH);
            }
          } else if (cov.direction === 'right') {
            const w = viewW * p; const x = viewW - w;
            ctx.fillRect(x, 0, w, viewH);
            if (blur > 0 && p < 1) {
              const g = ctx.createLinearGradient(x - blur, 0, x, 0);
              g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, cov.color);
              ctx.fillStyle = g; ctx.fillRect(x - blur, 0, blur, viewH);
            }
          } else if (cov.direction === 'top') {
            const h = viewH * p;
            ctx.fillRect(0, 0, viewW, h);
            if (blur > 0 && p < 1) {
              const g = ctx.createLinearGradient(0, h, 0, h + blur);
              g.addColorStop(0, cov.color); g.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = g; ctx.fillRect(0, h, viewW, blur);
            }
          } else {
            const h = viewH * p; const y = viewH - h;
            ctx.fillRect(0, y, viewW, h);
            if (blur > 0 && p < 1) {
              const g = ctx.createLinearGradient(0, y - blur, 0, y);
              g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, cov.color);
              ctx.fillStyle = g; ctx.fillRect(0, y - blur, viewW, blur);
            }
          }
          ctx.restore();
        };

        if (activeCover && !activeCover.aboveVideoEvents) drawPreviewCover(activeCover);

        // Render active Play Video event (scrubbed & synced to timeline curMs)
        if (activeVideoEvent && activeVideoEvent.ev && activeVideoEvent.ev.videoUrl) {
          const vEv = activeVideoEvent.ev;
          const vUrl = typeof normalizeGitHubAudioUrl === 'function'
            ? normalizeGitHubAudioUrl(vEv.videoUrl)
            : vEv.videoUrl;
          if (!win._previewVideos) win._previewVideos = new Map();
          let vid = win._previewVideos.get(vUrl);
          if (!vid) {
            vid = document.createElement('video');
            vid.preload = 'auto';
            vid.playsInline = true;
            vid.muted = true;
            vid.src = vUrl;
            vid.addEventListener('loadedmetadata', () => {
              try { vid.currentTime = Math.max(0, Number(vEv.startTime) || 0); } catch (_) {}
            }, { once: true });
            vid.load();
            win._previewVideos.set(vUrl, vid);
          }

          vid.loop = Boolean(vEv.loop);
          const masterVol = typeof AppState !== 'undefined' && Number.isFinite(Number(AppState.options?.volume))
            ? Number(AppState.options.volume)
            : 1;
          vid.muted = Boolean(vEv.muteAudio) || !isPlaying;
          vid.volume = Math.max(0, Math.min(1, masterVol));

          const startOffsetSec = Math.max(0, Number(vEv.startTime) || 0);
          const rawTargetSec = startOffsetSec + activeVideoEvent.elapsedSec;
          const vidDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
          const targetTimeSec = vidDur > 0
            ? (vEv.loop ? (rawTargetSec % vidDur) : Math.min(vidDur - 0.01, rawTargetSec))
            : rawTargetSec;
          const videoFinished = !vEv.loop && vidDur > 0 && rawTargetSec >= vidDur;

          if (vid.readyState >= 1 && !videoFinished) {
            const drift = Math.abs((vid.currentTime || 0) - targetTimeSec);
            if ((!isPlaying && drift > 0.02) || (isPlaying && drift > 0.35)) {
              try { vid.currentTime = Math.max(0, targetTimeSec); } catch (_) {}
            }
          }

          if (isPlaying && !videoFinished) {
            if (vid.paused && vid.readyState >= 1) {
              vid.play().catch(() => {});
            }
          } else if (!vid.paused) {
            vid.pause();
          }

          if (!videoFinished && vid.readyState >= 1 && vid.videoWidth > 0 && vid.videoHeight > 0) {
            const fitBars = vEv.fitBetweenBlackBars !== false && blackBarsProgress > 0.001;
            const barOffset = fitBars ? (viewH * (blackBarsPct / 100) * blackBarsProgress) : 0;
            const destX = 0;
            const destY = barOffset;
            const destW = viewW;
            const destH = Math.max(1, viewH - barOffset * 2);
            const fitMode = vEv.fit || 'cover';

            ctx.save();
            ctx.beginPath();
            ctx.rect(destX, destY, destW, destH);
            ctx.clip();

            if (fitMode === 'stretch') {
              ctx.drawImage(vid, destX, destY, destW, destH);
            } else {
              const vRatio = vid.videoWidth / vid.videoHeight;
              const dRatio = destW / destH;
              let drawW = destW;
              let drawH = destH;
              if ((fitMode === 'cover' && vRatio > dRatio) || (fitMode === 'contain' && vRatio < dRatio)) {
                drawW = destH * vRatio;
              } else {
                drawH = destW / vRatio;
              }
              const drawX = destX + (destW - drawW) / 2;
              const drawY = destY + (destH - drawH) / 2;
              ctx.drawImage(vid, drawX, drawY, drawW, drawH);
            }
            ctx.restore();
          }
        } else if (win._previewVideos) {
          win._previewVideos.forEach(v => {
            if (!v.paused) v.pause();
          });
        }

        ctx.save();
        ctx.translate(viewW / 2, viewH / 2);
        ctx.scale(stageScale * camZoom, stageScale * camZoom);
        ctx.translate(-camX, -camY);
        renderSongStage(ctx, 1280, 720, song, bfPose, cpuPose, safeNowSec, previewLinePoses, previewAltIdle, 'aboveVideo', true);
        ctx.restore();

        if (activeCover && activeCover.aboveVideoEvents) drawPreviewCover(activeCover);

        // 4. Render Blackout, Camera Flash, Top Bar -> Above-Top-Bar Items -> Bottom Bar
        if (blackoutAlpha > 0.001) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, blackoutAlpha));
          ctx.fillStyle = blackoutColor;
          ctx.fillRect(0, 0, viewW, viewH);
          ctx.restore();
        }
        if (flashAlpha > 0.001) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, flashAlpha));
          ctx.fillStyle = flashColor;
          ctx.fillRect(0, 0, viewW, viewH);
          ctx.restore();
        }

        const barH = blackBarsProgress > 0.001 ? (viewH * (blackBarsPct / 100) * blackBarsProgress) : 0;
        if (barH > 0) {
          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, viewW, Math.ceil(barH));
          ctx.restore();
        }

        // Draw "Above Top Black Bar (Below Bottom Bar)" items between the top and bottom bars
        ctx.save();
        ctx.translate(viewW / 2, viewH / 2);
        ctx.scale(stageScale * camZoom, stageScale * camZoom);
        ctx.translate(-camX, -camY);
        renderSongStage(ctx, 1280, 720, song, bfPose, cpuPose, safeNowSec, previewLinePoses, previewAltIdle, 'aboveTopBar', true);
        ctx.restore();

        if (barH > 0) {
          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, Math.floor(viewH - barH), viewW, Math.ceil(barH) + 2);
          ctx.restore();
        }

        const hasLensWarp = typeof MirrorRepeatLensPass !== 'undefined' &&
          AppState?.options?.shadersEnabled !== false &&
          (Math.abs(mirrorZoom - 1) > 0.001 || Math.abs(mirrorAngle) > 0.01);
        if (hasLensWarp && mirrorIncludeGame) {
          MirrorRepeatLensPass.applyToRegion(ctx, 0, 0, viewW, viewH, mirrorZoom, mirrorAngle);
        }

        const downscroll = Boolean(AppState?.options?.downscroll);
        if (activeSubtitle && activeSubtitle.text && activeSubtitle.alpha > 0.01) {
          const sf = viewH / 720;
          const fSize = Math.max(8, activeSubtitle.fontSize * sf);
          ctx.save();
          ctx.globalAlpha = activeSubtitle.alpha;
          ctx.font = `bold ${fSize}px "VCR OSD Mono", "JetBrains Mono", monospace`;
          const textW = ctx.measureText(activeSubtitle.text).width;
          const pad = 8 * sf;
          const ySub = downscroll ? 175 * sf : (viewH - 175 * sf - fSize);
          ctx.fillStyle = 'rgba(0,0,0,0.68)';
          ctx.fillRect(viewW / 2 - textW / 2 - pad, ySub - pad * 0.5, textW + pad * 2, fSize + pad);
          ctx.fillStyle = activeSubtitle.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(activeSubtitle.text, viewW / 2, ySub);
          ctx.restore();
        }
        if (false && hudAlpha > 0.001) {
          ctx.save();
          ctx.globalAlpha = hudAlpha;
          const receptorY = downscroll ? viewH - 120 * (viewH / 720) : 110 * (viewH / 720);
          const scrollDir = downscroll ? -1 : 1;
          const pxPerMs = 0.48 * (AppState?.options?.scrollSpeed || 2.5) * (viewH / 720);
          const strumScale = AppState?.options?.strumScale ?? 1.0;
          const laneGap = Math.min(114, viewW * 0.112) * strumScale;
          const arrowSize = laneGap * 0.90;
          const middleScroll = Boolean(AppState?.options?.middleScroll && !song.disableMiddleScroll);
          const midStyle = middleScroll ? (AppState?.options?.middleScrollStyle || 'psych') : 'off';
          const hideOpponent = middleScroll && Boolean(AppState?.options?.hideMiddleOpponent);
          const useFunkinNotes = typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled();

          const getLineMode = (line) => {
            const st = strumState.get(line.id);
            if (!middleScroll || hideOpponent || isPlayerStrumLine(line) || (st && st.moved)) return 'none';
            return midStyle;
          };

          const getLaneX = (line, lane) => {
            const mode = getLineMode(line);
            const st = strumState.get(line.id);
            const effX = (st && st.moved) ? st.x : getStrumLineX(line, middleScroll, isPlayerStrumLine(line) ? 0.76 : 0.24);
            if (mode === 'psych') {
              const sideMargin = laneGap * 0.85;
              return lane < 2
                ? viewW * 0.5 + (lane - 3.5) * laneGap - sideMargin
                : viewW * 0.5 + (lane + 0.5) * laneGap + sideMargin;
            }
            if (mode === 'vslice') {
              const miniGap = laneGap * 0.46;
              const hbLeftEdge = (viewW - Math.min(520, viewW * 0.56)) / 2;
              const maxRightEdge = Math.max(miniGap * 4.4, hbLeftEdge - 28 * (viewW / 1280));
              const miniCenterX = Math.min(viewW * 0.14, maxRightEdge - miniGap * 2);
              return Math.max(miniGap * 2.2, miniCenterX) + (lane - 1.5) * miniGap;
            }
            return viewW * effX + (lane - 1.5) * laneGap;
          };

          const notes = Array.isArray(song?.notes) ? song.notes : [];
          const mainOppLine = lines.find(l => l && l.id === 'opponent') || null;
          const mainPlyLine = lines.find(l => l && l.id === 'player') || null;

          lines.forEach(line => {
            if (!line || line.visible === false) return;
            const isPly = isPlayerStrumLine(line);
            if (hideOpponent && !isPly) return;
            const st = strumState.get(line.id);
            const lineOp = st ? st.opacity : 1;
            if (lineOp <= 0.001) return;
            const mode = getLineMode(line);
            const recSize = mode === 'vslice' ? arrowSize * 0.48 : arrowSize;
            const recY = mode === 'vslice'
              ? (downscroll ? Math.round(90 * (viewH / 720)) : viewH - Math.round(90 * (viewH / 720)))
              : receptorY;

            for (let lane = 0; lane < 4; lane++) {
              const cx = getLaneX(line, lane);
              const activeHitNote = notes.find(n => {
                if (!n || n.lane !== lane || n.type === 'no-animation') return false;
                const nLine = getNoteStrumLine(n, song);
                const matches = (nLine && nLine.id === line.id) ||
                  (!nLine && ((n.side === 0 && line.id === 'opponent') || (n.side === 1 && line.id === 'player'))) ||
                  (line.id === 'opponent' && nLine && nLine.attachment === 'opponent');
                if (!matches) return false;
                const endT = n.time + Math.max(160, Number(n.sustain) || 0);
                return curMs >= n.time && curMs <= endT;
              });
              const confirming = Boolean(activeHitNote);
              const animElapsed = confirming ? Math.max(0, (curMs - activeHitNote.time) / 1000) : 0;
              const baseAlpha = isPly
                ? (useFunkinNotes ? 1.0 : 0.95)
                : mode === 'psych' ? 0.3 : mode === 'vslice' ? (confirming ? 0.95 : 0.8) : mode === 'wslice' ? 0.22 : 0.85;
              const alpha = baseAlpha * lineOp;
              if (alpha > 0.001) {
                drawGameplayNote(ctx, cx, recY, recSize, lane,
                  confirming ? LANE_COLORS[lane] : 'rgba(20, 16, 38, 0.75)',
                  confirming ? '#ffffff' : 'rgba(255,255,255,0.6)',
                  alpha, true, confirming ? 'confirm' : 'static', animElapsed);
              }
            }
          });

          for (const n of notes) {
            const line = getNoteStrumLine(n, song);
            const sharesMainOpp = Boolean(line && line.id !== 'opponent' && line.attachment === 'opponent' && mainOppLine && mainOppLine.visible !== false);
            const sharesMainPly = Boolean(line && line.id !== 'player' && (line.attachment === 'player' || line.appearOnMainPlayer || line.mirrorToMainPlayer) && mainPlyLine && mainPlyLine.visible !== false);
            const renderLine = sharesMainPly ? mainPlyLine : (sharesMainOpp ? mainOppLine : line);
            if (!renderLine || (!sharesMainPly && !sharesMainOpp && renderLine.visible === false)) continue;
            const isPly = isPlayerNote(n, song);
            if (hideOpponent && !isPly) continue;
            const mode = getLineMode(renderLine);
            if (mode === 'vslice') continue;
            const st = strumState.get(renderLine.id);
            const lineOp = st ? st.opacity : 1;
            if (lineOp <= 0.001) continue;

            const isHit = curMs >= n.time;
            if (isHit && (!n.sustain || curMs > n.time + n.sustain)) continue;

            const baseX = getLaneX(renderLine, n.lane);
            const yPos = receptorY + (n.time - curMs) * pxPerMs * scrollDir;
            const modeAlpha = mode === 'psych' ? 0.3 : mode === 'wslice' ? 0.22 : 1;

            if (n.sustain > 0) {
              const tailStartMs = isHit ? curMs : n.time;
              const tailEndMs = n.time + n.sustain;
              if (tailEndMs > tailStartMs) {
                const yStart = isHit ? receptorY : receptorY + (tailStartMs - curMs) * pxPerMs * scrollDir;
                const yEnd = receptorY + (tailEndMs - curMs) * pxPerMs * scrollDir;
                if (Math.max(yStart, yEnd) >= -200 && Math.min(yStart, yEnd) <= viewH + 200) {
                  const holdAlpha = modeAlpha * lineOp;
                  if (!useFunkinNotes || !FunkinNoteSprites.drawHoldTrail(ctx, baseX, yStart, yEnd, arrowSize, n.lane, holdAlpha, downscroll)) {
                    ctx.save();
                    ctx.globalAlpha = holdAlpha * 0.85;
                    ctx.strokeStyle = LANE_COLORS[n.lane];
                    ctx.lineWidth = arrowSize * 0.36;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(baseX, yStart);
                    ctx.lineTo(baseX, yEnd);
                    ctx.stroke();
                    ctx.restore();
                  }
                }
              }
            }

            if (!isHit && yPos >= -200 && yPos <= viewH + 200) {
              drawGameplayNote(ctx, baseX, yPos, arrowSize, n.lane, LANE_COLORS[n.lane], '#0b0814', modeAlpha * lineOp);
            }
          }

          const optHbOp = Math.max(0, Math.min(100, Number(AppState?.options?.healthBarOpacity ?? 100))) / 100;
          const finalHbOp = optHbOp * hbOpacity;
          if (finalHbOp > 0.001 && typeof drawHealthBar === 'function') {
            const hudScale = Math.max(0.45, viewW / 1280);
            const hbWidth = Math.min(520 * hudScale, viewW * 0.56);
            const hbHeight = Math.max(6, Math.round(18 * hudScale));
            const hbX = (viewW - hbWidth) / 2;
            const hbY = downscroll ? Math.round(36 * hudScale) : viewH - Math.round(58 * hudScale);

            const prevOverrides = typeof GameState !== 'undefined' ? GameState.runtimeIconOverrides : null;
            if (typeof GameState !== 'undefined') GameState.runtimeIconOverrides = iconOverrides;
            try {
              ctx.save();
              ctx.globalAlpha *= finalHbOp;
              drawHealthBar(ctx, song, {
                x: hbX, y: hbY, width: hbWidth, height: hbHeight, hudScale,
                health: 50, iconPulse: hudScale,
                opponentLosing: false, playerLosing: false, opacity: 1
              });
              ctx.restore();
            } finally {
              if (typeof GameState !== 'undefined') GameState.runtimeIconOverrides = prevOverrides;
            }
          }

          ctx.restore();
        }

        if (pixelateBlackProgress > 0.001 && typeof PixelateToBlackController !== 'undefined') {
          PixelateToBlackController.progress = pixelateBlackProgress;
          PixelateToBlackController.durationSec = 0;
          PixelateToBlackController.targetProgress = pixelateBlackProgress;
          PixelateToBlackController.draw(ctx, 0, 0, viewW, viewH, true);
        }

        if (hasLensWarp && mirrorIncludeHud) {
          MirrorRepeatLensPass.applyToRegion(ctx, 0, 0, viewW, viewH, mirrorZoom, mirrorAngle);
        }
      } finally {
        if (typeof AppState !== 'undefined') AppState.screen = prevAppScreen;
        if (typeof GameState !== 'undefined') {
          GameState.camX = prevGameCamX;
          GameState.camY = prevGameCamY;
          GameState.cameraZoom = prevGameZoom;
        }
        // Restore original stage item values so preview scrubbing never mutates saved stage data
        savedStageSnapshots.forEach(snap => {
          snap.item.x = snap.x;
          snap.item.y = snap.y;
          snap.item.opacity = snap.opacity;
          if (snap.blend === undefined) delete snap.item.blend;
          else snap.item.blend = snap.blend;
          if (snap.shader === undefined) delete snap.item.shader;
          else snap.item.shader = snap.shader;
          if (snap.fillColor === undefined) delete snap.item.fillColor;
          else snap.item.fillColor = snap.fillColor;
          if (snap.runtimeColorTint === undefined) delete snap.item.runtimeColorTint;
          else snap.item.runtimeColorTint = snap.runtimeColorTint;
          if (snap.defaultAnimation === undefined) delete snap.item.defaultAnimation;
          else snap.item.defaultAnimation = snap.defaultAnimation;
          if (snap.looping === undefined) delete snap.item.looping;
          else snap.item.looping = snap.looping;
          if (snap._startedAt === undefined) delete snap.item._startedAt;
          else snap.item._startedAt = snap._startedAt;
          if (snap._resetAnimOnEnd === undefined) delete snap.item._resetAnimOnEnd;
          else snap.item._resetAnimOnEnd = snap._resetAnimOnEnd;
          if (snap._prevAnimation === undefined) delete snap.item._prevAnimation;
          else snap.item._prevAnimation = snap._prevAnimation;
          delete snap.item._previewVideoEl;
        });
      }
      if (win.camInfoEl) {
        win.camInfoEl.textContent = `ZOOM: ${camZoom.toFixed(2)}× · CAM: (${Math.round(camX)}, ${Math.round(camY)})`;
      } else {
        win.footer.textContent = `ZOOM: ${camZoom.toFixed(2)}× · CAM: (${Math.round(camX)}, ${Math.round(camY)})`;
      }
      if (win.playPauseBtn) {
        win.playPauseBtn.textContent = isPlaying ? '⏸' : '▶';
      }
      if (win.scrubInput) {
        const minSec = -(introMs / 1000);
        const maxSec = (baseDurMs + endingMs) / 1000;
        const curSec = curMs / 1000;
        win.scrubInput.min = String(minSec);
        win.scrubInput.max = String(Math.max(minSec + 0.1, maxSec));
        if (document.activeElement !== win.scrubInput) {
          win.scrubInput.value = String(Math.max(minSec, Math.min(maxSec, curSec)));
        }
      }
      if (win.timeReadout) {
        const curSec = curMs / 1000;
        const absSec = Math.abs(curSec);
        const mins = Math.floor(absSec / 60);
        const secs = (absSec % 60).toFixed(1).padStart(4, '0');
        win.timeReadout.textContent = `${curSec < 0 ? '-' : ''}${mins}:${secs}`;
      }
      }
          EditorState.stageEventStrip = null;

    function toggleStageEditorEventStrip(forceOpen = null) {
      if (!EditorState.stageEventStrip) {
        const host = document.getElementById('screen-editor') || document.body;
        const el = document.createElement('div');
        el.className = 'hidden fixed z-[94] flex-col rounded-2xl bg-[#120e24]/95 border-2 border-amber-400/80 shadow-2xl overflow-hidden backdrop-blur-sm select-none';
        el.style.cssText = 'left: 14px; top: 72px; width: 96px; height: 390px; min-height: 220px; resize: vertical;';
        const savedStrip = readPreviewWindowsLayout().stageEvents;
        if (savedStrip) {
          applySavedBoxGeometry(el, savedStrip, { x: 14, y: 72, w: 96, h: 390, minW: 80, minH: 220 });
        }

        const header = document.createElement('div');
        header.className = 'flex items-center justify-between gap-1 px-2 py-1 bg-[#1b1536] border-b border-amber-500/40 cursor-grab';
        const titleEl = document.createElement('span');
        titleEl.className = 'text-[10px] font-display text-amber-300 truncate';
        titleEl.textContent = 'EVENTS';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'px-1 py-0.2 rounded bg-slate-800 hover:bg-rose-600 text-white text-[9px] font-bold';
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', e => {
          e.stopPropagation();
          EditorState.stageEventStrip.open = false;
          syncChartCharPreviewVisibility();
          savePreviewWindowsLayout();
        });
        header.append(titleEl, closeBtn);

        const canvasWrap = document.createElement('div');
        canvasWrap.className = 'relative flex-1 min-h-0 bg-[#090712]';
        const canvas = document.createElement('canvas');
        canvas.className = 'w-full h-full block cursor-pointer';
        canvasWrap.appendChild(canvas);

        const footer = document.createElement('div');
        footer.className = 'px-1.5 py-0.5 bg-[#141026] border-t border-slate-800 text-[9px] font-mono-code text-slate-300 text-center truncate';
        footer.textContent = 'SCROLL · CLICK';

        el.append(header, canvasWrap, footer);
        host.appendChild(el);

        // Drag window by header
        let dragState = null;
        header.addEventListener('mousedown', e => {
          if (e.target.closest('button')) return;
          e.preventDefault();
          header.style.cursor = 'grabbing';
          const rect = el.getBoundingClientRect();
          dragState = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
        });
        window.addEventListener('mousemove', e => {
          if (!dragState) return;
          el.style.left = `${Math.max(0, Math.min(window.innerWidth - 96, e.clientX - dragState.offsetX))}px`;
          el.style.top = `${Math.max(0, Math.min(window.innerHeight - 60, e.clientY - dragState.offsetY))}px`;
        });
        window.addEventListener('mouseup', () => {
          if (dragState) {
            dragState = null;
            header.style.cursor = 'grab';
          }
        });

        // Mouse wheel over the event strip scrubs the song timeline just like the Chart Editor
        canvas.addEventListener('wheel', e => {
          e.preventDefault();
          e.stopPropagation();
          const song = AppState.activeSong;
          if (!song || typeof MediaController === 'undefined') return;
          const beatMs = 60000 / (song.bpm || 120);
          const snapDiv = parseInt(document.getElementById('ed-snap')?.value, 10) || 16;
          const stepSec = (beatMs / (snapDiv / 4)) / 1000;
          const delta = e.deltaY > 0 ? stepSec * 2 : -stepSec * 2;
          const durSec = MediaController.getDurationSec() || song.duration || 60;
          const introSec = Math.max(0, Number(song.introDuration) || 0);
          const endingSec = Math.max(0, Number(song.endingDuration) || 0);
          const nextSec = Math.max(-introSec, Math.min(durSec + endingSec, MediaController.getCurrentTimeSec() + delta));
          MediaController.seek(nextSec);
          const mainScrubber = document.getElementById('ed-timeline-scrubber');
          if (mainScrubber) mainScrubber.value = nextSec;
        }, { passive: false });

        // Click to edit existing event or add new event at snapped timestamp
        canvas.addEventListener('mousedown', e => {
          if (e.button !== 0 && e.button !== 2) return;
          e.preventDefault();
          e.stopPropagation();
          const song = AppState.activeSong;
          if (!song || typeof MediaController === 'undefined') return;
          const rect = canvas.getBoundingClientRect();
          const py = (e.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
          const curMs = MediaController.getCurrentTimeSec() * 1000;
          const playheadY = canvas.height * 0.24;
          const pxPerMs = 0.24;

          let hitGroupTime = null;
          let bestDist = Infinity;
          (song.events || []).forEach(ev => {
            const ey = playheadY + (ev.time - curMs) * pxPerMs;
            const d = Math.abs(py - ey);
            if (d <= 14 && d < bestDist) {
              bestDist = d;
              hitGroupTime = ev.time;
            }
          });

          if (e.button === 2) {
            if (hitGroupTime !== null) {
              recordStudioHistory();
              song.events = song.events.filter(ev => Math.abs(ev.time - hitGroupTime) > 2);
              clearSelectedEditorEvents();
              if (activeEventEditTime !== null && Math.abs(activeEventEditTime - hitGroupTime) <= 2) {
                closeCodenameEventPopover();
              }
              scheduleStudioDraftSave();
              SoundEngine.playEditorSFX('noteDelete');
            }
            return;
          }

          if (hitGroupTime !== null) {
            openCodenameEventPopover(hitGroupTime, rect.right + 16, e.clientY);
            const pop = document.getElementById('codename-event-popover');
            if (pop) {
              pop.style.left = `${Math.min(window.innerWidth - 380, Math.round(rect.right + 12))}px`;
              clampCodenameEventPopoverPosition();
            }
            SoundEngine.playEditorSFX('scroll');
            return;
          }

          const beatMs = 60000 / (song.bpm || 120);
          const snapDiv = parseInt(document.getElementById('ed-snap')?.value, 10) || 16;
          const stepMs = beatMs / (snapDiv / 4);
          const rawMs = curMs + (py - playheadY) / pxPerMs;
          const snappedMs = snapEditorEventTime(rawMs, stepMs, song);
          openCodenameEventPopover(snappedMs, rect.right + 16, e.clientY);
          const pop = document.getElementById('codename-event-popover');
          if (pop) {
            pop.style.left = `${Math.min(window.innerWidth - 380, Math.round(rect.right + 12))}px`;
            clampCodenameEventPopoverPosition();
          }
          SoundEngine.playEditorSFX('notePlace');
        });

        canvas.addEventListener('contextmenu', e => e.preventDefault());

        const stripState = { open: false, el, canvas, canvasWrap };
        window.addEventListener('mouseup', () => savePreviewWindowsLayout());
        if (typeof ResizeObserver !== 'undefined') {
          const ro = new ResizeObserver(() => {
            if (stripState.open) savePreviewWindowsLayout();
          });
          ro.observe(el);
        }
        EditorState.stageEventStrip = stripState;
      }

      EditorState.stageEventStrip.open = typeof forceOpen === 'boolean'
        ? forceOpen
        : !EditorState.stageEventStrip.open;
      syncChartCharPreviewVisibility();
      savePreviewWindowsLayout();
    }

    function renderStageEditorEventStrip(song, curMs) {
      const strip = EditorState.stageEventStrip;
      if (!strip || !strip.open || !strip.canvas || !strip.canvasWrap) return;

      const w = strip.canvasWrap.clientWidth;
      const h = strip.canvasWrap.clientHeight;
      if (w <= 0 || h <= 0) return;
      if (strip.canvas.width !== w) strip.canvas.width = w;
      if (strip.canvas.height !== h) strip.canvas.height = h;

      const ctx = strip.canvas.getContext('2d');
      const playheadY = h * 0.24;
      const pxPerMs = 0.24;

      ctx.fillStyle = '#090712';
      ctx.fillRect(0, 0, w, h);

      // Beat & snap grid lines
      const beatMs = (60 / (song.bpm || 120)) * 1000;
      const snapDiv = parseInt(document.getElementById('ed-snap')?.value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);
      const minGridMs = -Math.max(0, (Number(song.introDuration) || 0) * 1000);
      const startMs = Math.max(minGridMs, curMs - playheadY / pxPerMs);
      const endMs = curMs + (h - playheadY) / pxPerMs;
      const firstStep = Math.floor(startMs / stepMs);
      const lastStep = Math.ceil(endMs / stepMs);

      for (let s = firstStep; s <= lastStep; s++) {
        const t = s * stepMs;
        const y = playheadY + (t - curMs) * pxPerMs;
        const isMeasure = Math.abs((t / beatMs) % 4) < 0.01;
        const isBeat = Math.abs((t / beatMs) % 1) < 0.01;
        ctx.strokeStyle = isMeasure
          ? 'rgba(0, 240, 255, 0.45)'
          : isBeat
            ? 'rgba(255, 255, 255, 0.18)'
            : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = isMeasure ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();

        if (isMeasure) {
          ctx.fillStyle = '#00f0ff';
          ctx.font = 'bold 9px "JetBrains Mono", monospace';
          ctx.fillText(`M${Math.round(t / (beatMs * 4)) + 1}`, 4, y - 3);
        }
      }

      const stageItemsForEvents = (song.customStage && Array.isArray(song.customStage.items) && song.customStage.items.length)
        ? song.customStage.items
        : createDefaultStageData(song).items;

      // Group stacked events and draw timing bars + icons
      const eventGroups = [];
      (song.events || []).forEach(chartEvent => {
        const existing = eventGroups.find(g => Math.abs(g.time - chartEvent.time) <= 2);
        if (existing) existing.events.push(chartEvent);
        else eventGroups.push({ time: chartEvent.time, events: [chartEvent] });
      });

      eventGroups.forEach(group => {
        const y = playheadY + (group.time - curMs) * pxPerMs;
        const allSegments = [];
        if (showEventTimingBars) {
          group.events.forEach(ev => {
            getTimedEventSegments(ev, song, stageItemsForEvents).forEach(seg => allSegments.push(seg));
          });
        }
        const maxDurationMs = allSegments.reduce((max, seg) => Math.max(max, seg.durationMs), 0);
        if (y + maxDurationMs * pxPerMs < -24 || y > h + 24) return;

        const count = group.events.length;
const iconSize = 15;
const pillW = Math.min(w - 8, count * (iconSize + 2) + 8);
const pillH = 20;
const centerX = w / 2;
const isEditingGroup = activeEventEditTime !== null && Math.abs(activeEventEditTime - group.time) <= 2;
ctx.save();
if (allSegments.length > 0) {
const lineStartY = y + pillH / 2;
const laneSpacing = allSegments.length > 1 ? Math.min(8, (w - 18) / (allSegments.length - 1)) : 0;
const firstLineX = centerX - ((allSegments.length - 1) * laneSpacing) / 2;
allSegments.forEach((seg, sIdx) => {
const lx = firstLineX + sIdx * laneSpacing;
const ly = Math.max(lineStartY, y + seg.durationMs * pxPerMs);
ctx.strokeStyle = seg.color;
ctx.lineWidth = 2.5;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(lx, lineStartY);
ctx.lineTo(lx, ly);
ctx.stroke();

const capHalf = allSegments.length > 1 ? 3 : 5;
ctx.beginPath();
ctx.moveTo(lx - capHalf, ly);
ctx.lineTo(lx + capHalf, ly);
ctx.stroke();
});
}
ctx.fillStyle = isEditingGroup ? 'rgba(180, 120, 20, 0.95)' : 'rgba(22, 20, 32, 0.92)';
ctx.strokeStyle = isEditingGroup ? '#00f0ff' : 'rgba(255, 230, 0, 0.7)';
ctx.lineWidth = isEditingGroup ? 2 : 1.5;
ctx.beginPath();
ctx.roundRect(centerX - pillW / 2, y - pillH / 2, pillW, pillH, 5);
ctx.fill();
ctx.stroke();
ctx.imageSmoothingEnabled = false;
const step = count > 1 ? Math.min(iconSize + 1, (pillW - iconSize - 4) / (count - 1)) : 0;
const startX = centerX - ((count - 1) * step + iconSize) / 2;
group.events.forEach((ev, idx) => {
const iconInfo = getEventDisplayIconSource(ev, song);
const iconImg = iconInfo.img;
const drawX = startX + idx * step;
const drawY = y - iconSize / 2;
if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
if (iconInfo.isSheet) {
const isGif = isGifHealthIcon(iconInfo.url);
const srcW = isGif ? Math.floor(iconImg.naturalWidth / 2) : iconImg.naturalHeight;
ctx.drawImage(iconImg, 0, 0, srcW, iconImg.naturalHeight, drawX, drawY, iconSize, iconSize);
} else {
ctx.drawImage(iconImg, drawX, drawY, iconSize, iconSize);
}
} else {
ctx.fillStyle = '#26ff6b';
ctx.fillRect(drawX + 2, drawY + 2, iconSize - 4, iconSize - 4);
}
});
ctx.restore();
});
// Yellow playhead line showing exact current preview timestamp
ctx.strokeStyle = '#ffe600';
ctx.lineWidth = 2.5;
ctx.beginPath();
ctx.moveTo(0, playheadY);
ctx.lineTo(w, playheadY);
ctx.stroke();
}
function syncChartCharPreviewVisibility() {      const shouldShow = AppState.screen === 'editor' && EditorState.activeTab === 'chart';
      const activeIds = shouldShow && AppState.activeSong
        ? new Set(getSongStrumLines(AppState.activeSong).map(l => l.id))
        : new Set();
      Object.entries(EditorState.charPreviewWindows || {}).forEach(([lineId, win]) => {
        if (!win || !win.el) return;
        const visible = shouldShow && win.open && activeIds.has(lineId);
        win.el.classList.toggle('hidden', !visible);
        win.el.classList.toggle('flex', visible);
      });

            const stageWin = EditorState.stagePreviewWindow;
      const allowStagePreview = AppState.screen === 'editor' && ['chart', 'stage', 'char'].includes(EditorState.activeTab);
      if (stageWin && stageWin.el) {
        const stageVisible = allowStagePreview && stageWin.open;
        stageWin.el.classList.toggle('hidden', !stageVisible);
        stageWin.el.classList.toggle('flex', stageVisible);
      }

      const evStrip = EditorState.stageEventStrip;
      const allowEvStrip = AppState.screen === 'editor' && EditorState.activeTab === 'stage';
      if (evStrip && evStrip.el) {
        const stripVisible = allowEvStrip && evStrip.open;
        evStrip.el.classList.toggle('hidden', !stripVisible);
        evStrip.el.classList.toggle('flex', stripVisible);
      }

      const stEvBtn = document.getElementById('btn-st-toggle-events');
      if (stEvBtn) {
        const isOpen = Boolean(evStrip && evStrip.open);
        stEvBtn.className = isOpen
          ? 'btn-fnf px-2.5 py-1 rounded-lg bg-amber-400 text-black font-bold text-[11px]'
          : 'btn-fnf px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-amber-400/70 text-[11px] font-bold text-amber-300 hover:bg-amber-950/50';
      }


      const stageBtn = document.getElementById('btn-ed-toggle-stage-preview');
      if (stageBtn) {
        const isOpen = Boolean(stageWin && stageWin.open);
        stageBtn.setAttribute('aria-pressed', String(isOpen));
        stageBtn.className = isOpen
          ? 'btn-fnf px-2.5 py-1 rounded-lg bg-[#ff2a85] text-white font-mono-code font-bold text-xs'
          : 'btn-fnf px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-pink-300 border border-pink-500/40 font-mono-code font-bold text-xs';
      }
    }

    function toggleChartCharPreviewWindow(lineId, lineIndex = 0) {
      if (!EditorState.charPreviewWindows) EditorState.charPreviewWindows = {};
      let win = EditorState.charPreviewWindows[lineId];
      if (!win) {
        win = createChartCharPreviewWindow(lineId, lineIndex);
        EditorState.charPreviewWindows[lineId] = win;
      }
      win.open = !win.open;
      syncChartCharPreviewVisibility();
      syncStrumLineControls();
      savePreviewWindowsLayout();
    }

    function createChartCharPreviewWindow(lineId, lineIndex = 0) {
      const host = document.getElementById('screen-editor') || document.body;
      const el = document.createElement('div');
      el.className = 'hidden fixed z-[95] flex-col rounded-2xl bg-[#120e24]/95 border-2 border-cyan-400/70 shadow-2xl overflow-hidden backdrop-blur-sm';
      const initX = Math.max(12, Math.min(window.innerWidth - 260, 24 + lineIndex * 34));
      const initY = Math.max(60, Math.min(window.innerHeight - 280, 110 + lineIndex * 30));
      el.style.cssText = `left: ${initX}px; top: ${initY}px; width: 240px; height: 260px; min-width: 180px; min-height: 200px; resize: both;`;
      const savedChar = readPreviewWindowsLayout().chars?.[lineId];
      if (savedChar) {
        applySavedBoxGeometry(el, savedChar, { x: initX, y: initY, w: 240, h: 260, minW: 180, minH: 200 });
      }

      const header = document.createElement('div');
      header.className = 'flex items-center justify-between gap-2 px-3 py-1.5 bg-[#1b1536] border-b border-slate-700 cursor-grab select-none';
      const titleEl = document.createElement('span');
      titleEl.className = 'text-[11px] font-display text-cyan-300 truncate';
      titleEl.textContent = `STRUM ${lineIndex + 1}`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-600 text-white text-[10px] font-bold';
      closeBtn.textContent = '✕';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const state = EditorState.charPreviewWindows[lineId];
        if (state) state.open = false;
        syncChartCharPreviewVisibility();
        syncStrumLineControls();
        savePreviewWindowsLayout();
      });
      header.append(titleEl, closeBtn);

      const canvasWrap = document.createElement('div');
      canvasWrap.className = 'relative flex-1 min-h-0 bg-[#090712]';
      const canvas = document.createElement('canvas');
      canvas.className = 'w-full h-full block';
      canvasWrap.appendChild(canvas);

      const footer = document.createElement('div');
      footer.className = 'px-2.5 py-1 bg-[#141026] border-t border-slate-800 text-[10px] font-mono-code text-amber-300 truncate text-center';
      footer.textContent = 'IDLE';

      el.append(header, canvasWrap, footer);
      host.appendChild(el);

      const winState = { open: false, el, titleEl, canvas, footer, x: initX, y: initY };
      let dragState = null;
      header.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        header.style.cursor = 'grabbing';
        const rect = el.getBoundingClientRect();
        dragState = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
      });
      window.addEventListener('mousemove', (e) => {
        if (!dragState) return;
        const nextX = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dragState.offsetX));
        const nextY = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragState.offsetY));
        winState.x = nextX;
        winState.y = nextY;
        el.style.left = `${nextX}px`;
        el.style.top = `${nextY}px`;
      });
      window.addEventListener('mouseup', () => {
        if (dragState) {
          dragState = null;
          header.style.cursor = 'grab';
          savePreviewWindowsLayout();
        }
      });

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
          if (winState.open) savePreviewWindowsLayout();
        });
        ro.observe(el);
      }

      return winState;
    }

    function getStrumLinePreviewStateAtTime(song, line, curMs, spriteSheet) {
      const events = Array.isArray(song?.events) ? song.events : [];
      let altIdleCount = 0;
      let latestPlayAnim = null;
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (!ev || ev.time > curMs || ev.lineId !== line.id) continue;
        if (ev.type === 'toggle-alt-idle') altIdleCount++;
        else if (ev.type === 'play-animation' && ev.animation) {
          if (!latestPlayAnim || ev.time >= latestPlayAnim.time) latestPlayAnim = ev;
        }
      }
      const altIdle = altIdleCount % 2 === 1;

      let latestNote = null;
      const notes = Array.isArray(song?.notes) ? song.notes : [];
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        if (!n || n.time > curMs || n.type === 'no-animation') continue;
        const noteLine = getNoteStrumLine(n, song);
        const matchesLine = (noteLine && noteLine.id === line.id) ||
          (!noteLine && ((n.side === 0 && line.id === 'opponent') || (n.side === 1 && line.id === 'player')));
        if (matchesLine) {
          if (
            !latestNote ||
            n.time > latestNote.time + 0.5 ||
            (Math.abs(n.time - latestNote.time) <= 0.5 && (Number(n.sustain) || 0) >= (Number(latestNote.sustain) || 0))
          ) {
            latestNote = n;
          }
        }
      }

      const resolveAnimFrameIndex = (animName, elapsedSec, isSingOrMiss) => {
        if (!spriteSheet) return null;
        const activeSheet = typeof resolveAnimationSourceSheet === 'function'
          ? resolveAnimationSourceSheet(spriteSheet, animName)
          : spriteSheet;
        const frames = activeSheet?.animations?.[animName];
        if (!Array.isArray(frames) || !frames.length) return { frames: null, frameIndex: 0, finished: false };
        const settings = (spriteSheet.animationSettings && spriteSheet.animationSettings[animName]) ||
          (activeSheet.animationSettings && activeSheet.animationSettings[animName]);
        const fps = Number.isFinite(settings?.fps) && settings.fps > 0
          ? settings.fps
          : (Number.isFinite(activeSheet.frameRate) ? Math.max(1, activeSheet.frameRate) : 24);
        const looped = settings && typeof settings.looped === 'boolean' ? settings.looped : !isSingOrMiss;
        const rawIdx = Math.max(0, Math.floor(elapsedSec * fps));
        const finished = !looped && rawIdx >= frames.length;
        const frameIndex = looped ? (rawIdx % frames.length) : Math.min(frames.length - 1, rawIdx);
        return { frames, frameIndex, looped, finished, durationSec: frames.length / fps };
      };

      const resolveLoopAnimState = (baseAnimName, baseInfo, elapsedSec) => {
        if (!spriteSheet || !baseInfo?.finished || typeof findLoopAnimationName !== 'function') return null;
        const loopAnimName = findLoopAnimationName(spriteSheet, baseAnimName);
        if (!loopAnimName) return null;
        const loopSheet = typeof resolveAnimationSourceSheet === 'function'
          ? resolveAnimationSourceSheet(spriteSheet, loopAnimName)
          : spriteSheet;
        const loopFrames = loopSheet?.animations?.[loopAnimName];
        if (!Array.isArray(loopFrames) || !loopFrames.length) return null;
        const loopSettings = (spriteSheet.animationSettings && spriteSheet.animationSettings[loopAnimName]) ||
          (loopSheet.animationSettings && loopSheet.animationSettings[loopAnimName]);
        const loopFps = Number.isFinite(loopSettings?.fps) && loopSettings.fps > 0
          ? loopSettings.fps
          : (Number.isFinite(loopSheet.frameRate) ? Math.max(1, loopSheet.frameRate) : 24);
        const loopElapsed = Math.max(0, elapsedSec - (baseInfo.durationSec || 0));
        const loopFrameIndex = ((Math.floor(loopElapsed * loopFps) % loopFrames.length) + loopFrames.length) % loopFrames.length;
        return { animName: loopAnimName, frameIndex: loopFrameIndex };
      };

      if (latestPlayAnim && (!latestNote || latestPlayAnim.time >= latestNote.time)) {
        const elapsedSec = Math.max(0, (curMs - latestPlayAnim.time) / 1000);
        const info = resolveAnimFrameIndex(latestPlayAnim.animation, elapsedSec, false);
        const endSec = Number(latestPlayAnim.endTime);
        const loopState = resolveLoopAnimState(latestPlayAnim.animation, info, elapsedSec);
        const timedOut = (info?.looped || Boolean(loopState)) && Number.isFinite(endSec) && endSec > 0 && elapsedSec >= endSec;
        const shouldRevertToIdle = latestPlayAnim.revertToIdle !== false;

        if (loopState && !timedOut) {
          return {
            pose: -1,
            linePose: { pose: -1, animation: loopState.animName, frameIndex: loopState.frameIndex },
            altIdle,
            label: `LOOP: ${loopState.animName}`
          };
        }

        if (!info?.finished && !timedOut || !shouldRevertToIdle) {
          const holdLastFrame = (info?.finished || timedOut) && !shouldRevertToIdle;
          const frameIndex = holdLastFrame && Array.isArray(info?.frames) && info.frames.length
            ? info.frames.length - 1
            : (info ? info.frameIndex : 0);
          return {
            pose: -1,
            linePose: { pose: -1, animation: latestPlayAnim.animation, frameIndex },
            altIdle,
            label: holdLastFrame ? `HOLD: ${latestPlayAnim.animation}` : `PLAY: ${latestPlayAnim.animation}`
          };
        }

        const endAnimName = typeof findEndAnimationName === 'function'
          ? findEndAnimationName(spriteSheet, latestPlayAnim.animation)
          : '';
        if (endAnimName) {
          const endStartSec = (info?.looped || Boolean(loopState)) && Number.isFinite(endSec) && endSec > 0
            ? endSec
            : (info?.durationSec || 0);
          const endElapsed = Math.max(0, elapsedSec - endStartSec);
          const endInfo = resolveAnimFrameIndex(endAnimName, endElapsed, true);
          if (endInfo && !endInfo.finished) {
            return {
              pose: -1,
              linePose: { pose: -1, animation: endAnimName, frameIndex: endInfo.frameIndex },
              altIdle,
              label: `END: ${endAnimName}`
            };
          }
        }
      }

      if (latestNote) {
        const isAlt = latestNote.type === 'alt-animation';
        const customSuffix = (typeof latestNote.type === 'string' && latestNote.type.startsWith('suffix:'))
          ? latestNote.type.slice('suffix:'.length)
          : '';
        const elapsedSec = Math.max(0, (curMs - latestNote.time) / 1000);
        const animName = spriteSheet ? getSpriteAnimationName(spriteSheet, latestNote.lane, isAlt, null, null, customSuffix) : '';
        const info = animName ? resolveAnimFrameIndex(animName, elapsedSec, true) : null;
        const animDurMs = (info && info.durationSec) ? info.durationSec * 1000 : 0;
        const stepMs = (60 / (song.bpm || 120)) * 250; // 1 step = 1/4 beat
        const parsedSingTime = spriteSheet ? Number(spriteSheet.singTime) : NaN;
        const singSteps = Number.isFinite(parsedSingTime) && parsedSingTime >= 0 ? parsedSingTime : 8;
        const singTimeMs = stepMs * singSteps;
        const baseDurMs = Math.max(animDurMs, Number(latestNote.sustain) || 0);
        const poseDurMs = baseDurMs + singTimeMs;
        if (curMs <= latestNote.time + poseDurMs) {
          const loopState = resolveLoopAnimState(animName, info, elapsedSec);
          const resolvedAnim = loopState ? loopState.animName : animName;
          const resolvedFrame = loopState ? loopState.frameIndex : (info ? info.frameIndex : 0);
          return {
            pose: latestNote.lane,
            linePose: {
              pose: latestNote.lane,
              alt: isAlt,
              ...(customSuffix ? { suffix: customSuffix } : {}),
              ...(resolvedAnim ? { animation: resolvedAnim } : {}),
              ...(info ? { frameIndex: resolvedFrame } : {})
            },
            altIdle,
            label: loopState
              ? `LOOP: ${resolvedAnim}`
              : `SING ${LANE_NAMES[latestNote.lane] || ''}${isAlt ? ' (ALT)' : ''}`
          };
        }

        const noteEndAnim = typeof findEndAnimationName === 'function'
          ? findEndAnimationName(spriteSheet, animName)
          : '';
        if (noteEndAnim) {
          const noteEndElapsed = Math.max(0, (curMs - (latestNote.time + poseDurMs)) / 1000);
          const noteEndInfo = resolveAnimFrameIndex(noteEndAnim, noteEndElapsed, true);
          if (noteEndInfo && !noteEndInfo.finished) {
            return {
              pose: -1,
              linePose: { pose: -1, animation: noteEndAnim, frameIndex: noteEndInfo.frameIndex },
              altIdle,
              label: `END: ${noteEndAnim}`
            };
          }
        }
      }

      const isPausedAtZeroHold = !MediaController.isPlaying && curMs <= 0 &&
        latestPlayAnim && latestPlayAnim.holdFirstFrameBefore && Number(latestPlayAnim.time) === 0;
      if ((!latestPlayAnim || isPausedAtZeroHold) && !latestNote && Array.isArray(song?.events)) {
        const lineId = typeof line === 'object' ? line?.id : line;
        const upcomingHoldStart = song.events
          .filter(ev => ev && ev.type === 'play-animation' && ev.holdFirstFrameBefore &&
            (ev.time > curMs || (!MediaController.isPlaying && curMs <= 0 && Number(ev.time) === 0)) &&
            ev.lineId === lineId && typeof ev.animation === 'string' && ev.animation)
          .sort((a, b) => a.time - b.time)[0];
        if (upcomingHoldStart) {
          return {
            pose: -1,
            linePose: { pose: -1, animation: upcomingHoldStart.animation, frameIndex: 0 },
            altIdle,
            label: `HOLD FIRST FRAME: ${upcomingHoldStart.animation}`
          };
        }
      }

      // console.log({
      //   lineId: line.id,
      //   curMs,
      //   sampleNote: notes[0],
      //   sampleNoteLine: notes[0] ? getNoteStrumLine(notes[0], song) : null,
      //   latestPlayAnim
      // });
      const dancePair = spriteSheet && typeof resolveDancePairNames === 'function'
        ? resolveDancePairNames(spriteSheet, altIdle)
        : null;
      if (dancePair) {
        const beatSec = 60 / (Number(song?.bpm) || 120);
        const beatIdx = Math.floor(Math.max(0, curMs / 1000) / beatSec);
        const chosenAnim = beatIdx % 2 === 1 ? dancePair.right : dancePair.left;
        const beatStartSec = Math.max(0, beatIdx * beatSec);
        return {
          pose: -1,
          linePose: { pose: -1, animation: chosenAnim, startedAt: beatStartSec },
          altIdle,
          label: `DANCE: ${chosenAnim}`
        };
      }

      return {
        pose: -1,
        linePose: null,
        altIdle,
        label: altIdle ? 'ALT IDLE' : 'IDLE'
      };
    }

    function renderOpenChartCharPreviewWindows(song, lines, curMs) {
      if (!EditorState.charPreviewWindows) return;
      lines.forEach((line, index) => {
        const win = EditorState.charPreviewWindows[line.id];
        if (!win || !win.open || !win.canvas) return;
        const role = line.id === 'opponent' ? 'OPPONENT' : line.id === 'player' ? 'PLAYER' : getStrumLineDisplayName(line, index).toUpperCase();
        win.titleEl.textContent = `STRUM ${index + 1} · ${role}`;

        const canvas = win.canvas;
        const w = canvas.parentElement.clientWidth;
        const h = canvas.parentElement.clientHeight;
        if (w <= 0 || h <= 0) return;
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);

        const spriteSheet = getCharacterSpriteSheet(song, line.id);
        const state = getStrumLinePreviewStateAtTime(song, line, curMs, spriteSheet);
        win.footer.textContent = state.label;

        const stageTransform = typeof getCharacterStageTransform === 'function'
          ? getCharacterStageTransform(line.id)
          : null;
        const itemScaleX = stageTransform?.scaleX || 1;
        const itemScaleY = stageTransform?.scaleY || 1;

        if (spriteSheet) {
          const idleAnimName = getSpriteAnimationName(spriteSheet, -1, false);
          const animName = state.linePose?.animation || getSpriteAnimationName(spriteSheet, state.pose, state.linePose?.alt ?? state.altIdle);
          const refSheet = typeof resolveAnimationSourceSheet === 'function'
            ? resolveAnimationSourceSheet(spriteSheet, idleAnimName || animName)
            : spriteSheet;
          const activeSheet = typeof resolveAnimationSourceSheet === 'function'
            ? resolveAnimationSourceSheet(spriteSheet, animName)
            : spriteSheet;

          const sx = Math.abs(itemScaleX * (Number.isFinite(activeSheet?.scaleX) ? activeSheet.scaleX : (spriteSheet.scaleX || 1)));
          const sy = Math.abs(itemScaleY * (Number.isFinite(activeSheet?.scaleY) ? activeSheet.scaleY : (spriteSheet.scaleY || 1)));

          let fw = 300;
          let fh = 400;
          let centerShiftX = 0;

          if (refSheet?.isTextureAtlas && refSheet?.atlasData && typeof getAnimateTimelineFrameBounds === 'function') {
            if (!refSheet._previewAtlasBounds) {
              const refFrames = refSheet.animations?.[idleAnimName] || Object.values(refSheet.animations || {})[0];
              const refFrameIdx = Array.isArray(refFrames) && Number.isFinite(refFrames[0]) ? refFrames[0] : 0;
              const b = getAnimateTimelineFrameBounds(refSheet.atlasData, refSheet.atlasData.mainTimeline, refFrameIdx);
              if (Number.isFinite(b.minX) && Number.isFinite(b.maxX) && Number.isFinite(b.minY) && Number.isFinite(b.maxY)) {
                refSheet._previewAtlasBounds = {
                  w: Math.max(80, b.maxX - b.minX),
                  h: Math.max(80, b.maxY - b.minY)
                };
              }
            }
            if (refSheet._previewAtlasBounds) {
              fw = refSheet._previewAtlasBounds.w;
              fh = refSheet._previewAtlasBounds.h;
            }
          } else {
            const refFrames = refSheet?.animations?.[idleAnimName] || activeSheet?.animations?.[animName];
            const sampleFrame = Array.isArray(refFrames) && refFrames[0] ? refFrames[0] : null;
            if (sampleFrame && typeof sampleFrame === 'object') {
              fw = Number.isFinite(sampleFrame.frameWidth) && sampleFrame.frameWidth > 0 ? sampleFrame.frameWidth : (sampleFrame.width || 300);
              fh = Number.isFinite(sampleFrame.frameHeight) && sampleFrame.frameHeight > 0 ? sampleFrame.frameHeight : (sampleFrame.height || 400);
            }
          }

          // Measure offset from idle so animations keep their relative X/Y movement while staying framed
          const idleSettings = (spriteSheet.animationSettings && spriteSheet.animationSettings[idleAnimName]) ||
            (refSheet?.animationSettings && refSheet.animationSettings[idleAnimName]);
          const usePsychOffsets = Boolean(spriteSheet.usePsychOffsets || refSheet?.usePsychOffsets);
          const baseOffX = Number.isFinite(refSheet?.offsetX) ? refSheet.offsetX : (spriteSheet.offsetX || 0);
          const baseOffY = Number.isFinite(refSheet?.offsetY) ? refSheet.offsetY : (spriteSheet.offsetY || 0);
          const rawIdleOffX = Number.isFinite(idleSettings?.offsetX) ? idleSettings.offsetX : baseOffX;
          const rawIdleOffY = Number.isFinite(idleSettings?.offsetY) ? idleSettings.offsetY : baseOffY;
          const idleOffX = usePsychOffsets ? -rawIdleOffX : rawIdleOffX;
          const idleOffY = usePsychOffsets ? -rawIdleOffY : rawIdleOffY;

          const effectiveW = Math.max(80, fw * sx);
          const effectiveH = Math.max(80, fh * sy);
          const fitScale = Math.min(1.6, Math.min((w * 0.78) / effectiveW, (h * 0.80) / effectiveH));

          // Anchor idle feet near the bottom (90% height) while allowing per-animation offsets to shift naturally
          const footY = h * 0.90 - idleOffY * fitScale;
          const centerX = w * 0.5 - idleOffX * fitScale + centerShiftX;
          const previewShader = stageTransform?.shader || null;

          ctx.save();
          ctx.translate(centerX, footY);
          ctx.scale(fitScale, fitScale);
          if (typeof drawCharacterSpriteAttachments === 'function') {
            drawCharacterSpriteAttachments(
              ctx, spriteSheet, 0, 0,
              itemScaleX, itemScaleY, 1,
              Math.max(0, curMs / 1000), line.id,
              previewShader, false
            );
          }
          drawSpriteSheetCharacter(
            ctx,
            spriteSheet,
            0,
            0,
            state.pose,
            itemScaleX,
            itemScaleY,
            1,
            Math.max(0, curMs / 1000),
            state.linePose,
            state.altIdle,
            false,
            line.id,
            previewShader
          );
          if (typeof drawCharacterSpriteAttachments === 'function') {
            drawCharacterSpriteAttachments(
              ctx, spriteSheet, 0, 0,
              itemScaleX, itemScaleY, 1,
              Math.max(0, curMs / 1000), line.id,
              previewShader, true
            );
          }

          // Draw Erect Spooky "Cover Character" (Cov Char) overlay if enabled on the stage
          const isErectLightningStage = Boolean(
            song?.customStage?.lightningEnabled && song?.customStage?.lightningMode === 'erect'
          );
          const covTargetKey = `cov-${line.id}`;
          const covSheet = isErectLightningStage
            ? (song?.customCharacters?.spriteSheets?.[covTargetKey] || spriteSheet?.coverSheet || null)
            : null;
          if (covSheet) {
            drawSpriteSheetCharacter(
              ctx,
              covSheet,
              0,
              0,
              state.pose,
              itemScaleX,
              itemScaleY,
              1,
              Math.max(0, curMs / 1000),
              state.linePose,
              state.altIdle,
              false,
              covTargetKey,
              previewShader
            );
          }
          ctx.restore();
        } else {
          const isPlayer = isPlayerStrumLine(line);
          const customList = song?.customCharacters
            ? ((song.customCharacters.lines && song.customCharacters.lines[line.id]) ||
              (line.id === 'player' ? song.customCharacters.player : line.id === 'opponent' ? song.customCharacters.opponent : null))
            : null;
          const parts = (customList && customList.length > 0)
            ? customList
            : createDefaultCharacterParts(line.preset || (isPlayer ? 'player' : 'opponent'), song);
          const outline = song?.customCharacters
            ? ((song.customCharacters.linesOutline && song.customCharacters.linesOutline[line.id]) ||
              (line.id === 'player' ? song.customCharacters.playerOutline : line.id === 'opponent' ? song.customCharacters.opponentOutline : null))
            : null;
          const fitScale = Math.min(w / 200, h / 220);
          ctx.save();
          ctx.translate(w / 2, h * 0.65);
          ctx.scale(fitScale, fitScale);
          drawCustomCharacterShapes(
            ctx,
            parts,
            0,
            0,
            state.pose,
            itemScaleX,
            itemScaleY,
            1,
            curMs / 1000,
            outline
          );
          ctx.restore();
        }
      });
    }


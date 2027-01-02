    // =========================================================================
    // 9B. STAGE EDITOR & CHARACTER EDITOR INTERACTIVE LOGIC
    // =========================================================================

    // Shader helpers (_fxMain, _fxMask, getCanvasFilterString, drawCharacterWithShader)
    // are loaded from the shared rendering script.

/**
 * Draws a pre-rendered sprite/frame onto targetCtx with optional rim light + tint via the GPU shader pass.
 */
function drawWithRimAndTint(targetCtx, width, height, shader, drawFn) {
  drawCharacterWithShader(targetCtx, shader, drawFn);
}

    const STAGE_BLEND_MODES = [
      { value: 'normal',      label: 'None (Normal)', canvasOp: 'source-over' },
      { value: 'add',         label: 'Add',           canvasOp: 'lighter' },
      { value: 'multiply',    label: 'Multiply',      canvasOp: 'multiply' },
      { value: 'screen',      label: 'Screen',        canvasOp: 'screen' },
      { value: 'darken',      label: 'Darken',        canvasOp: 'darken' },
      { value: 'lighten',     label: 'Lighten',       canvasOp: 'lighten' },
      { value: 'overlay',     label: 'Overlay',       canvasOp: 'overlay' },
      { value: 'hardlight',   label: 'Hardlight',     canvasOp: 'hard-light' },
      { value: 'soft-light',  label: 'Soft Light',    canvasOp: 'soft-light' },
      { value: 'color-dodge', label: 'Color Dodge',   canvasOp: 'color-dodge' },
      { value: 'color-burn',  label: 'Color Burn',    canvasOp: 'color-burn' },
      { value: 'difference',  label: 'Difference',    canvasOp: 'difference' },
      { value: 'subtract',    label: 'Subtract',      canvasOp: 'difference' },
      { value: 'invert',      label: 'Invert',        canvasOp: 'exclusion' },
      { value: 'exclusion',   label: 'Exclusion',     canvasOp: 'exclusion' },
      { value: 'hue',         label: 'Hue',           canvasOp: 'hue' },
      { value: 'saturation',  label: 'Saturation',    canvasOp: 'saturation' },
      { value: 'color',       label: 'Color',         canvasOp: 'color' },
      { value: 'luminosity',  label: 'Luminosity',    canvasOp: 'luminosity' },
      { value: 'erase',       label: 'Erase',         canvasOp: 'destination-out' },
      { value: 'alpha',       label: 'Alpha',         canvasOp: 'source-atop' },
      { value: 'layer',       label: 'Layer',         canvasOp: 'source-over' }
    ];

    function getCanvasBlendOp(blendMode) {
      let key = String(blendMode || 'normal').toLowerCase().trim();
      if (key === 'hard-light') key = 'hardlight';
      const match = STAGE_BLEND_MODES.find(m => m.value === key);
      return match ? match.canvasOp : 'source-over';
    }
        (function upgradeStageEditorToFnfStyle() {
      function applyFnfStageEditorLayout() {
        const stageView = document.getElementById('studio-view-stage');
        const canvas = document.getElementById('stage-editor-canvas');
        const layerList = document.getElementById('stage-layer-list');
        const propForm = document.getElementById('stage-prop-form');
        const propEmpty = document.getElementById('stage-prop-empty');
        if (!stageView || !canvas || !layerList || stageView.dataset.fnfUpgraded === '1') return;
        stageView.dataset.fnfUpgraded = '1';

        // Inject crisp FNF arcade scrollbar & input styles scoped to #studio-view-stage
        if (!document.getElementById('fnf-stage-editor-styles')) {
          const style = document.createElement('style');
          style.id = 'fnf-stage-editor-styles';
          style.textContent = `
            #studio-view-stage {
              display: grid !important;
              grid-template-columns: minmax(0, 1fr) 370px !important;
              gap: 12px !important;
              padding: 10px !important;
              background: radial-gradient(circle at 20% 20%, #190d2e 0%, #090612 75%) !important;
            }
            #studio-view-stage.hidden {
              display: none !important;
            }
            @media (max-width: 1024px) {
              #studio-view-stage {
                grid-template-columns: 1fr !important;
                grid-template-rows: minmax(360px, 1fr) auto !important;
              }
            }
            #studio-view-stage .fnf-dock-scroll::-webkit-scrollbar {
              width: 6px;
            }
            #studio-view-stage .fnf-dock-scroll::-webkit-scrollbar-track {
              background: #090612;
            }
            #studio-view-stage .fnf-dock-scroll::-webkit-scrollbar-thumb {
              background: #ff2a85;
              border-radius: 3px;
            }
            #studio-view-stage input[type="text"],
            #studio-view-stage input[type="number"],
            #studio-view-stage select {
              background: #07050f !important;
              border: 2px solid #2e244d !important;
              border-radius: 8px !important;
              padding: 6px 9px !important;
              font-family: "JetBrains Mono", monospace !important;
              font-size: 12px !important;
              color: #ffffff !important;
              transition: border-color 120ms ease, box-shadow 120ms ease;
            }
            #studio-view-stage input[type="text"]:focus,
            #studio-view-stage input[type="number"]:focus,
            #studio-view-stage select:focus {
              outline: none !important;
              border-color: #00f0ff !important;
              box-shadow: 0 0 0 2px rgba(0, 240, 255, 0.2) !important;
            }
            #studio-view-stage label {
              font-family: "JetBrains Mono", monospace;
              font-size: 11px;
              font-weight: 700;
              color: #cbd5e1;
            }
          `;
          document.head.appendChild(style);
        }

        // Gather existing panels & controls without destroying event listeners
        const oldCols = Array.from(stageView.children);
        const canvasParent = canvas.parentElement;
        const leftCol = oldCols.find(c => c.contains(layerList) && !c.contains(canvas));
        const rightCol = oldCols.find(c => (propForm && c.contains(propForm)) && !c.contains(canvas));

        // 1. Build Wide FNF Stage Viewport (Left / Main Area)
        const viewportWrap = document.createElement('div');
        viewportWrap.id = 'fnf-stage-viewport-wrap';
        viewportWrap.className = 'relative flex flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#00f0ff]/70 bg-[#06040c] shadow-[0_0_28px_rgba(0,240,255,0.14)] overflow-hidden';

        // Floating FNF Arcade Top HUD over the Stage Canvas
        const hudBar = document.createElement('div');
        hudBar.className = 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#110b22]/95 border-b-2 border-[#2b1e4a] z-10';

        const titleBadge = document.createElement('div');
        titleBadge.className = 'flex items-center gap-2';
        titleBadge.innerHTML = `
          <span class="px-2 py-0.5 rounded bg-[#ff2a85] text-white font-display text-[10px] tracking-wider shadow-[2px_2px_0_#000]">STAGE</span>
          <span class="font-display text-xs text-cyan-300 tracking-wide">DRAG ELEMENTS · SCROLL TO ZOOM · RIGHT-DRAG PAN</span>
        `;

        const viewControlsGroup = document.createElement('div');
        viewControlsGroup.className = 'flex items-center gap-1.5 font-mono-code text-xs';

        const camFrameChk = document.getElementById('chk-stage-cam-frame');
        const camFrameLabel = camFrameChk ? camFrameChk.closest('label') : null;
        if (camFrameLabel) {
          camFrameLabel.className = 'flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-amber-400/70 text-[11px] font-bold text-amber-300 cursor-pointer hover:bg-amber-950/50';
          viewControlsGroup.appendChild(camFrameLabel);
        }

        if (!document.getElementById('chk-stage-parallax-preview')) {
          const plxLabel = document.createElement('label');
          plxLabel.title = 'Simulate scroll-factor parallax movement when panning the viewport or switching camera targets';
          plxLabel.className = 'flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-purple-400/70 text-[11px] font-bold text-purple-200 cursor-pointer hover:bg-purple-950/50';
          const plxChk = document.createElement('input');
          plxChk.type = 'checkbox';
          plxChk.id = 'chk-stage-parallax-preview';
          plxChk.checked = EditorState.previewParallax !== false;
          plxChk.className = 'accent-purple-400';
          plxChk.addEventListener('change', () => {
            EditorState.previewParallax = plxChk.checked;
            const charPlx = document.getElementById('chk-char-parallax-preview');
            if (charPlx) charPlx.checked = plxChk.checked;
            renderStageEditorCanvas();
            if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
          });
          plxLabel.append(plxChk, document.createTextNode('Parallax'));
          viewControlsGroup.appendChild(plxLabel);
        }

        if (!document.getElementById('btn-st-toggle-stage-preview') && typeof toggleChartStagePreviewWindow === 'function') {
          const prevBtn = document.createElement('button');
          prevBtn.type = 'button';
          prevBtn.id = 'btn-st-toggle-stage-preview';
          prevBtn.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-[#ff2a85]/70 text-[11px] font-bold text-pink-300 hover:bg-pink-950/50';
          prevBtn.textContent = '🎬 STAGE PREVIEW';
          prevBtn.addEventListener('click', () => {
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            toggleChartStagePreviewWindow();
          });
          viewControlsGroup.appendChild(prevBtn);
        }

        if (!document.getElementById('btn-st-toggle-events') && typeof toggleStageEditorEventStrip === 'function') {
          const evBtn = document.createElement('button');
          evBtn.type = 'button';
          evBtn.id = 'btn-st-toggle-events';
          evBtn.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-amber-400/70 text-[11px] font-bold text-amber-300 hover:bg-amber-950/50';
          evBtn.textContent = '📅 EVENTS';
          evBtn.addEventListener('click', () => {
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            toggleStageEditorEventStrip();
          });
          viewControlsGroup.appendChild(evBtn);
        }

        ['btn-stage-view-zoom-out', 'btn-stage-view-reset', 'btn-stage-view-zoom-in'].forEach(btnId => {
          const b = document.getElementById(btnId);
          if (b) {
            b.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-[#1c1336] hover:bg-[#00f0ff] hover:text-black border-2 border-[#00f0ff]/60 text-cyan-200 font-bold text-[11px]';
            viewControlsGroup.appendChild(b);
          }
        });

        hudBar.append(titleBadge, viewControlsGroup);

        // Make canvas fill 100% of remaining viewport height
        const canvasHolder = document.createElement('div');
        canvasHolder.className = 'relative flex-1 min-h-0 w-full bg-[#07050e]';
        canvas.className = 'block w-full h-full';
        canvasHolder.appendChild(canvas);

        viewportWrap.append(hudBar, canvasHolder);

        // 2. Build Single Tabbed FNF Inspector Dock (Right 370px)
        const dock = document.createElement('aside');
        dock.id = 'fnf-stage-inspector-dock';
        dock.className = 'flex flex-col min-h-0 rounded-2xl border-2 border-[#ff2a85] bg-[#120b24] shadow-[4px_4px_0_#070410] overflow-hidden';

        const tabHeader = document.createElement('div');
        tabHeader.className = 'grid grid-cols-3 gap-1.5 p-2 bg-[#0b0617] border-b-2 border-[#ff2a85]/60';

        const tabs = [
          { id: 'layers', label: 'LAYERS' },
          { id: 'props', label: 'PROPS & FX' },
          { id: 'world', label: 'STAGE & CAM' }
        ];

        const panes = {};
        const tabButtons = {};

        tabs.forEach(t => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.fnfStageTab = t.id;
          btn.textContent = t.label;
          tabButtons[t.id] = btn;
          tabHeader.appendChild(btn);

          const pane = document.createElement('div');
          pane.id = `fnf-stage-pane-${t.id}`;
          pane.className = t.id === 'layers'
            ? 'flex-1 min-h-0 flex flex-col p-3.5 overflow-hidden'
            : 'fnf-dock-scroll flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5';
          panes[t.id] = pane;
        });

        const setActiveDockTab = (tabId) => {
          tabs.forEach(t => {
            const active = t.id === tabId;
            tabButtons[t.id].className = active
              ? 'btn-fnf py-2 px-2 rounded-xl bg-[#ff2a85] text-white font-display text-[11px] tracking-wide shadow-[2px_2px_0_#000]'
              : 'btn-fnf py-2 px-2 rounded-xl bg-[#1b1233] hover:bg-[#271a47] text-slate-300 font-display text-[11px] tracking-wide border border-slate-700';
            panes[t.id].classList.toggle('hidden', !active);
          });
        };

        tabs.forEach(t => {
          tabButtons[t.id].addEventListener('click', () => {
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            setActiveDockTab(t.id);
            if (t.id === 'world' && typeof syncStageCamPosControls === 'function') {
              syncStageCamPosControls();
            }
          });
        });

        // Populate PANE 1: LAYERS + ADD ELEMENT TOOLS
        const layersHeader = document.createElement('div');
        layersHeader.className = 'flex items-center justify-between shrink-0 mb-2';
        layersHeader.innerHTML = `
          <span class="font-display text-xs text-cyan-300">STAGE LAYERS</span>
          <span class="text-[10px] font-mono-code text-slate-400">DRAG ☰ TO REORDER</span>
        `;
        layerList.className = 'flex-1 min-h-[120px] space-y-2 overflow-y-auto pr-1 fnf-dock-scroll';

        // Draggable splitter handle between STAGE LAYERS and + ADD STAGE ELEMENT
        const layerSplitter = document.createElement('div');
        layerSplitter.title = 'Drag down to expand Stage Layers (double-click to reset)';
        layerSplitter.className = 'group shrink-0 py-2 my-0.5 cursor-ns-resize flex items-center justify-center select-none';
        layerSplitter.innerHTML = `
          <div class="w-16 h-1.5 rounded-full bg-cyan-500/40 group-hover:bg-[#ff2a85] transition-colors"></div>
        `;

        panes.layers.append(layersHeader, layerList, layerSplitter);

        // Move "Add Shape / Image / Spritesheet / Video" buttons into Layers pane
        const addBox = document.createElement('div');
        addBox.className = 'shrink-0 space-y-2.5 rounded-xl border-2 border-cyan-500/40 bg-[#0b0717] p-3 overflow-y-auto fnf-dock-scroll';
        addBox.innerHTML = `<div class="font-display text-[11px] text-[#00f0ff]">+ ADD STAGE ELEMENT</div>`;

        // Splitter drag logic (stops right when the bottom of addBox reaches the bottom of the sidebar)
        let splitDragStartY = 0;
        let splitStartAddH = 0;
        let splitNaturalAddH = 0;
        let isDraggingLayerSplit = false;

        const savedAddBoxH = parseInt(localStorage.getItem('fnf_stage_add_box_h') || '', 10);
        if (Number.isFinite(savedAddBoxH) && savedAddBoxH >= 42) {
          addBox.style.height = `${savedAddBoxH}px`;
        }

        layerSplitter.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          isDraggingLayerSplit = true;
          splitDragStartY = e.clientY;
          splitStartAddH = addBox.getBoundingClientRect().height;
          if (!splitNaturalAddH) splitNaturalAddH = addBox.scrollHeight || splitStartAddH;
          document.body.style.cursor = 'ns-resize';
          layerSplitter.setPointerCapture(e.pointerId);
        });

        layerSplitter.addEventListener('pointermove', (e) => {
          if (!isDraggingLayerSplit) return;
          const paneRect = panes.layers.getBoundingClientRect();
          const maxAddH = Math.max(44, Math.min(splitNaturalAddH || 340, paneRect.height - 170));
          const dy = e.clientY - splitDragStartY;
          // Dragging down (dy > 0) shrinks addBox and expands layerList until addBox bottom hits sidebar bottom
          const nextAddH = Math.max(44, Math.min(maxAddH, Math.round(splitStartAddH - dy)));
          addBox.style.height = `${nextAddH}px`;
        });

        const stopLayerSplitDrag = (e) => {
          if (!isDraggingLayerSplit) return;
          isDraggingLayerSplit = false;
          document.body.style.cursor = '';
          try { layerSplitter.releasePointerCapture(e.pointerId); } catch (_) {}
          try {
            localStorage.setItem('fnf_stage_add_box_h', String(Math.round(addBox.getBoundingClientRect().height)));
          } catch (_) {}
        };

        layerSplitter.addEventListener('pointerup', stopLayerSplitDrag);
        layerSplitter.addEventListener('pointercancel', stopLayerSplitDrag);
        layerSplitter.addEventListener('dblclick', () => {
          addBox.style.height = '';
          try { localStorage.removeItem('fnf_stage_add_box_h'); } catch (_) {}
        });

        const shapeBtns = Array.from(stageView.querySelectorAll('.btn-add-stage-shape'));
        if (shapeBtns.length) {
          const shapeGrid = document.createElement('div');
          shapeGrid.className = 'grid grid-cols-3 gap-1.5';
          shapeBtns.forEach(b => {
            b.className = 'btn-add-stage-shape btn-fnf py-1.5 px-2 rounded-lg bg-[#1d1438] hover:bg-[#ff2a85] border border-slate-700 text-[11px] font-bold text-white';
            shapeGrid.appendChild(b);
          });
          addBox.appendChild(shapeGrid);
        }

        const imgUrlInput = document.getElementById('stage-image-url');
        const addImgBtn = document.getElementById('btn-stage-add-image');
        if (imgUrlInput && addImgBtn) {
          const imgRow = document.createElement('div');
          imgRow.className = 'space-y-1.5 pt-1.5 border-t border-slate-800';
          imgUrlInput.className = 'w-full';
          addImgBtn.className = 'btn-fnf w-full py-1.5 rounded-lg bg-[#00f0ff] hover:bg-cyan-300 text-black font-display text-[11px]';
          imgRow.append(imgUrlInput, addImgBtn);
          addBox.appendChild(imgRow);
        }
        const addSpriteBtn = document.getElementById('btn-stage-add-spritesheet');
        const addVideoBtn = document.getElementById('btn-stage-add-video');
        if (addSpriteBtn || addVideoBtn) {
        const mediaGrid = document.createElement('div');
        mediaGrid.className = 'grid grid-cols-2 gap-1.5 pt-1';
        if (addSpriteBtn) {
        addSpriteBtn.className = 'btn-fnf py-2 px-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-display text-[10px]';
        mediaGrid.appendChild(addSpriteBtn);
        }
        if (addVideoBtn) {
        addVideoBtn.className = 'btn-fnf py-2 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-display text-[10px]';
        mediaGrid.appendChild(addVideoBtn);
        }
        addBox.appendChild(mediaGrid);
        }
        panes.layers.appendChild(addBox);
        // Populate PANE 2: PROPS & FX
        if (propEmpty) {
        propEmpty.className = 'rounded-xl border-2 border-dashed border-slate-700 bg-[#0b0717] p-5 text-center font-mono-code text-xs text-slate-400';
        panes.props.appendChild(propEmpty);
        }
        if (propForm) {
        propForm.classList.add('space-y-3');
        panes.props.appendChild(propForm);
        }
        // Populate PANE 3: STAGE & CAMERA SETTINGS (Preset, Lightning, Organization, Cam Zoom/Speed/Pos, Import/Export/Reset)
        const moveControlGroup = (elId) => {
        const el = document.getElementById(elId);
        if (!el) return;
        const wrap = el.closest('div.rounded-xl, div.space-y-2, div.space-y-1') || el.parentElement;
        if (wrap && wrap !== leftCol && wrap !== rightCol && wrap !== stageView) {
        panes.world.appendChild(wrap);
        }
        };
        const presetSel = document.getElementById('select-stage-preset');
        if (presetSel) {
          const presetBox = document.createElement('div');
          presetBox.className = 'space-y-1.5 rounded-xl border-2 border-[#ff2a85]/50 bg-[#0b0717] p-3';
          presetBox.innerHTML = '<div class="font-display text-[11px] text-[#ff2a85]">STAGE PRESET</div>';
          presetSel.className = 'w-full';
          presetBox.appendChild(presetSel);
          panes.world.appendChild(presetBox);
        }
        ['st-lightning-panel', 'st-organization-panel'].forEach(id => {
          const el = document.getElementById(id);
          if (el) panes.world.appendChild(el);
        });
        // Camera Zoom & Speed Card
        const camZoomInput = document.getElementById('stage-camera-zoom');
        const camSpeedInput = document.getElementById('stage-camera-speed');
        if (camZoomInput || camSpeedInput) {
          const camBox = document.createElement('div');
          camBox.className = 'space-y-2.5 rounded-xl border-2 border-amber-400/50 bg-[#0b0717] p-3';
          camBox.innerHTML = '<div class="font-display text-[11px] text-amber-300">CAMERA ZOOM &amp; SPEED</div>';
          [camZoomInput, camSpeedInput].forEach(inp => {
            if (!inp) return;
            const row = inp.closest('div');
            if (row) camBox.appendChild(row);
          });

          const nbWrap = document.createElement('label');
          nbWrap.className = 'block space-y-1 text-[10px] font-bold text-purple-200 pt-1.5 border-t border-amber-400/25';
          nbWrap.title = 'Vertical Y offset for Notes Burst events (negative values move bursts higher up)';
          nbWrap.appendChild(document.createTextNode('Notes Burst Y Offset (- = higher)'));

          const nbInp = document.createElement('input');
          nbInp.type = 'number';
          nbInp.id = 'st-notes-burst-y-offset';
          nbInp.step = '10';
          nbInp.placeholder = '0';
          nbInp.className = 'w-full rounded-lg border border-purple-500/60 bg-black px-2 py-1 text-xs text-white';

          let nbEditInProgress = false;
          nbInp.addEventListener('input', () => {
            ensureSongStageInitialized();
            if (!nbEditInProgress) {
              recordStudioHistory();
              nbEditInProgress = true;
            }
            const raw = nbInp.value.trim();
            if (raw === '' || raw === '-') return;
            const v = parseFloat(raw);
            if (!Number.isFinite(v)) return;
            AppState.activeSong.customStage.notesBurstYOffset = v;
            AppState.activeSong.customStage.modified = true;
            updateStudioCustomBadge();
          });
          nbInp.addEventListener('change', () => {
            nbEditInProgress = false;
            ensureSongStageInitialized();
            const v = parseFloat(nbInp.value);
            const clean = Number.isFinite(v) ? Math.round(v) : 0;
            nbInp.value = clean;
            AppState.activeSong.customStage.notesBurstYOffset = clean;
            AppState.activeSong.customStage.modified = true;
            updateStudioCustomBadge();
            scheduleStudioDraftSave();
          });
          nbInp.addEventListener('blur', () => { nbEditInProgress = false; });

          nbWrap.appendChild(nbInp);
          camBox.appendChild(nbWrap);
          panes.world.appendChild(camBox);
        }
        // Camera Focus Targets (Opponent / Center / Player) Card
        const camPosX = document.getElementById('stage-cam-pos-x');
        if (camPosX) {
          const focusBox = camPosX.closest('div.space-y-2, div.rounded-xl') || camPosX.parentElement?.parentElement;
          if (focusBox) {
            focusBox.className = 'space-y-2 rounded-xl border-2 border-purple-500/50 bg-[#0b0717] p-3';
            panes.world.appendChild(focusBox);
            if (typeof syncStageCamPosControls === 'function') syncStageCamPosControls();
          }
        }
        // Export / Import / Reset Stage Footer Card
        const exportBtn = document.getElementById('btn-stage-export');
        const importBtn = document.getElementById('btn-stage-import');
        const resetBtn = document.getElementById('btn-stage-reset');
        if (exportBtn || importBtn || resetBtn) {
          const ioBox = document.createElement('div');
          ioBox.className = 'space-y-2 rounded-xl border-2 border-slate-700 bg-[#0b0717] p-3';
          ioBox.innerHTML = '<div class="font-display text-[11px] text-slate-300">STAGE FILE</div>';
        const ioGrid = document.createElement('div');
        ioGrid.className = 'grid grid-cols-2 gap-2';
        if (exportBtn) {
        exportBtn.className = 'btn-fnf py-2 rounded-lg bg-[#00f0ff] text-black font-display text-[10px]';
        ioGrid.appendChild(exportBtn);
        }
        if (importBtn) {
        importBtn.className = 'btn-fnf py-2 rounded-lg bg-emerald-400 text-black font-display text-[10px]';
        ioGrid.appendChild(importBtn);
        }
        ioBox.appendChild(ioGrid);
        if (resetBtn) {
        resetBtn.className = 'btn-fnf w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-display text-[10px]';
        ioBox.appendChild(resetBtn);
        }
        panes.world.appendChild(ioBox);
        }
        dock.append(tabHeader, panes.layers, panes.props, panes.world);
        // Replace old 3-column cramped layout with the 2-column FNF Stage Studio
        stageView.replaceChildren(viewportWrap, dock);
        setActiveDockTab('layers');

        // =====================================================================
        // TODO: "Funkin' Style Menus"
        // - Top bar (File | Windows | Tools | View | Converters | Help)
        // - Floating draggable "Stage Data" window (Props list, Create/Delete/Edit Prop, Characters list)
        // - Full-bleed stage viewport with VCR OSD Mono ("vcr") font styling
        // =====================================================================
        /*
        function applyFunkinStyleEditorUI() {
          // Will be implemented when AppState.options.funkinStyleMenus is enabled
        }
        */
        }
        if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyFnfStageEditorLayout);
        } else {
        applyFnfStageEditorLayout();
        }
        })();
    function getSelectedStageGroup() {
      ensureSongStageInitialized();
      const groups = Array.isArray(AppState.activeSong.customStage.groups)
        ? AppState.activeSong.customStage.groups
        : [];
      const sel = String(EditorState.selectedStageId || '');
      if (!sel.startsWith('group:')) return null;
      const gid = sel.slice('group:'.length);
      return groups.find(g => g && g.id === gid) || null;
    }

    function getStageGroupMemberItems(group) {
      if (!group || !Array.isArray(group.itemIds)) return [];
      const items = AppState.activeSong?.customStage?.items || [];
      return items.filter(it => it && group.itemIds.includes(it.id));
    }

    function ensureStageGroupsInspectorBox() {
      const layerList = document.getElementById('stage-layer-list');
      if (!layerList || !layerList.parentElement) return null;
      let box = document.getElementById('st-stage-groups-box');
      if (!box) {
        box = document.createElement('div');
        box.id = 'st-stage-groups-box';
        box.className = 'shrink-0 mb-2 space-y-1.5 rounded-xl border border-purple-500/50 bg-[#0b0717] p-2 text-xs';
        layerList.insertAdjacentElement('beforebegin', box);
      }
      return box;
    }

    function renderStageGroupsInspectorBox() {
      const box = ensureStageGroupsInspectorBox();
      if (!box) return;
      ensureSongStageInitialized();
      const stage = AppState.activeSong.customStage;
      if (!Array.isArray(stage.groups)) stage.groups = [];
      const groups = stage.groups;
      const allItems = stage.items;
      const activeGroup = getSelectedStageGroup();
      const selectedSingle = !activeGroup ? getSelectedStageItem() : null;

      box.replaceChildren();

      const topRow = document.createElement('div');
      topRow.className = 'flex items-center justify-between gap-1.5';
      const title = document.createElement('span');
      title.className = 'font-display text-[10px] text-purple-300';
      title.textContent = `ELEMENT GROUPS (${groups.length})`;

      const createWrap = document.createElement('div');
      createWrap.className = 'flex items-center gap-1';
      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.placeholder = 'New group...';
      nameInp.className = 'w-24 rounded border border-slate-700 bg-black px-1.5 py-0.5 text-[11px] text-white';

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn-fnf px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-500 text-white font-display text-[10px]';
      addBtn.textContent = '+ GROUP';
      addBtn.addEventListener('click', () => {
        recordStudioHistory();
        const gid = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const gName = nameInp.value.trim() || `Group ${groups.length + 1}`;
        const initialIds = selectedSingle ? [selectedSingle.id] : [];
        stage.groups.push({ id: gid, name: gName, itemIds: initialIds });
        stage.modified = true;
        EditorState.selectedStageId = `group:${gid}`;
        updateStudioCustomBadge();
        scheduleStudioDraftSave();
        renderStageLayerList();
        syncStagePropPanel();
        renderStageEditorCanvas();
        if (typeof syncEventControls === 'function') syncEventControls();
      });

      createWrap.append(nameInp, addBtn);
      topRow.append(title, createWrap);
      box.appendChild(topRow);

      if (groups.length > 0) {
        const pillsRow = document.createElement('div');
        pillsRow.className = 'flex flex-wrap gap-1 pt-0.5';
        groups.forEach(grp => {
          const isSel = activeGroup && activeGroup.id === grp.id;
          const memberCount = getStageGroupMemberItems(grp).length;
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = isSel
            ? 'px-2 py-0.5 rounded-lg border border-amber-400 bg-purple-900/90 text-[10px] font-mono-code font-bold text-amber-200'
            : 'px-2 py-0.5 rounded-lg border border-slate-700 bg-slate-900/90 hover:border-purple-400 text-[10px] font-mono-code text-slate-300';
          pill.textContent = `📁 ${grp.name || 'Group'} (${memberCount})`;
          pill.addEventListener('click', () => {
            EditorState.selectedStageId = isSel
              ? (getStageGroupMemberItems(grp)[0]?.id || allItems[0]?.id || null)
              : `group:${grp.id}`;
            renderStageLayerList();
            syncStagePropPanel();
            renderStageEditorCanvas();
          });
          pillsRow.appendChild(pill);
        });
        box.appendChild(pillsRow);
      }

      if (activeGroup) {
        const editBox = document.createElement('div');
        editBox.className = 'mt-1 space-y-1.5 rounded-lg border border-amber-400/50 bg-black/70 p-2';

        const headRow = document.createElement('div');
        headRow.className = 'flex items-center gap-1';
        const renameInp = document.createElement('input');
        renameInp.type = 'text';
        renameInp.value = activeGroup.name || '';
        renameInp.className = 'min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-0.5 text-xs text-white';
        renameInp.addEventListener('change', () => {
          recordStudioHistory();
          activeGroup.name = renameInp.value.trim() || 'Unnamed Group';
          stage.modified = true;
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
          renderStageLayerList();
          syncStagePropPanel();
          if (typeof syncEventControls === 'function') syncEventControls();
        });

        const delGrpBtn = document.createElement('button');
        delGrpBtn.type = 'button';
        delGrpBtn.title = 'Delete Group (keeps all stage elements & Z-order)';
        delGrpBtn.className = 'rounded bg-rose-700 hover:bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white';
        delGrpBtn.textContent = '🗑';
        delGrpBtn.addEventListener('click', () => {
          recordStudioHistory();
          const idx = stage.groups.indexOf(activeGroup);
          if (idx !== -1) stage.groups.splice(idx, 1);
          stage.modified = true;
          EditorState.selectedStageId = allItems[0]?.id || null;
          updateStudioCustomBadge();
          scheduleStudioDraftSave();
          renderStageLayerList();
          syncStagePropPanel();
          renderStageEditorCanvas();
          if (typeof syncEventControls === 'function') syncEventControls();
        });
        headRow.append(renameInp, delGrpBtn);

        const memberList = document.createElement('div');
        memberList.className = 'max-h-24 overflow-y-auto space-y-1 pr-1 fnf-dock-scroll';
        if (!Array.isArray(activeGroup.itemIds)) activeGroup.itemIds = [];

        allItems.forEach((it, idx) => {
          if (!it || it.type === 'builtInBg') return;
          const mLbl = document.createElement('label');
          mLbl.className = 'flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer hover:text-white';
          const mChk = document.createElement('input');
          mChk.type = 'checkbox';
          mChk.checked = activeGroup.itemIds.includes(it.id);
          mChk.className = 'h-3.5 w-3.5 accent-amber-400';
          mChk.addEventListener('change', () => {
            recordStudioHistory();
            if (mChk.checked) {
              if (!activeGroup.itemIds.includes(it.id)) activeGroup.itemIds.push(it.id);
            } else {
              activeGroup.itemIds = activeGroup.itemIds.filter(id => id !== it.id);
            }
            stage.modified = true;
            updateStudioCustomBadge();
            scheduleStudioDraftSave();
            renderStageLayerList();
            syncStagePropPanel();
            renderStageEditorCanvas();
            if (typeof syncEventControls === 'function') syncEventControls();
          });
          const span = document.createElement('span');
          span.className = 'truncate';
          span.textContent = `${it.name || `Element #${idx + 1}`} (Z:${idx + 1})`;
          mLbl.append(mChk, span);
          memberList.appendChild(mLbl);
        });

        editBox.append(headRow, memberList);
        box.appendChild(editBox);
      }
    }

    function renderStageLayerList() {
      const container = document.getElementById('stage-layer-list');
      if (!container) return; 
      ensureSongStageInitialized();
      renderStageGroupsInspectorBox();
      const activeGroup = getSelectedStageGroup();
      const activeGroupIds = new Set(activeGroup?.itemIds || []);
      const allItems = AppState.activeSong.customStage.items;
      allItems.forEach((it, i) => {
        if (it && typeof it === 'object') it.zIndex = i + 1;
      });
      const hasOtherProps = allItems.some(
        it => it && it.type !== 'builtInBg' && it.type !== 'character'
      );
      const items = hasOtherProps
        ? allItems.filter(it => it && it.type !== 'builtInBg')
        : allItems;
      container.innerHTML = '';

      items.forEach((item, idx) => {
        const isSel = item.id === EditorState.selectedStageId;
        const isInSelGroup = activeGroupIds.has(item.id);
        const row = document.createElement('div');
        row.draggable = true;
        row.dataset.idx = idx;
        row.className = `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border-2 cursor-pointer font-mono-code text-xs font-bold transition-all ${
          isSel
            ? 'bg-[#1e1038] border-[#00f0ff] text-white shadow-[2px_2px_0_#00f0ff]'
            : isInSelGroup
              ? 'bg-[#21123a] border-amber-400 text-amber-100 shadow-[2px_2px_0_#f59e0b]'
              : 'bg-[#0b0717] border-[#291e47] text-slate-300 hover:border-[#ff2a85]'
        }`;

        const moveStageLayerTo = (fromItemId, toItemId) => {
          if (!fromItemId || !toItemId || fromItemId === toItemId) return;
          const realItems = AppState.activeSong.customStage.items;
          const fromRealIdx = realItems.findIndex(it => it && it.id === fromItemId);
          const toRealIdx = realItems.findIndex(it => it && it.id === toItemId);
          if (fromRealIdx === -1 || toRealIdx === -1 || fromRealIdx === toRealIdx) return;

          recordStudioHistory();
          const [moved] = realItems.splice(fromRealIdx, 1);
          realItems.splice(toRealIdx, 0, moved);
          realItems.forEach((it, i) => {
            if (it && typeof it === 'object') it.zIndex = i + 1;
          });
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageLayerList();
          renderStageEditorCanvas();
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
        };

        const badge = item.type === 'builtInBg' ? 'BG' : item.type === 'character' ? 'CHAR' : item.type === 'image' ? 'IMG' : item.type === 'video' ? 'VID' : item.type === 'spritesheet' ? 'XML' : (item.shape || 'SHAPE').toUpperCase();
        row.innerHTML = `
          <div class="flex items-center gap-1.5 min-w-0 flex-1">
            <span class="cursor-grab text-slate-500">☰</span>
            <span class="px-1.5 py-0.5 rounded bg-black/60 font-mono-code text-[9px] text-cyan-300 shrink-0">${badge}</span>
            <span class="truncate stage-layer-name"></span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" class="btn-z-up px-1.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-500 hover:text-black text-[10px] font-bold text-slate-300 disabled:opacity-30" title="Move Back (Lower Z-Index)">▲</button>
            <button type="button" class="btn-z-down px-1.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-500 hover:text-black text-[10px] font-bold text-slate-300 disabled:opacity-30" title="Move Forward (Higher Z-Index)">▼</button>
            <span class="text-[10px] font-mono-code text-slate-400 ml-0.5">Z:${idx + 1}</span>
          </div>
        `;
        row.querySelector('.stage-layer-name').textContent = item.name;

        const upBtn = row.querySelector('.btn-z-up');
        const downBtn = row.querySelector('.btn-z-down');
        upBtn.disabled = idx === 0;
        downBtn.disabled = idx === items.length - 1;
        upBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (idx > 0) moveStageLayerTo(item.id, items[idx - 1].id);
        });
        downBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (idx < items.length - 1) moveStageLayerTo(item.id, items[idx + 1].id);
        });

        row.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          EditorState.selectedStageId = item.id;
          if (item.type === 'character') {
            editorCamPreview.stageTarget = (item.role === 'opponent' || item.role === 'player')
              ? item.role
              : (item.lineId || 'center');
            focusPreviewAndGameplayCameraOnCharacter(item.lineId || item.role || 'opponent');
          } else {
            editorCamPreview.stageTarget = 'center';
          }
          syncStageCamPosControls();
          renderStageLayerList();
          syncStagePropPanel();
          renderStageEditorCanvas();
        });

        row.addEventListener('dragstart', (e) => {
          EditorState.draggedLayerId = item.id;
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', item.id);
          }
          row.classList.add('opacity-50');
        });
        row.addEventListener('dragend', () => {
          EditorState.draggedLayerId = null;
          row.classList.remove('opacity-50', 'border-amber-400');
        });
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          row.classList.add('border-amber-400');
        });
        row.addEventListener('dragleave', () => {
          row.classList.remove('border-amber-400');
        });
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('border-amber-400');
          const fromId = EditorState.draggedLayerId || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
          EditorState.draggedLayerId = null;
          moveStageLayerTo(fromId, item.id);
        });

        container.appendChild(row);
      });
    }

    function getSelectedStageItem() {
      ensureSongStageInitialized();
      return AppState.activeSong.customStage.items.find(i => i.id === EditorState.selectedStageId) || null;
    }

    function syncStagePropPanel() {
      const activeGroup = getSelectedStageGroup();
      const groupMembers = activeGroup ? getStageGroupMemberItems(activeGroup) : [];
      const item = activeGroup ? (groupMembers[0] || null) : getSelectedStageItem();
      const emptyEl = document.getElementById('stage-prop-empty');
      const formEl = document.getElementById('stage-prop-form');
      if (!item) {
        emptyEl.classList.remove('hidden');
        formEl.classList.add('hidden');
        return;
      }
      emptyEl.classList.add('hidden');
      formEl.classList.remove('hidden');

      if (activeGroup) {
        const avgX = Math.round(groupMembers.reduce((s, m) => s + (Number(m.x) || 0), 0) / groupMembers.length);
        const avgY = Math.round(groupMembers.reduce((s, m) => s + (Number(m.y) || 0), 0) / groupMembers.length);
        document.getElementById('st-prop-name').value = activeGroup.name || 'Group';
        document.getElementById('st-prop-x').value = avgX;
        document.getElementById('st-prop-y').value = avgY;
        document.getElementById('st-prop-sx').value = Number((item.scaleX || 1).toFixed(2));
        document.getElementById('st-prop-sy').value = Number((item.scaleY || 1).toFixed(2));
        const scrollXEl = document.getElementById('st-prop-scrollx');
        const scrollYEl = document.getElementById('st-prop-scrolly');
        if (scrollXEl) scrollXEl.value = Number(((item.scrollX !== undefined ? item.scrollX : 1)).toFixed(2));
        if (scrollYEl) scrollYEl.value = Number(((item.scrollY !== undefined ? item.scrollY : 1)).toFixed(2));
        document.getElementById('st-prop-rot').value = Math.round(item.rotation || 0);
        const op = item.opacity !== undefined ? item.opacity : 1;
        document.getElementById('st-prop-opacity').value = op;
        document.getElementById('st-prop-opacity-val').textContent = `${Math.round(op * 100)}%`;
        document.getElementById('st-radius-wrap').classList.add('hidden');
        document.getElementById('st-shape-style-box').classList.add('hidden');
        document.getElementById('st-image-props').classList.add('hidden');
        document.getElementById('st-sprite-props').classList.add('hidden');
        const videoPropsEl = document.getElementById('st-video-props');
        if (videoPropsEl) videoPropsEl.classList.add('hidden');
        document.getElementById('btn-st-delete').classList.add('hidden');
        document.getElementById('btn-st-duplicate').classList.add('hidden');
        ensureStageShaderInspectorUI();
        syncStageShaderControls(item);
        return;
      }
      emptyEl.classList.add('hidden');
      formEl.classList.remove('hidden');

      document.getElementById('st-prop-name').value = item.name;
      document.getElementById('st-prop-x').value = Math.round(item.x);
      document.getElementById('st-prop-y').value = Math.round(item.y);
      document.getElementById('st-prop-sx').value = Number((item.scaleX || 1).toFixed(2));
      document.getElementById('st-prop-sy').value = Number((item.scaleY || 1).toFixed(2));
      const scrollXEl = document.getElementById('st-prop-scrollx');
      const scrollYEl = document.getElementById('st-prop-scrolly');
      if (scrollXEl) scrollXEl.value = Number(((item.scrollX !== undefined ? item.scrollX : 1)).toFixed(2));
      if (scrollYEl) scrollYEl.value = Number(((item.scrollY !== undefined ? item.scrollY : 1)).toFixed(2));
      document.getElementById('st-prop-rot').value = Math.round(item.rotation || 0);
      document.getElementById('st-prop-radius').value = Math.round(item.cornerRadius || 0);
      document.getElementById('st-radius-wrap').classList.toggle('hidden', item.shape !== 'square');
      const op = item.opacity !== undefined ? item.opacity : 1;
      document.getElementById('st-prop-opacity').value = op;
      document.getElementById('st-prop-opacity-val').textContent = `${Math.round(op * 100)}%`;

      const isShape = item.type === 'shape';
      const isSprite = item.type === 'spritesheet';
      const isVideo = item.type === 'video';
      ensureStageVideoInspectorUI();
      document.getElementById('st-shape-style-box').classList.toggle('hidden', !isShape);
      document.getElementById('st-image-props').classList.toggle('hidden', item.type !== 'image');
      document.getElementById('st-sprite-props').classList.toggle('hidden', !isSprite);
      const videoPropsEl = document.getElementById('st-video-props');
      if (videoPropsEl) videoPropsEl.classList.toggle('hidden', !isVideo);
      let aboveVidWrap = document.getElementById('st-above-video-wrap');
      if (!aboveVidWrap && formEl) {
        aboveVidWrap = document.createElement('label');
        aboveVidWrap.id = 'st-above-video-wrap';
        aboveVidWrap.className = 'flex items-center gap-2 rounded-lg border border-pink-500/40 bg-pink-950/25 px-2.5 py-1.5 text-xs text-slate-200 cursor-pointer';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'st-prop-above-video';
        chk.className = 'h-4 w-4 accent-[#ff2a85]';
        chk.addEventListener('change', e => {
          const cur = getSelectedStageItem();
          if (!cur) return;
          recordStudioHistory();
          cur.aboveVideoEvents = e.target.checked;
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
        });
        aboveVidWrap.append(chk, document.createTextNode('Appear Above Video Events'));
        const opEl = document.getElementById('st-prop-opacity');
        const anchor = opEl ? opEl.closest('div, label') : formEl.firstElementChild;
        if (anchor) anchor.insertAdjacentElement('afterend', aboveVidWrap);
        else formEl.prepend(aboveVidWrap);
      }
      const aboveVidChk = document.getElementById('st-prop-above-video');
      if (aboveVidChk) aboveVidChk.checked = Boolean(item.aboveVideoEvents);

      let aboveBurstWrap = document.getElementById('st-above-note-burst-wrap');
      if (!aboveBurstWrap && aboveVidWrap) {
        aboveBurstWrap = document.createElement('label');
        aboveBurstWrap.id = 'st-above-note-burst-wrap';
        aboveBurstWrap.className = 'flex items-center gap-2 rounded-lg border border-purple-500/40 bg-purple-950/25 px-2.5 py-1.5 text-xs text-purple-200 cursor-pointer';
        aboveBurstWrap.title = 'Render this stage element in front of Notes Burst particles';
        const burstChk = document.createElement('input');
        burstChk.type = 'checkbox';
        burstChk.id = 'st-prop-above-note-burst';
        burstChk.className = 'h-4 w-4 accent-purple-400';
        burstChk.addEventListener('change', e => {
          const cur = getSelectedStageItem();
          if (!cur) return;
          recordStudioHistory();
          cur.aboveNoteBurst = e.target.checked;
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageEditorCanvas();
        });
        aboveBurstWrap.append(burstChk, document.createTextNode('Appear Above Note Burst'));
        aboveVidWrap.insertAdjacentElement('afterend', aboveBurstWrap);
      }
      const aboveBurstChk = document.getElementById('st-prop-above-note-burst');
      if (aboveBurstChk) aboveBurstChk.checked = Boolean(item.aboveNoteBurst);

      let aboveTopBarWrap = document.getElementById('st-above-top-bar-wrap');
      if (!aboveTopBarWrap && aboveVidWrap) {
        aboveTopBarWrap = document.createElement('label');
        aboveTopBarWrap.id = 'st-above-top-bar-wrap';
        aboveTopBarWrap.className = 'flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/25 px-2.5 py-1.5 text-xs text-amber-200 cursor-pointer';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'st-prop-above-top-bar';
        chk.className = 'h-4 w-4 accent-amber-400';
        chk.addEventListener('change', e => {
          const cur = getSelectedStageItem();
          if (!cur) return;
          recordStudioHistory();
          cur.aboveTopBarOnly = e.target.checked;
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
        });
        aboveTopBarWrap.append(chk, document.createTextNode('Above Top Black Bar (Below Bottom Bar)'));
        aboveVidWrap.insertAdjacentElement('afterend', aboveTopBarWrap);
      }
      const aboveTopBarChk = document.getElementById('st-prop-above-top-bar');
      if (aboveTopBarChk) aboveTopBarChk.checked = Boolean(item.aboveTopBarOnly);

      let originTopLeftWrap = document.getElementById('st-origin-topleft-wrap');
      if (!originTopLeftWrap && formEl) {
        originTopLeftWrap = document.createElement('label');
        originTopLeftWrap.id = 'st-origin-topleft-wrap';
        originTopLeftWrap.className = 'flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/25 px-2.5 py-1.5 text-xs text-slate-200 cursor-pointer';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'st-prop-origin-topleft';
        chk.className = 'h-4 w-4 accent-[#00f0ff]';
        chk.addEventListener('change', e => {
          const cur = getSelectedStageItem();
          if (!cur) return;
          recordStudioHistory();
          cur.originTopLeft = e.target.checked;
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageEditorCanvas();
          if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
        });
        originTopLeftWrap.append(chk, document.createTextNode('Origin: Top-Left (V-Slice)'));
        if (aboveVidWrap) aboveVidWrap.insertAdjacentElement('afterend', originTopLeftWrap);
        else formEl.prepend(originTopLeftWrap);
      }
      const originTopLeftChk = document.getElementById('st-prop-origin-topleft');
      if (originTopLeftChk) originTopLeftChk.checked = Boolean(item.originTopLeft);

      let blendWrap = document.getElementById('st-blend-mode-wrap');
      if (!blendWrap && formEl) {
        blendWrap = document.createElement('label');
        blendWrap.id = 'st-blend-mode-wrap';
        blendWrap.className = 'block space-y-1 text-[11px] text-slate-200';
        blendWrap.appendChild(document.createTextNode('Blend Mode'));

        const blendSelect = document.createElement('select');
        blendSelect.id = 'st-prop-blend-mode';
        blendSelect.className = 'w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 text-xs text-white';
        STAGE_BLEND_MODES.forEach(mode => {
          const opt = document.createElement('option');
          opt.value = mode.value;
          opt.textContent = mode.label;
          blendSelect.appendChild(opt);
        });
        blendSelect.addEventListener('change', e => {
          const cur = getSelectedStageItem();
          if (!cur) return;
          recordStudioHistory();
          cur.blend = e.target.value;
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageEditorCanvas();
          if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
        });
        blendWrap.appendChild(blendSelect);
        if (originTopLeftWrap) originTopLeftWrap.insertAdjacentElement('afterend', blendWrap);
        else if (aboveVidWrap) aboveVidWrap.insertAdjacentElement('afterend', blendWrap);
        else formEl.prepend(blendWrap);
      }
      const blendSelectEl = document.getElementById('st-prop-blend-mode');
      if (blendSelectEl) blendSelectEl.value = item.blend || 'normal';

      ensureStageShaderInspectorUI();
      syncStageShaderControls(item);
      ensureStageFogInspectorUI();
      syncStageFogControls(item);

      document.getElementById('st-prop-url').value = item.type === 'image' ? item.url : '';
      document.getElementById('btn-st-delete').classList.toggle('hidden', !['builtInBg', 'shape', 'image', 'spritesheet', 'video'].includes(item.type));
      document.getElementById('btn-st-duplicate').classList.toggle('hidden', !['shape', 'image', 'spritesheet', 'video'].includes(item.type));

      if (isVideo) {
        document.getElementById('st-prop-video-url').value = item.url && !item.url.startsWith('blob:') ? item.url : '';
        document.getElementById('st-prop-video-file-label').textContent = item.videoName || (item.url ? 'Loaded Video File' : 'Choose Local Video (.mp4/.webm)...');
        document.getElementById('st-prop-video-w').value = Math.round(item.width || 1280);
        document.getElementById('st-prop-video-h').value = Math.round(item.height || 720);
        document.getElementById('st-prop-video-loop').checked = Boolean(item.looping);
        document.getElementById('st-prop-video-audio').checked = Boolean(item.playAudio);
        document.getElementById('st-prop-video-default').checked = item.playByDefault !== false;
      }

      if (isSprite) {
        const isLooping = item.looping === undefined || item.looping === null
          ? true
          : (item.looping === true || item.looping === 'true' || item.looping === 1);
        item.looping = isLooping;
        document.getElementById('st-prop-sprite-xml').value = item.xmlUrl || '';
        document.getElementById('st-prop-sprite-png').value = item.pngUrl || '';
        document.getElementById('st-prop-sprite-loop').checked = isLooping;
        document.getElementById('st-prop-sprite-fps').value = item.frameRate || 24;
        document.getElementById('st-prop-sprite-flipx').checked = Boolean(item.flipX);

        const animSelect = document.getElementById('st-prop-sprite-anim');
        const statusEl = document.getElementById('st-prop-sprite-status');
        const animNames = item.animations ? Object.keys(item.animations) : [];
        animSelect.replaceChildren();

        if (!animNames.length) {
          const placeholder = document.createElement('option');
          placeholder.value = '';
          placeholder.textContent = 'Load XML to list animations';
          animSelect.appendChild(placeholder);
          statusEl.textContent = 'Paste public Sparrow XML and PNG links.';
        } else {
          animNames.forEach(name => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            animSelect.appendChild(opt);
          });
          if (!item.defaultAnimation || !animNames.includes(item.defaultAnimation)) {
            item.defaultAnimation = animNames[0];
          }
          animSelect.value = item.defaultAnimation;
          statusEl.textContent = `${animNames.length} animation${animNames.length === 1 ? '' : 's'} found in XML.`;
        }
      }

      if (isShape) {
        document.getElementById('st-prop-fill').value = item.fillColor || '#ff2a85';
        document.getElementById('st-prop-stroke').value = item.strokeColor || '#0b0814';
        document.getElementById('st-prop-has-outline').checked = item.hasOutline !== false;
        document.getElementById('st-prop-stroke-w').value = item.strokeWidth || 4;
        document.getElementById('st-prop-gradient-enabled').checked = Boolean(item.gradientEnabled);
        document.getElementById('st-prop-gradient-color').value = item.gradientColor || '#00f0ff';
        document.getElementById('st-prop-gradient-angle').value = item.gradientAngle || 0;
        document.getElementById('st-gradient-options').classList.toggle('hidden', !item.gradientEnabled);
        document.getElementById('st-prop-antialias').checked = item.antialias !== false;
        document.getElementById('st-prop-cropped').checked = Boolean(item.cropped);
        document.getElementById('st-crop-dir-wrap').classList.toggle('hidden', !item.cropped);
        document.getElementById('st-prop-crop-dir').value = item.cropDir || 'top';
      }
    }

function getDefaultStageItemShader() {
      return {
        deltaScale: true,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hue: 0,
        blur: 0,
        tintEnabled: false,
        tintColor: '#2e1a47',
        tintAlpha: 0.25,
        bloomEnabled: false,
        bloomIntensity: 0.45,
        bloomRadius: 16,
        rimEnabled: false,
        rimColor: '#e2e8f0',
        rimIntensity: 0.75,
        rimDistance: 4,
        rimFeather: 1.5,
        rimAngle: -90,
        rimThreshold: 0.1,
        ignoreBlack: true,
        staticEnabled: false,
        staticIntensity: 1.0
      };
    }

    function ensureStageItemShader(item) {
      if (!item) return getDefaultStageItemShader();
      if (!item.shader || typeof item.shader !== 'object') {
        item.shader = getDefaultStageItemShader();
      } else {
        item.shader = { ...getDefaultStageItemShader(), ...item.shader };
      }
      return item.shader;
    }

    function syncStageShaderControls(item) {
      const box = document.getElementById('st-shader-fx-box');
      if (!box) return;
      const supportsShader = item && ['image', 'spritesheet', 'character', 'shape'].includes(item.type);
      box.classList.toggle('hidden', !supportsShader);
      if (!supportsShader) return;

      const fx = item.shader ? ensureStageItemShader(item) : getDefaultStageItemShader();
      const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
      const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

      const titleEl = document.getElementById('st-shader-fx-title');
      if (titleEl) {
        titleEl.textContent = item.type === 'character'
          ? 'CHARACTER / STAGE SHADER FX'
          : 'STAGE LAYER SHADER / COLOR FX';
      }

      setVal('st-fx-blur', fx.blur ?? 0);
      setVal('st-fx-hue', fx.hue ?? 0);
      setVal('st-fx-saturation', fx.saturation ?? 0);
      setVal('st-fx-brightness', fx.brightness ?? 0);
      setVal('st-fx-contrast', fx.contrast ?? 0);
      setChk('st-fx-bloom-enabled', fx.bloomEnabled);
      setVal('st-fx-bloom-intensity', fx.bloomIntensity ?? 0.45);
      setVal('st-fx-bloom-radius', fx.bloomRadius ?? 16);
      setChk('st-fx-tint-enabled', Boolean(fx.tintEnabled));
      setVal('st-fx-tint-color', fx.tintColor || '#2e1a47');
      setVal('st-fx-tint-alpha', fx.tintAlpha ?? 0.25);
      setChk('st-fx-rim-enabled', fx.rimEnabled);
      setVal('st-fx-rim-color', fx.rimColor || '#e2e8f0');
      setVal('st-fx-rim-angle', fx.rimAngle ?? -90);
      setVal('st-fx-rim-distance', fx.rimDistance ?? 4);
      setVal('st-fx-rim-feather', fx.rimFeather ?? 1.5);
      setVal('st-fx-rim-intensity', fx.rimIntensity ?? 0.75);
      setVal('st-fx-rim-threshold', fx.rimThreshold ?? 0.1);
      setChk('st-fx-ignore-black', fx.ignoreBlack !== false);
      setChk('st-fx-static-enabled', fx.staticEnabled);
      setVal('st-fx-static-intensity', fx.staticIntensity ?? 1);
    }

    let stageShaderEditInProgress = false;
    function ensureStageShaderInspectorUI() {
      const formEl = document.getElementById('stage-prop-form');
      if (!formEl || document.getElementById('st-shader-fx-box')) return;

      const box = document.createElement('div');
      box.id = 'st-shader-fx-box';
      box.className = 'space-y-2 rounded-xl border border-purple-500/40 bg-purple-950/25 p-2.5 text-xs';
      box.innerHTML = [
        '<div class="flex items-center justify-between">',
        '  <span id="st-shader-fx-title" class="font-bold text-purple-300">STAGE LAYER SHADER / COLOR FX</span>',
        '  <button type="button" id="btn-st-fx-reset" class="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-700 hover:text-white">Reset</button>',
        '</div>',
        '<p class="text-[10px] text-slate-400">Saved on this stage slot so any swapped character inherits these lighting effects automatically.</p>',
        '<div class="grid grid-cols-2 gap-2">',
        '  <label class="block text-[10px] text-slate-300">DOF / Sprite Blur (px)',
        '    <input id="st-fx-blur" type="number" min="0" max="40" step="0.5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Hue (°)',
        '    <input id="st-fx-hue" type="number" min="-180" max="180" step="1" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Saturation (%)',
        '    <input id="st-fx-saturation" type="number" min="-100" max="100" step="1" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Brightness (%)',
        '    <input id="st-fx-brightness" type="number" min="-100" max="100" step="1" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300 col-span-2">Contrast (%)',
        '    <input id="st-fx-contrast" type="number" min="-100" max="100" step="1" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '</div>',
        '<div class="border-t border-slate-800 pt-2 space-y-1.5">',
        '  <label class="flex items-center gap-2 text-[11px] font-bold text-cyan-200 cursor-pointer">',
        '    <input id="st-fx-bloom-enabled" type="checkbox" class="h-3.5 w-3.5 accent-cyan-400" />',
        '    <span>Bloom Glow</span>',
        '  </label>',
        '  <div class="grid grid-cols-2 gap-2">',
        '    <label class="block text-[10px] text-slate-300">Bloom Glow (0–1)',
        '      <input id="st-fx-bloom-intensity" type="number" min="0" max="1" step="0.05" value="0.45" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '    </label>',
        '    <label class="block text-[10px] text-slate-300">Bloom Radius (px)',
        '      <input id="st-fx-bloom-radius" type="number" min="2" max="60" step="1" value="16" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '    </label>',
        '  </div>',
        '</div>',
        '<div class="border-t border-slate-800 pt-2 space-y-1.5">',
        '  <div class="flex items-center justify-between gap-2">',
        '    <label class="flex items-center gap-2 text-[11px] font-bold text-pink-200 cursor-pointer">',
        '      <input id="st-fx-tint-enabled" type="checkbox" class="h-3.5 w-3.5 accent-pink-400" />',
        '      <span>Color Tint</span>',
        '    </label>',
        '    <input id="st-fx-tint-color" type="color" value="#2e1a47" class="h-6 w-12 cursor-pointer rounded border border-slate-700 bg-black" />',
        '  </div>',
        '  <label class="block text-[10px] text-slate-300">Tint Strength (0–1)',
        '    <input id="st-fx-tint-alpha" type="number" min="0" max="1" step="0.05" value="0.25" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '</div>',
        '<div class="border-t border-slate-800 pt-2 space-y-1.5">',
        '  <div class="flex items-center justify-between gap-2">',
        '    <label class="flex items-center gap-2 text-[11px] font-bold text-amber-200 cursor-pointer">',
        '      <input id="st-fx-rim-enabled" type="checkbox" class="h-3.5 w-3.5 accent-amber-400" />',
        '      <span>Rim Light</span>',
        '    </label>',
        '    <input id="st-fx-rim-color" type="color" value="#e2e8f0" class="h-6 w-12 cursor-pointer rounded border border-slate-700 bg-black" />',
        '  </div>',
        '  <div class="grid grid-cols-2 gap-1.5">',
        '    <label class="block text-[10px] text-slate-300">Angle (°)',
        '      <input id="st-fx-rim-angle" type="number" min="-180" max="180" step="5" value="-90" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '    </label>',
        '    <label class="block text-[10px] text-slate-300">Width (px)',
        '      <input id="st-fx-rim-distance" type="number" min="1" max="40" step="1" value="4" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '    </label>',
        '    <label class="block text-[10px] text-slate-300">Rim Blur (px)',
        '      <input id="st-fx-rim-feather" type="number" min="0" max="20" step="0.5" value="1.5" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '    </label>',
        '    <label class="block text-[10px] text-slate-300">Glow (0–1)',
        '      <input id="st-fx-rim-intensity" type="number" min="0" max="1" step="0.05" value="0.75" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '    </label>',
        '    <label class="block text-[10px] text-slate-300 col-span-2">Threshold (0–1, GF: 0.1, KB: 0.25)',
        '      <input id="st-fx-rim-threshold" type="number" min="0" max="1" step="0.01" value="0.1" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '    </label>',
        '  </div>',
        '  <label class="flex items-center gap-2 pt-1 text-[11px] text-slate-200 cursor-pointer">',
        '    <input id="st-fx-ignore-black" type="checkbox" checked class="h-3.5 w-3.5 accent-amber-400" />',
        '    <span>Keep Black Lineart Dark (Exclude Black)</span>',
        '  </label>',
        '</div>',
        '<div class="border-t border-slate-800 pt-2 space-y-1.5">',
        '  <label class="flex items-center justify-between gap-2 text-[11px] font-bold text-cyan-200 cursor-pointer">',
        '    <span>TV Static / Noise (static.frag)</span>',
        '    <input id="st-fx-static-enabled" type="checkbox" class="h-3.5 w-3.5 accent-cyan-400" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Static Opacity / Mix (0–1)',
        '    <input id="st-fx-static-intensity" type="number" min="0" max="1" step="0.05" value="1" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '</div>'
      ].join('');

      const blendWrap = document.getElementById('st-blend-mode-wrap');
      if (blendWrap) blendWrap.insertAdjacentElement('afterend', box);
      else formEl.appendChild(box);

      document.getElementById('btn-st-fx-reset').addEventListener('click', () => {
        const item = getSelectedStageItem();
        if (!item) return;
        recordStudioHistory();
        delete item.shader;
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        syncStageShaderControls(item);
        renderStageEditorCanvas();
      });

      const bindings = [['st-fx-blur', 'blur', 'num'],
        ['st-fx-hue', 'hue', 'num'],
        ['st-fx-saturation', 'saturation', 'num'],
        ['st-fx-brightness', 'brightness', 'num'],
        ['st-fx-contrast', 'contrast', 'num'],
        ['st-fx-bloom-enabled', 'bloomEnabled', 'bool'],
        ['st-fx-bloom-intensity', 'bloomIntensity', 'num'],
        ['st-fx-bloom-radius', 'bloomRadius', 'num'],
        ['st-fx-tint-enabled', 'tintEnabled', 'bool'],
        ['st-fx-tint-color', 'tintColor', 'str'],
        ['st-fx-tint-alpha', 'tintAlpha', 'num'],
        ['st-fx-rim-enabled', 'rimEnabled', 'bool'],
        ['st-fx-rim-color', 'rimColor', 'str'],
        ['st-fx-rim-angle', 'rimAngle', 'num'],
        ['st-fx-rim-distance', 'rimDistance', 'num'],
        ['st-fx-rim-feather', 'rimFeather', 'num'],
        ['st-fx-rim-intensity', 'rimIntensity', 'num'],
        ['st-fx-rim-threshold', 'rimThreshold', 'num'],
        ['st-fx-ignore-black', 'ignoreBlack', 'bool'],
        ['st-fx-static-enabled', 'staticEnabled', 'bool'],
        ['st-fx-static-intensity', 'staticIntensity', 'num']
      ];
        bindings.forEach(([id, key, type]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener(type === 'bool' ? 'change' : 'input', () => {
        const item = getSelectedStageItem();
        if (!item) return;
        if (!stageShaderEditInProgress) {
        recordStudioHistory();
        stageShaderEditInProgress = true;
        }
        const fx = ensureStageItemShader(item);
        if (type === 'bool') {
        fx[key] = el.checked;
        if (key === 'tintEnabled' && el.checked && !(fx.tintAlpha > 0)) {
        fx.tintAlpha = 0.25;
        document.getElementById('st-fx-tint-alpha').value = 0.25;
        }
        if (key === 'tintEnabled' && !el.checked) {
        fx.tintAlpha = 0;
        document.getElementById('st-fx-tint-alpha').value = 0;
        }
        } else if (type === 'num') {
        const raw = String(el.value).trim();
        if (raw === '' || raw === '-' || raw === '+') return;
        const val = Number(raw);
        if (!Number.isFinite(val)) return;
        fx.deltaScale = true;
        fx[key] = val;
        if (key === 'tintAlpha') {
        fx.tintEnabled = val > 0;
        document.getElementById('st-fx-tint-enabled').checked = fx.tintEnabled;
        }
        } else {
        fx[key] = el.value;
        }
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        renderStageEditorCanvas();
        });
        el.addEventListener('change', () => { stageShaderEditInProgress = false; });
        el.addEventListener('blur', () => { stageShaderEditInProgress = false; });
        });
        }

    function syncStageFogControls(item) {
      const box = document.getElementById('st-fog-motion-box');
      if (!box) return;
      const isImage = Boolean(item && item.type === 'image');
      box.classList.toggle('hidden', !isImage);
      if (!isImage) return;

      const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
      const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = Boolean(val); };

      setChk('st-fog-tile-x', item.tileX);
      setChk('st-fog-tile-y', item.tileY);
      setVal('st-fog-tile-gap-x', Number(item.tileGapX) || 0);
      setVal('st-fog-tile-gap-y', Number(item.tileGapY) || 0);
      setVal('st-fog-vel-x', Number(item.velocityX) || 0);
      setVal('st-fog-vel-y', Number(item.velocityY) || 0);
      setVal('st-fog-bob-speed', Number(item.bobSpeed) || 0);
      setVal('st-fog-bob-amp', Number(item.bobAmplitude) || 0);
      setVal('st-fog-sway-speed', Number(item.swaySpeed) || 0);
      setVal('st-fog-sway-amp', Number(item.swayAmplitude) || 0);
      setVal('st-fog-phase', Number(item.bobPhase) || 0);
      setChk('st-fog-bop-enabled', item.bopEnabled);
      setVal('st-fog-bop-angle', Number.isFinite(Number(item.bopAngle)) ? Number(item.bopAngle) : 12);
      setVal('st-fog-bop-shift-x', Number(item.bopStepShiftX) || 0);
      setVal('st-fog-bop-shift-y', Number(item.bopStepShiftY) || 0);
    }

    let stageFogEditInProgress = false;
    function ensureStageFogInspectorUI() {
      const formEl = document.getElementById('stage-prop-form');
      if (!formEl || document.getElementById('st-fog-motion-box')) return;

      const box = document.createElement('div');
      box.id = 'st-fog-motion-box';
      box.className = 'hidden space-y-2 rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-2.5 text-xs';
      box.innerHTML = [
        '<div class="flex items-center justify-between">',
        '  <span class="font-bold text-cyan-300">FOG / BACKDROP MOTION</span>',
        '  <button type="button" id="btn-st-fog-reset" class="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-700 hover:text-white">Reset</button>',
        '</div>',
        '<div class="grid grid-cols-2 gap-1.5">',
        '  <label class="flex items-center gap-1.5 text-[11px] font-bold text-cyan-100 cursor-pointer">',
        '    <input id="st-fog-tile-x" type="checkbox" class="h-3.5 w-3.5 accent-cyan-400" />',
        '    <span>Tile X (Horizontal)</span>',
        '  </label>',
        '  <label class="flex items-center gap-1.5 text-[11px] font-bold text-cyan-100 cursor-pointer">',
        '    <input id="st-fog-tile-y" type="checkbox" class="h-3.5 w-3.5 accent-cyan-400" />',
        '    <span>Tile Y (Vertical)</span>',
        '  </label>',
        '</div>',
        '<div class="grid grid-cols-2 gap-1.5">',
        '  <label class="block text-[10px] text-slate-300">Velocity X (px/s)',
        '    <input id="st-fog-vel-x" type="number" min="-3000" max="3000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Velocity Y (px/s)',
        '    <input id="st-fog-vel-y" type="number" min="-3000" max="3000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Bob Speed (Y)',
        '    <input id="st-fog-bob-speed" type="number" min="0" max="20" step="0.05" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Bob Height (px)',
        '    <input id="st-fog-bob-amp" type="number" min="0" max="1000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Sway Speed (X)',
        '    <input id="st-fog-sway-speed" type="number" min="0" max="20" step="0.05" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Sway Width (px)',
        '    <input id="st-fog-sway-amp" type="number" min="0" max="1000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Tile Spacing X (px)',
        '    <input id="st-fog-tile-gap-x" type="number" min="-500" max="3000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Tile Spacing Y (px)',
        '    <input id="st-fog-tile-gap-y" type="number" min="-500" max="3000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300 col-span-2">Wave Phase Offset (s)',
        '    <input id="st-fog-phase" type="number" min="-60" max="60" step="0.25" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="flex items-center gap-1.5 text-[11px] font-bold text-amber-200 cursor-pointer col-span-2 pt-1 border-t border-cyan-500/30">',
        '    <input id="st-fog-bop-enabled" type="checkbox" class="h-3.5 w-3.5 accent-amber-400" />',
        '    <span>Beat Bop (Rotate Left → Shift → Rotate Right → Shift)</span>',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300 col-span-2">Bop Rotation Angle (°)',
        '    <input id="st-fog-bop-angle" type="number" min="-180" max="180" step="1" value="12" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Between-Beat Shift X (px)',
        '    <input id="st-fog-bop-shift-x" type="number" min="-2000" max="2000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] text-slate-300">Between-Beat Shift Y (px)',
        '    <input id="st-fog-bop-shift-y" type="number" min="-2000" max="2000" step="5" value="0" class="mt-0.5 w-full rounded border border-slate-700 bg-black px-1.5 py-1 text-xs text-white" />',
        '  </label>',
        '</div>'
      ].join('');

      const shaderBox = document.getElementById('st-shader-fx-box');
      if (shaderBox) shaderBox.insertAdjacentElement('afterend', box);
      else formEl.appendChild(box);

      document.getElementById('btn-st-fog-reset').addEventListener('click', () => {
        const item = getSelectedStageItem();
        if (!item) return;
        recordStudioHistory();
        delete item.tileX;
        delete item.tileY;
        delete item.velocityX;
        delete item.velocityY;
        delete item.bobSpeed;
        delete item.bobAmplitude;
        delete item.swaySpeed;
        delete item.swayAmplitude;
        delete item.bobPhase;
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        syncStageFogControls(item);
        renderStageEditorCanvas();
      });

      const fogBindings = [
        ['st-fog-tile-x', 'tileX', 'bool'],
        ['st-fog-tile-y', 'tileY', 'bool'],
        ['st-fog-tile-gap-x', 'tileGapX', 'num'],
        ['st-fog-tile-gap-y', 'tileGapY', 'num'],
        ['st-fog-vel-x', 'velocityX', 'num'],
        ['st-fog-vel-y', 'velocityY', 'num'],
        ['st-fog-bob-speed', 'bobSpeed', 'num'],
        ['st-fog-bob-amp', 'bobAmplitude', 'num'],
        ['st-fog-sway-speed', 'swaySpeed', 'num'],
        ['st-fog-sway-amp', 'swayAmplitude', 'num'],
        ['st-fog-phase', 'bobPhase', 'num'],
        ['st-fog-bop-enabled', 'bopEnabled', 'bool'],
        ['st-fog-bop-angle', 'bopAngle', 'num'],
        ['st-fog-bop-shift-x', 'bopStepShiftX', 'num'],
        ['st-fog-bop-shift-y', 'bopStepShiftY', 'num']
      ];

      fogBindings.forEach(([id, key, type]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener(type === 'bool' ? 'change' : 'input', () => {
          const item = getSelectedStageItem();
          if (!item) return;
          if (!stageFogEditInProgress) {
            recordStudioHistory();
            stageFogEditInProgress = true;
          }
          if (type === 'bool') {
            item[key] = el.checked;
          } else {
            const raw = String(el.value).trim();
            if (raw === '' || raw === '-' || raw === '+') return;
            const val = Number(raw);
            if (!Number.isFinite(val)) return;
            item[key] = val;
          }
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageEditorCanvas();
        });
        el.addEventListener('change', () => { stageFogEditInProgress = false; });
        el.addEventListener('blur', () => { stageFogEditInProgress = false; });
      });
    }

    // Add Shape to Stage
    document.querySelectorAll('.btn-add-stage-shape').forEach(btn => {
      btn.addEventListener('click', () => {
        ensureSongStageInitialized();
        const shape = btn.dataset.stageShape;
        const newItem = {
          id: 'st-shape-' + Date.now() + '-' + Math.floor(Math.random() * 999),
          type: 'shape',
          shape,
          name: `${shape.charAt(0).toUpperCase() + shape.slice(1)} Layer`,
          x: 640,
          y: 360,
          scaleX: shape === 'line' ? 3.5 : 1.8,
          scaleY: shape === 'line' ? 1.0 : 1.8,
          scrollX: 1,
          scrollY: 1,
          rotation: 0,
          cornerRadius: 0,
          opacity: 1,
          fillColor: '#ff2a85',
          strokeColor: '#0b0814',
          hasOutline: true,
          strokeWidth: 4,
          gradientEnabled: false,
          gradientColor: '#00f0ff',
          gradientAngle: 0,
          antialias: true,
          cropped: false,
          cropDir: 'top'
        };
        recordStudioHistory();
        AppState.activeSong.customStage.items.push(newItem);
        AppState.activeSong.customStage.modified = true;
        EditorState.selectedStageId = newItem.id;
        updateStudioCustomBadge();
        renderStageLayerList();
        syncStagePropPanel();
        SoundEngine.playMenuSFX('confirm');
      });
    });

    function normalizeEditorAssetUrl(value, label) {
      const normalizedValue = normalizeGitHubAudioUrl(value);
      let parsed;
      try {
        parsed = new URL(normalizedValue);
      } catch {
        throw new Error(`${label} must be a complete URL.`);
      }
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`${label} must use HTTP or HTTPS.`);
      return parsed.href;
    }

    document.getElementById('btn-stage-add-image').addEventListener('click', () => {
      try {
        const url = normalizeEditorAssetUrl(document.getElementById('stage-image-url').value.trim(), 'Image URL');
        document.getElementById('stage-image-url').value = url;
        ensureSongStageInitialized();
        recordStudioHistory();
        const item = {
          id: `st-image-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          type: 'image',
          name: 'Image Layer',
          url,
          x: 640,
          y: 360,
          scaleX: 1,
          scaleY: 1,
          opacity: 1
        };
        getImageAsset(url);
        AppState.activeSong.customStage.items.push(item);
        AppState.activeSong.customStage.modified = true;
        EditorState.selectedStageId = item.id;
        updateStudioCustomBadge();
        renderStageLayerList();
        syncStagePropPanel();
      } catch (error) {
        showToast(`Could not add image: ${error.message}`, '#ff3355');
      }
    });

    function ensureStageVideoInspectorUI() {
      const spriteBtn = document.getElementById('btn-stage-add-spritesheet');
      if (spriteBtn && !document.getElementById('btn-stage-add-video')) {
        const addVidBtn = document.createElement('button');
        addVidBtn.type = 'button';
        addVidBtn.id = 'btn-stage-add-video';
        addVidBtn.className = spriteBtn.className;
        addVidBtn.textContent = '+ Video Background';
        addVidBtn.addEventListener('click', () => {
          const song = AppState.activeSong;
          if (!song) return;
          if (typeof ensureSongStageInitialized === 'function') {
            ensureSongStageInitialized(song);
          } else if (!song.customStage || !Array.isArray(song.customStage.items)) {
            song.customStage = { modified: true, items: [] };
          }
          recordStudioHistory();
          const item = {
            id: `st-video-${Date.now()}-${Math.floor(Math.random() * 999)}`,
            type: 'video',
            name: 'Video Background',
            url: '',
            videoName: '',
            width: 1280,
            height: 720,
            looping: true,
            playAudio: false,
            playByDefault: true,
            x: 640,
            y: 360,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            opacity: 1
          };
          // Insert right after builtInBg so it acts as a background layer by default
          const items = song.customStage.items;
          const bgIdx = items.findIndex(it => it.type === 'builtInBg');
          items.splice(bgIdx >= 0 ? bgIdx + 1 : 0, 0, item);
          song.customStage.modified = true;
          EditorState.selectedStageId = item.id;
          updateStudioCustomBadge();
          renderStageLayerList();
          syncStagePropPanel();
          SoundEngine.playMenuSFX('confirm');
        });
        spriteBtn.insertAdjacentElement('afterend', addVidBtn);
      }

      const spriteProps = document.getElementById('st-sprite-props');
      if (spriteProps && !document.getElementById('st-video-props')) {
        const box = document.createElement('div');
        box.id = 'st-video-props';
        box.className = 'hidden space-y-2 rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-2.5 text-xs';
        box.innerHTML = `
          <div class="font-bold text-cyan-300">Video Background Settings</div>
          <label class="block w-full cursor-pointer rounded-lg border border-cyan-500/70 bg-cyan-950/60 px-2.5 py-1.5 text-center font-bold text-cyan-200 hover:bg-cyan-900/70 truncate">
            <span id="st-prop-video-file-label">Choose Local Video (.mp4/.webm)...</span>
            <input id="st-prop-video-file" type="file" accept="video/mp4,video/webm,video/ogg,video/*" class="hidden" />
          </label>
          <input id="st-prop-video-url" type="text" placeholder="Or direct .mp4 / .webm / GitHub URL" class="w-full rounded-lg border border-slate-700 bg-black/70 px-2 py-1.5 text-xs text-white" />
          <div class="grid grid-cols-2 gap-2">
            <label class="block text-[11px] text-slate-300">Width (px)
              <input id="st-prop-video-w" type="number" min="1" max="8192" step="1" class="mt-1 w-full rounded-lg border border-slate-700 bg-black/70 px-2 py-1 text-xs text-white" />
            </label>
            <label class="block text-[11px] text-slate-300">Height (px)
              <input id="st-prop-video-h" type="number" min="1" max="8192" step="1" class="mt-1 w-full rounded-lg border border-slate-700 bg-black/70 px-2 py-1 text-xs text-white" />
            </label>
          </div>
          <label class="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input id="st-prop-video-loop" type="checkbox" class="h-4 w-4 accent-cyan-400" />
            <span>Looping</span>
          </label>
          <label class="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input id="st-prop-video-audio" type="checkbox" class="h-4 w-4 accent-cyan-400" />
            <span>Play Audio</span>
          </label>
          <label class="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input id="st-prop-video-default" type="checkbox" class="h-4 w-4 accent-cyan-400" />
            <span>Play By Default</span>
          </label>
        `;
        spriteProps.insertAdjacentElement('afterend', box);

        document.getElementById('st-prop-video-file').addEventListener('change', e => {
          const item = getSelectedStageItem();
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!item || item.type !== 'video' || !file) return;
          recordStudioHistory();
          item.url = URL.createObjectURL(file);
          item.videoName = file.name;
          AppState.activeSong.customStage.modified = true;
          if (typeof StageVideoController !== 'undefined') {
            StageVideoController.syncElementSettings(item, AppState.activeSong, true);
          }
          updateStudioCustomBadge();
          syncStagePropPanel();
          showToast(`Loaded stage video: ${file.name}`, '#26ff6b');
        });

        document.getElementById('st-prop-video-url').addEventListener('change', e => {
          const item = getSelectedStageItem();
          if (!item || item.type !== 'video') return;
          const raw = e.target.value.trim();
          if (!raw) {
            recordStudioHistory();
            item.url = '';
            item.videoName = '';
            AppState.activeSong.customStage.modified = true;
            updateStudioCustomBadge();
            syncStagePropPanel();
            return;
          }
          if (typeof extractYouTubeID === 'function' && extractYouTubeID(raw)) {
            showToast('YouTube links are not supported for stage video elements. Use a direct video file.', '#ff3355');
            e.target.value = '';
            return;
          }
          try {
            const normalized = normalizeEditorAssetUrl(raw, 'Video URL');
            recordStudioHistory();
            item.url = normalized;
            item.videoName = decodeURIComponent(normalized.split('/').pop().split('?')[0]);
            AppState.activeSong.customStage.modified = true;
            if (typeof StageVideoController !== 'undefined') {
              StageVideoController.syncElementSettings(item, AppState.activeSong, true);
            }
            updateStudioCustomBadge();
            syncStagePropPanel();
            showToast('Updated stage video URL!', '#26ff6b');
          } catch (error) {
            showToast(error.message, '#ff3355');
          }
        });

        ['st-prop-video-w', 'st-prop-video-h'].forEach(id => {
          document.getElementById(id).addEventListener('input', () => {
            const item = getSelectedStageItem();
            if (!item || item.type !== 'video') return;
            const w = parseFloat(document.getElementById('st-prop-video-w').value);
            const h = parseFloat(document.getElementById('st-prop-video-h').value);
            if (Number.isFinite(w) && w > 0) item.width = Math.round(w);
            if (Number.isFinite(h) && h > 0) item.height = Math.round(h);
            AppState.activeSong.customStage.modified = true;
            updateStudioCustomBadge();
          });
        });

        [
          ['st-prop-video-loop', 'looping'],
          ['st-prop-video-audio', 'playAudio'],
          ['st-prop-video-default', 'playByDefault']
        ].forEach(([id, key]) => {
          document.getElementById(id).addEventListener('change', e => {
            const item = getSelectedStageItem();
            if (!item || item.type !== 'video') return;
            recordStudioHistory();
            item[key] = e.target.checked;
            AppState.activeSong.customStage.modified = true;
            if (typeof StageVideoController !== 'undefined') {
              StageVideoController.syncElementSettings(item, AppState.activeSong, key === 'playByDefault');
            }
            updateStudioCustomBadge();
          });
        });
      }
    }
    ensureStageVideoInspectorUI();

    document.getElementById('btn-stage-add-spritesheet').addEventListener('click', () => {
      ensureSongStageInitialized();
      recordStudioHistory();
      const item = {
        id: `st-sprite-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        type: 'spritesheet',
        name: 'XML Spritesheet',
        xmlUrl: '',
        pngUrl: '',
        animations: {},
        defaultAnimation: '',
        looping: true,
        frameRate: 24,
        flipX: false,
        x: 640,
        y: 360,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        opacity: 1,
        _startedAt: performance.now() / 1000
      };
      AppState.activeSong.customStage.items.push(item);
      AppState.activeSong.customStage.modified = true;
      EditorState.selectedStageId = item.id;
      updateStudioCustomBadge();
      renderStageLayerList();
      syncStagePropPanel();
      SoundEngine.playMenuSFX('confirm');
    });

    document.getElementById('btn-st-load-sprite').addEventListener('click', async () => {
      const item = getSelectedStageItem();
      if (!item || item.type !== 'spritesheet') return;

      const btn = document.getElementById('btn-st-load-sprite');
      const statusEl = document.getElementById('st-prop-sprite-status');
      btn.disabled = true;

      try {
        const xmlUrl = normalizeEditorAssetUrl(
          document.getElementById('st-prop-sprite-xml').value.trim(),
          'XML / Animation.json URL'
        );

        const pngUrl = normalizeEditorAssetUrl(
          document.getElementById('st-prop-sprite-png').value.trim(),
          'PNG URL'
        );

        document.getElementById('st-prop-sprite-xml').value = xmlUrl;
        document.getElementById('st-prop-sprite-png').value = pngUrl;

        const isAtlas = /Animation\.json(?:[?#]|$)/i.test(xmlUrl);

        let animations;
        let animationPrefixes = {};
        let atlasFrames = [];
        let atlasData = null;
        let frameRate = 24;
        let animNames;

        if (isAtlas) {
          statusEl.textContent = 'Loading FlxAnimate Texture Atlas...';

          const mapUrl = pngUrl.replace(/\.png([?#].*)?$/i, '.json$1');

          if (mapUrl === pngUrl) {
            throw new Error('Could not determine spritemap1.json URL.');
          }

          const fetchAnimUrl = normalizeGitHubAudioUrl(xmlUrl);
          const fetchMapUrl = normalizeGitHubAudioUrl(mapUrl);

          const [animRes, mapRes] = await Promise.all([
            fetch(fetchAnimUrl),
            fetch(fetchMapUrl)
          ]);

          if (!animRes.ok) throw new Error(`Animation.json failed (${animRes.status}).`);
          if (!mapRes.ok) throw new Error(`spritemap1.json failed (${mapRes.status}).`);

          const animJson = await animRes.json();
          const mapJson = await mapRes.json();

          const parsed = parseAnimateTextureAtlas(animJson, mapJson, pngUrl);

          animations = parsed.animations;
          atlasData = parsed.atlasData;
          frameRate = parsed.frameRate || 24;

          animNames = Object.keys(animations).filter(
            name => Array.isArray(animations[name]) && animations[name].length
          );
        } else {
          statusEl.textContent = 'Loading Sparrow XML and PNG...';

          const fetchXmlUrl = normalizeGitHubAudioUrl(xmlUrl);
          const response = await fetch(fetchXmlUrl);

          if (!response.ok) throw new Error(`Could not load XML (${response.status}).`);

          const parsed = parseSparrowAtlas(await response.text());

          animations = parsed.animations;
          animationPrefixes = parsed.animationPrefixes;
          atlasFrames = parsed.frames;

          animNames = Object.keys(animations).filter(
            name => Array.isArray(animations[name]) && animations[name].length
          );
        }

        if (!animNames.length) {
          throw new Error('No animations were found.');
        }

        const imageAsset = getImageAsset(pngUrl);

        if (!imageAsset) throw new Error('Invalid sprite PNG URL.');
        if (imageAsset.failed) throw new Error('Could not load the sprite PNG.');

        if (!imageAsset.loaded) {
          await new Promise((resolve, reject) => {
            imageAsset.image.addEventListener('load', resolve, { once: true });
            imageAsset.image.addEventListener(
              'error',
              () => reject(new Error('Could not load the sprite PNG.')),
              { once: true }
            );
          });
        }

        recordStudioHistory();

        item.xmlUrl = xmlUrl;
        item.pngUrl = pngUrl;
        item.animations = animations;
        item.animationPrefixes = animationPrefixes;
        item.atlasFrames = atlasFrames;
        item.isTextureAtlas = isAtlas;
        item.atlasData = atlasData;
        item.frameRate = frameRate;

        item.defaultAnimation = animNames.includes(item.defaultAnimation)
          ? item.defaultAnimation
          : animNames[0];

        item._startedAt = performance.now() / 1000;

        AppState.activeSong.customStage.modified = true;

        updateStudioCustomBadge();
        renderStageLayerList();
        syncStagePropPanel();

        SoundEngine.playMenuSFX('confirm');

        showToast(
          `Loaded ${animNames.length} ${isAtlas ? 'FlxAnimate' : 'Sparrow'} animations!`,
          '#26ff6b'
        );
      } catch (error) {
        statusEl.textContent = error.message;
        showToast(`Could not load sprite sheet: ${error.message}`, '#ff3355');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('st-prop-sprite-anim').addEventListener('change', (e) => {
      const item = getSelectedStageItem();
      if (!item || item.type !== 'spritesheet') return;
      recordStudioHistory();
      item.defaultAnimation = e.target.value;
      item._startedAt = performance.now() / 1000;
      AppState.activeSong.customStage.modified = true;
      updateStudioCustomBadge();
    });

    document.getElementById('st-prop-sprite-loop').addEventListener('change', (e) => {
      const item = getSelectedStageItem();
      if (!item || item.type !== 'spritesheet') return;
      recordStudioHistory();
      item.looping = e.target.checked;
      item._startedAt = performance.now() / 1000;
      AppState.activeSong.customStage.modified = true;
      updateStudioCustomBadge();
    });

    document.getElementById('st-prop-sprite-fps').addEventListener('input', (e) => {
      const item = getSelectedStageItem();
      if (!item || item.type !== 'spritesheet') return;
      const fps = Number(e.target.value);
      if (!Number.isFinite(fps) || fps < 1 || fps > 120) return;
      item.frameRate = fps;
      AppState.activeSong.customStage.modified = true;
      updateStudioCustomBadge();
    });

    document.getElementById('st-prop-sprite-flipx').addEventListener('change', (e) => {
      const item = getSelectedStageItem();
      if (!item || item.type !== 'spritesheet') return;
      recordStudioHistory();
      item.flipX = e.target.checked;
      AppState.activeSong.customStage.modified = true;
      updateStudioCustomBadge();
    });

    // Stage Property Input Listeners
    let stagePropertyEditInProgress = false;
    ['st-prop-name', 'st-prop-x', 'st-prop-y', 'st-prop-sx', 'st-prop-sy', 'st-prop-scrollx', 'st-prop-scrolly', 'st-prop-rot', 'st-prop-radius', 'st-prop-opacity', 'st-prop-fill', 'st-prop-stroke', 'st-prop-has-outline', 'st-prop-stroke-w', 'st-prop-gradient-enabled', 'st-prop-gradient-color', 'st-prop-gradient-angle', 'st-prop-antialias', 'st-prop-cropped', 'st-prop-crop-dir', 'st-prop-url'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const activeGroup = getSelectedStageGroup();
        if (activeGroup) {
          const members = getStageGroupMemberItems(activeGroup);
          if (!members.length) return;
          if (!stagePropertyEditInProgress) {
            recordStudioHistory();
            stagePropertyEditInProgress = true;
          }
          if (id === 'st-prop-name') {
            activeGroup.name = document.getElementById('st-prop-name').value || activeGroup.name;
          } else if (id === 'st-prop-x') {
            const curAvgX = Math.round(members.reduce((s, m) => s + (Number(m.x) || 0), 0) / members.length);
            const nextAvgX = parseFloat(document.getElementById('st-prop-x').value);
            if (Number.isFinite(nextAvgX)) {
              const dx = nextAvgX - curAvgX;
              members.forEach(m => { m.x = Math.round((Number(m.x) || 0) + dx); });
            }
          } else if (id === 'st-prop-y') {
            const curAvgY = Math.round(members.reduce((s, m) => s + (Number(m.y) || 0), 0) / members.length);
            const nextAvgY = parseFloat(document.getElementById('st-prop-y').value);
            if (Number.isFinite(nextAvgY)) {
              const dy = nextAvgY - curAvgY;
              members.forEach(m => { m.y = Math.round((Number(m.y) || 0) + dy); });
            }
          } else if (id === 'st-prop-opacity') {
            const op = parseFloat(document.getElementById('st-prop-opacity').value);
            if (Number.isFinite(op)) {
              members.forEach(m => { m.opacity = op; });
              document.getElementById('st-prop-opacity-val').textContent = `${Math.round(op * 100)}%`;
            }
          } else if (id === 'st-prop-scrollx' || id === 'st-prop-scrolly') {
            const sx = parseFloat(document.getElementById('st-prop-scrollx')?.value);
            const sy = parseFloat(document.getElementById('st-prop-scrolly')?.value);
            members.forEach(m => {
              if (Number.isFinite(sx)) m.scrollX = sx;
              if (Number.isFinite(sy)) m.scrollY = sy;
            });
          }
          AppState.activeSong.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageLayerList();
          if (typeof syncEventControls === 'function') syncEventControls();
          return;
        }
        const item = getSelectedStageItem();
        if (!item) return;
        if (!stagePropertyEditInProgress) {
          recordStudioHistory();
          stagePropertyEditInProgress = true;
        }
        item.name = document.getElementById('st-prop-name').value || item.name;
        item.x = parseFloat(document.getElementById('st-prop-x').value) || 0;
        item.y = parseFloat(document.getElementById('st-prop-y').value) || 0;
        item.scaleX = parseFloat(document.getElementById('st-prop-sx').value) || 1;
        item.scaleY = parseFloat(document.getElementById('st-prop-sy').value) || 1;
        const scrollXVal = parseFloat(document.getElementById('st-prop-scrollx')?.value);
        const scrollYVal = parseFloat(document.getElementById('st-prop-scrolly')?.value);
        if (Number.isFinite(scrollXVal)) item.scrollX = scrollXVal;
        if (Number.isFinite(scrollYVal)) item.scrollY = scrollYVal;
        item.rotation = parseFloat(document.getElementById('st-prop-rot').value) || 0;
        item.cornerRadius = Math.max(0, parseFloat(document.getElementById('st-prop-radius').value) || 0);
        item.opacity = parseFloat(document.getElementById('st-prop-opacity').value);
        if (item.type === 'image') {
          try {
            item.url = normalizeEditorAssetUrl(document.getElementById('st-prop-url').value.trim(), 'Image URL');
            document.getElementById('st-prop-url').value = item.url;
            getImageAsset(item.url);
          } catch (error) {
            showToast(error.message, '#ff3355');
            return;
          }
        }
        document.getElementById('st-prop-opacity-val').textContent = `${Math.round(item.opacity * 100)}%`;

        if (item.type === 'shape') {
          item.fillColor = document.getElementById('st-prop-fill').value;
          item.strokeColor = document.getElementById('st-prop-stroke').value;
          item.hasOutline = document.getElementById('st-prop-has-outline').checked;
          item.strokeWidth = parseInt(document.getElementById('st-prop-stroke-w').value, 10) || 4;
          item.gradientEnabled = document.getElementById('st-prop-gradient-enabled').checked;
          item.gradientColor = document.getElementById('st-prop-gradient-color').value;
          item.gradientAngle = Math.max(0, Math.min(359, Number(document.getElementById('st-prop-gradient-angle').value) || 0));
          item.antialias = document.getElementById('st-prop-antialias').checked;
          document.getElementById('st-gradient-options').classList.toggle('hidden', !item.gradientEnabled);
          item.cropped = document.getElementById('st-prop-cropped').checked;
          item.cropDir = document.getElementById('st-prop-crop-dir').value;
          document.getElementById('st-crop-dir-wrap').classList.toggle('hidden', !item.cropped);
        }

        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        renderStageLayerList();
      });
      el.addEventListener('change', () => { stagePropertyEditInProgress = false; });
      el.addEventListener('blur', () => { stagePropertyEditInProgress = false; });
    });

    document.getElementById('btn-st-duplicate').addEventListener('click', () => {
      const item = getSelectedStageItem();
      if (!item || !['shape', 'image', 'spritesheet', 'video'].includes(item.type)) return;
      recordStudioHistory();
      const copy = JSON.parse(JSON.stringify(item));
      copy.id = 'st-layer-' + Date.now();
      copy.name = item.name + ' Copy';
      copy.x += 25;
      copy.y += 25;
      if (copy.type === 'spritesheet') copy._startedAt = performance.now() / 1000;
      AppState.activeSong.customStage.items.push(copy);
      AppState.activeSong.customStage.modified = true;
      EditorState.selectedStageId = copy.id;
      updateStudioCustomBadge();
      renderStageLayerList();
      syncStagePropPanel();
    });

    document.getElementById('btn-st-delete').addEventListener('click', () => {
      const item = getSelectedStageItem();
      if (!item || !['builtInBg', 'shape', 'image', 'spritesheet', 'video'].includes(item.type)) return;
      recordStudioHistory();
      const items = AppState.activeSong.customStage.items;
      const idx = items.indexOf(item);
      if (idx !== -1) items.splice(idx, 1);
      AppState.activeSong.customStage.modified = true;
      EditorState.selectedStageId = items.length > 0 ? items[items.length - 1].id : null;
      updateStudioCustomBadge();
      renderStageLayerList();
      syncStagePropPanel();
      renderStageEditorCanvas();
    });

    document.getElementById('btn-stage-reset').addEventListener('click', () => {
      recordStudioHistory();
      AppState.activeSong.customStage = createDefaultStageData(AppState.activeSong);
      EditorState.selectedStageId = AppState.activeSong.customStage.items[0].id;
      document.getElementById('select-stage-preset').value = AppState.activeSong.customStage.theme;
      editorCamPreview.stageTarget = 'center';
      editorCamPreview.stageX = DEFAULT_STAGE_CAM_POSITIONS.center.x;
      editorCamPreview.stageY = DEFAULT_STAGE_CAM_POSITIONS.center.y;
      editorCamPreview.stageLastTs = 0;
      syncStageCameraZoomControls(true);
      syncStageCamPosControls();
      fitEditorViewToStageCamera('stage');
      fitEditorViewToStageCamera('char');
      updateStudioCustomBadge();
      renderStageLayerList();
      syncStagePropPanel();
      showToast('Stage reset to default!', '#00f0ff');
    });

    const DEFAULT_STAGE_CAM_SPEED = 4;

    function getStageCamSpeed(song) {
      const val = Number(song?.customStage?.cameraSpeed);
      return Number.isFinite(val) && val > 0 ? val : DEFAULT_STAGE_CAM_SPEED;
    }

    function syncStageCameraZoomControls(forceInput = false) {
      const range = document.getElementById('stage-camera-zoom-range');
      const input = document.getElementById('stage-camera-zoom');
      const zoom = getStageCameraZoom(AppState.activeSong);
      if (range) range.value = zoom;
      if (input && (forceInput || document.activeElement !== input)) {
        input.value = Number(zoom.toFixed(2));
      }
      const speed = getStageCamSpeed(AppState.activeSong);
      const speedRange = document.getElementById('stage-camera-speed-range');
      const speedInput = document.getElementById('stage-camera-speed');
      if (speedRange) speedRange.value = speed;
      if (speedInput && (forceInput || document.activeElement !== speedInput)) {
        speedInput.value = Number(speed.toFixed(2));
      }
      const nbInp = document.getElementById('st-notes-burst-y-offset');
      if (nbInp && (forceInput || document.activeElement !== nbInp)) {
        const off = Number(AppState.activeSong?.customStage?.notesBurstYOffset);
        nbInp.value = Number.isFinite(off) ? off : 0;
      }
    }

    const stageCamSpeedRange = document.getElementById('stage-camera-speed-range');
    const stageCamSpeedInput = document.getElementById('stage-camera-speed');
    const stageCamSpeedReset = document.getElementById('btn-stage-camera-speed-reset');
    let stageCamSpeedEditInProgress = false;
    const applyStageCamSpeed = (rawValue, forceSync = false) => {
      ensureSongStageInitialized();
      const raw = Number(rawValue);
      if (!Number.isFinite(raw) || raw <= 0) {
        if (forceSync) syncStageCameraZoomControls(true);
        return;
      }
      if (!stageCamSpeedEditInProgress) {
        recordStudioHistory();
        stageCamSpeedEditInProgress = true;
      }
      const clamped = Math.max(0.1, Math.min(50, raw));
      AppState.activeSong.customStage.cameraSpeed = clamped;
      AppState.activeSong.customStage.modified = true;
      updateStudioCustomBadge();
      if (stageCamSpeedRange) stageCamSpeedRange.value = clamped;
      if (stageCamSpeedInput && (forceSync || document.activeElement !== stageCamSpeedInput)) {
        stageCamSpeedInput.value = Number(clamped.toFixed(2));
      }
      syncStageCameraZoomControls(forceSync);
    };
    if (stageCamSpeedRange) {
      stageCamSpeedRange.addEventListener('input', e => applyStageCamSpeed(e.target.value, true));
      stageCamSpeedRange.addEventListener('change', () => { stageCamSpeedEditInProgress = false; });
      stageCamSpeedRange.addEventListener('blur', () => { stageCamSpeedEditInProgress = false; });
    }
    if (stageCamSpeedInput) {
      stageCamSpeedInput.addEventListener('input', e => {
        if (e.target.value.trim() === '') return;
        applyStageCamSpeed(e.target.value, false);
      });
      stageCamSpeedInput.addEventListener('change', e => {
        stageCamSpeedEditInProgress = false;
        applyStageCamSpeed(e.target.value, true);
      });
      stageCamSpeedInput.addEventListener('blur', e => {
        stageCamSpeedEditInProgress = false;
        applyStageCamSpeed(e.target.value, true);
      });
    }
    if (stageCamSpeedReset) {
      stageCamSpeedReset.addEventListener('click', () => {
        ensureSongStageInitialized();
        recordStudioHistory();
        AppState.activeSong.customStage.cameraSpeed = DEFAULT_STAGE_CAM_SPEED;
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        syncStageCameraZoomControls(true);
      });
    }

    const DEFAULT_STAGE_CAM_POSITIONS = {
      opponent: { x: 460, y: 360 },
      center: { x: 640, y: 360 },
      player: { x: 820, y: 360 }
    };

    function ensureStageCameraPositions(song) {
      if (!song.customStage) ensureSongStageInitialized();
      if (!isLegacyCameraSystem(song)) {
        if (!song.customStage.cameraMode) song.customStage.cameraMode = 'vslice';
        if (!song.customStage.charCameraOffsets || typeof song.customStage.charCameraOffsets !== 'object') {
          song.customStage.charCameraOffsets = {
            opponent: { x: 150, y: -100 },
            player: { x: -100, y: -100 },
            gf: { x: 0, y: 0 }
          };
        }
        return song.customStage.charCameraOffsets;
      }
      if (!song.customStage.cameraPositions || typeof song.customStage.cameraPositions !== 'object') {
        song.customStage.cameraPositions = {
          opponent: { ...DEFAULT_STAGE_CAM_POSITIONS.opponent },
          center: { ...DEFAULT_STAGE_CAM_POSITIONS.center },
          player: { ...DEFAULT_STAGE_CAM_POSITIONS.player }
        };
      }
      return song.customStage.cameraPositions;
    }

    function ensureStageCameraModeSelector() {
      const legacyBtnRow = document.querySelector('.stage-cam-target-btn')?.parentElement;
      const focusBox = legacyBtnRow?.parentElement || document.getElementById('stage-cam-pos-x')?.parentElement?.parentElement?.parentElement;
      if (!focusBox || document.getElementById('stage-cam-version-wrap')) return;

      const versionWrap = document.createElement('div');
      versionWrap.id = 'stage-cam-version-wrap';
      versionWrap.className = 'space-y-1 pb-2 mb-2 border-b border-purple-500/30';
      versionWrap.innerHTML = `
        <label class="block text-[10px] font-bold text-amber-300">Camera System Version
          <select id="stage-cam-version-select" class="mt-1 w-full rounded-lg border border-amber-400/60 bg-black px-2 py-1 text-xs text-white">
            <option value="1">v1 — Legacy (Fixed Stage Coordinates + Center)</option>
            <option value="2">v2 — Character-Relative (V-Slice / Psych Offsets)</option>
          </select>
        </label>
      `;

      const wrap = document.createElement('div');
      wrap.id = 'stage-cam-mode-wrap';
      wrap.className = 'space-y-1.5 pb-2 mb-2 border-b border-purple-500/30';
      wrap.innerHTML = `
        <label class="block text-[10px] font-bold text-purple-200">Camera Offset Formula
          <select id="stage-cam-mode-select" class="mt-1 w-full rounded-lg border border-purple-500/60 bg-black px-2 py-1 text-xs text-white">
            <option value="vslice">V-Slice (Midpoint + Stage + Char Offset)</option>
            <option value="psych">Psych Engine (-100/+150 Base + Inverted Player X)</option>
          </select>
        </label>
        <div id="stage-cam-dynamic-targets" class="flex flex-wrap gap-1 pt-1"></div>
      `;

      if (legacyBtnRow && legacyBtnRow.parentElement === focusBox) {
        focusBox.insertBefore(versionWrap, legacyBtnRow);
        focusBox.insertBefore(wrap, legacyBtnRow);
      } else {
        focusBox.prepend(wrap);
        focusBox.prepend(versionWrap);
      }

      document.getElementById('stage-cam-version-select').addEventListener('change', e => {
        const song = AppState.activeSong;
        if (!song) return;
        ensureSongStageInitialized();
        recordStudioHistory();
        const nextVer = e.target.value === '2' ? 2 : 1;
        song.cameraSystemVersion = nextVer;
        song.isLegacyCamera = nextVer !== 2;
        song.customStage.cameraSystemVersion = nextVer;
        ensureStageCameraPositions(song);
        song.customStage.modified = true;
        updateStudioCustomBadge();
        syncStageCamPosControls();
        renderStageEditorCanvas();
        if (typeof syncEventControls === 'function') syncEventControls();
        if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('confirm');
        showToast(
          nextVer === 2
            ? 'Upgraded chart & stage to Camera System v2 (Character-Relative)!'
            : 'Switched chart & stage back to Camera System v1 (Legacy).',
          nextVer === 2 ? '#00f0ff' : '#ffe600'
        );
      });

      document.getElementById('stage-cam-mode-select').addEventListener('change', e => {
        const song = AppState.activeSong;
        if (!song || isLegacyCameraSystem(song)) return;
        recordStudioHistory();
        song.customStage.cameraMode = e.target.value === 'psych' ? 'psych' : 'vslice';
        // When switching between V-Slice and Psych, adjust default stage offsets so character framing stays sane
        const offsets = ensureStageCameraPositions(song);
        if (song.customStage.cameraMode === 'psych') {
          if (offsets.opponent?.x === 150 && offsets.opponent?.y === -100) offsets.opponent = { x: 0, y: 0 };
          if (offsets.player?.x === -100 && offsets.player?.y === -100) offsets.player = { x: 0, y: 0 };
        } else {
          if (offsets.opponent?.x === 0 && offsets.opponent?.y === 0) offsets.opponent = { x: 150, y: -100 };
          if (offsets.player?.x === 0 && offsets.player?.y === 0) offsets.player = { x: -100, y: -100 };
        }
        song.customStage.modified = true;
        updateStudioCustomBadge();
        syncStageCamPosControls();
        renderStageEditorCanvas();
      });
    }

    function syncStageCamPosControls() {
      const song = AppState.activeSong;
      const isV2 = !isLegacyCameraSystem(song);
      ensureStageCameraModeSelector();

      const verSel = document.getElementById('stage-cam-version-select');
      if (verSel) verSel.value = isV2 ? '2' : '1';

      const modeWrap = document.getElementById('stage-cam-mode-wrap');
      const legacyBtnRow = document.querySelector('.stage-cam-target-btn')?.parentElement;
      if (modeWrap) {
        modeWrap.classList.toggle('hidden', !isV2);
        modeWrap.style.display = isV2 ? '' : 'none';
      }
      if (legacyBtnRow) {
        legacyBtnRow.classList.toggle('hidden', isV2);
        legacyBtnRow.style.display = isV2 ? 'none' : '';
      }

      const xInput = document.getElementById('stage-cam-pos-x');
      const yInput = document.getElementById('stage-cam-pos-y');
      const xLabel = xInput?.closest('label');
      const yLabel = yInput?.closest('label');

      if (!isV2) {
        const target = editorCamPreview.stageTarget || 'center';
        const cams = ensureStageCameraPositions(song);
        const pos = cams[target] || DEFAULT_STAGE_CAM_POSITIONS[target] || { x: 640, y: 360 };
        if (xLabel && xLabel.firstChild) xLabel.firstChild.textContent = 'Camera X';
        if (yLabel && yLabel.firstChild) yLabel.firstChild.textContent = 'Camera Y';

        document.querySelectorAll('.stage-cam-target-btn').forEach(btn => {
          const isActive = btn.dataset.camTarget === target;
          btn.className = isActive
            ? 'stage-cam-target-btn btn-fnf py-1 rounded-lg bg-[#c24bff] text-white font-display text-[10px]'
            : 'stage-cam-target-btn btn-fnf py-1 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]';
        });

        if (xInput && document.activeElement !== xInput) xInput.value = Math.round(pos.x);
        if (yInput && document.activeElement !== yInput) yInput.value = Math.round(pos.y);
        return;
      }

      // v2 Character-Based Camera Mode (No "Center" target)
      const modeSel = document.getElementById('stage-cam-mode-select');
      if (modeSel) modeSel.value = song.customStage.cameraMode === 'psych' ? 'psych' : 'vslice';

      const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
      const validIds = lines.map(l => l.id);
      if (!validIds.includes(editorCamPreview.stageTarget)) {
        editorCamPreview.stageTarget = validIds[0] || 'opponent';
      }
      const target = editorCamPreview.stageTarget;
      const offsets = ensureStageCameraPositions(song);
      if (!offsets[target]) offsets[target] = { x: 0, y: 0 };

      if (xLabel && xLabel.firstChild) xLabel.firstChild.textContent = 'Stage Cam Offset X';
      if (yLabel && yLabel.firstChild) yLabel.firstChild.textContent = 'Stage Cam Offset Y';

      const dynContainer = document.getElementById('stage-cam-dynamic-targets');
      if (dynContainer) {
        dynContainer.replaceChildren();
        lines.forEach((line, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isActive = line.id === target;
          btn.className = isActive
            ? 'btn-fnf flex-1 py-1 px-2 rounded-lg bg-[#c24bff] text-white font-display text-[10px]'
            : 'btn-fnf flex-1 py-1 px-2 rounded-lg bg-slate-800 text-slate-300 font-display text-[10px]';
          btn.textContent = typeof getStrumLineDisplayName === 'function'
            ? getStrumLineDisplayName(line, idx).toUpperCase()
            : line.id.toUpperCase();
          btn.addEventListener('click', () => {
            editorCamPreview.stageTarget = line.id;
            editorCamPreview.stageLastTs = performance.now();
            syncStageCamPosControls();
            renderStageEditorCanvas();
          });
          dynContainer.appendChild(btn);
        });
      }

      if (xInput && document.activeElement !== xInput) xInput.value = Math.round(offsets[target].x || 0);
      if (yInput && document.activeElement !== yInput) yInput.value = Math.round(offsets[target].y || 0);
    }

    document.querySelectorAll('.stage-cam-target-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.camTarget;
        if (!['opponent', 'center', 'player'].includes(target)) return;
        ensureStageCameraPositions(AppState.activeSong);
        editorCamPreview.stageTarget = target;
        editorCamPreview.stageLastTs = performance.now();
        syncStageCamPosControls();
        renderStageEditorCanvas();
      });
    });

    ['stage-cam-pos-x', 'stage-cam-pos-y'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const song = AppState.activeSong;
        const val = Number(el.value);
        if (el.value.trim() === '' || !Number.isFinite(val)) return;

        if (!isLegacyCameraSystem(song)) {
          const target = editorCamPreview.stageTarget || 'opponent';
          const offsets = ensureStageCameraPositions(song);
          if (!offsets[target]) offsets[target] = { x: 0, y: 0 };
          if (id === 'stage-cam-pos-x') offsets[target].x = val;
          else offsets[target].y = val;
          const pt = getCharacterCameraFocusPoint(song, target);
          editorCamPreview.stageX = pt.x;
          editorCamPreview.stageY = pt.y;
          editorCamPreview.stageLastTs = performance.now();
          song.customStage.modified = true;
          updateStudioCustomBadge();
          renderStageEditorCanvas();
          return;
        }

        const target = editorCamPreview.stageTarget || 'center';
        const cams = ensureStageCameraPositions(song);
        if (!cams[target]) cams[target] = { ...DEFAULT_STAGE_CAM_POSITIONS[target] };
        if (id === 'stage-cam-pos-x') {
          cams[target].x = val;
          editorCamPreview.stageX = val;
        } else {
          cams[target].y = val;
          editorCamPreview.stageY = val;
        }
        editorCamPreview.stageLastTs = performance.now();
        song.customStage.modified = true;
        updateStudioCustomBadge();
        renderStageEditorCanvas();
      });
    });

    const stageCamPosResetBtn = document.getElementById('btn-stage-cam-pos-reset');
    if (stageCamPosResetBtn) {
      stageCamPosResetBtn.addEventListener('click', () => {
        const song = AppState.activeSong;
        ensureSongStageInitialized();
        recordStudioHistory();
        if (!isLegacyCameraSystem(song)) {
          const isPsych = song.customStage.cameraMode === 'psych';
          song.customStage.charCameraOffsets = {
            opponent: isPsych ? { x: 0, y: 0 } : { x: 150, y: -100 },
            player: isPsych ? { x: 0, y: 0 } : { x: -100, y: -100 },
            gf: { x: 0, y: 0 }
          };
          const target = editorCamPreview.stageTarget || 'opponent';
          const pt = getCharacterCameraFocusPoint(song, target);
          editorCamPreview.stageX = pt.x;
editorCamPreview.stageY = pt.y;
} else {
song.customStage.cameraPositions = {
opponent: { ...DEFAULT_STAGE_CAM_POSITIONS.opponent },
center: { ...DEFAULT_STAGE_CAM_POSITIONS.center },
player: { ...DEFAULT_STAGE_CAM_POSITIONS.player }
};
const target = editorCamPreview.stageTarget || 'center';
const resetPos = song.customStage.cameraPositions[target] || DEFAULT_STAGE_CAM_POSITIONS.center;
editorCamPreview.stageX = resetPos.x;
editorCamPreview.stageY = resetPos.y;
}
editorCamPreview.stageLastTs = performance.now();
song.customStage.modified = true;
updateStudioCustomBadge();
syncStageCamPosControls();
renderStageEditorCanvas();
});
}
    let stageZoomEditInProgress = false;
    function setStageCameraZoom(nextZoom, syncNumberInput = true) {
      if (!AppState.activeSong.customStage || !Array.isArray(AppState.activeSong.customStage.items)) {
        ensureSongStageInitialized();
      }
      const zoom = clampStageCameraZoom(nextZoom);
      if (!stageZoomEditInProgress) {
        recordStudioHistory();
        stageZoomEditInProgress = true;
      }
      AppState.activeSong.customStage.cameraZoom = zoom;
      AppState.activeSong.customStage.modified = true;
      syncStageCameraZoomControls(syncNumberInput);
      fitEditorViewToStageCamera('stage');
      fitEditorViewToStageCamera('char');
      updateStudioCustomBadge();
    }

    const stageCamZoomRange = document.getElementById('stage-camera-zoom-range');
    const stageCamZoomInput = document.getElementById('stage-camera-zoom');
    const stageCamZoomReset = document.getElementById('btn-stage-camera-zoom-reset');
    if (stageCamZoomRange) {
      stageCamZoomRange.addEventListener('input', e => setStageCameraZoom(e.target.value, true));
      stageCamZoomRange.addEventListener('change', () => { stageZoomEditInProgress = false; });
      stageCamZoomRange.addEventListener('blur', () => { stageZoomEditInProgress = false; });
    }
    if (stageCamZoomInput) {
      stageCamZoomInput.addEventListener('input', e => {
        if (e.target.value.trim() === '') return;
        const raw = Number(e.target.value);
        if (!Number.isFinite(raw) || raw < MIN_STAGE_CAMERA_ZOOM || raw > MAX_STAGE_CAMERA_ZOOM) return;
        setStageCameraZoom(raw, false);
      });
      const finishZoomInput = () => {
        stageZoomEditInProgress = false;
        const text = stageCamZoomInput.value.trim();
        const raw = text === '' ? NaN : Number(text);
        if (Number.isFinite(raw) && raw > 0) {
          const clamped = clampStageCameraZoom(raw);
          if (clamped !== getStageCameraZoom(AppState.activeSong)) {
            setStageCameraZoom(clamped, true);
            stageZoomEditInProgress = false;
            return;
          }
        }
        syncStageCameraZoomControls(true);
      };
      stageCamZoomInput.addEventListener('change', finishZoomInput);
      stageCamZoomInput.addEventListener('blur', finishZoomInput);
    }
    if (stageCamZoomReset) {
      stageCamZoomReset.addEventListener('click', () => {
        if (!AppState.activeSong.customStage || !Array.isArray(AppState.activeSong.customStage.items)) {
          ensureSongStageInitialized();
        }
        if (getStageCameraZoom(AppState.activeSong) === DEFAULT_STAGE_CAMERA_ZOOM) {
          syncStageCameraZoomControls(true);
          return;
        }
        stageZoomEditInProgress = false;
        setStageCameraZoom(DEFAULT_STAGE_CAMERA_ZOOM, true);
        stageZoomEditInProgress = false;
      });
    }

    function validateStageImport(stage) {
      if (!stage || typeof stage !== 'object' || Array.isArray(stage) ||
          !['auto', 'main', 'basement'].includes(stage.theme) || !Array.isArray(stage.items)) {
        throw new Error('Expected a stage with a valid theme and layers.');
      }
      if (stage.cameraZoom !== undefined &&
          (!Number.isFinite(stage.cameraZoom) || stage.cameraZoom < MIN_STAGE_CAMERA_ZOOM || stage.cameraZoom > MAX_STAGE_CAMERA_ZOOM)) {
        throw new Error(`cameraZoom must be between ${MIN_STAGE_CAMERA_ZOOM} and ${MAX_STAGE_CAMERA_ZOOM}.`);
      }
      if (stage.cameraSpeed !== undefined &&
          (!Number.isFinite(stage.cameraSpeed) || stage.cameraSpeed < 0.1 || stage.cameraSpeed > 50)) {
        throw new Error('cameraSpeed must be between 0.1 and 50.');
      }
      if (stage.notesBurstYOffset !== undefined && !Number.isFinite(Number(stage.notesBurstYOffset))) {
        throw new Error('notesBurstYOffset must be a finite number.');
      }
      if (stage.lightningEnabled !== undefined && typeof stage.lightningEnabled !== 'boolean') {
        throw new Error('lightningEnabled must be true or false.');
      }
      if (stage.lightningMode !== undefined && !['normal', 'erect'].includes(stage.lightningMode)) {
        throw new Error('lightningMode must be "normal" or "erect".');
      }
      if (stage.stageName !== undefined && typeof stage.stageName !== 'string') {
        throw new Error('stageName must be text.');
      }
      if (stage.sectionName !== undefined && typeof stage.sectionName !== 'string') {
        throw new Error('sectionName must be text.');
      }
      if (stage.subCategory !== undefined && typeof stage.subCategory !== 'string') {
        throw new Error('subCategory must be text.');
      }
      if (stage.cameraPositions !== undefined) {
        if (!stage.cameraPositions || typeof stage.cameraPositions !== 'object' || Array.isArray(stage.cameraPositions)) {
          throw new Error('cameraPositions must be an object.');
        }
        ['opponent', 'center', 'player'].forEach(key => {
          const pos = stage.cameraPositions[key];
          if (pos !== undefined && (!pos || typeof pos !== 'object' || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))) {
            throw new Error(`cameraPositions.${key} must have finite x and y numbers.`);
          }
        });
      }
      const ids = new Set();
      stage.items.forEach((item, index) => {
        const invalid = message => { throw new Error(`Layer ${index + 1}: ${message}`); };
        if (!item || typeof item !== 'object' || Array.isArray(item)) invalid('expected an object.');
        if (typeof item.id !== 'string' || !item.id || ids.has(item.id)) invalid('ID must be unique and nonempty.');
        ids.add(item.id);
        if (typeof item.name !== 'string') invalid('name must be text.');
        if (!['builtInBg', 'character', 'shape', 'image', 'spritesheet', 'video'].includes(item.type)) invalid('unknown layer type.');
        if (item.type === 'character' && !['player', 'opponent', 'custom'].includes(item.role)) invalid('unknown character role.');
        if (item.type === 'character' && item.role === 'custom' && item.strumlineIndex !== undefined &&
            (!Number.isInteger(item.strumlineIndex) || item.strumlineIndex < 1 || item.strumlineIndex > MAX_STRUMLINES)) {
          invalid(`strumlineIndex must be between 1 and ${MAX_STRUMLINES}.`);
        }
        if (item.type === 'character' && item.role === 'custom' &&
            (typeof item.lineId !== 'string' || !getSongStrumLines(AppState.activeSong).some(line => line.id === item.lineId))) {
          invalid('custom character must reference a known strumline.');
        }
        if (item.type === 'shape' && !['circle', 'square', 'triangle', 'arc', 'star', 'line', 'polygon'].includes(item.shape)) invalid('unknown shape.');
        if (item.type === 'image') {
          if (typeof item.url !== 'string' || !/^https?:\/\//i.test(item.url)) invalid('image URL must use HTTP or HTTPS.');
        }
        if (item.type === 'video') {
          if (item.url && (typeof item.url !== 'string' || !/^(?:https?:\/\/|blob:)/i.test(item.url))) invalid('video URL must use HTTP or HTTPS.');
          if (item.width !== undefined && (!Number.isFinite(item.width) || item.width <= 0)) invalid('video width must be a positive number.');
          if (item.height !== undefined && (!Number.isFinite(item.height) || item.height <= 0)) invalid('video height must be a positive number.');
          if (item.looping !== undefined && typeof item.looping !== 'boolean') invalid('looping must be true or false.');
          if (item.playAudio !== undefined && typeof item.playAudio !== 'boolean') invalid('playAudio must be true or false.');
          if (item.playByDefault !== undefined && typeof item.playByDefault !== 'boolean') invalid('playByDefault must be true or false.');
        }
        if (item.type === 'spritesheet') {
          if (item.xmlUrl && (typeof item.xmlUrl !== 'string' || !/^https?:\/\//i.test(item.xmlUrl))) invalid('XML URL must use HTTP or HTTPS.');
          if (item.pngUrl && (typeof item.pngUrl !== 'string' || !/^https?:\/\//i.test(item.pngUrl))) invalid('PNG URL must use HTTP or HTTPS.');
          if (item.defaultAnimation !== undefined && typeof item.defaultAnimation !== 'string') invalid('defaultAnimation must be text.');
          if (item.looping === undefined || item.looping === null) item.looping = true;
          else item.looping = (item.looping === true || item.looping === 'true' || item.looping === 1);
          if (item.flipX !== undefined && typeof item.flipX !== 'boolean') invalid('flipX must be true or false.');
          if (item.frameRate !== undefined && (!Number.isFinite(item.frameRate) || item.frameRate < 1)) invalid('frameRate must be at least 1.');
          if (item.animations !== undefined && (!item.animations || typeof item.animations !== 'object' || Array.isArray(item.animations))) {
            invalid('animations must be an object.');
          }
          delete item._animKeys;
          delete item._animKeysRef;
          item._startedAt = performance.now() / 1000;
          if (item.pngUrl) getImageAsset(item.pngUrl);
          if ((item.isTextureAtlas || /Animation\.json(?:[?#]|$)/i.test(item.xmlUrl || '')) && item.xmlUrl && item.pngUrl) {
            item.isTextureAtlas = true;
            const animUrl = normalizeGitHubAudioUrl(item.xmlUrl);
            const mapUrl = normalizeGitHubAudioUrl(item.pngUrl.replace(/\.png([?#].*)?$/i, '.json$1'));
            Promise.all([fetch(animUrl).then(r => r.json()), fetch(mapUrl).then(r => r.json())])
              .then(([animJson, mapJson]) => {
                const parsed = parseAnimateTextureAtlas(animJson, mapJson, item.pngUrl);
                item.atlasData = parsed.atlasData;
                if (!item.animations || !Object.keys(item.animations).length) {
                  item.animations = parsed.animations;
                }
                delete item._animKeys;
                item._startedAt = performance.now() / 1000;
              })
              .catch(() => {});
          }
        }
        if (item.type !== 'image' && item.type !== 'builtInBg' && item.type !== 'character' && item.type !== 'shape' && item.type !== 'spritesheet' && item.type !== 'video') invalid('unknown layer type.');
        ['x', 'y', 'scaleX', 'scaleY'].forEach(key => {
          if (!Number.isFinite(item[key])) invalid(`${key} must be a finite number.`);
        });
        ['rotation', 'cornerRadius', 'opacity', 'strokeWidth', 'scrollX', 'scrollY', 'zIndex'].forEach(key => {
          if (item[key] !== undefined && !Number.isFinite(item[key])) invalid(`${key} must be a finite number.`);
        });
        if (item.cornerRadius < 0 || item.strokeWidth < 0 || item.opacity < 0 || item.opacity > 1) invalid('invalid style value.');
        ['fillColor', 'strokeColor'].forEach(key => {
          if (item[key] !== undefined && typeof item[key] !== 'string') invalid(`${key} must be text.`);
        });
        if (item.gradientEnabled !== undefined && typeof item.gradientEnabled !== 'boolean') invalid('gradientEnabled must be true or false.');
        if (item.gradientColor !== undefined && (typeof item.gradientColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(item.gradientColor))) invalid('gradientColor must be a hex color.');
        if (item.gradientAngle !== undefined && (!Number.isFinite(item.gradientAngle) || item.gradientAngle < 0 || item.gradientAngle > 359)) invalid('gradientAngle must be between 0 and 359 degrees.');
        if (item.antialias !== undefined && typeof item.antialias !== 'boolean') invalid('antialias must be true or false.');
        ['hasOutline', 'cropped', 'originTopLeft', 'aboveVideoEvents', 'aboveTopBarOnly', 'isGfCharacter', 'bopEnabled'].forEach(key => {
          if (item[key] !== undefined && typeof item[key] !== 'boolean') invalid(`${key} must be true or false.`);
        });
        if (item.cropDir !== undefined && !['top', 'bottom', 'left', 'right'].includes(item.cropDir)) invalid('unknown crop direction.');
        if (item.blend !== undefined && typeof item.blend !== 'string') invalid('blend must be text.');
        if (item.shader !== undefined && (!item.shader || typeof item.shader !== 'object' || Array.isArray(item.shader))) {
          invalid('shader must be an object.');
        }
        ['tileX', 'tileY'].forEach(prop => {
          if (item[prop] !== undefined && typeof item[prop] !== 'boolean') invalid(`${prop} must be a boolean.`);
        });
        ['velocityX', 'velocityY', 'bobSpeed', 'bobAmplitude', 'swaySpeed', 'swayAmplitude', 'bobPhase', 'tileGapX', 'tileGapY', 'bopAngle', 'bopStepShiftX', 'bopStepShiftY'].forEach(prop => {
          if (item[prop] !== undefined && !Number.isFinite(Number(item[prop]))) {
            invalid(`${prop} must be a number.`);
          }
        });
        if (item.shape === 'polygon' && (!Array.isArray(item.points) || item.points.length < 3 ||
            !item.points.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)))) {
          invalid('polygon needs at least three finite coordinate pairs.');
        }
      });
    }

    function createPortableStageData(stage, song) {
      const portable = JSON.parse(JSON.stringify(stage));
      const lines = getSongStrumLines(song);
      portable.items.forEach(item => {
        delete item._startedAt;
        if (item.type !== 'character') return;
        const isGfItem = Boolean(
          item.isGfCharacter ||
          item.lineId === 'gf' ||
          item.id === 'char-gf' ||
          /^gf(?:\s+character)?$/i.test(String(item.name || '').trim())
        );
        if (isGfItem) {
          item.isGfCharacter = true;
          item.role = 'custom';
          item.lineId = 'gf';
          if (!item.name || /^strumline-\d+\s+character$/i.test(item.name.trim())) {
            item.name = 'GF Character';
          }
          delete item.strumlineIndex;
          return;
        }
        if (item.role !== 'custom') return;
        const index = lines.findIndex(line => line.id === item.lineId);
        if (index === -1) return;
        if (item.name === `${lines[index].id} Character`) {
          item.name = `${getStrumLineDisplayName(lines[index], index)} Character`;
        }
        item.lineId = `strumline-${index + 1}`;
        item.strumlineIndex = index + 1;
      });
      return portable;
    }

    function remapStageStrumLineReferences(stage, song) {
      if (!stage || !Array.isArray(stage.items)) return 0;
      let lines = getSongStrumLines(song);
      const customLineIndexes = lines
        .map((line, index) => line.id === 'opponent' || line.id === 'player' ? -1 : index)
        .filter(index => index !== -1);
      let nextFallbackLine = 0;
      let skipped = 0;
      stage.items = stage.items.filter(item => {
        if (!item || item.type !== 'character') return true;
        const isGfItem = Boolean(
          item.isGfCharacter ||
          item.lineId === 'gf' ||
          item.id === 'char-gf' ||
          /^gf(?:\s+character)?$/i.test(String(item.name || '').trim())
        );
        if (isGfItem) {
          let gfLine = lines.find(l => l && (l.id === 'gf' || l.isGfStrum));
          if (!gfLine && song && typeof ensureSongStrumLines === 'function') {
            const mutableLines = ensureSongStrumLines(song);
            gfLine = {
              id: 'gf',
              isGfStrum: true,
              attachment: 'custom',
              x: 0.5,
              playable: false,
              visible: false,
              preset: 'dad',
              characterName: 'gf'
            };
            const playerIdx = mutableLines.findIndex(l => l && l.id === 'player');
            if (playerIdx > 0) mutableLines.splice(playerIdx, 0, gfLine);
            else mutableLines.push(gfLine);
            lines = mutableLines;
          }
          item.isGfCharacter = true;
          item.role = 'custom';
          item.lineId = gfLine ? gfLine.id : 'gf';
          delete item.strumlineIndex;
          return true;
        }

        if (item.role !== 'custom') return true;
        if (item.strumlineIndex !== undefined &&
            (!Number.isInteger(item.strumlineIndex) || item.strumlineIndex < 1 || item.strumlineIndex > MAX_STRUMLINES)) {
          throw new Error('Custom character strumlineIndex must be a whole number from 1 to 5.');
        }

        let sourceIndex = item.strumlineIndex === undefined ? null : item.strumlineIndex - 1;
        if (sourceIndex === null) {
          const idMatch = typeof item.lineId === 'string' ? /^strumline-(\d+)$/i.exec(item.lineId) : null;
          const nameMatch = typeof item.name === 'string' ? /^strumline\s+(\d+)\b/i.exec(item.name) : null;
          const match = idMatch || nameMatch;
          if (match) sourceIndex = Number(match[1]) - 1;
        }

        let targetIndex = sourceIndex !== null && lines[sourceIndex] ? sourceIndex : -1;
        if (targetIndex === -1 && typeof item.lineId === 'string') {
          targetIndex = lines.findIndex(line => line.id === item.lineId);
        }
        if (targetIndex === -1 && sourceIndex === null) {
          targetIndex = customLineIndexes[nextFallbackLine++];
        }
        if (targetIndex === undefined || targetIndex < 0 || !lines[targetIndex]) {
          skipped++;
          return false;
        }

        item.lineId = lines[targetIndex].id;
        item.strumlineIndex = targetIndex + 1;
        return true;
      });
      return skipped;
    }

    document.getElementById('btn-stage-export').addEventListener('click', () => {
      ensureSongStageInitialized();
      try {
        const stage = createPortableStageData(AppState.activeSong.customStage, AppState.activeSong);
        const blob = new Blob([JSON.stringify(stage, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${AppState.activeSong.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_stage.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Downloaded stage JSON!', '#00f0ff');
      } catch (e) {
        console.warn('Could not export stage:', e);
        showToast('Could not export stage JSON.', '#ff3355');
      }
    });

    const stageImportInput = document.getElementById('input-stage-import');
    document.getElementById('btn-stage-import').addEventListener('click', () => stageImportInput.click());
    stageImportInput.addEventListener('change', async () => {
      const file = stageImportInput.files[0];
      if (!file) return;
      const song = AppState.activeSong;
      try {
        const stage = JSON.parse(await file.text());
        const skipped = remapStageStrumLineReferences(stage, song);
        validateStageImport(stage);
        if (AppState.activeSong !== song) throw new Error('The active song changed while reading the file.');
        recordStudioHistory();
        stage.modified = true;
        stage.cameraZoom = stage.cameraZoom !== undefined ? clampStageCameraZoom(stage.cameraZoom) : DEFAULT_STAGE_CAMERA_ZOOM;
        song.customStage = stage;
        EditorState.selectedStageId = stage.items.length ? stage.items[0].id : null;
        document.getElementById('select-stage-preset').value = stage.theme;
        syncStageCameraZoomControls();
        fitEditorViewToStageCamera('stage');
        fitEditorViewToStageCamera('char');
        updateStudioCustomBadge();
        renderStageLayerList();
        syncStagePropPanel();
        SoundEngine.playMenuSFX('confirm');
        const message = skipped
          ? `Stage imported; skipped ${skipped} character layer${skipped === 1 ? '' : 's'} without a matching strumline.`
          : 'Stage imported! Export the chart to save it with this song.';
        showToast(message, '#26ff6b');
      } catch (e) {
        console.warn('Could not import stage:', e);
        showToast(`Could not import stage: ${e.message}`, '#ff3355');
      } finally {
        stageImportInput.value = '';
      }
    });

    const githubPresetCatalog = {
      stages: [],
      characters: [],
      icons: [],
      loaded: false,
      promise: null
    };

    function isValidGithubPresetPath(path, targetFolderName) {
      const parts = String(path || '').split('/').filter(Boolean);
      if (parts.length < 2) return false;
      const dirs = parts.slice(0, -1).map(p => p.toLowerCase());
      if (dirs.includes('images') || dirs.includes('image')) return false;
      return dirs.includes(targetFolderName.toLowerCase());
    }

    function isValidGithubIconPresetPath(path) {
      const parts = String(path || '').split('/').filter(Boolean);
      if (parts.length < 3) return false;
      const dirs = parts.slice(0, -1).map(p => p.toLowerCase());
      for (let i = 0; i < dirs.length - 1; i++) {
        if ((dirs[i] === 'images' || dirs[i] === 'image') && (dirs[i + 1] === 'icons' || dirs[i + 1] === 'icon')) {
          return true;
        }
      }
      return false;
    }

    async function loadGithubStageAndCharacterPresets(forceRefresh = false) {
      if (githubPresetCatalog.loaded && !forceRefresh) return githubPresetCatalog;
      if (githubPresetCatalog.promise && !forceRefresh) return githubPresetCatalog.promise;

      const runPromise = (async () => {
        try {
          const files = typeof getGithubSongFiles === 'function'
            ? await getGithubSongFiles(forceRefresh)
            : [];
          const jsonFiles = files.filter(f => f && /\.json$/i.test(f.path));

          const stageFiles = jsonFiles.filter(f => isValidGithubPresetPath(f.path, 'stages'));
          const charFiles = jsonFiles.filter(f => isValidGithubPresetPath(f.path, 'characters'));
          const iconFiles = jsonFiles.filter(f => isValidGithubIconPresetPath(f.path));

          const fetchEntryMeta = async (fileObj, kind) => {
            const rawUrl = typeof githubSongRawUrl === 'function'
              ? githubSongRawUrl(fileObj.path)
              : ['https:/', 'raw.' + 'githubusercontent.com', 'AstrialHolloway', 'South-Tech-Web-and-Computer-Programming', 'main', 'Games', 'songs', fileObj.path.split('/').map(encodeURIComponent).join('/')].join('/');
            const fetchUrl = typeof normalizeGitHubAudioUrl === 'function'
              ? normalizeGitHubAudioUrl(rawUrl)
              : rawUrl;
            const fileNameBase = decodeURIComponent(fileObj.path.split('/').pop() || '').replace(/\.json$/i, '');
            const reqUrl = forceRefresh
              ? `${fetchUrl}${fetchUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`
              : fetchUrl;
            const res = await fetch(reqUrl, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));

            if (kind === 'stage') {
              if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
              const displayName = (typeof data.stageName === 'string' && data.stageName.trim())
                ? data.stageName.trim()
                : fileNameBase;
              const baseSection = (typeof data.sectionName === 'string' && data.sectionName.trim())
                ? data.sectionName.trim()
                : 'Uncategorized';
              const subCat = (typeof data.subCategory === 'string' && data.subCategory.trim())
                ? data.subCategory.trim()
                : '';
              const sectionName = subCat ? `${baseSection} — ${subCat}` : baseSection;
              return { id: `gh-stage:${fileObj.path}`, path: fileObj.path, url: fetchUrl, name: displayName, section: sectionName, data };
            } else if (kind === 'icon') {
              if (!data || typeof data !== 'object') return null;
              const iconObj = (data.icon && typeof data.icon === 'object' && !Array.isArray(data.icon)) ? data.icon : data;
              if (!iconObj || (typeof iconObj.image !== 'string' && typeof iconObj.preset !== 'string')) return null;
              const rawName = (typeof data.iconName === 'string' && data.iconName.trim())
                ? data.iconName.trim()
                : (typeof iconObj.iconName === 'string' && iconObj.iconName.trim())
                  ? iconObj.iconName.trim()
                  : formatHealthIconDisplayName(fileNameBase);
              const rawSec = (typeof data.category === 'string' && data.category.trim())
                ? data.category.trim()
                : (typeof data.sectionName === 'string' && data.sectionName.trim())
                  ? data.sectionName.trim()
                  : (typeof iconObj.category === 'string' && iconObj.category.trim())
                    ? iconObj.category.trim()
                    : 'Uncategorized';
              return { id: `gh-icon:${fileObj.path}`, path: fileObj.path, url: fetchUrl, name: rawName, section: rawSec, data };
            } else {
              if (!data || typeof data !== 'object' || (data.version !== 1 && !data.spriteSheet && !Array.isArray(data.parts))) return null;
              const rawName = (typeof data.characterName === 'string' && data.characterName.trim())
                ? data.characterName.trim()
                : (typeof data.spriteSheet?.characterName === 'string' && data.spriteSheet.characterName.trim())
                  ? data.spriteSheet.characterName.trim()
                  : fileNameBase;
              const rawSec = (typeof data.sectionName === 'string' && data.sectionName.trim())
                ? data.sectionName.trim()
                : (typeof data.spriteSheet?.sectionName === 'string' && data.spriteSheet.sectionName.trim())
                  ? data.spriteSheet.sectionName.trim()
                  : 'Uncategorized';
              return { id: `gh-char:${fileObj.path}`, path: fileObj.path, url: fetchUrl, name: rawName, section: rawSec, data };
            }
          };

          const [stageResults, charResults, iconResults] = await Promise.all([
            Promise.all(stageFiles.map(f => fetchEntryMeta(f, 'stage').catch(() => null))),
            Promise.all(charFiles.map(f => fetchEntryMeta(f, 'char').catch(() => null))),
            Promise.all(iconFiles.map(f => fetchEntryMeta(f, 'icon').catch(() => null)))
          ]);

          githubPresetCatalog.stages = stageResults.filter(Boolean);
          githubPresetCatalog.characters = charResults.filter(Boolean);
          githubPresetCatalog.icons = iconResults.filter(Boolean);
          githubPresetCatalog.loaded = true;
          populateStagePresetDropdown();
          populateCharPresetDropdown();
          if (typeof populateHealthIconPresetSelects === 'function') populateHealthIconPresetSelects();
        } catch (err) {
          console.warn('Could not load GitHub stage/character presets:', err);
        } finally {
          if (githubPresetCatalog.promise === runPromise) {
            githubPresetCatalog.promise = null;
          }
        }
        return githubPresetCatalog;
      })();

      githubPresetCatalog.promise = runPromise;
      return runPromise;
    }

    function populateGroupedSelectOptions(selectEl, builtInOptions, entries, mixBuiltInIntoUncategorized = false) {
      if (!selectEl) return;
      const prevVal = selectEl.value;
      selectEl.replaceChildren();

      const bySection = new Map();

      if (!mixBuiltInIntoUncategorized && Array.isArray(builtInOptions) && builtInOptions.length > 0) {
        const builtInGroup = document.createElement('optgroup');
        builtInGroup.label = 'Built-In Presets';
        builtInOptions.forEach(([val, label]) => {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = label;
          builtInGroup.appendChild(opt);
        });
        selectEl.appendChild(builtInGroup);
      } else if (mixBuiltInIntoUncategorized && Array.isArray(builtInOptions) && builtInOptions.length > 0) {
        bySection.set('Uncategorized', builtInOptions.map(([id, name]) => ({ id, name })));
      }

      if (Array.isArray(entries) && entries.length > 0) {
        entries.forEach(entry => {
          const sec = entry.section || 'Uncategorized';
          if (!bySection.has(sec)) bySection.set(sec, []);
          bySection.get(sec).push(entry);
        });
      }

      const getSectionSortRank = (sec) => {
        const clean = String(sec || '').trim();
        if (/^base\s*game\b/i.test(clean)) {
          const subPart = clean.replace(/^base\s*game\s*(?:[—–-]\s*)?/i, '').trim();
          if (!subPart) return { group: 0, sub: 0, label: clean };
          const weekMatch = /^week\s*(\d+)\b/i.exec(subPart);
          if (weekMatch) return { group: 0, sub: 10 + parseInt(weekMatch[1], 10), label: clean };
          const weekendMatch = /^weekend\s*(\d+)\b/i.exec(subPart);
          if (weekendMatch) return { group: 0, sub: 100 + parseInt(weekendMatch[1], 10), label: clean };
          if (/^extra\b/i.test(subPart)) return { group: 0, sub: 200, label: clean };
          return { group: 0, sub: 300, label: clean };
        }
        if (clean === 'Uncategorized') return { group: 2, sub: 0, label: clean };
        return { group: 1, sub: 0, label: clean };
      };

      const sortedSections = Array.from(bySection.keys()).sort((a, b) => {
        const ra = getSectionSortRank(a);
        const rb = getSectionSortRank(b);
        if (ra.group !== rb.group) return ra.group - rb.group;
        if (ra.sub !== rb.sub) return ra.sub - rb.sub;
        return ra.label.localeCompare(rb.label);
      });

      sortedSections.forEach(secName => {
        const og = document.createElement('optgroup');
        og.label = secName;
        const items = bySection.get(secName).slice().sort((a, b) => a.name.localeCompare(b.name));
        items.forEach(item => {
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.name;
          og.appendChild(opt);
        });
        selectEl.appendChild(og);
      });

      if (Array.from(selectEl.options).some(o => o.value === prevVal)) {
        selectEl.value = prevVal;
      }
    }

    function populateStagePresetDropdown() {
      const sel = document.getElementById('select-stage-preset');
      if (!sel) return;
      populateGroupedSelectOptions(sel, [
        ['auto', 'Automatic (Song Default)'],
        ['main', 'Main Stage (Theater)'],
        ['basement', 'Spooky Basement']
      ], githubPresetCatalog.stages);
    }

    function populateCharPresetDropdown() {
      const sel = document.getElementById('select-char-preset');
      if (!sel) return;
      populateGroupedSelectOptions(sel, [
        ['dad', 'Daddy Dearest (Shape)'],
        ['bf', 'Boyfriend (Shape)'],
        ['spooky', 'Skid & Pump (Shape)'],
        ['custom', 'Custom / Imported']
      ], githubPresetCatalog.characters, true);

      if (!document.getElementById('btn-char-preset-refresh')) {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-1.5';
        sel.parentElement.insertBefore(row, sel);
        row.appendChild(sel);
        sel.classList.add('min-w-0', 'flex-1');

        const reloadBtn = document.createElement('button');
        reloadBtn.type = 'button';
        reloadBtn.id = 'btn-char-preset-refresh';
        reloadBtn.title = 'Re-fetch & reload the currently selected character preset from GitHub';
        reloadBtn.className = 'btn-fnf shrink-0 px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-display text-xs';
        reloadBtn.textContent = '↻';
        reloadBtn.addEventListener('click', () => {
          const currentVal = sel.value || sel.dataset.restorePrevVal;
          if (!currentVal || currentVal === 'custom') {
            showToast('Select a character preset first to reload it.', '#ffe600');
            return;
          }
          sel.value = currentVal;
          sel.dispatchEvent(new Event('change'));
        });
        row.appendChild(reloadBtn);
      }

      if (!sel.dataset.topScrollBound) {
        sel.dataset.topScrollBound = '1';
        const prepareReSelect = () => {
          const prevVal = sel.value;
          if (prevVal && prevVal !== 'custom') {
            sel.dataset.restorePrevVal = prevVal;
            sel.selectedIndex = -1;
          }
          sel.scrollTop = 0;
        };
        sel.addEventListener('pointerdown', prepareReSelect);
        sel.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') prepareReSelect();
        });
        sel.addEventListener('blur', () => {
          setTimeout(() => {
            if (sel.selectedIndex === -1 && sel.dataset.restorePrevVal) {
              sel.value = sel.dataset.restorePrevVal;
            }
          }, 0);
        });
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => loadGithubStageAndCharacterPresets());
    } else {
      loadGithubStageAndCharacterPresets();
    }

    document.getElementById('select-stage-preset').addEventListener('change', (e) => {
      const val = e.target.value;
      ensureSongStageInitialized();

      if (val.startsWith('gh-stage:')) {
        const entry = githubPresetCatalog.stages.find(s => s.id === val);
        if (!entry) return;
        try {
          const cloned = JSON.parse(JSON.stringify(entry.data));
          const skipped = remapStageStrumLineReferences(cloned, AppState.activeSong);
          validateStageImport(cloned);
          recordStudioHistory();
          cloned.modified = true;
          cloned.presetId = entry.id;
          cloned.stageName = cloned.stageName || entry.name;
          cloned.cameraZoom = cloned.cameraZoom !== undefined ? clampStageCameraZoom(cloned.cameraZoom) : DEFAULT_STAGE_CAMERA_ZOOM;
          AppState.activeSong.customStage = cloned;
          AppState.activeSong.stagePreset = entry.id;
          EditorState.selectedStageId = cloned.items.length ? cloned.items[0].id : null;
          syncStageCameraZoomControls();
          syncStageOrganizationControls();
          fitEditorViewToStageCamera('stage');
          fitEditorViewToStageCamera('char');
          updateStudioCustomBadge();
          renderStageLayerList();
          syncStagePropPanel();
          renderStageEditorCanvas();
          SoundEngine.playMenuSFX('confirm');
          showToast(`Loaded stage "${entry.name}"${skipped ? ` (${skipped} unmapped char skipped)` : ''}!`, '#26ff6b');
        } catch (err) {
          console.warn('Failed to apply GitHub stage preset:', err);
          showToast(`Could not load stage "${entry.name}": ${err.message}`, '#ff3355');
        }
        return;
      }

      const theme = val;
      recordStudioHistory();
      const stage = AppState.activeSong.customStage;
      delete stage.presetId;
      delete stage._fromPreset;
      delete AppState.activeSong.stagePreset;
      stage.theme = theme;
      stage.modified = true;
      const bgItem = stage.items.find(i => i.type === 'builtInBg');
      if (bgItem) bgItem.name = theme === 'basement' ? 'Spooky Basement Backdrop' : theme === 'main' ? 'Main Stage Backdrop' : 'Stage Backdrop & Spotlights';
      updateStudioCustomBadge();
      renderStageLayerList();
      syncStagePropPanel();
      SoundEngine.playMenuSFX('confirm');
      showToast(`Switched stage to ${theme === 'basement' ? 'Spooky Basement' : theme === 'main' ? 'Main Stage' : 'Song Default'}!`, '#00f0ff');
    });

    const MIN_EDITOR_VIEW_ZOOM = 0.2;
    const MAX_EDITOR_VIEW_ZOOM = 8;
    const MAX_EDITOR_VIEW_PAN = 4000;

    function getEditorViewportState(tab) {
      const key = tab === 'char' ? 'charView' : 'stageView';
      if (!EditorState[key]) EditorState[key] = { zoom: 1, panX: 0, panY: 0 };
      return EditorState[key];
    }

    function computeCanvasViewportTransform(canvasWidth, canvasHeight, fitMultiplier, view) {
      const zoom = Number.isFinite(view && view.zoom) ? view.zoom : 1;
      const panX = Number.isFinite(view && view.panX) ? view.panX : 0;
      const panY = Number.isFinite(view && view.panY) ? view.panY : 0;
      const baseScale = Math.min(canvasWidth / 1280, canvasHeight / 720) * fitMultiplier;
      const scale = baseScale * zoom;
      return {
        baseScale,
        viewZoom: zoom,
        scale,
        offsetX: canvasWidth / 2 + panX - 640 * scale,
        offsetY: canvasHeight / 2 + panY - 360 * scale
      };
    }

    function panEditorView(view, dxCanvas, dyCanvas) {
      const zoom = Number.isFinite(view.zoom) ? view.zoom : 1;
      const limit = MAX_EDITOR_VIEW_PAN * Math.max(1, zoom);
      view.panX = Math.max(-limit, Math.min(limit, (view.panX || 0) + dxCanvas));
      view.panY = Math.max(-limit, Math.min(limit, (view.panY || 0) + dyCanvas));
    }

    function zoomEditorViewAtPoint(view, canvasWidth, canvasHeight, nextZoom, canvasX, canvasY) {
      const clamped = Math.round(Math.min(MAX_EDITOR_VIEW_ZOOM, Math.max(MIN_EDITOR_VIEW_ZOOM, nextZoom)) * 1000) / 1000;
      const oldZoom = Number.isFinite(view.zoom) && view.zoom > 0 ? view.zoom : 1;
      if (clamped === oldZoom) return;
      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2;
      const ratio = clamped / oldZoom;
      view.panX = canvasX - cx - (canvasX - cx - (view.panX || 0)) * ratio;
      view.panY = canvasY - cy - (canvasY - cy - (view.panY || 0)) * ratio;
      view.zoom = clamped;
      panEditorView(view, 0, 0);
    }

    function syncEditorViewControls() {
      const stageBtn = document.getElementById('btn-stage-view-reset');
      const charBtn = document.getElementById('btn-char-view-reset');
      if (stageBtn) stageBtn.textContent = `${Math.round(getEditorViewportState('stage').zoom * 100)}%`;
      if (charBtn) charBtn.textContent = `${Math.round(getEditorViewportState('char').zoom * 100)}%`;
    }

    function fitEditorViewToStageCamera(tab) {
      const view = getEditorViewportState(tab);
      view.zoom = 1;
      view.panX = 0;
      view.panY = 0;
      syncEditorViewControls();
    }

    function resetEditorView(tab) {
      fitEditorViewToStageCamera(tab);
    }

    function getStageCanvasTransform(canvas) {
      const showCamFrame = document.getElementById('chk-stage-cam-frame').checked;
      const view = getEditorViewportState('stage');
      return {
        showCamFrame,
        ...computeCanvasViewportTransform(canvas.width, canvas.height, showCamFrame ? 0.86 : 1, view)
      };
    }

    function getCharCanvasTransform(canvas) {
      const showCamFrame = Boolean(document.getElementById('chk-char-cam-frame')?.checked);
      return {
        showCamFrame,
        ...computeCanvasViewportTransform(canvas.width, canvas.height, showCamFrame ? 0.86 : 1, getEditorViewportState('char'))
      };
    }

    const editorCamPreview = {
      stageTarget: 'center', // 'center' | 'player' | 'opponent'
      stageX: 640,
      stageY: 360,
      stageLastTs: 0,
      stageRafId: 0,
      charX: 640,
      charY: 360,
      charLastTs: 0,
      charRafId: 0
    };

    function getStageCameraSpeed(song) {
      return typeof getStageCamSpeed === 'function' ? getStageCamSpeed(song) : 4;
    }

        function getStageTargetCameraCenter(song, target = 'center') {
      if (!isLegacyCameraSystem(song)) {
        const fallbackId = target === 'center' ? 'opponent' : target;
        return getCharacterCameraFocusPoint(song, fallbackId);
      }
      const cams = song?.customStage?.cameraPositions || {};
      const key = (target === 'opponent' || target === 'player' || target === 'center') ? target : 'center';
      const pos = cams[key] || cams.center;
      const cx = (pos && Number.isFinite(Number(pos.x))) ? Number(pos.x) : 640;
      const cy = (pos && Number.isFinite(Number(pos.y))) ? Number(pos.y) : 360;
      return { x: cx, y: cy };
    }


    function stepEditorCameraBox(mode, targetX, targetY, song) {
      const now = performance.now();
      const lastKey = mode === 'char' ? 'charLastTs' : 'stageLastTs';
      const xKey = mode === 'char' ? 'charX' : 'stageX';
      const yKey = mode === 'char' ? 'charY' : 'stageY';

      const prevTs = editorCamPreview[lastKey] || now;
      const elapsed = (now - prevTs) / 1000;
      const dt = elapsed > 0.25 ? 0 : Math.min(0.05, Math.max(0.001, elapsed));
      editorCamPreview[lastKey] = now;
      if (dt === 0) {
        editorCamPreview[xKey] = targetX;
        editorCamPreview[yKey] = targetY;
      }

      const speed = getStageCameraSpeed(song);
      // Matches FNF-style smooth follow: exponential ease scaled by cameraSpeed
      const alpha = 1 - Math.exp(-speed * 3.5 * dt);

      const dx = targetX - editorCamPreview[xKey];
      const dy = targetY - editorCamPreview[yKey];
      const moving = Math.hypot(dx, dy) > 0.5;

      if (moving) {
        editorCamPreview[xKey] += dx * alpha;
        editorCamPreview[yKey] += dy * alpha;
      } else {
        editorCamPreview[xKey] = targetX;
        editorCamPreview[yKey] = targetY;
      }

      const cameraZoom = typeof getStageCameraZoom === 'function' ? getStageCameraZoom(song) : 1;
      const screenCX = 640 + (editorCamPreview[xKey] - 640) * cameraZoom;
      const screenCY = 360 + (editorCamPreview[yKey] - 360) * cameraZoom;

      return {
        boxX: screenCX - 640,
        boxY: screenCY - 360,
        boxW: 1280,
        boxH: 720,
        cx: editorCamPreview[xKey],
        cy: editorCamPreview[yKey],
        moving
      };
    }

    function getStageCenterCameraBox(song) {
      const target = getStageTargetCameraCenter(song, editorCamPreview.stageTarget);
      return stepEditorCameraBox('stage', target.x, target.y, song);
    }

    function getSelectedCharCameraTarget(song) {
      const selected = String(EditorState.selectedCharTarget || 'opponent');
      const cleanId = (selected.startsWith('cov-') ? selected.slice(4) : selected) || 'opponent';
      const base = getStageTargetCameraCenter(song, cleanId);

      // Ensure custom strumline characters also apply their Char Cam Offset X/Y if getCharacterCameraFocusPoint missed them
      if (!isLegacyCameraSystem(song) && cleanId !== 'opponent' && cleanId !== 'player') {
        const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, cleanId) : null;
        const arr = Array.isArray(sheet?.cameraOffsets)
          ? sheet.cameraOffsets
          : song?.customCharacters?.cameraOffsets?.[cleanId];
        if (Array.isArray(arr)) {
          const stageOff = song?.customStage?.charCameraOffsets?.[cleanId];
          const hasStageOff = stageOff && (Number(stageOff.x) !== 0 || Number(stageOff.y) !== 0);
          if (!hasStageOff) {
            return {
              x: base.x + (Number(arr[0]) || 0),
              y: base.y + (Number(arr[1]) || 0)
            };
          }
        }
      }
      return base;
    }

    function drawGameplayCameraBox(ctx, canvas, scale, offsetX, offsetY, viewZoom, cameraZoom, boxX = 0, boxY = 0, boxW = 1280, boxH = 720) {
      const uiScale = 1 / Math.max(0.25, viewZoom || 1);
      const cornerLen = Math.min(36, boxW * 0.1, boxH * 0.1);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.beginPath();
      ctx.rect(-offsetX / scale, -offsetY / scale, canvas.width / scale, canvas.height / scale);
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.fill('evenodd');

      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 4 * uiScale;
      ctx.setLineDash([14 * uiScale, 8 * uiScale]);
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      const zoomInsetX = (boxW - boxW / 1.035) / 2;
      const zoomInsetY = (boxH - boxH / 1.035) / 2;
      ctx.strokeStyle = 'rgba(255, 230, 0, 0.35)';
      ctx.lineWidth = 2 * uiScale;
      ctx.setLineDash([6 * uiScale, 6 * uiScale]);
      ctx.strokeRect(boxX + zoomInsetX, boxY + zoomInsetY, boxW - zoomInsetX * 2, boxH - zoomInsetY * 2);

      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 6 * uiScale;
      ctx.beginPath();
      ctx.moveTo(boxX, boxY + cornerLen); ctx.lineTo(boxX, boxY); ctx.lineTo(boxX + cornerLen, boxY);
      ctx.moveTo(boxX + boxW - cornerLen, boxY); ctx.lineTo(boxX + boxW, boxY); ctx.lineTo(boxX + boxW, boxY + cornerLen);
      ctx.moveTo(boxX, boxY + boxH - cornerLen); ctx.lineTo(boxX, boxY + boxH); ctx.lineTo(boxX + cornerLen, boxY + boxH);
      ctx.moveTo(boxX + boxW - cornerLen, boxY + boxH); ctx.lineTo(boxX + boxW, boxY + boxH); ctx.lineTo(boxX + boxW, boxY + boxH - cornerLen);
      ctx.stroke();

      const centerX = boxX + boxW / 2;
      const centerY = boxY + boxH / 2;
      ctx.strokeStyle = 'rgba(255, 230, 0, 0.3)';
      ctx.lineWidth = 2 * uiScale;
      ctx.beginPath();
      ctx.moveTo(centerX - 18 * uiScale, centerY); ctx.lineTo(centerX + 18 * uiScale, centerY);
      ctx.moveTo(centerX, centerY - 18 * uiScale); ctx.lineTo(centerX, centerY + 18 * uiScale);
      ctx.stroke();

      const camLabel = `GAMEPLAY CAMERA (1280×720 · ${cameraZoom.toFixed(2)}×)`;
      const fontSize = 13 * uiScale;
      ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
      const pillW = Math.max(250 * uiScale, Math.ceil(ctx.measureText(camLabel).width) + 18 * uiScale);
      const pillH = 24 * uiScale;
      ctx.fillStyle = '#ffe600';
      ctx.beginPath();
      ctx.roundRect(boxX + 14 * uiScale, boxY - 30 * uiScale, pillW, pillH, 6 * uiScale);
      ctx.fill();
      ctx.fillStyle = '#0b0814';
      ctx.textAlign = 'left';
      ctx.fillText(camLabel, boxX + 22 * uiScale, boxY - 13 * uiScale);
      ctx.restore();
    }

    let stagePreviewRig = null;
    let charPreviewRig = null;

    function getShapeBounds(shape, parentMatrix = new DOMMatrix()) {
      let minX = -50, maxX = 50, minY = -50, maxY = 50;
      const cropDir = shape.cropDir || 'top';
      if (shape.shape === 'polygon' && Array.isArray(shape.points) && shape.points.length) {
        minX = Math.min(...shape.points.map(p => p[0]));
        maxX = Math.max(...shape.points.map(p => p[0]));
        minY = Math.min(...shape.points.map(p => p[1]));
        maxY = Math.max(...shape.points.map(p => p[1]));
      } else if (shape.shape === 'line') {
        minY = maxY = 0;
        if (shape.cropped) {
          if (cropDir === 'left') maxX = 0;
          else minX = 0;
        }
      } else if (shape.cropped && (shape.shape === 'square' || !shape.shape || shape.shape === 'circle' || shape.shape === 'arc')) {
        if (cropDir === 'top') maxY = 0;
        else if (cropDir === 'bottom') minY = 0;
        else if (cropDir === 'left') maxX = 0;
        else if (cropDir === 'right') minX = 0;
      }

      const stroke = shape.shape === 'line' ? Math.max(2, shape.strokeWidth || 4) / 2
        : shape.shape === 'arc' ? Math.max(3, shape.strokeWidth || 4) / 2
        : shape.hasOutline !== false ? (shape.strokeWidth || 4) / 2 : 0;
      minX -= stroke; maxX += stroke; minY -= stroke; maxY += stroke;
      const matrix = parentMatrix.translate(shape.x, shape.y)
        .rotate(shape.rotation || 0).scale(shape.scaleX || 1, shape.scaleY || 1);
      const points = [
        new DOMPoint(minX, minY), new DOMPoint(maxX, minY),
        new DOMPoint(maxX, maxY), new DOMPoint(minX, maxY)
      ].map(p => p.matrixTransform(matrix));
      const xs = points.map(p => p.x), ys = points.map(p => p.y);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      return { cx: (left + right) / 2, cy: (top + bottom) / 2, halfW: (right - left) / 2, halfH: (bottom - top) / 2 };
    }

    function getCharacterStageTransform(target) {
      const song = AppState.activeSong;
      if (typeof target === 'boolean') target = target ? 'player' : 'opponent';
      const line = getSongStrumLines(song).find(entry => entry.id === target);
      if (line && target !== 'opponent' && target !== 'player') {
        ensureSongStageInitialized();
        const items = song.customStage.items;
        for (let i = items.length - 1; i >= 0; i--) {
          if (items[i].type === 'character' && items[i].lineId === target) return items[i];
        }
        return null;
      }
      const items = song.customStage && Array.isArray(song.customStage.items)
        ? song.customStage.items : createDefaultStageData(song).items;
      const role = target === 'player' ? 'player' : 'opponent';
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.type === 'character' && item.role === role) return item;
      }
      return null;
    }

    function getCharacterPartMatrix(part, character, rig) {
      return new DOMMatrix().translate(character.x, character.y)
        .scale(character.scaleX || 1, character.scaleY || 1)
        .multiply(getCharacterPartRigMatrix(part.partGroup || 'torso', rig));
    }

    function getCharPartBoundsInStage(part, character, rig) {
      return getShapeBounds(part, getCharacterPartMatrix(part, character, rig));
    }

    function getEditorCameraOffset(tab, canvas, camBox = null) {
      if (EditorState.previewParallax === false) {
        return { x: 0, y: 0 };
      }
      const view = getEditorViewportState(tab);
      const fitMult = tab === 'char'
        ? (Boolean(document.getElementById('chk-char-cam-frame')?.checked) ? 0.86 : 1)
        : (Boolean(document.getElementById('chk-stage-cam-frame')?.checked) ? 0.86 : 1);
      const cw = (canvas && canvas.width) || 1280;
      const ch = (canvas && canvas.height) || 720;
      const { scale } = computeCanvasViewportTransform(cw, ch, fitMult, view);
      const cameraZoom = typeof getStageCameraZoom === 'function' ? getStageCameraZoom(AppState.activeSong) : 1;
      const totalScale = (scale * cameraZoom) || 1;

      const panCamX = -(Number(view.panX) || 0) / totalScale;
      const panCamY = -(Number(view.panY) || 0) / totalScale;

      const targetCamX = camBox && Number.isFinite(camBox.cx) ? (camBox.cx - 640) : 0;
      const targetCamY = camBox && Number.isFinite(camBox.cy) ? (camBox.cy - 360) : 0;

      return {
        x: panCamX + targetCamX,
        y: panCamY + targetCamY
      };
    }

    function getItemScrollOffset(item, camOffsetX = 0, camOffsetY = 0) {
      const sx = Number.isFinite(item?.scrollX) ? item.scrollX : 1;
      const sy = Number.isFinite(item?.scrollY) ? item.scrollY : 1;
      return {
        dx: camOffsetX * (1 - sx),
        dy: camOffsetY * (1 - sy)
      };
    }

    function getStageItemBounds(item, camOffsetX = 0, camOffsetY = 0) {
      const { dx, dy } = getItemScrollOffset(item, camOffsetX, camOffsetY);
      const shift = (b) => ({ cx: b.cx + dx, cy: b.cy + dy, halfW: b.halfW, halfH: b.halfH });
      if (item.type === 'builtInBg') {
        return shift({ cx: item.x, cy: item.y, halfW: 640 * Math.abs(item.scaleX || 1), halfH: 360 * Math.abs(item.scaleY || 1) });
      }
      if (item.type === 'image') {
        const asset = getImageAsset(item.url);
        const width = asset && asset.loaded ? asset.image.naturalWidth : 100;
        const height = asset && asset.loaded ? asset.image.naturalHeight : 100;
        const halfW = width * Math.abs(item.scaleX || 1) / 2;
        const halfH = height * Math.abs(item.scaleY || 1) / 2;
        return shift({
          cx: item.originTopLeft ? item.x + halfW : item.x,
          cy: item.originTopLeft ? item.y + halfH : item.y,
          halfW,
          halfH
        });
      }
      if (item.type === 'video') {
        const width = Number.isFinite(Number(item.width)) && Number(item.width) > 0 ? Number(item.width) : 1280;
        const height = Number.isFinite(Number(item.height)) && Number(item.height) > 0 ? Number(item.height) : 720;
        const halfW = width * Math.abs(item.scaleX || 1) / 2;
        const halfH = height * Math.abs(item.scaleY || 1) / 2;
        return shift({
          cx: item.originTopLeft ? item.x + halfW : item.x,
          cy: item.originTopLeft ? item.y + halfH : item.y,
          halfW,
          halfH
        });
      }
      if (item.type === 'spritesheet') {
        const animKeys = item.animations ? Object.keys(item.animations) : [];
        const animName = item.defaultAnimation && animKeys.includes(item.defaultAnimation)
          ? item.defaultAnimation
          : animKeys[0];
        const firstFrame = animName && item.animations[animName] && item.animations[animName][0];
        const w = firstFrame ? (firstFrame.frameWidth || firstFrame.width) : 140;
        const h = firstFrame ? (firstFrame.frameHeight || firstFrame.height) : 140;
        const halfW = (w * Math.abs(item.scaleX || 1)) / 2;
        const halfH = (h * Math.abs(item.scaleY || 1)) / 2;
        return shift({
          cx: item.originTopLeft ? item.x + halfW : item.x,
          cy: item.originTopLeft ? item.y + halfH : item.y,
          halfW,
          halfH
        });
      }
      if (item.type === 'character') {
        const song = AppState.activeSong;
        const isPlayer = item.role === 'player';
        const target = (item.role === 'opponent' || item.role === 'player') ? item.role : (item.lineId || item.role);
        const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, target) : null;
        if (sheet) {
          const idleAnim = typeof getSpriteAnimationName === 'function'
            ? getSpriteAnimationName(sheet, -1, false)
            : null;
          const mergedAnims = typeof getMergedSheetAnimations === 'function'
            ? getMergedSheetAnimations(sheet)
            : (sheet.animations || {});
          const animKeys = Object.keys(mergedAnims);
          const animName = (idleAnim && mergedAnims[idleAnim]?.length)
            ? idleAnim
            : (sheet.previewAnimation && mergedAnims[sheet.previewAnimation]?.length)
              ? sheet.previewAnimation
              : animKeys.find(k => Array.isArray(mergedAnims[k]) && mergedAnims[k].length);
          const activeSheet = (animName && typeof resolveAnimationSourceSheet === 'function')
            ? resolveAnimationSourceSheet(sheet, animName)
            : sheet;
          const frames = animName && activeSheet && activeSheet.animations
            ? activeSheet.animations[animName]
            : null;
          const frame = Array.isArray(frames) && frames.length ? frames[0] : null;
          if (activeSheet.isTextureAtlas && activeSheet.atlasData) {
            const timelineFrame = Number.isFinite(frame) ? frame : 0;
            const mulMat = (p, m) => ({
              a: p.a * m.a + p.c * m.b,
              b: p.b * m.a + p.d * m.b,
              c: p.a * m.c + p.c * m.d,
              d: p.b * m.c + p.d * m.d,
              e: p.a * m.e + p.c * m.f + p.e,
              f: p.b * m.e + p.d * m.f + p.f
            });
            const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
            const walkAtlas = (tl, fIdx, pm, depth) => {
              if (!tl || !Array.isArray(tl.L) || depth > 12) return;
              for (let li = tl.L.length - 1; li >= 0; li--) {
                const layer = tl.L[li];
                if (!layer || !Array.isArray(layer.FR)) continue;
                let activeKf = null;
                for (let ki = 0; ki < layer.FR.length; ki++) {
                  const kf = layer.FR[ki];
                  const start = Number(kf.I) || 0;
                  const dur = Math.max(1, Number(kf.DU) || 1);
                  if (fIdx >= start && fIdx < start + dur) {
                    activeKf = kf;
                    break;
                  }
                }
                if (!activeKf || !Array.isArray(activeKf.E)) continue;
                const localOffset = Math.max(0, fIdx - (Number(activeKf.I) || 0));
                for (let ei = 0; ei < activeKf.E.length; ei++) {
                  const entry = activeKf.E[ei];
                  if (!entry) continue;
                  if (entry.ASI) {
                    const sprite = activeSheet.atlasData.sprites[entry.ASI.N];
                    if (!sprite || sprite.w <= 0 || sprite.h <= 0) continue;
                    const cm = mulMat(pm, extractAnimateMatrix2D(entry.ASI));
                    const w = sprite.rotated ? sprite.h : sprite.w;
                    const h = sprite.rotated ? sprite.w : sprite.h;
                    const corners = [[0, 0], [w, 0], [w, h], [0, h]];
                    for (const [cx, cy] of corners) {
                      const tx = cm.a * cx + cm.c * cy + cm.e;
                      const ty = cm.b * cx + cm.d * cy + cm.f;
                      if (tx < bounds.minX) bounds.minX = tx;
                      if (tx > bounds.maxX) bounds.maxX = tx;
                      if (ty < bounds.minY) bounds.minY = ty;
                      if (ty > bounds.maxY) bounds.maxY = ty;
                    }
                  } else if (entry.SI) {
                    const si = entry.SI;
                    const sym = activeSheet.atlasData.symbols[si.SN];
                    if (!sym || !sym.TL) continue;
                    const cm = mulMat(pm, extractAnimateMatrix2D(si));
                    const firstFrame = Number(si.FF) || 0;
                    const loopMode = si.LP || 'LP';
                    const symTotal = getAnimateTimelineMaxFrames(sym.TL);
                    let subFrame = firstFrame;
                    if (loopMode === 'SF') {
                      subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame));
                    } else if (loopMode === 'PO') {
                      subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame + localOffset));
                    } else {
                      subFrame = ((firstFrame + localOffset) % symTotal + symTotal) % symTotal;
                    }
                    walkAtlas(sym.TL, subFrame, cm, depth + 1);
                  }
                }
              }
            };
            walkAtlas(activeSheet.atlasData.mainTimeline, timelineFrame, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, 0);
            if (Number.isFinite(bounds.minX)) {
              const animationSettings = (sheet.animationSettings && sheet.animationSettings[animName]) ||
                (activeSheet.animationSettings && activeSheet.animationSettings[animName]);
              const baseOffsetX = Number.isFinite(activeSheet.offsetX) ? activeSheet.offsetX : (sheet.offsetX || 0);
              const baseOffsetY = Number.isFinite(activeSheet.offsetY) ? activeSheet.offsetY : (sheet.offsetY || 0);
              const offsetX = Number.isFinite(animationSettings && animationSettings.offsetX)
                ? animationSettings.offsetX : baseOffsetX;
              const offsetY = Number.isFinite(animationSettings && animationSettings.offsetY)
                ? animationSettings.offsetY : baseOffsetY;
              const flipScaleX = (activeSheet.flipX !== undefined ? activeSheet.flipX : sheet.flipX) ? -1 : 1;
              const sheetScaleX = Number.isFinite(activeSheet.scaleX) ? activeSheet.scaleX : (sheet.scaleX || 1);
              const sheetScaleY = Number.isFinite(activeSheet.scaleY) ? activeSheet.scaleY : (sheet.scaleY || 1);
              const totalScaleX = (item.scaleX || 1) * sheetScaleX * flipScaleX;
              const totalScaleY = (item.scaleY || 1) * sheetScaleY;

              const x1 = item.x + offsetX + bounds.minX * totalScaleX;
              const x2 = item.x + offsetX + bounds.maxX * totalScaleX;
              const y1 = item.y + offsetY + bounds.minY * totalScaleY;
              const y2 = item.y + offsetY + bounds.maxY * totalScaleY;
              const left = Math.min(x1, x2);
              const right = Math.max(x1, x2);
              const top = Math.min(y1, y2);
              const bottom = Math.max(y1, y2);
              return shift({
                cx: (left + right) / 2,
                cy: (top + bottom) / 2,
                halfW: (right - left) / 2,
                halfH: (bottom - top) / 2
              });
            }
          }
          if (frame && Number.isFinite(frame.width) && frame.width > 0 && Number.isFinite(frame.height) && frame.height > 0) {
            const usePsychOffsets = Boolean(sheet.usePsychOffsets || activeSheet.usePsychOffsets);
            const usePositionFix = Boolean(sheet.positionFix === true || activeSheet.positionFix === true);
            const animationSettings = (sheet.animationSettings && sheet.animationSettings[animName]) ||
              (activeSheet.animationSettings && activeSheet.animationSettings[animName]);
            const baseOffsetX = Number.isFinite(activeSheet.offsetX) ? activeSheet.offsetX : (sheet.offsetX || 0);
            const baseOffsetY = Number.isFinite(activeSheet.offsetY) ? activeSheet.offsetY : (sheet.offsetY || 0);
            const rawOffsetX = Number.isFinite(animationSettings && animationSettings.offsetX)
              ? animationSettings.offsetX : baseOffsetX;
            const rawOffsetY = Number.isFinite(animationSettings && animationSettings.offsetY)
              ? animationSettings.offsetY : baseOffsetY;
            const flipScaleX = (activeSheet.flipX !== undefined ? activeSheet.flipX : sheet.flipX) ? -1 : 1;
            const sheetScaleX = Number.isFinite(activeSheet.scaleX) ? activeSheet.scaleX : (sheet.scaleX || 1);
            const sheetScaleY = Number.isFinite(activeSheet.scaleY) ? activeSheet.scaleY : (sheet.scaleY || 1);
            const absScaleX = (item.scaleX || 1) * sheetScaleX;
            const totalScaleX = absScaleX * flipScaleX;
            const totalScaleY = (item.scaleY || 1) * sheetScaleY;
            const offsetX = usePsychOffsets ? (-rawOffsetX * absScaleX) : rawOffsetX;
            const offsetY = usePsychOffsets ? (-rawOffsetY * totalScaleY) : rawOffsetY;

            const refFrame = (usePsychOffsets && sheet._psychRefFrame) ? sheet._psychRefFrame : frame;
            const frameWidth = Number.isFinite(refFrame.frameWidth) && refFrame.frameWidth > 0 ? refFrame.frameWidth : refFrame.width;
            const frameHeight = Number.isFinite(refFrame.frameHeight) && refFrame.frameHeight > 0 ? refFrame.frameHeight : refFrame.height;
            const frameX = Number.isFinite(frame.frameX) ? frame.frameX : 0;
            const frameY = Number.isFinite(frame.frameY) ? frame.frameY : 0;
            const effectiveTopLeft = item.originTopLeft || (usePsychOffsets && !usePositionFix);
            const anchorX = effectiveTopLeft ? 0 : -frameWidth / 2;
            const anchorY = effectiveTopLeft ? 0 : -frameHeight;

            const x1 = item.x + offsetX + (anchorX - frameX) * totalScaleX;
            const x2 = item.x + offsetX + (anchorX - frameX + frame.width) * totalScaleX;
            const y1 = item.y + offsetY + (anchorY - frameY) * totalScaleY;
            const y2 = item.y + offsetY + (anchorY - frameY + frame.height) * totalScaleY;
            const left = Math.min(x1, x2);
            const right = Math.max(x1, x2);
            const top = Math.min(y1, y2);
            const bottom = Math.max(y1, y2);

            return shift({
              cx: (left + right) / 2,
              cy: (top + bottom) / 2,
              halfW: (right - left) / 2,
              halfH: (bottom - top) / 2
            });
          }
        }
        const line = item.lineId && getSongStrumLines(song).find(entry => entry.id === item.lineId);
        const custom = line && song.customCharacters && song.customCharacters.lines
          ? song.customCharacters.lines[line.id]
          : song.customCharacters && song.customCharacters[item.role];
        const parts = custom && custom.length ? custom : createDefaultCharacterParts(line && line.preset || (isPlayer ? 'player' : 'opponent'), song);
        const rig = stagePreviewRig || getCharacterRigTransform(-1, performance.now() / 1000, song.bpm || 120);
        const bounds = parts.filter(part => isCharacterPartVisible(part, -1))
          .map(part => getCharPartBoundsInStage(part, item, rig));
        if (bounds.length) {
          const left = Math.min(...bounds.map(b => b.cx - b.halfW));
          const right = Math.max(...bounds.map(b => b.cx + b.halfW));
          const top = Math.min(...bounds.map(b => b.cy - b.halfH));
          const bottom = Math.max(...bounds.map(b => b.cy + b.halfH));
          const halfW = (right - left) / 2;
          const halfH = (bottom - top) / 2;
          return shift({
            cx: item.originTopLeft ? item.x + halfW : (left + right) / 2,
            cy: item.originTopLeft ? item.y + halfH : (top + bottom) / 2,
            halfW,
            halfH
          });
        }
      }
      return shift(getShapeBounds(item));
    }

    function renderStageEditorCanvas() {
      const canvas = document.getElementById('stage-editor-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;

      const { showCamFrame, scale, offsetX, offsetY, viewZoom } = getStageCanvasTransform(canvas);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);

      ctx.fillStyle = '#07050e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      ctx.save();
      ctx.translate(640, 360);
      ctx.scale(cameraZoom, cameraZoom);
      ctx.translate(-640, -360);

      const camBox = showCamFrame ? getStageCenterCameraBox(AppState.activeSong) : null;
      const nowSec = performance.now() / 1000;
      const camOffset = getEditorCameraOffset('stage', canvas, camBox);
      window._editorCamOffset = camOffset;
      stagePreviewRig = getCharacterRigTransform(-1, nowSec, AppState.activeSong.bpm || 120);
      renderSongStage(ctx, 1280, 720, AppState.activeSong, -1, -1, nowSec);
      window._editorCamOffset = null;

      // Selection Bounding Box for Selected Stage Layer or Full Group
      const selGroup = getSelectedStageGroup();
      const sel = getSelectedStageItem();
      if (selGroup) {
        const members = getStageGroupMemberItems(selGroup);
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 2 / (cameraZoom * viewZoom);
        ctx.setLineDash([5 / (cameraZoom * viewZoom), 5 / (cameraZoom * viewZoom)]);
        members.forEach(m => {
          const mb = getStageItemBounds(m, camOffset.x, camOffset.y);
          ctx.strokeRect(mb.cx - mb.halfW, mb.cy - mb.halfH, mb.halfW * 2, mb.halfH * 2);
          minX = Math.min(minX, mb.cx - mb.halfW);
          minY = Math.min(minY, mb.cy - mb.halfH);
          maxX = Math.max(maxX, mb.cx + mb.halfW);
          maxY = Math.max(maxY, mb.cy + mb.halfH);
        });
        if (Number.isFinite(minX)) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3 / (cameraZoom * viewZoom);
          ctx.setLineDash([8 / (cameraZoom * viewZoom), 6 / (cameraZoom * viewZoom)]);
          ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        }
        ctx.restore();
      } else if (sel) {
        ctx.strokeStyle = '#00f0ff';
        ctx.lineWidth = 3 / (cameraZoom * viewZoom);
        ctx.setLineDash([8 / (cameraZoom * viewZoom), 6 / (cameraZoom * viewZoom)]);
        const b = getStageItemBounds(sel, camOffset.x, camOffset.y);
        ctx.strokeRect(b.cx - b.halfW, b.cy - b.halfH, b.halfW * 2, b.halfH * 2);
      }

      ctx.restore();

      if (showCamFrame && camBox) {
        drawGameplayCameraBox(ctx, canvas, scale, offsetX, offsetY, viewZoom, cameraZoom, camBox.boxX, camBox.boxY, camBox.boxW, camBox.boxH);
        if (camBox.moving && typeof requestAnimationFrame === 'function') {
          if (!editorCamPreview.stageRafId) {
            editorCamPreview.stageRafId = requestAnimationFrame(() => {
              editorCamPreview.stageRafId = 0;
              renderStageEditorCanvas();
            });
          }
        } else {
          editorCamPreview.stageLastTs = 0;
        }
      }

      ctx.restore();
    }

    // Drag & Drop directly on Stage Editor Canvas
    const stageCanvasEl = document.getElementById('stage-editor-canvas');
    let stageDragSnapshot = null;
    let charDragSnapshot = null;
    let editorPanState = null;
    let spacePanHeld = false;

    function updateEditorCanvasCursors() {
      const cursor = editorPanState ? 'grabbing' : (spacePanHeld ? 'grab' : 'move');
      if (stageCanvasEl) stageCanvasEl.style.cursor = cursor;
      const charCanvas = document.getElementById('char-editor-canvas');
      if (charCanvas) charCanvas.style.cursor = cursor;
    }

    function startEditorCanvasPan(tab, canvasEl, e) {
      editorPanState = {
        tab,
        canvasEl,
        view: getEditorViewportState(tab),
        lastX: e.clientX,
        lastY: e.clientY
      };
      updateEditorCanvasCursors();
    }

    function shouldPanOnMouseDown(e) {
      return e.button === 1 || e.button === 2 || (e.button === 0 && (spacePanHeld || e.altKey));
    }

    function attachEditorViewportInteractions(tab, canvasEl) {
      canvasEl.addEventListener('contextmenu', e => e.preventDefault());
      canvasEl.addEventListener('wheel', e => {
        e.preventDefault();
        const rect = canvasEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const canvasX = (e.clientX - rect.left) * canvasEl.width / rect.width;
        const canvasY = (e.clientY - rect.top) * canvasEl.height / rect.height;
        const view = getEditorViewportState(tab);
        const factor = Math.exp(-Math.max(-180, Math.min(180, e.deltaY)) * 0.0018);
        zoomEditorViewAtPoint(view, canvasEl.width, canvasEl.height, view.zoom * factor, canvasX, canvasY);
        syncEditorViewControls();
      }, { passive: false });
    }

    attachEditorViewportInteractions('stage', stageCanvasEl);

    function getStageCanvasLogicalCoords(e) {
      const rect = stageCanvasEl.getBoundingClientRect();
      const { scale, offsetX, offsetY } = getStageCanvasTransform(stageCanvasEl);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);
      const px = ((e.clientX - rect.left) * stageCanvasEl.width / rect.width - offsetX) / scale;
      const py = ((e.clientY - rect.top) * stageCanvasEl.height / rect.height - offsetY) / scale;
      return {
        lx: 640 + (px - 640) / cameraZoom,
        ly: 360 + (py - 360) / cameraZoom
      };
    }

    stageCanvasEl.addEventListener('mousedown', (e) => {
      if (shouldPanOnMouseDown(e)) {
        e.preventDefault();
        startEditorCanvasPan('stage', stageCanvasEl, e);
        return;
      }
      if (e.button !== 0) return;

      const { lx, ly } = getStageCanvasLogicalCoords(e);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);
      const viewZoom = getEditorViewportState('stage').zoom;

      ensureSongStageInitialized();
      const items = AppState.activeSong.customStage.items;
      let hitItem = false;
      // Pick topmost item near cursor
      const showCamFrame = Boolean(document.getElementById('chk-stage-cam-frame')?.checked);
      const activeCamBox = showCamFrame ? getStageCenterCameraBox(AppState.activeSong) : null;
      const camOffset = getEditorCameraOffset('stage', stageCanvasEl, activeCamBox);
      const activeGroup = getSelectedStageGroup();
      const activeGroupMembers = activeGroup ? getStageGroupMemberItems(activeGroup) : [];

      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        const b = getStageItemBounds(it, camOffset.x, camOffset.y);
        const { dx, dy } = getItemScrollOffset(it, camOffset.x, camOffset.y);
        const pad = it.type === 'builtInBg' ? 0 : 8 / (cameraZoom * viewZoom);
        if (Math.abs(lx - b.cx) <= b.halfW + pad && Math.abs(ly - b.cy) <= b.halfH + pad) {
          hitItem = true;
          stageDragSnapshot = createStudioSnapshot();
          if (activeGroup && activeGroupMembers.includes(it)) {
            EditorState.draggingGroup = {
              group: activeGroup,
              anchorItem: it,
              anchorOffsetX: (lx - dx) - it.x,
              anchorOffsetY: (ly - dy) - it.y,
              members: activeGroupMembers.map(m => ({ item: m, startX: Number(m.x) || 0, startY: Number(m.y) || 0 }))
            };
            EditorState.draggingItem = null;
          } else {
            EditorState.draggingGroup = null;
            EditorState.selectedStageId = it.id;
            EditorState.draggingItem = it;
            EditorState.dragOffsetX = (lx - dx) - it.x;
            EditorState.dragOffsetY = (ly - dy) - it.y;
            if (it && it.type === 'character') {
              editorCamPreview.stageTarget = (it.role === 'opponent' || it.role === 'player')
                ? it.role
                : (it.lineId || 'center');
              syncStageCamPosControls();
              focusPreviewAndGameplayCameraOnCharacter(it.lineId || it.role || 'opponent');
            }
          }
          renderStageLayerList();
          syncStagePropPanel();
          break;
        }
      }
      if (!hitItem) startEditorCanvasPan('stage', stageCanvasEl, e);
    });

    window.addEventListener('mousemove', (e) => {
      if (editorPanState) {
        const rect = editorPanState.canvasEl.getBoundingClientRect();
        const scaleX = rect.width ? editorPanState.canvasEl.width / rect.width : 1;
        const scaleY = rect.height ? editorPanState.canvasEl.height / rect.height : 1;
        panEditorView(
          editorPanState.view,
          (e.clientX - editorPanState.lastX) * scaleX,
          (e.clientY - editorPanState.lastY) * scaleY
        );
        editorPanState.lastX = e.clientX;
        editorPanState.lastY = e.clientY;
        return;
      }
      if (EditorState.draggingGroup && EditorState.activeTab === 'stage') {
        const dg = EditorState.draggingGroup;
        const { lx, ly } = getStageCanvasLogicalCoords(e);
        const showCamFrame = Boolean(document.getElementById('chk-stage-cam-frame')?.checked);
        const activeCamBox = showCamFrame ? getStageCenterCameraBox(AppState.activeSong) : null;
        const camOffset = getEditorCameraOffset('stage', stageCanvasEl, activeCamBox);
        const { dx, dy } = getItemScrollOffset(dg.anchorItem, camOffset.x, camOffset.y);
        const anchorEntry = dg.members.find(m => m.item === dg.anchorItem) || dg.members[0];
        if (!anchorEntry) return;
        const nextAnchorX = Math.round((lx - dx) - dg.anchorOffsetX);
        const nextAnchorY = Math.round((ly - dy) - dg.anchorOffsetY);
        const moveX = nextAnchorX - anchorEntry.startX;
        const moveY = nextAnchorY - anchorEntry.startY;
        if (moveX === 0 && moveY === 0 && dg.anchorItem.x === anchorEntry.startX && dg.anchorItem.y === anchorEntry.startY) return;
        if (stageDragSnapshot) {
          recordStudioHistory(stageDragSnapshot);
          stageDragSnapshot = null;
        }
        dg.members.forEach(m => {
          m.item.x = m.startX + moveX;
          m.item.y = m.startY + moveY;
        });
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        syncStagePropPanel();
        return;
      }
      if (!EditorState.draggingItem) return;
      if (EditorState.activeTab === 'stage') {
        const { lx, ly } = getStageCanvasLogicalCoords(e);
        const showCamFrame = Boolean(document.getElementById('chk-stage-cam-frame')?.checked);
        const activeCamBox = showCamFrame ? getStageCenterCameraBox(AppState.activeSong) : null;
        const camOffset = getEditorCameraOffset('stage', stageCanvasEl, activeCamBox);
        const { dx, dy } = getItemScrollOffset(EditorState.draggingItem, camOffset.x, camOffset.y);
        const x = Math.round((lx - dx) - EditorState.dragOffsetX);
        const y = Math.round((ly - dy) - EditorState.dragOffsetY);
        if (x === EditorState.draggingItem.x && y === EditorState.draggingItem.y) return;
        if (stageDragSnapshot) {
          recordStudioHistory(stageDragSnapshot);
          stageDragSnapshot = null;
        }
        EditorState.draggingItem.x = x;
        EditorState.draggingItem.y = y;
        AppState.activeSong.customStage.modified = true;
        updateStudioCustomBadge();
        syncStagePropPanel();
      } else if (EditorState.activeTab === 'char') {
        const { lx, ly } = getCharCanvasLogicalCoords(e);
        const character = getCharacterStageTransform(EditorState.selectedCharTarget);
        if (!character || !charPreviewRig) return;
        const showCharCam = Boolean(document.getElementById('chk-char-cam-frame')?.checked);
        const charCamBox = showCharCam ? { cx: editorCamPreview.charX, cy: editorCamPreview.charY } : null;
        const camOffset = getEditorCameraOffset('char', charCanvasEl, charCamBox);
        const charScroll = getItemScrollOffset(character, camOffset.x, camOffset.y);
        const point = new DOMPoint(lx - charScroll.dx, ly - charScroll.dy).matrixTransform(getCharacterPartMatrix(EditorState.draggingItem, character, charPreviewRig).inverse());
        const x = Math.round(point.x - EditorState.dragOffsetX);
        const y = Math.round(point.y - EditorState.dragOffsetY);
        if (x === EditorState.draggingItem.x && y === EditorState.draggingItem.y) return;
        if (charDragSnapshot) {
          recordStudioHistory(charDragSnapshot);
          charDragSnapshot = null;
        }
        EditorState.draggingItem.x = x;
        EditorState.draggingItem.y = y;
        markActiveCharacterModified();
        syncCharPropPanel();
      }
    });

    window.addEventListener('mouseup', () => {
      EditorState.draggingItem = null;
      EditorState.draggingGroup = null;
      stageDragSnapshot = null;
      charDragSnapshot = null;
      if (editorPanState) {
        editorPanState = null;
        updateEditorCanvasCursors();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || AppState.screen !== 'editor') return;
      if (EditorState.activeTab !== 'stage' && EditorState.activeTab !== 'char') return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      e.preventDefault();
      if (!spacePanHeld) {
        spacePanHeld = true;
        updateEditorCanvasCursors();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && spacePanHeld) {
        spacePanHeld = false;
        updateEditorCanvasCursors();
      }
    });

    window.addEventListener('blur', () => {
      spacePanHeld = false;
      editorPanState = null;
      updateEditorCanvasCursors();
    });

    [
      ['stage', 'stage-editor-canvas', 'btn-stage-view-zoom-in', 'btn-stage-view-zoom-out', 'btn-stage-view-reset'],
      ['char', 'char-editor-canvas', 'btn-char-view-zoom-in', 'btn-char-view-zoom-out', 'btn-char-view-reset']
    ].forEach(([tab, canvasId, zoomInId, zoomOutId, resetId]) => {
      const canvasEl = document.getElementById(canvasId);
      const zoomInBtn = document.getElementById(zoomInId);
      const zoomOutBtn = document.getElementById(zoomOutId);
      const resetBtn = document.getElementById(resetId);
      const zoomBy = factor => {
        if (!canvasEl) return;
        const view = getEditorViewportState(tab);
        zoomEditorViewAtPoint(view, canvasEl.width, canvasEl.height, view.zoom * factor, canvasEl.width / 2, canvasEl.height / 2);
        syncEditorViewControls();
      };
      if (zoomInBtn) zoomInBtn.addEventListener('click', () => zoomBy(1.25));
      if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => zoomBy(0.8));
      if (resetBtn) resetBtn.addEventListener('click', () => resetEditorView(tab));
    });

    // --- Character Editor Controls ---
    function getActiveCharacterShapes() {
      ensureSongCharactersInitialized();
      return getCharTargetParts(EditorState.selectedCharTarget);
    }

    function getCharTargetParts(target) {
      const characters = AppState.activeSong.customCharacters;
      const baseTarget = String(target || 'opponent').startsWith('cov-') ? String(target).slice(4) : target;
      if (baseTarget === 'opponent' || baseTarget === 'player') return characters[baseTarget];
      const lines = getSongStrumLines(AppState.activeSong);
      const line = lines.find(entry => entry.id === target);
      if (!line) return characters.opponent;
      if (!characters.lines) characters.lines = {};
      if (!characters.lines[target]) characters.lines[target] = createDefaultCharacterParts(line.preset || 'dad', AppState.activeSong);
      return characters.lines[target];
    }

    function setCharTargetParts(target, parts, preset) {
      const characters = AppState.activeSong.customCharacters;
      if (target === 'opponent' || target === 'player') {
        characters[target] = parts;
        characters[target + 'Preset'] = preset;
        characters[target + 'Modified'] = true;
        const line = getSongStrumLines(AppState.activeSong).find(entry => entry.id === target);
        if (line) {
          line.preset = preset;
          line.characterName = preset;
        }
      } else {
        const line = getSongStrumLines(AppState.activeSong).find(entry => entry.id === target);
        if (!line) throw new Error('Selected strumline no longer exists.');
        if (!characters.lines) characters.lines = {};
        characters.lines[target] = parts;
        characters.linesModified = true;
        line.preset = preset;
        line.characterName = preset;
      }
    }

    const CHARACTER_POSES = [
      { key: 'idle', pose: -1 },
      { key: 'left', pose: 0 },
      { key: 'down', pose: 1 },
      { key: 'up', pose: 2 },
      { key: 'right', pose: 3 },
      { key: 'miss', pose: 4 }
    ];
    const LEGACY_POSE_VISIBILITY = {
      all: CHARACTER_POSES.map(pose => pose.key),
      idle: ['idle'],
      sing: ['left', 'down', 'up', 'right'],
      normal: ['idle', 'left', 'down', 'up', 'right'],
      miss: ['miss']
    };

    function getCharacterPoseVisibility(shape) {
      if (Array.isArray(shape.poseVisibility)) return shape.poseVisibility;
      return LEGACY_POSE_VISIBILITY[shape.poseVis] || LEGACY_POSE_VISIBILITY.all;
    }

    function getSelectedCharShape() {
      const list = getActiveCharacterShapes();
      return list.find(s => s.id === EditorState.selectedCharShapeId) || null;
    }

    function markActiveCharacterModified() {
      if (!AppState.activeSong.customCharacters) return;
      if (EditorState.selectedCharTarget === 'player') {
        AppState.activeSong.customCharacters.playerModified = true;
      } else if (EditorState.selectedCharTarget !== 'opponent') {
        AppState.activeSong.customCharacters.linesModified = true;
      } else {
        AppState.activeSong.customCharacters.opponentModified = true;
      }
      updateStudioCustomBadge();
    }

    function syncCharTargetOptions() {
      syncStageLightningControls();
      const select = document.getElementById('char-target-line');
      if (!select) return;
      const song = AppState.activeSong;
      const lines = getSongStrumLines(song);
      select.replaceChildren();
      lines.forEach((line, index) => {
        const option = document.createElement('option');
        option.value = line.id;
        option.textContent = `${getStrumLineDisplayName(line, index)} — ${line.attachment}${line.playable ? ' (playable)' : ''}`;
        select.appendChild(option);
      });

      const hasErectLightning = Boolean(song?.customStage?.lightningEnabled && song?.customStage?.lightningMode === 'erect');
      if (hasErectLightning) {
        lines.forEach((line, index) => {
          const option = document.createElement('option');
          option.value = `cov-${line.id}`;
          option.textContent = `Cov Char — ${getStrumLineDisplayName(line, index)}`;
          select.appendChild(option);
        });
      }

      if (!hasErectLightning && String(EditorState.selectedCharTarget || '').startsWith('cov-')) {
        EditorState.selectedCharTarget = EditorState.selectedCharTarget.slice(4) || 'opponent';
      }
      select.value = EditorState.selectedCharTarget;

      const resolveTargetButtonLabel = (targetId, fallbackLabel) => {
        const metaName = song?.customCharacters?.meta?.[targetId]?.characterName;
        if (typeof metaName === 'string' && metaName.trim()) {
          return metaName.trim().toUpperCase();
        }
        const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, targetId) : null;
        if (sheet && typeof sheet.characterName === 'string' && sheet.characterName.trim()) {
          return sheet.characterName.trim().toUpperCase();
        }
        return fallbackLabel;
      };

      // Render one-click buttons for EVERY strumline (Opponent, Player, GF, Custom, and Cov Char)
      const oppBtn = document.getElementById('btn-char-target-opponent');
      const plyBtn = document.getElementById('btn-char-target-player');
      const btnRow = oppBtn ? oppBtn.parentElement : null;
      if (btnRow) {
        btnRow.className = 'flex flex-wrap gap-1.5';
        Array.from(btnRow.querySelectorAll('.btn-char-dynamic-target')).forEach(el => el.remove());

        if (oppBtn) {
          const isOpp = EditorState.selectedCharTarget === 'opponent';
          const oppLabel = resolveTargetButtonLabel('opponent', 'OPPONENT');
          oppBtn.textContent = oppLabel;
          oppBtn.title = oppLabel;
          oppBtn.className = `btn-fnf flex-1 min-w-[96px] py-1.5 px-2 rounded-lg font-display text-[11px] truncate ${
            isOpp ? 'bg-[#c24bff] text-white shadow-[2px_2px_0_#000]' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`;
        }
        if (plyBtn) {
          const isPly = EditorState.selectedCharTarget === 'player';
          const plyLabel = resolveTargetButtonLabel('player', 'PLAYER (BF)');
          plyBtn.textContent = plyLabel;
          plyBtn.title = plyLabel;
          plyBtn.className = `btn-fnf flex-1 min-w-[96px] py-1.5 px-2 rounded-lg font-display text-[11px] truncate ${
            isPly ? 'bg-[#00f0ff] text-black shadow-[2px_2px_0_#000]' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`;
        }

        if (!btnRow.dataset.dynamicTargetBound) {
          btnRow.dataset.dynamicTargetBound = '1';
          btnRow.addEventListener('click', (e) => {
            const dynBtn = e.target.closest('.btn-char-dynamic-target');
            if (!dynBtn || !dynBtn.dataset.charTargetId) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            setCharEditorTarget(dynBtn.dataset.charTargetId);
          });
        }

        const makeQuickBtn = (targetId, labelText, activeClasses) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.charTargetId = targetId;
          const isActive = EditorState.selectedCharTarget === targetId;
          btn.className = `btn-char-dynamic-target btn-fnf flex-1 min-w-[84px] py-1.5 px-2 rounded-lg font-display text-[11px] truncate cursor-pointer relative z-20 ${
            isActive ? activeClasses : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
          }`;
          btn.textContent = labelText;
          btn.title = labelText;
          const activateTarget = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
            const sel = document.getElementById('char-target-line');
            if (sel) sel.value = targetId;
            setCharEditorTarget(targetId);
          };
          btn.addEventListener('pointerdown', activateTarget);
          btn.addEventListener('click', activateTarget);
          btnRow.appendChild(btn);
        };

        lines.forEach((line, index) => {
          if (line.id === 'opponent' || line.id === 'player') return;
          const isGf = Boolean(line.id === 'gf' || line.isGfStrum);
          const fallback = isGf ? 'GF' : getStrumLineDisplayName(line, index).toUpperCase();
          const shortLabel = resolveTargetButtonLabel(line.id, fallback);
          const activeStyle = isGf
            ? 'bg-[#ff2a85] text-white shadow-[2px_2px_0_#000]'
            : 'bg-emerald-400 text-black shadow-[2px_2px_0_#000]';
          makeQuickBtn(line.id, shortLabel, activeStyle);
        });

        if (hasErectLightning) {
          lines.forEach((line, index) => {
            const covId = `cov-${line.id}`;
            const baseName = resolveTargetButtonLabel(line.id, getStrumLineDisplayName(line, index).toUpperCase());
            const covLabel = resolveTargetButtonLabel(covId, `COV: ${baseName}`);
            makeQuickBtn(covId, covLabel, 'bg-amber-400 text-black shadow-[2px_2px_0_#000]');
          });
        }
      }

      syncCharOrganizationControls();
    }

    let charMetaEditInProgress = false;
    function getCharMetaBucket(song, target) {
      if (!song) return null;
      if (!song.customCharacters) song.customCharacters = {};
      if (!song.customCharacters.meta || typeof song.customCharacters.meta !== 'object') {
        song.customCharacters.meta = {};
      }
      if (!song.customCharacters.meta[target] || typeof song.customCharacters.meta[target] !== 'object') {
        song.customCharacters.meta[target] = {};
      }
      return song.customCharacters.meta[target];
    }

    function ensureCharOrganizationControls() {
      const presetSel = document.getElementById('select-char-preset');
      const targetSel = document.getElementById('char-target-line');
      const anchor = (presetSel && presetSel.closest('div, label')) || (targetSel && targetSel.closest('div, label'));
      if (!anchor || document.getElementById('ch-organization-panel')) return;

      const wrap = document.createElement('div');
      wrap.id = 'ch-organization-panel';
      wrap.className = 'mt-2 space-y-2 rounded-xl border border-pink-500/40 bg-pink-950/20 p-2.5 text-xs';
      wrap.innerHTML = [
        '<div class="font-bold text-pink-300 text-[11px] uppercase tracking-wide">Character Organization</div>',
        '<div class="grid grid-cols-2 gap-2">',
        '  <label class="block text-[10px] font-bold text-slate-300">Character Name',
        '    <input id="ch-meta-char-name" type="text" placeholder="e.g. Boyfriend (Dark)" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-slate-300">Section Name',
        '    <input id="ch-meta-section-name" type="text" placeholder="e.g. Week 2" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-cyan-300">Char Cam Offset X',
        '    <input id="ch-meta-cam-x" type="number" step="5" value="0" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '  <label class="block text-[10px] font-bold text-cyan-300">Char Cam Offset Y',
        '    <input id="ch-meta-cam-y" type="number" step="5" value="0" class="mt-0.5 w-full rounded-lg border border-slate-700 bg-black px-2 py-1 text-xs text-white" />',
        '  </label>',
        '</div>'
      ].join('');

      anchor.insertAdjacentElement('afterend', wrap);

      ['ch-meta-cam-x', 'ch-meta-cam-y'].forEach((id, axis) => {
        const inp = document.getElementById(id);
        if (!inp) return;
        inp.addEventListener('input', () => {
          const song = AppState.activeSong;
          const target = EditorState.selectedCharTarget;
          if (!song || !target) return;
          const val = Number(inp.value);
          if (inp.value.trim() === '' || !Number.isFinite(val)) return;
          if (!charMetaEditInProgress) {
            recordStudioHistory();
            charMetaEditInProgress = true;
          }
          if (!song.customCharacters) song.customCharacters = {};
          if (!song.customCharacters.cameraOffsets) song.customCharacters.cameraOffsets = {};
          const cur = Array.isArray(song.customCharacters.cameraOffsets[target])
            ? [...song.customCharacters.cameraOffsets[target]]
            : Array.of(0, 0);
          cur[axis] = val;
          song.customCharacters.cameraOffsets[target] = cur;
          const sheet = getCharacterSpriteSheet(song, target);
          if (sheet) sheet.cameraOffsets = [...cur];
          markActiveCharacterModified();
          renderCharEditorCanvas();
          scheduleStudioDraftSave();
        });
        inp.addEventListener('change', () => { charMetaEditInProgress = false; });
        inp.addEventListener('blur', () => { charMetaEditInProgress = false; });
      });

      [
        ['ch-meta-char-name', 'characterName'],
        ['ch-meta-section-name', 'sectionName']
      ].forEach(([id, key]) => {
        const input = document.getElementById(id);
        if (!input) return;
        input.addEventListener('input', () => {
          const song = AppState.activeSong;
          const target = EditorState.selectedCharTarget;
          if (!song || !target) return;
          if (!charMetaEditInProgress) {
            recordStudioHistory();
            charMetaEditInProgress = true;
          }
          const meta = getCharMetaBucket(song, target);
          const val = input.value;
          if (val.trim()) meta[key] = val;
          else delete meta[key];

          const sheet = getCharacterSpriteSheet(song, target);
          if (sheet) {
            if (val.trim()) sheet[key] = val;
            else delete sheet[key];
          }
          markActiveCharacterModified();
          if (key === 'characterName') syncCharTargetOptions();
          scheduleStudioDraftSave();
        });
        input.addEventListener('change', () => { charMetaEditInProgress = false; });
        input.addEventListener('blur', () => { charMetaEditInProgress = false; });
      });
    }

    function syncCharOrganizationControls() {
      ensureCharOrganizationControls();
      const song = AppState.activeSong;
      const target = EditorState.selectedCharTarget;
      const meta = song?.customCharacters?.meta?.[target] || {};
      const sheet = getCharacterSpriteSheet(song, target) || {};
      const charNameInput = document.getElementById('ch-meta-char-name');
      const sectionNameInput = document.getElementById('ch-meta-section-name');
      if (charNameInput && document.activeElement !== charNameInput) {
        charNameInput.value = typeof meta.characterName === 'string'
          ? meta.characterName
          : (typeof sheet.characterName === 'string' ? sheet.characterName : '');
      }
      if (sectionNameInput && document.activeElement !== sectionNameInput) {
        sectionNameInput.value = typeof meta.sectionName === 'string'
          ? meta.sectionName
          : (typeof sheet.sectionName === 'string' ? sheet.sectionName : '');
      }
      const camXInp = document.getElementById('ch-meta-cam-x');
      const camYInp = document.getElementById('ch-meta-cam-y');
      const rawOff = Array.isArray(sheet.cameraOffsets)
        ? sheet.cameraOffsets
        : (song?.customCharacters?.cameraOffsets?.[target] || [0, 0]);
      if (camXInp && document.activeElement !== camXInp) camXInp.value = Number(rawOff[0]) || 0;
      if (camYInp && document.activeElement !== camYInp) camYInp.value = Number(rawOff[1]) || 0;
    }

    let activeSpriteAnimation = '';
    let activeSpriteAnimationTarget = '';
    let activeSpriteSheet = null;
    let activeSpriteAnimationStartedAt = 0;
    let ghostSpriteAnimation = '';
    const expandedSpriteAnimations = new Set();
    let spritePropertyEditInProgress = false;

    function getSpriteSheetAtlasFrames(sheet) {
      if (Array.isArray(sheet.atlasFrames) && sheet.atlasFrames.length) return sheet.atlasFrames;
      if (sheet.format === 'atlas' && sheet.atlasData && sheet.atlasData.sprites) {
        const spriteEntries = sheet.atlasData.sprites instanceof Map
          ? Array.from(sheet.atlasData.sprites.values())
          : Object.values(sheet.atlasData.sprites);
        return spriteEntries.map(sp => ({
          name: sp.name,
          x: sp.x,
          y: sp.y,
          width: sp.w,
          height: sp.h,
          frameX: 0,
          frameY: 0,
          frameWidth: sp.rotated ? sp.h : sp.w,
          frameHeight: sp.rotated ? sp.w : sp.h
        }));
      }
      const frames = new Map();
      Object.values(sheet.animations || {}).forEach(animationFrames => {
        if (!Array.isArray(animationFrames)) return;
        animationFrames.forEach(frame => {
          if (frame && frame.name) frames.set(frame.name, frame);
        });
      });
      return Array.from(frames.values());
    }

    function getSpriteAnimationSettings(sheet, name) {
      if (!sheet.animationSettings || typeof sheet.animationSettings !== 'object') sheet.animationSettings = {};
      if (!sheet.animationSettings[name] || typeof sheet.animationSettings[name] !== 'object') {
        const frames = sheet.animations[name] || [];
        const prefix = sheet.animationPrefixes && sheet.animationPrefixes[name] ||
          (frames[0] && typeof frames[0].name === 'string' ? frames[0].name.replace(/\d+$/, '') : name);
        sheet.animationSettings[name] = {
          prefix,
          offsetX: Number.isFinite(sheet.offsetX) ? sheet.offsetX : 0,
          offsetY: Number.isFinite(sheet.offsetY) ? sheet.offsetY : 0,
          fps: Number.isFinite(sheet.frameRate) && sheet.frameRate > 0 ? sheet.frameRate : 24,
          looped: false
        };
      }
      const settings = sheet.animationSettings[name];
      if (typeof settings.prefix !== 'string') settings.prefix = name;
      if (!Number.isFinite(settings.offsetX)) settings.offsetX = 0;
      if (!Number.isFinite(settings.offsetY)) settings.offsetY = 0;
      if (!Number.isFinite(settings.fps) || settings.fps < 1) settings.fps = 24;
      if (typeof settings.looped !== 'boolean') settings.looped = false;
      return settings;
    }

    
    function syncSpriteAnimationPrefixOptions(sheet) {
      const datalist = document.getElementById('char-sprite-prefix-options');
      if (!datalist || !sheet) return;

      datalist.replaceChildren();

      const sources = [
        sheet,
        ...(Array.isArray(sheet.linkedSheets) ? sheet.linkedSheets : [])
      ];

      const prefixes = new Set();

      sources.forEach(source => {
        Object.values(source.animationPrefixes || {}).forEach(prefix => {
          prefixes.add(prefix);
        });

        getSpriteSheetAtlasFrames(source).forEach(frame => {
          if (typeof frame.name === 'string') {
            prefixes.add(frame.name.replace(/\d+$/, ''));
          }
        });
      });

      prefixes.forEach(prefix => {
        if (!prefix) return;

        const option = document.createElement('option');
        option.value = prefix;
        datalist.appendChild(option);
      });
    }
    function parseFrameIndicesList(rawText, totalFrames) {
      if (!rawText || typeof rawText !== 'string') return null;
      const trimmed = rawText.trim();
      if (!trimmed) return null;
      const result = [];
      trimmed.split(/[\s,]+/).forEach(token => {
        if (!token) return;
        const rangeMatch = /^(\d+)\s*[-:.]+\s*(\d+)$/.exec(token);
        if (rangeMatch) {
          const start = parseInt(rangeMatch[1], 10);
          const end = parseInt(rangeMatch[2], 10);
          const step = start <= end ? 1 : -1;
          for (let f = start; step > 0 ? f <= end : f >= end; f += step) {
            if (!Number.isFinite(totalFrames) || (f >= 0 && f < totalFrames)) result.push(f);
          }
        } else if (/^\d+$/.test(token)) {
          const idx = parseInt(token, 10);
          if (!Number.isFinite(totalFrames) || (idx >= 0 && idx < totalFrames)) result.push(idx);
        }
      });
      return result.length ? result : null;
    }

    function formatFrameIndicesList(indices) {
      if (!Array.isArray(indices) || !indices.length) return '';
      return indices.join(', ');
    }

    function applySpriteAnimationFrameIndices(sheet, name) {
      const settings = getSpriteAnimationSettings(sheet, name);
      // Store the full unfiltered base frames once so toggling indices is non-destructive
      if (!sheet._baseAnimations) sheet._baseAnimations = {};
      if (!Array.isArray(sheet._baseAnimations[name])) {
        sheet._baseAnimations[name] = Array.isArray(sheet.animations[name]) ? sheet.animations[name].slice() : [];
      }
      const baseFrames = sheet._baseAnimations[name];
      if (!baseFrames.length) return;

      if (Array.isArray(settings.indices) && settings.indices.length > 0) {
        const filtered = settings.indices
          .filter(idx => Number.isInteger(idx) && idx >= 0 && idx < baseFrames.length)
          .map(idx => baseFrames[idx]);
        sheet.animations[name] = filtered.length ? filtered : baseFrames.slice();
      } else {
        sheet.animations[name] = baseFrames.slice();
      }
    }

    function matchFramesByExactPrefix(frames, prefix) {
      if (!Array.isArray(frames) || !prefix) return [];
      const exactDigitMatch = frames.filter(frame =>
        typeof frame.name === 'string' && frame.name.replace(/\d+$/, '') === prefix
      );
      if (exactDigitMatch.length > 0) return exactDigitMatch;
      return frames.filter(frame =>
        typeof frame.name === 'string' && frame.name.startsWith(prefix)
      );
    }

    function updateSpriteAnimationPrefix(sheet, name, prefix) {
      const settings = getSpriteAnimationSettings(sheet, name);
      settings.prefix = prefix;
      if (!sheet.animationPrefixes) sheet.animationPrefixes = {};
      sheet.animationPrefixes[name] = prefix;
      const matched = matchFramesByExactPrefix(getSpriteSheetAtlasFrames(sheet), prefix);
      if (!sheet._baseAnimations) sheet._baseAnimations = {};
      sheet._baseAnimations[name] = matched.slice();
      delete settings.indices;
      sheet.animations[name] = matched;
    }

    function getOrderedSpriteAnimationNames(sheet) {
      if (!sheet) return [];
      const rawKeys = Object.keys(getMergedSheetAnimations(sheet));
      if (!Array.isArray(sheet.animationOrder) || !sheet.animationOrder.length) {
        return rawKeys;
      }

      const rawSet = new Set(rawKeys);
      const ordered = [];
      const seen = new Set();

      sheet.animationOrder.forEach(key => {
        if (rawSet.has(key) && !seen.has(key)) {
          ordered.push(key);
          seen.add(key);
        }
      });

      rawKeys.forEach(key => {
        if (!seen.has(key)) {
          ordered.push(key);
          seen.add(key);
        }
      });

      return ordered;
    }

    function reorderSpriteAnimations(sheet, fromIdx, toIdx) {
      if (!sheet || fromIdx === toIdx) return false;
      const keys = getOrderedSpriteAnimationNames(sheet);
      if (fromIdx < 0 || fromIdx >= keys.length || toIdx < 0 || toIdx >= keys.length) return false;

      const [movedKey] = keys.splice(fromIdx, 1);
      keys.splice(toIdx, 0, movedKey);
      sheet.animationOrder = keys;
      return true;
    }

    function getAtlasLabelFramesMap(source) {
      const map = {};
      const tl = source?.atlasData?.mainTimeline;
      const layers = Array.isArray(tl?.L) ? tl.L : [];
      const labels = [];
      for (const layer of layers) {
        const frames = Array.isArray(layer?.FR) ? layer.FR : [];
        for (const kf of frames) {
          const labelName = typeof kf.N === 'string' ? kf.N.trim() : '';
          if (!labelName) continue;
          const start = Math.max(0, Number(kf.I) || 0);
          const du = Math.max(1, Number(kf.DU) || 1);
          labels.push({ name: labelName, start, duration: du, end: start + du });
        }
      }
      labels.sort((a, b) => a.start - b.start || a.end - b.end);
      for (let i = 0; i < labels.length; i++) {
        const cur = labels[i];
        const next = labels[i + 1];
        const sliceEnd = next && next.start > cur.start
          ? (cur.duration > 1 ? Math.min(cur.end, next.start) : next.start)
          : cur.end;
        const indices = [];
        for (let f = cur.start; f < Math.max(cur.start + 1, sliceEnd); f++) indices.push(f);
        map[cur.name] = indices;
      }
      return map;
    }

    function getAvailableSpritePrefixes(sheet) {
      const prefixes = new Set();
      if (!sheet) return [];
      const sources = [sheet, ...(Array.isArray(sheet.linkedSheets) ? sheet.linkedSheets : [])];
      sources.forEach(source => {
        if (source.isTextureAtlas && source.atlasData) {
          Object.keys(getAtlasLabelFramesMap(source)).forEach(lbl => prefixes.add(lbl));
        }
        Object.values(source.animationPrefixes || {}).forEach(prefix => {
          if (prefix) prefixes.add(prefix);
        });
        if (!source.isTextureAtlas) {
          Object.keys(source.animations || {}).forEach(animKey => {
            if (animKey) prefixes.add(animKey);
          });
        }
        getSpriteSheetAtlasFrames(source).forEach(frame => {
          if (typeof frame.name === 'string') {
            const p = frame.name.replace(/\d+$/, '');
            if (p) prefixes.add(p);
          }
        });
      });
      return Array.from(prefixes).sort((a, b) => a.localeCompare(b));
    }

    function renderSpriteAnimationList() {
      const container = document.getElementById('char-sprite-animation-list');
      if (!container) return;
      const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      container.replaceChildren();
      if (!sheet) return;

      const animKeys = getOrderedSpriteAnimationNames(sheet);
      const availablePrefixes = getAvailableSpritePrefixes(sheet);

      const moveAnimationByName = (movedName, targetName) => {
        if (!movedName || !targetName || movedName === targetName) return;
        const currentKeys = getOrderedSpriteAnimationNames(sheet);
        const fromIdx = currentKeys.indexOf(movedName);
        const toIdx = currentKeys.indexOf(targetName);
        if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
        recordStudioHistory();
        if (reorderSpriteAnimations(sheet, fromIdx, toIdx)) {
          markActiveCharacterModified();
          syncEventControls();
          renderSpriteAnimationList();
          SoundEngine.playEditorSFX('scroll');
        }
      };

      const stepAnimationByName = (animName, delta) => {
        const currentKeys = getOrderedSpriteAnimationNames(sheet);
        const fromIdx = currentKeys.indexOf(animName);
        const toIdx = fromIdx + delta;
        if (fromIdx === -1 || toIdx < 0 || toIdx >= currentKeys.length) return;
        recordStudioHistory();
        if (reorderSpriteAnimations(sheet, fromIdx, toIdx)) {
          markActiveCharacterModified();
          syncEventControls();
          renderSpriteAnimationList();
          SoundEngine.playEditorSFX('scroll');
        }
      };

      animKeys.forEach((name, idx) => {
        const sourceSheet = resolveAnimationSourceSheet(sheet, name);
        const settings = getSpriteAnimationSettings(sourceSheet, name);
        const card = document.createElement('article');
        card.draggable = true;
        card.dataset.idx = idx;
        card.dataset.animation = name;
        card.className = 'rounded-xl border border-slate-700 bg-black/70 p-2 text-xs transition-all';

        card.addEventListener('dragstart', event => {
          if (event.target.closest('input, select, textarea, button')) {
            event.preventDefault();
            return;
          }
          EditorState.draggedAnimName = name;
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', name);
          }
          card.classList.add('opacity-50');
        });
        card.addEventListener('dragend', () => {
          EditorState.draggedAnimName = null;
          card.classList.remove('opacity-50');
          card.classList.remove('border-[#00f0ff]');
        });
        card.addEventListener('dragover', event => {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          if (EditorState.draggedAnimName && EditorState.draggedAnimName !== name) {
            card.classList.add('border-[#00f0ff]');
          }
        });
        card.addEventListener('dragleave', event => {
          if (!card.contains(event.relatedTarget)) {
            card.classList.remove('border-[#00f0ff]');
          }
        });
        card.addEventListener('drop', event => {
          event.preventDefault();
          event.stopPropagation();
          card.classList.remove('border-[#00f0ff]');
          const rawTransfer = event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
          const fromName = EditorState.draggedAnimName || rawTransfer;
          EditorState.draggedAnimName = null;
          moveAnimationByName(fromName, name);
        });

        const header = document.createElement('div');
        header.className = 'flex items-center gap-1.5 min-h-8 cursor-pointer';
        const dragHandle = document.createElement('span');
        dragHandle.className = 'cursor-grab text-slate-500 select-none';
        dragHandle.textContent = '☰';
        const playIcon = document.createElement('span');
        playIcon.className = 'text-green-400 font-bold';
        playIcon.textContent = '▶';
        const title = document.createElement('span');
        title.className = 'min-w-0 flex-1 truncate font-mono-code text-white';
        title.textContent = name;
        const offsetReadout = document.createElement('span');
        offsetReadout.className = 'char-animation-offset whitespace-nowrap font-mono-code text-slate-300';
        offsetReadout.textContent = `(${settings.offsetX}, ${settings.offsetY})`;

        const makeButton = (label, titleText, buttonClass) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.title = titleText;
          button.setAttribute('aria-label', titleText);
          button.className = `h-7 min-w-6 px-1 rounded border ${buttonClass}`;
          button.textContent = label;
          button.addEventListener('click', event => event.stopPropagation());
          return button;
        };
        const upButton = makeButton('▲', 'Move animation up', 'border-slate-600 text-slate-300 hover:border-cyan-400 disabled:opacity-30');
        const downButton = makeButton('▼', 'Move animation down', 'border-slate-600 text-slate-300 hover:border-cyan-400 disabled:opacity-30');
        upButton.disabled = idx === 0;
        downButton.disabled = idx === animKeys.length - 1;
        upButton.addEventListener('click', () => stepAnimationByName(name, -1));
        downButton.addEventListener('click', () => stepAnimationByName(name, 1));

        const ghostButton = makeButton('👻', 'Toggle first-frame ghost', 'border-slate-600 text-slate-300 hover:border-cyan-400');
        const dupButton = makeButton('⧉', 'Duplicate animation right below this one', 'border-cyan-600 text-cyan-300 hover:bg-cyan-950');
        const editButton = makeButton('✎', 'Edit animation', 'border-yellow-600 text-yellow-300 hover:bg-yellow-950');
        const deleteButton = makeButton('🗑', 'Delete animation', 'border-red-700 text-red-400 hover:bg-red-950');
        ghostButton.classList.toggle('bg-cyan-950', ghostSpriteAnimation === name);
        editButton.setAttribute('aria-expanded', String(expandedSpriteAnimations.has(name)));

        header.append(dragHandle, playIcon, title, offsetReadout, upButton, downButton, ghostButton, dupButton, editButton, deleteButton);
        card.appendChild(header);

        const settingsDrawer = document.createElement('div');
        settingsDrawer.className = `mt-2 space-y-2 border-t border-slate-700 pt-2${expandedSpriteAnimations.has(name) ? '' : ' hidden'}`;
        const makeField = (labelText, type, value, options = {}) => {
          const label = document.createElement('label');
          label.className = 'block space-y-1 text-[10px] text-slate-400';
          label.appendChild(document.createTextNode(labelText));
          const input = document.createElement('input');
          input.type = type;
          input.value = value;
          input.className = 'w-full rounded border border-slate-600 bg-black px-2 py-1 text-xs text-white';
          Object.entries(options).forEach(([key, optionValue]) => input.setAttribute(key, optionValue));
          label.appendChild(input);
          return { label, input };
        };

        const nameField = makeField('Animation Name', 'text', name);

        // Searchable Dropdown for XML Animation Name / Prefix
        const prefixPickerWrap = document.createElement('div');
        prefixPickerWrap.className = 'space-y-1 text-[10px] text-slate-400';
        const prefixLabel = document.createElement('div');
        prefixLabel.textContent = 'XML Animation Name / Prefix';

        const prefixTrigger = document.createElement('button');
        prefixTrigger.type = 'button';
        prefixTrigger.className = 'flex w-full items-center justify-between gap-2 rounded border border-slate-600 bg-black px-2 py-1 text-left font-mono-code text-xs text-white hover:border-cyan-400';

        const prefixTriggerText = document.createElement('span');
        prefixTriggerText.className = 'truncate';
        prefixTriggerText.textContent = settings.prefix || '(Select prefix...)';

        const prefixTriggerArrow = document.createElement('span');
        prefixTriggerArrow.className = 'shrink-0 text-[10px] text-cyan-300';
        prefixTriggerArrow.textContent = '▼';
        prefixTrigger.append(prefixTriggerText, prefixTriggerArrow);

        const prefixMenu = document.createElement('div');
        prefixMenu.className = 'hidden space-y-1 rounded-lg border border-cyan-500/60 bg-[#0b0a14] p-1.5 shadow-xl';

        const prefixSearch = document.createElement('input');
        prefixSearch.type = 'search';
        prefixSearch.placeholder = `Search ${availablePrefixes.length} XML prefixes...`;
        prefixSearch.className = 'w-full rounded border border-slate-600 bg-black px-2 py-1 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none';
        prefixSearch.addEventListener('click', e => e.stopPropagation());

        const prefixList = document.createElement('div');
        prefixList.className = 'max-h-[150px] space-y-0.5 overflow-y-auto';

        const prefixNoMatch = document.createElement('div');
        prefixNoMatch.className = 'hidden px-2 py-1 text-[11px] italic text-slate-400';
        prefixNoMatch.textContent = 'No matching prefixes';

        const applyPrefixSelection = (chosenPrefix) => {
          if (!chosenPrefix || chosenPrefix === settings.prefix) {
            prefixMenu.classList.add('hidden');
            prefixTriggerArrow.textContent = '▼';
            return;
          }
          const matchingFrames = matchFramesByExactPrefix(getSpriteSheetAtlasFrames(sourceSheet), chosenPrefix);
          const atlasLabelMap = sourceSheet.isTextureAtlas ? getAtlasLabelFramesMap(sourceSheet) : {};
          const atlasAnimFrames = atlasLabelMap[chosenPrefix] || sourceSheet.animations?.[chosenPrefix];
          if (!matchingFrames.length && (!Array.isArray(atlasAnimFrames) || !atlasAnimFrames.length)) {
            showToast(`No frames match prefix "${chosenPrefix}".`, '#ff3355');
            return;
          }
          recordStudioHistory();
          if (matchingFrames.length) {
            updateSpriteAnimationPrefix(sourceSheet, name, chosenPrefix);
          } else {
            settings.prefix = chosenPrefix;
            if (!sourceSheet.animationPrefixes) sourceSheet.animationPrefixes = {};
            sourceSheet.animationPrefixes[name] = chosenPrefix;
            if (!sourceSheet._baseAnimations) sourceSheet._baseAnimations = {};
            sourceSheet._baseAnimations[name] = atlasAnimFrames.slice();
            delete settings.indices;
            sourceSheet.animations[name] = atlasAnimFrames.slice();
          }
          markActiveCharacterModified();
          renderSpriteAnimationList();
          renderCharEditorCanvas();
        };

        const prefixItems = availablePrefixes.map(pName => {
          const itemBtn = document.createElement('button');
          itemBtn.type = 'button';
          const isCur = pName === settings.prefix;
          itemBtn.className = `flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono-code text-xs transition ${
            isCur
              ? 'bg-cyan-600/30 text-cyan-200 border border-cyan-500/60'
              : 'text-slate-200 hover:bg-slate-800 border border-transparent'
          }`;
          itemBtn.textContent = pName;
          itemBtn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            applyPrefixSelection(pName);
          });
          prefixList.appendChild(itemBtn);
          return { el: itemBtn, lower: pName.toLowerCase() };
        });

        prefixList.appendChild(prefixNoMatch);

        prefixSearch.addEventListener('input', () => {
          const q = prefixSearch.value.trim().toLowerCase();
          let visibleCount = 0;
          prefixItems.forEach(({ el, lower }) => {
            const match = !q || lower.includes(q);
            el.classList.toggle('hidden', !match);
            if (match) visibleCount++;
          });
          prefixNoMatch.classList.toggle('hidden', visibleCount > 0);
        });

        prefixTrigger.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          const willOpen = prefixMenu.classList.contains('hidden');
          prefixMenu.classList.toggle('hidden', !willOpen);
          prefixTriggerArrow.textContent = willOpen ? '▲' : '▼';
          if (willOpen) {
            prefixSearch.value = '';
            prefixSearch.dispatchEvent(new Event('input'));
            setTimeout(() => prefixSearch.focus(), 0);
          }
        });

        prefixMenu.append(prefixSearch, prefixList);
        prefixPickerWrap.append(prefixTrigger, prefixMenu);

        const offsetXField = makeField('Offset X', 'number', settings.offsetX, { step: '1' });
        const offsetYField = makeField('Offset Y', 'number', settings.offsetY, { step: '1' });
        const fpsField = makeField('FPS', 'number', settings.fps, { min: '1', step: '1' });
        const resolveParentAnimationName = (childName) => {
          const trimmed = String(childName || '').trim();
          const dashIdx = trimmed.lastIndexOf('-');
          const underIdx = trimmed.lastIndexOf('_');
          const spaceIdx = trimmed.lastIndexOf(' ');
          const splitIdx = Math.max(dashIdx, underIdx, spaceIdx);
          if (splitIdx <= 0) return '';

          const candidateBase = trimmed.slice(0, splitIdx).trim();
          if (!candidateBase) return '';

          const allAnimNames = getOrderedSpriteAnimationNames(sheet).filter(k => k !== trimmed);
          if (allAnimNames.includes(candidateBase)) return candidateBase;

          const lowerBase = candidateBase.toLowerCase();
          return allAnimNames.find(k => k.toLowerCase() === lowerBase) || '';
        };

        const parentAnimName = resolveParentAnimationName(name);
        const linkParentBtn = document.createElement('button');
        linkParentBtn.type = 'button';
        linkParentBtn.disabled = !parentAnimName;
        linkParentBtn.title = parentAnimName
          ? `Copy X/Y offsets from parent animation "${parentAnimName}"`
          : 'Available when this animation ends with a suffix (e.g. -end, -loop, -alt) matching an existing parent animation';
        linkParentBtn.className = parentAnimName
          ? 'w-full rounded-lg border-2 border-cyan-400 bg-cyan-950/90 hover:bg-cyan-500 hover:text-black px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 transition shadow-[0_0_10px_rgba(0,240,255,0.22)] cursor-pointer'
          : 'w-full rounded-lg border border-slate-700 bg-slate-900/60 px-2.5 py-1 text-[10px] font-bold text-slate-500 cursor-not-allowed';
        linkParentBtn.textContent = parentAnimName
          ? `🔗 Link Offsets of Parent Animation (${parentAnimName})`
          : '🔗 Link Offsets of Parent Animation';

        linkParentBtn.addEventListener('click', e => {
          e.stopPropagation();
          const targetParent = resolveParentAnimationName(name);
          if (!targetParent) return;
          const parentSourceSheet = resolveAnimationSourceSheet(sheet, targetParent);
          const parentSettings = getSpriteAnimationSettings(parentSourceSheet, targetParent);
          recordStudioHistory();
          settings.offsetX = Number(parentSettings.offsetX) || 0;
          settings.offsetY = Number(parentSettings.offsetY) || 0;
          offsetXField.input.value = settings.offsetX;
          offsetYField.input.value = settings.offsetY;
          offsetReadout.textContent = `(${settings.offsetX}, ${settings.offsetY})`;
          markActiveCharacterModified();
          renderCharEditorCanvas();
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('confirm');
          showToast(`Linked offsets (${settings.offsetX}, ${settings.offsetY}) from "${targetParent}"!`, '#00f0ff');
        });

        const offsets = document.createElement('div');
        offsets.className = 'grid grid-cols-2 gap-2';
        offsets.append(offsetXField.label, offsetYField.label);
        settingsDrawer.append(nameField.label, prefixPickerWrap, offsets, linkParentBtn, fpsField.label);

        const loopLabel = document.createElement('label');
        loopLabel.className = 'flex items-center gap-2 text-[10px] font-bold text-slate-300';
        const loopInput = document.createElement('input');
        loopInput.type = 'checkbox';
        loopInput.checked = settings.looped;
        loopInput.className = 'accent-green-500';
        loopLabel.append(loopInput, document.createTextNode('Looped'));
        settingsDrawer.appendChild(loopLabel);

        // Frame Indices (choose which frames show / play, e.g. "0-14" or "0, 2, 4, 6")
        if (!sourceSheet._baseAnimations) sourceSheet._baseAnimations = {};
        if (!Array.isArray(sourceSheet._baseAnimations[name]) || !sourceSheet._baseAnimations[name].length) {
          const pfx = settings.prefix || (sourceSheet.animationPrefixes && sourceSheet.animationPrefixes[name]) || name;
          const allAtlas = getSpriteSheetAtlasFrames(sourceSheet);
          const rebuilt = allAtlas.length ? matchFramesByExactPrefix(allAtlas, pfx) : [];
          sourceSheet._baseAnimations[name] = rebuilt.length
            ? rebuilt
            : (Array.isArray(sourceSheet.animations[name]) ? sourceSheet.animations[name].slice() : []);
        }
        const baseFrames = sourceSheet._baseAnimations[name];

        const indicesWrap = document.createElement('div');
        indicesWrap.className = 'space-y-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/20 p-2';

        const indicesHeader = document.createElement('div');
        indicesHeader.className = 'flex items-center justify-between text-[10px]';
        const indicesTitle = document.createElement('span');
        indicesTitle.className = 'font-bold text-cyan-300';
        indicesTitle.textContent = `Frame Indices (${Array.isArray(settings.indices) && settings.indices.length ? settings.indices.length : baseFrames.length}/${baseFrames.length} shown)`;

        const resetIndicesBtn = document.createElement('button');
        resetIndicesBtn.type = 'button';
        resetIndicesBtn.className = 'rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300 hover:bg-slate-700 hover:text-white';
        resetIndicesBtn.textContent = 'All Frames';
        resetIndicesBtn.addEventListener('click', e => {
          e.stopPropagation();
          recordStudioHistory();
          delete settings.indices;
          applySpriteAnimationFrameIndices(sourceSheet, name);
          markActiveCharacterModified();
          renderSpriteAnimationList();
          renderCharEditorCanvas();
        });
        indicesHeader.append(indicesTitle, resetIndicesBtn);

        const indicesInput = document.createElement('input');
        indicesInput.type = 'text';
        indicesInput.placeholder = baseFrames.length ? `All (0-${baseFrames.length - 1}) — e.g. 0-14 or 0, 2, 4` : 'e.g. 0, 1, 2, 3';
        indicesInput.value = formatFrameIndicesList(settings.indices);
        indicesInput.className = 'w-full rounded border border-slate-600 bg-black px-2 py-1 text-[11px] font-mono-code text-cyan-100';
        indicesInput.addEventListener('click', e => e.stopPropagation());
        indicesInput.addEventListener('change', () => {
          const parsed = parseFrameIndicesList(indicesInput.value, baseFrames.length);
          recordStudioHistory();
          if (parsed) {
            settings.indices = parsed;
          } else {
            delete settings.indices;
          }
          applySpriteAnimationFrameIndices(sourceSheet, name);
          markActiveCharacterModified();
          renderSpriteAnimationList();
          renderCharEditorCanvas();
        });

        indicesWrap.append(indicesHeader, indicesInput);

        // Clickable per-frame toggle pills (up to 64 frames) so you can toggle individual frames on/off
        if (baseFrames.length > 0 && baseFrames.length <= 64) {
          const pillGrid = document.createElement('div');
          pillGrid.className = 'flex flex-wrap gap-1 pt-0.5';
          const activeSet = new Set(
            Array.isArray(settings.indices) && settings.indices.length
              ? settings.indices
              : baseFrames.map((_, i) => i)
          );

          baseFrames.forEach((_, frameIdx) => {
            const isShown = activeSet.has(frameIdx);
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.title = isShown ? `Frame ${frameIdx}: Shown (click to hide)` : `Frame ${frameIdx}: Hidden (click to show)`;
            pill.className = isShown
              ? 'h-5 min-w-[22px] rounded border border-cyan-400 bg-cyan-600/40 px-1 text-[10px] font-mono-code font-bold text-white hover:bg-cyan-500/60'
              : 'h-5 min-w-[22px] rounded border border-slate-700 bg-black/70 px-1 text-[10px] font-mono-code text-slate-500 line-through hover:border-slate-500 hover:text-slate-300';
            pill.textContent = String(frameIdx);
            pill.addEventListener('click', e => {
              e.stopPropagation();
              const nextSet = new Set(
                Array.isArray(settings.indices) && settings.indices.length
                  ? settings.indices
                  : baseFrames.map((_, i) => i)
              );
              if (nextSet.has(frameIdx)) {
                if (nextSet.size <= 1) {
                  showToast('At least 1 frame must remain visible.', '#ff3355');
                  return;
                }
                nextSet.delete(frameIdx);
              } else {
                nextSet.add(frameIdx);
              }
              recordStudioHistory();
              const sorted = Array.from(nextSet).sort((a, b) => a - b);
              if (sorted.length === baseFrames.length && sorted.every((v, i) => v === i)) {
                delete settings.indices;
              } else {
                settings.indices = sorted;
              }
              applySpriteAnimationFrameIndices(sourceSheet, name);
              markActiveCharacterModified();
              renderSpriteAnimationList();
              renderCharEditorCanvas();
            });
            pillGrid.appendChild(pill);
          });
          indicesWrap.appendChild(pillGrid);
        }

        settingsDrawer.appendChild(indicesWrap);
        card.appendChild(settingsDrawer);

        const playAnimation = () => {
          if (activeSpriteAnimation !== name) recordStudioHistory();
          activeSpriteAnimation = name;
          activeSpriteAnimationStartedAt = performance.now() / 1000;
          sheet.previewAnimation = name;
          markActiveCharacterModified();
          renderCharEditorCanvas();
        };
        card.addEventListener('click', event => {
          if (event.target.closest('button, input, select, textarea, label')) return;
          playAnimation();
        });
        ghostButton.addEventListener('click', () => {
          ghostSpriteAnimation = ghostSpriteAnimation === name ? '' : name;
          renderSpriteAnimationList();
          renderCharEditorCanvas();
        });
        dupButton.addEventListener('click', () => {
          const allExistingNames = new Set(Object.keys(getMergedSheetAnimations(sheet)));
          let dupeName = `${name} dupe`;
          let counter = 2;
          while (allExistingNames.has(dupeName)) {
            dupeName = `${name} dupe ${counter++}`;
          }

          recordStudioHistory();

          const fullSourceFrames = (sourceSheet._baseAnimations && Array.isArray(sourceSheet._baseAnimations[name]) && sourceSheet._baseAnimations[name].length)
            ? sourceSheet._baseAnimations[name]
            : (Array.isArray(sourceSheet.animations?.[name]) ? sourceSheet.animations[name] : []);

          // Insert into sourceSheet.animations right after `name`
          const nextAnims = {};
          Object.entries(sourceSheet.animations || {}).forEach(([k, frames]) => {
            nextAnims[k] = frames;
            if (k === name) {
              nextAnims[dupeName] = JSON.parse(JSON.stringify(frames || []));
            }
          });
          if (!Object.prototype.hasOwnProperty.call(nextAnims, dupeName)) {
            nextAnims[dupeName] = JSON.parse(JSON.stringify(fullSourceFrames));
          }
          sourceSheet.animations = nextAnims;

          if (!sourceSheet._baseAnimations) sourceSheet._baseAnimations = {};
          sourceSheet._baseAnimations[dupeName] = JSON.parse(JSON.stringify(fullSourceFrames));

          if (!sourceSheet.animationSettings) sourceSheet.animationSettings = {};
          sourceSheet.animationSettings[dupeName] = JSON.parse(JSON.stringify(settings));

          if (sourceSheet.animationPrefixes) {
            sourceSheet.animationPrefixes[dupeName] = sourceSheet.animationPrefixes[name] || settings.prefix || '';
          }

          // Keep custom animationOrder synced so the duplicate appears directly below the original
          const orderedKeys = getOrderedSpriteAnimationNames(sheet).filter(k => k !== dupeName);
          const origOrderIdx = orderedKeys.indexOf(name);
          if (origOrderIdx !== -1) {
            orderedKeys.splice(origOrderIdx + 1, 0, dupeName);
          } else {
            orderedKeys.push(dupeName);
          }
          sheet.animationOrder = orderedKeys;

          expandedSpriteAnimations.add(dupeName);
          markActiveCharacterModified();
          syncEventControls();
          renderSpriteAnimationList();
          renderCharEditorCanvas();
          if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('place');
          showToast(`Duplicated "${name}" → "${dupeName}"`, '#00f0ff');
        });
        editButton.addEventListener('click', () => {
          if (expandedSpriteAnimations.has(name)) expandedSpriteAnimations.delete(name);
          else expandedSpriteAnimations.add(name);
          renderSpriteAnimationList();
        });
        deleteButton.addEventListener('click', () => {
          recordStudioHistory();
          delete sourceSheet.animations[name];
          if (sourceSheet.animationSettings) delete sourceSheet.animationSettings[name];
          if (sourceSheet.animationPrefixes) delete sourceSheet.animationPrefixes[name];
          expandedSpriteAnimations.delete(name);
          if (activeSpriteAnimation === name) activeSpriteAnimation = '';
          if (ghostSpriteAnimation === name) ghostSpriteAnimation = '';
          if (sheet.previewAnimation === name) {
            sheet.previewAnimation = Object.keys(sheet.animations)[0] || '';
          }
          if (!activeSpriteAnimation) {
            activeSpriteAnimation = sheet.previewAnimation;
            activeSpriteAnimationStartedAt = performance.now() / 1000;
          }
          markActiveCharacterModified();
          syncEventControls();
          renderSpriteAnimationList();
          renderCharEditorCanvas();
        });

        nameField.input.addEventListener('change', () => {
          const newName = nameField.input.value.trim();
          if (!newName || (newName !== name && Object.prototype.hasOwnProperty.call(sheet.animations, newName))) {
            nameField.input.value = name;
            showToast(newName ? `Animation "${newName}" already exists.` : 'Animation name cannot be empty.', '#ff3355');
            return;
          }
          if (newName === name) return;
          recordStudioHistory();
          const animations = {};
          Object.entries(sourceSheet.animations).forEach(([key, frames]) => {
            animations[key === name ? newName : key] = frames;
          });
          sourceSheet.animations = animations;
          sourceSheet.animationSettings[newName] = settings;
          delete sourceSheet.animationSettings[name];
          if (sourceSheet.animationPrefixes) {
            sourceSheet.animationPrefixes[newName] = sourceSheet.animationPrefixes[name] || settings.prefix;
            delete sourceSheet.animationPrefixes[name];
          }
          if (Array.isArray(sheet.animationOrder)) {
            sheet.animationOrder = sheet.animationOrder.map(k => k === name ? newName : k);
          }
          if (sheet.previewAnimation === name) sheet.previewAnimation = newName;
          if (activeSpriteAnimation === name) activeSpriteAnimation = newName;
          if (ghostSpriteAnimation === name) ghostSpriteAnimation = newName;
          if (expandedSpriteAnimations.delete(name)) expandedSpriteAnimations.add(newName);
          markActiveCharacterModified();
          syncEventControls();
          renderSpriteAnimationList();
        });
        [[offsetXField.input, 'offsetX'], [offsetYField.input, 'offsetY'], [fpsField.input, 'fps']].forEach(([input, key]) => {
          input.addEventListener('input', () => {
            const value = Number(input.value);
            if (!Number.isFinite(value) || (key === 'fps' && value < 1)) return;
            if (!spritePropertyEditInProgress) {
              recordStudioHistory();
              spritePropertyEditInProgress = true;
            }
            settings[key] = value;
            if (key === 'offsetX' || key === 'offsetY') {
              offsetReadout.textContent = `(${settings.offsetX}, ${settings.offsetY})`;
            }
            markActiveCharacterModified();
            renderCharEditorCanvas();
          });
          input.addEventListener('change', () => { spritePropertyEditInProgress = false; });
          input.addEventListener('blur', () => { spritePropertyEditInProgress = false; });
        });
        loopInput.addEventListener('change', () => {
          recordStudioHistory();
          settings.looped = loopInput.checked;
          markActiveCharacterModified();
          renderCharEditorCanvas();
        });
        container.appendChild(card);
      });
    }

    function getDefaultCharShader() {
      return {
        deltaScale: true,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hue: 0,
        blur: 0,
        tintEnabled: false,
        tintColor: '#2e1a47',
        tintAlpha: 0.2,
        rimEnabled: false,
        rimColor: '#e2e8f0',
        rimIntensity: 0.75,
        rimDistance: 6,
        rimFeather: 2.5,
        rimAngle: -90,
        ignoreBlack: true
      };
    }

    function ensureCharShader(sheet) {
      if (!sheet) return getDefaultCharShader();
      if (!sheet.shader || typeof sheet.shader !== 'object') {
        sheet.shader = getDefaultCharShader();
      } else {
        if (sheet.shader.deltaScale !== true) {
          ['brightness', 'contrast', 'saturation'].forEach(k => {
            if (sheet.shader[k] !== undefined) sheet.shader[k] = Number(sheet.shader[k]) - 100;
          });
          sheet.shader.deltaScale = true;
        }
        sheet.shader = { ...getDefaultCharShader(), ...sheet.shader };
      }
      return sheet.shader;
    }

    function ensureExtraCharShaderInputs() {
      const charView = document.getElementById('studio-view-char');
      if (!charView) return;
      const byId = document.getElementById('char-fx-hue') || document.getElementById('char-fx-rim-angle');
      let node = byId ? byId.parentElement : null;
      while (node && node !== charView && !/shader\s*\/\s*color\s*fx/i.test(node.textContent || '')) {
        node = node.parentElement;
      }
      if (node && node !== charView) node.remove();
    }

        function migrateLegacyCharacterShadersToStage() {
      const song = AppState.activeSong;
      const sheets = song?.customCharacters?.spriteSheets;
      const items = song?.customStage?.items;
      if (!sheets || !Array.isArray(items)) return;

      Object.entries(sheets).forEach(([target, sheet]) => {
        if (!sheet || !sheet.shader || !hasActiveShader(sheet.shader)) return;
        const stageItem = items.find(it =>
          it && it.type === 'character' &&
          (it.lineId === target || it.role === target || it.id === `char-${target}`)
        );
        if (stageItem) {
          if (!stageItem.shader || !hasActiveShader(stageItem.shader)) {
            stageItem.shader = { ...getDefaultStageItemShader(), ...sheet.shader };
            song.customStage.modified = true;
          }
          delete sheet.shader;
        }
      });
    }

    function syncCharShaderControls(sheet) {
      migrateLegacyCharacterShadersToStage();
      if (sheet && sheet.shader) delete sheet.shader;
      const hueEl = document.getElementById('char-fx-hue');
      let charShaderPanel = hueEl ? hueEl.parentElement : null;
      while (charShaderPanel && charShaderPanel !== document.body && !/shader\s*\/\s*color\s*fx/i.test(charShaderPanel.textContent || '')) {
        charShaderPanel = charShaderPanel.parentElement;
      }
      if (charShaderPanel && charShaderPanel !== document.body) {
        charShaderPanel.remove();
      }
      const fx = sheet ? ensureCharShader(sheet) : getDefaultCharShader();

      const labelMap = {
        'char-fx-brightness': /brightness/i,
        'char-fx-contrast': /contrast/i,
        'char-fx-saturation': /saturation/i,
        'char-fx-hue': /hue/i
      };
      const setVal = (id, val) => {
        const el = resolveCharShaderInput(id, labelMap[id] || null);
        if (el) el.value = val;
      };
      const setChk = (id, val) => {
        const el = resolveCharShaderInput(id, null);
        if (el) el.checked = Boolean(val);
      };

      setVal('char-fx-brightness', fx.brightness);
      setVal('char-fx-contrast', fx.contrast);
      setVal('char-fx-saturation', fx.saturation);
      setVal('char-fx-hue', fx.hue);
      setVal('char-fx-blur', fx.blur);
      setChk('char-fx-rim-enabled', fx.rimEnabled);
      setVal('char-fx-rim-color', fx.rimColor);
      setVal('char-fx-rim-intensity', fx.rimIntensity);
      setVal('char-fx-rim-distance', fx.rimDistance);
      setVal('char-fx-rim-feather', fx.rimFeather ?? 2.5);
      setVal('char-fx-rim-angle', fx.rimAngle);
      setChk('char-fx-ignore-black', fx.ignoreBlack !== false);
      setChk('char-fx-tint-enabled', Boolean(fx.tintEnabled));
      setVal('char-fx-tint-color', fx.tintColor);
      setVal('char-fx-tint-alpha', fx.tintAlpha);
    }

    function resolveCharShaderInput(id, labelPattern) {
      const byId = document.getElementById(id);
      if (byId) return byId;
      const hueEl = document.getElementById('char-fx-hue');
      let root = hueEl ? hueEl.parentElement : null;
      while (root && root !== document.body && !/shader\s*\/\s*color\s*fx/i.test(root.textContent || '')) {
        root = root.parentElement;
      }
      if (!root || !labelPattern) return null;
      const labels = Array.from(root.querySelectorAll('label, div, span'));
      for (const lbl of labels) {
        if (lbl.children.length <= 2 && labelPattern.test(lbl.textContent || '')) {
          const inp = lbl.querySelector('input') || lbl.parentElement?.querySelector('input');
          if (inp) {
            if (!inp.id) inp.id = id;
            return inp;
          }
        }
      }
      return null;
    }

    let charShaderEditInProgress = false;
    function bindCharShaderControls() {
      const fields = [
        ['char-fx-brightness', 'brightness', 'num', /brightness/i],
        ['char-fx-contrast', 'contrast', 'num', /contrast/i],
        ['char-fx-saturation', 'saturation', 'num', /saturation/i],
        ['char-fx-hue', 'hue', 'num', /hue/i],
        ['char-fx-blur', 'blur', 'num', /blur/i],
        ['char-fx-rim-enabled', 'rimEnabled', 'bool', /rim\s*light/i],
        ['char-fx-rim-color', 'rimColor', 'str', null],
        ['char-fx-rim-intensity', 'rimIntensity', 'num', /rim\s*glow/i],
        ['char-fx-rim-distance', 'rimDistance', 'num', /rim\s*width/i],
        ['char-fx-rim-angle', 'rimAngle', 'num', /rim\s*angle/i],
        ['char-fx-tint-enabled', 'tintEnabled', 'bool', /tint/i],
        ['char-fx-tint-color', 'tintColor', 'str', null],
        ['char-fx-tint-alpha', 'tintAlpha', 'num', /tint\s*strength/i]
      ];

      fields.forEach(([id, key, type, pattern]) => {
        const el = resolveCharShaderInput(id, pattern);
        if (!el) return;
        if (['brightness', 'contrast', 'saturation'].includes(key)) {
          el.min = '-100';
          el.max = '100';
        }
        if (el.dataset.shaderBound) return;
        el.dataset.shaderBound = '1';

        const evtName = type === 'bool' ? 'change' : 'input';
        el.addEventListener(evtName, () => {
          const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
          if (!sheet) return;
          if (!charShaderEditInProgress) {
            recordStudioHistory();
            charShaderEditInProgress = true;
          }
          const fx = ensureCharShader(sheet);
          if (type === 'bool') {
            fx[key] = el.checked;
            if (key === 'tintEnabled') {
              if (el.checked && !(fx.tintAlpha > 0)) fx.tintAlpha = 0.5;
              if (!el.checked) fx.tintAlpha = 0;
              const alphaEl = document.getElementById('char-fx-tint-alpha');
              if (alphaEl) alphaEl.value = fx.tintAlpha;
            }
          } else if (type === 'num') {
            const raw = String(el.value).trim();
            if (raw === '' || raw === '-' || raw === '+') return;
            const val = Number(raw);
            if (!Number.isFinite(val)) return;
            fx.deltaScale = true;
            fx[key] = val;
            if (key === 'tintAlpha') {
              fx.tintEnabled = val > 0;
              const chkEl = document.getElementById('char-fx-tint-enabled');
              if (chkEl) chkEl.checked = fx.tintEnabled;
            }
          } else {
            fx[key] = el.value;
          }
          markActiveCharacterModified();
          renderCharEditorCanvas();
        });
        el.addEventListener('change', () => { charShaderEditInProgress = false; });
        el.addEventListener('blur', () => { charShaderEditInProgress = false; });
      });
    }
    bindCharShaderControls();

    function ensureCharacterAttachmentsUI() {
      const props = document.getElementById('char-sprite-properties');
      if (!props || document.getElementById('char-sprite-attachments-box')) return;

      const box = document.createElement('div');
      box.id = 'char-sprite-attachments-box';
      box.className = 'mt-3 space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-2.5 text-xs';
      box.innerHTML = [
        '<div class="flex items-center justify-between gap-2">',
        '  <span class="font-bold text-emerald-300 uppercase tracking-wide">Sprite Attachments</span>',
        '  <button type="button" id="btn-char-add-attachment" class="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-black">+ Add Attachment</button>',
        '</div>',
        '<p class="text-[10px] text-slate-400">Attach extra sprites (e.g. GF speakers) behind or above this character. Trigger their animations via Play Animation → Character Extras.</p>',
        '<div id="char-sprite-attachments-list" class="space-y-2"></div>'
      ].join('');

      props.appendChild(box);

      document.getElementById('btn-char-add-attachment').addEventListener('click', () => {
        const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
        if (!sheet) return;
        recordStudioHistory();
        if (!Array.isArray(sheet.attachments)) sheet.attachments = [];
        const idx = sheet.attachments.length + 1;
        sheet.attachments.push({
          id: `att-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          name: idx === 1 ? 'Speakers' : `Attachment ${idx}`,
          format: 'sparrow',
          xmlUrl: '',
          pngUrl: '',
          atlasAnimUrl: '',
          atlasMapUrl: '',
          animations: {},
          defaultAnimation: '',
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          frameRate: 24,
          looping: true,
          aboveCharacter: false,
          _startedAt: performance.now() / 1000
        });
        markActiveCharacterModified();
        syncCharacterAttachmentsList();
        if (typeof syncEventControls === 'function') syncEventControls();
        SoundEngine.playMenuSFX('confirm');
      });
    }

    function syncCharacterAttachmentsList() {
      const listEl = document.getElementById('char-sprite-attachments-list');
      if (!listEl) return;
      listEl.replaceChildren();

      const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      const attachments = Array.isArray(sheet?.attachments) ? sheet.attachments : [];
      if (!attachments.length) return;

      attachments.forEach((att, idx) => {
        const card = document.createElement('div');
        card.className = 'space-y-2 rounded-lg border border-slate-700 bg-black/75 p-2';

        const topRow = document.createElement('div');
        topRow.className = 'flex items-center justify-between gap-1.5';

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.value = att.name || `Attachment ${idx + 1}`;
        nameInput.placeholder = 'Attachment Name';
        nameInput.className = 'min-w-0 flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs font-bold text-emerald-200';
        nameInput.addEventListener('change', () => {
          recordStudioHistory();
          att.name = nameInput.value.trim() || `Attachment ${idx + 1}`;
          markActiveCharacterModified();
          if (typeof syncEventControls === 'function') syncEventControls();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.title = 'Remove Attachment';
        delBtn.className = 'rounded border border-rose-600/70 bg-rose-950/80 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-800';
        delBtn.textContent = '🗑';
        delBtn.addEventListener('click', () => {
          recordStudioHistory();
          sheet.attachments.splice(idx, 1);
          markActiveCharacterModified();
          syncCharacterAttachmentsList();
          if (typeof syncEventControls === 'function') syncEventControls();
          renderCharEditorCanvas();
        });

        topRow.append(nameInput, delBtn);

        const formatSel = document.createElement('select');
        formatSel.className = 'w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white';
        formatSel.innerHTML = '<option value="sparrow">Sparrow XML + PNG</option><option value="atlas">FlxAnimate Texture Atlas (Animation.json + spritemap1)</option>';
        formatSel.value = att.format === 'atlas' ? 'atlas' : 'sparrow';

        const xmlInput = document.createElement('input');
        xmlInput.type = 'text';
        xmlInput.placeholder = formatSel.value === 'atlas' ? 'Animation.json URL' : 'Sparrow XML URL';
        xmlInput.value = formatSel.value === 'atlas' ? (att.atlasAnimUrl || att.xmlUrl || '') : (att.xmlUrl || '');
        xmlInput.className = 'w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white';

        const mapInput = document.createElement('input');
        mapInput.type = 'text';
        mapInput.placeholder = 'spritemap1.json URL';
        mapInput.value = att.atlasMapUrl || '';
        mapInput.className = `w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white${formatSel.value === 'atlas' ? '' : ' hidden'}`;

        const pngInput = document.createElement('input');
        pngInput.type = 'text';
        pngInput.placeholder = 'PNG URL';
        pngInput.value = att.pngUrl || '';
        pngInput.className = 'w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white';

        formatSel.addEventListener('change', () => {
          att.format = formatSel.value;
          const isAtlas = formatSel.value === 'atlas';
          xmlInput.placeholder = isAtlas ? 'Animation.json URL' : 'Sparrow XML URL';
          mapInput.classList.toggle('hidden', !isAtlas);
        });

        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'w-full rounded bg-cyan-500 hover:bg-cyan-400 py-1 text-[11px] font-bold text-black';
        loadBtn.textContent = 'Load Attachment Sprite';
        loadBtn.addEventListener('click', async () => {
          loadBtn.disabled = true;
          try {
            const isAtlas = formatSel.value === 'atlas';
            const pngUrl = normalizeEditorAssetUrl(pngInput.value.trim(), 'Attachment PNG URL');
            pngInput.value = pngUrl;
            if (isAtlas) {
              const animUrl = normalizeEditorAssetUrl(xmlInput.value.trim(), 'Animation.json URL');
              const mapUrl = normalizeEditorAssetUrl(mapInput.value.trim(), 'spritemap1.json URL');
              xmlInput.value = animUrl;
              mapInput.value = mapUrl;
              const [animRes, mapRes] = await Promise.all([
                fetch(normalizeGitHubAudioUrl(animUrl)),
                fetch(normalizeGitHubAudioUrl(mapUrl))
              ]);
              if (!animRes.ok) throw new Error(`Animation.json HTTP ${animRes.status}`);
              if (!mapRes.ok) throw new Error(`spritemap1.json HTTP ${mapRes.status}`);
              const parsed = parseAnimateTextureAtlas(
                JSON.parse((await animRes.text()).replace(/^\uFEFF/, '')),
                JSON.parse((await mapRes.text()).replace(/^\uFEFF/, '')),
                pngUrl
              );
              recordStudioHistory();
              att.format = 'atlas';
              att.isTextureAtlas = true;
              att.atlasAnimUrl = animUrl;
              att.atlasMapUrl = mapUrl;
              att.xmlUrl = animUrl;
              att.pngUrl = pngUrl;
              att.atlasData = parsed.atlasData;
              att.animations = parsed.animations;
              att.animationSettings = parsed.animationSettings || {};
              att.frameRate = parsed.frameRate || 24;
            } else {
              const xmlUrl = normalizeEditorAssetUrl(xmlInput.value.trim(), 'Attachment XML URL');
              xmlInput.value = xmlUrl;
              const res = await fetch(normalizeGitHubAudioUrl(xmlUrl));
              if (!res.ok) throw new Error(`XML HTTP ${res.status}`);
              const parsed = parseSparrowAtlas(await res.text());
              recordStudioHistory();
              att.format = 'sparrow';
              delete att.isTextureAtlas;
              delete att.atlasData;
              att.xmlUrl = xmlUrl;
              att.pngUrl = pngUrl;
              att.animations = parsed.animations;
              att.animationPrefixes = parsed.animationPrefixes;
              att.atlasFrames = parsed.frames;
            }
            const asset = getImageAsset(pngUrl);
            if (asset && !asset.loaded && !asset.failed) {
              await new Promise((resolve, reject) => {
                asset.image.addEventListener('load', resolve, { once: true });
                asset.image.addEventListener('error', () => reject(new Error('PNG failed to load')), { once: true });
              });
            }
            const keys = Object.keys(att.animations || {});
            att.defaultAnimation = keys.includes(att.defaultAnimation) ? att.defaultAnimation : (keys[0] || '');
            att._startedAt = performance.now() / 1000;
            markActiveCharacterModified();
            syncCharacterAttachmentsList();
            if (typeof syncEventControls === 'function') syncEventControls();
            renderCharEditorCanvas();
            showToast(`Loaded "${att.name}" (${keys.length} anims)!`, '#26ff6b');
          } catch (err) {
            showToast(`Attachment error: ${err.message}`, '#ff3355');
          } finally {
            loadBtn.disabled = false;
          }
        });
const posGrid = document.createElement('div');
posGrid.className = 'grid grid-cols-2 gap-1.5';
const makeNumInput = (label, val, onChange) => {
const lbl = document.createElement('label');
lbl.className = 'block text-[10px] text-slate-300';
lbl.textContent = label;
const inp = document.createElement('input');
inp.type = 'number';
inp.step = '1';
inp.value = Number(val) || 0;
inp.className = 'mt-0.5 w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-white';
inp.addEventListener('input', () => {
const v = Number(inp.value);
if (!Number.isFinite(v)) return;
onChange(v);
markActiveCharacterModified();
renderCharEditorCanvas();
});
lbl.appendChild(inp);
return lbl;
};
posGrid.append(
makeNumInput('PosX Offset', att.offsetX, v => { att.offsetX = v; }),
makeNumInput('PosY Offset', att.offsetY, v => { att.offsetY = v; })
);
const animLabel = document.createElement('label');
animLabel.className = 'block text-[10px] text-slate-300';
animLabel.textContent = 'Animation';
const animSelect = document.createElement('select');
animSelect.className = 'mt-0.5 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white';
const animKeys = Object.keys(att.animations || {});
if (!animKeys.length) {
const opt = document.createElement('option');
opt.value = '';
opt.textContent = '(Load sprite first)';
animSelect.appendChild(opt);
} else {
animKeys.forEach(k => {
const opt = document.createElement('option');
opt.value = k;
opt.textContent = k;
animSelect.appendChild(opt);
});
animSelect.value = att.defaultAnimation || animKeys[0];
}
animSelect.addEventListener('change', () => {
recordStudioHistory();
att.defaultAnimation = animSelect.value;
att._startedAt = performance.now() / 1000;
markActiveCharacterModified();
renderCharEditorCanvas();
});
animLabel.appendChild(animSelect);
const checksRow = document.createElement('div');
checksRow.className = 'flex items-center justify-between gap-2 pt-0.5';
const makeChk = (text, checked, onChange) => {
const lbl = document.createElement('label');
lbl.className = 'flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer';
const chk = document.createElement('input');
chk.type = 'checkbox';
chk.checked = Boolean(checked);
chk.className = 'accent-emerald-400';
chk.addEventListener('change', () => {
recordStudioHistory();
onChange(chk.checked);
markActiveCharacterModified();
renderCharEditorCanvas();
});
lbl.append(chk, document.createTextNode(text));
return lbl;
};
checksRow.append(
makeChk('Looping', att.looping !== false, v => { att.looping = v; att._startedAt = performance.now() / 1000; }),
makeChk('Above character', Boolean(att.aboveCharacter), v => { att.aboveCharacter = v; })
);
card.append(topRow, formatSel, xmlInput, mapInput, pngInput, loadBtn, posGrid, animLabel, checksRow);
listEl.appendChild(card);
});
}
function syncSpriteSheetControls() {      const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      const props = document.getElementById('char-sprite-properties');
      const status = document.getElementById('char-sprite-status');
      const xmlUrl = document.getElementById('char-sprite-xml-url');
      const pngUrl = document.getElementById('char-sprite-png-url');
      const flipXInput = document.getElementById('char-sprite-flip-x');
      const hasSpriteSheet = Boolean(sheet);
      props.classList.toggle('hidden', !sheet);
      document.getElementById('char-parts-editor').classList.toggle('hidden', hasSpriteSheet);
      document.getElementById('char-part-properties').classList.toggle('hidden', hasSpriteSheet);
      document.getElementById('char-sprite-animation-panel').classList.toggle('hidden', !hasSpriteSheet);
      document.getElementById('char-pose-test-controls').classList.toggle('hidden', hasSpriteSheet);
      const animShapeNote = document.getElementById('fnf-char-anim-shape-note');
      if (animShapeNote) animShapeNote.classList.toggle('hidden', hasSpriteSheet);
      const canvasPanel = document.getElementById('char-canvas-panel');
      if (canvasPanel) {
        canvasPanel.classList.add('lg:col-span-6');
        canvasPanel.classList.remove('lg:col-span-9');
      }
      const formatSelect = document.getElementById('char-sprite-format');
      const atlasAnimInput = document.getElementById('char-atlas-anim-url');
      const atlasMapInput = document.getElementById('char-atlas-map-url');
      const atlasPngInput = document.getElementById('char-atlas-png-url');
      const secondAtlasUrl = document.getElementById('char-sprite-second-xml-url');

      if (sheet && sheet.format === 'atlas') {
        if (formatSelect) {
          formatSelect.value = 'atlas';
          formatSelect.dispatchEvent(new Event('change'));
        }
        if (atlasAnimInput) atlasAnimInput.value = sheet.atlasAnimUrl || '';
        if (atlasMapInput) atlasMapInput.value = sheet.atlasMapUrl || '';
        if (atlasPngInput) atlasPngInput.value = sheet.pngUrl || '';
        xmlUrl.value = '';
        pngUrl.value = '';
      } else {
        if (formatSelect && sheet) {
          formatSelect.value = 'sparrow';
          formatSelect.dispatchEvent(new Event('change'));
        }
        xmlUrl.value = sheet ? sheet.xmlUrl : '';
        pngUrl.value = sheet ? sheet.pngUrl : '';
        if (atlasAnimInput) atlasAnimInput.value = '';
        if (atlasMapInput) atlasMapInput.value = '';
        if (atlasPngInput) atlasPngInput.value = '';
      }
      if (secondAtlasUrl) secondAtlasUrl.value = sheet ? (sheet.secondaryXmlUrl || '') : '';
      let hiddenLayersWrap = document.getElementById('char-atlas-hidden-layers-wrap');
      if (!hiddenLayersWrap) {
        const propsEl = document.getElementById('char-sprite-properties');
        if (propsEl) {
          hiddenLayersWrap = document.createElement('label');
          hiddenLayersWrap.id = 'char-atlas-hidden-layers-wrap';
          hiddenLayersWrap.className = 'block space-y-1 text-xs text-slate-200 mt-2';
          hiddenLayersWrap.innerHTML = [
            '<span class="font-bold text-amber-300">Hidden Atlas Layers (comma-separated, e.g. HAT, HAT_2)</span>',
            '<input id="char-atlas-hidden-layers" type="text" placeholder="e.g. HAT, HAT_2" class="w-full rounded-lg border border-slate-700 bg-black/70 px-2.5 py-1.5 text-xs font-mono-code text-white" />'
          ].join('');
          propsEl.appendChild(hiddenLayersWrap);
          document.getElementById('char-atlas-hidden-layers').addEventListener('change', e => {
            const curSheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
            if (!curSheet) return;
            recordStudioHistory();
            const list = e.target.value.split(',').map(s => s.trim()).filter(Boolean);
            if (list.length) curSheet.hiddenAtlasLayers = list;
            else delete curSheet.hiddenAtlasLayers;
            markActiveCharacterModified();
            renderCharEditorCanvas();
          });
        }
      }
      if (hiddenLayersWrap) {
        hiddenLayersWrap.classList.toggle('hidden', !sheet || !sheet.isTextureAtlas);
        const inp = document.getElementById('char-atlas-hidden-layers');
        if (inp && document.activeElement !== inp) {
          inp.value = Array.isArray(sheet?.hiddenAtlasLayers) ? sheet.hiddenAtlasLayers.join(', ') : '';
        }
      }

      ensureCharacterAttachmentsUI();
      syncCharacterAttachmentsList();

      const singTimeInput = document.getElementById('char-sprite-sing-time');
      const psychOffsetsInput = document.getElementById('char-sprite-psych-offsets');
      const positionFixInput = document.getElementById('char-sprite-position-fix');
      const positionFixWrap = document.getElementById('char-sprite-position-fix-wrap');
      if (!sheet) {
        if (flipXInput) flipXInput.checked = false;
        if (psychOffsetsInput) psychOffsetsInput.checked = false;
        if (positionFixInput) positionFixInput.checked = false;
        if (positionFixWrap) positionFixWrap.classList.add('hidden');
        if (singTimeInput) singTimeInput.value = 8;
        syncCharShaderControls(null);
        syncCharShaderControls(null);
        status.textContent = 'Paste public XML/Atlas and PNG links. Hosts must allow browser access (CORS).';
        document.getElementById('char-sprite-animation-list').replaceChildren();
        document.getElementById('char-sprite-prefix-options').replaceChildren();
        activeSpriteAnimation = '';
        activeSpriteAnimationTarget = '';
        activeSpriteSheet = null;
        ghostSpriteAnimation = '';
        return;
      }
      if (flipXInput) flipXInput.checked = Boolean(sheet.flipX);
      const hasPsychOffsets = Boolean(sheet.usePsychOffsets);
      const hasPositionFix = sheet.positionFix === true;
      if (psychOffsetsInput) psychOffsetsInput.checked = hasPsychOffsets;
      if (positionFixInput) positionFixInput.checked = hasPositionFix;
      if (positionFixWrap) positionFixWrap.classList.toggle('hidden', !hasPsychOffsets);
      document.getElementById('char-sprite-scale-x').value = sheet.scaleX || 1;
      document.getElementById('char-sprite-scale-y').value = sheet.scaleY || 1;
      if (singTimeInput) {
        singTimeInput.value = Number.isFinite(Number(sheet.singTime)) ? Number(sheet.singTime) : 8;
      }
      syncCharShaderControls(sheet);
      const names = Object.keys(sheet.animations || {});
      names.forEach(name => {
        getSpriteAnimationSettings(sheet, name);
      });
      sheet.previewAnimation = names.includes(sheet.previewAnimation) ? sheet.previewAnimation : names[0] || '';
      if (activeSpriteSheet !== sheet || activeSpriteAnimationTarget !== EditorState.selectedCharTarget ||
          !names.includes(activeSpriteAnimation)) {
        activeSpriteAnimation = sheet.previewAnimation;
        activeSpriteAnimationStartedAt = performance.now() / 1000;
        activeSpriteAnimationTarget = EditorState.selectedCharTarget;
        activeSpriteSheet = sheet;
      }
      if (!names.includes(ghostSpriteAnimation)) ghostSpriteAnimation = '';
      syncSpriteAnimationPrefixOptions(sheet);
      renderSpriteAnimationList();
      status.textContent = `${names.length} animations loaded.`;
      syncEventControls();
    }

    function parseSparrowAtlas(xmlText) {
      const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
      if (xml.querySelector('parsererror')) throw new Error('The XML link does not contain valid XML.');
      const frames = [];
      Array.from(xml.getElementsByTagName('*')).forEach(node => {
        if (node.localName !== 'SubTexture') return;
        const read = key => Number(node.getAttribute(key));
        const name = node.getAttribute('name');
        const rotated = node.getAttribute('rotated') === 'true';
        const rawW = read('width');
        const rawH = read('height');
        const unrotW = rotated ? rawH : rawW;
        const unrotH = rotated ? rawW : rawH;
        const frame = {
          x: read('x'), y: read('y'), width: unrotW, height: unrotH,
          rawWidth: rawW, rawHeight: rawH, rotated,
          frameX: Number(node.getAttribute('frameX') || 0),
          frameY: Number(node.getAttribute('frameY') || 0),
          frameWidth: Number(node.getAttribute('frameWidth') || unrotW),
          frameHeight: Number(node.getAttribute('frameHeight') || unrotH),
          name
        };
        if (!name || ![frame.x, frame.y, frame.width, frame.height, frame.frameX, frame.frameY, frame.frameWidth, frame.frameHeight].every(Number.isFinite) ||
            frame.width <= 0 || frame.height <= 0) return;
        frames.push(frame);
      });
      if (!frames.length) throw new Error('The XML contains no valid Sparrow SubTexture frames.');

      const animations = {};
      const animationPrefixes = {};
      frames.forEach(frame => {
        const name = frame.name.replace(/\d+$/, '');
        if (!name) return;
        if (!animations[name]) animations[name] = [];
        animations[name].push(frame);
        animationPrefixes[name] = name;
      });
      Array.from(xml.getElementsByTagName('*')).forEach(node => {
        if (node.localName !== 'Animation') return;
        const name = node.getAttribute('name');
        const prefix = node.getAttribute('prefix') || name;
        if (!name || !prefix) return;
        const matchingFrames = frames.filter(frame => frame.name.startsWith(prefix));
        if (matchingFrames.length) {
          animations[name] = matchingFrames;
          animationPrefixes[name] = prefix;
        }
      });
      if (!Object.keys(animations).length) throw new Error('No animations could be identified in the XML.');
      return { animations, animationPrefixes, frames };
    }

    function parseThreeFileTextureAtlas(animJson, spritemapJson) {
      if (typeof parseTextureAtlas === 'function') {
        return parseTextureAtlas(animJson, spritemapJson);
      }
      const sprites = (spritemapJson && spritemapJson.ATLAS && Array.isArray(spritemapJson.ATLAS.SPRITES))
        ? spritemapJson.ATLAS.SPRITES
        : [];
      const spriteByName = new Map();
      sprites.forEach(entry => {
        const sp = entry && entry.SPRITE;
        if (!sp || !sp.name) return;
        const w = Number(sp.w) || 0;
        const h = Number(sp.h) || 0;
        spriteByName.set(String(sp.name), {
          name: String(sp.name),
          x: Number(sp.x) || 0,
          y: Number(sp.y) || 0,
          width: w,
          height: h,
          frameX: 0,
          frameY: 0,
          frameWidth: sp.rotated ? h : w,
          frameHeight: sp.rotated ? w : h,
          rotated: Boolean(sp.rotated)
        });
      });

      const allFrames = Array.from(spriteByName.values()).filter(f => f.width > 0 && f.height > 0);
      if (!allFrames.length) {
        throw new Error('spritemap1.json contains no valid SPRITE entries.');
      }

      const animations = {};
      const animationPrefixes = {};

      const timeline = animJson && animJson.ANIMATION && animJson.ANIMATION.TIMELINE;
      const layers = timeline && Array.isArray(timeline.LAYERS) ? timeline.LAYERS : [];
      const symbolDict = (animJson && animJson.SYMBOL_DICTIONARY && Array.isArray(animJson.SYMBOL_DICTIONARY.Symbols))
        ? new Map(animJson.SYMBOL_DICTIONARY.Symbols.map(s => [s.SYMBOL_name, s]))
        : new Map();

      function getKeyframeAt(layerFrames, frameIdx) {
        if (!Array.isArray(layerFrames)) return null;
        for (const kf of layerFrames) {
          const start = Number(kf.index) || 0;
          const dur = Math.max(1, Number(kf.duration) || 1);
          if (frameIdx >= start && frameIdx < start + dur) return kf;
        }
        return null;
      }

      function getTimelineLength(targetLayers) {
        let maxLen = 0;
        targetLayers.forEach(l => {
          const frames = Array.isArray(l.Frames) ? l.Frames : [];
          frames.forEach(kf => {
            const end = (Number(kf.index) || 0) + Math.max(1, Number(kf.duration) || 1);
            if (end > maxLen) maxLen = end;
          });
        });
        return maxLen;
      }

      function resolveFrameFromElements(elements, localFrameIdx, visited = new Set()) {
        if (!Array.isArray(elements)) return null;
        for (const el of elements) {
          if (el && el.ATLAS_SPRITE_instance && el.ATLAS_SPRITE_instance.name !== undefined) {
            const found = spriteByName.get(String(el.ATLAS_SPRITE_instance.name));
            if (found) {
              const m = el.ATLAS_SPRITE_instance.Matrix || el.ATLAS_SPRITE_instance.matrix;
              const tx = Array.isArray(m) && m.length >= 6 ? Number(m[4]) || 0 : 0;
              const ty = Array.isArray(m) && m.length >= 6 ? Number(m[5]) || 0 : 0;
              return {
                ...found,
                frameX: found.frameX - tx,
                frameY: found.frameY - ty
              };
            }
          }
          if (el && el.SYMBOL_Instance && el.SYMBOL_Instance.SYMBOL_name) {
            const symName = el.SYMBOL_Instance.SYMBOL_name;
            if (!visited.has(symName) && symbolDict.has(symName)) {
              const nextVisited = new Set(visited);
              nextVisited.add(symName);
              const sym = symbolDict.get(symName);
              const symLayers = sym && sym.TIMELINE && Array.isArray(sym.TIMELINE.LAYERS) ? sym.TIMELINE.LAYERS : [];
              const symLen = Math.max(1, getTimelineLength(symLayers));
              const loopMode = el.SYMBOL_Instance.loop || 'LP';
              const firstFrame = Number(el.SYMBOL_Instance.firstFrame) || 0;
              const symFrameIdx = loopMode === 'SF'
                ? firstFrame
                : loopMode === 'PO'
                  ? Math.min(symLen - 1, firstFrame + localFrameIdx)
                  : (firstFrame + localFrameIdx) % symLen;

              for (let i = symLayers.length - 1; i >= 0; i--) {
                const kf = getKeyframeAt(symLayers[i].Frames, symFrameIdx);
                if (!kf) continue;
                const resolved = resolveFrameFromElements(kf.elements, symFrameIdx - (Number(kf.index) || 0), nextVisited);
                if (resolved) {
                  const sm = el.SYMBOL_Instance.Matrix || el.SYMBOL_Instance.matrix;
                  const stx = Array.isArray(sm) && sm.length >= 6 ? Number(sm[4]) || 0 : 0;
                  const sty = Array.isArray(sm) && sm.length >= 6 ? Number(sm[5]) || 0 : 0;
                  return {
                    ...resolved,
                    frameX: resolved.frameX - stx,
                    frameY: resolved.frameY - sty
                  };
                }
              }
            }
          }
        }
        return null;
      }

      // 1. Extract labeled frame ranges on root timeline layers
      layers.forEach(layer => {
        const frames = Array.isArray(layer.Frames) ? layer.Frames : [];
        frames.forEach(kf => {
          const label = typeof kf.name === 'string' ? kf.name.trim() : '';
          if (!label) return;
          const start = Number(kf.index) || 0;
          const dur = Math.max(1, Number(kf.duration) || 1);
          const collected = [];
          for (let offset = 0; offset < dur; offset++) {
            const absIdx = start + offset;
            let frameSprite = resolveFrameFromElements(kf.elements, offset);
            if (!frameSprite) {
              for (let li = layers.length - 1; li >= 0; li--) {
                const otherKf = getKeyframeAt(layers[li].Frames, absIdx);
                if (!otherKf) continue;
                frameSprite = resolveFrameFromElements(otherKf.elements, absIdx - (Number(otherKf.index) || 0));
                if (frameSprite) break;
              }
            }
            if (frameSprite) collected.push(frameSprite);
          }
          if (collected.length) {
            animations[label] = collected;
            animationPrefixes[label] = label;
          }
        });
      });

      // 2. If no frame labels exist, step through root timeline or symbol dictionary
      if (!Object.keys(animations).length && layers.length) {
        const totalLen = getTimelineLength(layers);
        const timelineFrames = [];
        for (let f = 0; f < totalLen; f++) {
          for (let li = layers.length - 1; li >= 0; li--) {
            const kf = getKeyframeAt(layers[li].Frames, f);
            if (!kf) continue;
            const resolved = resolveFrameFromElements(kf.elements, f - (Number(kf.index) || 0));
            if (resolved) {
              timelineFrames.push(resolved);
              break;
            }
          }
        }
        if (timelineFrames.length) {
          const defaultAnimName = (animJson && animJson.ANIMATION && animJson.ANIMATION.name) || 'idle';
          animations[defaultAnimName] = timelineFrames;
          animationPrefixes[defaultAnimName] = defaultAnimName;
        }
      }

      // 3. Final fallback: group spritemap entries by prefix
      if (!Object.keys(animations).length) {
        allFrames.forEach(frame => {
          const prefix = frame.name.replace(/\d+$/, '') || 'default';
          if (!animations[prefix]) animations[prefix] = [];
          animations[prefix].push(frame);
          animationPrefixes[prefix] = prefix;
        });
      }

      return { animations, animationPrefixes, frames: allFrames };
    }

    document.getElementById('btn-char-load-sprite').addEventListener('click', async () => {
      const target = EditorState.selectedCharTarget;
      const song = AppState.activeSong;
      const button = document.getElementById('btn-char-load-sprite');
      const status = document.getElementById('char-sprite-status');
      const format = document.getElementById('char-sprite-format')?.value || 'sparrow';
      button.disabled = true;
      try {
        let animations = {};
        let animationPrefixes = {};
        let atlasFrames = [];
        let xmlUrl = '';
        let pngUrl = '';
        let atlasAnimUrl = '';
        let atlasMapUrl = '';
        let secondaryXmlUrl = '';

        if (format === 'atlas') {
          atlasAnimUrl = normalizeEditorAssetUrl(document.getElementById('char-atlas-anim-url').value.trim(), 'Animation.json URL');
          atlasMapUrl = normalizeEditorAssetUrl(document.getElementById('char-atlas-map-url').value.trim(), 'spritemap1.json URL');
          pngUrl = normalizeEditorAssetUrl(document.getElementById('char-atlas-png-url').value.trim(), 'spritemap1.png URL');
          document.getElementById('char-atlas-anim-url').value = atlasAnimUrl;
          document.getElementById('char-atlas-map-url').value = atlasMapUrl;
          document.getElementById('char-atlas-png-url').value = pngUrl;
          xmlUrl = atlasAnimUrl;

          status.textContent = 'Loading Texture Atlas JSONs and PNG…';
          const fetchAnimUrl = typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(atlasAnimUrl) : atlasAnimUrl;
          const fetchMapUrl = typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(atlasMapUrl) : atlasMapUrl;
          const [animRes, mapRes] = await Promise.all([fetch(fetchAnimUrl), fetch(fetchMapUrl)]);
          if (!animRes.ok) throw new Error(`Could not load Animation.json (${animRes.status}).`);
          if (!mapRes.ok) throw new Error(`Could not load spritemap1.json (${mapRes.status}).`);

          const animJson = JSON.parse((await animRes.text()).replace(/^\uFEFF/, ''));
          const mapJson = JSON.parse((await mapRes.text()).replace(/^\uFEFF/, ''));
          const parsedAtlas = parseAnimateTextureAtlas(animJson, mapJson, pngUrl);
          animations = parsedAtlas.animations;
          animationPrefixes = Object.fromEntries(Object.keys(parsedAtlas.animations).map(k => [k, k]));
          atlasFrames = [];
          var loadedAtlasData = parsedAtlas.atlasData;
          var loadedAtlasSettings = parsedAtlas.animationSettings;
          var loadedAtlasFPS = parsedAtlas.frameRate;
        } else {
          xmlUrl = normalizeEditorAssetUrl(document.getElementById('char-sprite-xml-url').value.trim(), 'XML URL');
          pngUrl = normalizeEditorAssetUrl(document.getElementById('char-sprite-png-url').value.trim(), 'PNG URL');
          const rawSecondUrl = document.getElementById('char-sprite-second-xml-url')?.value.trim() || '';
          secondaryXmlUrl = rawSecondUrl ? normalizeEditorAssetUrl(rawSecondUrl, 'Secondary Atlas URL') : '';
          document.getElementById('char-sprite-xml-url').value = xmlUrl;
          document.getElementById('char-sprite-png-url').value = pngUrl;
          if (document.getElementById('char-sprite-second-xml-url')) {
            document.getElementById('char-sprite-second-xml-url').value = secondaryXmlUrl;
          }
          status.textContent = 'Loading atlas XML and PNG…';
          const fetchXmlUrl = typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(xmlUrl) : xmlUrl;
          const response = await fetch(fetchXmlUrl);
          if (!response.ok) throw new Error(`Could not load XML (${response.status}).`);
          const parsedPrimary = parseSparrowAtlas(await response.text());
          animations = { ...parsedPrimary.animations };
          animationPrefixes = { ...parsedPrimary.animationPrefixes };
          atlasFrames = [...parsedPrimary.frames];

          if (secondaryXmlUrl) {
            const fetchSecondUrl = typeof normalizeGitHubAudioUrl === 'function'
              ? normalizeGitHubAudioUrl(secondaryXmlUrl)
              : secondaryXmlUrl;
            const secondRes = await fetch(fetchSecondUrl);
            if (!secondRes.ok) throw new Error(`Could not load secondary atlas (${secondRes.status}).`);
            const secondText = await secondRes.text();
            const parsedSecond = secondText.trim().startsWith('{') && typeof parseJsonAtlas === 'function'
              ? parseJsonAtlas(secondText)
              : parseSparrowAtlas(secondText);
            Object.assign(animations, parsedSecond.animations);
            Object.assign(animationPrefixes, parsedSecond.animationPrefixes);
            atlasFrames.push(...parsedSecond.frames);
          }
        }

        const imageAsset = getImageAsset(pngUrl);
        if (imageAsset.failed) throw new Error('Could not load the sprite PNG.');
        if (!imageAsset.loaded) {
          await new Promise((resolve, reject) => {
            imageAsset.image.addEventListener('load', resolve, { once: true });
            imageAsset.image.addEventListener('error', () => reject(new Error('Could not load the sprite PNG.')), { once: true });
          });
        }
        if (song !== AppState.activeSong || target !== EditorState.selectedCharTarget) {
          throw new Error('The active song or character changed while loading the sprite sheet.');
        }
        recordStudioHistory();
        if (!song.customCharacters.spriteSheets) song.customCharacters.spriteSheets = {};
        const old = song.customCharacters.spriteSheets[target] || {};
        const animationSettings = {};
        Object.keys(animations).forEach(name => {
          if (old.animationSettings && old.animationSettings[name]) {
            animationSettings[name] = old.animationSettings[name];
          }
        });
        song.customCharacters.spriteSheets[target] = {
          format,
          xmlUrl,
          pngUrl,
          ...(format === 'atlas' ? {
            atlasAnimUrl,
            atlasMapUrl,
            isTextureAtlas: true,
            atlasData: loadedAtlasData
          } : {}),
          ...(secondaryXmlUrl ? { secondaryXmlUrl } : {}),
          animations,
          animationPrefixes,
          atlasFrames,
          animationSettings: {
            ...animationSettings,
            ...(loadedAtlasSettings || {})
          },
          previewAnimation: Object.keys(animations)[0],
          offsetX: old.offsetX || 0,
          offsetY: old.offsetY || 0,
          scaleX: old.scaleX || 1,
          scaleY: old.scaleY || 1,
          flipX: Boolean(document.getElementById('char-sprite-flip-x')?.checked),
          singTime: Number.isFinite(Number(old.singTime)) ? Number(old.singTime) : 4,
          shader: old.shader ? { ...getDefaultCharShader(), ...old.shader } : getDefaultCharShader(),
          frameRate: loadedAtlasFPS || 24
        };
        markActiveCharacterModified();
        syncSpriteSheetControls();
        fitEditorViewToStageCamera('char');
        status.textContent = `${Object.keys(animations).length} animations loaded.`;
        showToast(format === 'atlas' ? 'Texture Atlas loaded.' : 'Custom sprite sheet loaded.', '#26ff6b');
      } catch (error) {
        status.textContent = error.message;
        showToast(`Could not load sprite sheet: ${error.message}`, '#ff3355');
      } finally {
        button.disabled = false;
      }
    });

    
document.getElementById('btn-char-link-sheet').addEventListener('click', async () => {
  const button = document.getElementById('btn-char-link-sheet');
  const status = document.getElementById('char-sprite-status');
  const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
  const format = document.getElementById('char-link-format')?.value || 'sparrow';

  if (!sheet) {
    showToast('Load the main sprite sheet first.', '#ff3355');
    return;
  }

  button.disabled = true;

  try {
    let linkedSheet;
    let animations = {};
    let animationPrefixes = {};
    let atlasFrames = [];
    let atlasAnimUrl = '';
    let atlasMapUrl = '';
    let pngUrl = '';

    if (format === 'atlas') {
      atlasAnimUrl = normalizeEditorAssetUrl(
        document.getElementById('char-link-anim-url').value.trim(),
        'Extra Animation.json URL'
      );
      atlasMapUrl = normalizeEditorAssetUrl(
        document.getElementById('char-link-map-url').value.trim(),
        'Extra spritemap1.json URL'
      );
      pngUrl = normalizeEditorAssetUrl(
        document.getElementById('char-link-atlas-png-url').value.trim(),
        'Extra spritemap1.png URL'
      );

      const fetchAnimUrl = typeof normalizeGitHubAudioUrl === 'function'
        ? normalizeGitHubAudioUrl(atlasAnimUrl) : atlasAnimUrl;
      const fetchMapUrl = typeof normalizeGitHubAudioUrl === 'function'
        ? normalizeGitHubAudioUrl(atlasMapUrl) : atlasMapUrl;

      status.textContent = 'Loading extra Texture Atlas…';

      const [animRes, mapRes] = await Promise.all([
        fetch(fetchAnimUrl),
        fetch(fetchMapUrl)
      ]);

      if (!animRes.ok) throw new Error(`Could not load extra Animation.json (${animRes.status}).`);
      if (!mapRes.ok) throw new Error(`Could not load extra spritemap1.json (${mapRes.status}).`);

      const animJson = JSON.parse((await animRes.text()).replace(/^\uFEFF/, ''));
      const mapJson = JSON.parse((await mapRes.text()).replace(/^\uFEFF/, ''));
      const parsed = parseAnimateTextureAtlas(animJson, mapJson, pngUrl);

      animations = parsed.animations;
      atlasFrames = parsed.frames || [];

      linkedSheet = {
        format: 'atlas',
        isTextureAtlas: true,
        atlasAnimUrl,
        atlasMapUrl,
        atlasData: parsed.atlasData,
        pngUrl,
        animations,
        animationPrefixes: {},
        atlasFrames,
        animationSettings: parsed.animationSettings || {},
        frameRate: parsed.frameRate || 24
      };
    } else {
      const xmlUrl = normalizeEditorAssetUrl(
        document.getElementById('char-link-xml-url').value.trim(),
        'Extra XML URL'
      );
      pngUrl = normalizeEditorAssetUrl(
        document.getElementById('char-link-png-url').value.trim(),
        'Extra PNG URL'
      );

      status.textContent = 'Loading extra Sparrow sheet…';

      const fetchXmlUrl = typeof normalizeGitHubAudioUrl === 'function'
        ? normalizeGitHubAudioUrl(xmlUrl) : xmlUrl;
      const response = await fetch(fetchXmlUrl);

      if (!response.ok) throw new Error(`Could not load extra XML (${response.status}).`);

      const parsed = parseSparrowAtlas(await response.text());

      animations = parsed.animations;
      animationPrefixes = parsed.animationPrefixes;
      atlasFrames = parsed.frames;

      linkedSheet = {
        format: 'sparrow',
        xmlUrl,
        pngUrl,
        animations,
        animationPrefixes,
        atlasFrames,
        animationSettings: {},
        frameRate: 24
      };
    }

    const names = Object.keys(animations);

    if (!names.length) {
      throw new Error('No animations were found in the extra sheet.');
    }

    const existingNames = new Set(
      Object.keys(getMergedSheetAnimations(sheet))
    );
    const duplicates = names.filter(name => existingNames.has(name));

    if (duplicates.length) {
      throw new Error(`These animation names already exist: ${duplicates.join(', ')}`);
    }

    const imageAsset = getImageAsset(pngUrl);

    if (!imageAsset || imageAsset.failed) {
      throw new Error('Could not load the extra PNG.');
    }

    if (!imageAsset.loaded) {
      await new Promise((resolve, reject) => {
        imageAsset.image.addEventListener('load', resolve, { once: true });
        imageAsset.image.addEventListener(
          'error',
          () => reject(new Error('Could not load the extra PNG.')),
          { once: true }
        );
      });
    }

    if (!Array.isArray(sheet.linkedSheets)) {
      sheet.linkedSheets = [];
    }

    recordStudioHistory();
    sheet.linkedSheets.push(linkedSheet);

    markActiveCharacterModified();
    syncSpriteAnimationPrefixOptions(sheet);
    renderSpriteAnimationList();
    syncEventControls();

    status.textContent = `${names.length} extra animations linked.`;
    showToast(`${names.length} extra animations added.`, '#26ff6b');
  } catch (error) {
    console.error('Link Extra Sheet error:', error);
    status.textContent = error.message;
    showToast(`Could not link extra sheet: ${error.message}`, '#ff3355');
  } finally {
    button.disabled = false;
  }
});


    ['char-sprite-scale-x', 'char-sprite-scale-y'].forEach(id => {
      const element = document.getElementById(id);
      element.addEventListener('input', () => {
        const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
        if (!sheet) return;
        const value = Number(element.value);
        if (!Number.isFinite(value) || value <= 0 || value > 10) return;
        if (!spritePropertyEditInProgress) {
          recordStudioHistory();
          spritePropertyEditInProgress = true;
        }
        if (id === 'char-sprite-scale-x') sheet.scaleX = value;
        else sheet.scaleY = value;
        markActiveCharacterModified();
        syncEventControls();
      });
      element.addEventListener('change', () => { spritePropertyEditInProgress = false; });
      element.addEventListener('blur', () => { spritePropertyEditInProgress = false; });
    });

    const spriteFlipXInput = document.getElementById('char-sprite-flip-x');
    if (spriteFlipXInput) {
      spriteFlipXInput.addEventListener('change', () => {
        const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
        if (!sheet) return;
        recordStudioHistory();
        sheet.flipX = spriteFlipXInput.checked;
        markActiveCharacterModified();
        renderCharEditorCanvas();
      });
    }

    (function ensureCharacterPsychOffsetsUI() {
      const propsContainer = document.getElementById('char-sprite-properties');
      if (propsContainer && !document.getElementById('char-sprite-psych-offsets')) {
        const wrap = document.createElement('label');
        wrap.className = 'flex items-center gap-2 text-xs text-amber-200 cursor-pointer mt-2';
        wrap.title = 'Use Psych Engine character positioning (subtracted animation offsets)';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'char-sprite-psych-offsets';
        chk.className = 'h-4 w-4 accent-amber-400';
        wrap.append(chk, document.createTextNode('Use psych offsets'));

        const fixWrap = document.createElement('label');
        fixWrap.id = 'char-sprite-position-fix-wrap';
        fixWrap.className = 'hidden flex items-center gap-2 text-xs text-cyan-200 cursor-pointer mt-1.5 pl-5';
        fixWrap.title = 'Keep bottom-center (feet) stage origin so Psych offsets do not shift the character down and right';
        const fixChk = document.createElement('input');
        fixChk.type = 'checkbox';
        fixChk.id = 'char-sprite-position-fix';
        fixChk.className = 'h-4 w-4 accent-cyan-400';
        fixWrap.append(fixChk, document.createTextNode('Position Fix'));

        const flipWrap = spriteFlipXInput ? spriteFlipXInput.closest('label, div') : null;
        if (flipWrap) {
          flipWrap.insertAdjacentElement('afterend', wrap);
          wrap.insertAdjacentElement('afterend', fixWrap);
        } else {
          propsContainer.append(wrap, fixWrap);
        }
      }

      const psychChk = document.getElementById('char-sprite-psych-offsets');
      const fixChk = document.getElementById('char-sprite-position-fix');
      const fixWrap = document.getElementById('char-sprite-position-fix-wrap');

      if (psychChk && !psychChk.dataset.bound) {
        psychChk.dataset.bound = '1';
        psychChk.addEventListener('change', () => {
          const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
          if (!sheet) return;
          recordStudioHistory();
          sheet.usePsychOffsets = psychChk.checked;
          if (psychChk.checked && sheet.positionFix === undefined) {
            sheet.positionFix = true;
          }
          if (fixChk) fixChk.checked = Boolean(sheet.positionFix);
          if (fixWrap) fixWrap.classList.toggle('hidden', !psychChk.checked);
          markActiveCharacterModified();
          if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
          if (typeof renderStageEditorCanvas === 'function') renderStageEditorCanvas();
        });
      }

      if (fixChk && !fixChk.dataset.bound) {
        fixChk.dataset.bound = '1';
        fixChk.addEventListener('change', () => {
          const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
          if (!sheet) return;
          recordStudioHistory();
          sheet.positionFix = fixChk.checked;
          markActiveCharacterModified();
          if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
          if (typeof renderStageEditorCanvas === 'function') renderStageEditorCanvas();
        });
      }
    })();

    (function ensureCharacterSingTimeUI() {
      const propsContainer = document.getElementById('char-sprite-properties');
      if (propsContainer && !document.getElementById('char-sprite-sing-time')) {
        const wrap = document.createElement('label');
        wrap.className = 'block space-y-1 text-xs text-slate-200 mt-2';
        wrap.innerHTML = `
          <span class="font-bold text-cyan-300">Sing Time (Steps — 4 = 1 beat, 8 = 2 beats)</span>
          <input id="char-sprite-sing-time" type="number" min="0" max="64" step="0.5" value="8"
            class="w-full rounded-lg border border-slate-700 bg-black/70 px-2.5 py-1.5 text-xs text-white" />
        `;
        const scaleInput = document.getElementById('char-sprite-scale-y');
        const anchor = scaleInput ? scaleInput.closest('div, label') : null;
        if (anchor) anchor.insertAdjacentElement('afterend', wrap);
        else propsContainer.appendChild(wrap);
      }

      const spriteSingTimeInput = document.getElementById('char-sprite-sing-time');
      if (spriteSingTimeInput) {
        spriteSingTimeInput.addEventListener('input', () => {
          const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
          if (!sheet) return;
          const value = Number(spriteSingTimeInput.value);
          if (!Number.isFinite(value) || value < 0) return;
          if (!spritePropertyEditInProgress) {
            recordStudioHistory();
            spritePropertyEditInProgress = true;
          }
          sheet.singTime = value;
          markActiveCharacterModified();
        });
        spriteSingTimeInput.addEventListener('change', () => { spritePropertyEditInProgress = false; });
        spriteSingTimeInput.addEventListener('blur', () => { spritePropertyEditInProgress = false; });
      }
    })();

    document.getElementById('btn-char-add-animation').addEventListener('click', () => {
      const sheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      if (!sheet) return;

      if (!sheet.animations) sheet.animations = {};
      if (!sheet.animationPrefixes) sheet.animationPrefixes = {};
      if (!sheet.animationSettings) sheet.animationSettings = {};

      recordStudioHistory();

      const baseName = 'new_animation';
      let name = baseName;
      let suffix = 2;

      while (Object.prototype.hasOwnProperty.call(sheet.animations, name)) {
        name = `${baseName}_${suffix++}`;
      }

      sheet.animations[name] = [];
      sheet.animationPrefixes[name] = '';
      sheet.animationSettings[name] = {
        prefix: '',
        offsetX: 0,
        offsetY: 0,
        fps: 24,
        looped: false
      };

      sheet.previewAnimation = name;
      activeSpriteAnimation = name;
      activeSpriteAnimationTarget = EditorState.selectedCharTarget;
      activeSpriteAnimationStartedAt = performance.now() / 1000;

      expandedSpriteAnimations.add(name);
      markActiveCharacterModified();
      syncEventControls();
      renderSpriteAnimationList();
      renderCharEditorCanvas();
    });
    function focusPreviewAndGameplayCameraOnCharacter(rawCharId) {
      const song = AppState.activeSong;
      if (!song || !rawCharId) return;
      const cleanId = String(rawCharId).startsWith('cov-') ? String(rawCharId).slice(4) : String(rawCharId);
      EditorState.previewFocusCharacterId = cleanId;

      let targetX = 640;
      let targetY = 360;
      if (!isLegacyCameraSystem(song)) {
        const id = cleanId !== 'center' ? cleanId : 'opponent';
        const pt = getCharacterCameraFocusPoint(song, id);
        targetX = pt.x;
        targetY = pt.y;
      } else {
        const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
        const targetLine = lines.find(l => l.id === cleanId);
        const camPositions = song?.customStage?.cameraPositions || {};
        let key = 'center';
        if (cleanId === 'player' || targetLine?.attachment === 'player') key = 'player';
        else if (cleanId === 'opponent' || targetLine?.attachment === 'opponent') key = 'opponent';
        const pos = camPositions[cleanId] || camPositions[key] || camPositions.center;
        if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
          targetX = Number(pos.x);
          targetY = Number(pos.y);
        }
      }

      if (typeof GameState !== 'undefined') {
        GameState.focusedCharacterId = !isLegacyCameraSystem(song) ? cleanId : null;
        GameState.camX = targetX;
        GameState.camY = targetY;
        GameState.targetCamX = targetX;
        GameState.targetCamY = targetY;
      }
      if (typeof CameraController !== 'undefined') {
        CameraController.x = targetX;
        CameraController.y = targetY;
        CameraController.targetX = targetX;
        CameraController.targetY = targetY;
      }
      if (typeof renderCharEditorCanvas === 'function' && EditorState.activeTab === 'char') {
        renderCharEditorCanvas();
      }
    }

    function setCharEditorTarget(target) {
      EditorState.selectedCharTarget = target;
      focusPreviewAndGameplayCameraOnCharacter(target);
      const list = getActiveCharacterShapes();
      EditorState.selectedCharShapeId = list.length > 0 ? list[list.length - 1].id : null;
      const iconTarget = document.getElementById('icon-target');
      if (iconTarget && Array.from(iconTarget.options).some(option => option.value === target)) {
        iconTarget.value = target;
        if (EditorState.activeTab === 'icon') syncIconEditor();
      }

      const oppBtn = document.getElementById('btn-char-target-opponent');
      if (oppBtn) {
        oppBtn.className = `btn-fnf py-1.5 rounded-lg font-display text-xs ${
          target === 'opponent' ? 'bg-[#c24bff] text-white' : 'bg-slate-800 text-slate-300'
        }`;
      }
      const plyBtn = document.getElementById('btn-char-target-player');
      if (plyBtn) {
        plyBtn.className = `btn-fnf py-1.5 rounded-lg font-display text-xs ${
          target === 'player' ? 'bg-[#00f0ff] text-black' : 'bg-slate-800 text-slate-300'
        }`;
      }
      const previewLbl = document.getElementById('char-preview-label');
      if (previewLbl) {
        previewLbl.textContent =
          `EDITING: ${target === 'player' ? 'PLAYER (BF)' : target === 'opponent' ? 'OPPONENT' : target.toUpperCase()} (ON ACTIVE STAGE)`;
      }
      syncCharTargetOptions();
      ensureSongCharactersInitialized();
      syncSpriteSheetControls();
      fitEditorViewToStageCamera('char');

      renderCharLayerList();
      syncCharPropPanel();
      renderCharEditorCanvas();
    }

    document.getElementById('btn-char-target-opponent').addEventListener('click', () => setCharEditorTarget('opponent'));
    document.getElementById('btn-char-target-player').addEventListener('click', () => setCharEditorTarget('player'));
    document.getElementById('char-target-line').addEventListener('change', event => setCharEditorTarget(event.target.value));

    document.addEventListener('click', (e) => {
      const dynBtn = e.target.closest('.btn-char-dynamic-target');
      if (!dynBtn || !dynBtn.dataset.charTargetId) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof SoundEngine !== 'undefined') SoundEngine.playEditorSFX('scroll');
      setCharEditorTarget(dynBtn.dataset.charTargetId);
    }, true);

    document.getElementById('select-char-preset').addEventListener('change', async (e) => {
      const preset = e.target.value;
      ensureSongCharactersInitialized();
      const target = EditorState.selectedCharTarget;
      const song = AppState.activeSong;

      if (preset.startsWith('gh-char:')) {
        const entry = githubPresetCatalog.characters.find(c => c.id === preset);
        if (!entry) return;
        const selEl = document.getElementById('select-char-preset');
        if (selEl) selEl.dataset.restorePrevVal = preset;
        try {
          let freshData = entry.data;
          if (entry.path) {
            try {
              const encodedPath = entry.path.split('/').map(encodeURIComponent).join('/');
              const rawUrl = [
                'https:/',
                'raw.' + 'githubusercontent.com',
                'AstrialHolloway',
                'South-Tech-Web-and-Computer-Programming',
                'main',
                'Games',
                'songs',
                encodedPath
              ].join('/') + `?_t=${Date.now()}`;
              const res = await fetch(rawUrl, { cache: 'no-store' });
              if (res.ok) {
                freshData = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
                entry.data = freshData;
              }
            } catch (_) {}
          }
          const data = JSON.parse(JSON.stringify(freshData));
          validateCharacterImport(data);
          const importedIcon = data.icon === undefined
            ? null : normalizeCharacterIcons({ [target]: data.icon })[target];
          recordStudioHistory();
          setCharTargetParts(target, Array.isArray(data.parts) ? data.parts : [], 'custom');
          if (!song.customCharacters.spriteSheets) song.customCharacters.spriteSheets = {};
          if (data.spriteSheet) {
            const embeddedCover = data.spriteSheet.coverSheet && typeof data.spriteSheet.coverSheet === 'object'
              ? data.spriteSheet.coverSheet
              : null;
            delete data.spriteSheet.coverSheet;
            await hydrateImportedSpriteSheet(data.spriteSheet);
            song.customCharacters.spriteSheets[target] = data.spriteSheet;

            const baseTarget = String(target).startsWith('cov-') ? String(target).slice(4) : target;
            if (!String(target).startsWith('cov-')) {
              if (embeddedCover) {
                await hydrateImportedSpriteSheet(embeddedCover);
                song.customCharacters.spriteSheets[`cov-${baseTarget}`] = embeddedCover;
              } else {
                delete song.customCharacters.spriteSheets[`cov-${baseTarget}`];
              }
            }
          } else {
            delete song.customCharacters.spriteSheets[target];
          }
          const meta = getCharMetaBucket(song, target);
          meta.presetId = entry.id;
          if (entry.name) meta.characterName = entry.name;
          if (entry.section && entry.section !== 'Uncategorized') meta.sectionName = entry.section;
          else delete meta.sectionName;
          if (song.customCharacters.spriteSheets[target]) {
            song.customCharacters.spriteSheets[target].presetId = entry.id;
            song.customCharacters.spriteSheets[target].characterName = entry.name;
          }

          if (importedIcon) setSongHealthIcon(song, target, importedIcon);
          EditorState.selectedCharShapeId = data.parts.length ? data.parts[data.parts.length - 1].id : null;
          if (!song.characterPresets || typeof song.characterPresets !== 'object') song.characterPresets = {};
          if (!String(target).startsWith('cov-')) {
            song.characterPresets[target] = entry.id;
          }
          updateStudioCustomBadge();
          syncCharTargetOptions();
          syncCharOrganizationControls();
          syncSpriteSheetControls();
          fitEditorViewToStageCamera('char');
          renderCharLayerList();
          syncCharPropPanel();
          renderCharEditorCanvas();
          SoundEngine.playMenuSFX('confirm');
          const hasCover = Boolean(song.customCharacters?.spriteSheets?.[`cov-${String(target).replace(/^cov-/, '')}`]);
          showToast(
            `Loaded "${entry.name}" onto ${target.toUpperCase()}${hasCover ? ' (+ Dark Cover)' : ''}!`,
            '#26ff6b'
          );
        } catch (err) {
          console.warn('Failed to apply GitHub character preset:', err);
          showToast(`Could not load character "${entry.name}": ${err.message}`, '#ff3355');
        }
        return;
      }

      recordStudioHistory();
      const parts = createDefaultCharacterParts(preset, song);
      if (preset === 'custom') {
        if (song.customCharacters?.meta?.[target]) delete song.customCharacters.meta[target].presetId;
        if (song.characterPresets) delete song.characterPresets[target];
        return;
      }
      if (song.customCharacters?.meta?.[target]) delete song.customCharacters.meta[target].presetId;
      if (song.characterPresets) delete song.characterPresets[target];
      setCharTargetParts(target, parts, preset);
      delete song.customCharacters.spriteSheets[target];
      EditorState.selectedCharShapeId = parts.length ? parts[parts.length - 1].id : null;
      updateStudioCustomBadge();
      renderCharLayerList();
      syncCharPropPanel();
      syncSpriteSheetControls();
      SoundEngine.playMenuSFX('confirm');
      const label = preset === 'bf' ? 'Boyfriend' : preset === 'spooky' ? 'Skid & Pump' : 'Dad';
      showToast(`Loaded ${label} onto ${target.toUpperCase()}!`, '#c24bff');
    });

    document.querySelectorAll('.char-pose-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        EditorState.charTestPose = parseInt(btn.dataset.testPose, 10);
        document.querySelectorAll('.char-pose-btn').forEach(b => {
          b.className = parseInt(b.dataset.testPose, 10) === EditorState.charTestPose
            ? 'char-pose-btn px-2 py-0.5 rounded bg-pink-600 text-white font-bold'
            : 'char-pose-btn px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-bold';
        });
      });
    });
        (function upgradeCharEditorToFnfStyle() {
      function applyFnfCharEditorLayout() {
        const charView = document.getElementById('studio-view-char');
        const canvas = document.getElementById('char-editor-canvas');
        const layerList = document.getElementById('char-layer-list');
        const animList = document.getElementById('char-sprite-animation-list');
        if (!charView || !canvas || charView.dataset.fnfUpgraded === '1') return;
        charView.dataset.fnfUpgraded = '1';

        if (!document.getElementById('fnf-char-editor-styles')) {
          const style = document.createElement('style');
          style.id = 'fnf-char-editor-styles';
          style.textContent = `
            #studio-view-char {
              --char-dock-w: 385px;
              display: grid !important;
              grid-template-columns: var(--char-dock-w) minmax(0, 1fr) !important;
              gap: 12px !important;
              padding: 10px !important;
              background: radial-gradient(circle at 80% 20%, #0d2238 0%, #070612 75%) !important;
            }
            #studio-view-char.hidden {
              display: none !important;
            }
            @media (max-width: 1024px) {
              #studio-view-char {
                grid-template-columns: 1fr !important;
                grid-template-rows: auto minmax(380px, 1fr) !important;
              }
            }
            #studio-view-char .fnf-char-scroll::-webkit-scrollbar {
              width: 6px;
            }
            #studio-view-char .fnf-char-scroll::-webkit-scrollbar-track {
              background: #070612;
            }
            #studio-view-char .fnf-char-scroll::-webkit-scrollbar-thumb {
              background: #00f0ff;
              border-radius: 3px;
            }
            #studio-view-char input[type="text"],
            #studio-view-char input[type="number"],
            #studio-view-char input[type="search"],
            #studio-view-char select {
              background: #060812 !important;
              border: 2px solid #233554 !important;
              border-radius: 8px !important;
              padding: 6px 9px !important;
              font-family: "JetBrains Mono", monospace !important;
              font-size: 12px !important;
              color: #ffffff !important;
              transition: border-color 120ms ease, box-shadow 120ms ease;
            }
            #studio-view-char input[type="text"]:focus,
            #studio-view-char input[type="number"]:focus,
            #studio-view-char input[type="search"]:focus,
            #studio-view-char select:focus {
              outline: none !important;
              border-color: #ff2a85 !important;
              box-shadow: 0 0 0 2px rgba(255, 42, 133, 0.22) !important;
            }
            #studio-view-char label {
              font-family: "JetBrains Mono", monospace;
              font-size: 11px;
              font-weight: 700;
              color: #cbd5e1;
            }
          `;
          document.head.appendChild(style);
        }

        // 1. Build Left Character Inspector Dock (385px)
        const dock = document.createElement('aside');
        dock.id = 'fnf-char-inspector-dock';
        dock.className = 'flex flex-col min-h-0 rounded-2xl border-2 border-[#00f0ff] bg-[#0c1124] shadow-[4px_4px_0_#050712] overflow-hidden';

        // Persistent Target Switcher Header (Opponent / BF / Custom Strumlines)
        const targetBar = document.createElement('div');
        targetBar.className = 'p-2.5 bg-[#070b18] border-b-2 border-[#00f0ff]/50 space-y-2';
        const quickTargetGrid = document.createElement('div');
        quickTargetGrid.className = 'grid grid-cols-2 gap-1.5';
        const btnOpp = document.getElementById('btn-char-target-opponent');
        const btnPly = document.getElementById('btn-char-target-player');
        if (btnOpp) quickTargetGrid.appendChild(btnOpp);
        if (btnPly) quickTargetGrid.appendChild(btnPly);
        if (quickTargetGrid.children.length) targetBar.appendChild(quickTargetGrid);

        const targetLineSel = document.getElementById('char-target-line');
        if (targetLineSel) {
          targetLineSel.className = 'w-full';
          targetBar.appendChild(targetLineSel);
        }

        // 3 Character-Tailored Tabs
        const tabHeader = document.createElement('div');
        tabHeader.className = 'grid grid-cols-3 gap-1.5 p-2 bg-[#090e1f] border-b-2 border-slate-800';

        const tabs = [
          { id: 'sprite', label: 'SPRITE / RIG' },
          { id: 'anims', label: 'ANIMATIONS' },
          { id: 'preset', label: 'PRESET & IO' }
        ];

        const panes = {};
        const tabButtons = {};

        tabs.forEach(t => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.fnfCharTab = t.id;
          btn.textContent = t.label;
          tabButtons[t.id] = btn;
          tabHeader.appendChild(btn);

          const pane = document.createElement('div');
          pane.id = `fnf-char-pane-${t.id}`;
          pane.className = 'fnf-char-scroll flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5';
          panes[t.id] = pane;
        });

        const setActiveCharDockTab = (tabId) => {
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
            setActiveCharDockTab(t.id);
            if (t.id === 'anims') {
              if (typeof syncSpriteSheetControls === 'function') syncSpriteSheetControls();
              if (typeof renderSpriteAnimationList === 'function') renderSpriteAnimationList();
            }
          });
        });

        // Populate PANE 1: SPRITE / RIG (Atlas Loader + Properties + Shape Rig Parts)
        const spriteFormatSel = document.getElementById('char-sprite-format');
        const loadSpriteBtn = document.getElementById('btn-char-load-sprite');
        const loaderAnchor = (spriteFormatSel && spriteFormatSel.closest('div.space-y-2, div.rounded-xl, div.space-y-3')) ||
          (loadSpriteBtn && loadSpriteBtn.parentElement);
        if (loaderAnchor) {
          loaderAnchor.className = 'space-y-2.5 rounded-xl border-2 border-[#00f0ff]/40 bg-[#070b18] p-3';
          panes.sprite.appendChild(loaderAnchor);
        }

        // Remove any legacy Character Editor Shader / Color FX box (all shaders live in Stage Editor)
        const removeCharShaderBox = () => {
          const byId = document.getElementById('char-fx-hue') || document.getElementById('char-fx-rim-angle');
          let node = byId ? byId.parentElement : null;
          while (node && node !== charView && !/shader\s*\/\s*color\s*fx/i.test(node.textContent || '')) {
            node = node.parentElement;
          }
          if (node && node !== charView) {
            node.remove();
            return;
          }
          Array.from(charView.querySelectorAll('div, section, fieldset')).forEach(el => {
            const firstText = el.firstElementChild?.textContent || '';
            if (/^\s*shader\s*\/\s*color\s*fx/i.test(firstText)) {
              el.remove();
            }
          });
        };
        removeCharShaderBox();

        const spriteProps = document.getElementById('char-sprite-properties');
        if (spriteProps) {
          spriteProps.classList.add('space-y-2.5');
          panes.sprite.appendChild(spriteProps);
        }

        // Remove the SHADER / COLOR FX block wherever it sits inside panes.sprite
        Array.from(panes.sprite.querySelectorAll('div, span')).forEach(el => {
          if (el.children.length === 0 && /^\s*shader\s*\/\s*color\s*fx\s*$/i.test(el.textContent || '')) {
            const card = el.parentElement?.parentElement || el.parentElement;
            if (card && card !== panes.sprite && card !== loaderAnchor) {
              card.remove();
            }
          }
        });

        const partsEditor = document.getElementById('char-parts-editor');
        if (partsEditor) {
          if (layerList) layerList.className = 'space-y-2 max-h-[240px] overflow-y-auto pr-1 fnf-char-scroll';
          panes.sprite.appendChild(partsEditor);
        }

        const partProps = document.getElementById('char-part-properties');
        if (partProps) {
          panes.sprite.appendChild(partProps);
        }

        // Populate PANE 2: ANIMATIONS (Full-height Offset / FPS / Frame Index / Ghost drawer)
        const animPanel = document.getElementById('char-sprite-animation-panel');
        if (animPanel) {
          animPanel.classList.add('space-y-2.5');
          if (animList) {
            animList.className = 'space-y-2 max-h-[calc(100vh-280px)] overflow-y-auto pr-1 fnf-char-scroll';
          }
          panes.anims.appendChild(animPanel);
        }

        const animFallbackNote = document.createElement('div');
        animFallbackNote.id = 'fnf-char-anim-shape-note';
        animFallbackNote.className = 'rounded-xl border-2 border-dashed border-slate-700 bg-[#070b18] p-4 text-center font-mono-code text-xs text-slate-400';
        animFallbackNote.textContent = 'Shape-rig characters use the Pose Test bar above the stage. Load a Sparrow XML or Texture Atlas in SPRITE / RIG to edit animation offsets & frame indices.';
        panes.anims.appendChild(animFallbackNote);

        // Populate PANE 3: PRESET & IO
        const presetSel = document.getElementById('select-char-preset');
        if (presetSel) {
          const presetBox = document.createElement('div');
          presetBox.className = 'space-y-2 rounded-xl border-2 border-purple-500/50 bg-[#070b18] p-3';
          presetBox.innerHTML = '<div class="font-display text-[11px] text-purple-300">CHARACTER PRESET</div>';
          presetSel.className = 'w-full';
          presetBox.appendChild(presetSel);
          const orgPanel = document.getElementById('ch-organization-panel');
          if (orgPanel) presetBox.appendChild(orgPanel);
          panes.preset.appendChild(presetBox);
        }

        const exportBtn = document.getElementById('btn-char-export');
        const importBtn = document.getElementById('btn-char-import');
        const resetBtn = document.getElementById('btn-char-reset');
        if (exportBtn || importBtn || resetBtn) {
          const ioBox = document.createElement('div');
          ioBox.className = 'space-y-2 rounded-xl border-2 border-slate-700 bg-[#070b18] p-3';
          ioBox.innerHTML = '<div class="font-display text-[11px] text-slate-300">CHARACTER JSON</div>';
          const ioGrid = document.createElement('div');
          ioGrid.className = 'grid grid-cols-2 gap-2';
          if (exportBtn) {
            exportBtn.className = 'btn-fnf py-2 rounded-lg bg-[#00f0ff] text-black font-display text-[10px]';
            ioGrid.appendChild(exportBtn);
          }
          if (importBtn) {
            importBtn.className = 'btn-fnf py-2 rounded-lg bg-emerald-400 text-black font-display text-[10px]';
            ioGrid.appendChild(importBtn);
          }
          ioBox.appendChild(ioGrid);
          if (resetBtn) {
          resetBtn.className = 'btn-fnf w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-display text-[10px]';
          ioBox.appendChild(resetBtn);
          }
          panes.preset.appendChild(ioBox);
          }
          dock.append(targetBar, tabHeader, panes.sprite, panes.anims, panes.preset);
          // 2. Build Wide Right Stage Preview Viewport
          const viewportWrap = document.createElement('div');
          viewportWrap.id = 'fnf-char-viewport-wrap';
          viewportWrap.className = 'relative flex flex-col min-h-0 min-w-0 rounded-2xl border-2 border-[#ff2a85]/75 bg-[#06040c] shadow-[0_0_28px_rgba(255,42,133,0.14)] overflow-hidden';
          const hudBar = document.createElement('div');
          hudBar.className = 'flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#110b22]/95 border-b-2 border-[#2b1e4a] z-10';
          const previewLbl = document.getElementById('char-preview-label') || document.createElement('span');
          previewLbl.className = 'font-display text-xs text-pink-300 tracking-wide';
          const rightHud = document.createElement('div');
          rightHud.className = 'flex flex-wrap items-center gap-1.5 font-mono-code text-xs';
          const poseControls = document.getElementById('char-pose-test-controls');
          if (poseControls) {
          poseControls.className = 'flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1b1233] border border-pink-500/40';
          rightHud.appendChild(poseControls);
          }
          const camChk = document.getElementById('chk-char-cam-frame');
          const camLbl = camChk ? camChk.closest('label') : null;
          if (camLbl) {
            camLbl.className = 'flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-amber-400/70 text-[11px] font-bold text-amber-300 cursor-pointer hover:bg-amber-950/50';
            rightHud.appendChild(camLbl);
          }

          if (!document.getElementById('chk-char-parallax-preview')) {
            const plxLbl = document.createElement('label');
            plxLbl.title = 'Simulate scroll-factor parallax movement when panning the viewport or switching camera targets';
            plxLbl.className = 'flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1c1336] border-2 border-purple-400/70 text-[11px] font-bold text-purple-200 cursor-pointer hover:bg-purple-950/50';
            const plxChk = document.createElement('input');
            plxChk.type = 'checkbox';
            plxChk.id = 'chk-char-parallax-preview';
            plxChk.checked = EditorState.previewParallax !== false;
            plxChk.className = 'accent-purple-400';
            plxChk.addEventListener('change', () => {
              EditorState.previewParallax = plxChk.checked;
              const stagePlx = document.getElementById('chk-stage-parallax-preview');
              if (stagePlx) stagePlx.checked = plxChk.checked;
              renderCharEditorCanvas();
              if (typeof renderStageEditorCanvas === 'function') renderStageEditorCanvas();
            });
            plxLbl.append(plxChk, document.createTextNode('Parallax'));
            rightHud.appendChild(plxLbl);
          }
          ['btn-char-view-zoom-out', 'btn-char-view-reset', 'btn-char-view-zoom-in'].forEach(btnId => {
          const b = document.getElementById(btnId);
          if (b) {
          b.className = 'btn-fnf px-2.5 py-1 rounded-lg bg-[#1c1336] hover:bg-[#ff2a85] hover:text-white border-2 border-[#ff2a85]/60 text-pink-200 font-bold text-[11px]';
          rightHud.appendChild(b);
          }
          });
          hudBar.append(previewLbl, rightHud);
          const canvasHolder = document.createElement('div');
          canvasHolder.className = 'relative flex-1 min-h-0 w-full bg-[#07050e]';
          canvas.className = 'block w-full h-full';
          canvasHolder.appendChild(canvas);
          viewportWrap.append(hudBar, canvasHolder);
          // Add right-edge drag resizer handle to Character Inspector Dock
          dock.classList.add('relative');
          const resizer = document.createElement('div');
          resizer.title = 'Drag left or right to resize panel (double-click to reset)';
          resizer.className = 'hidden lg:flex items-center justify-center absolute top-0 right-0 bottom-0 w-2.5 cursor-ew-resize z-30 group select-none';
          resizer.innerHTML = '<div class="h-14 w-1 rounded-full bg-[#00f0ff]/40 group-hover:bg-[#ff2a85] transition-colors"></div>';
          dock.appendChild(resizer);

          const savedWidth = parseInt(localStorage.getItem('fnf_char_dock_width') || '', 10);
          if (Number.isFinite(savedWidth) && savedWidth >= 320 && savedWidth <= 850) {
            charView.style.setProperty('--char-dock-w', `${savedWidth}px`);
          }

          let resizeStartX = 0;
          let resizeStartW = 385;
          let isResizingDock = false;

          resizer.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            isResizingDock = true;
            resizeStartX = e.clientX;
            resizeStartW = dock.getBoundingClientRect().width || 385;
            document.body.style.cursor = 'ew-resize';
            resizer.setPointerCapture(e.pointerId);
          });

          resizer.addEventListener('pointermove', (e) => {
            if (!isResizingDock) return;
            const maxW = Math.max(360, Math.min(850, window.innerWidth - 260));
            const nextW = Math.max(320, Math.min(maxW, Math.round(resizeStartW + (e.clientX - resizeStartX))));
            charView.style.setProperty('--char-dock-w', `${nextW}px`);
            if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
          });

          const stopDockResize = (e) => {
            if (!isResizingDock) return;
            isResizingDock = false;
            document.body.style.cursor = '';
            try { resizer.releasePointerCapture(e.pointerId); } catch (_) {}
            const finalW = Math.round(dock.getBoundingClientRect().width || 385);
            try { localStorage.setItem('fnf_char_dock_width', String(finalW)); } catch (_) {}
          };

          resizer.addEventListener('pointerup', stopDockResize);
          resizer.addEventListener('pointercancel', stopDockResize);
          resizer.addEventListener('dblclick', () => {
            charView.style.setProperty('--char-dock-w', '385px');
            try { localStorage.removeItem('fnf_char_dock_width'); } catch (_) {}
            if (typeof renderCharEditorCanvas === 'function') renderCharEditorCanvas();
          });

          // Replace cramped 3-column Character Editor with Left Dock + Wide Right Viewport
          charView.replaceChildren(dock, viewportWrap);
          setActiveCharDockTab('sprite');
          if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
          }
          if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', applyFnfCharEditorLayout);
          } else {
          applyFnfCharEditorLayout();
          }
          })();
    function renderCharLayerList() {
      const container = document.getElementById('char-layer-list');
      if (!container) return;
      const shapes = getActiveCharacterShapes();
      container.innerHTML = '';

      shapes.forEach((shape, idx) => {
        const isSel = shape.id === EditorState.selectedCharShapeId;
        const row = document.createElement('div');
        row.draggable = true;
        row.dataset.idx = idx;
        row.className = `flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border-2 cursor-pointer text-xs font-bold transition-all ${
          isSel ? 'bg-pink-950/90 border-[#ff2a85] text-white' : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-slate-500'
        }`;

        const rootTag = RIG_ROOT_NAMES[normalizeRigRoot(shape.partGroup)] || 'TORSO';
        row.innerHTML = `
          <div class="flex items-center gap-1.5 truncate">
            <span class="cursor-grab text-slate-500">☰</span>
            <span class="px-1.5 py-0.5 rounded bg-black/60 font-mono-code text-[9px] text-cyan-300">${rootTag}</span>
            <span class="truncate char-layer-name"></span>
          </div>
          <span class="text-[10px] font-mono-code text-slate-500">Z:${idx + 1}</span>
        `;
        row.querySelector('.char-layer-name').textContent = shape.name;

        row.addEventListener('click', () => {
          EditorState.selectedCharShapeId = shape.id;
          renderCharLayerList();
          syncCharPropPanel();
        });

        row.addEventListener('dragstart', () => {
          EditorState.draggedLayerIdx = idx;
          row.classList.add('opacity-50');
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('opacity-50');
        });
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
        });
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          const fromIdx = EditorState.draggedLayerIdx;
          const toIdx = idx;
          if (fromIdx === null || fromIdx === toIdx) return;
          recordStudioHistory();
          const moved = shapes.splice(fromIdx, 1)[0];
          shapes.splice(toIdx, 0, moved);
          markActiveCharacterModified();
          EditorState.draggedLayerIdx = null;
          renderCharLayerList();
        });

        container.appendChild(row);
      });
    }

    const RIG_ROOT_NAMES = {
      head: 'HEAD',
      torso: 'TORSO',
      armL: 'LEFT ARM',
      armR: 'RIGHT ARM',
      legL: 'LEFT LEG',
      legR: 'RIGHT LEG'
    };

    function normalizeRigRoot(partGroup) {
      if (partGroup === 'legs') return 'legL';
      if (partGroup === 'micArm') return 'armL';
      if (partGroup === 'topHead') return 'head';
      if (partGroup === 'topRider') return 'torso';
      return RIG_ROOT_NAMES[partGroup] ? partGroup : 'torso';
    }

    function updateRigSelectorUI(activeRoot) {
      const normalized = normalizeRigRoot(activeRoot);
      const labelEl = document.getElementById('ch-prop-root-label');
      if (labelEl) {
        labelEl.textContent = RIG_ROOT_NAMES[normalized] || 'TORSO';
      }
      document.querySelectorAll('#ch-rig-selector-svg .rig-part-btn').forEach(groupEl => {
        const isSelected = groupEl.dataset.root === normalized;
        const rect = groupEl.querySelector('.rig-box');
        const txt = groupEl.querySelector('.rig-text');
        if (rect) {
          rect.setAttribute('fill', isSelected ? '#083344' : '#0f172a');
          rect.setAttribute('stroke', isSelected ? '#00f0ff' : '#475569');
          rect.setAttribute('stroke-width', isSelected ? '4.5' : '3');
        }
        if (txt) {
          txt.setAttribute('fill', isSelected ? '#00f0ff' : '#cbd5e1');
        }
      });
    }

    document.querySelectorAll('#ch-rig-selector-svg .rig-part-btn').forEach(groupEl => {
      groupEl.addEventListener('click', () => {
        const shape = getSelectedCharShape();
        if (!shape) return;
        const chosenRoot = groupEl.dataset.root;
        if (shape.partGroup === chosenRoot) return;
        recordStudioHistory();
        shape.partGroup = chosenRoot;
        updateRigSelectorUI(chosenRoot);
        markActiveCharacterModified();
        renderCharLayerList();
        SoundEngine.playEditorSFX('scroll');
      });
    });

    function syncCharPropPanel() {
      const shape = getSelectedCharShape();
      const emptyEl = document.getElementById('char-prop-empty');
      const formEl = document.getElementById('char-prop-form');
      if (!shape) {
        emptyEl.classList.remove('hidden');
        formEl.classList.add('hidden');
        return;
      }
      emptyEl.classList.add('hidden');
      formEl.classList.remove('hidden');

      document.getElementById('ch-prop-name').value = shape.name;
      document.getElementById('ch-prop-x').value = Math.round(shape.x);
      document.getElementById('ch-prop-y').value = Math.round(shape.y);
      document.getElementById('ch-prop-sx').value = Number((shape.scaleX || 1).toFixed(2));
      document.getElementById('ch-prop-sy').value = Number((shape.scaleY || 1).toFixed(2));
      document.getElementById('ch-prop-rot').value = Math.round(shape.rotation || 0);
      document.getElementById('ch-prop-radius').value = Math.round(shape.cornerRadius || 0);
      document.getElementById('ch-radius-wrap').classList.toggle('hidden', shape.shape !== 'square');
      const op = shape.opacity !== undefined ? shape.opacity : 1;
      document.getElementById('ch-prop-opacity').value = op;
      document.getElementById('ch-prop-opacity-val').textContent = `${Math.round(op * 100)}%`;

      updateRigSelectorUI(shape.partGroup || 'torso');

      document.getElementById('ch-prop-fill').value = shape.fillColor || '#00f0ff';
      document.getElementById('ch-prop-stroke').value = shape.strokeColor || '#0b0814';
      document.getElementById('ch-prop-has-outline').checked = shape.hasOutline !== false;
      document.getElementById('ch-prop-stroke-w').value = shape.strokeWidth || 4;
      document.getElementById('ch-prop-gradient-enabled').checked = Boolean(shape.gradientEnabled);
      document.getElementById('ch-prop-gradient-color').value = shape.gradientColor || '#ff2a85';
      document.getElementById('ch-prop-gradient-angle').value = shape.gradientAngle || 0;
      document.getElementById('ch-gradient-options').classList.toggle('hidden', !shape.gradientEnabled);
      document.getElementById('ch-prop-antialias').checked = shape.antialias !== false;
      document.getElementById('ch-prop-pose-vis').value = Array.isArray(shape.poseVisibility) ? 'custom' : (shape.poseVis || 'all');
      const visiblePoses = getCharacterPoseVisibility(shape);
      CHARACTER_POSES.forEach(({ key }) => {
        document.getElementById(`ch-pose-${key}`).checked = visiblePoses.includes(key);
      });
      document.getElementById('ch-prop-cropped').checked = Boolean(shape.cropped);
      document.getElementById('ch-crop-dir-wrap').classList.toggle('hidden', !shape.cropped);
      document.getElementById('ch-prop-crop-dir').value = shape.cropDir || 'top';
      //aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 2
    }

    document.querySelectorAll('.btn-add-char-shape').forEach(btn => {
      btn.addEventListener('click', () => {
        const shapeType = btn.dataset.charShape;
        const shapes = getActiveCharacterShapes();
        const newPart = {
          id: 'ch-part-' + Date.now() + '-' + Math.floor(Math.random() * 999),
          type: 'shape',
          shape: shapeType,
          name: `${shapeType.charAt(0).toUpperCase() + shapeType.slice(1)} Part`,
          partGroup: 'torso',
          x: 0,
          y: -20,
          scaleX: shapeType === 'line' ? 0.5 : 0.45,
          scaleY: shapeType === 'line' ? 1.0 : 0.45,
          rotation: 0,
          cornerRadius: 0,
          opacity: 1,
          fillColor: '#00f0ff',
          strokeColor: '#0b0814',
          hasOutline: true,
          strokeWidth: 4,
          gradientEnabled: false,
          gradientColor: '#ff2a85',
          gradientAngle: 0,
          antialias: true,
          cropped: false,
          cropDir: 'top',
          poseVis: 'all'
        };
        recordStudioHistory();
        shapes.push(newPart);
        EditorState.selectedCharShapeId = newPart.id;
        markActiveCharacterModified();
        renderCharLayerList();
        syncCharPropPanel();
        SoundEngine.playMenuSFX('confirm');
      });
    });

    let charPropertyEditInProgress = false;
    ['ch-prop-name', 'ch-prop-x', 'ch-prop-y', 'ch-prop-sx', 'ch-prop-sy', 'ch-prop-rot', 'ch-prop-radius', 'ch-prop-opacity', 'ch-prop-fill', 'ch-prop-stroke', 'ch-prop-has-outline', 'ch-prop-stroke-w', 'ch-prop-gradient-enabled', 'ch-prop-gradient-color', 'ch-prop-gradient-angle', 'ch-prop-antialias', 'ch-prop-cropped', 'ch-prop-crop-dir'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const shape = getSelectedCharShape();
        if (!shape) return;
        if (!charPropertyEditInProgress) {
          recordStudioHistory();
          charPropertyEditInProgress = true;
        }
        shape.name = document.getElementById('ch-prop-name').value || shape.name;
        shape.x = parseFloat(document.getElementById('ch-prop-x').value) || 0;
        shape.y = parseFloat(document.getElementById('ch-prop-y').value) || 0;
        shape.scaleX = parseFloat(document.getElementById('ch-prop-sx').value) || 0.1;
        shape.scaleY = parseFloat(document.getElementById('ch-prop-sy').value) || 0.1;
        shape.rotation = parseFloat(document.getElementById('ch-prop-rot').value) || 0;
        shape.cornerRadius = Math.max(0, parseFloat(document.getElementById('ch-prop-radius').value) || 0);
        shape.opacity = parseFloat(document.getElementById('ch-prop-opacity').value);
        document.getElementById('ch-prop-opacity-val').textContent = `${Math.round(shape.opacity * 100)}%`;

        shape.fillColor = document.getElementById('ch-prop-fill').value;
        shape.strokeColor = document.getElementById('ch-prop-stroke').value;
        shape.hasOutline = document.getElementById('ch-prop-has-outline').checked;
        shape.strokeWidth = parseInt(document.getElementById('ch-prop-stroke-w').value, 10) || 4;
        shape.gradientEnabled = document.getElementById('ch-prop-gradient-enabled').checked;
        shape.gradientColor = document.getElementById('ch-prop-gradient-color').value;
        shape.gradientAngle = Math.max(0, Math.min(359, Number(document.getElementById('ch-prop-gradient-angle').value) || 0));
        shape.antialias = document.getElementById('ch-prop-antialias').checked;
        document.getElementById('ch-gradient-options').classList.toggle('hidden', !shape.gradientEnabled);
        shape.cropped = document.getElementById('ch-prop-cropped').checked;
        shape.cropDir = document.getElementById('ch-prop-crop-dir').value;
        document.getElementById('ch-crop-dir-wrap').classList.toggle('hidden', !shape.cropped);

        markActiveCharacterModified();
        renderCharLayerList();
      });
      el.addEventListener('change', () => { charPropertyEditInProgress = false; });
      el.addEventListener('blur', () => { charPropertyEditInProgress = false; });
    });

    document.getElementById('ch-prop-pose-vis').addEventListener('change', e => {
      const shape = getSelectedCharShape();
      if (!shape || e.target.value === 'custom') return;
      recordStudioHistory();
      shape.poseVis = e.target.value;
      shape.poseVisibility = [...(LEGACY_POSE_VISIBILITY[e.target.value] || LEGACY_POSE_VISIBILITY.all)];
      syncCharPropPanel();
      markActiveCharacterModified();
    });

    CHARACTER_POSES.forEach(({ key }) => {
      document.getElementById(`ch-pose-${key}`).addEventListener('change', () => {
        const shape = getSelectedCharShape();
        if (!shape) return;
        recordStudioHistory();
        shape.poseVisibility = CHARACTER_POSES
          .filter(pose => document.getElementById(`ch-pose-${pose.key}`).checked)
          .map(pose => pose.key);
        document.getElementById('ch-prop-pose-vis').value = 'custom';
        markActiveCharacterModified();
      });
    });

    document.getElementById('btn-ch-duplicate').addEventListener('click', () => {
      const shape = getSelectedCharShape();
      if (!shape) return;
      const copy = JSON.parse(JSON.stringify(shape));
      copy.id = 'ch-part-' + Date.now();
      copy.name = shape.name + ' Copy';
      copy.x += 12;
      copy.y += 12;
      recordStudioHistory();
      getActiveCharacterShapes().push(copy);
      EditorState.selectedCharShapeId = copy.id;
      markActiveCharacterModified();
      renderCharLayerList();
      syncCharPropPanel();
    });

    document.getElementById('btn-ch-delete').addEventListener('click', () => {
      const shape = getSelectedCharShape();
      if (!shape) return;
      const shapes = getActiveCharacterShapes();
      const idx = shapes.indexOf(shape);
      recordStudioHistory();
      if (idx !== -1) shapes.splice(idx, 1);
      EditorState.selectedCharShapeId = shapes.length > 0 ? shapes[shapes.length - 1].id : null;
      markActiveCharacterModified();
      renderCharLayerList();
      syncCharPropPanel();
    });

    document.getElementById('btn-char-reset').addEventListener('click', () => {
      ensureSongCharactersInitialized();
      recordStudioHistory();
      const target = EditorState.selectedCharTarget;
      const preset = target === 'player' ? 'bf' : (isSkidAndPumpSong(AppState.activeSong) ? 'spooky' : 'dad');
      const parts = createDefaultCharacterParts(preset, AppState.activeSong);
      setCharTargetParts(target, parts, preset);
      delete AppState.activeSong.customCharacters.spriteSheets[target];
      if (target === 'player') AppState.activeSong.customCharacters.playerModified = false;
      else if (target === 'opponent') AppState.activeSong.customCharacters.opponentModified = false;
      else AppState.activeSong.customCharacters.linesModified = false;
      EditorState.selectedCharShapeId = parts[0].id;
      updateStudioCustomBadge();
      renderCharLayerList();
      syncCharPropPanel();
      syncSpriteSheetControls();
      showToast(`Reset ${target} to default character!`, '#26ff6b');
    });

    function validateCharacterImport(data) {
      const hasSpriteSheet = data && typeof data === 'object' && data.spriteSheet !== undefined;
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
          data.version !== 1 || !Array.isArray(data.parts) ||
          (!hasSpriteSheet && data.parts.length === 0)) {
        throw new Error('Expected character JSON version 1 with at least one part or a spriteSheet.');
      }
      if (data.characterName !== undefined && typeof data.characterName !== 'string') {
        throw new Error('characterName must be text.');
      }
      if (data.sectionName !== undefined && typeof data.sectionName !== 'string') {
        throw new Error('sectionName must be text.');
      }

      const ids = new Set();
      const shapes = new Set(['circle', 'square', 'triangle', 'arc', 'star', 'line', 'polygon']);
      const partGroups = new Set(['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'legs', 'micArm', 'topRider', 'topHead']);
      const poseKeys = new Set(CHARACTER_POSES.map(pose => pose.key));
      data.parts.forEach((part, index) => {
        const invalid = message => { throw new Error(`Part ${index + 1}: ${message}`); };
        if (!part || typeof part !== 'object' || Array.isArray(part)) invalid('expected an object.');
        if (typeof part.id !== 'string' || !part.id || ids.has(part.id)) invalid('ID must be unique and nonempty.');
        ids.add(part.id);
        if (part.type !== 'shape' || !shapes.has(part.shape)) invalid('unknown shape type.');
        if (typeof part.name !== 'string') invalid('name must be text.');
        if (part.partGroup !== undefined && !partGroups.has(part.partGroup)) invalid('unknown character rig group.');
        ['x', 'y', 'scaleX', 'scaleY'].forEach(key => {
          if (!Number.isFinite(part[key])) invalid(`${key} must be a finite number.`);
        });
        if (part.scaleX <= 0 || part.scaleY <= 0 || part.scaleX > 10 || part.scaleY > 10) invalid('scale must be greater than 0 and at most 10.');
        ['rotation', 'cornerRadius', 'opacity', 'strokeWidth', 'gradientAngle'].forEach(key => {
          if (part[key] !== undefined && !Number.isFinite(part[key])) invalid(`${key} must be a finite number.`);
        });
        if ((part.cornerRadius !== undefined && (part.cornerRadius < 0 || part.cornerRadius > 50)) ||
            (part.strokeWidth !== undefined && (part.strokeWidth < 0 || part.strokeWidth > 40)) ||
            (part.opacity !== undefined && (part.opacity < 0 || part.opacity > 1)) ||
            (part.gradientAngle !== undefined && (part.gradientAngle < 0 || part.gradientAngle > 359))) {
          invalid('invalid style value.');
        }
        ['fillColor', 'strokeColor', 'gradientColor'].forEach(key => {
          if (part[key] !== undefined && (typeof part[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(part[key]))) {
            invalid(`${key} must be a hex color.`);
          }
        });
        ['hasOutline', 'cropped', 'gradientEnabled', 'antialias'].forEach(key => {
          if (part[key] !== undefined && typeof part[key] !== 'boolean') invalid(`${key} must be true or false.`);
        });
        if (part.cropDir !== undefined && !['top', 'bottom', 'left', 'right'].includes(part.cropDir)) invalid('unknown crop direction.');
        if (part.blend !== undefined && typeof part.blend !== 'string') invalid('blend must be text.');
        if (part.poseVis !== undefined && !Object.prototype.hasOwnProperty.call(LEGACY_POSE_VISIBILITY, part.poseVis)) {
          invalid('unknown legacy pose visibility.');
        }
        if (part.poseVisibility !== undefined &&
            (!Array.isArray(part.poseVisibility) || !part.poseVisibility.every(key => poseKeys.has(key)) ||
             new Set(part.poseVisibility).size !== part.poseVisibility.length)) {
          invalid('poseVisibility must contain unique known pose names.');
        }
        if (part.shape === 'polygon' && (!Array.isArray(part.points) || part.points.length < 3 ||
            !part.points.every(point => Array.isArray(point) && point.length === 2 &&
              point.every(value => Number.isFinite(value) && Math.abs(value) <= 1000)))) {
          invalid('polygon needs at least three finite coordinate pairs within ±1000.');
        }
      });
      if (data.spriteSheet !== undefined) {
        const validateSheetEntry = (sheet, labelPrefix = 'Sprite sheet') => {
          const isAtlas = Boolean(
            sheet && (
              sheet.format === 'atlas' ||
              sheet.isTextureAtlas ||
              (sheet.atlasAnimUrl && sheet.atlasMapUrl)
            )
          );
          if (isAtlas && sheet) {
            sheet.format = 'atlas';
            sheet.isTextureAtlas = true;
            if (!sheet.atlasAnimUrl && sheet.xmlUrl) sheet.atlasAnimUrl = sheet.xmlUrl;
            if (!sheet.atlasMapUrl && sheet.pngUrl) {
              sheet.atlasMapUrl = sheet.pngUrl.replace(/\.png([?#].*)?$/i, '.json$1');
            }
          }
          const hasValidPrimaryUrl = isAtlas
            ? (typeof sheet.atlasAnimUrl === 'string' && /^https?:\/\//i.test(sheet.atlasAnimUrl) &&
               typeof sheet.atlasMapUrl === 'string' && /^https?:\/\//i.test(sheet.atlasMapUrl))
            : (typeof sheet.xmlUrl === 'string' && /^https?:\/\//i.test(sheet.xmlUrl));
          if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet) ||
              !hasValidPrimaryUrl ||
              typeof sheet.pngUrl !== 'string' || !/^https?:\/\//i.test(sheet.pngUrl) ||
              !sheet.animations || typeof sheet.animations !== 'object' || Array.isArray(sheet.animations)) {
            throw new Error(isAtlas
              ? `${labelPrefix}: FlxAnimate Texture Atlas settings need HTTP(S) Animation.json, spritemap1.json, and PNG URLs.`
              : `${labelPrefix}: settings need HTTP(S) XML and PNG URLs and animation frames.`);
          }
          if (sheet.secondaryXmlUrl !== undefined && sheet.secondaryXmlUrl !== '' &&
              (typeof sheet.secondaryXmlUrl !== 'string' || !/^https?:\/\//i.test(sheet.secondaryXmlUrl))) {
            throw new Error(`${labelPrefix}: Secondary atlas URL must use HTTP or HTTPS.`);
          }
          if (sheet.flipX !== undefined && typeof sheet.flipX !== 'boolean') {
            throw new Error(`${labelPrefix}: flipX must be true or false.`);
          }
          if (sheet.usePsychOffsets !== undefined && typeof sheet.usePsychOffsets !== 'boolean') {
            throw new Error(`${labelPrefix}: usePsychOffsets must be true or false.`);
          }
          if (sheet.positionFix !== undefined && typeof sheet.positionFix !== 'boolean') {
            throw new Error(`${labelPrefix}: positionFix must be true or false.`);
          }
          if (sheet.singTime !== undefined && (!Number.isFinite(sheet.singTime) || sheet.singTime < 0)) {
            throw new Error(`${labelPrefix}: singTime must be a non-negative number.`);
          }
          if (sheet.shader !== undefined) {
            if (!sheet.shader || typeof sheet.shader !== 'object' || Array.isArray(sheet.shader)) {
              throw new Error(`${labelPrefix}: shader must be an object.`);
            }
            ['brightness', 'contrast', 'saturation', 'hue', 'blur', 'tintAlpha', 'rimIntensity', 'rimDistance', 'rimAngle'].forEach(key => {
              if (sheet.shader[key] !== undefined && !Number.isFinite(sheet.shader[key])) {
                throw new Error(`${labelPrefix}: shader.${key} must be a finite number.`);
              }
            });
            ['tintEnabled', 'rimEnabled'].forEach(key => {
              if (sheet.shader[key] !== undefined && typeof sheet.shader[key] !== 'boolean') {
                throw new Error(`${labelPrefix}: shader.${key} must be true or false.`);
              }
            });
            ['tintColor', 'rimColor'].forEach(key => {
              if (sheet.shader[key] !== undefined && typeof sheet.shader[key] !== 'string') {
                throw new Error(`${labelPrefix}: shader.${key} must be a color string.`);
              }
            });
          }
          Object.entries(sheet.animations).forEach(([name, frames]) => {
            if (!name || !Array.isArray(frames) || !frames.length) {
              throw new Error(`Sprite animation "${name}" has invalid frames.`);
            }
            const validFrames = frames.every(frame => {
              if (isAtlas) return Number.isInteger(frame) || (frame && typeof frame === 'object');
              if (!frame || typeof frame !== 'object') return false;
              return ['x', 'y', 'width', 'height'].every(key => Number.isFinite(frame[key])) &&
                frame.width > 0 && frame.height > 0;
            });
            if (!validFrames) {
              throw new Error(`Sprite animation "${name}" has invalid frames.`);
            }
          });
          if (sheet.atlasFrames !== undefined &&
              (!Array.isArray(sheet.atlasFrames) ||
               !sheet.atlasFrames.every(frame => frame && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(frame[key])) &&
                 frame.width > 0 && frame.height > 0 &&
                 (frame.name === undefined || typeof frame.name === 'string')))) {
            throw new Error(`${labelPrefix}: atlas frames are invalid.`);
          }
          if (sheet.animationPrefixes !== undefined) {
            if (!sheet.animationPrefixes || typeof sheet.animationPrefixes !== 'object' || Array.isArray(sheet.animationPrefixes)) {
              throw new Error(`${labelPrefix}: animation prefixes are invalid.`);
            }
            Object.entries(sheet.animationPrefixes).forEach(([name, prefix]) => {
              if (!Object.prototype.hasOwnProperty.call(sheet.animations, name) || typeof prefix !== 'string') {
                throw new Error(`Sprite animation "${name}" has an invalid prefix.`);
              }
            });
          }
          if (sheet.animationSettings !== undefined) {
            if (!sheet.animationSettings || typeof sheet.animationSettings !== 'object' || Array.isArray(sheet.animationSettings)) {
              throw new Error(`${labelPrefix}: animation settings are invalid.`);
            }
            Object.entries(sheet.animationSettings).forEach(([name, settings]) => {
              if (!Object.prototype.hasOwnProperty.call(sheet.animations, name) || !settings ||
                  typeof settings !== 'object' || Array.isArray(settings) ||
                  (settings.prefix !== undefined && typeof settings.prefix !== 'string') ||
                  (settings.offsetX !== undefined && !Number.isFinite(settings.offsetX)) ||
                  (settings.offsetY !== undefined && !Number.isFinite(settings.offsetY)) ||
                  (settings.fps !== undefined && (!Number.isFinite(settings.fps) || settings.fps < 1)) ||
                  (settings.looped !== undefined && typeof settings.looped !== 'boolean') ||
                  (settings.indices !== undefined && (!Array.isArray(settings.indices) || !settings.indices.every(Number.isInteger)))) {
                throw new Error(`Sprite animation "${name}" has invalid settings.`);
              }
            });
          }
        };

        validateSheetEntry(data.spriteSheet);
        if (data.spriteSheet.coverSheet !== undefined && data.spriteSheet.coverSheet !== null) {
          validateSheetEntry(data.spriteSheet.coverSheet, 'Cover character sheet');
          if (Array.isArray(data.spriteSheet.coverSheet.linkedSheets)) {
            data.spriteSheet.coverSheet.linkedSheets.forEach((linked, idx) => {
              validateSheetEntry(linked, `Cover linked sheet ${idx + 1}`);
            });
          }
        }
        if (Array.isArray(data.spriteSheet.linkedSheets)) {
          data.spriteSheet.linkedSheets.forEach((linked, idx) => {
            validateSheetEntry(linked, `Linked sheet ${idx + 1}`);
          });
        }
      }
    }

    function sanitizeSpriteSheetForExport(sheet) {
      if (!sheet || typeof sheet !== 'object') return null;
      const { _cachedAsset, _cachedAssetUrl, _baseAnimations, _fromPreset, _fromPresetJson, atlasData, linkedSheets, coverSheet, ...rest } = sheet;
      const isAtlas = Boolean(
        rest.format === 'atlas' ||
        rest.isTextureAtlas ||
        (rest.atlasAnimUrl && rest.atlasMapUrl)
      );
      const cleaned = {
        ...rest,
        ...(isAtlas ? {
          format: 'atlas',
          isTextureAtlas: true,
          atlasAnimUrl: rest.atlasAnimUrl || rest.xmlUrl || '',
          atlasMapUrl: rest.atlasMapUrl || (rest.pngUrl ? rest.pngUrl.replace(/\.png([?#].*)?$/i, '.json$1') : ''),
          // Store lightweight frame placeholders for JSON portability; full atlasData rebuilds on import
          animations: Object.fromEntries(
            Object.entries(rest.animations || {}).map(([animName, frames]) => [
              animName,
              Array.isArray(frames) ? frames.map((_, idx) => ({ frameIndex: idx })) : []
            ])
          )
        } : {})
      };
      if (Array.isArray(linkedSheets) && linkedSheets.length) {
        cleaned.linkedSheets = linkedSheets.map(ls => sanitizeSpriteSheetForExport(ls)).filter(Boolean);
      }
      if (Array.isArray(cleaned.attachments) && cleaned.attachments.length) {
        cleaned.attachments = cleaned.attachments.map(att => {
          const { _activeAnimation, _activeLooping, _revertToIdle, _startedAt, ...cleanAtt } = att;
          if (cleanAtt.format !== 'atlas') {
            delete cleanAtt.atlasAnimUrl;
            delete cleanAtt.atlasMapUrl;
            delete cleanAtt.isTextureAtlas;
          }
          return sanitizeSpriteSheetForExport(cleanAtt);
        }).filter(Boolean);
      }
      return cleaned;
    }

    async function hydrateImportedSpriteSheet(sheet) {
      if (!sheet || typeof sheet !== 'object') return;
      if (sheet.pngUrl) sheet.pngUrl = normalizeGitHubAudioUrl(sheet.pngUrl);
      if (sheet.xmlUrl) sheet.xmlUrl = normalizeGitHubAudioUrl(sheet.xmlUrl);
      if (sheet.atlasAnimUrl) sheet.atlasAnimUrl = normalizeGitHubAudioUrl(sheet.atlasAnimUrl);
      if (sheet.atlasMapUrl) sheet.atlasMapUrl = normalizeGitHubAudioUrl(sheet.atlasMapUrl);
      if (sheet.secondaryXmlUrl) sheet.secondaryXmlUrl = normalizeGitHubAudioUrl(sheet.secondaryXmlUrl);

      const isAtlas = Boolean(
        sheet.format !== 'sparrow' &&
        (
          sheet.format === 'atlas' ||
          sheet.isTextureAtlas ||
          (sheet.atlasAnimUrl && sheet.atlasMapUrl) ||
          /Animation\.json(?:[?#]|$)/i.test(sheet.xmlUrl || '')
        )
      );

      if (isAtlas) {
        sheet.format = 'atlas';
        sheet.isTextureAtlas = true;
        const animUrl = sheet.atlasAnimUrl || sheet.xmlUrl || '';
        const mapUrl = sheet.atlasMapUrl || (sheet.pngUrl ? sheet.pngUrl.replace(/\.png([?#].*)?$/i, '.json$1') : '');
        if (!animUrl || !mapUrl) return;
        const [animRes, mapRes] = await Promise.all([
          fetch(animUrl),
          fetch(mapUrl)
        ]);
        if (!animRes.ok) throw new Error(`Could not load Animation.json (${animRes.status}) from ${animUrl}.`);
        if (!mapRes.ok) throw new Error(`Could not load spritemap1.json (${mapRes.status}) from ${mapUrl}.`);
        const animText = (await animRes.text()).replace(/^\uFEFF/, '').trim();
        const mapText = (await mapRes.text()).replace(/^\uFEFF/, '').trim();
        if (animText.startsWith('<')) throw new Error(`Animation.json returned HTML instead of JSON (${animUrl}).`);
        if (mapText.startsWith('<')) throw new Error(`spritemap1.json returned HTML instead of JSON (${mapUrl}).`);
        const animJson = JSON.parse(animText);
        const mapJson = JSON.parse(mapText);
        const parsedAtlas = parseAnimateTextureAtlas(animJson, mapJson, sheet.pngUrl);
        sheet.atlasAnimUrl = animUrl;
        sheet.atlasMapUrl = mapUrl;
        sheet.atlasData = parsedAtlas.atlasData;

        const savedAnimKeys = Object.keys(sheet.animations || {});
        if (savedAnimKeys.length) {
          savedAnimKeys.forEach(animName => {
            const prefix = (sheet.animationSettings && sheet.animationSettings[animName]?.prefix) ||
              (sheet.animationPrefixes && sheet.animationPrefixes[animName]) ||
              animName;
            if (parsedAtlas.animations[animName]) {
              sheet.animations[animName] = parsedAtlas.animations[animName];
            } else if (parsedAtlas.animations[prefix]) {
              sheet.animations[animName] = parsedAtlas.animations[prefix];
            }
          });
        } else {
          sheet.animations = parsedAtlas.animations;
        }
      }
      if (sheet.animations && sheet.animationSettings) {
        if (!sheet._baseAnimations) sheet._baseAnimations = {};
        const atlasFrames = getSpriteSheetAtlasFrames(sheet);
        const atlasLabelMap = sheet.isTextureAtlas && sheet.atlasData ? getAtlasLabelFramesMap(sheet) : {};
        Object.keys(sheet.animations).forEach(animName => {
          const settings = sheet.animationSettings[animName];
          const prefix = (settings && settings.prefix) || (sheet.animationPrefixes && sheet.animationPrefixes[animName]) || animName;
          if (!Array.isArray(sheet._baseAnimations[animName]) || !sheet._baseAnimations[animName].length) {
            const fullFromXml = atlasFrames.length ? matchFramesByExactPrefix(atlasFrames, prefix) : [];
            const fullFromAtlas = atlasLabelMap[prefix] || atlasLabelMap[animName] || [];
            if (fullFromXml.length) sheet._baseAnimations[animName] = fullFromXml;
            else if (fullFromAtlas.length) sheet._baseAnimations[animName] = fullFromAtlas.slice();
            else sheet._baseAnimations[animName] = Array.isArray(sheet.animations[animName]) ? sheet.animations[animName].slice() : [];
          }
          if (Array.isArray(settings?.indices)) {
            applySpriteAnimationFrameIndices(sheet, animName);
          }
        });
      }
      if (sheet.pngUrl) {
        const asset = getImageAsset(sheet.pngUrl);
        if (asset && !asset.loaded && !asset.failed) {
          await new Promise(resolve => {
            asset.image.addEventListener('load', resolve, { once: true });
            asset.image.addEventListener('error', resolve, { once: true });
          });
        }
      }
      if (Array.isArray(sheet.linkedSheets)) {
        for (const linked of sheet.linkedSheets) {
          await hydrateImportedSpriteSheet(linked);
        }
      }
      if (Array.isArray(sheet.attachments)) {
        for (const att of sheet.attachments) {
          await hydrateImportedSpriteSheet(att);
          att._startedAt = performance.now() / 1000;
        }
      }
    }

    document.getElementById('btn-char-export').addEventListener('click', () => {
      const target = EditorState.selectedCharTarget;
      const baseTarget = String(target || 'opponent').startsWith('cov-') ? String(target).slice(4) : target;
      try {
        const isCoverTarget = String(target || '').startsWith('cov-');
        const mainSheet = getCharacterSpriteSheet(AppState.activeSong, baseTarget);
        const covSheet = getCharacterSpriteSheet(AppState.activeSong, `cov-${baseTarget}`);
        const cleanMainSheet = sanitizeSpriteSheetForExport(mainSheet);
        const cleanCovSheet = sanitizeSpriteSheetForExport(covSheet);
        const exportedSpriteSheet = cleanMainSheet || cleanCovSheet
          ? {
              ...(cleanMainSheet || { format: 'sparrow', pngUrl: '', xmlUrl: '', animations: {} }),
              ...(cleanCovSheet ? { coverSheet: cleanCovSheet } : {})
            }
          : null;

        const meta = AppState.activeSong?.customCharacters?.meta?.[baseTarget] ||
          AppState.activeSong?.customCharacters?.meta?.[target] || {};
        const charName = (meta.characterName || mainSheet?.characterName || covSheet?.characterName || '').trim();
        const secName = (meta.sectionName || mainSheet?.sectionName || covSheet?.sectionName || '').trim();
        const characterJson = {
          version: 1,
          ...(charName ? { characterName: charName } : {}),
          ...(secName ? { sectionName: secName } : {}),
          parts: exportedSpriteSheet ? [] : getCharTargetParts(baseTarget),
          icon: getHealthIcon(AppState.activeSong, baseTarget),
          ...(exportedSpriteSheet ? { spriteSheet: exportedSpriteSheet } : {})
        };
        const blob = new Blob([JSON.stringify(characterJson, null, 2)], {
          type: 'application/json'
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${AppState.activeSong.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${target}_character.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(
          cleanSpriteSheet
            ? (cleanSpriteSheet.format === 'atlas' ? 'Downloaded Texture Atlas character JSON!' : 'Downloaded XML+PNG character JSON!')
            : 'Downloaded character JSON!',
          '#00f0ff'
        );
      } catch (e) {
        console.warn('Could not export character:', e);
        showToast('Could not export character JSON.', '#ff3355');
      }
    });

    const characterImportInput = document.getElementById('input-char-import');
    document.getElementById('btn-char-import').addEventListener('click', () => characterImportInput.click());
    characterImportInput.addEventListener('change', async () => {
      const file = characterImportInput.files[0];
      if (!file) return;
      const song = AppState.activeSong;
      const target = EditorState.selectedCharTarget;
      try {
        const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        validateCharacterImport(data);
        const importedIcon = data.icon === undefined
          ? null : normalizeCharacterIcons({ [target]: data.icon })[target];
        if (data.icon !== undefined && !importedIcon) {
          throw new Error('Character icon is invalid.');
        }
        if (AppState.activeSong !== song || EditorState.selectedCharTarget !== target) {
          throw new Error('The active song or selected character changed while reading the file.');
        }
        recordStudioHistory();
        ensureSongCharactersInitialized();
        setCharTargetParts(target, Array.isArray(data.parts) ? data.parts : [], 'custom');
        if (!song.customCharacters.spriteSheets) song.customCharacters.spriteSheets = {};
        if (data.spriteSheet) {
          const embeddedCover = data.spriteSheet.coverSheet && typeof data.spriteSheet.coverSheet === 'object'
            ? data.spriteSheet.coverSheet
            : null;
          delete data.spriteSheet.coverSheet;
          await hydrateImportedSpriteSheet(data.spriteSheet);
          song.customCharacters.spriteSheets[target] = data.spriteSheet;

          const baseTarget = String(target).startsWith('cov-') ? String(target).slice(4) : target;
          if (!String(target).startsWith('cov-')) {
            if (embeddedCover) {
              await hydrateImportedSpriteSheet(embeddedCover);
              song.customCharacters.spriteSheets[`cov-${baseTarget}`] = embeddedCover;
            } else {
              delete song.customCharacters.spriteSheets[`cov-${baseTarget}`];
            }
          }
        } else {
          delete song.customCharacters.spriteSheets[target];
        }
        const importedCharName = typeof data.characterName === 'string'
          ? data.characterName
          : (typeof data.spriteSheet?.characterName === 'string' ? data.spriteSheet.characterName : '');
        const importedSecName = typeof data.sectionName === 'string'
          ? data.sectionName
          : (typeof data.spriteSheet?.sectionName === 'string' ? data.spriteSheet.sectionName : '');
        const meta = getCharMetaBucket(song, target);
        if (importedCharName.trim()) meta.characterName = importedCharName.trim();
        else delete meta.characterName;
        if (importedSecName.trim()) meta.sectionName = importedSecName.trim();
        else delete meta.sectionName;

        if (importedIcon) setSongHealthIcon(song, target, importedIcon);
        EditorState.selectedCharShapeId = data.parts.length ? data.parts[data.parts.length - 1].id : null;
        updateStudioCustomBadge();
        syncCharOrganizationControls();
        syncSpriteSheetControls();
        fitEditorViewToStageCamera('char');
        renderCharLayerList();
        syncCharPropPanel();
        renderCharEditorCanvas();
        SoundEngine.playMenuSFX('confirm');
        showToast(
          data.spriteSheet
            ? (data.spriteSheet.format === 'atlas'
                ? 'Texture Atlas character imported! Export the chart to save it with this song.'
                : 'XML+PNG character imported! Export the chart to save it with this song.')
            : 'Character imported! Export the chart to save it with this song.',
          '#26ff6b'
        );
      } catch (e) {
        console.warn('Could not import character:', e);
        showToast(`Could not import character: ${e.message}`, '#ff3355');
      } finally {
        characterImportInput.value = '';
      }
    });

    function renderCharEditorCanvas() {
      const canvas = document.getElementById('char-editor-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;

      const { showCamFrame, scale, offsetX, offsetY, viewZoom } = getCharCanvasTransform(canvas);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);

      ctx.fillStyle = '#07050e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      ctx.save();
      ctx.translate(640, 360);
      ctx.scale(cameraZoom, cameraZoom);
      ctx.translate(-640, -360);

      const activeCharTarget = String(EditorState.selectedCharTarget || 'opponent');
      const baseCharTarget = activeCharTarget.startsWith('cov-') ? activeCharTarget.slice(4) : activeCharTarget;
      const isPlayer = baseCharTarget === 'player';
      const bfPose = isPlayer ? EditorState.charTestPose : -1;
      const cpuPose = baseCharTarget === 'opponent' ? EditorState.charTestPose : -1;

      // Render active stage with live characters
      const nowSec = performance.now() / 1000;
      charPreviewRig = getCharacterRigTransform(EditorState.charTestPose, nowSec, AppState.activeSong.bpm || 120);
      const linePoses = {};
      const spriteSheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      if (spriteSheet) {
        const mergedAnimations = getMergedSheetAnimations(spriteSheet);
        const animation = mergedAnimations[activeSpriteAnimation]
          ? activeSpriteAnimation : spriteSheet.previewAnimation;
        linePoses[EditorState.selectedCharTarget] = {
          pose: EditorState.charTestPose,
          animation,
          startedAt: activeSpriteAnimationStartedAt
        };
      } else if (EditorState.selectedCharTarget !== 'opponent' && EditorState.selectedCharTarget !== 'player') {
        linePoses[EditorState.selectedCharTarget] = { pose: EditorState.charTestPose };
      }
      const camBox = showCamFrame
        ? stepEditorCameraBox('char', getSelectedCharCameraTarget(AppState.activeSong).x, getSelectedCharCameraTarget(AppState.activeSong).y, AppState.activeSong)
        : null;
      const camOffset = getEditorCameraOffset('char', canvas, camBox);
      window._editorCamOffset = camOffset;
      renderSongStage(ctx, 1280, 720, AppState.activeSong, bfPose, cpuPose, nowSec, linePoses);
      window._editorCamOffset = null;

      const ghostFrames = spriteSheet && getMergedSheetAnimations(spriteSheet)[ghostSpriteAnimation];
      const character = getCharacterStageTransform(EditorState.selectedCharTarget);
      const charScroll = character ? getItemScrollOffset(character, camOffset.x, camOffset.y) : { dx: 0, dy: 0 };
      if (ghostFrames && ghostFrames.length && character) {
        drawSpriteSheetCharacter(
          ctx, spriteSheet, character.x + charScroll.dx, character.y + charScroll.dy, -1,
          character.scaleX || 1, character.scaleY || 1, 0.28, nowSec,
          { animation: ghostSpriteAnimation, startedAt: nowSec, frameIndex: 0 },
          isPlayer,
          false
        );
      }

      // Highlight selected character part
      const selPart = getSelectedCharShape();
      if (selPart && character) {
        const b = getCharPartBoundsInStage(selPart, character, charPreviewRig);
        ctx.save();
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 2.5 / (cameraZoom * viewZoom);
        ctx.setLineDash([6 / (cameraZoom * viewZoom), 4 / (cameraZoom * viewZoom)]);
        ctx.strokeRect(b.cx + charScroll.dx - b.halfW, b.cy + charScroll.dy - b.halfH, b.halfW * 2, b.halfH * 2);
        ctx.restore();
      }

      ctx.restore();

      if (showCamFrame && camBox) {
        drawGameplayCameraBox(ctx, canvas, scale, offsetX, offsetY, viewZoom, cameraZoom, camBox.boxX, camBox.boxY, camBox.boxW, camBox.boxH);
        if (camBox.moving && typeof requestAnimationFrame === 'function') {
          if (!editorCamPreview.charRafId) {
            editorCamPreview.charRafId = requestAnimationFrame(() => {
              editorCamPreview.charRafId = 0;
              renderCharEditorCanvas();
            });
          }
        } else {
          editorCamPreview.charLastTs = 0;
        }
      }

      ctx.restore();
    }

    const charCanvasEl = document.getElementById('char-editor-canvas');
    attachEditorViewportInteractions('char', charCanvasEl);

    function getCharCanvasLogicalCoords(e) {
      const rect = charCanvasEl.getBoundingClientRect();
      const { scale, offsetX, offsetY } = getCharCanvasTransform(charCanvasEl);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);
      const px = ((e.clientX - rect.left) * charCanvasEl.width / rect.width - offsetX) / scale;
      const py = ((e.clientY - rect.top) * charCanvasEl.height / rect.height - offsetY) / scale;
      return {
        lx: 640 + (px - 640) / cameraZoom,
        ly: 360 + (py - 360) / cameraZoom
      };
    }

    charCanvasEl.addEventListener('mousedown', (e) => {
      if (shouldPanOnMouseDown(e)) {
        e.preventDefault();
        startEditorCanvasPan('char', charCanvasEl, e);
        return;
      }
      if (e.button !== 0) return;

      const { lx, ly } = getCharCanvasLogicalCoords(e);
      const cameraZoom = getStageCameraZoom(AppState.activeSong);
      const character = getCharacterStageTransform(EditorState.selectedCharTarget);
      const spriteSheet = getCharacterSpriteSheet(AppState.activeSong, EditorState.selectedCharTarget);
      let hitShape = false;
      if (character && charPreviewRig && !spriteSheet) {
        const viewZoom = getEditorViewportState('char').zoom;
        const showCharCam = Boolean(document.getElementById('chk-char-cam-frame')?.checked);
        const charCamBox = showCharCam ? { cx: editorCamPreview.charX, cy: editorCamPreview.charY } : null;
        const camOffset = getEditorCameraOffset('char', charCanvasEl, charCamBox);
        const charScroll = getItemScrollOffset(character, camOffset.x, camOffset.y);
        const shapes = getActiveCharacterShapes();
        for (let i = shapes.length - 1; i >= 0; i--) {
          const s = shapes[i];
          if (!isCharacterPartVisible(s, EditorState.charTestPose)) continue;
          const b = getCharPartBoundsInStage(s, character, charPreviewRig);
          const pad = 8 / (cameraZoom * viewZoom);
          if (Math.abs(lx - (b.cx + charScroll.dx)) <= b.halfW + pad && Math.abs(ly - (b.cy + charScroll.dy)) <= b.halfH + pad) {
            hitShape = true;
            const point = new DOMPoint(lx - charScroll.dx, ly - charScroll.dy).matrixTransform(getCharacterPartMatrix(s, character, charPreviewRig).inverse());
            charDragSnapshot = createStudioSnapshot();
            EditorState.selectedCharShapeId = s.id;
            EditorState.draggingItem = s;
            EditorState.dragOffsetX = point.x - s.x;
            EditorState.dragOffsetY = point.y - s.y;
            renderCharLayerList();
            syncCharPropPanel();
            break;
          }
        }
      }
      if (!hitShape) startEditorCanvasPan('char', charCanvasEl, e);
    });

    // Chart note selection, placement, and movement.
    const editorCanvas = document.getElementById('editor-canvas');
    function getEditorCanvasPoint(event) {
      const rect = editorCanvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function findEditorNoteAtPoint(point, song, colW, playheadY, curMs) {
      const arrowSize = Math.min(colW * 0.72, 46);
      const selected = new Set(getSelectedEditorNotes());
      let closest = null;
      let closestDistance = Infinity;
      song.notes.forEach(note => {
        const col = getChartStrumLineIndex(note, song) * 4 + note.lane;
        const noteX = (col + 0.5) * colW;
        const noteY = playheadY + (note.time - curMs) * 0.24;
        const dx = Math.abs(point.x - noteX);
        const dy = Math.abs(point.y - noteY);
        if (dx > Math.max(12, arrowSize * 0.55) || dy > arrowSize * 0.6 + 4) return;
        const distance = dx * dx + dy * dy;
        if (distance < closestDistance || (distance === closestDistance && selected.has(note))) {
          closest = note;
          closestDistance = distance;
        }
      });
      return closest;
    }

    function addEditorNoteAtPoint(point, additive = false) {
      const song = AppState.activeSong;
      const lines = getSongStrumLines(song);
      const colW = (editorCanvas.width - 56) / (lines.length * 4);
      const col = Math.floor(point.x / colW);
      if (col < 0 || col >= lines.length * 4) return false;

      const lineIndex = Math.floor(col / 4);
      const lane = col % 4;
      const line = lines[lineIndex];
      const curMs = MediaController.getCurrentTimeSec() * 1000;
      const playheadY = editorCanvas.height * 0.22;
      const rawTimeMs = curMs + (point.y - playheadY) / 0.24;
      if (rawTimeMs < 0) return false;

      const beatMs = 60000 / song.bpm;
      const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
      const stepMs = beatMs / (snapDiv / 4);
      const note = {
        time: snapEditorNoteTime(rawTimeMs, stepMs),
        lane,
        side: getNoteSide({ lineId: line.id }, song),
        sustain: 0
      };
      if (song.strumLines || (line.id !== 'opponent' && line.id !== 'player')) note.lineId = line.id;
      const noteType = document.getElementById('ed-note-type').value;
      if (noteType !== 'default') note.type = noteType;

      recordStudioHistory();
      song.notes.push(note);
      song.notes.sort((a, b) => a.time - b.time);
      EditorState.selectedStrumLineId = line.id;
      syncStrumLineControls();
      const selection = additive ? getSelectedEditorNotes() : [];
      setSelectedEditorNotes([...selection, note], note);
      document.getElementById('ed-sustain-val').textContent = '0 ms';
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('notePlace');
      return true;
    }

    function removeEditorNote(note) {
      const song = AppState.activeSong;
      recordStudioHistory();
      song.notes = song.notes.filter(entry => entry !== note);
      const selected = getSelectedEditorNotes().filter(entry => entry !== note);
      setSelectedEditorNotes(selected);
      updateEditorNoteCount();
      SoundEngine.playEditorSFX('noteDelete');
    }

    editorCanvas.addEventListener('mousedown', (e) => {
      const point = getEditorCanvasPoint(e);
      const song = AppState.activeSong;
      const lines = getSongStrumLines(song);
      const gridScrollEl = document.getElementById('editor-grid-scroll');
const visibleRight = Math.min(editorCanvas.width, (gridScrollEl?.scrollLeft || 0) + (gridScrollEl?.clientWidth || editorCanvas.width));
const eventColumnLeft = Math.max(0, visibleRight - 56);
      const colW = (editorCanvas.width - 56) / (lines.length * 4);
      const curMs = MediaController.getCurrentTimeSec() * 1000;
      const playheadY = editorCanvas.height * 0.22;
      if (e.button === 2 && point.x >= eventColumnLeft) {
        removeEditorEventAtPoint(point, song, eventColumnLeft);
        e.preventDefault();
        return;
      }
      if (e.button === 0 && point.x >= eventColumnLeft) {
        const hitEventGroup = findEditorEventGroupAtPoint(point, song, eventColumnLeft);
        if (hitEventGroup) {
          const rawExisting = typeof getSelectedEditorEvents === 'function'
            ? getSelectedEditorEvents()
            : (Array.isArray(EditorState.selectedEvents) ? EditorState.selectedEvents : (Array.isArray(EditorState.selectedEditorEvents) ? EditorState.selectedEditorEvents : []));
          const existingSelected = Array.isArray(rawExisting) ? rawExisting : [];
          const alreadyInSelection = existingSelected.some(ev =>
            hitEventGroup.events.includes(ev) || Math.abs((Number(ev?.time) || 0) - hitEventGroup.time) < 1
          );

          const isMultiMod = Boolean(e.shiftKey || e.ctrlKey || e.metaKey);
          let nextSelected;
          let toggleOffOnRelease = false;
          if (isMultiMod) {
            if (alreadyInSelection) {
              nextSelected = existingSelected.slice();
              toggleOffOnRelease = true;
            } else {
              nextSelected = Array.from(new Set([...existingSelected, ...hitEventGroup.events]));
            }
          } else if (alreadyInSelection && existingSelected.length > hitEventGroup.events.length) {
            nextSelected = existingSelected.slice();
          } else {
            nextSelected = hitEventGroup.events.slice();
          }

          setSelectedEditorEvents(nextSelected, hitEventGroup.time);
          const syncedSelection = typeof getSelectedEditorEvents === 'function'
            ? getSelectedEditorEvents()
            : nextSelected;
          const finalSelection = (Array.isArray(syncedSelection) && syncedSelection.length >= nextSelected.length)
            ? syncedSelection
            : nextSelected;

          EditorState.eventPointerState = {
            startY: point.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            anchorOriginalTime: hitEventGroup.time,
            anchorCurrentTime: hitEventGroup.time,
            hitGroupEvents: hitEventGroup.events.slice(),
            toggleOffOnRelease,
            isMultiMod,
            totalSelectedCount: finalSelection.length,
            originals: finalSelection.map(ev => ({ ev, origTime: ev.time })),
            preSnapshot: createStudioSnapshot(),
            moved: false
          };
          return;
        }
        // Dragging on empty space in the event column starts a marquee box; clicking adds a new event
        EditorState.notePointerState = {
          kind: 'pending-empty-event',
          startX: point.x,
          startY: point.y,
          startClientX: e.clientX,
          startClientY: e.clientY,
          additive: e.shiftKey
        };
        return;
      }
      const hitNote = findEditorNoteAtPoint(point, song, colW, playheadY, curMs);

      if (e.button === 2) {
        if (hitNote) removeEditorNote(hitNote);
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;

      const pointerState = {
        kind: hitNote ? 'pending-note' : 'pending-empty',
        startX: point.x,
        startY: point.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        hitNote,
        toggleOnClick: false,
        additive: e.shiftKey
      };
      if (hitNote) {
        const selected = new Set(getSelectedEditorNotes());
        const wasSelected = selected.has(hitNote);
        if (!e.shiftKey && !wasSelected) selected.clear();
        if (!wasSelected) selected.add(hitNote);
        pointerState.toggleOnClick = Boolean(e.shiftKey && wasSelected);
        EditorState.selectedStrumLineId = lines[getChartStrumLineIndex(hitNote, song)].id;
        setSelectedEditorNotes(Array.from(selected), hitNote);
        syncStrumLineControls();
      }
      EditorState.notePointerState = pointerState;
    });

    editorCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', e => {
      if (EditorState.eventPointerState) {
        const evState = EditorState.eventPointerState;
        const point = getEditorCanvasPoint(e);
        if (!evState.moved && Math.abs(e.clientY - evState.startClientY) >= 4) {
          evState.moved = true;
          closeCodenameEventPopover();
        }
        if (evState.moved) {
          const song = AppState.activeSong;
          const beatMs = 60000 / song.bpm;
          const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
          const stepMs = beatMs / (snapDiv / 4);
          const rawDeltaMs = (point.y - evState.startY) / 0.24;
          const snappedAnchor = snapEditorNoteTime(evState.anchorOriginalTime + rawDeltaMs, stepMs, e.shiftKey || e.altKey);
          const earliestOrig = Math.min(...evState.originals.map(o => o.origTime));
          const clampedDelta = Math.max(-earliestOrig, snappedAnchor - evState.anchorOriginalTime);
          const nextAnchorTime = Math.round(evState.anchorOriginalTime + clampedDelta);

          if (nextAnchorTime !== evState.anchorCurrentTime) {
            evState.originals.forEach(entry => {
              entry.ev.time = Math.max(0, Math.round(entry.origTime + clampedDelta));
            });
            if (Array.isArray(song.events)) {
              song.events.sort((a, b) => a.time - b.time);
            }
            evState.anchorCurrentTime = nextAnchorTime;
            EditorState.selectedEventTime = nextAnchorTime;
            if (typeof syncEventControls === 'function') syncEventControls();
          }
        }
        return;
      }

      const state = EditorState.notePointerState;
      if (!state) return;
      const point = getEditorCanvasPoint(e);
      const distance = Math.max(
        Math.abs(e.clientX - state.startClientX),
        Math.abs(e.clientY - state.startClientY)
      );
      if (state.kind === 'pending-empty' && distance >= 5) {
        state.kind = 'marquee';
        EditorState.noteSelectionBox = { startX: state.startX, startY: state.startY, endX: point.x, endY: point.y };
      } else if (state.kind === 'pending-note' && distance >= 5) {
        const song = AppState.activeSong;
        const originals = getSelectedEditorNotes().map(note => ({
          note,
          time: note.time,
          column: getChartStrumLineIndex(note, song) * 4 + note.lane
        }));
        if (!originals.length) return;
        state.kind = 'dragging-notes';
        state.originals = originals;
        state.anchor = originals.find(entry => entry.note === state.hitNote) || originals[0];
        recordStudioHistory();
      }

      if (state.kind === 'marquee') {
        EditorState.noteSelectionBox = { startX: state.startX, startY: state.startY, endX: point.x, endY: point.y };
      } else if (state.kind === 'dragging-notes') {
        const song = AppState.activeSong;
        const lines = getSongStrumLines(song);
        const colW = (editorCanvas.width - 56) / (lines.length * 4);
        const beatMs = 60000 / song.bpm;
        const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
        const stepMs = beatMs / (snapDiv / 4);
        const rawDeltaMs = (point.y - state.startY) / 0.24;
        const targetTime = snapEditorNoteTime(state.anchor.time + rawDeltaMs, stepMs, e.shiftKey);
        const earliest = Math.min(...state.originals.map(entry => entry.time));
        const deltaMs = Math.max(-earliest, targetTime - state.anchor.time);
        const minColumn = Math.min(...state.originals.map(entry => entry.column));
        const maxColumn = Math.max(...state.originals.map(entry => entry.column));
        let deltaColumns = Math.round((point.x - state.startX) / colW);
        deltaColumns = Math.max(-minColumn, Math.min(lines.length * 4 - 1 - maxColumn, deltaColumns));

        state.originals.forEach(entry => {
          const column = entry.column + deltaColumns;
          const line = lines[Math.floor(column / 4)];
          entry.note.time = Math.round(entry.time + deltaMs);
          entry.note.lane = column % 4;
          entry.note.side = getNoteSide({ lineId: line.id }, song);
          if (song.strumLines || (line.id !== 'opponent' && line.id !== 'player')) entry.note.lineId = line.id;
          else delete entry.note.lineId;
        });
      }
    });

    window.addEventListener('mouseup', () => {
      if (EditorState.eventPointerState) {
        const evState = EditorState.eventPointerState;
        EditorState.eventPointerState = null;
        if (evState.moved) {
          if (evState.anchorCurrentTime !== evState.anchorOriginalTime) {
            recordStudioHistory(evState.preSnapshot);
            scheduleStudioDraftSave();
            SoundEngine.playEditorSFX('notePlace');
          }
        } else if (evState.toggleOffOnRelease) {
          const curSel = typeof getSelectedEditorEvents === 'function'
            ? getSelectedEditorEvents()
            : (EditorState.selectedEvents || EditorState.selectedEditorEvents || []);
          const remaining = curSel.filter(ev => !evState.hitGroupEvents.includes(ev));
          setSelectedEditorEvents(remaining, remaining.length ? remaining[remaining.length - 1].time : null);
        } else if (evState.isMultiMod || evState.totalSelectedCount > evState.hitGroupEvents.length) {
          // Keep all multi-selected events highlighted without opening the single-event popover
          closeCodenameEventPopover();
        } else {
          openCodenameEventPopover(evState.anchorOriginalTime, evState.startClientX, evState.startClientY);
        }
        return;
      }

      const state = EditorState.notePointerState;
      if (!state) {
        removeStackedDuplicateNotes();
        return;
      }
      EditorState.notePointerState = null;

      if (state.kind === 'pending-empty-event') {
        addEditorEventAtPoint({ x: state.startX, y: state.startY });
      } else if (state.kind === 'pending-empty') {
        addEditorNoteAtPoint({ x: state.startX, y: state.startY }, state.additive);
      } else if (state.kind === 'marquee') {
        const box = EditorState.noteSelectionBox;
        const left = Math.min(box.startX, box.endX);
        const right = Math.max(box.startX, box.endX);
        const top = Math.min(box.startY, box.endY);
        const bottom = Math.max(box.startY, box.endY);
        const song = AppState.activeSong;
        const lines = getSongStrumLines(song);
        const colW = (editorCanvas.width - 56) / (lines.length * 4);
        const curMs = MediaController.getCurrentTimeSec() * 1000;
        const playheadY = editorCanvas.height * 0.22;
        const selected = state.additive ? getSelectedEditorNotes() : [];
        song.notes.forEach(note => {
          const column = getChartStrumLineIndex(note, song) * 4 + note.lane;
          const x = (column + 0.5) * colW;
          const y = playheadY + (note.time - curMs) * 0.24;
          if (x >= left && x <= right && y >= top && y <= bottom && !selected.includes(note)) selected.push(note);
        });
        const gridScrollEl = document.getElementById('editor-grid-scroll');
const visibleRight = Math.min(editorCanvas.width, (gridScrollEl?.scrollLeft || 0) + (gridScrollEl?.clientWidth || editorCanvas.width));
const eventColumnLeft = Math.max(0, visibleRight - 56);
        if (right >= eventColumnLeft) {
          const selectedEvs = (song.events || []).filter(ev => {
            const y = playheadY + (ev.time - curMs) * 0.24;
            return y >= top && y <= bottom;
          });
          if (selectedEvs.length && !selected.length) {
            EditorState.noteSelectionBox = null;
            setSelectedEditorEvents(selectedEvs, selectedEvs[0].time);
            return;
          }
        }
        EditorState.noteSelectionBox = null;
        setSelectedEditorNotes(selected, selected[selected.length - 1] || null);
      } else if (state.kind === 'pending-note' && state.toggleOnClick) {
        const selected = getSelectedEditorNotes().filter(note => note !== state.hitNote);
        setSelectedEditorNotes(selected);
      } else if (state.kind === 'dragging-notes') {
        const song = AppState.activeSong;
        song.notes.sort((a, b) => a.time - b.time);
        const anchorColumn = getChartStrumLineIndex(state.anchor.note, song);
        const line = getSongStrumLines(song)[anchorColumn];
        if (line) {
          EditorState.selectedStrumLineId = line.id;
          syncStrumLineControls();
        }
        syncSelectedNoteControls();
      }
      EditorState.noteSelectionBox = null;
      removeStackedDuplicateNotes();
    });

    window.addEventListener('blur', () => {
      EditorState.notePointerState = null;
      EditorState.noteSelectionBox = null;
      EditorState.eventPointerState = null;
      removeStackedDuplicateNotes();
    });

    // Mouse Wheel Scrub in Editor
    editorCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const current = MediaController.getCurrentTimeSec();
      const deltaSec = (e.deltaY > 0 ? 0.35 : -0.35);
      const minSec = typeof MediaController.getMinTimeSec === 'function'
        ? MediaController.getMinTimeSec()
        : -Math.max(0, Number(AppState.activeSong?.introDuration) || 0);
      const maxSec = typeof MediaController.getMaxTimeSec === 'function'
        ? MediaController.getMaxTimeSec()
        : (MediaController.getDurationSec() + Math.max(0, Number(AppState.activeSong?.endingDuration) || 0));
      const next = Math.max(minSec, Math.min(maxSec, current + deltaSec));
      if (next < current) resetEditorPreviewHitsounds();
      MediaController.seek(next);
    }, { passive: false });

    // Editor Controls & Buttons
    document.getElementById('btn-ed-playpause').addEventListener('click', () => {
      if (MediaController.isPlaying) {
        MediaController.pause();
      } else {
        MediaController.play(MediaController.getCurrentTimeSec());
      }
    });

    document.getElementById('btn-ed-stop').addEventListener('click', () => {
      MediaController.stopAll();
      const minSec = typeof MediaController.getMinTimeSec === 'function' ? MediaController.getMinTimeSec() : 0;
      MediaController.seek(minSec);
      resetEditorPreviewHitsounds(true);
    });

    document.getElementById('ed-timeline-scrubber').addEventListener('input', (e) => {
      const next = parseFloat(e.target.value);
      if (next < MediaController.getCurrentTimeSec()) resetEditorPreviewHitsounds(true);
      MediaController.seek(next);
    });

    document.getElementById('ed-song-title').addEventListener('input', (e) => {
      AppState.activeSong.title = e.target.value || 'Untitled Track';
      scheduleStudioDraftSave();
    });

    document.getElementById('ed-bpm').addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10);
      if (val >= 40 && val <= 320) {
        AppState.activeSong.bpm = val;
        scheduleStudioDraftSave();
        if (MediaController.isPlaying && MediaController.mode === 'synth') {
          SoundEngine.startSynthBacking(val, MediaController.getCurrentTimeSec());
        }
      }
    });

    function adjustSelectedSustain(deltaMs) {
      const selected = getSelectedEditorNotes();
      if (!selected.length) {
        showToast('Click a note on the grid first to adjust sustain!', '#ffe600');
        return;
      }
      recordStudioHistory();
      let changed = false;
      selected.forEach(note => {
        const sustain = Math.max(0, (note.sustain || 0) + deltaMs);
        if (sustain !== (note.sustain || 0)) changed = true;
        note.sustain = sustain;
      });
      syncSelectedNoteControls();
      if (changed) SoundEngine.playEditorSFX(deltaMs > 0 ? 'sustainAdd' : 'sustainDelete');
    }

    document.getElementById('btn-ed-sus-plus').addEventListener('click', () => adjustSelectedSustain(150));
    document.getElementById('btn-ed-sus-minus').addEventListener('click', () => adjustSelectedSustain(-150));
    document.getElementById('btn-ed-undo').addEventListener('click', performStudioUndo);
    document.getElementById('btn-ed-redo').addEventListener('click', performStudioRedo);
    document.getElementById('ed-copy-notes').addEventListener('click', () => {
      if (copySelectedNotes()) showToast(`Copied ${EditorState.clipboardNotes.length} note${EditorState.clipboardNotes.length === 1 ? '' : 's'}.`, '#00f0ff');
      else showToast('Select notes to copy first.', '#ffe600');
    });
    document.getElementById('ed-paste-notes').addEventListener('click', () => {
      if (!pasteCopiedNotes()) showToast('Copy notes before pasting.', '#ffe600');
    });
    document.getElementById('ed-duplicate-notes').addEventListener('click', () => {
      if (duplicateSelectedNotes()) showToast('Duplicated notes in place. Drag the selected copies to move them.', '#c24bff');
      else showToast('Select notes to duplicate first.', '#ffe600');
    });
    document.getElementById('ed-paste-to').addEventListener('click', () => {
      if (!pasteCopiedNotes(document.getElementById('ed-paste-to-line').value)) {
        showToast(EditorState.clipboardNotes.length ? 'Select a valid target strumline.' : 'Copy notes before pasting.', '#ffe600');
      }
    });
    document.getElementById('ed-move-to').addEventListener('click', () => {
      if (!moveSelectedNotesToStrumLine(document.getElementById('ed-move-to-line').value)) {
        showToast('Select notes and a valid target strumline first.', '#ffe600');
      }
    });

    document.getElementById('btn-ed-autochart').addEventListener('click', () => {
      recordStudioHistory();
      AppState.activeSong.notes = runAutoChartGenerator(AppState.activeSong, 'normal');
      updateEditorNoteCount();
      SoundEngine.playMenuSFX('confirm');
      showToast(`Auto-generated ${AppState.activeSong.notes.length} notes!`, '#ff2a85');
    });

    document.getElementById('btn-ed-mirror').addEventListener('click', () => {
      recordStudioHistory();
      const song = AppState.activeSong;
      const cpuNotes = song.notes.filter(note => !isPlayerNote(note, song));
      const playerLine = song.strumLines && getSongStrumLines(song).find(line => line.attachment === 'player');
      const beatMs = (60 / AppState.activeSong.bpm) * 1000;
      const offset = beatMs * 4;
      cpuNotes.forEach(n => {
        const mirrored = {
          ...n,
          time: n.time + Math.round(offset),
          side: 1,
          sustain: n.sustain || 0
        };
        if (song.strumLines && playerLine) mirrored.lineId = playerLine.id;
        else delete mirrored.lineId;
        song.notes.push(mirrored);
      });
      song.notes.sort((a, b) => a.time - b.time);
      updateEditorNoteCount();
      showToast('Mirrored Opponent notes to Player (+1 Measure)!', '#c24bff');
    });

    document.getElementById('btn-ed-swap').addEventListener('click', () => {
      recordStudioHistory();
      const song = AppState.activeSong;
      if (song.strumLines) {
        song.strumLines.forEach(line => {
          if (line.attachment === 'player') line.attachment = 'opponent';
          else if (line.attachment === 'opponent') line.attachment = 'player';
          else if (line.attachment === 'custom') line.playable = !line.playable;
        });
        song.notes.forEach(note => { note.side = getNoteSide(note, song); });
        syncStrumLineControls();
      } else {
        song.notes.forEach(note => { note.side = note.side === 1 ? 0 : 1; });
      }
      showToast('Swapped Opponent & Player sides!', '#00f0ff');
    });

    document.getElementById('btn-ed-clear').addEventListener('click', () => {
      const hadNotes = AppState.activeSong.notes.length > 0;
      recordStudioHistory();
      AppState.activeSong.notes = [];
      setSelectedEditorNotes([]);
      updateEditorNoteCount();
      if (hadNotes) SoundEngine.playEditorSFX('noteDelete');
      showToast('Cleared all notes from chart.', '#ff3355');
    });
    document.getElementById('btn-ed-remove-stacked').addEventListener('click', removeStackedNotes);

    const ALLOWED_NON_NUMERIC_DIFFS = new Set(['??']);

    function normalizeDifficultyDisplay(rawVal, fallback = 15) {
      if (typeof rawVal === 'string') {
        const trimmed = rawVal.trim();
        if (ALLOWED_NON_NUMERIC_DIFFS.has(trimmed)) return trimmed;
        if (/^\d+$/.test(trimmed)) {
          const n = Math.min(99, Math.max(0, parseInt(trimmed, 10)));
          return n < 10 ? `0${n}` : String(n);
        }
      } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        const n = Math.min(99, Math.max(0, Math.floor(rawVal)));
        return n < 10 ? `0${n}` : String(n);
      }
      const fb = typeof fallback === 'string' && ALLOWED_NON_NUMERIC_DIFFS.has(fallback)
        ? fallback
        : Math.min(99, Math.max(0, parseInt(fallback, 10) || 15));
      return typeof fb === 'string' ? fb : (fb < 10 ? `0${fb}` : String(fb));
    }

    function openMetadataModal() {
      const s = AppState.activeSong;
      document.getElementById('meta-song-name').value = s.title || '';
      document.getElementById('meta-opponent').value = s.opponent || 'Rival';
      document.getElementById('meta-bpm').value = s.bpm || 120;
      document.getElementById('meta-category').value = s.category || (s.isGithub ? 'GitHub Community' : 'Custom Mods');
      const diffInput = document.getElementById('meta-diff-num');
      diffInput.type = 'text';
      diffInput.maxLength = 2;
      diffInput.value = normalizeDifficultyDisplay(s.difficultyNum, 15);
      document.getElementById('meta-diff-name').value = s.difficultyName || 'Normal';
      const unlistedChk = document.getElementById('meta-unlisted');
      if (unlistedChk) unlistedChk.checked = Boolean(s.unlisted);
      const modal = document.getElementById('modal-ed-metadata');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      SoundEngine.playEditorSFX('scroll');
    }

    function closeMetadataModal() {
      const modal = document.getElementById('modal-ed-metadata');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    document.getElementById('btn-ed-metadata').addEventListener('click', openMetadataModal);
    document.getElementById('btn-meta-close').addEventListener('click', closeMetadataModal);
    document.getElementById('btn-meta-cancel').addEventListener('click', () => {
      SoundEngine.playMenuSFX('cancel');
      closeMetadataModal();
    });
    document.getElementById('btn-meta-save').addEventListener('click', () => {
      const rawInput = document.getElementById('meta-diff-num').value.trim();
      const isWhitelistedText = ALLOWED_NON_NUMERIC_DIFFS.has(rawInput);
      const isValidDigits = /^\d{1,2}$/.test(rawInput);
      if (!isWhitelistedText && !isValidDigits) {
        SoundEngine.playMenuSFX('cancel');
        showToast('Difficulty number must be 00–99 or "??".', '#ff3355');
        return;
      }

      recordStudioHistory();
      const s = AppState.activeSong;
      const parsedBpm = parseInt(document.getElementById('meta-bpm').value, 10);
      s.title = document.getElementById('meta-song-name').value.trim() || 'Untitled Track';
      s.opponent = document.getElementById('meta-opponent').value.trim() || 'Rival';
      s.bpm = parsedBpm >= 40 && parsedBpm <= 320 ? parsedBpm : s.bpm;
      s.category = document.getElementById('meta-category').value.trim() || 'Custom Mods';
      s.difficultyNum = isWhitelistedText ? rawInput : Math.min(99, Math.max(0, parseInt(rawInput, 10)));
      s.difficultyName = document.getElementById('meta-diff-name').value.trim() || 'Normal';
      const unlistedChk = document.getElementById('meta-unlisted');
      if (unlistedChk) s.unlisted = Boolean(unlistedChk.checked);
      const diffBadgeText = normalizeDifficultyDisplay(s.difficultyNum, 15);
      document.getElementById('ed-song-title').value = s.title;
      document.getElementById('ed-bpm').value = s.bpm;
      if (MediaController.isPlaying && MediaController.mode === 'synth') SoundEngine.startSynthBacking(s.bpm, MediaController.getCurrentTimeSec());
      updateActiveSongHeader();
      refreshMenuSongList();
      closeMetadataModal();
      SoundEngine.playMenuSFX('confirm');
      showToast(`Saved metadata (${s.category} • ${s.difficultyName} ${diffBadgeText})!`, '#26ff6b');
    });


    document.getElementById('btn-ed-playtest').addEventListener('click', () => {
      MediaController.stopAll();
      if (AppState.activeSong) ensureStageCameraPositions(AppState.activeSong);
      startGameplay();
    }); 

    document.getElementById('btn-ed-share').addEventListener('click', () => {
      MediaController.stopAll();
      switchScreen('menu');
      generateShareExportCode();
      showMenuPanel('panel-share');
    });

    document.getElementById('btn-ed-exit').addEventListener('click', () => {
      MediaController.stopAll();
      switchScreen('menu');
    });
(function initCharacterSpriteFormatToggles() {
  function setupFormatToggles() {
    const formatSelect = document.getElementById('char-sprite-format');
    const sparrowBox = document.getElementById('char-sparrow-inputs');
    const atlasBox = document.getElementById('char-atlas-inputs');

    if (formatSelect && sparrowBox && atlasBox) {
      // Ensure an "atlas" (FlxAnimate) option exists in the dropdown
      if (!Array.from(formatSelect.options).some(opt => opt.value === 'atlas')) {
        const opt = document.createElement('option');
        opt.value = 'atlas';
        opt.textContent = 'FlxAnimate Texture Atlas (Animation.json + spritemap1)';
        formatSelect.appendChild(opt);
      }

      const syncCharacterSpriteFormatInputs = () => {
        const isAtlas = formatSelect.value === 'atlas';
        sparrowBox.classList.toggle('hidden', isAtlas);
        atlasBox.classList.toggle('hidden', !isAtlas);
        sparrowBox.style.display = isAtlas ? 'none' : '';
        atlasBox.style.display = isAtlas ? '' : 'none';
      };

      formatSelect.addEventListener('change', syncCharacterSpriteFormatInputs);
      syncCharacterSpriteFormatInputs();
    }

    // Toggle for "LINKED EXTRA SHEETS / ATLASES" format dropdown
    const extraSelect = Array.from(document.querySelectorAll('select')).find((el) =>
      Array.from(el.options).some((opt) => /link sparrow xml/i.test(opt.textContent))
    );

    if (extraSelect) {
      const extraContainer = extraSelect.parentElement;
      const extraGroups = Array.from(extraContainer.children).filter(
        (el) => el.tagName === 'DIV' && el.querySelector('input[type="url"], input[type="text"]')
      );

      const syncExtraSheetFormatInputs = () => {
        const isAtlas =
          extraSelect.value === 'atlas' ||
          /atlas|3-file/i.test(extraSelect.options[extraSelect.selectedIndex]?.textContent || '');
        if (extraGroups.length >= 2) {
          extraGroups[0].classList.toggle('hidden', isAtlas);
          extraGroups[1].classList.toggle('hidden', !isAtlas);
          extraGroups[0].style.display = isAtlas ? 'none' : '';
          extraGroups[1].style.display = isAtlas ? '' : 'none';
        }
      };

      extraSelect.addEventListener('change', syncExtraSheetFormatInputs);
      syncExtraSheetFormatInputs();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupFormatToggles);
  } else {
    setupFormatToggles();
  }
})();
(function enableUniversalFlexibleColorInputs() {
  function toHex6(raw, fallback = '#ffffff') {
    if (typeof window.normalizeAnyColorToHex === 'function') {
      return window.normalizeAnyColorToHex(raw, fallback);
    }
    if (typeof raw !== 'string') return fallback;
    const s = raw.trim();
    const ox = /^0x([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
    if (ox) return '#' + (ox[1].length === 8 ? ox[1].slice(2) : ox[1]).toLowerCase();
    const hx = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
    if (hx) {
      let h = hx[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      else if (h.length === 8) h = h.slice(2);
      return '#' + h.toLowerCase();
    }
    const rgb = /^rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)/i.exec(s);
    if (rgb) {
      const b = n => Math.max(0, Math.min(255, Math.round(Number(n) || 0))).toString(16).padStart(2, '0');
      return '#' + b(rgb[1]) + b(rgb[2]) + b(rgb[3]);
    }
    return fallback;
  }

  function enhanceColorInput(colorEl) {
    if (!colorEl || colorEl.tagName !== 'INPUT' || colorEl.type !== 'color') return;
    if (colorEl.dataset.flexColorEnhanced === '1') return;
    // Skip if already wrapped by createFlexibleColorControl
    if (colorEl.nextElementSibling && colorEl.nextElementSibling.tagName === 'INPUT' && colorEl.nextElementSibling.type === 'text') {
      colorEl.dataset.flexColorEnhanced = '1';
      return;
    }
    colorEl.dataset.flexColorEnhanced = '1';

    const txt = document.createElement('input');
    txt.type = 'text';
    txt.value = (colorEl.value || '#ffffff').toUpperCase();
    txt.placeholder = '#Hex / 0xFF... / rgb()';
    txt.title = 'Paste #B09AB1, 0xFFB09AB1, or rgb(176, 154, 177)';
    txt.className = 'w-24 shrink-0 rounded border border-slate-600 bg-black px-1.5 py-0.5 font-mono text-[11px] text-white focus:border-cyan-400 focus:outline-none';

    colorEl.style.width = '32px';
    colorEl.style.minWidth = '32px';
    colorEl.style.flexShrink = '0';

    const syncFromPicker = () => {
      if (document.activeElement !== txt) {
        txt.value = (colorEl.value || '#ffffff').toUpperCase();
      }
    };
    colorEl.addEventListener('input', syncFromPicker);
    colorEl.addEventListener('change', syncFromPicker);

    const applyTextColor = (commitChange) => {
      const parsed = toHex6(txt.value, '');
      if (!parsed) return;
      if (colorEl.value.toLowerCase() !== parsed) {
        colorEl.value = parsed;
        colorEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (commitChange) {
        txt.value = parsed.toUpperCase();
        colorEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    txt.addEventListener('input', () => applyTextColor(false));
    txt.addEventListener('change', () => applyTextColor(true));
    txt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyTextColor(true);
        txt.blur();
      }
    });

    colorEl.insertAdjacentElement('afterend', txt);
  }

  function scanAllColorInputs(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('input[type="color"]').forEach(enhanceColorInput);
  }

  scanAllColorInputs();
  const obs = new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        if (node.matches && node.matches('input[type="color"]')) enhanceColorInput(node);
        else scanAllColorInputs(node);
      });
    }
  });
  obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
})();
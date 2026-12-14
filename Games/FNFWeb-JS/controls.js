    // =========================================================================
    // 10. GLOBAL KEYBOARD CONTROLS (MENUS, GAMEPLAY & CHART EDITOR)
    // =========================================================================
    const heldLaneKeys = new Set();
    function getLaneFromKey(code) {
      return AppState.options.keybinds.lanes.findIndex(keys => keys.includes(code));
    }

    window.addEventListener('keydown', (e) => {
      if (listeningBind) {
        e.preventDefault();
        if (e.code === 'Escape') {
          listeningBind = null;
          document.getElementById('bind-prompt').textContent = 'Keybinding cancelled.';
          syncOptionsUI();
          return;
        }
        const bindings = AppState.options.keybinds;
        const reserved = ['Enter', 'NumpadEnter', 'Digit7', 'Escape', 'Tab', 'Space'].includes(e.code) ||
          /^(Shift|Control|Alt|Meta)/.test(e.code) || e.ctrlKey || e.metaKey || e.altKey;
        const occupied = bindings.lanes.some((keys, lane) => keys.includes(e.code) && (listeningBind.type !== 'lane' || lane !== listeningBind.lane)) ||
          (listeningBind.type !== 'volDown' && bindings.volDown === e.code) ||
          (listeningBind.type !== 'volUp' && bindings.volUp === e.code);
        if (reserved || occupied) {
          document.getElementById('bind-prompt').textContent = 'That key is reserved or already in use. Choose another key.';
          return;
        }
        if (listeningBind.type === 'lane') {
          const lane = listeningBind.lane;
          const secondary = bindings.lanes[lane][1];
          bindings.lanes[lane] = secondary && secondary !== e.code ? [e.code, secondary] : [e.code];
          AppState.options.keyPreset = 'custom';
        } else {
          bindings[listeningBind.type] = e.code;
        }
        listeningBind = null;
        document.getElementById('bind-prompt').textContent = 'Keybind updated.';
        saveOptions();
        syncOptionsUI();
        return;
      }
      if (AppState.screen === 'editor' && (e.ctrlKey || e.metaKey) &&
          ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'y' || e.shiftKey) performStudioRedo();
        else performStudioUndo();
        return;
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        return;
      }

      if (AppState.screen === 'editor' && EditorState.activeTab === 'chart') {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
          if (copySelectedNotes() || copySelectedEvents()) e.preventDefault();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
          e.preventDefault();
          if ((EditorState.selectedEvents.size > 0 || activeEventEditTime !== null || !EditorState.clipboardNotes.length) && EditorState.clipboardEvents.length) {
            pasteCopiedEvents();
          } else if (!pasteCopiedNotes()) {
            pasteCopiedEvents();
          }
          return;
        }
        if (!e.repeat && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault();
          if (!deleteSelectedNotes()) deleteSelectedEvents();
          return;
        }
      }

      const bindings = AppState.options.keybinds;
      if (!e.ctrlKey && !e.metaKey && !e.altKey &&
          (e.code === bindings.volDown || e.code === bindings.volUp ||
           (e.code === 'NumpadSubtract' && getLaneFromKey(e.code) === -1) ||
           (e.code === 'NumpadAdd' && getLaneFromKey(e.code) === -1))) {
        e.preventDefault();
        const down = e.code === bindings.volDown || (e.code === 'NumpadSubtract' && e.code !== bindings.volUp);
        setMasterVolume(AppState.options.volume + (down ? -0.1 : 0.1), true);
        return;
      }

      if (AppState.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        SoundEngine.playMenuSFX('confirm');
        switchScreen('menu');
        return;
      }

      if (AppState.screen === 'game') {
        if (e.key === '7') {
          GameState.running = false;
          MediaController.stopAll();
          switchScreen('editor');
          return;
        }
        if (e.key === 'Escape' || e.key === 'Enter') {
          if (GameState.paused) resumeGameplay();
          else pauseGameplay();
          return;
        }
        if (!e.repeat) {
          const lane = getLaneFromKey(e.code);
          if (lane !== -1) {
            e.preventDefault();
            heldLaneKeys.add(e.code);
            handleLanePress(lane);
          }
        }
      } else if (AppState.screen === 'editor') {
        if (EditorState.activeTab !== 'chart') return;
        if (e.key === ' ') {
          e.preventDefault();
          if (MediaController.isPlaying) MediaController.pause();
          else MediaController.play(MediaController.getCurrentTimeSec());
        } else if (e.key.toLowerCase() === 'e') {
          adjustSelectedSustain(150);
        } else if (e.key.toLowerCase() === 'q') {
          adjustSelectedSustain(-150);
        } else if (!e.repeat && ['1', '2', '3', '4', '5', '6', '7', '8'].includes(e.key)) {
          // Live-tap & hold note placement while playing!
          const col = parseInt(e.key, 10) - 1;
          if (!EditorState.liveHoldNotes[col]) {
            const lane = col % 4;
            const line = getSelectedStrumLine();
            const side = getNoteSide({ lineId: line.id }, AppState.activeSong);
            const curMs = MediaController.getCurrentTimeSec() * 1000;
            const beatMs = (60 / AppState.activeSong.bpm) * 1000;
            const snapDiv = parseInt(document.getElementById('ed-snap').value, 10) || 16;
            const stepMs = beatMs / (snapDiv / 4);
            const snapped = Math.round(curMs / stepMs) * stepMs;
            recordStudioHistory();
            const liveNote = { time: Math.round(snapped), lane, side, sustain: 0 };
            if (AppState.activeSong.strumLines || (line.id !== 'opponent' && line.id !== 'player')) liveNote.lineId = line.id;
            if (document.getElementById('ed-note-type').value === 'no-animation') liveNote.type = 'no-animation';
            AppState.activeSong.notes.push(liveNote);
            AppState.activeSong.notes.sort((a, b) => a.time - b.time);
            EditorState.liveHoldNotes[col] = liveNote;
            EditorState.selectedNotes = new Set([liveNote]);
            EditorState.selectedNote = liveNote;
            document.getElementById('ed-sustain-val').textContent = '0 ms';
            updateEditorNoteCount();
            SoundEngine.playEditorSFX('notePlace');
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (AppState.screen === 'game') {
        const lane = getLaneFromKey(e.code);
        if (lane !== -1) {
          heldLaneKeys.delete(e.code);
          if (!AppState.options.keybinds.lanes[lane].some(key => heldLaneKeys.has(key))) handleLaneRelease(lane);
        }
      } else if (AppState.screen === 'editor' && ['1', '2', '3', '4', '5', '6', '7', '8'].includes(e.key)) {
        const col = parseInt(e.key, 10) - 1;
        delete EditorState.liveHoldNotes[col];
      }
    });
    window.addEventListener('blur', () => {
      heldLaneKeys.clear();
      if (AppState.screen === 'game') {
        for (let lane = 0; lane < 4; lane++) handleLaneRelease(lane);
      }
    });


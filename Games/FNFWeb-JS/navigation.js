    // =========================================================================
    // 5. SCREEN NAVIGATION & SPLASH / TITLE ANIMATIONS
    // =========================================================================
    function switchScreen(screenName) {
      if (screenName === 'editor' && promptToRestoreStudioDraft()) return;
      const previousScreen = AppState.screen;
      if (screenName !== 'game') {
        stopGameplayVisualizer();
        if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      }
      if (screenName !== 'menu') listeningBind = null;
      AppState.screen = screenName;
      ['splash', 'title', 'menu', 'game', 'editor'].forEach(name => {
        const el = document.getElementById(`screen-${name}`);
        if (!el) return;
        if (name === screenName) {
          el.classList.remove('hidden');
          el.classList.add('flex');
        } else {
          el.classList.add('hidden');
          el.classList.remove('flex');
        }
      });

      if (screenName === 'splash' || screenName === 'title' || screenName === 'menu') {
        SoundEngine.startMenuMusic();
      } else {
        SoundEngine.stopMenuMusic();
      }

      if (screenName === 'menu') {
        if (previousScreen === 'game') syncActiveGithubSong();
        updateActiveSongHeader();
        refreshMenuSongList();
        syncOptionsUI();
        if (typeof renderLoadSongAudioTracksUI === 'function') renderLoadSongAudioTracksUI();
      } else if (screenName === 'editor') {
        if (typeof StageElementTweenController !== 'undefined') StageElementTweenController.reset();
        if (typeof StageVideoController !== 'undefined' && AppState.activeSong) {
          StageVideoController.resetForSong(AppState.activeSong);
        }
        const targetSong = AppState.activeSong;
        initEditorScreen();
        if (typeof resolveLinkedStageAndCharacters === 'function' && targetSong) {
          resolveLinkedStageAndCharacters(targetSong, true).then(() => {
            if (AppState.screen !== 'editor' || AppState.activeSong !== targetSong) return;
            if (typeof ensureSongStageInitialized === 'function') ensureSongStageInitialized();
            if (typeof ensureSongCharactersInitialized === 'function') ensureSongCharactersInitialized();
            if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
            if (typeof syncCharTargetOptions === 'function') syncCharTargetOptions();
            if (typeof syncSpriteSheetControls === 'function') syncSpriteSheetControls();
            if (typeof renderStageLayerList === 'function') renderStageLayerList();
            if (typeof syncStagePropPanel === 'function') syncStagePropPanel();
            if (typeof renderCharLayerList === 'function') renderCharLayerList();
            if (typeof syncCharPropPanel === 'function') syncCharPropPanel();
            if (typeof syncIconEditor === 'function') syncIconEditor();
            if (typeof updateStudioCustomBadge === 'function') updateStudioCustomBadge();
            if (typeof fitEditorViewToStageCamera === 'function') {
              fitEditorViewToStageCamera('stage');
              fitEditorViewToStageCamera('char');
            }
            markStudioChartSaved(targetSong);
          });
        }
      }
    }

    function unlockMenuMusic() {
      if (AppState.screen === 'splash' || AppState.screen === 'title' || AppState.screen === 'menu') SoundEngine.startMenuMusic();
    }
    window.addEventListener('pointerdown', unlockMenuMusic, true);
    window.addEventListener('keydown', unlockMenuMusic, true);

    // Splash Screen Init
    (function initSplash() {
      const vis = document.getElementById('splash-visualizer');
      const audioButton = document.getElementById('splash-enable-music');
      if (vis) {
        for (let i = 0; i < 12; i++) {
          const bar = document.createElement('div');
          bar.className = 'w-2.5 sm:w-3.5 rounded-t-lg bg-gradient-to-t from-[#ff2a85] to-[#00f0ff] transition-all duration-75';
          bar.style.height = '4px';
          vis.appendChild(bar);
        }
      }
      SoundEngine.startMenuMusic();
      const samples = new Float32Array(SoundEngine.menuMusicAnalyser ? SoundEngine.menuMusicAnalyser.fftSize : 0);
      audioButton.addEventListener('click', e => {
        e.stopPropagation();
        SoundEngine.startMenuMusic();
      });
      const barTimer = setInterval(() => {
        if (!vis || AppState.screen !== 'splash') {
          clearInterval(barTimer);
          return;
        }
        const analyser = SoundEngine.menuMusicAnalyser;
        const playing = analyser && SoundEngine.ctx.state === 'running';
        audioButton.classList.toggle('hidden', Boolean(playing));
        if (!SoundEngine.ctx) {
          audioButton.textContent = 'Music requires Web Audio support';
          audioButton.disabled = true;
        }
        if (playing) analyser.getFloatTimeDomainData(samples);
        const bars = vis.children;
        const heights = waveformBarHeights(samples, bars.length, playing ? SoundEngine.masterGain.gain.value : 0, 80);
        Array.from(bars).forEach((bar, index) => {
          bar.style.height = `${heights[index]}px`;
        });
      }, 80);
      const quote = SPLASH_QUOTES[Math.floor(Math.random() * SPLASH_QUOTES.length)];
      const l1 = document.getElementById('splash-line-1');
      const l2 = document.getElementById('splash-line-2');
      if (l1) l1.textContent = quote[0];
      if (l2) {
        l2.textContent = quote[1];
        setTimeout(() => l2.classList.remove('opacity-0'), 450);
      }

      const autoAdvanceTimer = setTimeout(() => {
        clearInterval(barTimer);
        if (AppState.screen === 'splash') switchScreen('title');
      }, 4000);
      const advanceFromSplash = () => {
        if (AppState.screen !== 'splash') return;
        clearTimeout(autoAdvanceTimer);
        clearInterval(barTimer);
        SoundEngine.playMenuSFX('confirm');
        switchScreen('title');
      };

      document.getElementById('screen-splash').addEventListener('click', advanceFromSplash);
      window.addEventListener('keydown', (e) => {
        if (AppState.screen === 'splash' && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          advanceFromSplash();
        }
      });
    })();

    document.getElementById('btn-title-start').addEventListener('click', () => {
      SoundEngine.playMenuSFX('confirm');
      switchScreen('menu');
    });

    document.getElementById('btn-back-title').addEventListener('click', () => {
      SoundEngine.playMenuSFX('cancel');
      switchScreen('title');
    });


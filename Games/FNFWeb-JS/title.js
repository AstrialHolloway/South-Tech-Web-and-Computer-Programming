    // =========================================================================
    // 11. ANIMATED TITLE SCREEN BACKGROUND & DUAL SIDE VISUALIZER
    // =========================================================================
    (function animateTitleCanvas() {
      const canvas = document.getElementById('title-bg-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      let t = 0;
      const sideBarCount = 36;
      const smoothedBars = new Float32Array(sideBarCount).fill(4);

      let smoothedSplashBars = [];

      function updateSplashVisualizer() {
        const splashContainer = document.getElementById('splash-visualizer');
        if (!splashContainer || splashContainer.offsetParent === null) return;
        const bars = splashContainer.children;
        if (!bars.length) return;

        if (smoothedSplashBars.length !== bars.length) {
          smoothedSplashBars = new Array(bars.length).fill(6);
        }

        const maxH = splashContainer.clientHeight || 80;
        const targets = getMenuVisualizerBars(bars.length, maxH);
        for (let i = 0; i < bars.length; i++) {
          // Symmetric EQ curve: punchy bass in the middle, dancing highs on the outer bars
          const centerDist = Math.abs(i - (bars.length - 1) / 2) / ((bars.length - 1) / 2);
          const freqIdx = Math.min(bars.length - 1, Math.round(centerDist * (bars.length - 1)));
          const target = targets[freqIdx];
          smoothedSplashBars[i] += (target - smoothedSplashBars[i]) * (target > smoothedSplashBars[i] ? 0.55 : 0.25);
          bars[i].style.animation = 'none';
          bars[i].style.setProperty('height', `${Math.round(smoothedSplashBars[i])}px`, 'important');
        }
      }

      function frame() {
        if (window.__betaWarningActive) {
          requestAnimationFrame(frame);
          return;
        }
        updateSplashVisualizer();

        if (AppState.screen === 'title') {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
          t += 0.025;
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const maxBarLen = Math.min(240, canvas.width * 0.22);
          const targetBars = getMenuVisualizerBars(sideBarCount, maxBarLen);
          for (let i = 0; i < sideBarCount; i++) {
            smoothedBars[i] += (targetBars[i] - smoothedBars[i]) * 0.35;
          }

          // Floating neon arrows in background (pulse slightly with bass)
          const bassBoost = Math.min(1.28, 1 + (smoothedBars[1] / Math.max(1, maxBarLen)) * 0.28);
          for (let i = 0; i < 16; i++) {
            const x = ((i * 197 + t * 40) % (canvas.width + 120)) - 60;
            const y = ((i * 131 + Math.sin(t + i) * 35) % canvas.height);
            drawArrowShape(ctx, x, y, 48 * bassBoost, i % 4, LANE_COLORS[i % 4], '#0b0814', 0.22);
          }

          // Dual Side-Screen Audio Visualizer (Left & Right edges extending inward)
          const vPadding = canvas.height * 0.08;
          const usableHeight = canvas.height - vPadding * 2;
          const slotH = usableHeight / sideBarCount;
          const barThick = Math.max(4, slotH * 0.62);

          ctx.save();
          for (let i = 0; i < sideBarCount; i++) {
            // Mirror bass in the center and highs toward top/bottom edges
            const distFromCenter = Math.abs(i - (sideBarCount - 1) / 2) / ((sideBarCount - 1) / 2);
            const freqIdx = Math.min(sideBarCount - 1, Math.round(distFromCenter * (sideBarCount - 1)));
            const barLen = smoothedBars[freqIdx];
            const y = vPadding + i * slotH + (slotH - barThick) / 2;
            const color = LANE_COLORS[i % 4];

            ctx.fillStyle = color;
            ctx.shadowColor = color;
            ctx.shadowBlur = 12;
            ctx.globalAlpha = 0.22 + Math.min(0.45, (barLen / Math.max(1, maxBarLen)) * 0.5);

            // Left edge bar -> extends right
            ctx.beginPath();
            ctx.roundRect(-4, y, barLen + 4, barThick, [0, barThick / 2, barThick / 2, 0]);
            ctx.fill();

            // Right edge bar -> extends left
            ctx.beginPath();
            ctx.roundRect(canvas.width - barLen, y, barLen + 4, barThick, [barThick / 2, 0, 0, barThick / 2]);
            ctx.fill();
          }
          ctx.restore();
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })();

    // =========================================================================
    // 12. BETA WARNING POPUP (Toggle isBeta to false for non-beta releases)
    // =========================================================================
    var isBeta = false;

    (function initBetaWarning() {
      if (!isBeta) return;

      const modal = document.getElementById('modal-beta-warning');
      const box = document.getElementById('beta-warning-box');
      const btnContinue = document.getElementById('btn-beta-continue');
      if (!modal || !box || !btnContinue) return;

      // Local audio file (relative to the HTML file) so it never depends on GitHub
      const warningSound = new Audio('songs/sounds/editor/warningMenu.ogg');
      warningSound.preload = 'auto';

      const playWarningSound = () => {
        try {
          warningSound.currentTime = 0;
          const p = warningSound.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
      };

      // Pause/mute any menu music already playing until the warning finishes closing
      const customAudio = document.getElementById('custom-audio-player');
      const prevVolume = customAudio ? customAudio.volume : 1;
      const wasMuted = customAudio ? customAudio.muted : false;
      const wasPaused = customAudio ? customAudio.paused : true;
      let musicFadeRaf = null;

      const silenceMenuMusic = () => {
        if (!customAudio) return;
        if (musicFadeRaf) {
          cancelAnimationFrame(musicFadeRaf);
          musicFadeRaf = null;
        }
        customAudio.pause();
        customAudio.muted = true;
        customAudio.volume = 0;
      };

      silenceMenuMusic();
      if (typeof SoundEngine !== 'undefined' && typeof SoundEngine.setMenuMusicLocked === 'function') {
        SoundEngine.setMenuMusicLocked(true);
      }

      const fadeMenuMusicIn = (durationMs = 450) => {
        if (!customAudio) return;
        if (musicFadeRaf) cancelAnimationFrame(musicFadeRaf);

        const targetVolume = wasMuted ? 0 : Math.max(0.05, prevVolume);
        customAudio.muted = wasMuted;
        customAudio.volume = 0;

        if (!wasPaused && !wasMuted) {
          const p = customAudio.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }

        const start = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - start) / durationMs);
          customAudio.volume = targetVolume * t;
          if (t < 1) {
            musicFadeRaf = requestAnimationFrame(step);
          } else {
            musicFadeRaf = null;
          }
        };
        musicFadeRaf = requestAnimationFrame(step);
      };

      silenceMenuMusic();

      // Keep splash/title screens paused & hidden behind the beta popup until dismissed
      window.__betaWarningActive = true;
      const splashScreen = document.getElementById('screen-splash');
      const titleScreen = document.getElementById('screen-title');
      if (splashScreen) {
        splashScreen.classList.add('hidden');
        splashScreen.classList.remove('flex');
      }
      if (titleScreen) {
        titleScreen.classList.add('hidden');
        titleScreen.classList.remove('flex');
      }

      // Show modal on top of everything with zoom-out animation
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      box.classList.remove('beta-popup-zoom');
      void box.offsetWidth; // trigger reflow so animation always runs
      box.classList.add('beta-popup-zoom');

      let hasPlayedEnterSound = false;
      let isClosingWarning = false;
let warningClosedAt = 0;

      // Try playing immediately on entry; if autoplay is blocked, retry once on first non-close interaction
      playWarningSound();
      warningSound.addEventListener('playing', () => {
        hasPlayedEnterSound = true;
      }, { once: true });

      const unlockSound = (e) => {
        if (isClosingWarning || hasPlayedEnterSound) return;
        if (e && e.target && e.target.closest && e.target.closest('#btn-beta-continue')) return;
        hasPlayedEnterSound = true;
        playWarningSound();
        modal.removeEventListener('pointerdown', unlockSound, true);
        window.removeEventListener('keydown', unlockSound, true);
      };
      modal.addEventListener('pointerdown', unlockSound, true);
      window.addEventListener('keydown', unlockSound, true);

      let warningDismissedAt = 0;

      // Block Enter/Space and stray clicks ONLY while the beta warning modal is actually open
      const cleanupWarningGuards = () => {
        isClosingWarning = false;
        window.removeEventListener('keydown', blockIntroKeys, true);
        window.removeEventListener('pointerdown', blockIntroPointer, true);
        window.removeEventListener('click', blockIntroPointer, true);
        modal.removeEventListener('pointerdown', unlockSound, true);
        window.removeEventListener('keydown', unlockSound, true);
      };

      const blockIntroKeys = (e) => {
        if (modal.classList.contains('hidden')) {
          cleanupWarningGuards();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if ((e.key === 'Enter' || e.key === ' ') && !isClosingWarning) {
          btnContinue.click();
        }
      };
      const blockIntroPointer = (e) => {
        if (modal.classList.contains('hidden')) {
          cleanupWarningGuards();
          return;
        }
        if (!btnContinue.contains(e.target) || isClosingWarning) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      };
      window.addEventListener('keydown', blockIntroKeys, true);
      window.addEventListener('pointerdown', blockIntroPointer, true);
      window.addEventListener('click', blockIntroPointer, true);

      btnContinue.addEventListener('pointerdown', () => {
        hasPlayedEnterSound = true;
      }, true);

      btnContinue.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isClosingWarning) return;
        isClosingWarning = true;
        btnContinue.disabled = true;

        warningDismissedAt = performance.now();
        modal.removeEventListener('pointerdown', unlockSound, true);
        window.removeEventListener('keydown', unlockSound, true);

        silenceMenuMusic();

        let finishedBackdropFade = false;
        let startedBackdropFade = false;
        let boxTimer = null;
        let backdropTimer = null;

        const finishClose = () => {
          if (finishedBackdropFade) return;
          finishedBackdropFade = true;
          clearTimeout(boxTimer);
          clearTimeout(backdropTimer);
          window.__betaWarningActive = false;

          modal.classList.add('hidden');
          modal.classList.remove('flex', 'beta-backdrop-fade-out');
          modal.style.opacity = '';
          modal.style.pointerEvents = '';
          box.classList.remove('beta-popup-close');
          cleanupWarningGuards();
          //My cat says:
          //p;llloooooooooooooooooooooooooooooooooooooooooooooooooooooooooo

          // Reset to splash screen cleanly so the intro always starts from frame 1
          AppState.screen = 'splash';
          const titleEl = document.getElementById('screen-title');
          if (titleEl) {
            titleEl.classList.add('hidden');
            titleEl.classList.remove('flex');
          }
          const splash = document.getElementById('screen-splash');
          if (splash) {
            splash.classList.remove('hidden');
            splash.classList.add('flex');
            splash.style.opacity = '1';
            splash.style.pointerEvents = 'auto';
          }
          if (typeof startTitleIntro === 'function') {
            startTitleIntro();
          } else if (typeof enterTitleIntro === 'function') {
            enterTitleIntro();
          } else if (typeof showSplashScreen === 'function') {
            showSplashScreen();
          } else if (typeof switchScreen === 'function') {
            switchScreen('splash');
          }
        };

        const startBackdropFade = () => {
          if (startedBackdropFade) return;
          startedBackdropFade = true;
          clearTimeout(boxTimer);

          modal.classList.add('beta-backdrop-fade-out');
          if (typeof SoundEngine !== 'undefined' && typeof SoundEngine.setMenuMusicLocked === 'function') {
            SoundEngine.setMenuMusicLocked(false, { fadeInMs: 450 });
          } else {
            fadeMenuMusicIn(450);
          }

          const onBackdropEnd = (ev) => {
            if (ev.target !== modal || ev.propertyName !== 'opacity') return;
            modal.removeEventListener('transitionend', onBackdropEnd);
            finishClose();
          };
          modal.addEventListener('transitionend', onBackdropEnd);
          backdropTimer = setTimeout(finishClose, 480);
        };

        box.classList.remove('beta-popup-zoom');
        void box.offsetWidth;
        box.classList.add('beta-popup-close');

        box.addEventListener('animationend', (ev) => {
          if (ev.target !== box) return;
          startBackdropFade();
        }, { once: true });

        boxTimer = setTimeout(startBackdropFade, 280);
      });
    })();

    // Fetch GitHub songs once all engine scripts are ready.
    fetchGithubSongs(false);

    // Sync title screen version badge with the most recent entry in updateLog.json
    (async function syncTitleVersion() {
      const badge = document.getElementById('title-version-badge');
      if (!badge) return;
      try {
        const res = await fetch('songs/updateLog.json', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const updates = Array.isArray(data) ? data : (Array.isArray(data.updates) ? data.updates : []);
        const latestVersion = updates[0]?.version;
        if (latestVersion) {
          badge.textContent = `WEB RHYTHM ENGINE ${latestVersion} // CUSTOM CHARTER EDITION`;
        }
      } catch (_) {}
    })();

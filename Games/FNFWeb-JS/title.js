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

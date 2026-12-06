    // =========================================================================
    // 11. ANIMATED TITLE SCREEN BACKGROUND
    // =========================================================================
    (function animateTitleCanvas() {
      const canvas = document.getElementById('title-bg-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      let t = 0;

      function frame() {
        if (AppState.screen === 'title') {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
          t += 0.025;
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          // Floating neon arrows in background
          for (let i = 0; i < 16; i++) {
            const x = ((i * 197 + t * 40) % (canvas.width + 120)) - 60;
            const y = ((i * 131 + Math.sin(t + i) * 35) % canvas.height);
            drawArrowShape(ctx, x, y, 48, i % 4, LANE_COLORS[i % 4], '#0b0814', 0.22);
          }
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })();

    // Fetch GitHub songs once all engine scripts are ready.
    fetchGithubSongs(false);

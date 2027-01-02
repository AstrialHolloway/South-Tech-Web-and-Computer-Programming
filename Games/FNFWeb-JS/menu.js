    // =========================================================================
    // 6. MAIN MENU PANELS, SONG LOADER & SHARE CODEC
    // =========================================================================
    function showMenuPanel(panelId) {
      if (panelId !== 'panel-options') listeningBind = null;
      ['panel-freeplay', 'panel-upload', 'panel-share', 'panel-options', 'panel-update-log'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (id === panelId) {
          el.classList.remove('hidden');
          el.classList.add('flex');
        } else {
          el.classList.add('hidden');
          el.classList.remove('flex');
        }
      });
    }

    document.getElementById('menu-btn-play').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      showMenuPanel('panel-freeplay');
      refreshMenuSongList();
    });
    document.getElementById('menu-btn-upload').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      showMenuPanel('panel-upload');
    });
    document.getElementById('menu-btn-editor').addEventListener('click', () => {
      SoundEngine.playMenuSFX('confirm');
      openChartEditorWithLoading(AppState.activeSong);
    });
    document.getElementById('menu-btn-share').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      generateShareExportCode();
      showMenuPanel('panel-share');
    });
    document.getElementById('menu-btn-options').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      syncOptionsUI();
      showMenuPanel('panel-options');
    });
    async function loadUpdateLog() {
      const container = document.getElementById('update-log-list');
      if (!container) return;

      container.innerHTML = `
        <div class="p-4 rounded-2xl bg-slate-900/90 border-2 border-cyan-500/40 text-xs font-mono-code text-slate-400">
          Loading update log...
        </div>`;

      try {
        const res = await fetch('songs/updateLog.json', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const updates = Array.isArray(data) ? data : (Array.isArray(data.updates) ? data.updates : []);

        if (!updates.length) {
          container.innerHTML = `
            <div class="p-4 rounded-2xl bg-slate-900/90 border-2 border-cyan-500/40 text-xs font-mono-code text-slate-400">
              No updates listed yet.
            </div>`;
          return;
        }

        const isMajorUpdate = (entry) => {
          if (!entry || typeof entry !== 'object') return false;
          if (!Object.prototype.hasOwnProperty.call(entry, 'major')) return false;
          const val = entry.major;
          if (typeof val === 'boolean') return val;
          if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
          return false;
        };

        container.innerHTML = updates.map((entry, index) => {
          const isCurrent = index === 0;
          const isMajor = isMajorUpdate(entry);
          const version = entry.version ?? 'Update';
          const date = entry.date ?? '';
          const titleText = entry.title ? escapeHtml(String(entry.title)) : '';
          const changes = Array.isArray(entry.changes)
            ? entry.changes.map(c => `<li>${escapeHtml(String(c))}</li>`).join('')
            : '';

          const cardClasses = isMajor
            ? 'p-4 rounded-2xl bg-gradient-to-br from-amber-950/90 via-rose-950/80 to-slate-900/95 border-2 border-[#ffe600] shadow-lg shadow-amber-500/20'
            : isCurrent
              ? 'p-4 rounded-2xl bg-gradient-to-br from-emerald-950/90 via-cyan-950/80 to-slate-900/95 border-2 border-emerald-400 shadow-lg shadow-emerald-500/15'
              : 'p-4 rounded-2xl bg-slate-900/90 border-2 border-cyan-500/40';

          const versionClass = isMajor
            ? 'font-display text-base text-[#ffe600]'
            : isCurrent
              ? 'font-display text-base text-emerald-300'
              : 'font-display text-sm text-cyan-200';
          const titleHtml = titleText
            ? `<div class="text-xs font-mono-code font-bold ${isMajor ? 'text-amber-200' : isCurrent ? 'text-emerald-200' : 'text-cyan-300'}">${titleText}</div>`
            : '';
          const majorBadge = isMajor
            ? `<span class="px-2 py-0.5 rounded bg-[#ffe600] text-[#0b0814] font-display text-[10px] tracking-wider border border-black">MAJOR</span>`
            : '';
          const currentBadge = isCurrent
            ? `<span class="px-2 py-0.5 rounded bg-emerald-400 text-[#0b0814] font-display text-[10px] tracking-wider border border-black">CURRENT</span>`
            : '';

          const bodyHtml = `
            <div class="mt-2 space-y-1.5">
              ${titleHtml}
              <ul class="text-xs sm:text-sm ${isMajor ? 'text-amber-50' : 'text-slate-200'} font-mono-code list-disc list-inside space-y-1">
                ${changes}
              </ul>
            </div>`;

          if (isCurrent) {
            return `
              <div class="${cardClasses}">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="${versionClass}">${escapeHtml(String(version))}</span>
                    ${currentBadge}
                    ${majorBadge}
                  </div>
                  <span class="text-xs font-mono-code text-slate-400">${escapeHtml(String(date))}</span>
                </div>
                ${bodyHtml}
              </div>`;
          }

          return `
            <details class="${cardClasses} group">
              <summary class="flex items-center justify-between gap-2 flex-wrap cursor-pointer list-none select-none">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-xs font-mono-code text-slate-400 transition-transform group-open:rotate-90">▸</span>
                  <span class="${versionClass}">${escapeHtml(String(version))}</span>
                  ${majorBadge}
                  ${titleText ? `<span class="text-xs font-mono-code text-slate-300 truncate">${titleText}</span>` : ''}
                </div>
                <span class="text-xs font-mono-code text-slate-400">${escapeHtml(String(date))}</span>
              </summary>
              ${bodyHtml}
            </details>`;
        }).join('');
      } catch (err) {
        container.innerHTML = `
          <div class="p-4 rounded-2xl bg-slate-900/90 border-2 border-rose-500/50 text-xs font-mono-code text-rose-300">
            Failed to load updateLog.json (${escapeHtml(err.message)})
          </div>`;
      }
    }

    function escapeHtml(str) {
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    document.getElementById('menu-btn-update-log').addEventListener('click', () => {
      SoundEngine.playMenuSFX('scroll');
      showMenuPanel('panel-update-log');
      loadUpdateLog();
    });

    // Difficulty buttons
    document.querySelectorAll('.diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const song = AppState.activeSong;
        if (song.isGithub) {
          const group = getGithubSongGroup(song);
          const variant = group && group.githubVariants[btn.dataset.diff];
          if (!variant) {
            console.warn('GitHub difficulty is not available:', btn.dataset.diff);
            return;
          }
          setPreferredDifficulty(btn.dataset.diff);
          if (song.githubDifficulty === btn.dataset.diff) {
            refreshMenuSongList();
            return;
          }
          AppState.activeSong = resolvePlayableSong(variant);
          AppState.voicesBuffer = null;
          SoundEngine.playMenuSFX('scroll');
          updateActiveSongHeader();
          refreshMenuSongList();
          return;
        }
        setPreferredDifficulty(btn.dataset.diff);
        SoundEngine.playMenuSFX('scroll');

        if (usesSelectableDifficulty(AppState.activeSong)) {
          AppState.activeSong.notes = generateBuiltInChart(
            AppState.activeSong.bpm,
            AppState.activeSong.duration,
            AppState.activeSong.style || 'bopeebo',
            AppState.difficulty
          );
        }
        updateActiveSongHeader();
        refreshMenuSongList();
      });
    });

    document.getElementById('btn-launch-editor-from-list').addEventListener('click', () => {
      SoundEngine.playMenuSFX('confirm');
      openChartEditorWithLoading(AppState.activeSong);
    });

    function getGithubSongGroup(song) {
      return song && song.githubGroupId
        ? AppState.githubSongs.find(item => item.githubGroupId === song.githubGroupId && item.githubVariants)
        : null;
    }

    function setPreferredDifficulty(difficulty) {
      AppState.preferredDifficulty = difficulty;
      AppState.difficulty = ['easy', 'normal', 'hard'].includes(difficulty) ? difficulty : 'normal';
    }

    function getActiveMenuDifficulty() {
      const active = AppState.activeSong;
      if (active && active.isGithub) {
        return (active.githubDifficulty || active.difficultyName || AppState.preferredDifficulty || AppState.difficulty || 'normal').toLowerCase();
      }
      if (active && !usesSelectableDifficulty(active) && active.difficultyName) {
        return active.difficultyName.toLowerCase();
      }
      return (AppState.preferredDifficulty || AppState.difficulty || 'normal').toLowerCase();
    }

    function songMatchesMenuDifficulty(song, targetDiff) {
      if (!targetDiff) return true;
      const diff = targetDiff.toLowerCase();
      if (song.githubVariants) {
        return Boolean(song.githubVariants[diff]);
      }
      if (usesSelectableDifficulty(song)) {
        return ['easy', 'normal', 'hard'].includes(diff);
      }
      // Single-difficulty songs (no githubVariants and not Easy/Normal/Hard selectable) stay visible at all times
      return true;
    }

    function getPreferredMenuSong(song) {
      if (!song.githubVariants) return song;
      const targetDiff = getActiveMenuDifficulty();
      return song.githubVariants[targetDiff]
        || song.githubVariants[AppState.preferredDifficulty]
        || song.githubVariants[song.githubDifficulty];
    }

    function syncActiveGithubSong() {
      const active = AppState.activeSong;
      if (!active || !active.isGithub) return;
      const song = AppState.githubSongs.flatMap(item =>
        item.githubVariants ? Object.values(item.githubVariants) : [item]
      ).find(item => item.id === active.id);
      if (song) {
        AppState.activeSong = resolvePlayableSong(song);
        AppState.voicesBuffer = null;
      }
    }

    function getMenuSongKey(song) {
      return song.githubGroupId ? `group:${song.githubGroupId}` : `song:${song.id}`;
    }

    function getSongDifficultyLabel(song, fallback = 'Normal') {
      const difficulty = song.githubDifficulty || (usesSelectableDifficulty(song) ? AppState.difficulty : null);
      return difficulty
        ? difficulty[0].toUpperCase() + difficulty.slice(1)
        : (song.difficultyName || fallback);
    }

    function warmSongAssetsInBackground(song) {
      if (!song || typeof getImageAsset !== 'function') return;
      const resolved = typeof resolvePlayableSong === 'function' ? resolvePlayableSong(song) : song;
      if (!resolved) return;

      const urls = new Set();
      if (Array.isArray(resolved.customStage?.items)) {
        resolved.customStage.items.forEach(item => {
          if (!item) return;
          if (typeof item.url === 'string' && item.url) urls.add(item.url);
          if (typeof item.imageUrl === 'string' && item.imageUrl) urls.add(item.imageUrl);
          if (typeof item.pngUrl === 'string' && item.pngUrl) urls.add(item.pngUrl);
        });
      }
      const sheets = resolved.customCharacters?.spriteSheets;
      if (sheets && typeof sheets === 'object') {
        Object.values(sheets).forEach(sheet => {
          if (!sheet) return;
          if (typeof sheet.pngUrl === 'string' && sheet.pngUrl) urls.add(sheet.pngUrl);
          if (Array.isArray(sheet.linkedSheets)) {
            sheet.linkedSheets.forEach(ls => {
              if (ls && typeof ls.pngUrl === 'string' && ls.pngUrl) urls.add(ls.pngUrl);
            });
          }
          if (sheet.coverSheet && typeof sheet.coverSheet.pngUrl === 'string' && sheet.coverSheet.pngUrl) {
            urls.add(sheet.coverSheet.pngUrl);
          }
        });
      }
      urls.forEach(u => getImageAsset(u));
    }

    function updateActiveSongHeader() {
      const s = AppState.activeSong;
      if (!s) return;
      prepareActiveSongWaveform();
      warmSongAssetsInBackground(s);
      const diffNumStr = String(Math.min(99, Math.max(1, parseInt(s.difficultyNum, 10) || 15))).padStart(2, '0');
      const diffLabel = getSongDifficultyLabel(s, AppState.difficulty.toUpperCase());
      const catLabel = s.category || (s.isGithub ? 'GitHub Community' : 'Custom Mods');
      const group = s.isGithub ? getGithubSongGroup(s) : null;
      const speedUnavailable = s.mediaType === 'youtube';
      document.getElementById('song-speed').value = getSongPlaybackRate(s);
      document.getElementById('song-speed').disabled = speedUnavailable;
      document.getElementById('song-speed-reset').disabled = speedUnavailable;
      document.getElementById('song-speed-value').textContent = `${getSongPlaybackRate(s)}x`;
      document.getElementById('song-speed-help').textContent = speedUnavailable
        ? 'YouTube tracks play at 1x; supported speeds vary by video. Your selected speed is kept for other tracks.'
        : 'Changes music and chart speed without changing note scroll speed. Audio above 4x may be muted in some browsers. Scores are saved separately by speed.';
      document.getElementById('difficulty-selector').classList.toggle('hidden', Boolean(s.isGithub && !group));
      document.querySelectorAll('.diff-btn').forEach(btn => {
        const available = s.isGithub ? Boolean(group && group.githubVariants[btn.dataset.diff])
          : ['easy', 'normal', 'hard'].includes(btn.dataset.diff);
        const selected = btn.dataset.diff === (s.isGithub ? s.githubDifficulty : AppState.difficulty);
        btn.classList.toggle('hidden', !available);
        btn.classList.toggle('ring-2', available && selected);
        btn.classList.toggle('ring-white', available && selected);
      });
      document.getElementById('menu-active-song-name').textContent = s.title;
      document.getElementById('menu-active-bpm').textContent = `${s.bpm} BPM`;
      document.getElementById('preview-song-title').textContent = `${s.title} [${diffLabel} • LV.${diffNumStr}]`;
      document.getElementById('preview-song-meta').textContent =
        `${catLabel} • BPM: ${s.bpm} • Notes: ${s.notes.length} • vs ${s.opponent || 'Rival'}`;
    }

    // Populate Built-in + Custom Song List grouped by Category
    function refreshMenuSongList() {
      const container = document.getElementById('song-list-container');
      container.innerHTML = '';

      const list = [...AppState.githubSongs];
      if (!BUILT_IN_SONGS.some(s => s.id === AppState.activeSong.id) &&
          !list.some(s => getMenuSongKey(s) === getMenuSongKey(AppState.activeSong))) {
        list.unshift(AppState.activeSong);
      }

      const activeDiff = getActiveMenuDifficulty();
      const grouped = new Map();
      list.forEach(song => {
        if (!songMatchesMenuDifficulty(song, activeDiff)) return;
        const displaySong = getMenuSongKey(AppState.activeSong) === getMenuSongKey(song)
          ? AppState.activeSong : getPreferredMenuSong(song);
        const isUnlisted = Boolean(
          displaySong.unlisted ||
          song.unlisted ||
          (song.githubVariants && Object.values(song.githubVariants).some(v => v && v.unlisted))
        );
        if (isUnlisted) return;
        const category = displaySong.category && displaySong.category.trim()
          ? displaySong.category.trim()
          : (displaySong.isGithub ? 'GitHub Community' : 'Custom Mods');
        if (!grouped.has(category)) grouped.set(category, []);
        grouped.get(category).push(song);
      });

      const categories = [...grouped];
      categories.sort(([nameA, songsA], [nameB, songsB]) => {
        const weekA = songsA.some(song => song.isGithub) && /^week\s+(\d+)$/i.exec(nameA);
        const weekB = songsB.some(song => song.isGithub) && /^week\s+(\d+)$/i.exec(nameB);
        if (weekA && weekB) return Number(weekA[1]) - Number(weekB[1]);
        return weekA ? -1 : weekB ? 1 : 0;
      });
      const githubSynced = Array.isArray(AppState.githubSongs) && AppState.githubSongs.length > 0;
      const hideDefaults = Boolean(AppState.options.hideDefaultSongs) && githubSynced;
      const visibleBuiltInSongs = hideDefaults
        ? []
        : BUILT_IN_SONGS.filter(song => songMatchesMenuDifficulty(song, activeDiff));
      const allSections = visibleBuiltInSongs.length > 0
        ? [...categories, ['Default Songs', visibleBuiltInSongs]]
        : categories;
      allSections.forEach(([categoryName, songs]) => {
        const header = document.createElement('div');
        header.className = 'col-span-1 sm:col-span-2 flex items-center justify-between px-3 py-1.5 rounded-xl bg-black/60 border border-pink-500/40 mt-1 first:mt-0';
        header.innerHTML = `<span class="font-mono-code font-bold text-sm sm:text-base text-[#ffe600] tracking-wide uppercase">${categoryName}</span><span class="text-[10px] font-mono-code text-slate-400">${songs.length} TRACK${songs.length === 1 ? '' : 'S'}</span>`;
        container.appendChild(header);

        songs.forEach(song => {
          const isSelected = getMenuSongKey(AppState.activeSong) === getMenuSongKey(song);
          const displaySong = isSelected ? AppState.activeSong : getPreferredMenuSong(song);
          const githubTag = getGithubSongTag(displaySong);
          const isNewGithub = githubTag === 'new';
          const diffNumStr = normalizeDifficultyDisplay(displaySong.difficultyNum, 15);

          const difficultyLabel = getSongDifficultyLabel(displaySong);
          const difficultyStyle = difficultyLabel.toLowerCase() === 'erect' ? 'bg-[#fd579d] text-black'
            : difficultyLabel.toLowerCase() === 'nightmare' ? 'bg-[#6633ff] text-white' : 'bg-slate-800 text-amber-300';
          const hasSawEvents = songHasSawAttackEvents(displaySong);
          const sawMode = hasSawEvents ? (AppState?.options?.qtSawMode || 'damage') : '';
          const sawTag = !hasSawEvents ? '' : (sawMode === 'insta-kill' ? ' (insta)' : sawMode === 'disabled' ? ' (none)' : ' (damage)');
          const highScore = highScores.get(getHighScoreKey(displaySong));
          const rank = highScore && RANK_STYLES[highScore.rank];
          const highScoreLabel = (displaySong.githubDifficulty ? `BEST ${displaySong.githubDifficulty.toUpperCase()}`
            : usesSelectableDifficulty(song) ? `BEST ${AppState.difficulty.toUpperCase()}` : 'BEST') + sawTag;
          const speedLabel = getSongPlaybackRate(displaySong) === 1 ? '' : ` ${getSongPlaybackRate(displaySong)}x`;
          const card = document.createElement('div');
          card.className = `p-3.5 rounded-2xl border-2 cursor-pointer transition-all relative ${isSelected ? 'bg-cyan-950/80 border-[#00f0ff] shadow-lg' : isNewGithub ? 'bg-purple-950/75 border-amber-400/80 hover:border-[#ffe600]' : 'bg-slate-900/80 border-slate-700 hover:border-pink-400'}`;
          card.innerHTML = `
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                ${isNewGithub ? `<span class="shrink-0 px-2 py-0.5 rounded-md bg-[#ffe600] text-[#0b0814] font-display text-[10px] tracking-wider animate-pulse border border-black">NEW</span>` : ''}
                ${githubTag === 'updated' ? `<span class="shrink-0 px-2 py-0.5 rounded-md bg-blue-600 text-white font-display text-[10px] tracking-wider border border-black">UPDATED</span>` : ''}
                <span class="font-display text-base text-white truncate">${displaySong.title}</span>
              </div>
              <span class="shrink-0 text-xs font-mono-code px-2 py-0.5 rounded bg-pink-600 text-white font-bold">${displaySong.bpm} BPM</span>
            </div>
            <div class="text-xs text-slate-400 mt-1 flex items-center justify-between gap-2 font-mono-code">
              <span class="truncate">vs ${displaySong.opponent || 'Custom Rival'}</span>
              <span class="shrink-0 flex flex-wrap justify-end items-center gap-1">
                <span class="px-1.5 py-0.5 rounded ${difficultyStyle} font-bold text-[10px]">${difficultyLabel} • ${diffNumStr}</span>
                <span title="Best cleared score, saved in this browser" class="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold text-[10px]">${highScoreLabel}${speedLabel}: ${highScore === undefined ? '—' : highScore.score.toLocaleString()}${rank ? ` <span class="${rank[2]} font-display" title="${rank[1]}" aria-label="${rank[1]}">${rank[0]}</span>` : ''}</span>
              </span>
            </div>`;
          card.addEventListener('click', () => {
            SoundEngine.playMenuSFX('scroll');
            if (isSelected) return;
            const source = getPreferredMenuSong(song);
            const cloned = resolvePlayableSong(source);
            if (usesSelectableDifficulty(cloned)) cloned.notes = generateBuiltInChart(cloned.bpm, cloned.duration, cloned.style, AppState.difficulty);
            AppState.activeSong = cloned;
            AppState.voicesBuffer = null;
            refreshMenuSongList();
            updateActiveSongHeader();
          });
          container.appendChild(card);
        });
      });
    }

    function cloneCleanSong(song) {
      const copy = { ...song };
      delete copy.baseVariant;
      delete copy.advancedVariant;
      return JSON.parse(JSON.stringify(copy));
    }

    async function fetchDirectGithubPresetByPath(ref) {
      if (!ref || typeof ref !== 'string') return null;
      const stripped = ref.trim().replace(/^gh-(?:stage|char|icon):/i, '');
      if (!stripped.includes('/') || !/\.json$/i.test(stripped)) return null;
      const encodedPath = stripped.split('/').map(encodeURIComponent).join('/');
      const rawBase = [
        'https:/',
        'raw.' + 'githubusercontent.com',
        'AstrialHolloway',
        'South-Tech-Web-and-Computer-Programming',
        'main',
        'Games',
        'songs',
        encodedPath
      ].join('/');
      try {
        const res = await fetch(`${rawBase}?_t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
          const name = decodeURIComponent(stripped.split('/').pop() || '').replace(/\.json$/i, '');
          return { id: ref.trim(), path: stripped, name, data };
        }
      } catch (_) {}
      return null;
    }


    function findGithubCatalogMatch(list, ref) {
      if (!Array.isArray(list) || !list.length || !ref || typeof ref !== 'string') return null;
      const clean = ref.trim().replace(/\.json$/i, '');
      if (!clean) return null;
      const lower = clean.toLowerCase();
      return list.find(e => e.id === clean || e.id.toLowerCase() === lower) ||
        list.find(e => e.name.toLowerCase() === lower) ||
        list.find(e => e.path.toLowerCase().endsWith('/' + lower + '.json')) ||
        null;
    }

    async function resolveLinkedStageAndCharacters(song, forceRefresh = true) {
      if (!song || typeof song !== 'object') return song;

      // Normalize & hydrate any embedded customStage items (images, XML spritesheets, Texture Atlases)
      if (song.customStage && Array.isArray(song.customStage.items)) {
        for (const item of song.customStage.items) {
          if (!item || typeof item !== 'object') continue;
          if (item.url && typeof normalizeGitHubAudioUrl === 'function') {
            item.url = normalizeGitHubAudioUrl(item.url);
          }
          if (item.imageUrl && typeof normalizeGitHubAudioUrl === 'function') {
            item.imageUrl = normalizeGitHubAudioUrl(item.imageUrl);
          }
          if (item.pngUrl && typeof normalizeGitHubAudioUrl === 'function') {
            item.pngUrl = normalizeGitHubAudioUrl(item.pngUrl);
            if (typeof getImageAsset === 'function') getImageAsset(item.pngUrl);
          }
          if (item.xmlUrl && typeof normalizeGitHubAudioUrl === 'function') {
            item.xmlUrl = normalizeGitHubAudioUrl(item.xmlUrl);
          }
          if (item.type === 'image' && (item.url || item.imageUrl) && typeof getImageAsset === 'function') {
            getImageAsset(item.url || item.imageUrl);
          }
          if (item.type === 'spritesheet' && item.xmlUrl && item.pngUrl) {
            const isAtlas = Boolean(item.isTextureAtlas || /Animation\.json(?:[?#]|$)/i.test(item.xmlUrl));
            if (isAtlas && !item.atlasData && typeof parseAnimateTextureAtlas === 'function') {
              try {
                const mapUrl = normalizeGitHubAudioUrl(item.pngUrl.replace(/\.png([?#].*)?$/i, '.json$1'));
                const [animRes, mapRes] = await Promise.all([fetch(item.xmlUrl), fetch(mapUrl)]);
                if (animRes.ok && mapRes.ok) {
                  const parsed = parseAnimateTextureAtlas(
                    JSON.parse((await animRes.text()).replace(/^\uFEFF/, '')),
                    JSON.parse((await mapRes.text()).replace(/^\uFEFF/, '')),
                    item.pngUrl
                  );
                  item.isTextureAtlas = true;
                  item.atlasData = parsed.atlasData;
                  if (!item.animations || !Object.keys(item.animations).length) {
                    item.animations = parsed.animations;
                  }
                }
              } catch (err) {
                console.warn('Could not hydrate stage spritesheet atlas:', err);
              }
            }
          }
        }
      }

      const embeddedSheets = song.customCharacters?.spriteSheets;
      if (embeddedSheets && typeof embeddedSheets === 'object' && typeof hydrateImportedSpriteSheet === 'function') {
        for (const sheet of Object.values(embeddedSheets)) {
          if (sheet && (sheet.format === 'atlas' || sheet.isTextureAtlas || (sheet.atlasAnimUrl && sheet.atlasMapUrl)) && !sheet.atlasData) {
            try {
              await hydrateImportedSpriteSheet(sheet);
            } catch (err) {
              console.warn('Could not hydrate embedded Texture Atlas:', err);
            }
          }
        }
      }

      const hasLinkedStage = typeof song.stagePreset === 'string' && song.stagePreset.trim().length > 0;
      const mergedCharRefs = { ...(song.characterPresets && typeof song.characterPresets === 'object' ? song.characterPresets : {}) };
      if (song.customCharacters?.spriteSheets && typeof song.customCharacters.spriteSheets === 'object') {
        Object.entries(song.customCharacters.spriteSheets).forEach(([target, sheet]) => {
          if (String(target).startsWith('cov-')) {
            delete mergedCharRefs[target];
            return;
          }
          if (!mergedCharRefs[target] && sheet && typeof sheet === 'object') {
            const ref = sheet.presetId || sheet.characterName || '';
            if (ref) mergedCharRefs[target] = ref;
          }
        });
      }
      const charRefs = Object.keys(mergedCharRefs).length > 0 ? mergedCharRefs : null;
      const hasLinkedChars = Boolean(charRefs && Object.values(charRefs).some(v => typeof v === 'string' && v.trim()));
      if (!hasLinkedStage && !hasLinkedChars) return song;

      if (typeof loadGithubStageAndCharacterPresets === 'function' &&
          typeof githubPresetCatalog !== 'undefined' && (forceRefresh || !githubPresetCatalog.loaded)) {
        await loadGithubStageAndCharacterPresets(forceRefresh);
      }
      if (typeof githubPresetCatalog === 'undefined') return song;

      // 1. Resolve linked stage JSON (and update automatically if GitHub JSON changed)
      if (hasLinkedStage) {
        const stageEntry = findGithubCatalogMatch(githubPresetCatalog.stages, song.stagePreset) ||
          await fetchDirectGithubPresetByPath(song.stagePreset);
        if (stageEntry && stageEntry.data) {
          const latestStageHash = JSON.stringify(stageEntry.data);
          const needsStageUpdate = !song.customStage ||
            !Array.isArray(song.customStage.items) ||
            song.customStage._fromPreset !== song.stagePreset ||
            song.customStage._fromPresetJson !== latestStageHash;
          if (needsStageUpdate) {
            try {
              const clonedStage = JSON.parse(latestStageHash);
              if (typeof remapStageStrumLineReferences === 'function') {
                remapStageStrumLineReferences(clonedStage, song);
              }
              if (typeof validateStageImport === 'function') {
                validateStageImport(clonedStage);
              }
              clonedStage.modified = true;
              clonedStage.presetId = stageEntry.id;
              clonedStage.stageName = clonedStage.stageName || stageEntry.name;
              clonedStage._fromPreset = song.stagePreset;
              clonedStage._fromPresetJson = latestStageHash;
              clonedStage.cameraZoom = clonedStage.cameraZoom !== undefined && typeof clampStageCameraZoom === 'function'
                ? clampStageCameraZoom(clonedStage.cameraZoom)
                : (clonedStage.cameraZoom || 1);
              song.customStage = clonedStage;
            } catch (err) {
              console.warn('Could not resolve linked stage preset:', song.stagePreset, err);
            }
          }
        }
      }

      // 2. Resolve linked character JSONs per strumline/target (and update if GitHub JSON changed)
      if (hasLinkedChars) {
        if (!song.customCharacters) song.customCharacters = {};
        if (!song.customCharacters.spriteSheets) song.customCharacters.spriteSheets = {};
        if (!song.customCharacters.meta) song.customCharacters.meta = {};

        for (const [target, ref] of Object.entries(charRefs)) {
          if (String(target).startsWith('cov-')) {
            if (song.characterPresets) delete song.characterPresets[target];
            continue;
          }
          if (typeof ref !== 'string' || !ref.trim()) continue;
          const charEntry = findGithubCatalogMatch(githubPresetCatalog.characters, ref) ||
            await fetchDirectGithubPresetByPath(ref);
          if (!charEntry || !charEntry.data) continue;

          const latestCharHash = JSON.stringify(charEntry.data);
          const existingSheet = song.customCharacters.spriteSheets[target];
          const existingMeta = song.customCharacters.meta[target];
          const alreadyUpToDate = (existingSheet && existingSheet._fromPreset === ref && existingSheet._fromPresetJson === latestCharHash) ||
            (!existingSheet && existingMeta && existingMeta._fromPreset === ref && existingMeta._fromPresetJson === latestCharHash);
          if (alreadyUpToDate) continue;
          try {
            const data = JSON.parse(JSON.stringify(charEntry.data));
            if (typeof validateCharacterImport === 'function') {
              validateCharacterImport(data);
            }
            if (typeof setCharTargetParts === 'function' && AppState.activeSong === song) {
              setCharTargetParts(target, Array.isArray(data.parts) ? data.parts : [], 'custom');
            } else if (target === 'opponent' || target === 'player') {
              song.customCharacters[target] = Array.isArray(data.parts) ? data.parts : [];
              song.customCharacters[target + 'Preset'] = 'custom';
              song.customCharacters[target + 'Modified'] = true;
            } else {
              if (!song.customCharacters.lines) song.customCharacters.lines = {};
              song.customCharacters.lines[target] = Array.isArray(data.parts) ? data.parts : [];
              song.customCharacters.linesModified = true;
            }

            if (data.spriteSheet) {
              const embeddedCover = data.spriteSheet.coverSheet && typeof data.spriteSheet.coverSheet === 'object'
                ? data.spriteSheet.coverSheet
                : null;
              delete data.spriteSheet.coverSheet;
              if (typeof hydrateImportedSpriteSheet === 'function') {
                await hydrateImportedSpriteSheet(data.spriteSheet);
              }
              delete data.spriteSheet._cachedBottomCenterAnchor;
              data.spriteSheet.presetId = charEntry.id;
              data.spriteSheet.characterName = charEntry.name;
              data.spriteSheet._fromPreset = ref;
              data.spriteSheet._fromPresetJson = latestCharHash;
              song.customCharacters.spriteSheets[target] = data.spriteSheet;
              if (typeof spriteFrameCache !== 'undefined') spriteFrameCache.clear();

              const baseTarget = String(target).startsWith('cov-') ? String(target).slice(4) : target;
              if (!String(target).startsWith('cov-') && embeddedCover) {
                if (typeof hydrateImportedSpriteSheet === 'function') {
                  await hydrateImportedSpriteSheet(embeddedCover);
                }
                song.customCharacters.spriteSheets[`cov-${baseTarget}`] = embeddedCover;
              }
            }
            song.customCharacters.meta[target] = {
              ...(song.customCharacters.meta[target] || {}),
              presetId: charEntry.id,
              characterName: charEntry.name,
              _fromPreset: ref,
              _fromPresetJson: latestCharHash
            };
          } catch (err) {
            console.warn(`Could not resolve linked character preset "${ref}" for ${target}:`, err);
          }
        }
      }

      return song;
    }

    function resolvePlayableSong(song) {
      if (!song) return song;
      const base = song.baseVariant
        ? {
            ...cloneCleanSong(song.baseVariant),
            id: song.id,
            title: song.title,
            category: song.category,
            spritesOnly: Boolean(song.spritesOnly || song.baseVariant.spritesOnly),
            isGithub: song.isGithub,
            githubGroupId: song.githubGroupId,
            githubDifficulty: song.githubDifficulty,
            githubKey: song.githubKey,
            githubVersion: song.githubVersion,
            githubVersionSnapshot: song.githubVersionSnapshot
          }
        : cloneCleanSong(song);
      const adv = song.advancedVariant ? cloneCleanSong(song.advancedVariant) : null;

      if (adv) {
        return {
          ...adv,
          id: base.id,
          title: base.title,
          category: base.category,
          spritesOnly: Boolean(base.spritesOnly || adv.spritesOnly),
          isGithub: base.isGithub,
          githubGroupId: base.githubGroupId,
          githubDifficulty: base.githubDifficulty,
          githubKey: base.githubKey,
          githubVersion: base.githubVersion,
          githubVersionSnapshot: base.githubVersionSnapshot,
          baseVariant: base,
          advancedVariant: adv
        };
      }
      return base;
    }

    function groupGithubCharts(charts) {
      // Pair -advanced charts onto their matching base chart instead of listing them separately
      const advancedMap = new Map();
      const standardCharts = [];
      charts.forEach(chart => {
        const advMatch = chart.baseName.match(/^(.+)[-_.]advanced$/i);
        if (advMatch) {
          const dir = (chart.directory || '').toLowerCase();
          const key = `${dir ? `${dir}/` : ''}${advMatch[1].toLowerCase()}`;
          advancedMap.set(key, cloneCleanSong(chart.song));
        } else {
          standardCharts.push(chart);
        }
      });

      standardCharts.forEach(chart => {
        const dir = (chart.directory || '').toLowerCase();
        const exactKey = `${dir ? `${dir}/` : ''}${chart.baseName.toLowerCase()}`;
        const advSong = advancedMap.get(exactKey);
        if (advSong) {
          const cleanBase = cloneCleanSong(chart.song);
          chart.song.baseVariant = cleanBase;
          chart.song.advancedVariant = advSong;
        }
      });

      charts = standardCharts;
      const groups = new Map();
      charts.forEach((chart, index) => {
        const match = chart.baseName.match(/^(.+)[-_.](easy|normal|hard|erect|nightmare)$/i);
        const base = (match ? match[1] : chart.baseName).toLowerCase();
        // A trailing difficulty folder (e.g. bopeebo/erect/) belongs to the same song as its parent folder.
        const groupDir = (chart.directory || '').replace(/(?:^|\/)(?:easy|normal|hard|erect|nightmare)\/?$/i, '');
        const groupKey = `${groupDir ? `${groupDir}/` : ''}${base}`;
        if (!groups.has(groupKey)) groups.set(groupKey, []);
        groups.get(groupKey).push({ ...chart, index, base, difficulty: match ? match[2].toLowerCase() : 'normal', explicit: Boolean(match) });
      });

      const replacements = new Map();
      const consumed = new Set();
      groups.forEach((candidates, groupKey) => {
        const chosen = new Map();
        candidates.slice().sort((a, b) => Number(b.explicit) - Number(a.explicit)).forEach(candidate => {
          if (!chosen.has(candidate.difficulty)) chosen.set(candidate.difficulty, candidate);
          else console.warn(`Duplicate GitHub ${candidate.difficulty} chart for ${groupKey}; keeping it separate`);
        });
        if (chosen.size < 2) return;
        const ordered = ['normal', 'easy', 'hard', 'erect', 'nightmare'];
        const preferred = chosen.get(ordered.find(diff => chosen.has(diff)));
        const stripDifficulty = text => text.replace(/\s*(?:[-_:]\s*|\(\s*|\s+)(easy|normal|hard|erect|nightmare)\s*\)?$/i, '').trim();
        const title = stripDifficulty(preferred.song.title)
          || preferred.base.replace(/[-_]+/g, ' ');
        const githubGroupId = `gh-group-${groupKey}`;
        const variants = {};
        chosen.forEach(candidate => {
          consumed.add(candidate.index);
          const variantTitle = stripDifficulty(candidate.song.title) || title;
          const variantMeta = {
            title: variantTitle,
            githubGroupId,
            githubDifficulty: candidate.difficulty
          };
          // Each difficulty keeps its own chart title (e.g. "Bopeebo (Erect Mix)").
          variants[candidate.difficulty] = {
            ...candidate.song,
            ...variantMeta,
            ...(candidate.song.baseVariant
              ? { baseVariant: { ...candidate.song.baseVariant, ...variantMeta } }
              : {})
          };
        });
        const firstIndex = Math.min(...Array.from(chosen.values(), candidate => candidate.index));
        const defaultDifficulty = preferred.difficulty;
        replacements.set(firstIndex, { ...variants[defaultDifficulty], githubVariants: variants });
      });

      const songs = charts.flatMap((chart, index) => replacements.has(index) ? [replacements.get(index)]
        : consumed.has(index) ? [] : [chart.song]);
      songs.forEach(song => {
        const variants = song.githubVariants ? Object.values(song.githubVariants) : [song];
        variants.forEach(variant => {
          const isRemix = ['erect', 'nightmare'].includes(variant.githubDifficulty);
          variant.githubVersionSnapshot = variants
            .filter(other => ['erect', 'nightmare'].includes(other.githubDifficulty) === isRemix)
            .map(other => ({ key: other.githubKey, version: other.githubVersion }));
        });
        if (song.githubVariants) song.githubVersionSnapshot = song.githubVariants[song.githubDifficulty].githubVersionSnapshot;
      });
      return songs;
    }

    let _ghSongFilesSessionCache = null;
    let _ghSongFilesInFlight = null;
    const GH_TREE_BACKUP_KEY = 'fnf_gh_songs_tree_backup_v1';
    const GH_MANIFEST_RAW_URL = [
      'https:/',
      'raw.' + 'githubusercontent.com',
      'AstrialHolloway',
      'South-Tech-Web-and-Computer-Programming',
      'main',
      'Games',
      'songs',
      'manifest.json'
    ].join('/');

    async function getGithubSongFiles(forceRefresh = false) {
      if (_ghSongFilesSessionCache && !forceRefresh) return _ghSongFilesSessionCache;
      if (_ghSongFilesInFlight) return _ghSongFilesInFlight;

      _ghSongFilesInFlight = (async () => {
        const apiRoot = [
          'https:/',
          'api.' + 'github.com',
          'repos',
          'AstrialHolloway',
          'South-Tech-Web-and-Computer-Programming',
          'git',
          'trees'
        ].join('/');

        try {
          // Single recursive call from 'main' (uses 1 API request instead of 3)
          const res = await fetch(`${apiRoot}/main?recursive=1`, {
            headers: { 'Accept': 'application/vnd.github.v3+json' }
          });
          if (!res.ok) throw new Error(`GitHub tree API ${res.status}`);
          const data = await res.json();
          if (!Array.isArray(data.tree)) throw new Error('Unexpected GitHub tree response');

          const prefix = 'Games/songs/';
          const files = data.tree
            .filter(entry => entry && entry.type === 'blob' && entry.mode !== '120000' && String(entry.path || '').startsWith(prefix))
            .map(entry => ({
              ...entry,
              path: entry.path.slice(prefix.length)
            }));

          _ghSongFilesSessionCache = files;
          try {
            localStorage.setItem(GH_TREE_BACKUP_KEY, JSON.stringify(files));
          } catch (_) {}
          return files;
        } catch (err) {
          if (_ghSongFilesSessionCache) return _ghSongFilesSessionCache;
          try {
            const backup = JSON.parse(localStorage.getItem(GH_TREE_BACKUP_KEY) || 'null');
            if (Array.isArray(backup) && backup.length > 0) {
              console.warn('Using cached GitHub file list due to API limit:', err.message);
              _ghSongFilesSessionCache = backup;
              return backup;
            }
          } catch (_) {}
          try {
            const manifestRes = await fetch(`${GH_MANIFEST_RAW_URL}?_t=${Date.now()}`, { cache: 'no-store' });
            if (manifestRes.ok) {
              const manifestPaths = await manifestRes.json();
              if (Array.isArray(manifestPaths) && manifestPaths.length > 0) {
                const mapped = manifestPaths.map(p => ({ path: String(p), type: 'blob' }));
                _ghSongFilesSessionCache = mapped;
                try { localStorage.setItem(GH_TREE_BACKUP_KEY, JSON.stringify(mapped)); } catch (_) {}
                return mapped;
              }
            }
          } catch (_) {}
          throw err;
        } finally {
          _ghSongFilesInFlight = null;
        }
      })();

      return _ghSongFilesInFlight;
    }



    function githubSongRawUrl(path) {
      const encodedPath = path.split('/').map(encodeURIComponent).join('/');
      return `https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/${encodedPath}`;
    }

    const GH_CHART_CACHE_DB = 'fnf_gh_chart_cache_v1';
    const GH_CHART_CACHE_STORE = 'charts';

    function openGhChartCacheDB() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
        const req = indexedDB.open(GH_CHART_CACHE_DB, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(GH_CHART_CACHE_STORE)) {
            db.createObjectStore(GH_CHART_CACHE_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    async function readGhChartCacheMap() {
      try {
        const db = await openGhChartCacheDB();
        return await new Promise(resolve => {
          const tx = db.transaction(GH_CHART_CACHE_STORE, 'readonly');
          const store = tx.objectStore(GH_CHART_CACHE_STORE);
          const map = new Map();
          const req = store.openCursor();
          req.onsuccess = e => {
            const cursor = e.target.result;
            if (cursor) {
              map.set(cursor.key, cursor.value);
              cursor.continue();
            } else {
              resolve(map);
            }
          };
          req.onerror = () => resolve(map);
        });
      } catch (_) {
        return new Map();
      }
    }

    async function writeGhChartCacheEntries(entries) {
      if (!entries.length) return;
      try {
        const db = await openGhChartCacheDB();
        await new Promise(resolve => {
          const tx = db.transaction(GH_CHART_CACHE_STORE, 'readwrite');
          const store = tx.objectStore(GH_CHART_CACHE_STORE);
          entries.forEach(([k, v]) => store.put(v, k));
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      } catch (_) {}
    }

    function isPotentialChartJsonPath(filePath) {
      const lower = String(filePath || '').toLowerCase();
      if (!lower.endsWith('.json')) return false;
      const fileName = lower.split('/').pop() || '';
      if (fileName === 'updatelog.json' || fileName === 'animation.json' || /^spritemap\d*\.json$/.test(fileName)) {
        return false;
      }
      const dirs = lower.split('/').slice(0, -1);
      if (dirs.some(d => d === 'images' || d === 'stages' || d === 'characters' || d === 'icons')) {
        return false;
      }
      return true;
    }

    async function fetchGithubSongs(manualRefresh = false) {
      const btn = document.getElementById('btn-refresh-github-songs');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '↻ SYNCING...';
      }

      try {
        const [files, cachedChartMap] = await Promise.all([
          getGithubSongFiles(),
          manualRefresh ? Promise.resolve(new Map()) : readGhChartCacheMap()
        ]);

        // Match audio and all vocal tracks within the chart's directory.
        const audioMap = new Map();
        const voicesMap = new Map();
        const dirVoicesMap = new Map();
        files.forEach(f => {
          if (/\.(mp3|ogg|wav|m4a)$/i.test(f.path)) {
            const slash = f.path.lastIndexOf('/');
            const directory = slash < 0 ? '' : f.path.slice(0, slash + 1);
            const rawBase = f.path.slice(slash + 1).replace(/\.[^/.]+$/, '');
            const base = rawBase.toLowerCase();
            const audioFile = {
              url: githubSongRawUrl(f.path),
              revision: `${f.path}:${f.sha || f.size || ''}`,
              name: rawBase
            };
            // Matches Voices.ogg, song-voices.ogg, Voices-bf.ogg, Voices-dad.ogg, Voices_2.ogg, etc.
            if (/^voices(?:[-_.].+)?$/i.test(base) || /[-_.]voices(?:[-_.].+)?$/i.test(base)) {
              const key = directory + base.replace(/(?:^|[-_.])voices(?:[-_.].+)?$/i, '');
              if (!voicesMap.has(key)) voicesMap.set(key, audioFile);
              if (!dirVoicesMap.has(directory)) dirVoicesMap.set(directory, []);
              dirVoicesMap.get(directory).push(audioFile);
            } else if (/[-_.]inst$/i.test(base)) {
              audioMap.set(directory + base.replace(/[-_.]inst$/i, ''), audioFile);
            } else {
              audioMap.set(directory + base, audioFile);
            }
          }
        });

        const jsonFiles = files.filter(f => isPotentialChartJsonPath(f.path));
        const loadedCharts = [];
        const newCacheEntries = [];
        let failedCharts = 0;

        const filePayloads = await Promise.all(jsonFiles.map(async jf => {
          const githubKey = `${jf.path}:${jf.sha || jf.size || ''}`;
          if (cachedChartMap.has(githubKey)) {
            return { jf, githubKey, rawText: cachedChartMap.get(githubKey), fromCache: true };
          }
          try {
            const chartRes = await fetch(githubSongRawUrl(jf.path));
            if (!chartRes.ok) throw new Error(`HTTP ${chartRes.status}`);
            const rawText = await chartRes.text();
            return { jf, githubKey, rawText, fromCache: false };
          } catch (err) {
            return { jf, githubKey, error: err };
          }
        }));

        for (const item of filePayloads) {
          const { jf, githubKey, rawText, fromCache, error } = item;
          if (error) {
            failedCharts++;
            console.warn('Skipped invalid GitHub JSON:', jf.path, error);
            continue;
          }
          try {
            const slash = jf.path.lastIndexOf('/');
            const directory = slash < 0 ? '' : jf.path.slice(0, slash);
            const prefix = directory ? `${directory}/` : '';
            const baseName = jf.path.slice(slash + 1).replace(/\.json$/i, '');
            const sharedBase = baseName.replace(/[-_.](easy|normal|hard|erect|nightmare)$/i, '').toLowerCase();
            const matchedAudio = audioMap.get(prefix + baseName.toLowerCase()) || audioMap.get(prefix + sharedBase) || null;
            const matchedVoices = voicesMap.get(prefix + baseName.toLowerCase()) || voicesMap.get(prefix + sharedBase) || null;

            let parsedSong = null;
            if (isCodenameEngineChartText(rawText)) {
              const cn = parseCodenameEngineChart(rawText);
              if (cn && cn.notes.length > 0) {
                parsedSong = {
                  id: `gh-${prefix}${baseName}`,
                  githubKey,
                  isGithub: true,
                  title: baseName.replace(/[-_]+/g, ' '),
                  artist: 'GitHub Community',
                  opponent: cn.opponent || 'Rival',
                  category: 'GitHub Community',
                  difficultyNum: 20,
                  difficultyName: 'Normal',
                  bpm: 150,
                  duration: cn.duration,
                  mediaType: matchedAudio ? 'audio' : 'synth',
                  audioUrl: matchedAudio && matchedAudio.url,
                  voicesUrl: matchedVoices && matchedVoices.url,
                  youtubeId: null,
                  style: 'dad',
                  notes: cn.notes,
                  introDuration: Math.max(0, Number(cn.introDuration) || 0),
                  endingDuration: Math.max(0, Number(cn.endingDuration) || 0),
                  strumLines: cn.strumLines,
                  codenameData: cn.codenameData,
                  disableMiddleScroll: cn.disableMiddleScroll,
                  startBlackout: cn.startBlackout,
                  customCharacters: cn.customCharacters,
                  customStage: null
                };
              }
            } else {
              const data = JSON.parse(rawText);
              if (isVSliceChartData(data)) {
                const diffKeys = getVSliceDifficulties(data);
                diffKeys.forEach(diffKey => {
                  const vs = parseVSliceChart(data, diffKey);
                  if (!vs || vs.notes.length === 0) return;
                  const diffAudio = audioMap.get(`${prefix}${sharedBase}-${diffKey}`) || matchedAudio;
                  const diffVoices = voicesMap.get(`${prefix}${sharedBase}-${diffKey}`) || matchedVoices;
                  const variantSong = {
                    id: `gh-${prefix}${baseName}-${diffKey}`,
                    githubKey,
                    isGithub: true,
                    title: vs.title || baseName.replace(/[-_]+/g, ' '),
                    artist: vs.artist || 'GitHub Community',
                    opponent: vs.opponent,
                    category: 'GitHub Community',
                    difficultyNum: 20,
                    difficultyName: diffKey[0].toUpperCase() + diffKey.slice(1),
                    bpm: vs.bpm,
                    duration: vs.duration,
                    mediaType: diffAudio ? 'audio' : 'synth',
                    audioUrl: diffAudio && diffAudio.url,
                    voicesUrl: diffVoices && diffVoices.url,
                    youtubeId: null,
                    style: 'dad',
                    notes: vs.notes,
                    events: vs.events,
                    customStage: null,
                    githubVersion: JSON.stringify([
                      githubKey,
                      diffAudio ? diffAudio.revision : null,
                      diffVoices ? diffVoices.revision : null
                    ])
                  };
                  loadedCharts.push({
                    baseName: `${sharedBase}-${diffKey}`,
                    directory,
                    song: variantSong
                  });
                });
                parsedSong = null;
              } else if (isPsychSectionChartData(data)) {
                const sfg = parsePsychSectionChart(rawText);
                if (sfg && sfg.notes.length > 0) {
                  parsedSong = {
                    id: `gh-${prefix}${baseName}`,
                    githubKey,
                    isGithub: true,
                    title: sfg.title || baseName.replace(/[-_]+/g, ' '),
                    artist: sfg.artist || 'GitHub Community',
                    opponent: sfg.opponent,
                    category: 'GitHub Community',
                    difficultyNum: 20,
                    difficultyName: 'Normal',
                    bpm: sfg.bpm,
                    duration: sfg.duration,
                    mediaType: matchedAudio ? 'audio' : 'synth',
                    audioUrl: matchedAudio && matchedAudio.url,
                    voicesUrl: matchedVoices && matchedVoices.url,
                    youtubeId: null,
                    style: 'dad',
                    notes: sfg.notes,
                    events: sfg.events,
                    customStage: null
                  };
                }
              } else {
              const notes = (data.n || data.notes || []).map(parseChartNote);
              const strumLines = data.strumLines ? validateStrumLines(data.strumLines) : undefined;
              if (notes.length > 0) {
                const resolvedAudio = normalizeGitHubAudioUrl(data.audioUrl) || (matchedAudio && matchedAudio.url) || null;
                const resolvedVoices = normalizeGitHubAudioUrl(data.voicesUrl) || (matchedVoices && matchedVoices.url) || null;
                const ytId = data.youtubeId || (resolvedAudio ? extractYouTubeID(resolvedAudio) : null);
                parsedSong = {
                  id: `gh-${prefix}${baseName}`,
                  githubKey,
                  isGithub: true,
                  title: data.title || baseName.replace(/[-_]+/g, ' '),
                  artist: data.artist || 'GitHub Community',
                  opponent: data.opponent || 'Rival',
                  category: data.category || 'GitHub Community',
                  difficultyNum: parseImportedDifficultyNum(data.difficultyNum, 20),
                  difficultyName: data.difficultyName || 'Normal',
                  bpm: data.bpm || 120,
                  duration: data.duration || Math.max(45, Math.ceil((notes[notes.length - 1].time + 3000) / 1000)),
                  mediaType: ytId ? 'youtube' : resolvedAudio ? 'audio' : 'synth',
                  audioUrl: resolvedAudio,
                  voicesUrl: resolvedVoices,
                  youtubeId: ytId,
                  style: data.style || 'fresh',
                  synthSeed: normalizeSynthSeed(data.synthSeed),
                  synthArrangement: normalizeSynthArrangement(data.synthArrangement),
                  notes,
                  strumLines,
                  introDuration: Math.max(0, Number(data.introDuration) || 0),
                  endingDuration: Math.max(0, Number(data.endingDuration) || 0),
                  skipCountdownAfterIntro: Boolean(data.skipCountdownAfterIntro),
                  showUiAfterIntro: data.showUiAfterIntro !== false,
                  startIntroNoUi: Boolean(data.startIntroNoUi),
                  initialCamPos: (data.initialCamPos && typeof data.initialCamPos === 'object' && data.initialCamPos.enabled)
                    ? { enabled: true, x: Number(data.initialCamPos.x) || 640, y: Number(data.initialCamPos.y) || 360 }
                    : null,
                  events: Array.isArray(data.events) ? data.events : [],
                  customNoteTypes: Array.isArray(data.customNoteTypes) ? data.customNoteTypes : [],
                  disableMiddleScroll: normalizeDisableMiddleScroll(data.disableMiddleScroll),
                  startBlackout: Boolean(data.startBlackout),
                  startBlackBars: Boolean(data.startBlackBars),
                  spritesOnly: Boolean(data.spritesOnly),
                  unlisted: Boolean(data.unlisted),
                  customLoadingScreen: data.customLoadingScreen ? normalizeCustomLoadingScreen(data.customLoadingScreen) : null,
                  cameraSystemVersion: Number(data.cameraSystemVersion ?? data.customStage?.cameraSystemVersion) === 2 ? 2 : 1,
                  isLegacyCamera: Number(data.cameraSystemVersion ?? data.customStage?.cameraSystemVersion) !== 2,
                  stagePreset: typeof data.stagePreset === 'string' ? data.stagePreset : '',
                  characterPresets: (data.characterPresets && typeof data.characterPresets === 'object') ? data.characterPresets : null,
                  customStage: data.customStage || null,
                  healthIcons: normalizeHealthIcons(data.healthIcons),
                  noteSkin: typeof data.noteSkin === 'string' ? data.noteSkin : '',
                  splashSkin: typeof data.splashSkin === 'string' ? data.splashSkin : '',
                  customNoteSkin: data.customNoteSkin || (typeof data.noteSkin === 'string' ? data.noteSkin : null),
                  customSplashSkin: data.customSplashSkin || (typeof data.splashSkin === 'string' ? data.splashSkin : null),
                  customCharacters: data.customCharacters
                    ? {
                        opponent: data.customCharacters.opponent || null,
                        player: data.customCharacters.player || null,
                        opponentPreset: data.customCharacters.opponentPreset,
                        playerPreset: data.customCharacters.playerPreset,
                        opponentOutline: normalizeCharacterOutline(data.customCharacters.opponentOutline),
                        playerOutline: normalizeCharacterOutline(data.customCharacters.playerOutline),
                        opponentModified: Boolean(data.customCharacters.opponent && data.customCharacters.opponent.length > 0),
                        playerModified: Boolean(data.customCharacters.player && data.customCharacters.player.length > 0),
                        lines: data.customCharacters.lines || {},
                        linesOutline: data.customCharacters.linesOutline || {},
                        spriteSheets: data.customCharacters.spriteSheets || {},
                        characterIcons: normalizeCharacterIcons(data.customCharacters.characterIcons),
                        linesModified: Boolean(data.customCharacters.linesModified)
                      }
                    : null
                };
              }
              }
            }

            if (parsedSong) {
              // Build multi-track audioTracks if JSON provided audioTracks OR folder has 2+ vocal files
              let jsonData = null;
              try { jsonData = JSON.parse(rawText); } catch (_) {}

              if (jsonData && Array.isArray(jsonData.audioTracks) && jsonData.audioTracks.length > 0) {
                parsedSong.audioTracks = jsonData.audioTracks.map((t, idx) => ({
                  ...t,
                  url: normalizeGitHubAudioUrl(t.url) || t.url || (idx === 0 ? parsedSong.audioUrl : '')
                }));
              } else {
                const dirVoices = (dirVoicesMap.get(prefix) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
                if (dirVoices.length > 1) {
                  parsedSong.audioTracks = [
                    ...(parsedSong.audioUrl ? [{
                      id: 'track-inst',
                      name: 'Instrumental',
                      url: parsedSong.audioUrl,
                      strumLineId: '',
                      volume: 1
                    }] : []),
                    ...dirVoices.map((vf, idx) => {
                      const lower = vf.name.toLowerCase();
                      const strumLineId = /(bf|boyfriend|player)/i.test(lower) ? 'player'
                        : /(dad|opp|opponent)/i.test(lower) ? 'opponent'
                        : '';
                      return {
                        id: `track-vocals-${idx + 1}`,
                        name: vf.name,
                        url: vf.url,
                        strumLineId,
                        volume: 1
                      };
                    })
                  ];
                }
              }

              if (Array.isArray(parsedSong.audioTracks) && parsedSong.audioTracks.length > 0 &&
                  typeof syncLegacySongAudioFields === 'function') {
                syncLegacySongAudioFields(parsedSong);
              }

              const dirVoicesRevs = (dirVoicesMap.get(prefix) || []).map(v => v.revision);
              parsedSong.githubVersion = JSON.stringify([
                githubKey,
                matchedAudio && parsedSong.audioUrl === matchedAudio.url ? matchedAudio.revision : null,
                matchedVoices && parsedSong.voicesUrl === matchedVoices.url ? matchedVoices.revision : null,
                dirVoicesRevs
              ]);
              loadedCharts.push({ baseName, directory, song: parsedSong });
            }
            if (!fromCache && typeof rawText === 'string') {
              newCacheEntries.push([githubKey, rawText]);
            }
          } catch (fileErr) {
            failedCharts++;
            console.warn('Skipped invalid GitHub JSON:', jf.path, fileErr);
          }
        }

        if (newCacheEntries.length) {
          writeGhChartCacheEntries(newCacheEntries);
        }

        AppState.githubSongs = groupGithubCharts(loadedCharts);
        if (AppState.options.hideDefaultSongs && AppState.githubSongs.length > 0 &&
            AppState.activeSong && BUILT_IN_SONGS.some(s => s.id === AppState.activeSong.id) &&
            AppState.screen !== 'game' && AppState.screen !== 'editor') {
          const firstGithub = AppState.githubSongs.find(s => !s.unlisted) || AppState.githubSongs[0];
          if (firstGithub) {
            AppState.activeSong = resolvePlayableSong(getPreferredMenuSong(firstGithub));
            AppState.voicesBuffer = null;
            updateActiveSongHeader();
          }
        }
        if (AppState.activeSong && AppState.activeSong.isGithub && AppState.screen !== 'game' && AppState.screen !== 'editor') {
          syncActiveGithubSong();
          updateActiveSongHeader();
        }
        if (AppState.screen === 'menu') {
          refreshMenuSongList();
        }
        if (manualRefresh) {
          SoundEngine.playMenuSFX('confirm');
          showToast(failedCharts
            ? `Synced ${loadedCharts.length} GitHub chart(s); ${failedCharts} failed. See console.`
            : `Synced ${loadedCharts.length} GitHub chart(s)!`, failedCharts ? '#ffe600' : '#26ff6b');
        }
      } catch (err) {
        console.warn('GitHub song sync failed:', err);
        if (manualRefresh) {
          SoundEngine.playMenuSFX('cancel');
          showToast('Could not reach GitHub folder right now.', '#ff3355');
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '↻ SYNC GITHUB';
        }
      }
    }

    document.getElementById('btn-refresh-github-songs').addEventListener('click', () => {
      fetchGithubSongs(true);
    });

    // --- Local Audio File Upload & Optional Cloud Hosting ---
    let selectedLocalAudioFile = null;
    let selectedLocalVoicesFile = null;

    document.getElementById('input-audio-file')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      selectedLocalAudioFile = file;

      const blobUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_.]inst$/i, '');
      const titleInput = document.getElementById('custom-song-title');
      if (!titleInput.value || titleInput.value === 'Custom Funk Track') {
        titleInput.value = cleanName;
      }
      const bpm = parseInt(document.getElementById('custom-song-bpm').value, 10) || 125;
      const existingVoicesUrl = AppState.activeSong ? AppState.activeSong.voicesUrl : null;
      const existingLocalVoicesBlob = AppState.activeSong ? AppState.activeSong.localVoicesBlobUrl : null;

      AppState.activeSong = {
        id: 'local-' + Date.now(),
        title: titleInput.value.trim() || cleanName,
        artist: 'Local Audio File',
        opponent: 'Custom Rival',
        bpm,
        duration: 60,
        mediaType: 'audio',
        audioUrl: blobUrl,
        localBlobUrl: blobUrl,
        voicesUrl: existingVoicesUrl || null,
        localVoicesBlobUrl: existingLocalVoicesBlob || null,
        youtubeId: null,
        notes: []
      };
      const song = AppState.activeSong;

      const statusEl = document.getElementById('upload-file-status');
      const hostBtn = document.getElementById('btn-host-audio-cloud');
      statusEl.textContent = `Inst: ${file.name}`;
      hostBtn.disabled = false;
      hostBtn.textContent = 'OPTIONAL: HOST LINK ☁';

      // Decode audio for duration & peak-based auto-charting
      const buffer = await prepareActiveSongWaveform(file);
      if (AppState.activeSong !== song || song.audioUrl !== blobUrl) return;
      if (buffer) song.duration = Math.ceil(buffer.duration);
      else statusEl.textContent = `Inst: ${file.name} (waveform unavailable)`;

      AppState.activeSong.notes = runAutoChartGenerator(AppState.activeSong, 'normal');
      updateActiveSongHeader();
      SoundEngine.playMenuSFX('confirm');
      showToast(`Loaded "${file.name}" (${AppState.activeSong.notes.length} notes)!`, '#26ff6b');
    });

    document.getElementById('input-voices-file')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      selectedLocalVoicesFile = file;
      const blobUrl = URL.createObjectURL(file);
      if (!AppState.activeSong) AppState.activeSong = JSON.parse(JSON.stringify(BUILT_IN_SONGS[0]));
      AppState.activeSong.voicesUrl = blobUrl;
      AppState.activeSong.localVoicesBlobUrl = blobUrl;
      document.getElementById('upload-voices-status').textContent = `Voices: ${file.name}`;
      try {
        const ctx = SoundEngine.ensureContext();
        if (ctx) {
          AppState.voicesBuffer = await ctx.decodeAudioData(await file.arrayBuffer());
          if (!AppState.waveformPeaks) AppState.waveformPeaks = buildWaveformPeaksFromBuffer(AppState.voicesBuffer, 100);
        }
      } catch (_) {}
      SoundEngine.playMenuSFX('confirm');
      showToast(`Attached optional Voices track: "${file.name}"!`, '#ff2a85');
    });

    document.getElementById('btn-host-audio-cloud').addEventListener('click', async () => {
      const file = selectedLocalAudioFile;
      if (!file) return;

      const btn = document.getElementById('btn-host-audio-cloud');
      const statusEl = document.getElementById('upload-file-status');
      btn.disabled = true;
      btn.textContent = 'UPLOADING...';
      statusEl.textContent = `Uploading ${file.name} to cloud host...`;

      try {
        let hostedUrl = null;
        try {
          const fd = new FormData();
          fd.append('reqtype', 'fileupload');
          fd.append('fileToUpload', file);
          const res = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd });
          if (res.ok) {
            const text = (await res.text()).trim();
            if (text.startsWith('https://')) hostedUrl = text;
          }
        } catch (_) {}

        if (!hostedUrl) {
          const fd2 = new FormData();
          fd2.append('file', file);
          const res2 = await fetch('https://tmpfiles.org/api/v1/upload', { method: 'POST', body: fd2 });
          if (res2.ok) {
            const json = await res2.json();
            if (json && json.data && json.data.url) {
              hostedUrl = json.data.url.replace('tmpfiles.org/', 'tmpfiles.org/dl/');
            }
          }
        }

        if (!hostedUrl) {
          throw new Error('Could not reach free hosting server');
        }

        // Attach the permanent cloud URL to the active song so Share/Export embeds it!
        const previousAudioUrl = AppState.activeSong.audioUrl;
        AppState.activeSong.audioUrl = hostedUrl;
        AppState.activeSong.mediaType = 'audio';
        if (selectedLocalAudioFile === file && previousAudioUrl === AppState.activeSong.localBlobUrl) {
          reuseSongAudioForUrl(previousAudioUrl, hostedUrl);
        }
        document.getElementById('input-media-url').value = hostedUrl;

        if (selectedLocalVoicesFile) {
          try {
            const fd = new FormData();
            fd.append('reqtype', 'fileupload');
            fd.append('fileToUpload', selectedLocalVoicesFile);
            const res = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd });
            if (res.ok) {
              const voicesUrl = (await res.text()).trim();
              if (voicesUrl.startsWith('https://')) {
                AppState.activeSong.voicesUrl = voicesUrl;
                document.getElementById('input-voices-url').value = voicesUrl;
                document.getElementById('upload-voices-status').textContent = 'Voices Hosted ✓';
              }
            }
          } catch (_) {}
        }
        document.getElementById('upload-url-status').textContent = `Cloud Link Attached: ${hostedUrl}`;
        statusEl.textContent = `Hosted! Link embedded for JSON sharing.`;
        btn.textContent = 'LINK EMBEDDED ✓';
        updateActiveSongHeader();
        generateShareExportCode();
        SoundEngine.playMenuSFX('confirm');
        showToast('Audio hosted! Your Share Code & JSON now include the audio link!', '#26ff6b');
      } catch (err) {
        // Keep local blob playback intact if optional hosting fails or is blocked
        if (AppState.activeSong && AppState.activeSong.localBlobUrl) {
          AppState.activeSong.audioUrl = AppState.activeSong.localBlobUrl;
        }
        if (AppState.activeSong && AppState.activeSong.localVoicesBlobUrl) {
          AppState.activeSong.voicesUrl = AppState.activeSong.localVoicesBlobUrl;
        }
        btn.disabled = false;
        btn.textContent = 'OPTIONAL: HOST LINK ☁';
        statusEl.textContent = `Ready locally: ${file.name} (Cloud host unavailable — still works locally!)`;
        SoundEngine.playMenuSFX('cancel');
        showToast('Cloud upload skipped/blocked — your local audio still works normally!', '#ffe600');
      }
    });

    // --- Video / Audio URL Loader ---
    document.getElementById('btn-load-url').addEventListener('click', async () => {
      const mediaInput = document.getElementById('input-media-url');
      const voicesInput = document.getElementById('input-voices-url');
      const existingTracks = Array.isArray(AppState.activeSong?.audioTracks)
        ? AppState.activeSong.audioTracks.map(t => ({ ...t }))
        : null;

      const rawInputUrl = (mediaInput ? mediaInput.value : (existingTracks?.[0]?.url || '')).trim();
      if (!rawInputUrl) {
        showInvalidAudioError('Please paste a valid YouTube or MP3/OGG URL first.');
        return;
      }
      const url = normalizeGitHubAudioUrl(rawInputUrl);
      if (mediaInput) mediaInput.value = url;

      const rawVoicesUrl = (voicesInput ? voicesInput.value : (existingTracks?.[1]?.url || AppState.activeSong?.voicesUrl || '')).trim();
      const voicesUrl = rawVoicesUrl ? normalizeGitHubAudioUrl(rawVoicesUrl) : null;
      if (voicesUrl && voicesInput) voicesInput.value = voicesUrl;

      const title = document.getElementById('custom-song-title')?.value.trim() || 'Linked Custom Track';
      const bpm = parseInt(document.getElementById('custom-song-bpm')?.value, 10) || 125;
      const ytId = extractYouTubeID(url);

      if (existingTracks && existingTracks.length > 0) {
        existingTracks[0].url = url;
        if (existingTracks[1]) existingTracks[1].url = voicesUrl || '';
        else if (voicesUrl) {
          existingTracks.push({ id: 'track-vocals', name: 'Vocals', url: voicesUrl, strumLineId: 'player', volume: 1 });
        }
      }

      if (ytId) {
        AppState.activeSong = {
          id: 'yt-' + ytId,
          title,
          artist: 'YouTube Stream',
          opponent: 'Stream Rival',
          bpm,
          duration: 120,
          mediaType: 'youtube',
          youtubeId: ytId,
          audioUrl: url,
          voicesUrl,
          ...(existingTracks ? { audioTracks: existingTracks } : {}),
          notes: []
        };
        prepareActiveSongWaveform();
        const check = await validateActiveMedia();
        if (!check.valid) {
          const statusEl = document.getElementById('upload-url-status');
          if (statusEl) statusEl.textContent = 'Invalid YouTube Video / Blocked';
          showInvalidAudioError(check.reason);
          return;
        }
        const statusEl = document.getElementById('upload-url-status');
        if (statusEl) statusEl.textContent = `YouTube Video ID: ${ytId}`;
        showToast('YouTube link loaded! Auto-charted to BPM grid.', '#26ff6b');
      } else {
        AppState.activeSong = {
          id: 'url-' + Date.now(),
          title,
          artist: 'Web Audio Link',
          opponent: 'Net Rival',
          bpm,
          duration: 120,
          mediaType: 'audio',
          audioUrl: url,
          voicesUrl,
          youtubeId: null,
          ...(existingTracks ? { audioTracks: existingTracks } : {}),
          notes: []
        };
        prepareActiveSongWaveform();
        const check = await validateActiveMedia();
        if (!check.valid) {
          const statusEl = document.getElementById('upload-url-status');
          if (statusEl) statusEl.textContent = 'Invalid Audio Link';
          showInvalidAudioError(check.reason);
          return;
        }
        const statusEl = document.getElementById('upload-url-status');
        if (statusEl) statusEl.textContent = `Inst URL Ready${voicesUrl ? ' + Voices' : ''}`;
        showToast(`Audio link loaded${voicesUrl ? ' with Voices track' : ''}!`, '#00f0ff');
      }

      AppState.activeSong.notes = runAutoChartGenerator(AppState.activeSong, 'normal', false);
      updateActiveSongHeader();
    });

    // --- Auto-Chart Generator (Audio Energy Peak Analysis + BPM Quantization) ---
    function runAutoChartGenerator(song, densityMode = 'normal', useAudio = true) {
      const bpm = song.bpm || 125;
      const stepSec = (60 / bpm) / (densityMode === 'easy' ? 2 : densityMode === 'normal' ? 4 : 8);
      const duration = song.duration || 60;
      const notes = [];

      // If we have decoded PCM samples from an uploaded audio file, detect energy peaks!
      if (useAudio && AppState.audioBuffer && song.mediaType === 'audio') {
        const channel = AppState.audioBuffer.getChannelData(0);
        const sampleRate = AppState.audioBuffer.sampleRate;
        const stepSamples = Math.floor(stepSec * sampleRate);
        const totalSteps = Math.floor(channel.length / stepSamples);

        // Compute average RMS energy
        const energies = [];
        let sumEnergy = 0;
        for (let s = 0; s < totalSteps; s++) {
          let sum = 0;
          const start = s * stepSamples;
          for (let i = 0; i < stepSamples; i += 16) {
            const val = channel[start + i] || 0;
            sum += val * val;
          }
          const rms = Math.sqrt(sum / (stepSamples / 16));
          energies.push(rms);
          sumEnergy += rms;
        }
        const avgEnergy = (sumEnergy / Math.max(1, totalSteps)) * (densityMode === 'hard' ? 0.75 : 1.05);

        let lastLane = 0;
        for (let s = 4; s < totalSteps - 4; s++) {
          if (energies[s] > avgEnergy && energies[s] >= energies[s - 1]) {
            const timeMs = Math.round(s * stepSec * 1000);
            const side = Math.floor(s / 16) % 2; // Alternate 16-step call & response between CPU and BF!
            const lane = (lastLane + 1 + Math.floor(energies[s] * 17)) % 4;
            lastLane = lane;
            const sustain = (energies[s] > avgEnergy * 1.65 && densityMode !== 'hard') ? Math.round(stepSec * 2000) : 0;
            notes.push({ time: timeMs, lane, side, sustain });
          }
        }
        if (notes.length >= 8) return notes;
      }

      // Fallback / URL / YouTube BPM-quantized pattern generator
      return generateBuiltInChart(bpm, Math.min(duration, 120), 'fresh', densityMode);
    }

    document.getElementById('btn-generate-autochart').addEventListener('click', () => {
      const title = document.getElementById('custom-song-title').value.trim();
      const bpm = parseInt(document.getElementById('custom-song-bpm').value, 10);
      if (title) AppState.activeSong.title = title;
      if (bpm >= 40 && bpm <= 320) AppState.activeSong.bpm = bpm;

      const density = document.getElementById('autochart-density').value;
      AppState.activeSong.notes = runAutoChartGenerator(AppState.activeSong, density);
      updateActiveSongHeader();
      SoundEngine.playMenuSFX('confirm');
      showToast(`Generated ${AppState.activeSong.notes.length} notes!`, '#ff2a85');
    });

    document.getElementById('btn-upload-to-editor').addEventListener('click', async () => {
      const title = document.getElementById('custom-song-title').value.trim();
      const bpm = parseInt(document.getElementById('custom-song-bpm').value, 10);
      if (title) AppState.activeSong.title = title;
      if (bpm >= 40 && bpm <= 320) AppState.activeSong.bpm = bpm;
      const check = await validateActiveMedia();
      if (!check.valid) {
        showInvalidAudioError(check.reason);
        return;
      }
      openChartEditorWithLoading(AppState.activeSong);
    });

    document.getElementById('btn-upload-play-now').addEventListener('click', () => {
      const title = document.getElementById('custom-song-title').value.trim();
      const bpm = parseInt(document.getElementById('custom-song-bpm').value, 10);
      if (title) AppState.activeSong.title = title;
      if (bpm >= 40 && bpm <= 320) AppState.activeSong.bpm = bpm;
      startGameplay();
    });

    // --- Share & Import Chart Codec ---
    function parseImportedDifficultyNum(rawVal, fallback = 15) {
      if (typeof rawVal === 'string') {
        const trimmed = rawVal.trim();
        if (ALLOWED_NON_NUMERIC_DIFFS.has(trimmed)) return trimmed;
        if (/^\d+$/.test(trimmed)) return Math.min(99, Math.max(0, parseInt(trimmed, 10)));
      } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        return Math.min(99, Math.max(0, Math.floor(rawVal)));
      }
      return fallback;
    }

    function getShareChartPayload(s) {
      const payload = {
        v: 1,
        title: s.title,
        opponent: s.opponent || 'Rival',
        category: s.category || 'Custom Mods',
        difficultyNum: parseImportedDifficultyNum(s.difficultyNum, 15),
        difficultyName: s.difficultyName || 'Normal',
        bpm: s.bpm,
        duration: s.duration,
        mediaType: s.mediaType === 'audio' && s.audioUrl && s.audioUrl.startsWith('blob:') ? 'synth' : s.mediaType,
        audioUrl: s.audioUrl && !s.audioUrl.startsWith('blob:') ? s.audioUrl : null,
        voicesUrl: s.voicesUrl && !s.voicesUrl.startsWith('blob:') ? s.voicesUrl : null,
        youtubeId: s.youtubeId || null,
        style: s.style || 'fresh',
        // Compact note tuples: [timeMs, lane, side, sustain]
        n: s.notes.map(serializeChartNote)
      };
      if (Array.isArray(s.events) && s.events.length) payload.events = s.events;
      if (Array.isArray(s.customNoteTypes) && s.customNoteTypes.length) payload.customNoteTypes = s.customNoteTypes;
      if (Array.isArray(s.strumLines)) payload.strumLines = s.strumLines;
      if (Array.isArray(s.audioTracks) && s.audioTracks.length) {
        payload.audioTracks = s.audioTracks
          .filter(t => t && (!t.url || !t.url.startsWith('blob:')))
          .map(t => ({ ...t }));
      }
      if (s.disableMiddleScroll) payload.disableMiddleScroll = true;
      if (s.startBlackout) payload.startBlackout = true;
      if (s.startBlackBars) payload.startBlackBars = true;
      if (s.spritesOnly) payload.spritesOnly = true;
      if (s.unlisted) payload.unlisted = true;
      if (s.customLoadingScreen && (s.customLoadingScreen.enabled || s.customLoadingScreen.imageUrl || (s.customLoadingScreen.bgColor && s.customLoadingScreen.bgColor !== '#000000'))) {
        payload.customLoadingScreen = normalizeCustomLoadingScreen(s.customLoadingScreen);
      }
      const introDuration = Math.max(0, Number(s.introDuration) || 0);
      const endingDuration = Math.max(0, Number(s.endingDuration) || 0);
      if (introDuration > 0) payload.introDuration = introDuration;
      if (endingDuration > 0) payload.endingDuration = endingDuration;
      if (s.skipCountdownAfterIntro) payload.skipCountdownAfterIntro = true;
      if (s.showUiAfterIntro === false) payload.showUiAfterIntro = false;
      if (s.startIntroNoUi) payload.startIntroNoUi = true;
      if (s.initialCamPos && s.initialCamPos.enabled &&
          Number.isFinite(Number(s.initialCamPos.x)) && Number.isFinite(Number(s.initialCamPos.y))) {
        payload.initialCamPos = {
          enabled: true,
          x: Number(s.initialCamPos.x),
          y: Number(s.initialCamPos.y)
        };
      }
      if (s.codenameData) payload.codenameData = s.codenameData;
      if (s.style === 'overdrive' || s.synthArrangement) payload.synthSeed = normalizeSynthSeed(s.synthSeed);
      if (s.synthArrangement) payload.synthArrangement = normalizeSynthArrangement(s.synthArrangement);
      if (s.healthIcons) payload.healthIcons = s.healthIcons;
      const noteSkinName = typeof s.customNoteSkin === 'string'
        ? s.customNoteSkin
        : (s.customNoteSkin && s.customNoteSkin.name ? s.customNoteSkin.name : (s.noteSkin || ''));
      const splashSkinName = typeof s.customSplashSkin === 'string'
        ? s.customSplashSkin
        : (s.customSplashSkin && s.customSplashSkin.name ? s.customSplashSkin.name : (s.splashSkin || ''));
      const guiCatalog = (typeof FunkinNoteSprites !== 'undefined' && Array.isArray(FunkinNoteSprites.guiJsonCatalog))
        ? FunkinNoteSprites.guiJsonCatalog
        : [];
      const matchedNoteGui = noteSkinName
        ? guiCatalog.find(e => e.kind === 'note' && e.name.toLowerCase() === noteSkinName.toLowerCase())
        : null;
      const matchedSplashGui = splashSkinName
        ? guiCatalog.find(e => e.kind === 'splash' && (e.name.toLowerCase() === splashSkinName.toLowerCase() || e.baseName.toLowerCase() === splashSkinName.toLowerCase()))
        : null;

      if (matchedNoteGui) {
        payload.noteSkin = matchedNoteGui.name;
      } else if (noteSkinName && noteSkinName !== 'Custom Note Skin') {
        payload.noteSkin = noteSkinName;
      } else if (s.customNoteSkin && typeof s.customNoteSkin === 'object') {
        payload.customNoteSkin = s.customNoteSkin;
      }

      if (matchedSplashGui) {
        payload.splashSkin = matchedSplashGui.name;
      } else if (splashSkinName && splashSkinName !== 'Custom Note Splash') {
        payload.splashSkin = splashSkinName;
      } else if (s.customSplashSkin && typeof s.customSplashSkin === 'object') {
        payload.customSplashSkin = s.customSplashSkin;
      }

      // Link to external stage JSON by unique presetId/path if matched in GitHub catalog; otherwise embed customStage
      let linkedStageRef = typeof s.stagePreset === 'string' ? s.stagePreset.trim() : '';
      if (s.customStage && typeof githubPresetCatalog !== 'undefined') {
        const stageMatch = findGithubCatalogMatch(
          githubPresetCatalog.stages,
          s.customStage.presetId || linkedStageRef || s.customStage.stageName || ''
        );
        if (stageMatch) linkedStageRef = stageMatch.id;
      }
      if (linkedStageRef) {
        payload.stagePreset = linkedStageRef;
      } else if (s.customStage && s.customStage.modified) {
        payload.customStage = s.customStage;
      }

      // Link each character slot to its exact GitHub character presetId/path; only embed unlinked custom slots
      const linkedChars = { ...(s.characterPresets && typeof s.characterPresets === 'object' ? s.characterPresets : {}) };
      const allTargets = new Set([
        'opponent',
        'player',
        ...Object.keys(s.customCharacters?.spriteSheets || {}),
        ...Object.keys(s.customCharacters?.meta || {}),
        ...Object.keys(s.customCharacters?.lines || {})
      ]);
      allTargets.forEach(target => {
        if (String(target).startsWith('cov-')) {
          delete linkedChars[target];
          return;
        }
        const meta = s.customCharacters?.meta?.[target];
        const sheet = s.customCharacters?.spriteSheets?.[target];
        const candidateRef = meta?.presetId || sheet?.presetId || linkedChars[target] || meta?.characterName || sheet?.characterName || '';
        if (candidateRef && typeof githubPresetCatalog !== 'undefined') {
          const charMatch = findGithubCatalogMatch(githubPresetCatalog.characters, candidateRef);
          if (charMatch) linkedChars[target] = charMatch.id;
        }
      });

      if (Object.keys(linkedChars).length > 0) {
        payload.characterPresets = linkedChars;
      }

      if (s.customCharacters) {
        const cc = {};
        if (!linkedChars.opponent && s.customCharacters.opponent && s.customCharacters.opponent.length > 0 && s.customCharacters.opponentModified) {
          cc.opponent = s.customCharacters.opponent;
          cc.opponentPreset = s.customCharacters.opponentPreset;
        }
        if (!linkedChars.player && s.customCharacters.player && s.customCharacters.player.length > 0 && s.customCharacters.playerModified) {
          cc.player = s.customCharacters.player;
          cc.playerPreset = s.customCharacters.playerPreset;
        }
        if (hasCharacterOutlineSettings(s.customCharacters.opponentOutline)) cc.opponentOutline = s.customCharacters.opponentOutline;
        if (hasCharacterOutlineSettings(s.customCharacters.playerOutline)) cc.playerOutline = s.customCharacters.playerOutline;
        if (s.customCharacters.lines && Object.keys(s.customCharacters.lines).length) {
          const unlinkedLines = {};
          Object.entries(s.customCharacters.lines).forEach(([k, v]) => {
            if (!linkedChars[k]) unlinkedLines[k] = v;
          });
          if (Object.keys(unlinkedLines).length) {
            cc.lines = unlinkedLines;
            cc.linesModified = Boolean(s.customCharacters.linesModified);
          }
        }
        if (s.customCharacters.linesOutline && Object.keys(s.customCharacters.linesOutline).length) {
          cc.linesOutline = s.customCharacters.linesOutline;
        }
        if (s.customCharacters.spriteSheets && Object.keys(s.customCharacters.spriteSheets).length) {
          const unlinkedSheets = {};
          Object.entries(s.customCharacters.spriteSheets).forEach(([k, v]) => {
            if (!linkedChars[k] && v) {
              unlinkedSheets[k] = typeof sanitizeSpriteSheetForExport === 'function'
                ? sanitizeSpriteSheetForExport(v)
                : v;
            }
          });
          if (Object.keys(unlinkedSheets).length) cc.spriteSheets = unlinkedSheets;
        }
        if (s.customCharacters.characterIcons && Object.keys(s.customCharacters.characterIcons).length) {
          cc.characterIcons = s.customCharacters.characterIcons;
        }
        if (cc.opponent || cc.player || cc.opponentOutline || cc.playerOutline ||
            cc.lines || cc.linesOutline || cc.spriteSheets || cc.characterIcons) {
          payload.customCharacters = cc;
        }
      }
      return payload;
    }

    function generateShareExportCode() {
      const payload = getShareChartPayload(AppState.activeSong);
      const jsonStr = JSON.stringify(payload);
      // Pretty-printed JSON with each note tuple formatted cleanly on its own line
      const prettyJsonStr = JSON.stringify(payload, null, 2).replace(
        /\[\s+(-?\d+),\s+(-?\d+),\s+(-?\d+),\s+(-?\d+)\s+\]/g,
        '[$1, $2, $3, $4]'
      );
      const b64 = btoa(unescape(encodeURIComponent(jsonStr)));
      const code = `FNF_CHART_V1:${b64}`;
      document.getElementById('share-export-box').value = code;
      return { code, jsonStr, prettyJsonStr };
    }

    document.getElementById('btn-copy-share-code').addEventListener('click', () => {
      const { jsonStr } = generateShareExportCode();
      const box = document.getElementById('share-export-box');
      box.select();
      if (!document.execCommand('copy')) {
        showToast('Could not copy the chart code. Select and copy it manually.', '#ff3355');
        return;
      }
      markStudioChartSaved(AppState.activeSong, jsonStr);
      SoundEngine.playMenuSFX('confirm');
      showToast('Chart Share Code copied to clipboard!', '#00f0ff');
    });

    document.getElementById('btn-download-json').addEventListener('click', () => {
      const { jsonStr, prettyJsonStr } = generateShareExportCode();
      const blob = new Blob([prettyJsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${AppState.activeSong.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_chart.json`;
      a.click();
      URL.revokeObjectURL(url);
      markStudioChartSaved(AppState.activeSong, jsonStr);
      showToast('Downloaded readable .JSON chart file!', '#ffe600');
    });

    // Export current chart in Codename Engine JSON format (strumLines)
    function exportCodenameEngineJSON() {
      const s = AppState.activeSong;
      const lines = getSongStrumLines(s).filter(line =>
        line.visible !== false && !(line.codenameData && line.codenameData.visible === false));
      if (!lines.length) {
        showToast('Cannot export a Codename chart without a visible strumline.', '#ff3355');
        return;
      }
      const codenameLines = lines.map((line, index) => {
        const lineNotes = s.notes.filter(note => {
          const noteLine = getNoteStrumLine(note, s) ||
            lines.find(candidate => isPlayerStrumLine(candidate) === (getNoteSide(note, s) === 1)) ||
            lines[0];
          return noteLine.id === line.id;
        }).map(note => ({
          ...(note.codenameData || {}),
          id: note.lane % 4,
          sLen: note.sustain || 0,
          time: note.time,
          type: note.type === 'no-animation' ? 'no-animation' : (note.codenameType ?? 0)
        }));
        const characterName = line.characterName ||
          (line.attachment === 'player' ? 'bf' : line.attachment === 'opponent'
            ? (s.opponent || line.preset || 'dad').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'dad'
            : line.preset || 'dad');
        return {
          ...(line.codenameData || {}),
          strumLineId: line.id,
          attachment: line.attachment,
          playable: line.playable,
          preset: line.preset,
          keyCount: 4, strumScale: 1,
          position: line.attachment === 'player' ? 'boyfriend' : line.attachment === 'opponent' ? 'dad' : 'custom',
          notes: lineNotes, characters: [characterName], type: line.attachment === 'player' ? 1 : 0,
          visible: true, strumSpacing: 1, strumPos: [0, 50],
          strumLinePos: line.codenameData && line.codenameData.strumLinePos !== undefined
            ? line.codenameData.strumLinePos
            : line.id === 'opponent' ? 0.25 : line.id === 'player' ? 0.75 : (line.x ?? 0.5),
          vocalsSuffix: ''
        };
      });

      const codenameChart = {
        ...(s.codenameData || {}),
        codenameChart: true,
        strumLines: codenameLines,
        scrollSpeed: AppState.options.scrollSpeed || 1.0,
      };
      const introDuration = Math.max(0, Number(s.introDuration) || 0);
      const endingDuration = Math.max(0, Number(s.endingDuration) || 0);
      if (introDuration > 0) codenameChart.fnfWebIntroDuration = introDuration;
      if (endingDuration > 0) codenameChart.fnfWebEndingDuration = endingDuration;
      if (s.customCharacters) codenameChart.fnfWebCustomCharacters = s.customCharacters;
      if (s.disableMiddleScroll) codenameChart.fnfWebDisableMiddleScroll = true;
      if (s.startBlackout) codenameChart.fnfWebStartBlackout = true;

      const jsonStr = JSON.stringify(codenameChart, null, '\t');
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${s.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_codename.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Downloaded Codename Engine .JSON!', '#00f0ff');
    }

    document.getElementById('btn-export-codename').addEventListener('click', exportCodenameEngineJSON);

    // Helper: Parse Codename Engine JSON (handles both complete and truncated JSON pastes)
    function parseCodenameEngineChart(rawText) {
      let data = null;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        // Attempt graceful recovery if a large Codename Engine JSON paste was truncated at the end
        const strumIdx = rawText.indexOf('"strumLines"');
        if (strumIdx === -1) throw e;
        const arrStart = rawText.indexOf('[', strumIdx);
        if (arrStart === -1) throw e;

        const strumLines = [];
        let cursor = arrStart + 1;
        while (cursor < rawText.length) {
          const objStart = rawText.indexOf('{', cursor);
          if (objStart === -1) break;

          // Extract balanced strumline object or salvage notes array inside an incomplete strumline
          let depth = 0;
          let inStr = false;
          let escape = false;
          let objEnd = -1;

          for (let i = objStart; i < rawText.length; i++) {
            const ch = rawText[i];
            if (escape) { escape = false; continue; }
            if (ch === '\\') { escape = true; continue; }
            if (ch === '"') { inStr = !inStr; continue; }
            if (!inStr) {
              if (ch === '{') depth++;
              else if (ch === '}') {
                depth--;
                if (depth === 0) { objEnd = i; break; }
              }
            }
          }

          if (objEnd !== -1) {
            try {
              strumLines.push(JSON.parse(rawText.slice(objStart, objEnd + 1)));
            } catch (_) {}
            cursor = objEnd + 1;
          } else {
            // Salvage truncated strumline (e.g. player strumline cut off mid-notes array)
            const partial = rawText.slice(objStart);
            const posMatch = partial.match(/"position"\s*:\s*"([^"]+)"/);
            const charsMatch = partial.match(/"characters"\s*:\s*\[([^\]]*)\]/);
            const notesKeyIdx = partial.indexOf('"notes"');
            const salvagedNotes = [];

            if (notesKeyIdx !== -1) {
              const notesArrStart = partial.indexOf('[', notesKeyIdx);
              if (notesArrStart !== -1) {
                const noteRegex = /\{[^{}]*"time"\s*:\s*[\d.]+[^{}]*\}/g;
                let m;
                while ((m = noteRegex.exec(partial.slice(notesArrStart))) !== null) {
                  try { salvagedNotes.push(JSON.parse(m[0])); } catch (_) {}
                }
              }
            }

            let characters = [];
            if (charsMatch) {
              try { characters = JSON.parse(`[${charsMatch[1]}]`); } catch (_) {}
            }

            strumLines.push({
              position: posMatch ? posMatch[1] : 'boyfriend',
              characters,
              notes: salvagedNotes
            });
            break;
          }
        }

        if (strumLines.length === 0) throw e;
        data = { strumLines };
      }

      if (!data || !Array.isArray(data.strumLines)) return null;

      const convertedNotes = [];
      let detectedOpponent = null;
      let maxTimeMs = 0;
      const codenameData = { ...data };
      delete codenameData.strumLines;
      let customCharacters = codenameData.fnfWebCustomCharacters || null;
      delete codenameData.fnfWebCustomCharacters;
      const introDuration = Math.max(0, Number(codenameData.fnfWebIntroDuration ?? codenameData.introDuration) || 0);
      delete codenameData.fnfWebIntroDuration;
      delete codenameData.introDuration;
      const endingDuration = Math.max(0, Number(codenameData.fnfWebEndingDuration ?? codenameData.endingDuration) || 0);
      delete codenameData.fnfWebEndingDuration;
      delete codenameData.endingDuration;
      const disableMiddleScroll = normalizeDisableMiddleScroll(codenameData.fnfWebDisableMiddleScroll);
      delete codenameData.fnfWebDisableMiddleScroll;
      const startBlackout = Boolean(codenameData.fnfWebStartBlackout);
      delete codenameData.fnfWebStartBlackout;
      const sourceLines = data.strumLines.map((sl, index) => {
        if (!sl || typeof sl !== 'object' || Array.isArray(sl)) {
          throw new Error(`Codename strumline ${index + 1} must be an object.`);
        }
        const pos = String(sl.position || '').toLowerCase().trim();
        const chars = Array.isArray(sl.characters) ? sl.characters.map(c => String(c).toLowerCase().trim()) : [];
        const hasBfChar = chars.some(c => c === 'bf' || c.startsWith('bf-') || c === 'boyfriend');
        const playerPosition = pos === 'boyfriend' || pos === 'bf' || pos === 'player';
        const opponentPosition = pos === 'dad' || pos === 'opponent';
        const player = playerPosition || (!pos && (hasBfChar || index === 1));
        const opponent = !player && (opponentPosition || (!pos && index === 0));
        const inferredAttachment = player ? 'player' : opponent ? 'opponent' : 'custom';
        const attachment = ['opponent', 'player', 'custom'].includes(sl.attachment) ? sl.attachment : inferredAttachment;
        const preset = hasBfChar ? 'bf' : chars.some(c => c.includes('spooky') || c.includes('skid')) ? 'spooky' : 'dad';
        return { source: sl, index, line: {
          attachment, x: Number.isFinite(sl.strumLinePos) ? Math.max(0, Math.min(1, sl.strumLinePos))
            : (attachment === 'opponent' ? 0.24 : attachment === 'player' ? 0.76 : 0.5),
          playable: attachment === 'player' || (attachment === 'custom' && sl.playable === true), preset: sl.preset || preset,
          characterName: chars[0] || preset,
          codenameData: (() => { const copy = { ...sl }; delete copy.notes; return copy; })()
        } };
      });

      const visibleSourceLines = sourceLines.filter(entry => entry.source.visible !== false);
      if (!visibleSourceLines.length) throw new Error('Codename chart has no visible strumlines.');
      if (visibleSourceLines.length > MAX_STRUMLINES) {
        throw new Error(`Codename chart has ${visibleSourceLines.length} visible lines; this editor supports at most ${MAX_STRUMLINES}.`);
      }
      const assignedRoleIds = new Set();
      visibleSourceLines.forEach(entry => {
        const attachment = entry.line.attachment;
        entry.line.id = entry.source.strumLineId ||
          (attachment !== 'custom' && !assignedRoleIds.has(attachment)
            ? attachment : `codename-${entry.index + 1}`);
        if (attachment !== 'custom') assignedRoleIds.add(attachment);
      });
      const canonicalLines = visibleSourceLines.map(entry => entry.line);
      const hiddenLineIds = new Set(sourceLines
        .filter(entry => entry.source.visible === false)
        .map(entry => entry.source.strumLineId || `codename-${entry.index + 1}`));
      if (customCharacters && typeof customCharacters === 'object') {
        customCharacters = { ...customCharacters };
        ['lines', 'linesOutline', 'characterIcons'].forEach(key => {
          if (!customCharacters[key] || typeof customCharacters[key] !== 'object') return;
          const visibleCharacters = { ...customCharacters[key] };
          hiddenLineIds.forEach(id => { delete visibleCharacters[id]; });
          customCharacters[key] = visibleCharacters;
        });
        if (customCharacters.characterIcons && typeof normalizeCharacterIcons === 'function') {
          customCharacters.characterIcons = normalizeCharacterIcons(customCharacters.characterIcons);
        }
      }

      visibleSourceLines.forEach((entry, slIdx) => {
        const sl = entry.source;
        const line = canonicalLines[slIdx];
        const side = isPlayerStrumLine(line) ? 1 : 0;

        if (line.attachment === 'opponent' && !detectedOpponent && sl.characters && sl.characters.length > 0) {
          detectedOpponent = String(sl.characters[0]);
        }

        if (Array.isArray(sl.notes)) {
          sl.notes.forEach(n => {
            if (typeof n.time !== 'number' || typeof n.id !== 'number') return;
            const time = Math.round(n.time);
            const sustain = Math.max(0, Math.round(n.sLen || 0));
            const lane = ((n.id % 4) + 4) % 4;
            if (time + sustain > maxTimeMs) maxTimeMs = time + sustain;
            const converted = { time, lane, side, sustain, lineId: line.id };
            if (n.type !== undefined) {
              converted.codenameType = n.type;
              if (n.type === 'no-animation') converted.type = 'no-animation';
            }
            const codenameData = { ...n };
            ['time', 'id', 'sLen', 'type'].forEach(key => delete codenameData[key]);
            if (Object.keys(codenameData).length) converted.codenameData = codenameData;
            convertedNotes.push(converted);
          });
        }
      });

      convertedNotes.sort((a, b) => a.time - b.time);
      return {
        notes: convertedNotes,
        strumLines: validateStrumLines(canonicalLines),
        codenameData,
        customCharacters,
        introDuration,
        endingDuration,
        disableMiddleScroll,
        startBlackout,
        opponent: detectedOpponent || 'Rival',
        duration: Math.max(60, Math.ceil(maxTimeMs / 1000) + 3),
        scrollSpeed: typeof data.scrollSpeed === 'number' ? data.scrollSpeed : null
      };
    }

    function isPsychSectionChartData(data) {
      if (!data || typeof data !== 'object') return false;
      const root = data.song && typeof data.song === 'object' && !Array.isArray(data.song) ? data.song : data;
      return Array.isArray(root.sections || root.notes) &&
        (root.sections || root.notes).some(sec => sec && Array.isArray(sec.sectionNotes));
    }

    function parsePsychSectionChart(rawText) {
      const parsed = JSON.parse(rawText);
      const data = parsed.song && typeof parsed.song === 'object' && !Array.isArray(parsed.song) ? parsed.song : parsed;
      const sections = Array.isArray(data.sections) ? data.sections : (Array.isArray(data.notes) ? data.notes : null);
      if (!sections) return null;

      const formatStr = String(data.format || parsed.format || '').toLowerCase();
      const isPsychV1 = formatStr === 'psych_v1' || formatStr === 'psych_v1_convert' || formatStr.startsWith('psych_v1');
      const flippedNotes = Boolean(data.flippedNotes);
      const convertedNotes = [];
      const convertedEvents = [];
      let maxTimeMs = 0;
      let runningTimeMs = 0;
      let currentBpm = Number.isFinite(Number(data.bpm)) && Number(data.bpm) > 0 ? Number(data.bpm) : 120;
      let lastFocusTarget = null;

      sections.forEach(sec => {
        if (!sec || !Array.isArray(sec.sectionNotes)) return;
        if (sec.changeBPM && Number.isFinite(Number(sec.bpm)) && Number(sec.bpm) > 0) {
          currentBpm = Number(sec.bpm);
        }
        const mustHit = Boolean(sec.mustHitSection);
        const focusTarget = sec.gfSection ? 'gf' : (mustHit ? 'player' : 'opponent');
        if (focusTarget !== lastFocusTarget) {
          convertedEvents.push({
            time: Math.round(runningTimeMs),
            type: 'character-focus',
            lineId: focusTarget,
            allowCameraMovement: true,
            camSpeed: 1
          });
          lastFocusTarget = focusTarget;
        }
        const secBeats = Number.isFinite(Number(sec.sectionBeats)) && Number(sec.sectionBeats) > 0
          ? Number(sec.sectionBeats)
          : (Number.isFinite(Number(sec.lengthInSteps)) && Number(sec.lengthInSteps) > 0 ? Number(sec.lengthInSteps) / 4 : 4);
        runningTimeMs += secBeats * (60000 / currentBpm);
        const secAlt = Boolean(sec.altAnim);

        sec.sectionNotes.forEach(entry => {
          if (!Array.isArray(entry) || entry.length < 2) return;
          const time = Math.round(Number(entry[0]));
          const rawLane = Number(entry[1]);
          const sustain = Math.max(0, Math.round(Number(entry[2]) || 0));
          const noteType = entry[3];
          if (!Number.isFinite(time) || !Number.isFinite(rawLane) || rawLane < 0) return;

          const lane = ((Math.floor(rawLane) % 4) + 4) % 4;
          const isSecondSet = Math.floor(rawLane) >= 4;
          let side = isPsychV1
            ? (isSecondSet ? 0 : 1)
            : (mustHit ? (isSecondSet ? 0 : 1) : (isSecondSet ? 1 : 0));
          if (flippedNotes) side = side === 1 ? 0 : 1;

          if (time + sustain > maxTimeMs) maxTimeMs = time + sustain;

          const note = { time, lane, side, sustain };
          if (noteType === 'No Animation' || noteType === 'no-animation') {
            note.type = 'no-animation';
          } else if (secAlt || noteType === 'Alt Animation' || noteType === 'alt-animation') {
            note.type = 'alt-animation';
          }
          convertedNotes.push(note);
        });
      });

      convertedNotes.sort((a, b) => a.time - b.time);

      if (Array.isArray(data.events)) {
        data.events.forEach(ev => {
          if (!Array.isArray(ev) || ev.length < 2 || !Array.isArray(ev[1])) return;
          const time = Math.round(Number(ev[0]));
          if (!Number.isFinite(time)) return;
          ev[1].forEach(sub => {
            if (Array.isArray(sub) && sub.length >= 1) {
              convertedEvents.push({
                time,
                name: String(sub[0] ?? ''),
                val1: String(sub[1] ?? ''),
                val2: String(sub[2] ?? '')
              });
            }
          });
        });
      }

      const rawTitle = typeof data.song === 'string' ? data.song : (typeof parsed.song === 'string' ? parsed.song : null);
      return {
        title: rawTitle || null,
        artist: data.songArtist || data.songComposer || null,
        opponent: data.opponent || data.player2 || 'Rival',
        bpm: Number.isFinite(Number(data.bpm)) && Number(data.bpm) > 0 ? Number(data.bpm) : 120,
        scrollSpeed: Number.isFinite(Number(data.speed)) && Number(data.speed) > 0 ? Number(data.speed) : null,
        notes: convertedNotes,
        events: convertedEvents,
        duration: Math.max(45, Math.ceil(maxTimeMs / 1000) + 3)
      };
    }

    function isCodenameEngineChartText(rawText) {
      try {
        const data = JSON.parse(rawText);
        return Boolean(data && Array.isArray(data.strumLines) &&
          data.strumLines.some(line => line && Array.isArray(line.notes)));
      } catch (_) {
        return rawText.includes('"strumLines"') &&
          (rawText.includes('"position"') || rawText.includes('"keyCount"')) &&
          /"notes"\s*:\s*\[/.test(rawText);
      }
    }

    const BASE_GAME_DIFF_ORDER = ['easy', 'normal', 'hard', 'erect', 'nightmare'];
    const BASE_GAME_DIFF_STYLES = {
      easy:      'bg-emerald-500 text-black',
      normal:    'bg-amber-400 text-black',
      hard:      'bg-rose-500 text-white',
      erect:     'bg-[#fd579d] text-black',
      nightmare: 'bg-[#6633ff] text-white'
    };

    function isVSliceChartData(data) {
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
      if (!data.notes || typeof data.notes !== 'object' || Array.isArray(data.notes)) return false;
      return Object.values(data.notes).some(arr => Array.isArray(arr));
    }

    function getVSliceDifficulties(data) {
      if (!isVSliceChartData(data)) return [];
      return Object.keys(data.notes)
        .filter(k => Array.isArray(data.notes[k]) && data.notes[k].length > 0)
        .sort((a, b) => {
          const ia = BASE_GAME_DIFF_ORDER.indexOf(a.toLowerCase());
          const ib = BASE_GAME_DIFF_ORDER.indexOf(b.toLowerCase());
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });
    }

    function getBundledMultiDifficulties(data) {
      if (!data || typeof data !== 'object' || Array.isArray(data) || data.song || data.notes || data.strumLines) {
        return [];
      }
      return Object.keys(data)
        .filter(k => BASE_GAME_DIFF_ORDER.includes(k.toLowerCase()) && data[k] && typeof data[k] === 'object')
        .sort((a, b) => BASE_GAME_DIFF_ORDER.indexOf(a.toLowerCase()) - BASE_GAME_DIFF_ORDER.indexOf(b.toLowerCase()));
    }

    function parseVSliceChart(data, difficultyKey) {
      if (!isVSliceChartData(data)) return null;
      const diffs = getVSliceDifficulties(data);
      const chosen = difficultyKey && Array.isArray(data.notes[difficultyKey])
        ? difficultyKey
        : (diffs.includes('normal') ? 'normal' : diffs[0]);
      if (!chosen) return null;

      const rawNotes = data.notes[chosen] || [];
      const convertedNotes = [];
      let maxTimeMs = 0;

      rawNotes.forEach(n => {
        if (!n || typeof n !== 'object') return;
        const time = Math.round(Number(n.t));
        const d = Number(n.d);
        const sustain = Math.max(0, Math.round(Number(n.l) || 0));
        if (!Number.isFinite(time) || !Number.isFinite(d) || d < 0 || d > 7) return;

        // V-Slice standard: d 0-3 = Player (side 1), d 4-7 = Opponent (side 0)
        const isPlayer = Math.floor(d) <= 3;
        const lane = ((Math.floor(d) % 4) + 4) % 4;
        const side = isPlayer ? 1 : 0;

        if (time + sustain > maxTimeMs) maxTimeMs = time + sustain;

        const note = { time, lane, side, sustain };
        const kind = String(n.k || '');
        if (kind === 'no-animation' || kind === 'gf') {
          note.type = 'no-animation';
        } else if (kind === 'alt' || kind === 'alt-animation') {
          note.type = 'alt-animation';
        }
        convertedNotes.push(note);
      });

      convertedNotes.sort((a, b) => a.time - b.time);

      const convertedEvents = [];
      if (Array.isArray(data.events)) {
        data.events.forEach(ev => {
          if (!ev || typeof ev !== 'object') return;
          const time = Math.round(Number(ev.t));
          if (!Number.isFinite(time)) return;
          if (ev.e === 'FocusCamera') {
            const charId = typeof ev.v === 'object' && ev.v !== null ? Number(ev.v.char) : Number(ev.v);
            if (charId === 0 || charId === 1) {
              convertedEvents.push({
                time,
                type: 'character-focus',
                lineId: charId === 0 ? 'player' : 'opponent'
              });
            }
          } else if (ev.e) {
            convertedEvents.push({
              time,
              name: String(ev.e),
              val1: typeof ev.v === 'object' ? JSON.stringify(ev.v) : String(ev.v ?? ''),
              val2: ''
            });
          }
        });
      }

      let scrollSpeed = null;
      if (typeof data.scrollSpeed === 'number') {
        scrollSpeed = data.scrollSpeed;
      } else if (data.scrollSpeed && typeof data.scrollSpeed === 'object') {
        const sp = Number(data.scrollSpeed[chosen] ?? data.scrollSpeed.default);
        if (Number.isFinite(sp) && sp > 0) scrollSpeed = sp;
      }

      const rawTitle = data.songName || data.title || null;
      const diffLabel = chosen[0].toUpperCase() + chosen.slice(1);
      return {
        title: rawTitle ? `${rawTitle} (${diffLabel})` : null,
        artist: data.artist || data.composer || null,
        opponent: data.opponent || 'Opponent',
        bpm: Number.isFinite(Number(data.bpm)) && Number(data.bpm) > 0 ? Number(data.bpm) : 120,
        scrollSpeed,
        notes: convertedNotes,
        events: convertedEvents,
        duration: Math.max(45, Math.ceil(maxTimeMs / 1000) + 3)
      };
    }

    function promptImportDifficulty(difficulties, songTitle = 'Base Game Chart') {
      return new Promise(resolve => {
        const modal = document.getElementById('modal-import-difficulty');
        const titleEl = document.getElementById('import-diff-title');
        const subEl = document.getElementById('import-diff-subtitle');
        const btnContainer = document.getElementById('import-diff-buttons');
        const cancelBtn = document.getElementById('btn-import-diff-cancel');

        if (!modal || !btnContainer) {
          resolve(difficulties[0] || null);
          return;
        }

        if (titleEl) titleEl.textContent = 'SELECT DIFFICULTY';
        if (subEl) {
          subEl.textContent = `"${songTitle}" has ${difficulties.length} difficulties. Choose which difficulty to play:`;
        }
        btnContainer.replaceChildren();

        const cleanup = (chosen) => {
          modal.classList.add('hidden');
          modal.classList.remove('flex');
          cancelBtn?.removeEventListener('click', onCancel);
          document.removeEventListener('keydown', onKeyDown);
          resolve(chosen);
        };

        const onCancel = () => {
          SoundEngine.playMenuSFX('cancel');
          cleanup(null);
        };

        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        };

        difficulties.forEach(diffKey => {
          const styleClass = BASE_GAME_DIFF_STYLES[diffKey.toLowerCase()] || 'bg-cyan-400 text-black';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `btn-fnf w-full py-3 px-4 rounded-xl font-display text-sm sm:text-base tracking-wide ${styleClass}`;
          btn.textContent = diffKey.toUpperCase();
          btn.addEventListener('click', () => {
            SoundEngine.playMenuSFX('confirm');
            cleanup(diffKey);
          });
          btnContainer.appendChild(btn);
        });

        cancelBtn?.addEventListener('click', onCancel);
        document.addEventListener('keydown', onKeyDown);
        modal.classList.remove('hidden');
        modal.classList.add('flex');
      });
    }

    async function importChartFromString(rawInput, fallbackTitle = '') {
      let clean = rawInput.trim();
      if (!clean) throw new Error('Empty chart input');
      if (clean.startsWith('FNF_CHART_V1:')) {
        const b64 = clean.slice('FNF_CHART_V1:'.length).replace(/\s+/g, '');
        clean = decodeURIComponent(escape(atob(b64)));
      }

      const prevSong = AppState.activeSong;
      const prevTracks = Array.isArray(prevSong?.audioTracks)
        ? prevSong.audioTracks.map(t => ({ ...t }))
        : [];
      const hasPrevAudio = Boolean(
        prevSong && (
          prevSong.mediaType !== 'synth' ||
          prevSong.audioUrl ||
          prevSong.voicesUrl ||
          prevSong.youtubeId ||
          prevTracks.some(t => t && t.url)
        )
      );
      const getPreservedAudioFields = (fallbackDur) => ({
        duration: hasPrevAudio && Number.isFinite(Number(prevSong.duration)) && Number(prevSong.duration) > 0
          ? prevSong.duration
          : fallbackDur,
        mediaType: hasPrevAudio ? (prevSong.mediaType || (prevSong.youtubeId ? 'youtube' : 'audio')) : 'synth',
        audioUrl: hasPrevAudio ? (prevSong.audioUrl || null) : null,
        voicesUrl: hasPrevAudio ? (prevSong.voicesUrl || null) : null,
        ...(hasPrevAudio && prevSong.localBlobUrl ? { localBlobUrl: prevSong.localBlobUrl } : {}),
        ...(hasPrevAudio && prevSong.localVoicesBlobUrl ? { localVoicesBlobUrl: prevSong.localVoicesBlobUrl } : {}),
        youtubeId: hasPrevAudio ? (prevSong.youtubeId || null) : null,
        ...(hasPrevAudio && prevTracks.length ? { audioTracks: prevTracks.map(t => ({ ...t })) } : {})
      });
      const finalizePreservedTracks = (songObj) => {
        if (hasPrevAudio && Array.isArray(songObj?.audioTracks) && songObj.audioTracks.length &&
            typeof syncLegacySongAudioFields === 'function') {
          syncLegacySongAudioFields(songObj);
        }
      };

      // Check if input is a Codename Engine JSON chart (contains "strumLines")
      if (isCodenameEngineChartText(clean)) {
        const cn = parseCodenameEngineChart(clean);
        if (!cn || cn.notes.length === 0) throw new Error('Codename Engine chart contains 0 notes');

        if (cn.scrollSpeed && cn.scrollSpeed >= 0.6 && cn.scrollSpeed <= 3.0) {
          AppState.options.scrollSpeed = cn.scrollSpeed;
          saveOptions();
        }

        AppState.activeSong = {
          id: 'codename-' + Date.now(),
          title: hasPrevAudio ? prevSong.title : (fallbackTitle || `Codename vs ${cn.opponent}`),
          artist: hasPrevAudio ? prevSong.artist : 'Codename Engine Import',
          opponent: cn.opponent,
          category: 'Custom Mods',
          difficultyNum: 20,
          difficultyName: 'Normal',
          bpm: (prevSong && prevSong.bpm) || 150,
          ...getPreservedAudioFields(cn.duration),
          style: 'dad',
          introDuration: cn.introDuration,
          endingDuration: cn.endingDuration,
          notes: cn.notes,
          strumLines: cn.strumLines,
          codenameData: cn.codenameData,
          disableMiddleScroll: cn.disableMiddleScroll,
          startBlackout: cn.startBlackout,
          customCharacters: cn.customCharacters,
          customStage: null
        };
        finalizePreservedTracks(AppState.activeSong);
        updateActiveSongHeader();
        refreshMenuSongList();
        return true;
      }

      const data = JSON.parse(clean);

      // 1. Modern Base Game FNF (V-Slice multi-difficulty: { notes: { easy: [...], normal: [...], hard: [...] } })
      if (isVSliceChartData(data)) {
        const diffs = getVSliceDifficulties(data);
        if (diffs.length === 0) throw new Error('Base game chart contains 0 notes');

        const chartName = data.songName || data.title || fallbackTitle || 'Base Game FNF Chart';
        let chosenDiff = diffs[0];
        if (diffs.length > 1) {
          chosenDiff = await promptImportDifficulty(diffs, chartName);
          if (!chosenDiff) return false;
        }

        const vs = parseVSliceChart(data, chosenDiff);
        if (!vs || vs.notes.length === 0) throw new Error('Selected difficulty contains 0 notes');

        if (vs.scrollSpeed && vs.scrollSpeed >= 0.6 && vs.scrollSpeed <= 3.0) {
          AppState.options.scrollSpeed = vs.scrollSpeed;
          saveOptions();
        }

        const diffLabel = chosenDiff[0].toUpperCase() + chosenDiff.slice(1);
        AppState.activeSong = {
          id: 'vslice-' + Date.now(),
          title: vs.title || (fallbackTitle ? `${fallbackTitle} (${diffLabel})` : `Base Game Chart (${diffLabel})`),
          artist: vs.artist || (hasPrevAudio ? prevSong.artist : 'Base Game FNF'),
          opponent: vs.opponent,
          category: 'Base Game FNF',
          difficultyNum: 20,
          difficultyName: diffLabel,
          bpm: (prevSong && hasPrevAudio && prevSong.bpm) ? prevSong.bpm : vs.bpm,
          ...getPreservedAudioFields(vs.duration),
          style: 'dad',
          notes: vs.notes,
          events: vs.events,
          customStage: null
        };
        finalizePreservedTracks(AppState.activeSong);
        updateActiveSongHeader();
        refreshMenuSongList();
        return true;
      }

      // 2. Bundled Multi-Difficulty Legacy Wrapper: { easy: { song: ... }, hard: { song: ... } }
      const bundledDiffs = getBundledMultiDifficulties(data);
      if (bundledDiffs.length > 0) {
        const firstEntry = data[bundledDiffs[0]];
        const songObj = firstEntry?.song && typeof firstEntry.song === 'object' ? firstEntry.song : firstEntry;
        const chartName = (typeof songObj?.song === 'string' && songObj.song) || fallbackTitle || 'Base Game FNF Chart';

        let chosenDiff = bundledDiffs[0];
        if (bundledDiffs.length > 1) {
          chosenDiff = await promptImportDifficulty(bundledDiffs, chartName);
          if (!chosenDiff) return false;
        }

        const selectedPayload = data[chosenDiff];
        if (isPsychSectionChartData(selectedPayload)) {
          const sfg = parsePsychSectionChart(JSON.stringify(selectedPayload));
          if (!sfg || sfg.notes.length === 0) throw new Error('Chart contains 0 notes');

          if (sfg.scrollSpeed && sfg.scrollSpeed >= 0.6 && sfg.scrollSpeed <= 3.0) {
            AppState.options.scrollSpeed = sfg.scrollSpeed;
            saveOptions();
          }

          const diffLabel = chosenDiff[0].toUpperCase() + chosenDiff.slice(1);
          const baseTitle = sfg.title || fallbackTitle || 'Base Game FNF Chart';
          AppState.activeSong = {
            id: 'fnf-bundle-' + Date.now(),
            title: `${baseTitle} (${diffLabel})`,
            artist: sfg.artist || (hasPrevAudio ? prevSong.artist : 'Base Game FNF'),
            opponent: sfg.opponent,
            category: 'Base Game FNF',
            difficultyNum: 20,
            difficultyName: diffLabel,
            bpm: sfg.bpm,
            ...getPreservedAudioFields(sfg.duration),
            style: 'dad',
            notes: sfg.notes,
            events: sfg.events,
            customStage: null
          };
          finalizePreservedTracks(AppState.activeSong);
          updateActiveSongHeader();
          refreshMenuSongList();
          return true;
        }
      }

      // 3. Classic Single-Difficulty Base Game FNF / Psych Section JSON ({ song: { notes: [ { mustHitSection, sectionNotes } ] } })
      if (isPsychSectionChartData(data)) {
        const sfg = parsePsychSectionChart(clean);
        if (!sfg || sfg.notes.length === 0) throw new Error('Chart contains 0 notes');

        if (sfg.scrollSpeed && sfg.scrollSpeed >= 0.6 && sfg.scrollSpeed <= 3.0) {
          AppState.options.scrollSpeed = sfg.scrollSpeed;
          saveOptions();
        }

        AppState.activeSong = {
          id: 'sfg-' + Date.now(),
          title: sfg.title || fallbackTitle || (hasPrevAudio ? prevSong.title : 'Base Game FNF Chart'),
          artist: sfg.artist || (hasPrevAudio ? prevSong.artist : 'Base Game FNF'),
          opponent: sfg.opponent,
          category: 'Base Game FNF',
          difficultyNum: 20,
          difficultyName: 'Normal',
          bpm: sfg.bpm,
          ...getPreservedAudioFields(sfg.duration),
          style: 'dad',
          notes: sfg.notes,
          events: sfg.events,
          customStage: null
        };
        finalizePreservedTracks(AppState.activeSong);
        updateActiveSongHeader();
        refreshMenuSongList();
        return true;
      }

      const notes = (data.n || data.notes || []).map(parseChartNote);
      const strumLines = data.strumLines ? validateStrumLines(data.strumLines) : undefined;
      if (notes.length === 0) throw new Error('Chart contains 0 notes');

      const synthArrangement = normalizeSynthArrangement(data.synthArrangement);
      const keepImportedAudio = hasPrevAudio &&
        !(data.mediaType === 'synth' && (data.style === 'overdrive' || synthArrangement));
      const resolvedAudioTracks = Array.isArray(data.audioTracks) && data.audioTracks.length
        ? data.audioTracks.map(t => (t && t.url ? { ...t, url: normalizeGitHubAudioUrl(t.url) } : { ...t }))
        : (keepImportedAudio && prevTracks.length ? prevTracks.map(t => ({ ...t })) : null);
      const hasTrackMedia = Boolean(resolvedAudioTracks && resolvedAudioTracks.some(t => t && t.url));
      const hasEmbeddedMedia = Boolean(data.youtubeId || data.audioUrl || (Array.isArray(data.audioTracks) && data.audioTracks.some(t => t && t.url)));
      const normalizedImportedAudio = normalizeGitHubAudioUrl(data.audioUrl);
      const normalizedImportedVoices = normalizeGitHubAudioUrl(data.voicesUrl);

      const importedIntro = Number(data.introDuration ?? data.fnfWebIntroDuration);
      const importedEnding = Number(data.endingDuration ?? data.fnfWebEndingDuration);
      if (hasEmbeddedMedia || !keepImportedAudio) {
        AppState.audioBuffer = null;
        AppState.voicesBuffer = null;
        AppState.waveformPeaks = null;
      }
      AppState.activeSong = {
        id: 'imported-' + Date.now(),
        isImported: true,
        introDuration: Number.isFinite(importedIntro) && importedIntro > 0
          ? importedIntro
          : (keepImportedAudio ? Math.max(0, Number(prevSong?.introDuration) || 0) : 0),
        endingDuration: Number.isFinite(importedEnding) && importedEnding > 0
          ? importedEnding
          : (keepImportedAudio ? Math.max(0, Number(prevSong?.endingDuration) || 0) : 0),
        skipCountdownAfterIntro: Boolean(data.skipCountdownAfterIntro),
        showUiAfterIntro: data.showUiAfterIntro !== false,
        startIntroNoUi: Boolean(data.startIntroNoUi),
        initialCamPos: (data.initialCamPos && typeof data.initialCamPos === 'object' && data.initialCamPos.enabled)
          ? { enabled: true, x: Number(data.initialCamPos.x) || 640, y: Number(data.initialCamPos.y) || 360 }
          : null,
        title: data.title || fallbackTitle || (keepImportedAudio ? prevSong.title : 'Shared Community Chart'),
        artist: keepImportedAudio ? prevSong.artist : 'Community Charter',
        opponent: data.opponent || (prevSong && prevSong.opponent) || 'Rival',
        category: data.category || 'Custom Mods',
        difficultyNum: parseImportedDifficultyNum(data.difficultyNum, 20),
        difficultyName: data.difficultyName || 'Normal',
        bpm: data.bpm || (prevSong && prevSong.bpm) || 120,
        duration: keepImportedAudio ? prevSong.duration : (data.duration || 60),
        mediaType: hasEmbeddedMedia
          ? (data.youtubeId ? 'youtube' : 'audio')
          : (keepImportedAudio ? prevSong.mediaType : 'synth'),
        audioUrl: hasEmbeddedMedia
          ? (normalizedImportedAudio || null)
          : (keepImportedAudio ? prevSong.audioUrl : null),
        voicesUrl: normalizedImportedVoices
          ? normalizedImportedVoices
          : (hasEmbeddedMedia ? null : (keepImportedAudio ? (prevSong.voicesUrl || null) : null)),
        ...(keepImportedAudio && !hasEmbeddedMedia && prevSong.localBlobUrl ? { localBlobUrl: prevSong.localBlobUrl } : {}),
        ...(keepImportedAudio && !hasEmbeddedMedia && prevSong.localVoicesBlobUrl ? { localVoicesBlobUrl: prevSong.localVoicesBlobUrl } : {}),
        youtubeId: hasEmbeddedMedia
          ? (data.youtubeId || null)
          : (keepImportedAudio ? prevSong.youtubeId : null),
        style: data.style || (prevSong && prevSong.style) || 'fresh',
        synthSeed: normalizeSynthSeed(data.synthSeed),
        synthArrangement,
        notes,
        strumLines,
        ...(resolvedAudioTracks ? { audioTracks: resolvedAudioTracks } : {}),
        events: Array.isArray(data.events) ? data.events : [],
        customNoteTypes: Array.isArray(data.customNoteTypes) ? data.customNoteTypes : [],
        disableMiddleScroll: normalizeDisableMiddleScroll(data.disableMiddleScroll),
        startBlackout: Boolean(data.startBlackout),
        startBlackBars: Boolean(data.startBlackBars),
        spritesOnly: Boolean(data.spritesOnly),
        unlisted: Boolean(data.unlisted),
        customLoadingScreen: data.customLoadingScreen ? normalizeCustomLoadingScreen(data.customLoadingScreen) : null,
        codenameData: data.codenameData,
        stagePreset: typeof data.stagePreset === 'string' ? data.stagePreset : '',
        characterPresets: (data.characterPresets && typeof data.characterPresets === 'object') ? data.characterPresets : null,
        // Load custom stage/characters if present in the imported chart; otherwise default
        customStage: data.customStage || null,
        healthIcons: normalizeHealthIcons(data.healthIcons),
        noteSkin: typeof data.noteSkin === 'string' ? data.noteSkin : '',
        splashSkin: typeof data.splashSkin === 'string' ? data.splashSkin : '',
        customNoteSkin: (data.customNoteSkin && typeof data.customNoteSkin === 'object')
          ? data.customNoteSkin
          : (typeof data.noteSkin === 'string' ? data.noteSkin : null),
        customSplashSkin: (data.customSplashSkin && typeof data.customSplashSkin === 'object')
          ? data.customSplashSkin
          : (typeof data.splashSkin === 'string' ? data.splashSkin : null),
        customCharacters: data.customCharacters
          ? {
              opponent: data.customCharacters.opponent || null,
              player: data.customCharacters.player || null,
              opponentPreset: data.customCharacters.opponentPreset,
              playerPreset: data.customCharacters.playerPreset,
              opponentOutline: normalizeCharacterOutline(data.customCharacters.opponentOutline),
              playerOutline: normalizeCharacterOutline(data.customCharacters.playerOutline),
              opponentModified: Boolean(data.customCharacters.opponent && data.customCharacters.opponent.length > 0),
              playerModified: Boolean(data.customCharacters.player && data.customCharacters.player.length > 0),
              lines: data.customCharacters.lines || {},
              linesOutline: data.customCharacters.linesOutline || {},
              spriteSheets: data.customCharacters.spriteSheets || {},
              characterIcons: normalizeCharacterIcons(data.customCharacters.characterIcons),
              linesModified: Boolean(data.customCharacters.linesModified)
            }
          : null
      };
      if (resolvedAudioTracks && typeof syncLegacySongAudioFields === 'function') {
        syncLegacySongAudioFields(AppState.activeSong);
      }
      await resolveLinkedStageAndCharacters(AppState.activeSong);
      updateActiveSongHeader();
      refreshMenuSongList();
      return true;
    }

    let lastImportedFileTitle = '';

    document.getElementById('btn-import-load').addEventListener('click', async () => {
      const loadBtn = document.getElementById('btn-import-load');
      const statusEl = document.getElementById('share-status-msg');
      if (loadBtn) loadBtn.disabled = true;
      try {
        const raw = document.getElementById('share-import-box').value;
        const loaded = await importChartFromString(raw, lastImportedFileTitle);
        if (!loaded) return;
        if (statusEl) statusEl.textContent = '';
        SoundEngine.playMenuSFX('confirm');
        showToast(`Loaded "${AppState.activeSong.title}" (${AppState.activeSong.notes.length} notes)!`, '#26ff6b');
        await startGameplay();
      } catch (err) {
        console.warn('Could not load imported chart:', err);
        SoundEngine.playMenuSFX('cancel');
        if (statusEl) statusEl.textContent = err?.message || 'Invalid chart code or JSON format.';
        showToast(err?.message || 'Invalid chart code!', '#ff2a85');
      } finally {
        if (loadBtn) loadBtn.disabled = false;
      }
    });

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      lastImportedFileTitle = file.name.replace(/\.json$/i, '').replace(/[-_]+/g, ' ');
      const text = await file.text();
      document.getElementById('share-import-box').value = text;
      try {
        const parsed = JSON.parse(text);
        if (isVSliceChartData(parsed) || getBundledMultiDifficulties(parsed).length > 1) {
          const loaded = await importChartFromString(text, lastImportedFileTitle);
          if (!loaded) return;
          SoundEngine.playMenuSFX('confirm');
          showToast(`Loaded "${AppState.activeSong.title}" (${AppState.activeSong.notes.length} notes)!`, '#26ff6b');
          startGameplay();
          return;
        }
      } catch (_) {}
      showToast('JSON file loaded into box — click Load & Play!', '#00f0ff');
    });

    document.getElementById('btn-auto-hard').addEventListener('click', () => {
      const levelInput = document.getElementById('hard-chart-level');
      const durationInput = document.getElementById('hard-chart-duration');
      if (!levelInput.reportValidity()) return;
      if (!durationInput.reportValidity()) return;
      AppState.activeSong = generateHardLevelChart(levelInput.valueAsNumber, durationInput.valueAsNumber);
      AppState.audioBuffer = null;
      AppState.voicesBuffer = null;
      AppState.waveformPeaks = null;
      updateActiveSongHeader();
      startGameplay();
    });

    // --- Options UI Binding ---
    document.getElementById('song-speed').addEventListener('input', e => {
      AppState.options.songSpeed = Number(e.target.value);
      saveOptions();
      updateActiveSongHeader();
      refreshMenuSongList();
    });
    document.getElementById('song-speed-reset').addEventListener('click', () => {
      AppState.options.songSpeed = 1;
      saveOptions();
      updateActiveSongHeader();
      refreshMenuSongList();
    });

    function formatKeyCode(code) {
      const labels = { ArrowLeft: '←', ArrowDown: '↓', ArrowUp: '↑', ArrowRight: '→', Minus: '-', Equal: '+', Space: 'SPACE' };
      return labels[code] || code.replace(/^Key/, '').replace(/^Digit/, '');
    }

    function syncOptionsUI() {
      document.querySelectorAll('.keypreset-btn').forEach(btn => {
        const active = btn.dataset.keypreset === AppState.options.keyPreset;
        btn.className = `keypreset-btn btn-fnf py-2.5 px-3 rounded-xl font-display text-xs ${
          active ? 'bg-[#00f0ff] text-black' : 'bg-slate-800 text-white'
        }`;
      });
      document.getElementById('opt-upscroll').className = `btn-fnf py-2.5 px-3 rounded-xl font-display text-xs ${
        !AppState.options.downscroll ? 'bg-[#ff2a85] text-white' : 'bg-slate-800 text-white'
      }`;
      document.getElementById('opt-downscroll').className = `btn-fnf py-2.5 px-3 rounded-xl font-display text-xs ${
        AppState.options.downscroll ? 'bg-[#ff2a85] text-white' : 'bg-slate-800 text-white'
      }`;
      document.getElementById('opt-speed-slider').value = AppState.options.scrollSpeed;
      document.getElementById('opt-speed-val').textContent = `${AppState.options.scrollSpeed.toFixed(1)}x`;
      document.getElementById('opt-offset-slider').value = AppState.options.offsetMs;
      document.getElementById('opt-offset-val').textContent = `${AppState.options.offsetMs} ms`;
      const strumBgOp = AppState.options.strumBgOpacity ?? 0;
      document.getElementById('opt-strum-bg-slider').value = strumBgOp;
      document.getElementById('opt-strum-bg-val').textContent = `${strumBgOp}%`;
      const strumScale = AppState.options.strumScale ?? 1.0;
      document.getElementById('opt-strum-scale-slider').value = strumScale;
      document.getElementById('opt-strum-scale-val').textContent = `${strumScale.toFixed(2)}x`;
      document.getElementById('opt-accuracy-system').value = AppState.options.accuracySystem;
      document.getElementById('opt-hitsounds').checked = AppState.options.hitsounds;
      document.getElementById('opt-ghosttap').checked = AppState.options.ghostTap;
      document.getElementById('opt-middlescroll').checked = AppState.options.middleScroll;
      document.getElementById('opt-circlenotes').checked = AppState.options.circleNotes;
      document.getElementById('opt-disablesplashes').checked = AppState.options.disableSplashes;
      document.getElementById('opt-hide-middle-opponent').checked = AppState.options.hideMiddleOpponent;
      const advEl = document.getElementById('opt-advanced-stages');
      if (advEl) advEl.closest('label, div')?.remove();
      const hideDefaultsEl = document.getElementById('opt-hide-default-songs');
      if (hideDefaultsEl) hideDefaultsEl.checked = Boolean(AppState.options.hideDefaultSongs);
      const funkinStyledEl = typeof resolveFunkinStyledCheckbox === 'function' ? resolveFunkinStyledCheckbox() : null;
      if (funkinStyledEl) {
        if (funkinStyledEl.checked && !AppState.options.funkinStyleMenus) {
          AppState.options.funkinStyleMenus = true;
        } else {
          funkinStyledEl.checked = Boolean(AppState.options.funkinStyleMenus);
        }
        if (typeof window.syncFunkinStyleEditorUI === 'function') {
          window.syncFunkinStyleEditorUI();
        }
      }
      document.getElementById('opt-visualizer-position').value = AppState.options.visualizerPosition;
      document.getElementById('opt-visualizer-controls').disabled = AppState.options.visualizerPosition === 'off';
      document.getElementById('opt-visualizer-opacity').value = AppState.options.visualizerOpacity;
      document.getElementById('opt-visualizer-opacity-val').textContent = `${AppState.options.visualizerOpacity}%`;
      const colorMode = AppState.options.visualizerColorMode || 'custom';
      const colorModeEl = document.getElementById('opt-visualizer-color-mode');
      if (colorModeEl) colorModeEl.value = colorMode;
      const customColorsWrap = document.getElementById('opt-visualizer-custom-colors');
      if (customColorsWrap) customColorsWrap.classList.toggle('hidden', colorMode !== 'custom');

      document.getElementById('opt-visualizer-start').value = AppState.options.visualizerColorStart;
      document.getElementById('opt-visualizer-end').value = AppState.options.visualizerColorEnd;
      document.getElementById('opt-visualizer-start').disabled = colorMode !== 'custom';
      document.getElementById('opt-visualizer-end').disabled = colorMode !== 'custom';

      const layerMode = AppState.options.visualizerLayer === 'above' ? 'above' : 'below';
      const layerEl = document.getElementById('opt-visualizer-layer');
      if (layerEl) layerEl.value = layerMode;
      document.getElementById('opt-volume').value = AppState.options.volume;
      document.getElementById('lbl-volume').textContent = `${Math.round(AppState.options.volume * 100)}%`;
      document.querySelectorAll('.bind-lane-btn').forEach(btn => {
        const lane = Number(btn.dataset.bindLane);
        btn.textContent = listeningBind && listeningBind.type === 'lane' && listeningBind.lane === lane
          ? 'PRESS KEY...' : `${LANE_NAMES[lane]}: ${AppState.options.keybinds.lanes[lane].map(formatKeyCode).join(' / ')}`;
      });
      ['volDown', 'volUp'].forEach(type => {
        const btn = document.getElementById(type === 'volDown' ? 'bind-vol-down' : 'bind-vol-up');
        btn.textContent = listeningBind && listeningBind.type === type ? 'PRESS KEY...' : `${type === 'volDown' ? '-' : '+'} (${formatKeyCode(AppState.options.keybinds[type])})`;
      });
    }

    document.querySelectorAll('.keypreset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        AppState.options.keyPreset = btn.dataset.keypreset;
        AppState.options.keybinds.lanes = KEY_PRESETS[btn.dataset.keypreset].map(lane => [...lane]);
        const keys = AppState.options.keybinds.lanes.flat();
        if (keys.includes(AppState.options.keybinds.volDown) || keys.includes(AppState.options.keybinds.volUp)) {
          AppState.options.keybinds.volDown = 'Minus';
          AppState.options.keybinds.volUp = 'Equal';
        }
        listeningBind = null;
        saveOptions();
        syncOptionsUI();
        SoundEngine.playMenuSFX('scroll');
      });
    });

    document.getElementById('opt-upscroll').addEventListener('click', () => {
      AppState.options.downscroll = false;
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-downscroll').addEventListener('click', () => {
      AppState.options.downscroll = true;
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-speed-slider').addEventListener('input', (e) => {
      AppState.options.scrollSpeed = parseFloat(e.target.value);
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-offset-slider').addEventListener('input', (e) => {
      AppState.options.offsetMs = parseInt(e.target.value, 10);
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-strum-bg-slider').addEventListener('input', (e) => {
      AppState.options.strumBgOpacity = parseInt(e.target.value, 10);
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-strum-scale-slider').addEventListener('input', (e) => {
      AppState.options.strumScale = parseFloat(e.target.value);
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('opt-accuracy-system').addEventListener('change', e => {
      AppState.options.accuracySystem = e.target.value;
      saveOptions();
      syncOptionsUI();
    });

    document.getElementById('btn-reset-save').addEventListener('click', () => {
      if (!window.confirm('Reset all high scores and song progress? Options and keybinds will be kept. This cannot be undone.')) return;
      let failed = false;
      ['fnf_high_scores', 'fnf_played_github_songs', 'fnf_played_github_versions'].forEach(key => {
        try {
          localStorage.removeItem(key);
          clearSavedProgressEntry(key);
        } catch (e) {
          failed = true;
          console.warn('Could not reset saved progress:', key, e);
        }
      });
      if (AppState.activeSong) refreshMenuSongList();
      showToast(failed ? 'Some progress could not be reset. Please try again.' : 'Song progress and high scores reset!',
        failed ? '#ff3355' : '#26ff6b');
    });

    document.getElementById('opt-visualizer-position').addEventListener('change', e => {
      AppState.options.visualizerPosition = e.target.value;
      saveOptions();
      syncOptionsUI();
    });
    document.getElementById('opt-visualizer-opacity').addEventListener('input', e => {
      AppState.options.visualizerOpacity = Number(e.target.value);
      saveOptions();
      syncOptionsUI();
    });
    document.getElementById('opt-visualizer-color-mode')?.addEventListener('change', e => {
      AppState.options.visualizerColorMode = e.target.value;
      saveOptions();
      syncOptionsUI();
      if (typeof GameState !== 'undefined' && GameState.running && typeof startGameplayVisualizer === 'function') {
        startGameplayVisualizer(AppState.activeSong);
      }
    });

    document.getElementById('opt-visualizer-layer')?.addEventListener('change', e => {
      AppState.options.visualizerLayer = e.target.value === 'above' ? 'above' : 'below';
      saveOptions();
      syncOptionsUI();
      ['top', 'bottom'].forEach(edge => {
        const container = document.getElementById(`game-visualizer-${edge}`);
        if (container && typeof applyVisualizerLayerMode === 'function') {
          applyVisualizerLayerMode(container, edge);
        }
      });
    });

    [['opt-visualizer-start', 'visualizerColorStart'], ['opt-visualizer-end', 'visualizerColorEnd']].forEach(([id, option]) => {
      document.getElementById(id).addEventListener('input', e => {
        AppState.options[option] = e.target.value;
        saveOptions();
        if (typeof GameState !== 'undefined' && GameState.running && typeof startGameplayVisualizer === 'function') {
          startGameplayVisualizer(AppState.activeSong);
        }
      });
    });

    document.getElementById('opt-hitsounds').addEventListener('change', (e) => {
      AppState.options.hitsounds = e.target.checked;
      saveOptions();
    });

    document.getElementById('opt-ghosttap').addEventListener('change', (e) => {
      AppState.options.ghostTap = e.target.checked;
      saveOptions();
    });

    function resolveFunkinStyledCheckbox() {
      const panel = document.getElementById('panel-options');
      if (!panel) return null;
      const byKnownId = document.getElementById('opt-funkin-styled-menus') ||
        document.getElementById('opt-funkin-style-menus');
      if (byKnownId) return byKnownId;
      const inputs = Array.from(panel.querySelectorAll('input[type="checkbox"]'));
      for (const inp of inputs) {
        const box = inp.closest('label, div');
        if (box && /funkin['’]?\s*styled?\s*menus/i.test(box.textContent || '')) {
          if (!inp.id) inp.id = 'opt-funkin-styled-menus';
          return inp;
        }
      }
      return null;
    }

    (function bindFunkinStyledMenusOption() {
      const chk = resolveFunkinStyledCheckbox();
      if (!chk) return;
      // Sync initial AppState.options.funkinStyleMenus from the existing checkbox or saved state
      if (chk.checked) {
        AppState.options.funkinStyleMenus = true;
      } else if (AppState.options.funkinStyleMenus) {
        chk.checked = true;
      }
      chk.addEventListener('change', () => {
        AppState.options.funkinStyleMenus = chk.checked;
        saveOptions();
        if (typeof window.syncFunkinStyleEditorUI === 'function') {
          window.syncFunkinStyleEditorUI();
        }
      });
    })();

    (function initMiddleScrollStyleOption() {
      const midChk = document.getElementById('opt-middlescroll');
      const midWrap = midChk ? (midChk.closest('label') || midChk.parentElement) : null;
      if (!midWrap || document.getElementById('opt-middlescroll-style')) return;

      if (!['psych', 'wslice', 'vslice'].includes(AppState.options.middleScrollStyle)) {
        AppState.options.middleScrollStyle = 'psych';
      }

      const styleRow = document.createElement('div');
      styleRow.id = 'opt-middlescroll-style-row';
      styleRow.className = `flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 border border-cyan-500/40 ${AppState.options.middleScroll ? '' : 'hidden'}`;
      styleRow.innerHTML = `
        <div>
          <div class="text-sm font-bold text-cyan-200">Middle Scroll Style</div>
          <div class="text-xs text-slate-400">Psych (split flanks), W-Slice (stacked center), or V-Slice (mini left confirm-only)</div>
        </div>
        <select id="opt-middlescroll-style" class="px-2.5 py-1.5 rounded-lg bg-black border border-cyan-500/60 text-xs font-mono-code font-bold text-cyan-200 cursor-pointer">
          <option value="psych">Psych</option>
          <option value="wslice">W-Slice</option>
          <option value="vslice">V-Slice</option>
        </select>
      `;
      midWrap.insertAdjacentElement('afterend', styleRow);

      const sel = document.getElementById('opt-middlescroll-style');
      sel.value = AppState.options.middleScrollStyle;
      sel.addEventListener('change', e => {
        AppState.options.middleScrollStyle = e.target.value;
        saveOptions();
      });

      const syncRowVis = () => {
        styleRow.classList.toggle('hidden', !midChk.checked);
      };
      midChk.addEventListener('change', syncRowVis);
      document.getElementById('btn-menu-options')?.addEventListener('click', () => {
        sel.value = AppState.options.middleScrollStyle || 'psych';
        syncRowVis();
      });
    })();

    [['opt-middlescroll', 'middleScroll'], ['opt-circlenotes', 'circleNotes'],
      ['opt-disablesplashes', 'disableSplashes'], ['opt-hide-middle-opponent', 'hideMiddleOpponent'],
      ['opt-hide-default-songs', 'hideDefaultSongs']].forEach(([id, option]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', e => {
        AppState.options[option] = e.target.checked;
        saveOptions();
        if (option === 'hideDefaultSongs') {
          if (AppState.options.hideDefaultSongs && AppState.githubSongs.length > 0 &&
              BUILT_IN_SONGS.some(s => s.id === AppState.activeSong?.id)) {
            const firstGithub = AppState.githubSongs.find(s => !s.unlisted) || AppState.githubSongs[0];
            if (firstGithub) {
              AppState.activeSong = resolvePlayableSong(getPreferredMenuSong(firstGithub));
              AppState.voicesBuffer = null;
              updateActiveSongHeader();
            }
          }
          refreshMenuSongList();
        }
        if (option === 'funkinStyleMenus' && typeof syncFunkinStyleEditorUI === 'function') {
          syncFunkinStyleEditorUI();
        }
      });
    });
    document.getElementById('opt-volume').addEventListener('input', e => setMasterVolume(Number(e.target.value)));
    document.querySelectorAll('.bind-lane-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const lane = Number(btn.dataset.bindLane);
        listeningBind = { type: 'lane', lane };
        document.getElementById('bind-prompt').textContent = `Press a key for ${LANE_NAMES[lane]} (Escape cancels).`;
        syncOptionsUI();
      });
    });
    ['volDown', 'volUp'].forEach(type => {
      document.getElementById(type === 'volDown' ? 'bind-vol-down' : 'bind-vol-up').addEventListener('click', () => {
        listeningBind = { type };
        document.getElementById('bind-prompt').textContent = 'Press a volume key (Escape cancels).';
        syncOptionsUI();
      });
    });
    document.getElementById('btn-reset-binds').addEventListener('click', () => {
      AppState.options.keyPreset = 'dfjk';
      AppState.options.keybinds = { lanes: KEY_PRESETS.dfjk.map(lane => [...lane]), volDown: 'Minus', volUp: 'Equal' };
      listeningBind = null;
      document.getElementById('bind-prompt').textContent = 'Keybinds reset to default.';
      saveOptions();
      syncOptionsUI();
    });

    async function loadMenuMusicOptions() {
      const select = document.getElementById('opt-menu-music');
      const status = document.getElementById('opt-menu-music-status');
      if (!select) return;

      const saved = AppState.options.menuMusic || 'default';
      select.innerHTML = '<option value="default">default</option>';
      if (saved !== 'default') {
        const fallbackLabel = decodeURIComponent(saved.split('/').pop() || saved).replace(/\.[^/.]+$/, '');
        const opt = document.createElement('option');
        opt.value = saved;
        opt.textContent = fallbackLabel;
        select.appendChild(opt);
      }
      select.value = saved;

      try {
        const apiUrl = 'https://api.github.com/repos/AstrialHolloway/South-Tech-Web-and-Computer-Programming/contents/Games/songs/music/menuMusic?ref=main';
        const res = await fetch(apiUrl, { headers: { 'Accept': 'application/vnd.github.v3+json' } });
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        const entries = await res.json();
        if (!Array.isArray(entries)) throw new Error('Unexpected GitHub response');

        const tracks = entries.filter(item =>
          item && item.type === 'file' && /\.(mp3|ogg|wav|m4a|flac)$/i.test(item.name)
        );

        select.innerHTML = '<option value="default">default</option>';
        tracks.forEach(item => {
          const rawUrl = item.download_url ||
            `https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/music/menuMusic/${encodeURIComponent(item.name)}`;
          const option = document.createElement('option');
          option.value = rawUrl;
          option.textContent = item.name.replace(/\.[^/.]+$/, '');
          select.appendChild(option);
        });

        if (saved !== 'default' && !Array.from(select.options).some(o => o.value === saved)) {
          const customOpt = document.createElement('option');
          customOpt.value = saved;
          customOpt.textContent = decodeURIComponent(saved.split('/').pop() || saved).replace(/\.[^/.]+$/, '');
          select.appendChild(customOpt);
        }
        select.value = saved;
        if (status) status.textContent = `${tracks.length} track${tracks.length === 1 ? '' : 's'} found`;
      } catch (err) {
        console.warn('Could not scan GitHub menuMusic folder:', err);
        if (status) status.textContent = 'GitHub scan unavailable';
      }
    }

    document.getElementById('btn-apply-menu-music')?.addEventListener('click', async () => {
      const select = document.getElementById('opt-menu-music');
      const applyBtn = document.getElementById('btn-apply-menu-music');
      if (!select || !applyBtn) return;

      const chosen = select.value || 'default';
      const label = select.options[select.selectedIndex]?.textContent || 'default';
      AppState.options.menuMusic = chosen;
      saveOptions();

      applyBtn.disabled = true;
      applyBtn.textContent = 'APPLYING...';
      try {
        await SoundEngine.transitionMenuMusic(chosen);
        showToast(`Menu music set to "${label}"`, '#00f0ff');
      } finally {
        applyBtn.disabled = false;
        applyBtn.textContent = 'APPLY';
      }
    });

    loadMenuMusicOptions();


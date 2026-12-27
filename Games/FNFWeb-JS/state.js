    /**
     * FRIDAY NIGHT FUNKIN' WEB ENGINE & CHART STUDIO
     * Rhythm engine, procedural Web Audio synthesizer,
     * custom audio/YouTube loader, 8-lane chart editor, and share/import codec.
     */
 
    // =========================================================================
    // 1. GLOBAL STATE & CONFIGURATION
    // =========================================================================
    const LANE_COLORS = ['#c24bff', '#00f0ff', '#26ff6b', '#ff3355']; // Left, Down, Up, Right
    const LANE_NAMES = ['LEFT', 'DOWN', 'UP', 'RIGHT'];
    const LANE_ANGLES = [Math.PI, Math.PI / 2, -Math.PI / 2, 0]; // Arrow rotation angles
    const KEY_PRESETS = {
      dfjk: [['KeyD', 'ArrowLeft'], ['KeyF', 'ArrowDown'], ['KeyJ', 'ArrowUp'], ['KeyK', 'ArrowRight']],
      wasd: [['KeyA', 'ArrowLeft'], ['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp'], ['KeyD', 'ArrowRight']]
    };

    const SPLASH_QUOTES = [
      ['NEWGROUNDS FOREVER', 'WEB RHYTHM EDITION'],
      ['BEEP BOOP SKDOO BEP', 'RAP BATTLE TIME'],
      ['UPLOAD ANY SONG', 'CHART IT YOURSELF'],
      ['POWERED BY WEB AUDIO', 'ZERO DOWNLOADS NEEDED'],
      ['PRESS SEVEN IN GAME', 'TO ENTER DEBUG CHARTER'],
      ['FUNKIN ON A THURSDAY', 'OR ANY NIGHT REALLY']
    ];

    const AppState = {
      screen: 'splash', // 'splash' | 'title' | 'menu' | 'game' | 'editor'
      difficulty: 'normal', // 'easy' | 'normal' | 'hard'
      preferredDifficulty: 'normal',
      selectedMenuIdx: 0,
      options: {
        keyPreset: 'dfjk', // 'dfjk' | 'wasd'
        downscroll: false,
        scrollSpeed: 1.0,
        songSpeed: 1,
        accuracySystem: 'base',
        offsetMs: 0,
        strumBgOpacity: 0,
        strumScale: 1.0,
        healthBarOpacity: 100,
        hitsounds: true,
        ghostTap: true,
        middleScroll: false,
        circleNotes: false,
        disableSplashes: false,
        hideMiddleOpponent: false,
        advancedStages: true,
        hideDefaultSongs: false,
        visualizerPosition: 'off',
        visualizerOpacity: 70,
        visualizerColorStart: '#ff2a85',
        visualizerColorEnd: '#00f0ff',
        menuMusic: 'default',
        volume: 0.8,
        qtSawMode: 'damage',
        shadersEnabled: true,
        botplay: false,
        botplayOffsetMs: 0,
        keybinds: null
      },
      // Active Song & Chart Data
      activeSong: null,
      githubSongs: [],
      playedGithubSongs: new Set(),
      playedGithubVersions: new Map(),
      // Media playback tracking
      mediaMode: 'synth', // 'synth' | 'audio' | 'youtube'
      audioBuffer: null,
      voicesBuffer: null,
      waveformPeaks: null,
      ytPlayer: null,
      ytReady: false,
      ytStartTime: 0,
      synthStartTime: 0,
      synthPauseOffset: 0
    };

    // Load saved options & completed GitHub songs
    try {
      const savedOpts = localStorage.getItem('fnf_web_options');
      if (savedOpts) Object.assign(AppState.options, JSON.parse(savedOpts));
    } catch (e) {}
    AppState.options.advancedStages = true;
    if (!['insta-kill', 'damage', 'disabled'].includes(AppState.options.qtSawMode)) {
      AppState.options.qtSawMode = 'damage';
    }
    AppState.options.shadersEnabled = AppState.options.shadersEnabled !== false;
    AppState.options.botplay = Boolean(AppState.options.botplay);
    AppState.options.botplayOffsetMs = Number.isFinite(Number(AppState.options.botplayOffsetMs))
      ? Math.max(-250, Math.min(250, Math.round(Number(AppState.options.botplayOffsetMs))))
      : 0;
    delete AppState.options.newMenuDesign;
    delete AppState.options.healthIconScale;
    delete AppState.options.healthIconOffsetX;
    delete AppState.options.healthIconOffsetY;
    AppState.options.hideDefaultSongs = Boolean(AppState.options.hideDefaultSongs);
    if (!Number.isFinite(AppState.options.songSpeed)) AppState.options.songSpeed = 1;
    AppState.options.songSpeed = Math.max(0.5, Math.min(10, Math.round(AppState.options.songSpeed * 4) / 4));
    if (!['base', 'weighted'].includes(AppState.options.accuracySystem)) {
      console.warn('Invalid accuracy system; using base game accuracy.');
      AppState.options.accuracySystem = 'base';
    }
    if (!['off', 'top', 'bottom', 'both'].includes(AppState.options.visualizerPosition)) AppState.options.visualizerPosition = 'off';
    if (!Number.isFinite(AppState.options.visualizerOpacity)) AppState.options.visualizerOpacity = 70;
    AppState.options.visualizerOpacity = Math.max(0, Math.min(100, AppState.options.visualizerOpacity));
    if (!Number.isFinite(AppState.options.healthBarOpacity)) AppState.options.healthBarOpacity = 100;
    AppState.options.healthBarOpacity = Math.max(0, Math.min(100, Math.round(AppState.options.healthBarOpacity)));
    ['visualizerColorStart', 'visualizerColorEnd'].forEach(key => {
      if (typeof AppState.options[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(AppState.options[key])) {
        AppState.options[key] = key === 'visualizerColorStart' ? '#ff2a85' : '#00f0ff';
      }
    });
    if (typeof AppState.options.menuMusic !== 'string' || !AppState.options.menuMusic.trim()) {
      AppState.options.menuMusic = 'default';
    }
    if (!AppState.options.keybinds || !Array.isArray(AppState.options.keybinds.lanes) ||
        AppState.options.keybinds.lanes.length !== 4 ||
        !AppState.options.keybinds.lanes.every(lane => Array.isArray(lane) && lane.length > 0 && lane.every(key => typeof key === 'string')) ||
        typeof AppState.options.keybinds.volDown !== 'string' || typeof AppState.options.keybinds.volUp !== 'string') {
      AppState.options.keybinds = {
        lanes: (KEY_PRESETS[AppState.options.keyPreset] || KEY_PRESETS.dfjk).map(lane => [...lane]),
        volDown: 'Minus',
        volUp: 'Equal'
      };
    }
    if (!Number.isFinite(AppState.options.volume)) AppState.options.volume = 0.8;
    AppState.options.volume = Math.max(0, Math.min(1, AppState.options.volume));
    let listeningBind = null;

    try {
      const savedPlayed = JSON.parse(localStorage.getItem('fnf_played_github_songs') || '[]');
      if (Array.isArray(savedPlayed)) {
        AppState.playedGithubSongs = new Set(savedPlayed);
      }
    } catch (e) {}

    try {
      const savedVersions = JSON.parse(localStorage.getItem('fnf_played_github_versions') || '{}');
      if (!savedVersions || typeof savedVersions !== 'object' || Array.isArray(savedVersions)) {
        console.warn('Invalid saved GitHub song versions');
      } else {
        Object.entries(savedVersions).forEach(([path, version]) => {
          if (typeof version === 'string') AppState.playedGithubVersions.set(path, version);
        });
      }
    } catch (e) {
      console.warn('Could not load GitHub song versions:', e);
    }

    const RANK_STYLES = {
      loss: ['L', 'Loss', 'text-rose-400'],
      good: ['G', 'Bronze Good', 'text-amber-600'],
      great: ['G', 'Silver Great', 'text-slate-300'],
      excellent: ['E', 'Excellent', 'text-emerald-400'],
      perfect: ['P', 'Perfect Purple', 'text-purple-400'],
      perfectGold: ['P', 'Perfect Gold', 'text-yellow-300']
    };
    const highScores = new Map();
    try {
      const savedScores = JSON.parse(localStorage.getItem('fnf_high_scores') || '{}');
      if (!savedScores || typeof savedScores !== 'object' || Array.isArray(savedScores)) {
        console.warn('Invalid saved high scores');
      } else {
        Object.entries(savedScores).forEach(([key, entry]) => {
          const score = typeof entry === 'number' ? entry : entry && entry.score;
          if (!Number.isSafeInteger(score) || score < 0) {
            console.warn('Invalid saved high score for', key);
            return;
          }
          const rank = typeof entry === 'object' && entry ? entry.rank : null;
          if (rank != null && !Object.prototype.hasOwnProperty.call(RANK_STYLES, rank)) {
            console.warn('Invalid saved high score rank for', key);
            highScores.set(key, { score, rank: null });
          } else {
            highScores.set(key, { score, rank: rank || null });
          }
        });
      }
    } catch (e) {
      console.warn('Could not load high scores:', e);
    }

    function clearSavedProgressEntry(key) {
      if (key === 'fnf_high_scores') highScores.clear();
      else if (key === 'fnf_played_github_songs') AppState.playedGithubSongs.clear();
      else if (key === 'fnf_played_github_versions') AppState.playedGithubVersions.clear();
    }

    window.addEventListener('storage', e => {
      if (e.storageArea !== localStorage || e.newValue !== null ||
          !['fnf_high_scores', 'fnf_played_github_songs', 'fnf_played_github_versions'].includes(e.key)) return;
      clearSavedProgressEntry(e.key);
      if (AppState.screen === 'menu' && AppState.activeSong) refreshMenuSongList();
    });

    function usesSelectableDifficulty(song) {
      return song && song.mediaType === 'synth' && !song.isGithub && song.style !== 'overdrive';
    }

    function getSongPlaybackRate(song) {
      return song && song.mediaType === 'youtube' ? 1 : AppState.options.songSpeed;
    }

    function getHighScoreKey(song) {
      let identity;
      if (BUILT_IN_SONGS.some(builtIn => builtIn.id === song.id) || song.isGithub) {
        identity = song.id;
      } else {
        const isLegacyChart = !song.strumLines && !song.disableMiddleScroll &&
          song.notes.every(note => !Object.keys(note).some(key =>
            !['time', 'lane', 'side', 'sustain', '_lastTick'].includes(key)));
        const chart = JSON.stringify(isLegacyChart
          ? [song.title, song.bpm, song.notes.map(n => [n.time, n.lane, n.side, n.sustain || 0])]
          : [song.title, song.bpm, song.notes.map(serializeChartNote), song.strumLines || null, Boolean(song.disableMiddleScroll)]);
        let first = 2166136261;
        let second = 5381;
        for (let i = 0; i < chart.length; i++) {
          const code = chart.charCodeAt(i);
          first = Math.imul(first ^ code, 16777619);
          second = Math.imul(second, 33) ^ code;
        }
        identity = `chart-${(first >>> 0).toString(16)}-${(second >>> 0).toString(16)}`;
      }
      const difficulty = usesSelectableDifficulty(song)
        ? AppState.difficulty
        : `${song.difficultyName || 'Normal'}:${song.difficultyNum || 0}`;
      const speed = getSongPlaybackRate(song);
      const tuple = speed === 1 ? [identity, difficulty] : [identity, difficulty, speed];
      if (songHasSawAttackEvents(song)) {
        tuple.push(`saw:${AppState?.options?.qtSawMode || 'damage'}`);
      }
      return JSON.stringify(tuple);
    }

    function songHasSawAttackEvents(song) {
      if (!song) return false;
      const hasSaw = list => Array.isArray(list) && list.some(ev => ev && ev.type === 'saw-attack');
      if (hasSaw(song.events)) return true;
      if (song.advancedVariant && hasSaw(song.advancedVariant.events)) return true;
      if (song.baseVariant && hasSaw(song.baseVariant.events)) return true;
      return false;
    }

    function saveHighScore(song, score, rank) {
      const key = getHighScoreKey(song);
      const previous = highScores.get(key);
      if (previous && (previous.score > score ||
          (previous.score === score && (previous.rank !== null || !rank)))) return;
      highScores.set(key, { score, rank });
      try {
        localStorage.setItem('fnf_high_scores', JSON.stringify(Object.fromEntries(highScores)));
      } catch (e) {
        console.warn('Could not save high score:', e);
        showToast('High score could not be saved to this browser', '#ff3355');
      }
    }

    function githubChartPath(key) {
      return key.slice(0, key.lastIndexOf(':'));
    }

    function getGithubSongTag(song) {
      if (!song || !song.isGithub || !song.githubKey) return null;
      const versions = song.githubVersionSnapshot || [{ key: song.githubKey, version: song.githubVersion }];
      let played = false;
      let updated = false;
      versions.forEach(({ key, version }) => {
        const path = githubChartPath(key);
        const savedVersion = AppState.playedGithubVersions.get(path);
        const legacyKeys = Array.from(AppState.playedGithubSongs).filter(saved => githubChartPath(saved) === path);
        if (savedVersion !== undefined) {
          played = true;
          if (savedVersion !== version) updated = true;
        } else if (legacyKeys.length) {
          played = true;
          if (!legacyKeys.includes(key)) updated = true;
        }
      });
      return !played ? 'new' : updated ? 'updated' : null;
    }

    function markGithubSongCompleted(song) {
      if (!song || !song.githubKey) return;
      const versions = song.githubVersionSnapshot || [{ key: song.githubKey, version: song.githubVersion }];
      versions.forEach(({ key, version }) => {
        AppState.playedGithubSongs.add(key);
        if (typeof version === 'string') AppState.playedGithubVersions.set(githubChartPath(key), version);
      });
      try {
        localStorage.setItem('fnf_played_github_songs', JSON.stringify(Array.from(AppState.playedGithubSongs)));
        localStorage.setItem('fnf_played_github_versions', JSON.stringify(Object.fromEntries(AppState.playedGithubVersions)));
      } catch (e) {
        console.warn('Could not save GitHub song progress:', e);
        showToast('Song progress could not be saved to this browser', '#ff3355');
      }
    }

     function normalizeGitHubAudioUrl(url) {
      if (!url || typeof url !== 'string') return url;
      const trimmed = url.trim();
      const rawHost = ['https:/', 'raw.githubusercontent.com'].join('/');

      const brokenRawMatch = trimmed.match(/^https?:\/\/(?:https?:?\/\/?)?(?:raw\.)?githubusercontent\.com\/(.+)$/i);
      if (brokenRawMatch) {
        return rawHost + '/' + brokenRawMatch[1];
      }

      const ghMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([^\/]+)\/([^\/]+)\/(?:blob|raw|tree)\/(?:refs\/heads\/)?([^\/?#]+)\/([^?#]+)(?:\?.*)?$/i);
      if (ghMatch) {
        return [rawHost, ghMatch[1], ghMatch[2], ghMatch[3], ghMatch[4]].join('/');
      }

      const rawRefsMatch = trimmed.match(/^https?:\/\/raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/refs\/heads\/([^\/?#]+)\/([^?#]+)(?:\?.*)?$/i);
      if (rawRefsMatch) {
        return [rawHost, rawRefsMatch[1], rawRefsMatch[2], rawRefsMatch[3], rawRefsMatch[4]].join('/');
      }

      const jsdMatch = trimmed.match(/^https?:\/\/cdn\.jsdelivr\.net\/gh\/([^\/]+)\/([^@\/]+)@([^\/]+)\/([^?#]+)(?:\?.*)?$/i);
      if (jsdMatch) {
        return [rawHost, jsdMatch[1], jsdMatch[2], jsdMatch[3], jsdMatch[4]].join('/');
      }

      return trimmed;
    }



    function saveOptions() {
      try {
        localStorage.setItem('fnf_web_options', JSON.stringify(AppState.options));
      } catch (e) {}
    }

    function showToast(msg, borderColor = '#00f0ff') {
      const el = document.getElementById('toast-banner');
      if (!el) return;
      el.textContent = msg;
      el.style.borderColor = borderColor;
      el.classList.remove('hidden');
      clearTimeout(el._timer);
      el._timer = setTimeout(() => el.classList.add('hidden'), 3200);
    }

    function showInvalidAudioError(reason) {
      const modal = document.getElementById('modal-invalid-audio');
      const reasonEl = document.getElementById('invalid-audio-reason');
      if (reasonEl && reason) reasonEl.textContent = reason;
      if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
      }
    }

    document.getElementById('btn-invalid-close').addEventListener('click', () => {
      const modal = document.getElementById('modal-invalid-audio');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    });

    document.getElementById('btn-invalid-upload-fallback').addEventListener('click', () => {
      const modal = document.getElementById('modal-invalid-audio');
      modal.classList.add('hidden');
      modal.classList.remove('flex');
      switchScreen('menu');
      showMenuPanel('panel-upload');
    });


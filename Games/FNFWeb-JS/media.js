    // =========================================================================
    // 4. MEDIA CONTROLLER (MULTI-TRACK AUDIO, YOUTUBE EMBED & SYNTH CLOCK)
    // =========================================================================
    const audioEl = document.getElementById('custom-audio-player');
    const voicesEl = document.getElementById('custom-voices-player');
    const extraAudioPool = [];
    function getPooledExtraAudio(poolIndex) {
      while (extraAudioPool.length <= poolIndex) {
        const el = document.createElement('audio');
        el.preload = 'auto';
        el.style.display = 'none';
        document.body.appendChild(el);
        extraAudioPool.push(el);
      }
      return extraAudioPool[poolIndex];
    }
    let volumeOsdTimeout = null;

    function convertGitHubLinkToRaw(url) {
      if (!url || typeof url !== 'string') return '';
      const trimmed = url.trim();
      if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
      if (typeof normalizeGitHubAudioUrl === 'function') {
        const normalized = normalizeGitHubAudioUrl(trimmed);
        if (normalized && normalized !== trimmed) return normalized;
      }
      return trimmed
        .replace(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw|tree)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3')
        .replace(/^https?:\/\/raw\.github\.com\/([^/]+)\/([^/]+)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
    }

    function ensureSongAudioTracks(song) {
      if (!song) return [];
      if (!Array.isArray(song.audioTracks) || song.audioTracks.length === 0) {
        const instUrl = convertGitHubLinkToRaw(song.audioUrl || '');
        const vocalsUrl = convertGitHubLinkToRaw(song.voicesUrl || song.vocalUrl || song.vocalsUrl || '');
        song.audioTracks = [
          { id: 'track-inst', name: 'Inst', url: instUrl, fileName: '', strumLineId: '' },
          { id: 'track-vocals', name: 'Vocals', url: vocalsUrl, fileName: '', strumLineId: 'player' }
        ];
      } else {
        song.audioTracks.forEach((track, idx) => {
          if (!track.id) track.id = `track-${idx}-${Date.now().toString(36)}`;
          if (!track.name) track.name = idx === 0 ? 'Inst' : idx === 1 ? 'Vocals' : `Track ${idx + 1}`;
          if (track.url) track.url = convertGitHubLinkToRaw(track.url);
          if (track.strumLineId === undefined) track.strumLineId = idx === 1 ? 'player' : '';
        });
        if (!song.audioTracks[0]?.url && song.audioUrl) {
          song.audioTracks[0].url = convertGitHubLinkToRaw(song.audioUrl);
        }
        const fallbackVocals = song.voicesUrl || song.vocalUrl || song.vocalsUrl || '';
        if (song.audioTracks[1] && !song.audioTracks[1].url && fallbackVocals) {
          song.audioTracks[1].url = convertGitHubLinkToRaw(fallbackVocals);
        }
      }

      // Absorb any extra vocal URLs stored on the song or strumlines
      const addIfMissing = (rawUrl, name, strumLineId = '') => {
        const cleanUrl = convertGitHubLinkToRaw(rawUrl || '');
        if (!cleanUrl) return;
        if (song.audioTracks.some(t => convertGitHubLinkToRaw(t.url || '') === cleanUrl)) return;
        song.audioTracks.push({
          id: `track-${song.audioTracks.length}-${Date.now().toString(36)}`,
          name,
          url: cleanUrl,
          fileName: '',
          strumLineId
        });
      };

      addIfMissing(song.voicesBfUrl || song.playerVoicesUrl, 'Voices-bf', 'player');
      addIfMissing(song.voicesDadUrl || song.opponentVoicesUrl, 'Voices-dad', 'opponent');
      if (Array.isArray(song.extraTracks)) {
        song.extraTracks.forEach((t, i) => addIfMissing(t?.url || t, t?.name || `Track ${song.audioTracks.length + i + 1}`, t?.strumLineId || ''));
      }
      if (Array.isArray(song.strumLines)) {
        song.strumLines.forEach((l, i) => {
          if (l && l.voicesUrl) addIfMissing(l.voicesUrl, `Voices-${l.characterName || l.id || i + 1}`, l.id || '');
        });
      }

      syncLegacySongAudioFields(song);
      return song.audioTracks;
    }

    function syncLegacySongAudioFields(song) {
      if (!song || !Array.isArray(song.audioTracks)) return;
      const instTrack = song.audioTracks[0];
      const vocalTrack = song.audioTracks[1];
      const instUrl = instTrack ? convertGitHubLinkToRaw(instTrack.url || '') : '';
      const vocalUrl = vocalTrack ? convertGitHubLinkToRaw(vocalTrack.url || '') : '';

      const ytId = extractYouTubeID(instUrl);
      if (ytId) {
        song.mediaType = 'youtube';
        song.youtubeId = ytId;
        song.audioUrl = '';
      } else if (instUrl || song.audioTracks.some(t => t.url)) {
        song.mediaType = 'audio';
        song.audioUrl = instUrl;
        delete song.youtubeId;
      } else {
        song.mediaType = 'synth';
        song.audioUrl = '';
        delete song.youtubeId;
      }
      song.voicesUrl = vocalUrl || '';
    }

    function renderLoadSongAudioTracksUI() {
      const container = document.getElementById('song-audio-tracks-list');
      if (!container) return;
      const song = AppState.activeSong;
      const tracks = ensureSongAudioTracks(song);
      container.replaceChildren();

      tracks.forEach((track, index) => {
        const isDefaultInst = index === 0;
        const isDefaultVocals = index === 1;
        const row = document.createElement('div');
        row.className = 'p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/90 space-y-1.5';

        const topBar = document.createElement('div');
        topBar.className = 'flex items-center justify-between gap-2';

        const badge = document.createElement('span');
        badge.className = `px-2 py-0.5 rounded font-mono-code text-[11px] font-bold ${
          isDefaultInst
            ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/40'
            : isDefaultVocals
              ? 'bg-pink-950 text-pink-300 border border-pink-500/40'
              : 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
        }`;
        badge.textContent = isDefaultInst ? 'INST' : isDefaultVocals ? 'VOCALS' : `TRACK ${index + 1}`;

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.value = track.name || (isDefaultInst ? 'Inst' : isDefaultVocals ? 'Vocals' : `Track ${index + 1}`);
        nameInput.placeholder = 'Track name';
        nameInput.className = 'flex-1 min-w-0 px-2 py-1 rounded bg-black/70 border border-slate-700 text-xs font-bold text-white';
        nameInput.addEventListener('change', () => {
          track.name = nameInput.value.trim() || `Track ${index + 1}`;
          if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
        });

        topBar.append(badge, nameInput);

        if (!isDefaultInst && !isDefaultVocals) {
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.title = 'Remove audio track';
          removeBtn.className = 'px-2 py-1 rounded bg-rose-950/90 hover:bg-rose-800 border border-rose-600/60 text-xs font-bold text-rose-200';
          removeBtn.textContent = '✕';
          removeBtn.addEventListener('click', () => {
            tracks.splice(index, 1);
            syncLegacySongAudioFields(song);
            renderLoadSongAudioTracksUI();
            if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
          });
          topBar.appendChild(removeBtn);
        }

        const inputRow = document.createElement('div');
        inputRow.className = 'flex items-center gap-1.5';

        const urlInput = document.createElement('input');
        urlInput.type = 'text';
        if (isDefaultInst) urlInput.id = 'input-audio-url';
        if (isDefaultVocals) urlInput.id = 'input-voices-url';
        urlInput.placeholder = isDefaultInst
          ? 'Inst URL (.ogg/.mp3/.wav, GitHub link, or YouTube)'
          : isDefaultVocals
            ? 'Vocals URL (.ogg/.mp3/.wav or GitHub link)'
            : 'Extra Track URL (.ogg/.mp3/.wav or GitHub link)';
        urlInput.value = track.url && !track.url.startsWith('blob:') ? track.url : '';
        urlInput.className = 'flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black border border-slate-700 text-xs text-white';

        const applyUrl = () => {
          const converted = convertGitHubLinkToRaw(urlInput.value);
          urlInput.value = converted;
          track.url = converted;
          track.fileName = '';
          syncLegacySongAudioFields(song);
          if (isDefaultInst && typeof prepareActiveSongWaveform === 'function') {
            prepareActiveSongWaveform();
          }
        };
        urlInput.addEventListener('change', applyUrl);
        urlInput.addEventListener('blur', applyUrl);

        const fileLabel = document.createElement('label');
        fileLabel.className = 'shrink-0 cursor-pointer px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-slate-200';
        fileLabel.textContent = track.fileName ? `📄 ${track.fileName.slice(0, 12)}` : 'File';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'audio/*';
        fileInput.className = 'hidden';
        fileInput.addEventListener('change', e => {
          const file = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!file) return;
          track.url = URL.createObjectURL(file);
          track.fileName = file.name;
          urlInput.value = '';
          syncLegacySongAudioFields(song);
          if (isDefaultInst && typeof prepareActiveSongWaveform === 'function') {
            prepareActiveSongWaveform(file);
          }
          renderLoadSongAudioTracksUI();
        });
        fileLabel.appendChild(fileInput);

        inputRow.append(urlInput, fileLabel);
        row.append(topBar, inputRow);
        container.appendChild(row);
      });
    }

    document.getElementById('btn-add-audio-track')?.addEventListener('click', () => {
      const song = AppState.activeSong;
      const tracks = ensureSongAudioTracks(song);
      tracks.push({
        id: `track-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Track ${tracks.length + 1}`,
        url: '',
        fileName: '',
        strumLineId: ''
      });
      renderLoadSongAudioTracksUI();
      if (typeof syncStrumLineControls === 'function') syncStrumLineControls();
    });

    function updateYouTubeVolume() {
      const frame = document.querySelector('#yt-player-frame iframe');
      if (frame && frame.contentWindow) {
        frame.contentWindow.postMessage(JSON.stringify({
          event: 'command', func: 'setVolume', args: [Math.round(AppState.options.volume * 100)]
        }), 'https://www.youtube.com');
      }
    }

    function setMasterVolume(value, showOsd = false) {
      AppState.options.volume = Math.max(0, Math.min(1, Math.round(value * 20) / 20));
      if (SoundEngine.masterGain && SoundEngine.ctx) {
        SoundEngine.masterGain.gain.setTargetAtTime(AppState.options.volume, SoundEngine.ctx.currentTime, 0.015);
      }
      if (typeof MediaController._applyTrackVolumes === 'function') {
        MediaController._applyTrackVolumes();
      } else {
        audioEl.volume = AppState.options.volume;
        voicesEl.volume = MediaController.voicesMuted ? 0 : AppState.options.volume;
      }
      if (EventVideoController.videoEl && !EventVideoController.videoEl.muted) {
        EventVideoController.videoEl.volume = AppState.options.volume;
      }
      if (typeof EventSoundController !== 'undefined') {
        EventSoundController.updateVolume();
      }
      if (typeof StageVideoController !== 'undefined') {
        StageVideoController.updateVolume();
      }
      updateYouTubeVolume();
      const pct = Math.round(AppState.options.volume * 100);
      document.getElementById('opt-volume').value = AppState.options.volume;
      document.getElementById('lbl-volume').textContent = `${pct}%`;
      saveOptions();
      if (showOsd) {
        const osd = document.getElementById('volume-osd');
        const bars = document.getElementById('volume-osd-bars');
        document.getElementById('volume-osd-text').textContent = `${pct}%`;
        bars.replaceChildren();
        for (let i = 1; i <= 10; i++) {
          const bar = document.createElement('div');
          bar.className = `w-1.5 rounded-sm ${pct >= i * 10 ? 'bg-cyan-400' : 'bg-slate-700'}`;
          bar.style.height = `${4 + i * 1.2}px`;
          bars.appendChild(bar);
        }
        osd.classList.remove('opacity-0');
        clearTimeout(volumeOsdTimeout);
        volumeOsdTimeout = setTimeout(() => osd.classList.add('opacity-0'), 1100);
      }
    }

    function extractYouTubeID(url) {
      if (!url) return null;
      const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      return match ? match[1] : null;
    }

    function buildWaveformPeaksFromBuffer(audioBuffer, slicesPerSec = 100) {
      if (!audioBuffer) return null;
      const channel = audioBuffer.getChannelData(0);
      const stepSamples = Math.max(1, Math.floor(audioBuffer.sampleRate / slicesPerSec));
      const totalSlices = Math.ceil(channel.length / stepSamples);
      const peaks = new Float32Array(totalSlices);
      let maxPeak = 0.001;
      for (let i = 0; i < totalSlices; i++) {
        const start = i * stepSamples;
        const end = Math.min(channel.length, start + stepSamples);
        let peak = 0;
        const stride = Math.max(1, Math.floor((end - start) / 24));
        for (let j = start; j < end; j += stride) peak = Math.max(peak, Math.abs(channel[j]));
        peaks[i] = peak;
        maxPeak = Math.max(maxPeak, peak);
      }
      for (let i = 0; i < totalSlices; i++) peaks[i] = Math.min(1, peaks[i] / maxPeak);
      return { peaks, slicesPerSec, duration: audioBuffer.duration };
    }

    let songAudioCache = null;
    let activeWaveformUrl = null;

    let _oggVorbisDecoderPromise = null;
    function loadMobileOggDecoder() {
      if (_oggVorbisDecoderPromise) return _oggVorbisDecoderPromise;
      _oggVorbisDecoderPromise = import('https://jsdelivr.net')
        .then(mod => mod.OggVorbisDecoder || mod.default?.OggVorbisDecoder || mod.default)
        .catch(err => {
          _oggVorbisDecoderPromise = null;
          throw err;
        });
      return _oggVorbisDecoderPromise;
    }

    async function decodeAudioBytesUniversal(ctx, bytes) {
      try {
        return await ctx.decodeAudioData(bytes.slice(0));
      } catch (nativeErr) {
        // iOS / Safari cannot natively decode Ogg Vorbis — fall back to WASM Ogg Vorbis decoder
        const DecoderClass = await loadMobileOggDecoder();
        if (!DecoderClass) throw nativeErr;
        const decoder = new DecoderClass();
        await decoder.ready;
        const decoded = await decoder.decodeFile(new Uint8Array(bytes));
        decoder.free();
        if (!decoded || !decoded.channelData || !decoded.channelData.length || !decoded.samplesDecoded) {
          throw nativeErr;
        }
        const audioBuffer = ctx.createBuffer(
          decoded.channelData.length,
          decoded.samplesDecoded,
          decoded.sampleRate || 44100
        );
        for (let ch = 0; ch < decoded.channelData.length; ch++) {
          audioBuffer.copyToChannel(decoded.channelData[ch], ch);
        }
        return audioBuffer;
      }
    }

    const universalBufferCache = new Map();

    function getDecodedSongAudio(url, file = null) {
      if (songAudioCache && songAudioCache.url === url) {
        if (songAudioCache.buffer) return Promise.resolve(songAudioCache.buffer);
        if (songAudioCache.promise) return songAudioCache.promise;
      }
      if (songAudioCache && songAudioCache.controller) songAudioCache.controller.abort();
      const entry = { url, buffer: null, peaks: null, promise: null, controller: new AbortController() };
      songAudioCache = entry;
      entry.promise = (async () => {
        const ctx = SoundEngine.ensureContext();
        if (!ctx) throw new Error('Web Audio is unavailable');
        let bytes;
        if (file) {
          bytes = await file.arrayBuffer();
        } else {
          const response = await fetch(url, { signal: entry.controller.signal });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          bytes = await response.arrayBuffer();
        }
        const buffer = await decodeAudioBytesUniversal(ctx, bytes);
        if (entry.controller.signal.aborted) throw new DOMException('Audio loading cancelled', 'AbortError');
        entry.buffer = buffer;
        if (url) universalBufferCache.set(url, buffer);
        return buffer;
      })().finally(() => { entry.promise = null; });
      return entry.promise;
    }

    async function ensureDecodedAudioBuffer(url) {
      const resolved = convertGitHubLinkToRaw(url);
      if (!resolved) return null;
      if (universalBufferCache.has(resolved)) return universalBufferCache.get(resolved);
      const ctx = SoundEngine.ensureContext();
      if (!ctx) return null;
      const res = await fetch(resolved);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = await res.arrayBuffer();
      const buffer = await decodeAudioBytesUniversal(ctx, bytes);
      universalBufferCache.set(resolved, buffer);
      return buffer;
    }

    function getCachedSongAudio(url) {
      return songAudioCache && songAudioCache.url === url ? songAudioCache.buffer : null;
    }

    function reuseSongAudioForUrl(previousUrl, url) {
      if (getCachedSongAudio(previousUrl)) {
        songAudioCache.url = url;
        activeWaveformUrl = url;
      }
    }

    async function loadWaveformFromUrl(url, file = null) {
      try {
        const decoded = await getDecodedSongAudio(url, file);
        if (activeWaveformUrl === url && AppState.activeSong &&
            AppState.activeSong.mediaType === 'audio' && AppState.activeSong.audioUrl === url) {
          AppState.audioBuffer = decoded;
          if (!songAudioCache.peaks) songAudioCache.peaks = buildWaveformPeaksFromBuffer(decoded, 100);
          AppState.waveformPeaks = songAudioCache.peaks;
        }
        return decoded;
      } catch (error) {
        if (error.name === 'AbortError') return null;
        console.warn('Could not load song waveform:', error);
        if (AppState.screen === 'editor' && activeWaveformUrl === url) {
          showToast('Waveform unavailable for this audio source.', '#ffe600');
        }
        return null;
      }
    }

    function prepareActiveSongWaveform(file = null) {
      const song = AppState.activeSong;
      const url = song && song.mediaType === 'audio' ? song.audioUrl : null;
      if (url === activeWaveformUrl) return null;
      activeWaveformUrl = url;
      AppState.audioBuffer = null;
      AppState.waveformPeaks = null;
      if (!url) {
        if (songAudioCache && songAudioCache.controller) songAudioCache.controller.abort();
        songAudioCache = null;
        return null;
      }
      return loadWaveformFromUrl(url, file);
    }

    const MediaController = {
      mode: 'synth',
      startTimePerf: 0,
      playbackRate: 1,
      audioEndTimePerf: null,
      pausedAtSec: 0,
      isPlaying: false,
      hasVoices: false,
      voicesMuted: false,
      mutedStrumLines: new Set(),
      extraTrackPlayers: new Map(),
      lastVoicesSyncAt: -Infinity,

      _getTrackLink(track, index, song) {
        if (!track) return '';
        if (track.strumLineId) return track.strumLineId;
        const linkedLine = typeof getSongStrumLines === 'function'
          ? getSongStrumLines(song).find(l => l.audioTrackId === track.id)
          : null;
        if (linkedLine) return linkedLine.id;
        return index === 1 ? 'player' : '';
      },
//aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 3
            webAudioNodes: [],
      webAudioStartCtxTime: 0,
      webAudioStartOffset: 0,
      webAudioDuration: 0,
      playGeneration: 0,

      _stopWebAudioNodes() {
        if (!Array.isArray(this.webAudioNodes)) this.webAudioNodes = [];
        for (const item of this.webAudioNodes) {
          try { item.source.onended = null; item.source.stop(); } catch (_) {}
          try { item.source.disconnect(); } catch (_) {}
          try { item.gain.disconnect(); } catch (_) {}
        }
        this.webAudioNodes = [];
        this.webAudioStartCtxTime = 0;
        this.webAudioStartOffset = 0;
        this.webAudioDuration = 0;
      },

      _applyTrackVolumes() {
        const song = AppState.activeSong;
        const tracks = ensureSongAudioTracks(song);
        const masterVol = AppState.options.volume;

        const instTrack = tracks[0];
        const instLine = this._getTrackLink(instTrack, 0, song);
        const instMuted = Boolean(instLine && this.mutedStrumLines.has(instLine));
        audioEl.muted = false;
        audioEl.volume = instMuted ? 0 : masterVol;

        const vocalTrack = tracks[1];
        const vocalLine = this._getTrackLink(vocalTrack, 1, song);
        const vocalMuted = this.voicesMuted || Boolean(vocalLine && this.mutedStrumLines.has(vocalLine));
        voicesEl.muted = false;
        voicesEl.volume = vocalMuted ? 0 : masterVol;

        for (const [trackId, entry] of this.extraTrackPlayers.entries()) {
          const lineId = this._getTrackLink(entry.track, entry.index, song);
          const muted = Boolean(lineId && this.mutedStrumLines.has(lineId));
          entry.audio.muted = false;
          entry.audio.volume = muted ? 0 : masterVol;
        }

        if (Array.isArray(this.webAudioNodes) && this.webAudioNodes.length) {
          const ctx = SoundEngine.ctx;
          for (const item of this.webAudioNodes) {
            const lineId = this._getTrackLink(item.track, item.index, song);
            const isVocal = item.index >= 1;
            const muted = (isVocal && this.voicesMuted) || Boolean(lineId && this.mutedStrumLines.has(lineId));
            const targetGain = muted ? 0 : 1;
            if (ctx) {
              item.gain.gain.cancelScheduledValues(ctx.currentTime);
              item.gain.gain.setValueAtTime(targetGain, ctx.currentTime);
            } else {
              item.gain.gain.value = targetGain;
            }
          }
        }
      },

      async _playViaWebAudioBuffers(tracks, startSec, rate, gen) {
        const ctx = SoundEngine.ensureContext();
        if (!ctx) return false;
        if (ctx.state === 'suspended') {
          try { await ctx.resume(); } catch (_) {}
        }
        this._stopWebAudioNodes();

        const validTracks = tracks
          .map((track, index) => ({ track, index, url: convertGitHubLinkToRaw(track?.url || '') }))
          .filter(t => t.url);

        if (!validTracks.length) return false;

        const buffers = await Promise.all(
          validTracks.map(t => ensureDecodedAudioBuffer(t.url).catch(() => null))
        );
        if (!this.isPlaying || gen !== this.playGeneration) return false;
        if (buffers.some(b => !b)) return false;

        const maxDur = buffers.reduce((m, b) => Math.max(m, b ? b.duration : 0), 0);
        if (maxDur > 0 && AppState.activeSong) {
          AppState.activeSong.duration = Math.ceil(maxDur);
        }

        const safeOffset = Math.max(0, startSec);
        const introDelaySec = startSec < 0 ? (-startSec / rate) : 0;
        const startAtCtx = ctx.currentTime + 0.02 + introDelaySec;

        this.mode = 'webaudio';
        this.webAudioDuration = maxDur;
        this.webAudioStartCtxTime = startAtCtx;
        this.webAudioStartOffset = safeOffset;
        this.startTimePerf = performance.now() + (startAtCtx - ctx.currentTime) * 1000 - safeOffset * 1000 / rate;
        this.pausedAtSec = startSec;

        validTracks.forEach((t, i) => {
          const buf = buffers[i];
          if (!buf || safeOffset >= buf.duration) return;
          const source = ctx.createBufferSource();
          source.buffer = buf;
          source.playbackRate.value = rate;
          const gain = ctx.createGain();
          source.connect(gain);
          gain.connect(SoundEngine.masterGain);
          source.start(startAtCtx, safeOffset);
          this.webAudioNodes.push({ source, gain, track: t.track, index: t.index });
        });

        this._applyTrackVolumes();
        return true;
      },

      _syncSingleAudioElementToMaster(el, masterSec, maxDriftSec = 0.015) {
        if (!el || !this.isPlaying || el.paused || el.seeking || el.readyState < 2) return false;
        if (Number.isFinite(el.duration) && masterSec >= el.duration - 0.02) return false;
        const diff = (el.currentTime || 0) - masterSec;
        if (Math.abs(diff) > maxDriftSec) {
          try {
            // Compensate slightly for seek latency so the track lands in phase
            el.currentTime = Math.max(0, masterSec + 0.008 * this.playbackRate);
            return true;
          } catch (_) {}
        }
        return false;
      },

      setStrumLineAudioMuted(lineId, muted) {
        if (!lineId) return;
        if (muted) {
          this.mutedStrumLines.add(lineId);
        } else {
          this.mutedStrumLines.delete(lineId);
        }
        this._applyTrackVolumes();
        if (!muted && this.isPlaying && this.mode === 'audio') {
          const masterSec = this.getCurrentTimeSec();
          if (this.hasVoices) this._syncSingleAudioElementToMaster(voicesEl, masterSec, 0.012);
          for (const entry of this.extraTrackPlayers.values()) {
            this._syncSingleAudioElementToMaster(entry.audio, masterSec, 0.012);
          }
        }
      },

      setVoicesMuted(muted, lineId = null) {
        if (lineId) {
          this.setStrumLineAudioMuted(lineId, muted);
          return;
        }
        this.voicesMuted = muted;
        if (!muted) this.mutedStrumLines.clear();
        this._applyTrackVolumes();
        if (!muted && this.isPlaying && this.mode === 'audio') {
          const masterSec = this.getCurrentTimeSec();
          if (this.hasVoices) this._syncSingleAudioElementToMaster(voicesEl, masterSec, 0.012);
          for (const entry of this.extraTrackPlayers.values()) {
            this._syncSingleAudioElementToMaster(entry.audio, masterSec, 0.012);
          }
        }
      },

      getMinTimeSec() {
        const song = AppState.activeSong;
        return -Math.max(0, Number(song?.introDuration) || 0);
      },

      getMaxTimeSec() {
        const song = AppState.activeSong;
        return this.getDurationSec() + Math.max(0, Number(song?.endingDuration) || 0);
      },

      play(startSec = 0) {
        this.stopAll(true);
        const gen = ++this.playGeneration;
        this.lastVoicesSyncAt = -Infinity;
        this.mutedStrumLines.clear();
        if (this._introTriggerTimer) {
          clearTimeout(this._introTriggerTimer);
          this._introTriggerTimer = null;
        }
        const song = AppState.activeSong;
        const tracks = ensureSongAudioTracks(song);
        const rate = AppState.screen === 'game' ? getSongPlaybackRate(song) : 1;

        const instUrl = convertGitHubLinkToRaw(tracks[0]?.url || song.audioUrl || '');
        const vocalUrl = convertGitHubLinkToRaw(tracks[1]?.url || song.voicesUrl || '');

        try {
          if (song.mediaType === 'audio' && instUrl) {
            audioEl.defaultPlaybackRate = rate;
            audioEl.playbackRate = rate;
          }
          if (vocalUrl) {
            voicesEl.defaultPlaybackRate = rate;
            voicesEl.playbackRate = rate;
          }
        } catch (error) {
          console.warn('Song speed is not supported:', error);
          showToast('This browser does not support the selected song speed.', '#ff3355');
          return false;
        }

        const minStartSec = this.getMinTimeSec();
        const endingSec = Math.max(0, Number(song?.endingDuration) || 0);
        const baseDurSec = song && Number.isFinite(song.duration) && song.duration > 0 ? song.duration : Infinity;
        const maxDurSec = Number.isFinite(baseDurSec) ? baseDurSec + endingSec : Infinity;
        startSec = Math.max(minStartSec, Math.min(startSec, maxDurSec));

        const clampedAudioStartSec = Math.max(0, startSec);
        const introDelayMs = startSec < 0 ? (-startSec * 1000 / rate) : 0;

        this.playbackRate = rate;
        this.audioEndTimePerf = null;
        this.audioStartedPlaying = false;
        this.audioInitialTime = clampedAudioStartSec;
        this.startTimePerf = performance.now() - startSec * 1000 / rate;
        this.pausedAtSec = startSec;
        this.isPlaying = true;
        this.hasVoices = Boolean(vocalUrl);
        this.voicesMuted = false;
        SoundEngine.ensureContext();

        const setSrcIfChanged = (el, url) => {
          if (!el || !url) return;
          let resolvedTarget = url;
          try { resolvedTarget = new URL(url, window.location.href).href; } catch (_) {}
          if (el.src !== resolvedTarget) {
            el.src = url;
          }
        };

        const seekAndReady = (el, targetSec) => new Promise((resolve) => {
          if (!el) return resolve();
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            el.removeEventListener('seeked', finish);
            el.removeEventListener('canplay', onCanPlay);
            el.removeEventListener('error', finish);
            resolve();
          };
          const onCanPlay = () => {
            if (targetSec <= 0.01) {
              finish();
            } else {
              try { el.currentTime = targetSec; } catch (_) { finish(); }
            }
          };

          el.addEventListener('seeked', finish, { once: true });
el.addEventListener('error', finish, { once: true });
if (el.readyState >= 2) {
if (targetSec <= 0.01 && Math.abs((el.currentTime || 0) - targetSec) <= 0.01) {
return finish();
}
try { el.currentTime = targetSec; } catch (_) { return finish(); }
} else {
el.addEventListener('canplay', onCanPlay, { once: true });
}
setTimeout(finish, 1500);
});
const prepareSecondaryTracks = (targetSec) => {
const seekPromises = new Array();
const playableList = new Array();
if (this.hasVoices) {
setSrcIfChanged(voicesEl, vocalUrl);
try {
voicesEl.defaultPlaybackRate = rate;
voicesEl.playbackRate = rate;
} catch (_) {}
seekPromises.push(seekAndReady(voicesEl, targetSec));
playableList.push({
el: voicesEl,
onFail: () => { this.hasVoices = false; }
});
}
tracks.slice(2).forEach((track, offsetIdx) => {
const index = offsetIdx + 2;
const resolved = convertGitHubLinkToRaw(track.url || '');
if (!resolved) return;
const extraAudio = getPooledExtraAudio(offsetIdx);
setSrcIfChanged(extraAudio, resolved);
try {
extraAudio.defaultPlaybackRate = rate;
extraAudio.playbackRate = rate;
} catch (_) {}
this.extraTrackPlayers.set(track.id, { audio: extraAudio, track, index });
seekPromises.push(seekAndReady(extraAudio, targetSec));
playableList.push({
el: extraAudio,
onFail: err => console.warn('Extra track ' + (index + 1) + ' play failed:', err)
});
});
this._applyTrackVolumes();
return { seekPromises, playableList };
};
this._applyTrackVolumes();
const scheduleAfterIntro = (fn) => {
if (introDelayMs <= 0) {
fn();
} else {
this._introTriggerTimer = setTimeout(() => {
this._introTriggerTimer = null;
if (this.isPlaying && gen === this.playGeneration) fn();
}, introDelayMs);
}
};
if (song.mediaType === 'audio' && instUrl) {
// Prefer sample-accurate Web Audio multi-track sync whenever tracks are decoded or decodable
this.mode = 'webaudio';
this._playViaWebAudioBuffers(tracks, startSec, rate, gen).then(webAudioStarted => {
if (webAudioStarted || !this.isPlaying || gen !== this.playGeneration) return;
// Fallback to HTML5  elements with tight phase-lock alignment
this.mode = 'audio';
setSrcIfChanged(audioEl, instUrl);
const { seekPromises, playableList } = prepareSecondaryTracks(clampedAudioStartSec);
Promise.all([seekAndReady(audioEl, clampedAudioStartSec), ...seekPromises]).then(() => {
if (!this.isPlaying || gen !== this.playGeneration) return;
const settledStart = clampedAudioStartSec > 0 ? audioEl.currentTime : 0;
this.audioInitialTime = settledStart;
this.audioEndTimePerf = null;
this.lastVoicesSyncAt = -Infinity;
if (startSec >= 0) {
this.pausedAtSec = settledStart;
this.startTimePerf = performance.now() - settledStart * 1000 / rate;
}
const remainingDelayMs = Math.max(0, (0 - ((performance.now() - this.startTimePerf) / 1000 * rate)) * 1000 / rate);
const triggerAudio = () => {
if (!this.isPlaying || gen !== this.playGeneration) return;
audioEl.play().then(() => {
if (!this.isPlaying || gen !== this.playGeneration) return;
const masterNow = audioEl.currentTime || settledStart;
for (const item of playableList) {
try {
if (Math.abs((item.el.currentTime || 0) - masterNow) > 0.01) {
item.el.currentTime = masterNow;
}
} catch (_) {}
item.el.play().catch(item.onFail);
}
// Snap secondary tracks 60ms after startup once hardware audio buffers settle
setTimeout(() => {
if (!this.isPlaying || gen !== this.playGeneration || this.mode !== 'audio') return;
const t = audioEl.currentTime;
for (const item of playableList) {
this._syncSingleAudioElementToMaster(item.el, t, 0.01);
}
}, 60);
}).catch(err => {
if (err && err.name === 'AbortError') return;
if (this.isPlaying && gen === this.playGeneration) {
this.mode = 'synth';
this.startTimePerf = performance.now() - Math.max(0, this.pausedAtSec) * 1000 / rate;
SoundEngine.startSynthBacking(song.bpm, Math.max(0, this.pausedAtSec));
}
});
};
if (remainingDelayMs <= 1) {
triggerAudio();
} else {
this._introTriggerTimer = setTimeout(() => {
this._introTriggerTimer = null;
triggerAudio();
}, remainingDelayMs);
}
});
});
} else if (song.mediaType === 'youtube' && song.youtubeId) {
this.mode = 'youtube';
scheduleAfterIntro(() => {
const wrap = document.getElementById('yt-player-wrapper');
const frame = document.getElementById('yt-player-frame');
wrap.classList.remove('hidden');
frame.innerHTML = '<iframe width="240" height="135" src="https://youtube.com' + song.youtubeId + '?autoplay=1&start=' + Math.floor(Math.max(0, startSec)) + '&controls=0&rel=0&enablejsapi=1" frameborder="0" allow="autoplay; encrypted-media"></iframe>';
frame.querySelector('iframe').addEventListener('load', () => {
const player = frame.querySelector('iframe');
if (player && player.contentWindow) {
player.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), 'youtube.com');
updateYouTubeVolume();
}
});
});
} else {
this.mode = 'synth';
scheduleAfterIntro(() => {
SoundEngine.startSynthBacking(song.bpm, Math.max(0, this.getCurrentTimeSec()));
});
}
return true;
},
syncVoicesClock(masterSec) {
if (!this.isPlaying || masterSec < 0 || this.mode !== 'audio') return;
if (audioEl.paused || audioEl.seeking || audioEl.readyState < 2) return;
const now = performance.now();
if (now - this.lastVoicesSyncAt < 80) return;
const driftThreshold = Math.max(0.015, 0.02 * this.playbackRate);
let syncedAny = false;
if (this.hasVoices && this._syncSingleAudioElementToMaster(voicesEl, masterSec, driftThreshold)) {
syncedAny = true;
}
for (const entry of this.extraTrackPlayers.values()) {
if (this._syncSingleAudioElementToMaster(entry.audio, masterSec, driftThreshold)) {
syncedAny = true;
}
}
if (syncedAny) {
this.lastVoicesSyncAt = now;
}
},
pause() {
if (!this.isPlaying) return;
this.pausedAtSec = this.getCurrentTimeSec();
this.isPlaying = false;
this.playGeneration++;
if (this._introTriggerTimer) {
clearTimeout(this._introTriggerTimer);
this._introTriggerTimer = null;
}
this._stopWebAudioNodes();
if (this.mode === 'audio') {
audioEl.pause();
} else if (this.mode === 'youtube') {
document.getElementById('yt-player-frame').innerHTML = '';
}
if (this.hasVoices) voicesEl.pause();
for (const entry of this.extraTrackPlayers.values()) {
entry.audio.pause();
}
EventVideoController.pause();
if (typeof EventSoundController !== 'undefined') EventSoundController.pauseAll();
if (typeof StageVideoController !== 'undefined') StageVideoController.pauseAll();
SoundEngine.stopSynthBacking();
},
resume() {
if (this.isPlaying) return;
this.play(this.pausedAtSec);
EventVideoController.resume();
if (typeof EventSoundController !== 'undefined') EventSoundController.resumeAll();
if (typeof StageVideoController !== 'undefined') StageVideoController.resumeAll();
},
seek(sec) {
const minSec = this.getMinTimeSec();
const maxSec = this.getMaxTimeSec();
this.pausedAtSec = Math.max(minSec, Math.min(sec, maxSec));
if (this.isPlaying) {
this.play(this.pausedAtSec);
}
},
stopAll(keepVideo = false) {
this.isPlaying = false;
this.hasVoices = false;
this.playGeneration++;
if (this._introTriggerTimer) {
clearTimeout(this._introTriggerTimer);
this._introTriggerTimer = null;
}
this._stopWebAudioNodes();
audioEl.pause();
voicesEl.pause();
for (const entry of this.extraTrackPlayers.values()) {
entry.audio.pause();
entry.audio.src = '';
}
this.extraTrackPlayers.clear();
this.mutedStrumLines.clear();
if (!keepVideo) {
EventVideoController.stop();
if (typeof EventSoundController !== 'undefined') EventSoundController.stopAll();
if (typeof StageVideoController !== 'undefined') StageVideoController.stopAll();
}
this.voicesMuted = false;
voicesEl.volume = AppState.options.volume;
const wrap = document.getElementById('yt-player-wrapper');
const frame = document.getElementById('yt-player-frame');
if (wrap) wrap.classList.add('hidden');
if (frame) frame.innerHTML = '';
SoundEngine.stopSynthBacking();
},
getCurrentTimeSec() {
if (!this.isPlaying) return this.pausedAtSec;
if (this.mode === 'webaudio' && SoundEngine.ctx && this.webAudioStartCtxTime > 0) {
const songPos = this.webAudioStartOffset + (SoundEngine.ctx.currentTime - this.webAudioStartCtxTime) * this.playbackRate;
const maxPos = this.getMaxTimeSec();
const clampedPos = Math.min(maxPos, songPos);
this.pausedAtSec = clampedPos;
return clampedPos;
}
const elapsedSinceStart = (performance.now() - this.startTimePerf) / 1000 * this.playbackRate;
if (elapsedSinceStart < 0) {
this.pausedAtSec = elapsedSinceStart;
return elapsedSinceStart;
}
if (this.mode === 'audio' && !isNaN(audioEl.currentTime)) {
const dur = audioEl.duration;
const hasValidDur = isFinite(dur) && dur > 0;
const reachedEnd = hasValidDur && (
audioEl.currentTime >= dur - 0.03 ||
(this.audioStartedPlaying && elapsedSinceStart >= dur - 0.03)
);
const trulyEnded = (Boolean(audioEl.ended) && (
!hasValidDur ||
audioEl.currentTime >= dur - 0.25 ||
(this.audioStartedPlaying && elapsedSinceStart >= dur - 0.5)
)) || reachedEnd;
if (!trulyEnded) {
if (audioEl.paused || audioEl.seeking || audioEl.readyState < 2) {
return this.pausedAtSec;
}
this.audioEndTimePerf = null;
if (!this.audioStartedPlaying) {
if (Math.abs(audioEl.currentTime - this.audioInitialTime) > 0.005) {
this.audioStartedPlaying = true;
this.startTimePerf = performance.now() - audioEl.currentTime * 1000 / this.playbackRate;
} else {
return this.audioInitialTime;
}
}
this.pausedAtSec = audioEl.currentTime;
return audioEl.currentTime;
}
if (this.audioEndTimePerf === null) this.audioEndTimePerf = performance.now();
const baseEndSec = hasValidDur
? Math.max(dur, audioEl.currentTime || 0, this.pausedAtSec || 0)
: Math.max(audioEl.currentTime || 0, this.pausedAtSec || 0, elapsedSinceStart);
return baseEndSec + (performance.now() - this.audioEndTimePerf) / 1000 * this.playbackRate;
}
return elapsedSinceStart;
},
getDurationSec() {
const song = AppState.activeSong;
if (Number.isFinite(this.webAudioDuration) && this.webAudioDuration > 0) {
return this.webAudioDuration;
}
const instUrl = song && convertGitHubLinkToRaw(song.audioUrl || '');
const cachedBuf = instUrl && typeof universalBufferCache !== 'undefined' ? universalBufferCache.get(instUrl) : null;
if (cachedBuf && Number.isFinite(cachedBuf.duration) && cachedBuf.duration > 0) {
this.webAudioDuration = cachedBuf.duration;
return cachedBuf.duration;
}
if (audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 0) {
return audioEl.duration;
}
return song ? (song.duration || 60) : 60;
}
};
    const EventVideoController = {
      videoEl: null,
      cache: new Map(),
      active: false,
      loop: false,
      fit: 'cover',

      ensureElement() {
        if (!this.videoEl) {
          const v = document.createElement('video');
          v.playsInline = true;
          v.preload = 'auto';
          v.controls = false;
          v.disablePictureInPicture = true;
          this.videoEl = v;
        }
        return this.videoEl;
      },

      resolveUrl(url) {
        if (!url || typeof url !== 'string') return '';
        if (url.startsWith('blob:') || url.startsWith('data:')) return url;
        return typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(url) : url;
      },

      preload(url) {
        const resolved = this.resolveUrl(url);
        if (!resolved || extractYouTubeID(resolved)) return Promise.resolve(null);
        if (this.cache.has(resolved)) return Promise.resolve(this.cache.get(resolved));
        return new Promise(resolve => {
          const v = document.createElement('video');
          v.playsInline = true;
          v.preload = 'auto';
          v.controls = false;
          v.disablePictureInPicture = true;
          let settled = false;
          const finish = (ok) => {
            if (settled) return;
            settled = true;
            if (ok) this.cache.set(resolved, v);
            resolve(ok ? v : null);
          };
          const timer = setTimeout(() => finish(false), 12000);
          v.addEventListener('canplaythrough', () => { clearTimeout(timer); finish(true); }, { once: true });
          v.addEventListener('loadeddata', () => { clearTimeout(timer); finish(true); }, { once: true });
          v.addEventListener('error', () => { clearTimeout(timer); finish(false); }, { once: true });
          v.src = resolved;
          v.load();
        });
      },

      play(ev, song) {
        const resolved = this.resolveUrl(ev && ev.videoUrl);
        if (!resolved || extractYouTubeID(resolved)) return;
        const rate = AppState.screen === 'game' ? getSongPlaybackRate(song) : 1;
        const cached = this.cache.get(resolved);
        const v = cached || this.ensureElement();
        if (!cached && v.src !== resolved) {
          v.src = resolved;
        }
        this.videoEl = v;
        this.active = true;
        this.loop = Boolean(ev.loop);
        this.fit = ev.fit || 'cover';
        v.loop = this.loop;
        v.muted = Boolean(ev.muteAudio);
        v.volume = ev.muteAudio ? 0 : AppState.options.volume;
        try {
          v.defaultPlaybackRate = rate;
          v.playbackRate = rate;
        } catch (_) {}
        v.currentTime = Math.max(0, Number(ev.startOffsetSec) || 0);
        v.onended = () => {
          if (!this.loop && this.videoEl === v) this.active = false;
        };
        v.play().catch(err => {
          console.warn('Video event playback failed:', err);
          this.active = false;
        });
      },

      pause() {
        if (this.active && this.videoEl && !this.videoEl.paused) {
          this.videoEl.pause();
        }
      },

      resume() {
        if (this.active && this.videoEl && this.videoEl.paused && !this.videoEl.ended) {
          this.videoEl.volume = this.videoEl.muted ? 0 : AppState.options.volume;
          this.videoEl.play().catch(() => {});
        }
      },

      stop() {
        this.active = false;
        if (this.videoEl) {
          this.videoEl.pause();
          this.videoEl.onended = null;
        }
      },

      draw(ctx, viewW, viewH) {
        const v = this.videoEl;
        if (!this.active || !v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
        ctx.save();
        if (this.fit === 'stretch') {
          ctx.drawImage(v, 0, 0, viewW, viewH);
        } else {
          const scale = this.fit === 'contain'
            ? Math.min(viewW / v.videoWidth, viewH / v.videoHeight)
            : Math.max(viewW / v.videoWidth, viewH / v.videoHeight);
          const dw = v.videoWidth * scale;
          const dh = v.videoHeight * scale;
          ctx.drawImage(v, (viewW - dw) / 2, (viewH - dh) / 2, dw, dh);
        }
        ctx.restore();
      }
    };

    const EventSoundController = {
      activeInstances: new Set(),
      cache: new Map(),

      resolveUrl(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();
        if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
        if (typeof normalizeGitHubAudioUrl === 'function') {
          const normalized = normalizeGitHubAudioUrl(trimmed);
          if (normalized !== trimmed) return normalized;
        }
        return trimmed
          .replace(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3')
          .replace(/^https?:\/\/raw\.github\.com\/([^/]+)\/([^/]+)\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
      },

      preload(url) {
        const resolved = this.resolveUrl(url);
        if (!resolved || extractYouTubeID(resolved)) return Promise.resolve(null);
        if (this.cache.has(resolved)) return Promise.resolve(this.cache.get(resolved));
        return new Promise(resolve => {
          const audio = new Audio();
          audio.preload = 'auto';
          let settled = false;
          const finish = ok => {
            if (settled) return;
            settled = true;
            if (ok) this.cache.set(resolved, resolved);
            resolve(ok ? resolved : null);
          };
          const timer = setTimeout(() => finish(false), 12000);
          audio.addEventListener('canplaythrough', () => { clearTimeout(timer); finish(true); }, { once: true });
          audio.addEventListener('loadeddata', () => { clearTimeout(timer); finish(true); }, { once: true });
          audio.addEventListener('error', () => { clearTimeout(timer); finish(false); }, { once: true });
          audio.src = resolved;
          audio.load();
        });
      },

      play(ev, song) {
        if (!ev) return;
        if (ev.stopSounds) {
          this.stopAll();
          return;
        }
        const resolved = this.resolveUrl(ev.soundUrl);
        if (!resolved || extractYouTubeID(resolved)) return;

        const audio = new Audio(resolved);
        const songRate = AppState.screen === 'game' ? getSongPlaybackRate(song) : 1;
        const evPitch = Number.isFinite(parseFloat(ev.pitch)) ? Math.max(0.25, Math.min(3, parseFloat(ev.pitch))) : 1;
        const evVol = Number.isFinite(parseFloat(ev.volume)) ? Math.max(0, Math.min(2, parseFloat(ev.volume))) : 1;

        audio.loop = Boolean(ev.loop);
        audio._eventVolume = evVol;
        audio.volume = Math.max(0, Math.min(1, AppState.options.volume * evVol));
        try {
          audio.defaultPlaybackRate = songRate * evPitch;
          audio.playbackRate = songRate * evPitch;
        } catch (_) {}

        this.activeInstances.add(audio);
        const cleanup = () => {
          this.activeInstances.delete(audio);
        };
        audio.addEventListener('ended', cleanup, { once: true });
        audio.addEventListener('error', cleanup, { once: true });
        audio.play().catch(err => {
          console.warn('Playsound event playback failed:', err);
          cleanup();
        });
      },

      updateVolume() {
        for (const audio of this.activeInstances) {
          const mult = Number.isFinite(audio._eventVolume) ? audio._eventVolume : 1;
          audio.volume = Math.max(0, Math.min(1, AppState.options.volume * mult));
        }
      },

      pauseAll() {
        for (const audio of this.activeInstances) {
          if (!audio.paused) audio.pause();
        }
      },

      resumeAll() {
        for (const audio of this.activeInstances) {
          if (audio.paused && !audio.ended) {
            const mult = Number.isFinite(audio._eventVolume) ? audio._eventVolume : 1;
            audio.volume = Math.max(0, Math.min(1, AppState.options.volume * mult));
            audio.play().catch(() => {});
          }
        }
      },

      stopAll() {
        for (const audio of this.activeInstances) {
          audio.pause();
          audio.src = '';
        }
        this.activeInstances.clear();
      }
    };

    const CinematicBlackBarsController = {
      progress: 0, // 0 = hidden, 1 = fully slid in
      startProgress: 0,
      targetProgress: 0,
      barHeightPct: 15,
      durationSec: 0,
      elapsedSec: 0,
      easeName: 'expoOut',
      lastTickPerf: null,

      reset(startBars = false, pct = 15) {
        const init = startBars ? 1 : 0;
        this.progress = init;
        this.startProgress = init;
        this.targetProgress = init;
        this.barHeightPct = Number.isFinite(Number(pct)) ? Math.max(2, Math.min(45, Number(pct))) : 15;
        this.durationSec = 0;
        this.elapsedSec = 0;
        this.easeName = 'expoOut';
        this.lastTickPerf = null;
      },

      trigger(ev) {
        if (!ev) return;
        const slideIn = Boolean(ev.slideIn);
        const slideOut = Boolean(ev.slideOut);
        if (Number.isFinite(Number(ev.barHeightPct))) {
          this.barHeightPct = Math.max(2, Math.min(45, Number(ev.barHeightPct)));
        }
        const target = (slideOut && !slideIn) ? 0 : (slideIn && !slideOut) ? 1 : (this.targetProgress >= 0.5 ? 0 : 1);
        const rawDur = parseFloat(ev.duration);
        const dur = Number.isFinite(rawDur) ? Math.max(0, Math.min(30, rawDur)) : 0.5;
        this.easeName = ev.ease || 'expoOut';

        if (dur <= 0) {
          this.progress = target;
          this.startProgress = target;
          this.targetProgress = target;
          this.durationSec = 0;
          this.elapsedSec = 0;
          this.lastTickPerf = null;
        } else {
          this.startProgress = this.progress;
          this.targetProgress = target;
          this.durationSec = dur;
          this.elapsedSec = 0;
          this.lastTickPerf = performance.now();
        }
      },

      update(isPaused = false) {
        if (this.durationSec <= 0) {
          this.progress = this.targetProgress;
          this.lastTickPerf = null;
          return;
        }
        const now = performance.now();
        if (isPaused) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.max(0, (now - this.lastTickPerf) / 1000);
        this.lastTickPerf = now;
        this.elapsedSec += dt;
        const rawT = Math.min(1, this.elapsedSec / this.durationSec);
        const easeFn = (typeof StageCoverSlideController !== 'undefined' && StageCoverSlideController.eases[this.easeName])
          ? StageCoverSlideController.eases[this.easeName]
          : (t => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)));
        this.progress = this.startProgress + (this.targetProgress - this.startProgress) * easeFn(rawT);
        if (rawT >= 1) {
          this.progress = this.targetProgress;
          this.durationSec = 0;
        }
      },

      drawTop(ctx, viewW, viewH, isPaused = false) {
        this.update(isPaused);
        if (this.progress <= 0.001) return;
        const barH = viewH * (this.barHeightPct / 100) * this.progress;
        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, viewW, Math.ceil(barH));
        ctx.restore();
      },

      drawBottom(ctx, viewW, viewH) {
        if (this.progress <= 0.001) return;
        const barH = viewH * (this.barHeightPct / 100) * this.progress;
        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, Math.floor(viewH - barH), viewW, Math.ceil(barH) + 2);
        ctx.restore();
      }
    };

    const PixelateToBlackController = {
      progress: 0, // 0 = off, 1 = solid black
      startProgress: 0,
      targetProgress: 0,
      durationSec: 0,
      elapsedSec: 0,
      lastTickPerf: null,
      _bufCanvas: null,
      _bufCtx: null,

      reset() {
        this.progress = 0;
        this.startProgress = 0;
        this.targetProgress = 0;
        this.durationSec = 0;
        this.elapsedSec = 0;
        this.lastTickPerf = null;
      },

      trigger(ev) {
        if (!ev) return;
        if (ev.disable) {
          this.reset();
          return;
        }
        const rawDur = parseFloat(ev.duration);
        const dur = Number.isFinite(rawDur) ? Math.max(0, Math.min(99, rawDur)) : 1.0;
        if (dur <= 0) {
          this.progress = 1;
          this.startProgress = 1;
          this.targetProgress = 1;
          this.durationSec = 0;
          this.elapsedSec = 0;
          this.lastTickPerf = null;
        } else {
          this.startProgress = this.progress;
          this.targetProgress = 1;
          this.durationSec = dur;
          this.elapsedSec = 0;
          this.lastTickPerf = performance.now();
        }
      },

      update(isPaused = false) {
        if (this.durationSec <= 0) {
          this.progress = this.targetProgress;
          this.lastTickPerf = null;
          return;
        }
        const now = performance.now();
        if (isPaused) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.max(0, (now - this.lastTickPerf) / 1000);
        this.lastTickPerf = now;
        this.elapsedSec += dt;
        const t = Math.min(1, this.elapsedSec / this.durationSec);
        this.progress = this.startProgress + (this.targetProgress - this.startProgress) * t;
        if (t >= 1) {
          this.progress = this.targetProgress;
          this.durationSec = 0;
        }
      },

      draw(ctx, viewX, viewY, viewW, viewH, isPaused = false) {
        this.update(isPaused);
        const p = Math.max(0, Math.min(1, this.progress));
        if (p <= 0.001) return;

        if (p >= 0.999) {
          ctx.save();
          ctx.fillStyle = '#000000';
          ctx.fillRect(viewX, viewY, viewW, viewH);
          ctx.restore();
          return;
        }

        // Progressive mosaic pixelation (mirrors pixel = p * 72 in the shader) + fade to black
        const pixelSize = Math.max(1, 1 + Math.pow(p, 1.35) * 68);
        const smallW = Math.max(1, Math.round(viewW / pixelSize));
        const smallH = Math.max(1, Math.round(viewH / pixelSize));

        if (!this._bufCanvas) {
          this._bufCanvas = document.createElement('canvas');
          this._bufCtx = this._bufCanvas.getContext('2d');
        }
        if (this._bufCanvas.width !== smallW || this._bufCanvas.height !== smallH) {
          this._bufCanvas.width = smallW;
          this._bufCanvas.height = smallH;
        }

        this._bufCtx.imageSmoothingEnabled = false;
        this._bufCtx.clearRect(0, 0, smallW, smallH);
        this._bufCtx.drawImage(ctx.canvas, viewX, viewY, viewW, viewH, 0, 0, smallW, smallH);

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(this._bufCanvas, 0, 0, smallW, smallH, viewX, viewY, viewW, viewH);
        ctx.globalAlpha = Math.pow(p, 1.15);
        ctx.fillStyle = '#000000';
        ctx.fillRect(viewX, viewY, viewW, viewH);
        ctx.restore();
      }
    };

    const StageBlackoutController = {
      alpha: 0,
      color: '#000000',
      startAlpha: 0,
      targetAlpha: 0,
      durationSec: 0,
      elapsedSec: 0,
      lastTickPerf: null,

      reset(startBlackout = false, startColor = '#000000') {
        const initial = startBlackout ? 1 : 0;
        this.alpha = initial;
        this.color = typeof startColor === 'string' && startColor ? startColor : '#000000';
        this.startAlpha = initial;
        this.targetAlpha = initial;
        this.durationSec = 0;
        this.elapsedSec = 0;
        this.lastTickPerf = null;
      },

      trigger(ev) {
        const fadeIn = Boolean(ev && ev.fadeIn);
        const fadeOut = Boolean(ev && ev.fadeOut);
        const rawTime = parseFloat(ev && ev.fadeTime);
        const timeSec = Number.isFinite(rawTime) ? Math.max(0, Math.min(99, rawTime)) : 0;

        if (ev && typeof ev.color === 'string' && ev.color) {
          this.color = ev.color;
        } else if (!this.color) {
          this.color = '#000000';
        }

        // Fade out = fade overlay out (reveal stage -> alpha 0)
        // Fade in  = fade overlay in  (cover stage  -> alpha 1)
        let target;
        if (fadeOut && !fadeIn) {
          target = 0;
        } else if (fadeIn && !fadeOut) {
          target = 1;
        } else {
          // Neither or both checked: toggle current blackout state
          target = this.targetAlpha >= 0.5 ? 0 : 1;
        }

        if (timeSec <= 0) {
          this.alpha = target;
          this.startAlpha = target;
          this.targetAlpha = target;
          this.durationSec = 0;
          this.elapsedSec = 0;
          this.lastTickPerf = null;
        } else {
          this.startAlpha = this.alpha;
          this.targetAlpha = target;
          this.durationSec = timeSec;
          this.elapsedSec = 0;
          this.lastTickPerf = performance.now();
        }
      },

      update(isPaused = false) {
        if (this.durationSec <= 0) {
          this.alpha = this.targetAlpha;
          this.lastTickPerf = null;
          return;
        }
        const now = performance.now();
        if (isPaused) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dtSec = Math.max(0, (now - this.lastTickPerf) / 1000);
        this.lastTickPerf = now;
        this.elapsedSec += dtSec;
        const progress = Math.min(1, this.elapsedSec / this.durationSec);
        this.alpha = this.startAlpha + (this.targetAlpha - this.startAlpha) * progress;
        if (progress >= 1) {
          this.alpha = this.targetAlpha;
          this.durationSec = 0;
        }
      },

      draw(ctx, viewW, viewH, isPaused = false) {
        this.update(isPaused);
        if (this.alpha <= 0.001) return;
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, this.alpha));
        ctx.fillStyle = this.color || '#000000';
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }
    };

    const CameraFlashController = {
      alpha: 0,
      color: '#ffffff',
      durationSec: 0,
      elapsedSec: 0,
      reversed: false,
      lastTickPerf: null,

      reset() {
        this.alpha = 0;
        this.color = '#ffffff';
        this.durationSec = 0;
        this.elapsedSec = 0;
        this.reversed = false;
        this.lastTickPerf = null;
      },

      trigger(ev) {
        if (!ev) return;
        this.color = typeof ev.color === 'string' && ev.color ? ev.color : '#ffffff';
        const rawDur = parseFloat(ev.duration);
        this.durationSec = Number.isFinite(rawDur) ? Math.max(0, Math.min(99, rawDur)) : 0.5;
        this.reversed = Boolean(ev.reversed);
        this.elapsedSec = 0;
        this.lastTickPerf = performance.now();

        if (this.durationSec <= 0) {
          this.alpha = 0;
        } else {
          this.alpha = this.reversed ? 0 : 1;
        }
      },

      update(isPaused = false) {
        if (this.durationSec <= 0) {
          this.alpha = 0;
          this.lastTickPerf = null;
          return;
        }
        const now = performance.now();
        if (isPaused) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dtSec = Math.max(0, (now - this.lastTickPerf) / 1000);
        this.lastTickPerf = now;
        this.elapsedSec += dtSec;

        const progress = Math.min(1, this.elapsedSec / this.durationSec);
        if (progress >= 1) {
          this.alpha = 0;
          this.durationSec = 0;
        } else {
          this.alpha = this.reversed ? progress : 1 - progress;
        }
      },

      draw(ctx, viewW, viewH, isPaused = false) {
        this.update(isPaused);
        if (this.alpha <= 0.001) return;
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, this.alpha));
        ctx.fillStyle = this.color;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }
    };

    const StageSubtitleController = {
      activeSubtitles: [],
      loadedFonts: new Set(),
      pendingFonts: new Map(),
      failedFonts: new Set(),
      fontVersion: 0,
      lastTickPerf: null,

      reset() {
        this.activeSubtitles = [];
        this.lastTickPerf = null;
      },

      ensureFont(fontName, fontExt) {
        const cleanName = (fontName || 'pixel').trim();
        const cleanExt = fontExt === 'ttf' ? 'ttf' : 'otf';
        const family = `cne_sub_${cleanName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${cleanExt}`;
        if (this.loadedFonts.has(family) || this.failedFonts.has(family) || typeof FontFace === 'undefined') {
          return family;
        }
        if (this.pendingFonts.has(family)) {
          return family;
        }
        const fontUrl = `fonts/${encodeURIComponent(cleanName)}.${cleanExt}`;
        const face = new FontFace(family, `url("${fontUrl}")`);
        const loadPromise = face.load().then(loaded => {
          document.fonts.add(loaded);
          this.loadedFonts.add(family);
          this.pendingFonts.delete(family);
          this.fontVersion++;
        }).catch(() => {
          this.pendingFonts.delete(family);
          this.failedFonts.add(family);
        });
        this.pendingFonts.set(family, loadPromise);
        return family;
      },

      preloadFontsForSong(song) {
        const events = Array.isArray(song?.events) ? song.events : [];
        const jobs = [];
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (!ev || ev.type !== 'subtitle') continue;
          const family = this.ensureFont(ev.fontName, ev.fontExt);
          const pending = this.pendingFonts.get(family);
          if (pending) jobs.push(pending);
        }
        return jobs.length ? Promise.all(jobs) : Promise.resolve();
      },

      bakeSprite(sub, viewH) {
        const scaleFactor = viewH / 720;
        const scaledFontSize = Math.max(8, sub.fontSize * scaleFactor);
        const fontSpec = `bold ${scaledFontSize}px "${sub.fontFamily}", ${sub.fallbackFont}`;
        const lineHeight = scaledFontSize * 1.25;
        const pad = Math.ceil(10 * scaleFactor);

        if (!sub.spriteCanvas) {
          sub.spriteCanvas = document.createElement('canvas');
        }
        const off = sub.spriteCanvas;
        const octx = off.getContext('2d');
        octx.font = fontSpec;

        let maxW = 0;
        for (let j = 0; j < sub.lines.length; j++) {
          const w = octx.measureText(sub.lines[j]).width;
          if (w > maxW) maxW = w;
        }
        const totalTextH = Math.max(lineHeight, sub.lines.length * lineHeight);
        const bgW = Math.ceil(maxW + pad * 2);
        const bgH = Math.ceil(totalTextH + pad * 2);

        off.width = Math.max(1, bgW);
        off.height = Math.max(1, bgH);

        octx.fillStyle = 'rgba(0, 0, 0, 0.667)';
        octx.fillRect(0, 0, bgW, bgH);

        octx.font = fontSpec;
        octx.textAlign = 'center';
        octx.textBaseline = 'top';
        octx.fillStyle = sub.color;
        const cx = bgW / 2;
        for (let j = 0; j < sub.lines.length; j++) {
          octx.fillText(sub.lines[j], cx, pad + j * lineHeight);
        }

        sub.bgW = bgW;
        sub.bgH = bgH;
        sub.pad = pad;
        sub.totalTextH = totalTextH;
        sub.cachedViewH = viewH;
        sub.cachedFontVersion = this.fontVersion;
      },

      trigger(ev, song) {
        if (!ev) return;
        const message = ev.text !== undefined ? String(ev.text) : '';
        const holdTime = Math.max(0, Math.min(99, parseFloat(ev.duration) || 0));

        // Default white, overridden by Icon Color, then overridden by Custom Color (matches Haxe order)
        let color = '#FFFFFF';
        if (ev.useIconColor) {
          const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
          const lineIdx = Math.max(0, Math.min(lines.length - 1, parseInt(ev.strumLineIndex, 10) || 0));
          const targetLine = lines[lineIdx];
          if (targetLine && typeof getHealthIcon === 'function') {
            const icon = getHealthIcon(song, targetLine.id);
            if (icon && icon.healthColor) color = icon.healthColor;
          }
        }
        if (ev.customColorEnabled && ev.customColor) {
          color = ev.customColor;
        }

        const fontName = (ev.fontName || 'pixel').trim();
        const fontExt = ev.fontExt === 'ttf' ? 'ttf' : 'otf';
        const fontFamily = this.ensureFont(fontName, fontExt);
        const fontSize = Math.max(1, Math.min(9999, parseFloat(ev.textSize) || 24));
        const fallbackFont = fontName.toLowerCase().includes('pixel')
          ? '"Press Start 2P", "JetBrains Mono", monospace'
          : '"Rubik Mono One", sans-serif';

        this.activeSubtitles.push({
          lines: message.split('\n'),
          holdTime,
          color,
          fontFamily,
          fallbackFont,
          fontSize,
          spriteCanvas: null,
          bgW: 0,
          bgH: 0,
          pad: 0,
          totalTextH: 0,
          cachedViewH: -1,
          cachedFontVersion: -1,
          phase: 'enter', // 'enter' | 'hold' | 'exit'
          elapsed: 0
        });
      },

      draw(ctx, viewW, viewH, downscroll = false, isPaused = false) {
        const now = performance.now();
        const dt = isPaused || this.lastTickPerf === null
          ? 0
          : Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
        this.lastTickPerf = now;

        if (!this.activeSubtitles.length) return;

        const scaleFactor = viewH / 720;
        const enterDur = 0.15;
        const exitDur = 0.15;
        const centerX = viewW / 2;
        const offsetPx = (downscroll ? -10 : 10) * scaleFactor;

        ctx.save();
        for (let i = this.activeSubtitles.length - 1; i >= 0; i--) {
          const sub = this.activeSubtitles[i];
          sub.elapsed += dt;

          let alpha = 1;
          let yOffset = 0;

          if (sub.phase === 'enter') {
            const t = Math.min(1, sub.elapsed / enterDur);
            const eased = t * (2 - t); // FlxEase.quadOut
            alpha = eased;
            yOffset = offsetPx * (1 - eased);
            if (t >= 1) {
              sub.phase = 'hold';
              sub.elapsed = 0;
            }
          } else if (sub.phase === 'hold') {
            if (sub.elapsed >= sub.holdTime) {
              sub.phase = 'exit';
              sub.elapsed = 0;
            }
          } else if (sub.phase === 'exit') {
            const t = Math.min(1, sub.elapsed / exitDur);
            const eased = t * t; // FlxEase.quadIn
            alpha = 1 - eased;
            yOffset = offsetPx * eased;
            if (t >= 1) {
              this.activeSubtitles.splice(i, 1);
              continue;
            }
          }

          if (sub.cachedViewH !== viewH || sub.cachedFontVersion !== this.fontVersion) {
            this.bakeSprite(sub, viewH);
          }

          const baseTargetY = downscroll
            ? 175 * scaleFactor
            : viewH - 175 * scaleFactor - sub.totalTextH;
          const drawY = baseTargetY + yOffset;

          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.drawImage(sub.spriteCanvas, Math.round(centerX - sub.bgW / 2), Math.round(drawY - sub.pad));
        }
        ctx.restore();
      }
    };

    const StageElementTweenController = {
      tweens: new Map(),
      initialStates: new Map(),
      lastTickPerf: null,

      parseRgb(rawColor, fallbackHex = '#ffffff') {
        const clean = String(rawColor || '').trim();
        const ox = /^0x([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(clean);
        if (ox) {
          const h = ox[1].length === 8 ? ox[1].slice(2) : ox[1];
          return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
        }
        const hx = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(clean);
        if (hx) {
          let h = hx[1];
          if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
          else if (h.length === 8) h = h.slice(2);
          return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
        }
        const rgb = /^rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)/i.exec(clean);
        if (rgb) {
          return [
            Math.max(0, Math.min(255, Math.round(Number(rgb[1]) || 0))),
            Math.max(0, Math.min(255, Math.round(Number(rgb[2]) || 0))),
            Math.max(0, Math.min(255, Math.round(Number(rgb[3]) || 0)))
          ];
        }
        if (clean !== fallbackHex) return this.parseRgb(fallbackHex, '#ffffff');
        return;
      },

      rgbToHex([r, g, b]) {
        const bHex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${bHex(r)}${bHex(g)}${bHex(b)}`;
      },

      ensureStageItems(song) {
        if (!song) return [];
        if (!song.customStage || !Array.isArray(song.customStage.items)) {
          song.customStage = createDefaultStageData(song);
        }
        return song.customStage.items;
      },

      captureInitialStates(song) {
        this.initialStates.clear();
        const items = this.ensureStageItems(song);
        items.forEach(item => {
          if (!item || !item.id) return;
          item.x = Number.isFinite(Number(item.x)) ? Number(item.x) : 0;
          item.y = Number.isFinite(Number(item.y)) ? Number(item.y) : 0;
          item.opacity = Number.isFinite(Number(item.opacity)) ? Number(item.opacity) : 1;
          this.initialStates.set(item.id, {
            item,
            opacity: item.opacity,
            x: item.x,
            y: item.y,
            fillColor: item.fillColor,
            runtimeColorTint: item.runtimeColorTint,
            looping: item.looping,
            playAudio: item.playAudio,
            defaultAnimation: item.defaultAnimation
          });
        });
      },

      restoreAll() {
        for (const [id, state] of this.initialStates.entries()) {
          const { item, opacity, x, y, color, runtimeColorTint, looping, playAudio, defaultAnimation } = state;
          if (!item) continue;
          if (opacity === undefined) delete item.opacity;
          else item.opacity = opacity;
          if (x === undefined) delete item.x;
          else item.x = x;
          if (y === undefined) delete item.y;
          else item.y = y;
          if (state.fillColor === undefined) delete item.fillColor;
          else item.fillColor = state.fillColor;
          if (runtimeColorTint === undefined) delete item.runtimeColorTint;
          else item.runtimeColorTint = runtimeColorTint;
          if (looping === undefined) delete item.looping;
          else item.looping = looping;
          if (playAudio === undefined) delete item.playAudio;
          else item.playAudio = playAudio;
          if (defaultAnimation === undefined) delete item.defaultAnimation;
          else item.defaultAnimation = defaultAnimation;
        }
        this.initialStates.clear();
      },

      reset() {
        this.restoreAll();
        this.tweens.clear();
        this.lastTickPerf = null;
      },

      evalEase(easeName, t) {
        const clamped = Math.max(0, Math.min(1, t));
        switch (easeName) {
          case 'instant': return 1;
          case 'quadIn': return clamped * clamped;
          case 'quadOut': return clamped * (2 - clamped);
          case 'quadInOut': return clamped < 0.5 ? 2 * clamped * clamped : -1 + (4 - 2 * clamped) * clamped;
          case 'cubeIn': return clamped * clamped * clamped;
          case 'cubeOut': return 1 - Math.pow(1 - clamped, 3);
          case 'cubeInOut': return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
          case 'sineIn': return 1 - Math.cos((clamped * Math.PI) / 2);
          case 'sineOut': return Math.sin((clamped * Math.PI) / 2);
          case 'sineInOut': return -(Math.cos(Math.PI * clamped) - 1) / 2;
          case 'backOut': {
            const c1 = 1.70158;
            const c3 = c1 + 1;
            return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
          }
          case 'bounceOut': {
            const n1 = 7.5625;
            const d1 = 2.75;
            let x = clamped;
            if (x < 1 / d1) return n1 * x * x;
            if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
            if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
            return n1 * (x -= 2.625 / d1) * x + 0.984375;
          }
          case 'linear':
          default:
            return clamped;
        }
      },

      trigger(ev, song) {
        if (!ev || !song) return false;
        if (!song.customStage || !Array.isArray(song.customStage.items)) {
          song.customStage = createDefaultStageData(song);
        }
        const stageItems = song.customStage.items;
        const stageGroups = Array.isArray(song.customStage.groups) ? song.customStage.groups : [];
        const rawTargetId = String(ev.stageItemId || '');
        const targetGroup = rawTargetId.startsWith('group:')
          ? (stageGroups.find(g => `group:${g.id}` === rawTargetId) ||
             (ev.stageItemName ? stageGroups.find(g => g.name === ev.stageItemName) : null))
          : null;

        let targets = [];
        if (targetGroup) {
          targets = stageItems.filter(it => it && Array.isArray(targetGroup.itemIds) && targetGroup.itemIds.includes(it.id));
        } else {
          // 1. Match by exact item ID
          targets = stageItems.filter(it => it && it.id === rawTargetId);
          // 2. Fallback: match by saved item Name (survives stage preset reloads & ID regeneration)
          if (!targets.length && ev.stageItemName) {
            targets = stageItems.filter(it => it && it.name === ev.stageItemName);
          }
          // 3. Fallback: match by saved layer index
          if (!targets.length && Number.isInteger(ev.stageItemIndex) && ev.stageItemIndex >= 0 && stageItems[ev.stageItemIndex]) {
            targets = [stageItems[ev.stageItemIndex]];
          }
        }
        if (!targets.length) return false;

        targets.forEach(item => {
          if (!this.initialStates.has(item.id)) {
            this.initialStates.set(item.id, {
              item,
              opacity: item.opacity,
              x: item.x,
              y: item.y,
              color: item.color,
              runtimeColorTint: item.runtimeColorTint,
              looping: item.looping,
              playAudio: item.playAudio,
              defaultAnimation: item.defaultAnimation
            });
          }

          let entry = this.tweens.get(item.id);
          if (!entry) {
            entry = { item, opacityTween: null, posTween: null, colorTween: null };
            this.tweens.set(item.id, entry);
          }

          if (ev.changeOpacity) {
            const rawOp = parseFloat(ev.opacity);
            const targetOp = Number.isFinite(rawOp) ? Math.max(0, Math.min(1, rawOp)) : 1;
            const ease = ev.opacityEase || 'linear';
            const rawTime = parseFloat(ev.opacityTime);
            const dur = ease === 'instant' ? 0 : (Number.isFinite(rawTime) ? Math.max(0, Math.min(99, rawTime)) : 0);
            const parsedOp = Number(item.opacity);
            const startOp = Number.isFinite(parsedOp) ? parsedOp : 1;

            if (dur <= 0) {
              item.opacity = targetOp;
              entry.opacityTween = null;
            } else {
              entry.opacityTween = { start: startOp, end: targetOp, duration: dur, elapsed: 0, ease };
            }
          }

          if (ev.changePosition) {
            const parsedX = Number(item.x);
            const parsedY = Number(item.y);
            const curX = Number.isFinite(parsedX) ? parsedX : 0;
            const curY = Number.isFinite(parsedY) ? parsedY : 0;
            item.x = curX;
            item.y = curY;
            const baseX = entry.posTween ? entry.posTween.endX : curX;
            const baseY = entry.posTween ? entry.posTween.endY : curY;
            const inX = parseFloat(ev.newX);
            const inY = parseFloat(ev.newY);
            const targetX = ev.isOffset
              ? baseX + (Number.isFinite(inX) ? inX : 0)
              : (Number.isFinite(inX) ? inX : curX);
            const targetY = ev.isOffset
              ? baseY + (Number.isFinite(inY) ? inY : 0)
              : (Number.isFinite(inY) ? inY : curY);
            const ease = ev.positionEase || 'linear';
            const rawTime = parseFloat(ev.positionTime);
            const dur = ease === 'instant' ? 0 : (Number.isFinite(rawTime) ? Math.max(0, Math.min(99, rawTime)) : 0);

            if (dur <= 0) {
              item.x = targetX;
              item.y = targetY;
              entry.posTween = null;
            } else {
              entry.posTween = { startX: curX, startY: curY, endX: targetX, endY: targetY, duration: dur, elapsed: 0, ease };
            }
            if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
          }

          if (ev.changeColor && ev.stageColor) {
            const isShape = item.type === 'shape';
            const curHex = isShape ? (item.fillColor || '#ff2a85') : (item.runtimeColorTint || '#ffffff');
            const startRgb = this.parseRgb(curHex, '#ffffff');
            const targetRgb = this.parseRgb(ev.stageColor, '#ffffff');
            const ease = ev.colorEase || 'linear';
            const rawTime = parseFloat(ev.colorTime);
            const dur = ease === 'instant' ? 0 : (Number.isFinite(rawTime) ? Math.max(0, Math.min(99, rawTime)) : 0);

            if (dur <= 0) {
              const hex = this.rgbToHex(targetRgb);
              if (isShape) item.fillColor = hex;
              else item.runtimeColorTint = hex;
              entry.colorTween = null;
            } else {
              entry.colorTween = { startRgb, targetRgb, isShape, duration: dur, elapsed: 0, ease };
            }
          }
          if (item.type === 'spritesheet' && typeof ev.stageAnimation === 'string' && ev.stageAnimation) {
            if (item.animations && Array.isArray(item.animations[ev.stageAnimation]) && item.animations[ev.stageAnimation].length > 0) {
              if (ev.stageAnimResetOnEnd) {
                if (!item._resetAnimOnEnd) {
                  item._prevAnimation = item.defaultAnimation || Object.keys(item.animations)[0] || '';
                }
                item._resetAnimOnEnd = true;
              } else {
                delete item._prevAnimation;
                delete item._resetAnimOnEnd;
              }
              item.defaultAnimation = ev.stageAnimation;
              item._startedAt = performance.now() / 1000;
              item._forceRestartAnim = true;
            }
          }
if (item.type === 'video' && typeof StageVideoController !== 'undefined') {
StageVideoController.applyStageEvent(item, ev, song);
}
});
if (this.lastTickPerf === null) {
this.lastTickPerf = performance.now();
}
return true;
},
update(isPaused = false) {
const now = performance.now();
if (isPaused) {
this.lastTickPerf = now;
return;
}
if (this.lastTickPerf === null) {
this.lastTickPerf = now;
return;
}
const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
this.lastTickPerf = now;
if (typeof StageVideoController !== 'undefined') {
StageVideoController.updatePlaybackState(isPaused);
}
for (const [id, entry] of this.tweens.entries()) {
const { item, opacityTween, posTween, colorTween } = entry;
if (opacityTween) {
opacityTween.elapsed += dt;
const rawT = Math.min(1, opacityTween.elapsed / opacityTween.duration);
const eased = this.evalEase(opacityTween.ease, rawT);
item.opacity = opacityTween.start + (opacityTween.end - opacityTween.start) * eased;
if (rawT >= 1) {
item.opacity = opacityTween.end;
entry.opacityTween = null;
}
}
if (posTween) {
posTween.elapsed += dt;
const rawT = Math.min(1, posTween.elapsed / posTween.duration);
const eased = this.evalEase(posTween.ease, rawT);
item.x = posTween.startX + (posTween.endX - posTween.startX) * eased;
item.y = posTween.startY + (posTween.endY - posTween.startY) * eased;
if (rawT >= 1) {
item.x = posTween.endX;
item.y = posTween.endY;
entry.posTween = null;
}
}
if (colorTween) {
colorTween.elapsed += dt;
const rawT = Math.min(1, colorTween.elapsed / colorTween.duration);
const eased = this.evalEase(colorTween.ease, rawT);
const hex = this.rgbToHex([
colorTween.startRgb[0] + (colorTween.targetRgb[0] - colorTween.startRgb[0]) * eased,
colorTween.startRgb[1] + (colorTween.targetRgb[1] - colorTween.startRgb[1]) * eased,
colorTween.startRgb[2] + (colorTween.targetRgb[2] - colorTween.startRgb[2]) * eased
]);
if (colorTween.isShape) item.fillColor = hex;
else item.runtimeColorTint = hex;
if (rawT >= 1) {
entry.colorTween = null;
}
}
if (!entry.opacityTween && !entry.posTween && !entry.colorTween) {
this.tweens.delete(id);
}
}
}
};

    const StageVideoController = {
      entries: new Map(),

      resolveUrl(url) {
        if (!url || typeof url !== 'string') return '';
        if (url.startsWith('blob:') || url.startsWith('data:')) return url;
        return typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(url) : url;
      },

      getOrCreate(item) {
        if (!item || !item.id) return null;
        const resolved = this.resolveUrl(item.url);
        let entry = this.entries.get(item.id);
        if (!entry) {
          const v = document.createElement('video');
          v.playsInline = true;
          v.preload = 'auto';
          v.controls = false;
          v.disablePictureInPicture = true;
          entry = { video: v, url: '', initialized: false, userStarted: false };
          this.entries.set(item.id, entry);
        }
        const v = entry.video;
        if (resolved && entry.url !== resolved) {
          entry.url = resolved;
          entry.initialized = false;
          v.src = resolved;
          v.load();
        }
        return entry;
      },

      syncElementSettings(item, song = AppState.activeSong, forceStart = false) {
        const entry = this.getOrCreate(item);
        if (!entry || !entry.url) return null;
        const v = entry.video;
        const isGameplay = AppState.screen === 'game';
        const rate = isGameplay && typeof getSongPlaybackRate === 'function' ? getSongPlaybackRate(song) : 1;

        v.loop = Boolean(item.looping);
        const audioOn = Boolean(item.playAudio);
        v.muted = !audioOn;
        v.volume = audioOn ? AppState.options.volume : 0;

        try {
          v.defaultPlaybackRate = rate;
          v.playbackRate = rate;
        } catch (_) {}

        if (forceStart || !entry.initialized) {
          entry.initialized = true;
          const shouldAutoPlay = item.playByDefault !== false;
          entry.userStarted = shouldAutoPlay;
          if (shouldAutoPlay && !(isGameplay && GameState.paused)) {
            v.play().catch(() => {});
          } else {
            v.pause();
          }
        }
        return v;
      },

      resetForSong(song) {
        this.stopAll();
        const items = Array.isArray(song?.customStage?.items) ? song.customStage.items : [];
        const activeIds = new Set();
        items.forEach(item => {
          if (!item || item.type !== 'video') return;
          activeIds.add(item.id);
          const entry = this.getOrCreate(item);
          if (!entry) return;
          entry.initialized = false;
          entry.userStarted = item.playByDefault !== false;
          try { entry.video.currentTime = 0; } catch (_) {}
          this.syncElementSettings(item, song, true);
        });
        for (const [id, entry] of this.entries.entries()) {
          if (!activeIds.has(id)) {
            entry.video.pause();
            entry.video.src = '';
            this.entries.delete(id);
          }
        }
      },

      applyStageEvent(item, ev, song) {
        const entry = this.getOrCreate(item);
        if (!entry) return;
        const v = entry.video;

        if (ev.videoToggleLoop) {
          item.looping = !Boolean(item.looping);
          v.loop = item.looping;
        }
        if (ev.videoToggleAudio) {
          item.playAudio = !Boolean(item.playAudio);
          v.muted = !item.playAudio;
          v.volume = item.playAudio ? AppState.options.volume : 0;
        }
        if (ev.videoSetTime) {
          const targetSec = Math.max(0, parseFloat(ev.videoTime) || 0);
          try { v.currentTime = targetSec; } catch (_) {}
          entry.userStarted = true;
          if (!(AppState.screen === 'game' && GameState.paused)) {
            v.play().catch(() => {});
          }
        } else if (ev.videoRestart) {
          try { v.currentTime = 0; } catch (_) {}
          entry.userStarted = true;
          if (!(AppState.screen === 'game' && GameState.paused)) {
            v.play().catch(() => {});
          }
        }
      },

      updatePlaybackState(isPaused) {
        for (const entry of this.entries.values()) {
          const v = entry.video;
          if (!entry.url) continue;
          if (isPaused) {
            if (!v.paused) v.pause();
          } else if (entry.userStarted && v.paused && !v.ended) {
            v.play().catch(() => {});
          }
        }
      },

      updateVolume() {
        for (const entry of this.entries.values()) {
          const v = entry.video;
          if (!v.muted) v.volume = AppState.options.volume;
        }
      },

      pauseAll() {
        for (const entry of this.entries.values()) {
          if (!entry.video.paused) entry.video.pause();
        }
      },

      resumeAll() {
        for (const entry of this.entries.values()) {
          if (entry.userStarted && entry.video.paused && !entry.video.ended) {
            entry.video.play().catch(() => {});
          }
        }
      },

      stopAll() {
        for (const entry of this.entries.values()) {
          entry.video.pause();
          entry.initialized = false;
          try { entry.video.currentTime = 0; } catch (_) {}
        }
      }
    };

    window.addEventListener('message', e => {
      const player = document.querySelector('#yt-player-frame iframe');
      if (e.origin !== 'https://www.youtube.com' || !player || e.source !== player.contentWindow) return;
      let data;
      try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (err) { return; }
      if (data && data.event === 'onReady') updateYouTubeVolume();
    });

    async function validateActiveMedia() {
      const song = AppState.activeSong;
      if (!song || song.mediaType === 'synth') return { valid: true };

      if (song.mediaType === 'youtube') {
        if (!song.youtubeId) return { valid: false, reason: 'Invalid YouTube video URL.' };
        return { valid: true };
      }

      if (song.mediaType === 'audio') {
        if (!song.audioUrl) {
          return { valid: false, reason: 'No audio URL or local file attached to this chart.' };
        }
        if (song.audioUrl.startsWith('blob:')) return { valid: true };

        return new Promise((resolve) => {
          const probe = new Audio();
          let settled = false;
          const finish = (res) => {
            if (settled) return;
            settled = true;
            probe.src = '';
            resolve(res);
          };
          const timer = setTimeout(() => finish({ valid: true }), 4500);
          probe.onloadedmetadata = () => {
            clearTimeout(timer);
            if (probe.duration && isFinite(probe.duration) && probe.duration > 0) {
              song.duration = Math.ceil(probe.duration);
            }
            song.introDuration = Math.max(0, Number(song.introDuration) || 0);
            song.endingDuration = Math.max(0, Number(song.endingDuration) || 0);
            finish({ valid: true });
          };
          probe.onerror = async () => {
            clearTimeout(timer);
            try {
              const buf = await ensureDecodedAudioBuffer(song.audioUrl);
              if (buf && buf.duration > 0) {
                song.duration = Math.ceil(buf.duration);
                song.introDuration = Math.max(0, Number(song.introDuration) || 0);
                song.endingDuration = Math.max(0, Number(song.endingDuration) || 0);
                finish({ valid: true });
                return;
              }
            } catch (_) {}
            finish({
              valid: false,
              reason: 'The audio URL could not be played. Make sure the link is public and points directly to an .MP3, .OGG, or .WAV file.'
            });
          };
          probe.src = song.audioUrl;
        });
      }
      return { valid: true };
    }


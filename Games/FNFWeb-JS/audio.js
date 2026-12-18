    // =========================================================================
    // 2. WEB AUDIO SYNTHESIZER & SFX ENGINE
    // =========================================================================
    function normalizeSynthSeed(value) {
      if (value === undefined || value === null) return 0;
      if (Number.isInteger(value) && value >= 0 && value <= 0xffffffff) return value;
      console.warn('Invalid synth seed:', value);
      return 0;
    }
 
    const SYNTH_ARRANGEMENTS = {
      overdrive: { transpose: 0, bass: 'sawtooth', pad: 'triangle', groove: 'driving' },
      bopeebo: { transpose: 2, bass: 'triangle', pad: 'triangle', groove: 'funk' },
      spookeez: { transpose: -3, bass: 'sine', pad: 'sine', groove: 'spooky' },
      dadbattle: { transpose: -1, bass: 'sawtooth', pad: 'triangle', groove: 'driving' }
    };

    function normalizeSynthArrangement(value) {
      if (value === undefined || value === null) return undefined;
      if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(SYNTH_ARRANGEMENTS, value)) return value;
      console.warn('Invalid synth arrangement:', value);
      return undefined;
    }

    function getSynthArrangement(song) {
      if (!song) return null;
      if (song.synthArrangement && Object.prototype.hasOwnProperty.call(SYNTH_ARRANGEMENTS, song.synthArrangement)) {
        return SYNTH_ARRANGEMENTS[song.synthArrangement];
      }
      return song.style === 'overdrive' ? SYNTH_ARRANGEMENTS.overdrive : null;
    }

    function getSynthArrangementStep(song, step) {
      const stepSec = 30 / song.bpm;
      const bar = Math.floor(step / 8);
      const barSec = stepSec * 8;
      const barTime = bar * barSec;
      const progress = barTime / song.duration;
      const section = barTime < Math.min(5, song.duration * 0.1) ? 'intro' : progress < 0.3 ? 'build' :
        progress < 0.58 ? 'main' : progress < 0.7 ? 'break' : progress < 0.92 ? 'finale' : 'outro';
      const seed = Number.isInteger(song.synthSeed) ? song.synthSeed : 0;
      const profile = getSynthArrangement(song);
      const beatStep = step % 8;
      const sectionStart = section === 'intro' ? 0 : section === 'build' ? Math.min(5, song.duration * 0.1) :
        section === 'main' ? song.duration * 0.3 : section === 'break' ? song.duration * 0.58 :
          section === 'finale' ? song.duration * 0.7 : song.duration * 0.92;
      const phraseBar = bar - Math.ceil(sectionStart / barSec - 1e-9);
      const phrasePosition = phraseBar % 8;
      const phraseCycle = Math.floor(phraseBar / 8);
      const progressions = [
        [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
        [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 10, 14]],
        [[0, 3, 7], [10, 14, 17], [8, 12, 15], [5, 8, 12]]
      ];
      const progressionOffset = (section === 'build' || section === 'intro' ? 1 : section === 'break' ? 2 : 0) + phraseCycle % 2;
      const chord = progressions[(seed + progressionOffset) % progressions.length][phrasePosition % 4];
      const full = section === 'main' || section === 'finale';
      const fill = phrasePosition === 3 || phrasePosition === 7;
      const variation = (phrasePosition + phraseCycle % 2) % 4;
      const funky = profile.groove === 'funk';
      const spooky = profile.groove === 'spooky';
      const bassPatterns = [
        [0, 0, 0, 2, 2, 0, 0, 2],
        [0, 0, 2, 0, 2, 0, 2, 0],
        [0, 2, 0, 0, 2, 2, 0, 2],
        [0, 0, 2, 2, 0, 2, 0, 2]
      ];
      return {
        section,
        chord,
        kick: beatStep === 0 || (section !== 'break' && beatStep === 4) ||
          (funky && section !== 'intro' && beatStep === (variation % 2 ? 5 : 3)) ||
          (full && !spooky && ((variation % 2 === 0 && beatStep === 3) ||
            (variation % 2 === 1 && beatStep === 5) || (fill && beatStep === 7))),
        snare: section !== 'intro' && section !== 'outro' &&
          (beatStep === 6 || (!spooky && beatStep === 2) || (fill && beatStep === 7)),
        hat: section !== 'outro' && (beatStep % 2 === 1 || (full && beatStep % 2 === 0 && (variation !== 2 || beatStep !== 4))),
        bass: section !== 'intro' && section !== 'outro' &&
          (beatStep % 2 === 0 || (full && (beatStep + variation) % 4 !== 1) ||
            (funky && beatStep === (variation % 2 ? 5 : 3))),
        pad: beatStep === 0,
        bassMidi: 36 + profile.transpose + chord[bassPatterns[variation][beatStep]] + (fill && beatStep === 7 ? 12 : 0),
        accent: beatStep === 0 || (fill && beatStep === 7)
      };
    }

    function scheduleSynthArrangementStep(ctx, output, noise, song, step, time, rate = 1) {
      const profile = getSynthArrangement(song);
      const part = getSynthArrangementStep(song, step);
      const stepSec = 30 / song.bpm;
      const remaining = (song.duration - step * stepSec) / rate;
      if (remaining <= 0) return;
      const freq = midi => 440 * Math.pow(2, (midi - 69) / 12);
      const tone = (type, hz, duration, volume, attack = 0.008, cutoff = 0) => {
        duration = Math.min(duration / rate, remaining);
        if (duration <= 0.01 / rate) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.type = type;
        osc.frequency.setValueAtTime(hz, time);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.linearRampToValueAtTime(volume, time + Math.min(attack / rate, duration / 3));
        gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
        if (cutoff) {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(cutoff, time);
          osc.connect(filter).connect(gain);
        } else {
          osc.connect(gain);
        }
        gain.connect(output);
        osc.start(time);
        osc.stop(time + duration + 0.01);
      };
      const percussion = (duration, volume, cutoff) => {
        duration = Math.min(duration / rate, remaining);
        if (duration <= 0.01 / rate) return;
        const source = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.buffer = noise;
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(cutoff, time);
        gain.gain.setValueAtTime(volume, time);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
        source.connect(filter).connect(gain).connect(output);
        source.start(time);
        source.stop(time + duration);
      };
      if (part.kick) {
        const duration = Math.min(0.16 / rate, remaining);
        if (duration > 0.01 / rate) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          gain.gain.value = 0;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(145, time);
          osc.frequency.exponentialRampToValueAtTime(42, time + duration);
          gain.gain.setValueAtTime(0.24, time);
          gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
          osc.connect(gain).connect(output);
          osc.start(time);
          osc.stop(time + duration + 0.01);
        }
      }
      if (part.snare) {
        percussion(0.13, 0.11, 1500);
        tone('triangle', 185, 0.1, 0.07);
      }
      if (part.hat) percussion(0.045, part.accent ? 0.035 : 0.022, 6500);
      if (part.bass) tone(profile.bass, freq(part.bassMidi), stepSec * 0.85, 0.11, 0.006, 650);
      if (part.pad) {
        const volume = part.section === 'intro' || part.section === 'break' ? 0.028 : 0.018;
        part.chord.forEach(note => tone(profile.pad, freq(48 + profile.transpose + note), stepSec * 7.5, volume, 0.08));
      }
    }

    const MENU_MUSIC_SONG = {
      bpm: 112, duration: 48 * 240 / 112, style: 'overdrive', synthArrangement: 'bopeebo', synthSeed: 24
    };
    const MENU_MUSIC_MELODIES = [
      [0, -1, 1, -1, 2, -1, 1, -1],
      [0, -1, 2, -1, 1, -1, -1, 0],
      [1, -1, 0, -1, 2, -1, 1, -1],
      [2, -1, 1, -1, 0, -1, -1, -1],
      [0, -1, 1, -1, 2, -1, 1, -1],
      [2, -1, 1, -1, 0, -1, -1, 1],
      [1, -1, 2, -1, 0, -1, 1, -1],
      [0, -1, -1, 1, 2, -1, -1, -1]
    ];

    function scheduleMenuMusicStep(ctx, output, noise, step, time) {
      const loopStep = step % (48 * 8);
      scheduleSynthArrangementStep(ctx, output, noise, MENU_MUSIC_SONG, loopStep, time);
      const degree = MENU_MUSIC_MELODIES[Math.floor(loopStep / 8) % MENU_MUSIC_MELODIES.length][loopStep % 8];
      if (degree < 0) return;
      const chord = getSynthArrangementStep(MENU_MUSIC_SONG, loopStep).chord;
      const midi = 72 + SYNTH_ARRANGEMENTS.bopeebo.transpose + chord[degree];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const duration = (30 / MENU_MUSIC_SONG.bpm) * 1.5;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440 * Math.pow(2, (midi - 69) / 12), time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.045, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      osc.connect(gain).connect(output);
      osc.start(time);
      osc.stop(time + duration + 0.01);
    }

    function waveformBarHeights(samples, count, volume, maxHeight, sensitivity = 600) {
      return Array.from({ length: count }, (_, index) => {
        const start = Math.floor(index * samples.length / count);
        const end = Math.floor((index + 1) * samples.length / count);
        let sum = 0;
        for (let i = start; i < end; i++) sum += samples[i] * samples[i];
        const level = end > start ? Math.sqrt(sum / (end - start)) * volume : 0;
        return Math.min(maxHeight, 4 + Math.round(Math.sqrt(level) * sensitivity));
      });
    }

    function getMenuVisualizerColors(song = (typeof AppState !== 'undefined' ? AppState.activeSong : null)) {
      const opts = (typeof AppState !== 'undefined' && AppState.options) ? AppState.options : {};
      const getHex = (side, fallback) => {
        const icon = typeof getHealthIcon === 'function' && song ? getHealthIcon(song, side) : null;
        const hex = icon && typeof icon.healthColor === 'string' ? icon.healthColor.trim() : '';
        return /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
      };
      const playerColor = getHex('player', '#26ff6b');
      const opponentColor = getHex('opponent', '#a855f7');
      const mode = opts.visualizerColorMode || 'custom';

      if (mode === 'icons') return { start: opponentColor, end: playerColor, playerColor, opponentColor };
      if (mode === 'player') return { start: playerColor, end: playerColor, playerColor, opponentColor };
      if (mode === 'opponent') return { start: opponentColor, end: opponentColor, playerColor, opponentColor };
      if (mode === 'swapped-icons') return { start: playerColor, end: opponentColor, playerColor, opponentColor };
      return {
        start: opts.visualizerColorStart || opponentColor,
        end: opts.visualizerColorEnd || playerColor,
        playerColor,
        opponentColor
      };
    }

    function getMenuVisualizerBars(count = 32, maxHeight = 140) {
      const analyser = SoundEngine.menuMusicAnalyser;
      const vol = Number.isFinite(AppState?.options?.volume) ? Math.max(0, Math.min(1, AppState.options.volume)) : 0.8;
      if (!analyser || vol <= 0.001) {
        return new Array(count).fill(4);
      }

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(freqData);

      const gainFactor = SoundEngine.menuMusicBus
        ? Math.max(0.1, Math.min(1, SoundEngine.menuMusicBus.gain.value / 0.4))
        : 1;
      // Scale smoothly from 15% height at very low volume up to 100% at max volume without clipping
      const volumeScale = (0.15 + vol * 0.85) * gainFactor;

      // Cover bass through upper-mid presence (bins 2..~260 out of 1024 at 48kHz)
      const minBin = 2;
      const usableBins = Math.min(freqData.length, 260);
      return Array.from({ length: count }, (_, i) => {
        const startRatio = Math.pow(i / count, 1.45);
        const endRatio = Math.pow((i + 1) / count, 1.45);
        const start = minBin + Math.floor(startRatio * (usableBins - minBin));
        const end = Math.max(start + 1, minBin + Math.ceil(endRatio * (usableBins - minBin)));

        let sum = 0;
        let peak = 0;
        for (let b = start; b < end; b++) {
          const val = freqData[b] / 255;
          sum += val;
          if (val > peak) peak = val;
        }
        const avg = sum / (end - start);

        // Slight high-frequency tilt so treble bars dance alongside bass instead of staying tiny
        const tilt = 0.85 + (i / Math.max(1, count - 1)) * 0.45;
        const rawEnergy = Math.min(1, (avg * 0.65 + peak * 0.35) * tilt);
        // Gamma curve (1.6) keeps normal loudness dynamic and leaves headroom before hitting maxHeight
        const shaped = Math.pow(rawEnergy, 1.6) * volumeScale;
        return Math.min(maxHeight, Math.max(4, Math.round(4 + shaped * (maxHeight - 4))));
      });
    }

    const EDITOR_SFX_FILES = {
      sustainAdd: 'songs/sounds/editor/sustainAdd.ogg',
      sustainDelete: 'songs/sounds/editor/sustainDelete.ogg',
      strumUnlock: 'songs/sounds/editor/strumUnlock.ogg',
      strumLock: 'songs/sounds/editor/strumLock.ogg',
      snappingChange: 'songs/sounds/editor/snappingChange.ogg',
      scroll: 'songs/sounds/editor/scroll.ogg',
      notePlace: 'songs/sounds/editor/notePlace.ogg',
      noteDelete: 'songs/sounds/editor/noteDelete.ogg',
      metronome: 'songs/sounds/editor/metronome.ogg',
      hitsound: 'songs/sounds/editor/hitsound.ogg'
    };

    const SoundEngine = {
      ctx: null,
      masterGain: null,
      editorSFXBuffers: {},
      editorSFXLoading: {},
      loopTimer: null,
      synthBus: null,
      synthNoise: null,
      menuMusicTimer: null,
      menuMusicBus: null,
      menuMusicAnalyser: null,
      menuMusicAudio: null,
      menuMusicPlayPromise: null,
      menuMusicSourceNode: null,
      menuMusicCurrentTrack: 'default',
      menuMusicFadeRaf: null,
      menuMusicFadeGen: 0,
      menuMusicLocked: false,
      menuMusicPendingArgs: null,
      setMenuMusicLocked(locked, { fadeInMs = 450 } = {}) {
        this.menuMusicLocked = Boolean(locked);
        if (this.menuMusicLocked) {
          this._cancelMenuMusicFade();
          if (this.menuMusicTimer) {
            clearInterval(this.menuMusicTimer);
            this.menuMusicTimer = null;
          }
          if (this.menuMusicAudio) {
            const audio = this.menuMusicAudio;
            const pendingPlay = this.menuMusicPlayPromise;
            if (pendingPlay && typeof pendingPlay.then === 'function') {
              pendingPlay.then(() => {
                if (this.menuMusicLocked && this.menuMusicAudio === audio) {
                  audio.pause();
                }
              }).catch(() => {});
            } else {
              audio.pause();
            }
          }
          if (this.menuMusicBus) {
            this.menuMusicBus.gain.value = 0;
          }
          return;
        }

        const pending = this.menuMusicPendingArgs;
        this.menuMusicPendingArgs = null;
        if (pending) {
          this.startMenuMusic(pending.trackOverride, 0);
        } else if (this.menuMusicBus) {
          if (this.menuMusicAudio && this.ctx && this.ctx.state === 'running') {
            this.menuMusicAudio.play().catch(() => {});
          }
          if (this.menuMusicCurrentTrack === 'default' && !this.menuMusicTimer && this.menuMusicAnalyser) {
            const ctx = this.ensureContext();
            if (ctx) {
              const noise = this.getSynthNoise(ctx);
              const stepSec = 30 / MENU_MUSIC_SONG.bpm;
              let nextTime = ctx.currentTime + 0.02;
              let step = 0;
              const tick = () => {
                if (!this.menuMusicBus || this.menuMusicLocked || ctx.state !== 'running') return;
                if (nextTime < ctx.currentTime - stepSec) {
                  const missed = Math.floor((ctx.currentTime - nextTime) / stepSec);
                  nextTime += missed * stepSec;
                  step += missed;
                }
                while (nextTime < ctx.currentTime + 0.12) {
                  scheduleMenuMusicStep(ctx, this.menuMusicAnalyser, noise, step++, Math.max(nextTime, ctx.currentTime + 0.001));
                  nextTime += stepSec;
                }
              };
              tick();
              this.menuMusicTimer = setInterval(tick, 25);
            }
          }
        }
        if (this.menuMusicBus) {
          this._fadeMenuMusicBus(0.4, fadeInMs);
        }
      },
      preloadEditorSFX(type) {
        const source = EDITOR_SFX_FILES[type];
        if (!source || this.editorSFXBuffers[type] || this.editorSFXLoading[type]) return;
        const ctx = this.ensureContext();
        if (!ctx) return;
        this.editorSFXLoading[type] = fetch(source)
          .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          })
          .then(buf => ctx.decodeAudioData(buf))
          .then(decoded => {
            this.editorSFXBuffers[type] = decoded;
          })
          .catch(err => {
            console.warn(`Could not preload editor sound "${type}":`, err);
          })
          .finally(() => {
            delete this.editorSFXLoading[type];
          });
      },
      preloadAllEditorSFX() {
        Object.keys(EDITOR_SFX_FILES).forEach(type => this.preloadEditorSFX(type));
      },
      playEditorSFX(type, delaySec = 0) {
        const source = EDITOR_SFX_FILES[type];
        if (!source) {
          console.warn('Unknown editor sound effect:', type);
          return;
        }
        const ctx = this.ensureContext();
        const buffer = this.editorSFXBuffers[type];
        if (ctx && buffer) {
          const node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(this.masterGain);
          const safeDelay = Number.isFinite(delaySec) ? Math.max(0, delaySec) : 0;
          node.start(ctx.currentTime + safeDelay);
          return;
        }
        if (ctx && !this.editorSFXLoading[type]) {
          this.preloadEditorSFX(type);
        }
        const audio = new Audio(source);
        audio.volume = AppState.options.volume;
        const playback = audio.play();
        if (playback && typeof playback.catch === 'function') {
          playback.catch(error => console.warn(`Could not play editor sound "${type}":`, error));
        }
      },
      ensureContext() {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = AppState.options.volume;
            this.masterGain.connect(this.ctx.destination);
          }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(err => console.warn('Could not resume audio:', err));
        }
        return this.ctx;
      },
      getSynthNoise(ctx) {
        if (!this.synthNoise) {
          this.synthNoise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.15), ctx.sampleRate);
          const samples = this.synthNoise.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        }
        return this.synthNoise;
      },
      _cancelMenuMusicFade() {
        this.menuMusicFadeGen++;
        if (this.menuMusicFadeRaf) {
          cancelAnimationFrame(this.menuMusicFadeRaf);
          this.menuMusicFadeRaf = null;
        }
      },
      _fadeMenuMusicBus(targetGain, durationMs = 450) {
        this._cancelMenuMusicFade();
        const bus = this.menuMusicBus;
        if (!bus) return Promise.resolve();
        const gen = this.menuMusicFadeGen;
        const startGain = bus.gain.value;
        const startTime = performance.now();
        return new Promise(resolve => {
          const step = (now) => {
            if (gen !== this.menuMusicFadeGen || this.menuMusicBus !== bus) {
              resolve();
              return;
            }
            const t = Math.min(1, (now - startTime) / Math.max(1, durationMs));
            bus.gain.value = startGain + (targetGain - startGain) * t;
            if (t < 1) {
              this.menuMusicFadeRaf = requestAnimationFrame(step);
            } else {
              this.menuMusicFadeRaf = null;
              resolve();
            }
          };
          this.menuMusicFadeRaf = requestAnimationFrame(step);
        });
      },
      startMenuMusic(trackOverride = null, initialGain = 0.4) {
        if (this.menuMusicLocked) {
          this.menuMusicPendingArgs = { trackOverride, initialGain };
          return;
        }
        const ctx = this.ensureContext();
        if (!ctx) {
          console.warn('Menu music requires Web Audio');
          document.getElementById('menu-music-prompt').textContent = 'Menu music requires Web Audio support';
          return;
        }
        const track = trackOverride || AppState.options.menuMusic || 'default';
        if (this.menuMusicBus && this.menuMusicCurrentTrack === track) {
          if (this.menuMusicAudio && this.menuMusicAudio.paused && ctx.state === 'running') {
            this.menuMusicAudio.play().catch(() => {});
          }
          return;
        }
        this.stopMenuMusic();
        this.menuMusicCurrentTrack = track;

        const output = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.78;
        output.gain.value = initialGain;
        analyser.connect(output);
        output.connect(this.masterGain);
        this.menuMusicBus = output;
        this.menuMusicAnalyser = analyser;

        if (track !== 'default') {
          const audio = new Audio();
          audio.crossOrigin = 'anonymous';
          audio.loop = true;
          audio.preload = 'auto';
          audio.src = track;
          const sourceNode = ctx.createMediaElementSource(audio);
          sourceNode.connect(analyser);
          this.menuMusicAudio = audio;
          this.menuMusicSourceNode = sourceNode;
          const playPromise = audio.play();
          this.menuMusicPlayPromise = playPromise;
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise.then(() => {
              if (this.menuMusicPlayPromise === playPromise) {
                this.menuMusicPlayPromise = null;
              }
              if (this.menuMusicLocked || this.menuMusicAudio !== audio) {
                audio.pause();
                return;
              }
              const prompt = document.getElementById('menu-music-prompt');
              if (prompt) prompt.classList.add('hidden');
            }).catch(err => {
              if (this.menuMusicPlayPromise === playPromise) {
                this.menuMusicPlayPromise = null;
              }
              if (err && err.name === 'AbortError') return;
              console.warn('Menu music file playback blocked or failed:', err);
            });
          }
          return;
        }

        const noise = this.getSynthNoise(ctx);
        const stepSec = 30 / MENU_MUSIC_SONG.bpm;
        let nextTime = ctx.currentTime + 0.02;
        let step = 0;
        const tick = () => {
          if (this.menuMusicLocked || ctx.state !== 'running') return;
          if (nextTime < ctx.currentTime - stepSec) {
            const missed = Math.floor((ctx.currentTime - nextTime) / stepSec);
            nextTime += missed * stepSec;
            step += missed;
          }
          while (nextTime < ctx.currentTime + 0.12) {
            scheduleMenuMusicStep(ctx, analyser, noise, step++, Math.max(nextTime, ctx.currentTime + 0.001));
            nextTime += stepSec;
          }
          document.getElementById('menu-music-prompt').classList.add('hidden');
        };
        tick();
        this.menuMusicTimer = setInterval(tick, 25);
      },
      async transitionMenuMusic(track) {
        const nextTrack = track || 'default';
        if (this.menuMusicBus) {
          await this._fadeMenuMusicBus(0, 450);
        }
        this.stopMenuMusic();
        this.startMenuMusic(nextTrack, 0);
        await this._fadeMenuMusicBus(0.4, 550);
      },
      stopMenuMusic() {
        this._cancelMenuMusicFade();
        if (this.menuMusicTimer) {
          clearInterval(this.menuMusicTimer);
          this.menuMusicTimer = null;
        }
        if (this.menuMusicAudio) {
          const audio = this.menuMusicAudio;
          const pendingPlay = this.menuMusicPlayPromise;
          this.menuMusicAudio = null;
          this.menuMusicPlayPromise = null;
          if (pendingPlay && typeof pendingPlay.then === 'function') {
            pendingPlay.then(() => {
              audio.pause();
              audio.src = '';
            }).catch(() => {
              audio.src = '';
            });
          } else {
            audio.pause();
            audio.src = '';
          }
        }
        if (this.menuMusicSourceNode) {
          try { this.menuMusicSourceNode.disconnect(); } catch (_) {}
          this.menuMusicSourceNode = null;
        }
        if (this.menuMusicBus) {
          this.menuMusicBus.disconnect();
          this.menuMusicBus = null;
        }
        if (this.menuMusicAnalyser) {
          this.menuMusicAnalyser.disconnect();
          this.menuMusicAnalyser = null;
        }
      },
      playMenuSFX(type) {
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(this.masterGain);

        if (type === 'scroll') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(680, now + 0.06);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
          osc.start(now);
          osc.stop(now + 0.075);
        } else if (type === 'confirm') {
          osc.type = 'square';
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.setValueAtTime(660, now + 0.06);
          osc.frequency.setValueAtTime(880, now + 0.12);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          osc.start(now);
          osc.stop(now + 0.25);
        } else if (type === 'cancel') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(340, now);
          osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          osc.start(now);
          osc.stop(now + 0.16);
        } else if (type === 'hit') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(950, now);
          osc.frequency.exponentialRampToValueAtTime(320, now + 0.04);
          gain.gain.setValueAtTime(0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
          osc.start(now);
          osc.stop(now + 0.05);
        } else if (type === 'metronome') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(1100, now);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
          osc.start(now);
          osc.stop(now + 0.04);
        } else if (type === 'miss') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(150, now);
          osc.frequency.linearRampToValueAtTime(85, now + 0.18);
          gain.gain.setValueAtTime(0.16, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
          osc.start(now);
          osc.stop(now + 0.2);
        }
      },
      playVocalNote(lane, isPlayer, durSec = 0.14) {
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime;
        const rate = MediaController.playbackRate;
        durSec /= rate;
        const scale = isPlayer ? [392.0, 440.0, 523.25, 587.33] : [196.0, 220.0, 261.63, 293.66];
        let freq = scale[lane % 4];
        const song = AppState.activeSong;
        if (song && getSynthArrangement(song) && song.mediaType === 'synth') {
          const step = Math.floor(MediaController.getCurrentTimeSec() / (30 / song.bpm));
          const chord = getSynthArrangementStep(song, step).chord;
          const midi = (isPlayer ? 60 : 48) + getSynthArrangement(song).transpose + chord[lane % 3] + (lane === 3 ? 12 : 0);
          freq = 440 * Math.pow(2, (midi - 69) / 12);
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isPlayer ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.02, now + Math.min(0.4 / rate, durSec));
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.45 / rate, Math.max(0.09 / rate, durSec)));
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + Math.min(0.46 / rate, Math.max(0.1 / rate, durSec)));
      },
      startSynthBacking(bpm, startSec = 0) {
        this.stopSynthBacking();
        const ctx = this.ensureContext();
        if (!ctx) return;
        const song = AppState.activeSong;
        const rate = MediaController.playbackRate;
        const output = ctx.createGain();
        output.gain.value = getSynthArrangement(song) ? 0.8 : 1;
        output.connect(this.masterGain);
        this.synthBus = output;
        const stepSec = 30 / bpm;
        const lookaheadSec = 0.14;
        let nextStep = Math.max(0, Math.floor(startSec / stepSec));
        const endingSec = Math.max(0, Number(song?.endingDuration) || 0);
        const maxDuration = (song?.duration || 60) + endingSec;
        const tick = () => {
          if (!this.synthBus || this.synthBus !== output) return;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
            return;
          }
          if (ctx.state !== 'running') return;
          const songTime = MediaController.getCurrentTimeSec();
          if (!Number.isFinite(songTime)) return;
          // If songTime jumped backward (seek/loop), rewind nextStep; if far behind (> 0.25s), resync without losing beat grid
          const expectedStep = Math.floor(songTime / stepSec);
          if (nextStep > expectedStep + 2 || songTime - nextStep * stepSec > 0.25) {
            nextStep = Math.max(0, expectedStep);
          }
          const horizon = Math.min(maxDuration, songTime + lookaheadSec * rate);
          while (nextStep * stepSec <= horizon) {
            const stepSongSec = nextStep * stepSec;
            if (stepSongSec >= songTime - 0.015 * rate) {
              const audioTime = ctx.currentTime + Math.max(0.002, (stepSongSec - songTime) / rate);
              if (getSynthArrangement(song)) {
                scheduleSynthArrangementStep(ctx, output, this.getSynthNoise(ctx), song, nextStep, audioTime, rate);
              } else if (nextStep % 2 === 0) {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(nextStep % 4 === 0 ? 120 : 95, audioTime);
                osc.frequency.exponentialRampToValueAtTime(42, audioTime + 0.12 / rate);
                gain.gain.setValueAtTime(0.16, audioTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioTime + 0.13 / rate);
                osc.connect(gain);
                gain.connect(output);
                osc.start(audioTime);
                osc.stop(audioTime + 0.14 / rate);
              } else {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'square';
                osc.frequency.setValueAtTime(1400, audioTime);
                gain.gain.setValueAtTime(0.03, audioTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioTime + 0.03 / rate);
                osc.connect(gain);
                gain.connect(output);
                osc.start(audioTime);
                osc.stop(audioTime + 0.035 / rate);
              }
            }
            nextStep++;
          }
        };
        tick();
        this.loopTimer = setInterval(tick, 20);
      },
      stopSynthBacking() {
        if (this.loopTimer) {
          clearInterval(this.loopTimer);
          this.loopTimer = null;
        }
        if (this.synthBus) {
          this.synthBus.disconnect();
          this.synthBus = null;
        }
      }
    };


    // =========================================================================
    // 8. CORE FNF GAMEPLAY ENGINE
    // =========================================================================
    document.getElementById('btn-launch-game').addEventListener('click', startGameplay);

    const SAW_ATTACK_ASSETS = {
      saw: {
        png: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/saw_assets/spritemap1.png',
        spritemap: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/saw_assets/spritemap1.json',
        animation: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/saw_assets/Animation.json'
      },
      warning: {
        png: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/warning/spritemap1.png',
        spritemap: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/warning/spritemap1.json',
        animation: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/saw_mechanic/warning/Animation.json'
      },
      alerts: [
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/alerts/alert-1.ogg',
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/alerts/alert-2.ogg',
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/alerts/alert-3.ogg'
      ],
      attacks: [
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/attacks/attack-1.ogg',
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/attacks/attack-2.ogg',
        'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/sounds/attacks/attack-3.ogg'
      ]
    };

    const SawAttackController = {
      loaded: false,
      loadingPromise: null,
      sawSheet: null,
      warningSheet: null,
      alertBuffers: [],
      attackBuffers: [],
      activeSequences: [],
      timers: [], // { id, fn, remainingMs, startedAtMs }
      activeSounds: new Set(),
      pausedAtMs: 0,
      pendingAttacks: [], // { sawNumber, strikeAtMs, hitWindowMs, resolved, dodged }
      dodgePressedAtMs: -Infinity,
      hitLockUntilMs: -Infinity,
      dodgeLockedUntilSeqEnd: false,
      hitWindowMs: 166.7,

      // Default timing controls (can be overridden per event via ev.gapMs, ev.gapSec, ev.gapBeats, ev.attackDelayMs)
      defaultGapBeats: 1.0,       // 1.0 = 1 beat gap between sounds
      defaultAttackDelayRatio: 0, // How far into the attack beat the saw actually strikes (0.5 = half beat after attack cue)

      // Only use dodge, dodge back, hurt, and hurt back animations
      dodgeAnims: {
        1: 'dodge',
        2: 'dodge',
        3: 'dodge'
      },
      dodgeBackAnims: {
        1: 'dodge back',
        2: 'dodge back',
        3: 'dodge back'
      },
      hitAnims: {
        1: 'hurt',
        2: 'hurt',
        3: 'hurt'
      },
      hitBackAnims: {
        1: 'hurt back',
        2: 'hurt back',
        3: 'hurt back'
      },

      // Standard stage layout
      layout: {
        warningX: 0.48,
        warningY: 0.48,
        warningScale: 0.85,
        sawX: 0.57,
        sawY: 0.70,
        sawScale: 1.0
      },

      // Separate offset & scale for Erect / Nightmare stage layout (0.6x camera zoom)
      erectLayout: {
        warningX: 0.48,
        warningY: 0.48,
        warningScale: 0.85,
        sawX: 0.45,
        sawY: 1.3,
        sawScale: 1
      },

      currentLayout: null,

      isErectOrNightmare(song = AppState?.activeSong) {
        if (!song) return false;
        const selectedDiff = String(AppState?.selectedDifficulty || AppState?.difficulty || '').toLowerCase();
        const diff = String(song.difficultyName || song.difficulty || '').toLowerCase();
        const title = String(song.title || song.id || '').toLowerCase();
        const stageName = String(song.customStage?.name || '').toLowerCase();
        return /erect|nightmare/.test(selectedDiff) ||
          /erect|nightmare/.test(diff) ||
          /erect|nightmare/.test(title) ||
          /erect|nightmare/.test(stageName);
      },

      refreshLayout(song = AppState?.activeSong) {
        const base = this.isErectOrNightmare(song) ? this.erectLayout : this.layout;
        const stageOverride = song?.customStage?.sawLayout;
        this.currentLayout = stageOverride && typeof stageOverride === 'object'
          ? { ...base, ...stageOverride }
          : { ...base };
        return this.currentLayout;
      },

      getActiveLayout(song = AppState?.activeSong) {
        return this.currentLayout || this.refreshLayout(song);
      },

      // Exact frame ranges (24 FPS) from Animation.json for both atlases
      warningRanges: {
        'alert-1-beat-1': [0, 7],
        'alert-1-beat-2': [8, 15],
        'alert-1-attack': [16, 27],
        'alert-2-beat-1': [28, 35],
        'alert-2-beat-2': [36, 43],
        'alert-2-attack-1': [44, 55],
        'alert-2-attack-2': [56, 67]
      },
      sawRanges: {
        alert: [0, 14],
        attack: [15, 29]
      },

      async preload() {
        if (this.loaded) return true;
        if (this.loadingPromise) return this.loadingPromise;
        this.loadingPromise = (async () => {
          try {
            const loadAtlas = async (cfg) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.src = cfg.png;
              const [mapRes, animRes] = await Promise.all([
                fetch(cfg.spritemap).then(r => r.json()),
                fetch(cfg.animation).then(r => r.json())
              ]);

              const sprites = {};
              const spriteList = mapRes?.ATLAS?.SPRITES || [];
              for (let i = 0; i < spriteList.length; i++) {
                const s = spriteList[i]?.SPRITE;
                if (s && s.name != null) {
                  sprites[s.name] = {
                    x: Number(s.x) || 0,
                    y: Number(s.y) || 0,
                    w: Number(s.w) || 0,
                    h: Number(s.h) || 0,
                    rotated: Boolean(s.rotated)
                  };
                }
              }

              const symbols = {};
              const symList = animRes?.SD?.S || [];
              for (let i = 0; i < symList.length; i++) {
                const sym = symList[i];
                if (sym && sym.SN && sym.TL) {
                  symbols[sym.SN] = sym;
                }
              }

              const timeline = animRes?.AN?.TL || null;
              return {
                imageAsset: { image: img },
                atlasData: { sprites, symbols },
                timeline
              };
            };

            // Preload audio into reusable HTMLAudioElement pools for instant playback
            const preloadAudio = (url) => {
              const el = new Audio();
              el.preload = 'auto';
              el.crossOrigin = 'anonymous';
              el.src = url;
              el.load();
              return el;
            };

            this.alertBuffers = SAW_ATTACK_ASSETS.alerts.map(preloadAudio);
            this.attackBuffers = SAW_ATTACK_ASSETS.attacks.map(preloadAudio);

            [this.sawSheet, this.warningSheet] = await Promise.all([
              loadAtlas(SAW_ATTACK_ASSETS.saw),
              loadAtlas(SAW_ATTACK_ASSETS.warning)
            ]);
            this.loaded = true;
            return true;
          } catch (err) {
            console.warn('SawAttackController preload failed:', err);
            return false;
          } finally {
            this.loadingPromise = null;
          }
        })();
        return this.loadingPromise;
      },

      playSound(url, pool = null, index = -1) {
        const vol = Math.max(0, Math.min(1, Number(AppState?.options?.volume) || 1));
        const audio = (pool && pool[index]) ? pool[index].cloneNode() : new Audio(url);
        audio.volume = vol;
        this.activeSounds.add(audio);
        const cleanup = () => this.activeSounds.delete(audio);
        audio.addEventListener('ended', cleanup, { once: true });
        audio.addEventListener('error', cleanup, { once: true });
        if (!GameState.paused) {
          audio.play().catch(cleanup);
        }
      },

      pause() {
        if (this.pausedAtMs > 0) return;
        const now = performance.now();
        this.pausedAtMs = now;
        for (const t of this.timers) {
          if (t.id !== null) {
            clearTimeout(t.id);
            t.id = null;
            t.remainingMs = Math.max(0, t.remainingMs - (now - t.startedAtMs));
          }
        }
        for (const audio of this.activeSounds) {
          try { audio.pause(); } catch (_) {}
        }
      },

      resume() {
        if (this.pausedAtMs <= 0) return;
        const now = performance.now();
        const pauseDurationMs = Math.max(0, now - this.pausedAtMs);
        this.pausedAtMs = 0;

        for (const seq of this.activeSequences) {
          seq.startedAt += pauseDurationMs;
        }
        for (const atk of this.pendingAttacks) {
          atk.strikeAtMs += pauseDurationMs;
        }
        if (Number.isFinite(this.dodgePressedAtMs) && this.dodgePressedAtMs > 0) {
          this.dodgePressedAtMs += pauseDurationMs;
        }
        if (Number.isFinite(this.hitLockUntilMs) && this.hitLockUntilMs > 0) {
          this.hitLockUntilMs += pauseDurationMs;
        }

        for (const t of this.timers) {
          if (t.id === null) {
            t.startedAtMs = now;
            t.id = setTimeout(() => {
              this.timers = this.timers.filter(item => item !== t);
              if (GameState.running && !GameState.paused) t.fn();
            }, t.remainingMs);
          }
        }
        for (const audio of this.activeSounds) {
          try { audio.play().catch(() => {}); } catch (_) {}
        }
      },

      playPlayerAnim(animName, durationSec = 0.45, sawNumber = 1, holdLastFrame = false) {
        if (!animName || !GameState) return;
        const now = performance.now();
        const isHitAnim = Object.values(this.hitAnims || {}).includes(animName)
          || Object.values(this.hitBackAnims || {}).includes(animName);
        const isDodgeAnim = Object.values(this.dodgeAnims || {}).includes(animName)
          || Object.values(this.dodgeBackAnims || {}).includes(animName);
        const current = GameState.linePoses?.player;

        // Only block a dodge if the SAME saw already hit the player (never block subsequent saws #2/#3)
        if (isDodgeAnim && ((current?.isHitAnim && current.sawNumber === sawNumber && current.timer > 0) || now < this.hitLockUntilMs)) {
          return;
        }

        const actualDuration = Math.max(0.2, durationSec);
        if (isHitAnim) {
          this.hitLockUntilMs = now + Math.min(220, actualDuration * 1000);
          this.dodgePressedAtMs = -Infinity;
        } else if (isDodgeAnim) {
          this.hitLockUntilMs = -Infinity;
        }

        const nowSec = now / 1000;
        const poseData = {
          pose: -1,
          animation: animName,
          isSawAnim: true,
          isHitAnim,
          sawNumber,
          revertToIdle: !holdLastFrame,
          timer: holdLastFrame ? Infinity : actualDuration,
          startedAt: nowSec
        };

        GameState.bfPose = -1;
        GameState.bfPoseTimer = 0;
        GameState.linePoses.player = { ...poseData };

        const song = AppState?.activeSong;
        if (song && typeof getSongStrumLines === 'function') {
          getSongStrumLines(song)
            .filter(l => typeof isPlayerStrumLine === 'function' && isPlayerStrumLine(l))
            .forEach(l => {
              if (l && l.id) GameState.linePoses[l.id] = { ...poseData };
            });
        }

        const sheet = (song && typeof getCharacterSpriteSheet === 'function')
          ? getCharacterSpriteSheet(song, 'player')
          : null;
        const keys = (sheet && typeof getMergedSheetAnimations === 'function')
          ? Object.keys(getMergedSheetAnimations(sheet))
          : [];
        console.log('[SawPlayerAnim]', {
          animName,
          durationSec,
          hasSheet: !!sheet,
          keyExists: keys.includes(animName),
          availableKeys: keys
        });
      },

      registerDodge() {
        const now = performance.now();
        const currentPose = GameState?.linePoses?.player;
        const hasActiveOrPendingSaw = this.activeSequences.length > 0
          || this.pendingAttacks.some(atk => !atk.resolved && !atk.dodged);

        if (!hasActiveOrPendingSaw || now < this.hitLockUntilMs) {
          return;
        }
        this.dodgePressedAtMs = now;

        let activeSawNum = 1;
        let matchedAttack = null;
        let bestDist = Infinity;

        for (const atk of this.pendingAttacks) {
          if (atk.resolved || atk.dodged) continue;
          const dist = Math.abs(now - atk.strikeAtMs);
          if (dist <= atk.hitWindowMs && dist < bestDist) {
            bestDist = dist;
            matchedAttack = atk;
            activeSawNum = atk.sawNumber;
          }
        }

        // Ignore Spacebar completely if pressed before the actual dodge window opens
        if (!matchedAttack) {
          return;
        }

        matchedAttack.dodged = true;
        matchedAttack.dodgedByTap = true;
        this.dodgePressedAtMs = -Infinity;

        if (!matchedAttack.skipDodgeAnim) {
          const isBehind = Boolean(matchedAttack.behindPlayer);
          const dodgeAnim = isBehind
            ? (this.dodgeBackAnims[activeSawNum] || 'dodge back')
            : (this.dodgeAnims[activeSawNum] || 'dodge');
          this.playPlayerAnim(dodgeAnim, 0.45, activeSawNum);
        }
      },

      clear() {
        this.timers.forEach(t => { if (t && t.id !== null) clearTimeout(t.id); });
        this.timers = [];
        for (const audio of this.activeSounds) {
          try { audio.pause(); audio.src = ''; } catch (_) {}
        }
        this.activeSounds.clear();
        this.pausedAtMs = 0;
        this.activeSequences = [];
        this.pendingAttacks = [];
        this.dodgePressedAtMs = -Infinity;
        this.hitLockUntilMs = -Infinity;
        this.dodgeLockedUntilSeqEnd = false;
      },

      schedule(delaySec, fn) {
        const delayMs = Math.max(0, delaySec * 1000);
        const timerObj = {
          id: null,
          fn,
          remainingMs: delayMs,
          startedAtMs: performance.now()
        };
        if (!GameState.paused) {
          timerObj.id = setTimeout(() => {
            this.timers = this.timers.filter(t => t !== timerObj);
            if (GameState.running && !GameState.paused) fn();
          }, delayMs);
        }
        this.timers.push(timerObj);
      },

      spawnWarning(rangeKey, durationMs) {
        const range = this.warningRanges[rangeKey] || [0, 7];
        this.activeSequences.push({
          kind: 'warning',
          rangeStart: range[0],
          rangeEnd: range[1],
          startedAt: performance.now(),
          durationMs: Math.max(1, durationMs)
        });
      },

      spawnSaw(rangeKey, durationMs, behindPlayer = false) {
        const range = this.sawRanges[rangeKey] || [0, 14];
        this.activeSequences.push({
          kind: 'saw',
          behindPlayer: Boolean(behindPlayer),
          rangeStart: range[0],
          rangeEnd: range[1],
          startedAt: performance.now(),
          durationMs: Math.max(1, durationMs)
        });
      },

      draw(ctx, viewW, viewH, paused = false, layerFilter = 'all') {
        if (!this.activeSequences.length || typeof renderAnimateTimelineFrame !== 'function') return;
        const now = performance.now();
        this.activeSequences = this.activeSequences.filter(seq => (now - seq.startedAt) < seq.durationMs);
        if (!this.activeSequences.length) return;

        ctx.save();
        const baseScale = viewW / 1280;
        for (const seq of this.activeSequences) {
          if (layerFilter === 'warning' && seq.kind !== 'warning') continue;
          if (layerFilter === 'saw-behind' && (seq.kind !== 'saw' || !seq.behindPlayer)) continue;
          if (layerFilter === 'saw-front' && (seq.kind !== 'saw' || seq.behindPlayer)) continue;

          const sheet = seq.kind === 'saw' ? this.sawSheet : this.warningSheet;
          const img = sheet?.imageAsset?.image;
          if (!sheet || !sheet.timeline || !img || !img.complete || img.naturalWidth <= 0) continue;

          const progress = Math.max(0, Math.min(1, (now - seq.startedAt) / Math.max(1, seq.durationMs)));
          const totalFrames = Math.max(1, seq.rangeEnd - seq.rangeStart + 1);
          const frameIdx = Math.min(seq.rangeEnd, seq.rangeStart + Math.floor(progress * totalFrames));

          const activeLayout = this.getActiveLayout();
          const isSaw = seq.kind === 'saw';
          const cx = viewW * (isSaw ? activeLayout.sawX : activeLayout.warningX);
          const cy = viewH * (isSaw ? activeLayout.sawY : activeLayout.warningY);
          const s = baseScale * (isSaw ? activeLayout.sawScale : activeLayout.warningScale);

          let sawShader = null;
          if (isSaw && typeof hasActiveShader === 'function' && typeof drawCharacterWithShader === 'function') {
            const song = AppState?.activeSong;
            const oppStageItem = Array.isArray(song?.customStage?.items)
              ? song.customStage.items.find(it => it && it.type === 'character' && (it.role === 'opponent' || it.lineId === 'opponent'))
              : null;
            const oppSheet = typeof getCharacterSpriteSheet === 'function'
              ? getCharacterSpriteSheet(song, 'opponent')
              : null;
            sawShader = (oppStageItem && hasActiveShader(oppStageItem.shader) ? oppStageItem.shader : null) ||
              (oppSheet && hasActiveShader(oppSheet.shader) ? oppSheet.shader : null);
          }

          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(s, s);
          if (sawShader) {
            drawCharacterWithShader(ctx, sawShader, targetCtx => {
              renderAnimateTimelineFrame(targetCtx, sheet.imageAsset, sheet.atlasData, sheet.timeline, frameIdx);
            });
          } else {
            renderAnimateTimelineFrame(ctx, sheet.imageAsset, sheet.atlasData, sheet.timeline, frameIdx);
          }
          ctx.restore();
        }
        ctx.restore();
      },

      trigger(ev, song) {
        const isErectFinal = Boolean(ev?.erectFinal);
        const sawMode = AppState?.options?.qtSawMode || 'damage';
        if (sawMode === 'disabled' && !isErectFinal) return;
        if (!this.loaded) this.preload();
        this.dodgeLockedUntilSeqEnd = false;

        const bpm = Number(song?.bpm) || 120;
        const rate = typeof getSongPlaybackRate === 'function' ? getSongPlaybackRate(song) : 1;
        const beatSec = 60 / (bpm * rate);

        // Helper to ignore blank strings / null / undefined so Number('') !== 0
        const parsePositive = (val) => (val !== '' && val != null && Number.isFinite(Number(val)) && Number(val) > 0) ? Number(val) : null;
        const parseNonNegative = (val) => (val !== '' && val != null && Number.isFinite(Number(val)) && Number(val) >= 0) ? Number(val) : null;

        // Choose gap between sounds: explicit ms/sec override, or beat multiplier
        const gapMsVal = parsePositive(ev?.gapMs);
        const gapSecVal = parsePositive(ev?.gapSec);
        const gapBeatsVal = parsePositive(ev?.gapBeats) ?? parsePositive(ev?.beatGap);

        let interval = beatSec * this.defaultGapBeats;
        if (gapMsVal !== null) {
          interval = gapMsVal / 1000;
        } else if (gapSecVal !== null) {
          interval = gapSecVal;
        } else if (gapBeatsVal !== null) {
          interval = beatSec * gapBeatsVal;
        }
        const beatMs = interval * 1000;

        // Extra windup before the saw actually strikes (prevents attack from playing too early)
        const attackDelayVal = parseNonNegative(ev?.attackDelayMs);
        const attackDelaySec = attackDelayVal !== null
          ? attackDelayVal / 1000
          : interval * this.defaultAttackDelayRatio;
        const attackDelayMs = attackDelaySec * 1000;

        let amntSaws = ev?.numSawblades ?? 1;
        if (amntSaws === 'Single') amntSaws = 1;
        if (amntSaws === 'Double') amntSaws = 2;
        if (amntSaws === 'Triple') amntSaws = 3;
        amntSaws = [1, 2, 3].includes(Number(amntSaws)) ? Number(amntSaws) : 1;

        const playAlert = (soundIndex, rangeKey) => {
          const idx = Math.min(2, Math.max(0, soundIndex));
          this.playSound(SAW_ATTACK_ASSETS.alerts[idx], this.alertBuffers, idx);
          this.spawnWarning(rangeKey, beatMs);
        };

        const firstSawBehind = isErectFinal ? false : (Math.random() < 0.5);

        const playAttack = (soundIndex, sawNumber, warningRangeKey, forcedBehind = null) => {
          const idx = Math.min(2, Math.max(0, soundIndex));
          const now = performance.now();
          const strikeAtMs = now + attackDelayMs;
          const hitWindowMs = Math.max(this.hitWindowMs, beatMs * 0.35);

          this.playSound(SAW_ATTACK_ASSETS.attacks[idx], this.attackBuffers, idx);
          if (warningRangeKey) {
            this.spawnWarning(warningRangeKey, beatMs);
          }

          const behindPlayer = isErectFinal
            ? false
            : (forcedBehind !== null ? forcedBehind : (Math.random() < 0.5));

          const sawAttackDurMs = Math.max(220, beatMs * 0.625);
          const executeSawAttack = () => {
            this.spawnSaw('attack', sawAttackDurMs, behindPlayer);
            if (typeof triggerGfReactionAnimation === 'function' && GameState?.linePoses) {
              triggerGfReactionAnimation(song, 'dodge', GameState.linePoses, Math.max(0.5, sawAttackDurMs / 1000));
            }
          };

          if (attackDelayMs > 0) {
            this.schedule(attackDelaySec, executeSawAttack);
          } else {
            executeSawAttack();
          }

          const isBotplay = Boolean(AppState?.options?.botplay);
          const earlyDodged = !isBotplay && Math.abs(this.dodgePressedAtMs - strikeAtMs) <= hitWindowMs;
          if (earlyDodged) {
            this.dodgePressedAtMs = -Infinity; // consume early tap
            if (!isErectFinal) {
              const earlyDodgeAnim = behindPlayer
                ? (this.dodgeBackAnims[sawNumber] || 'dodge back')
                : (this.dodgeAnims[sawNumber] || 'dodge');
              this.playPlayerAnim(earlyDodgeAnim, 0.45, sawNumber);
            }
          }

          const attackRecord = {
            sawNumber,
            behindPlayer,
            skipDodgeAnim: isErectFinal,
            strikeAtMs,
            hitWindowMs,
            resolved: false,
            dodged: earlyDodged || isBotplay
          };
          this.pendingAttacks.push(attackRecord);

          // Botplay automatically dodges right as the saw strikes
          if (isBotplay) {
            this.schedule(attackDelaySec, () => {
              if (!GameState.running || GameState.paused) return;
              attackRecord.dodged = true;
              if (!isErectFinal) {
                const botDodgeAnim = behindPlayer
                  ? (this.dodgeBackAnims[sawNumber] || 'dodge back')
                  : (this.dodgeAnims[sawNumber] || 'dodge');
                this.playPlayerAnim(botDodgeAnim, 0.45, sawNumber);
              }
            });
          }

          this.schedule((attackDelayMs + hitWindowMs) / 1000, () => {
            attackRecord.resolved = true;
            const dodged = attackRecord.dodged;

            if (!dodged && GameState.running && !GameState.paused) {
              const currentSawMode = AppState?.options?.qtSawMode || 'damage';
              if (currentSawMode === 'insta-kill') {
                if (typeof GfComboState !== 'undefined') {
                  GfComboState.onComboBreak(GameState.combo, song, GameState.linePoses);
                }
                GameState.health = 0;
                GameState.combo = 0;
                GameState.hits.miss = (GameState.hits.miss || 0) + 1;
              } else if (currentSawMode !== 'disabled') {
                // Matches QT Rewired SawbladeAndDodgeModule damage scaling (0.7 on 0-2 scale = 35 HP for single, 0.5 = 25 HP per hit in multi-saw)
                const dmg = amntSaws === 1 ? 35 : 25;
                if (typeof GfComboState !== 'undefined') {
                  GfComboState.onComboBreak(GameState.combo, song, GameState.linePoses);
                }
                GameState.health = Math.max(0, GameState.health - dmg);
                GameState.combo = 0;
                GameState.hits.miss = (GameState.hits.miss || 0) + 1;
              }
              GameState.screenShake = Math.max(GameState.screenShake || 0, 0.25);

              const hitAnim = behindPlayer
                ? (this.hitBackAnims[sawNumber] || 'hurt back')
                : (this.hitAnims[sawNumber] || 'hurt');
              this.dodgePressedAtMs = -Infinity;
              this.playPlayerAnim(hitAnim, 0.5, sawNumber, isErectFinal);
            }

            this.pendingAttacks = this.pendingAttacks.filter(a => !a.resolved);
          });
        };

        // Beat 0: First warning beep
        // Beat 1: Second warning beep + pre-attack saw windup ("saw anim alert", frames 0-14)
        // Beat 2+: Saw sweeps across ("saw anim attack", frames 15-29)
        if (amntSaws === 1) {
          playAlert(0, 'alert-1-beat-1');
          this.schedule(interval, () => {
            playAlert(0, 'alert-1-beat-2');
            this.spawnSaw('alert', beatMs + attackDelayMs, firstSawBehind);
          });
          this.schedule(interval * 2, () => {
            playAttack(0, 1, 'alert-1-attack', firstSawBehind);
          });
        } else if (amntSaws === 2) {
          playAlert(0, 'alert-2-beat-1');
          this.schedule(interval, () => {
            playAlert(0, 'alert-2-beat-2');
            this.spawnSaw('alert', beatMs + attackDelayMs, firstSawBehind);
          });
          this.schedule(interval * 2, () => {
            playAttack(0, 1, 'alert-2-attack-1', firstSawBehind);
          });
          this.schedule(interval * 3, () => {
            playAttack(1, 2, 'alert-2-attack-2');
          });
        } else {
          playAlert(0, 'alert-2-beat-1');
          this.schedule(interval, () => {
            playAlert(0, 'alert-2-beat-2');
            this.spawnSaw('alert', beatMs + attackDelayMs, firstSawBehind);
          });
          this.schedule(interval * 2, () => {
            playAttack(0, 1, 'alert-2-attack-1', firstSawBehind);
          });
          this.schedule(interval * 3, () => {
            playAttack(1, 2, 'alert-2-attack-2');
          });
          this.schedule(interval * 4, () => {
            playAttack(2, 3, 'alert-2-attack-2');
          });
        }
      }
    };
    window.addEventListener('keydown', (e) => {
      if (AppState?.options?.botplay) return;
      if (e.code === 'Space' && GameState.running && !GameState.paused && !e.repeat) {
        SawAttackController.registerDodge();
      }
    });
    const NotesBurstEventController = {
      particles: [],
      sizes: [1, 1.3, 0.7, 0.8, 0.6, 1.5],
      lastTickPerf: null,
      flashElapsed: 0,
      flashDuration: 0,

      reset() {
        this.particles = [];
        this.lastTickPerf = null;
        this.flashElapsed = 0;
        this.flashDuration = 0;
      },

      randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
      },

      expoOut(t) {
        return t >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, t));
      },

      getFlashStrength() {
        if (this.flashDuration <= 0 || this.flashElapsed >= this.flashDuration) return 0;
        const progress = Math.max(0, Math.min(1, this.flashElapsed / this.flashDuration));
        return Math.max(0, 1 - progress);
      },

      trigger(ev = {}) {
        const sets = Number.isFinite(Number(ev.sets)) && Number(ev.sets) > 0 ? Math.round(Number(ev.sets)) : 9;
        const duration = Number.isFinite(Number(ev.duration)) && Number(ev.duration) > 0 ? Number(ev.duration) : 0.8;
        const stageYOffset = Number.isFinite(Number(AppState?.activeSong?.customStage?.notesBurstYOffset))
          ? Number(AppState.activeSong.customStage.notesBurstYOffset)
          : 0;

        this.flashElapsed = 0;
        this.flashDuration = duration;

        for (let i = 0; i < sets; i++) {
          const sizeBool = this.sizes[this.randInt(0, this.sizes.length - 1)];
          for (let lane = 0; lane < 4; lane++) {
            this.particles.push({
              lane,
              scale: sizeBool,
              startX: this.randInt(-1000, 2000),
              startY: 1100 + stageYOffset,
              endY: this.randInt(400, 1000) + stageYOffset,
              startAngle: 0,
              endAngle: this.randInt(100, 360),
              elapsed: 0,
              duration
            });
          }
        }
        if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
        return true;
      },

      update(isPaused = false) {
        const now = performance.now();
        if (isPaused || (!this.particles.length && this.flashDuration <= 0)) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
        this.lastTickPerf = now;

        if (this.flashDuration > 0) {
          this.flashElapsed += dt;
          if (this.flashElapsed >= this.flashDuration) {
            this.flashDuration = 0;
            this.flashElapsed = 0;
          }
        }

        for (let i = this.particles.length - 1; i >= 0; i--) {
          const p = this.particles[i];
          p.elapsed += dt;
          if (p.elapsed >= p.duration) {
            this.particles.splice(i, 1);
          }
        }
      },

      drawGradient(ctx, viewX, viewY, viewW, viewH) {
        const strength = this.getFlashStrength();
        if (strength <= 0.002) return;
        ctx.save();
        const grad = ctx.createLinearGradient(0, viewY + viewH, 0, viewY + viewH * 0.28);
        grad.addColorStop(0, `rgba(62, 62, 68, ${(0.88 * strength).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(34, 34, 38, ${(0.45 * strength).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(viewX, viewY, viewW, viewH);
        ctx.restore();
      },

      draw(ctx, isPaused = false) {
        this.update(isPaused);
        if (!this.particles.length) return;

        const baseNoteSize = 156;
        const useFunkinNotes = typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled();

        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          const rawT = Math.max(0, Math.min(1, p.elapsed / p.duration));
          const eased = this.expoOut(rawT);

          const curX = p.startX;
          const curY = p.startY + (p.endY - p.startY) * eased;
          const curAlpha = Math.max(0, 1 - eased);
          const curAngleRad = ((p.startAngle + (p.endAngle - p.startAngle) * eased) * Math.PI) / 180;
          const drawSize = baseNoteSize * p.scale;

          if (curAlpha <= 0.001) continue;

          ctx.save();
          ctx.translate(curX, curY);
          ctx.rotate(curAngleRad);
          if (!useFunkinNotes || !FunkinNoteSprites.drawNoteOrReceptor(ctx, 0, 0, drawSize, p.lane, curAlpha, false, 'static', 0)) {
            drawArrowShape(ctx, 0, 0, drawSize, p.lane, LANE_COLORS[p.lane], '#0b0814', curAlpha);
          }
          ctx.restore();
        }
      }
    };

    const StageCoverSlideController = {
      active: null,
      eases: {
        linear: t => t,
        quadIn: t => t * t,
        quadOut: t => t * (2 - t),
        quadInOut: t => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
        cubeIn: t => t * t * t,
        cubeOut: t => 1 - Math.pow(1 - t, 3),
        cubeInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
        expoIn: t => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
        expoOut: t => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
        expoInOut: t => (t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2)
      },

      reset() {
        this.active = null;
      },

      trigger(ev) {
        if (!ev) return;
        const rawDur = Number(ev.duration);
        const speed = Number.isFinite(Number(ev.speed)) && Number(ev.speed) > 0 ? Number(ev.speed) : 1;
        const effectiveDur = Math.max(0, (Number.isFinite(rawDur) && rawDur >= 0 ? rawDur : 0.6) / speed);

        // If Disable Cover is checked with 0s duration (or when a cover is already covering the screen), remove it immediately
        if (ev.disableAfter && effectiveDur <= 0) {
          this.active = null;
          return;
        }

        const isReverse = Boolean(ev.reverse);
        this.active = {
          direction: ['top', 'bottom', 'left', 'right'].includes(ev.direction) ? ev.direction : 'left',
          color: typeof ev.color === 'string' && ev.color ? ev.color : '#000000',
          blur: Math.max(0, Number(ev.blur) || 0),
          reverse: isReverse,
          aboveVideoEvents: Boolean(ev.aboveVideoEvents),
          disableAfter: Boolean(ev.disableAfter),
          easeName: ev.ease || 'expoOut',
          durationSec: effectiveDur,
          elapsedSec: 0,
          progress: effectiveDur <= 0 ? (isReverse ? 0 : 1) : (isReverse ? 1 : 0),
          lastFrameMs: performance.now()
        };

        if (effectiveDur <= 0 && (ev.disableAfter || isReverse)) {
          this.active = null;
        }
      },

      draw(ctx, viewW, viewH, paused = false, aboveVideo = false) {
        const st = this.active;
        if (!st || Boolean(st.aboveVideoEvents) !== Boolean(aboveVideo)) return;

        const now = performance.now();
        if (!paused) {
          const dt = Math.min(0.05, Math.max(0, (now - st.lastFrameMs) / 1000));
          st.elapsedSec += dt;
        }
        st.lastFrameMs = now;

        const rawT = st.durationSec > 0 ? Math.min(1, Math.max(0, st.elapsedSec / st.durationSec)) : 1;
        const easeFn = this.eases[st.easeName] || this.eases.expoOut;
        const eased = easeFn(rawT);
        st.progress = st.reverse ? (1 - eased) : eased;

        const p = st.progress;
        const blur = st.blur;
        ctx.save();
        ctx.fillStyle = st.color;

        if (st.direction === 'left') {
          const w = viewW * p;
          ctx.fillRect(0, 0, w, viewH);
          if (blur > 0 && p > 0 && p < 1) {
            const grad = ctx.createLinearGradient(w, 0, w + blur, 0);
            grad.addColorStop(0, st.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(w, 0, blur, viewH);
          }
        } else if (st.direction === 'right') {
          const w = viewW * p;
          const x = viewW - w;
          ctx.fillRect(x, 0, w, viewH);
          if (blur > 0 && p > 0 && p < 1) {
            const grad = ctx.createLinearGradient(x - blur, 0, x, 0);
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(1, st.color);
            ctx.fillStyle = grad;
            ctx.fillRect(x - blur, 0, blur, viewH);
          }
        } else if (st.direction === 'top') {
          const h = viewH * p;
          ctx.fillRect(0, 0, viewW, h);
          if (blur > 0 && p > 0 && p < 1) {
            const grad = ctx.createLinearGradient(0, h, 0, h + blur);
            grad.addColorStop(0, st.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, h, viewW, blur);
          }
        } else if (st.direction === 'bottom') {
          const h = viewH * p;
          const y = viewH - h;
          ctx.fillRect(0, y, viewW, h);
          if (blur > 0 && p > 0 && p < 1) {
            const grad = ctx.createLinearGradient(0, y - blur, 0, y);
            grad.addColorStop(0, 'rgba(0,0,0,0)');
            grad.addColorStop(1, st.color);
            ctx.fillStyle = grad;
            ctx.fillRect(0, y - blur, viewW, blur);
          }
        }

        ctx.restore();

        if (rawT >= 1 && (st.disableAfter || st.reverse)) {
          this.active = null;
        }
      }
    };

    const ObliteratedErectWarningOverlay = {
      active: false,
      fontLoaded: false,

      ensureVcrFont() {
        if (this.fontLoaded || typeof FontFace === 'undefined') return;
        this.fontLoaded = true;
        const ff = new FontFace('VCR_OSD_Mono_Warn', 'url("./fonts/vcr.ttf")');
        ff.load().then(loaded => document.fonts.add(loaded)).catch(() => {});
      },

      isTargetSong(song = AppState?.activeSong) {
        if (!song) return false;
        const id = String(song.id || '').toLowerCase();
        const title = String(song.title || '').toLowerCase();
        const diff = String(song.githubDifficulty || song.difficultyName || AppState?.difficulty || '').toLowerCase();
        const hasObliterated = id.includes('obliterated') || title.includes('obliterated');
        const isErectOrNightmare = /erect|nightmare/.test(id) || /erect|nightmare/.test(title) || /erect|nightmare/.test(diff);
        return hasObliterated && isErectOrNightmare;
      },

      reset(song = AppState?.activeSong) {
        this.ensureVcrFont();
        const sawMode = AppState?.options?.qtSawMode || 'damage';
        this.active = this.isTargetSong(song) && sawMode !== 'disabled';
      },

      draw(ctx, viewW, viewH, songTimeMs, downscroll = false) {
        if (!this.active) return;

        // Starts right at the beginning of the song (0 ms), cross-fades at 5.5s–6.3s, fades out at 10.2s–11.0s
        const msg1Start = 0;
        const msg1FadeInEnd = 600;
        const crossFadeStart = 5500;
        const crossFadeEnd = 6300;
        const msg2FadeOutStart = 10200;
        const msg2End = 11000;

        if (songTimeMs < msg1Start || songTimeMs > msg2End) return;

        let alpha1 = 0;
        if (songTimeMs >= msg1Start && songTimeMs < crossFadeEnd) {
          if (songTimeMs < msg1FadeInEnd) {
            alpha1 = (songTimeMs - msg1Start) / (msg1FadeInEnd - msg1Start);
          } else if (songTimeMs <= crossFadeStart) {
            alpha1 = 1;
          } else {
            alpha1 = 1 - (songTimeMs - crossFadeStart) / (crossFadeEnd - crossFadeStart);
          }
        }

        let alpha2 = 0;
        if (songTimeMs >= crossFadeStart && songTimeMs <= msg2End) {
          if (songTimeMs < crossFadeEnd) {
            alpha2 = (songTimeMs - crossFadeStart) / (crossFadeEnd - crossFadeStart);
          } else if (songTimeMs <= msg2FadeOutStart) {
            alpha2 = 1;
          } else {
            alpha2 = 1 - (songTimeMs - msg2FadeOutStart) / (msg2End - msg2FadeOutStart);
          }
        }

        const scale = viewW / 1280;
        const fontSize = Math.max(18, Math.round(32 * scale));
        const yPos = downscroll ? viewH * 0.25 : viewH * 0.74;

        const renderLine = (text, alpha, color) => {
          const a = Math.max(0, Math.min(1, alpha));
          if (a <= 0.001) return;
          ctx.save();
          ctx.globalAlpha = a;
          ctx.font = `${fontSize}px "VCR_OSD_Mono_Warn", "VCR OSD Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.18));
          ctx.strokeStyle = '#0b0814';
          ctx.strokeText(text, viewW / 2, yPos);
          ctx.fillStyle = color;
          ctx.fillText(text, viewW / 2, yPos);
          ctx.restore();
        };

        renderLine('Press SPACE to dodge...', alpha1, '#ff3355');
        renderLine('But watch out, some attacks strike twice!', alpha2, '#ff3355');
      }
    };

    const SPOOKY_THUNDER_URLS = [
      'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/baseGame/sounds/Thunder_1.ogg',
      'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/baseGame/sounds/Thunder_2.ogg'
    ];

    const SpookyLightningController = {
      enabled: false,
      mode: 'normal', // 'normal' | 'erect'
      lightningStrikeBeat: 0,
      lightningOffset: 8,
      lastCheckedBeat: -1,
      lightAlpha: 0, // 0 = dark (Cov Char visible), 1 = full lightning (bgLight/stairsLight visible, Cov Char hidden)
      holdTimerSec: 0,
      fadeTimerSec: 0,
      fadeDurationSec: 1.5,
      bgResetTimerSec: 0,
      activeSounds: new Set(),

      reset(song = AppState?.activeSong) {
        this.stopSounds();
        const st = song?.customStage;
        this.enabled = Boolean(st && st.lightningEnabled);
        this.mode = (st && st.lightningMode === 'erect') ? 'erect' : 'normal';
        this.lightningStrikeBeat = 0;
        this.lightningOffset = 16 + Math.floor(Math.random() * 13); // Wait 16–28 beats before first strike
        this.lastCheckedBeat = -1;
        this.lightAlpha = 0;
        this.holdTimerSec = 0;
        this.fadeTimerSec = 0;
        this.bgResetTimerSec = 0;
        if (this.enabled) {
          this.syncStageLayers(song);
        }
      },

      stopSounds() {
        for (const a of this.activeSounds) {
          try { a.pause(); a.src = ''; } catch (_) {}
        }
        this.activeSounds.clear();
      },

      pauseSounds() {
        for (const a of this.activeSounds) {
          try { if (!a.paused && !a.ended) a.pause(); } catch (_) {}
        }
      },

      resumeSounds() {
        for (const a of this.activeSounds) {
          try { if (a.paused && !a.ended) a.play().catch(() => {}); } catch (_) {}
        }
      },

      playThunder() {
        const url = SPOOKY_THUNDER_URLS[Math.floor(Math.random() * SPOOKY_THUNDER_URLS.length)];
        const vol = Math.max(0, Math.min(1, Number(AppState?.options?.volume) || 1));
        const audio = new Audio(url);
        audio.volume = vol;
        this.activeSounds.add(audio);
        const cleanup = () => this.activeSounds.delete(audio);
        audio.addEventListener('ended', cleanup, { once: true });
        audio.addEventListener('error', cleanup, { once: true });
        if (!GameState.paused) {
          audio.play().catch(cleanup);
        }
      },

      triggerFearAnimations(song) {
        if (!song || !GameState?.linePoses) return;
        if (typeof triggerGfReactionAnimation === 'function') {
          triggerGfReactionAnimation(song, 'Fear', GameState.linePoses, 1.35);
        }
        const nowSec = performance.now() / 1000;
        const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
        const targets = ['player', 'gf', ...lines.map(l => l.id)];
        const seen = new Set();

        targets.forEach(lineId => {
          if (!lineId || seen.has(lineId) || lineId === 'opponent') return;
          seen.add(lineId);
          const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, lineId) : null;
          if (!sheet) return;
          const merged = typeof getMergedSheetAnimations === 'function' ? getMergedSheetAnimations(sheet) : (sheet.animations || {});
          const fearAnim = Object.keys(merged).find(k => /^scared$/i.test(k))
            || Object.keys(merged).find(k => /scared|fear/i.test(k));
          if (fearAnim) {
            const fearDurationSec = 1.35;
            GameState.linePoses[lineId] = {
              pose: -1,
              animation: fearAnim,
              revertToIdle: true,
              timer: fearDurationSec,
              endTimeSec: fearDurationSec,
              endSec: nowSec + fearDurationSec,
              startedAt: nowSec
            };
          }
        });
      },

      strike(beat, song) {
        this.lightningStrikeBeat = beat;
        this.lightningOffset = 18 + Math.floor(Math.random() * 19); // 18–36 beats between strikes
        this.playThunder();
        this.triggerFearAnimations(song);

        if (this.mode === 'erect') {
          this.lightAlpha = 1;
          this.holdTimerSec = 0.06;
          this.fadeTimerSec = 1.5;
          this.fadeDurationSec = 1.5;
          this.syncStageLayers(song);
        } else {
          // Normal Spooky Mansion: play "halloweem bg lightning strike" on the 'bg' spritesheet
          const items = song?.customStage?.items;
          if (Array.isArray(items)) {
            const bgItem = items.find(it => it && it.type === 'spritesheet' && (it.name === 'bg' || it.animations?.['halloweem bg lightning strike']));
            if (bgItem && bgItem.animations?.['halloweem bg lightning strike']) {
              bgItem.defaultAnimation = 'halloweem bg lightning strike';
              bgItem._startedAt = performance.now() / 1000;
              bgItem.looping = false;
              const frames = bgItem.animations['halloweem bg lightning strike'];
              const fps = Number(bgItem.frameRate) || 24;
              this.bgResetTimerSec = Math.max(0.5, frames.length / fps);
            }
          }
        }
      },

      syncStageLayers(song) {
        const items = song?.customStage?.items;
        if (!Array.isArray(items) || this.mode !== 'erect') return;
        const a = Math.max(0, Math.min(1, this.lightAlpha));
        items.forEach(it => {
          if (!it || typeof it.name !== 'string') return;
          if (it.name === 'bgLight' || it.name === 'stairsLight') {
            it.opacity = a;
          } else if (it.name === 'bgDark' || it.name === 'stairsDark') {
            it.opacity = 1;
          }
        });
      },

      update(beat, dt, song) {
        if (!this.enabled || !song) return;

        // 6% chance per beat once beat > lightningStrikeBeat + lightningOffset
        if (beat !== this.lastCheckedBeat && beat > 0) {
          this.lastCheckedBeat = beat;
          if (beat > this.lightningStrikeBeat + this.lightningOffset && Math.random() < 0.06) {
            this.strike(beat, song);
          }
        }

        if (this.mode === 'erect') {
          if (this.holdTimerSec > 0) {
            this.holdTimerSec = Math.max(0, this.holdTimerSec - dt);
            this.lightAlpha = 1;
            this.syncStageLayers(song);
          } else if (this.fadeTimerSec > 0) {
            this.fadeTimerSec = Math.max(0, this.fadeTimerSec - dt);
            this.lightAlpha = Math.max(0, this.fadeTimerSec / Math.max(0.01, this.fadeDurationSec));
            this.syncStageLayers(song);
          }
        } else if (this.bgResetTimerSec > 0) {
          this.bgResetTimerSec = Math.max(0, this.bgResetTimerSec - dt);
          if (this.bgResetTimerSec <= 0) {
            const items = song?.customStage?.items;
            if (Array.isArray(items)) {
              const bgItem = items.find(it => it && it.type === 'spritesheet' && (it.name === 'bg' || it.animations?.['halloweem bg']));
              if (bgItem && bgItem.animations?.['halloweem bg']) {
                bgItem.defaultAnimation = 'halloweem bg';
                bgItem._startedAt = performance.now() / 1000;
                bgItem.looping = true;
              }
            }
          }
        }
      },

      getCoverCharacterOpacity(song = AppState?.activeSong) {
        const st = song?.customStage;
        if (!st || !st.lightningEnabled || st.lightningMode !== 'erect') return 0;
        if (AppState?.screen === 'game' && (GameState.running || GameState.starting)) {
          return Math.max(0, Math.min(1, 1 - this.lightAlpha));
        }
        return 1; // Always preview dark Cover Character in the Stage Editor when Erect lightning is active
      }
    };

    const StageShaderTweenController = {
      tweens: new Map(),
      initialShaders: new Map(),
      lastTickPerf: null,

      getDefaultShader() {
        return {
          deltaScale: true,
          brightness: 0,
          contrast: 0,
          saturation: 0,
          hue: 0,
          blur: 0,
          tintEnabled: false,
          tintColor: '#2e1a47',
          tintAlpha: 0,
          bloomEnabled: false,
          bloomIntensity: 0,
          bloomRadius: 16,
          rimEnabled: false,
          rimColor: '#e2e8f0',
          rimIntensity: 0,
          rimDistance: 4,
          rimFeather: 1.5,
          rimAngle: -90,
          rimThreshold: 0.1,
          ignoreBlack: true
        };
      },

      ensureItemShader(item) {
        if (!item.shader || typeof item.shader !== 'object') {
          item.shader = this.getDefaultShader();
        } else {
          item.shader = { ...this.getDefaultShader(), ...item.shader };
        }
        return item.shader;
      },

      parseHex(hex) {
        const normalized = typeof window.normalizeAnyColorToHex === 'function'
          ? window.normalizeAnyColorToHex(hex, '#000000')
          : String(hex || '#000000');
        const clean = normalized.replace(/^#/, '');
        if (!/^[0-9a-f]{6}$/i.test(clean)) return new Array(0, 0, 0);
        return new Array(
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16)
        );
      },

      lerpHex(hexA, hexB, t) {
        const [r1, g1, b1] = this.parseHex(hexA);
        const [r2, g2, b2] = this.parseHex(hexB);
        const toHex = n => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
        return `#${toHex(r1 + (r2 - r1) * t)}${toHex(g1 + (g2 - g1) * t)}${toHex(b1 + (b2 - b1) * t)}`;
      },

      evalEase(easeName, t) {
        if (easeName === 'quadInOut') return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
        if (easeName === 'cubeInOut') return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        if (easeName === 'sineInOut') return -(Math.cos(Math.PI * t) - 1) / 2;
        return t;
      },

      reset() {
        for (const [, entry] of this.initialShaders.entries()) {
          if (!entry.item) continue;
          if (entry.shader === null) delete entry.item.shader;
          else entry.item.shader = JSON.parse(JSON.stringify(entry.shader));
          if (entry.blend === null || entry.blend === undefined) delete entry.item.blend;
          else entry.item.blend = entry.blend;
        }
        this.initialShaders.clear();
        this.tweens.clear();
        this.lastTickPerf = null;
      },

      resolveTargetItems(ev, song) {
        const items = song?.customStage?.items;
        if (!Array.isArray(items)) return [];

        const targetIds = new Set();
        if (Array.isArray(ev.stageItemIds)) {
          ev.stageItemIds.forEach(id => {
            if (typeof id === 'string' && id) targetIds.add(id);
          });
        }
        if (typeof ev.stageItemId === 'string' && ev.stageItemId) {
          targetIds.add(ev.stageItemId);
        }

        const shaderCapable = items.filter(it => it && ['image', 'spritesheet', 'character', 'shape'].includes(it.type));
        if (targetIds.has('__all__')) return shaderCapable;
        if (targetIds.has('__all_chars__')) return shaderCapable.filter(it => it.type === 'character');
        if (targetIds.has('__all_props__')) return shaderCapable.filter(it => it.type !== 'character');

        return shaderCapable.filter(it => targetIds.has(it.id));
      },

      trigger(ev, song) {
        if (!ev || !song) return false;

        const ease = ev.ease || 'linear';
        const rawDur = parseFloat(ev.duration);
        const dur = ease === 'instant' ? 0 : (Number.isFinite(rawDur) ? Math.max(0, Math.min(99, rawDur)) : 0);

        if (ev.revertAllShaders) {
          if (!this.initialShaders.size) {
            this.tweens.clear();
            return true;
          }
          const defaults = this.getDefaultShader();
          for (const [id, entry] of this.initialShaders.entries()) {
            const item = entry.item;
            if (!item) continue;
            this.tweens.delete(id);
            if (entry.blend === null || entry.blend === undefined) delete item.blend;
            else item.blend = entry.blend;

            if (dur <= 0) {
              if (entry.shader === null) delete item.shader;
              else item.shader = JSON.parse(JSON.stringify(entry.shader));
              continue;
            }

            const orig = entry.shader ? { ...defaults, ...entry.shader } : { ...defaults, tintAlpha: 0, bloomIntensity: 0, rimIntensity: 0 };
            const fx = this.ensureItemShader(item);
            const numTweens = [];
            const colorTweens = [];

            if (orig.tintEnabled) fx.tintEnabled = true;
            if (orig.bloomEnabled) fx.bloomEnabled = true;
            if (orig.rimEnabled) fx.rimEnabled = true;
            fx.ignoreBlack = orig.ignoreBlack !== false;

            ['blur', 'hue', 'saturation', 'brightness', 'contrast', 'bloomIntensity', 'bloomRadius', 'tintAlpha', 'rimAngle', 'rimDistance', 'rimFeather', 'rimIntensity', 'rimThreshold'].forEach(key => {
              const sVal = Number.isFinite(Number(fx[key])) ? Number(fx[key]) : 0;
              const eVal = Number.isFinite(Number(orig[key])) ? Number(orig[key]) : 0;
              if (Math.abs(eVal - sVal) > 0.0001) {
                numTweens.push({ key, start: sVal, end: eVal });
              } else {
                fx[key] = eVal;
              }
            });

            ['tintColor', 'rimColor'].forEach(key => {
              if (orig[key] && fx[key] && orig[key].toLowerCase() !== fx[key].toLowerCase()) {
                colorTweens.push({ key, start: fx[key], end: orig[key] });
              } else if (orig[key]) {
                fx[key] = orig[key];
              }
            });

            if (numTweens.length || colorTweens.length) {
              this.tweens.set(id, {
                item,
                fx,
                numTweens,
                colorTweens,
                duration: dur,
                elapsed: 0,
                ease,
                disableTintOnEnd: !orig.tintEnabled,
                disableRimOnEnd: !orig.rimEnabled
              });
              if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
            } else if (entry.shader === null) {
              delete item.shader;
            }
          }
          return true;
        }

        const targetItems = this.resolveTargetItems(ev, song);
        if (!targetItems.length) return false;

        for (const item of targetItems) {
          if (!this.initialShaders.has(item.id)) {
            this.initialShaders.set(item.id, {
              item,
              shader: item.shader ? JSON.parse(JSON.stringify(item.shader)) : null,
              blend: typeof item.blend === 'string' && item.blend ? item.blend : 'normal'
            });
          }

          if (ev.changeBlend && typeof ev.blend === 'string' && ev.blend) {
            item.blend = ev.blend;
          }

          const fx = this.ensureItemShader(item);
          const numTweens = [];
          const colorTweens = [];
          const addNum = (key, targetVal) => {
            const tVal = Number(targetVal);
            if (!Number.isFinite(tVal)) return;
            const sVal = Number.isFinite(Number(fx[key])) ? Number(fx[key]) : 0;
            if (dur <= 0) fx[key] = tVal;
            else numTweens.push({ key, start: sVal, end: tVal });
          };

          if (ev.changeColorFx) {
            addNum('blur', ev.blur ?? 0);
            addNum('hue', ev.hue ?? 0);
            addNum('saturation', ev.saturation ?? 0);
            addNum('brightness', ev.brightness ?? 0);
            addNum('contrast', ev.contrast ?? 0);
          }

          if (ev.changeBloom) {
            const enabled = Boolean(ev.bloomEnabled);
            fx.bloomEnabled = enabled;
            addNum('bloomIntensity', enabled ? (ev.bloomIntensity ?? 0.45) : 0);
            addNum('bloomRadius', ev.bloomRadius ?? 16);
          }

          if (ev.changeTint) {
            const enabled = Boolean(ev.tintEnabled);
            const targetAlpha = enabled ? (Number(ev.tintAlpha) || 0.25) : 0;
            if (enabled) fx.tintEnabled = true;
            addNum('tintAlpha', targetAlpha);
            if (ev.tintColor) {
              if (dur <= 0) fx.tintColor = ev.tintColor;
              else colorTweens.push({ key: 'tintColor', start: fx.tintColor || ev.tintColor, end: ev.tintColor });
            }
            if (dur <= 0 && !enabled) fx.tintEnabled = false;
          }

          if (ev.changeRim) {
            const enabled = Boolean(ev.rimEnabled);
            const targetInt = enabled ? (Number(ev.rimIntensity) ?? 0.75) : 0;
            if (enabled) fx.rimEnabled = true;
            fx.ignoreBlack = ev.ignoreBlack !== false;
            addNum('rimAngle', ev.rimAngle ?? -90);
            addNum('rimDistance', ev.rimDistance ?? 4);
            addNum('rimFeather', ev.rimFeather ?? 1.5);
            addNum('rimIntensity', targetInt);
            if (ev.rimThreshold !== undefined) addNum('rimThreshold', ev.rimThreshold);
            if (ev.rimColor) {
              if (dur <= 0) fx.rimColor = ev.rimColor;
              else colorTweens.push({ key: 'rimColor', start: fx.rimColor || ev.rimColor, end: ev.rimColor });
            }
            if (dur <= 0 && !enabled) fx.rimEnabled = false;
          }

          if (ev.changeStatic) {
            const enabled = Boolean(ev.staticEnabled);
            const targetInt = enabled ? (Number(ev.staticIntensity) ?? 1.0) : 0;
            if (enabled) fx.staticEnabled = true;
            addNum('staticIntensity', targetInt);
            if (dur <= 0 && !enabled) fx.staticEnabled = false;
          }

          if (dur > 0 && (numTweens.length || colorTweens.length)) {
            this.tweens.set(item.id, {
              item,
              fx,
              numTweens,
              colorTweens,
              duration: dur,
              elapsed: 0,
              ease,
              disableTintOnEnd: Boolean(ev.changeTint && !ev.tintEnabled),
              disableRimOnEnd: Boolean(ev.changeRim && !ev.rimEnabled)
            });
            if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
          }
        }
        return true;
      },

      update(isPaused = false) {
        const now = performance.now();
        if (isPaused || !this.tweens.size) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
        this.lastTickPerf = now;

        for (const [id, tw] of this.tweens.entries()) {
          tw.elapsed += dt;
          const rawT = Math.min(1, tw.elapsed / tw.duration);
          const eased = this.evalEase(tw.ease, rawT);
          tw.numTweens.forEach(nt => {
            tw.fx[nt.key] = nt.start + (nt.end - nt.start) * eased;
          });
          tw.colorTweens.forEach(ct => {
            tw.fx[ct.key] = this.lerpHex(ct.start, ct.end, eased);
          });
          if (rawT >= 1) {
            if (tw.disableTintOnEnd) tw.fx.tintEnabled = false;
            if (tw.disableRimOnEnd) tw.fx.rimEnabled = false;
            this.tweens.delete(id);
          }
        }
      }
    };

    const StrumlineTweenController = {
      tweens: new Map(),
      overrides: new Map(),
      initialStates: new Map(),
      lastTickPerf: null,

      getDefaultX(line) {
        return line.attachment === 'player' ? 0.76 : line.attachment === 'opponent' ? 0.24 : 0.5;
      },

      reset(song = AppState?.activeSong) {
        for (const [id, init] of this.initialStates.entries()) {
          if (init.line) {
            init.line.x = init.x;
            init.line.opacity = init.opacity;
          }
        }
        this.initialStates.clear();
        this.tweens.clear();
        this.overrides.clear();
        this.lastTickPerf = null;
        if (song && typeof getSongStrumLines === 'function') {
          getSongStrumLines(song).forEach(line => {
            if (!line || !line.id) return;
            const x = Number.isFinite(Number(line.x)) ? Number(line.x) : this.getDefaultX(line);
            const opacity = Number.isFinite(Number(line.opacity)) ? Number(line.opacity) : 1;
            this.initialStates.set(line.id, { line, x, opacity });
            this.overrides.set(line.id, { x, opacity, moved: false });
          });
        }
      },

      getLineState(line) {
        if (!line || !line.id) return { x: 0.5, opacity: 1, moved: false };
        if (!this.overrides.has(line.id)) {
          const x = Number.isFinite(Number(line.x)) ? Number(line.x) : this.getDefaultX(line);
          const opacity = Number.isFinite(Number(line.opacity)) ? Number(line.opacity) : 1;
          this.initialStates.set(line.id, { line, x, opacity });
          this.overrides.set(line.id, { x, opacity, moved: false });
        }
        return this.overrides.get(line.id);
      },

      trigger(ev, song = AppState?.activeSong) {
        if (!ev || !song || typeof getSongStrumLines !== 'function') return;
        const lines = getSongStrumLines(song);
        const line = lines.find(l => l && l.id === ev.strumLineId) || lines[0];
        if (!line) return;

        const state = this.getLineState(line);
        let entry = this.tweens.get(line.id);
        if (!entry) {
          entry = { state, posTween: null, opacityTween: null };
          this.tweens.set(line.id, entry);
        }

        if (ev.editPos) {
          if (!state.moved && AppState?.options?.middleScroll && !song.disableMiddleScroll) {
            state.x = 0.5;
          }
          state.moved = true;
          const targetX = Math.max(0, Math.min(1, Number.isFinite(Number(ev.posX)) ? Number(ev.posX) : 0.5));
          const ease = ev.posEase || 'expoOut';
          const dur = ease === 'instant' ? 0 : Math.max(0, Math.min(99, Number(ev.posSpeed) || 0));
          if (dur <= 0) {
            state.x = targetX;
            entry.posTween = null;
          } else {
            entry.posTween = { start: state.x, end: targetX, duration: dur, elapsed: 0, ease };
          }
        }

        if (ev.editOpacity) {
          const targetOp = Math.max(0, Math.min(1, Number.isFinite(Number(ev.opacity)) ? Number(ev.opacity) : 1));
          const ease = ev.opacityEase || 'linear';
          const dur = ease === 'instant' ? 0 : Math.max(0, Math.min(99, Number(ev.opacitySpeed) || 0));
          if (dur <= 0) {
            state.opacity = targetOp;
            entry.opacityTween = null;
          } else {
            entry.opacityTween = { start: state.opacity, end: targetOp, duration: dur, elapsed: 0, ease };
          }
        }

        if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
      },

      update(isPaused = false) {
        const now = performance.now();
        if (isPaused || !this.tweens.size) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
        this.lastTickPerf = now;

        for (const [id, entry] of this.tweens.entries()) {
          const { state, posTween, opacityTween } = entry;
          if (posTween) {
            posTween.elapsed += dt;
            const rawT = Math.min(1, posTween.elapsed / posTween.duration);
            const eased = StageElementTweenController.evalEase(posTween.ease, rawT);
            state.x = posTween.start + (posTween.end - posTween.start) * eased;
            if (rawT >= 1) { state.x = posTween.end; entry.posTween = null; }
          }
          if (opacityTween) {
            opacityTween.elapsed += dt;
            const rawT = Math.min(1, opacityTween.elapsed / opacityTween.duration);
            const eased = StageElementTweenController.evalEase(opacityTween.ease, rawT);
            state.opacity = opacityTween.start + (opacityTween.end - opacityTween.start) * eased;
            if (rawT >= 1) { state.opacity = opacityTween.end; entry.opacityTween = null; }
          }
          if (!entry.posTween && !entry.opacityTween) {
            this.tweens.delete(id);
          }
        }
      }
    };

    const HealthbarTweenController = {
      opacity: 1,
      tween: null,
      lastTickPerf: null,

      reset() {
        this.opacity = 1;
        this.tween = null;
        this.lastTickPerf = null;
      },

      trigger(ev) {
        if (!ev) return;
        const target = Math.max(0, Math.min(1, Number.isFinite(Number(ev.hbOpacity)) ? Number(ev.hbOpacity) : 1));
        const ease = ev.hbEase || 'linear';
        const dur = ease === 'instant' ? 0 : Math.max(0, Math.min(99, Number(ev.hbDuration) || 0));
        if (dur <= 0) {
          this.opacity = target;
          this.tween = null;
        } else {
          this.tween = { start: this.opacity, end: target, duration: dur, elapsed: 0, ease };
          if (this.lastTickPerf === null) this.lastTickPerf = performance.now();
        }
      },

      update(isPaused = false) {
        const now = performance.now();
        if (isPaused || !this.tween) {
          this.lastTickPerf = now;
          return;
        }
        if (this.lastTickPerf === null) {
          this.lastTickPerf = now;
          return;
        }
        const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
        this.lastTickPerf = now;
        this.tween.elapsed += dt;
        const rawT = Math.min(1, this.tween.elapsed / this.tween.duration);
        const eased = StageElementTweenController.evalEase(this.tween.ease, rawT);
        this.opacity = this.tween.start + (this.tween.end - this.tween.start) * eased;
        if (rawT >= 1) {
          this.opacity = this.tween.end;
          this.tween = null;
        }
      }
    };

    const GameState = {


      running: false,
      paused: false,
      starting: false,
      notes: [],
      score: 0,
      health: 50, // 0 to 100 (50 is center; 0 is death; 100 is full win)
      combo: 0,
      maxCombo: 0,
      hits: { sick: 0, good: 0, bad: 0, miss: 0 },
      receptorsPressed: [false, false, false, false],
      botReceptorsFlash: [0, 0, 0, 0],
      cpuReceptorsFlash: [0, 0, 0, 0],
      bfPose: -1,
      bfPoseTimer: 0,
      cpuPose: -1,
      cpuPoseTimer: 0,
      linePoses: {},
      lineAltIdle: {},
      judgementPopup: null, // { text, color, timer, combo }
      splashes: [], // { lane, timer }
      lastBeat: -1,
      cameraZoom: 1.0,
      camX: 640,
      camY: 360,
      screenShake: 0
    };

    const GAMEPLAY_COUNTDOWN_CUES = [
      { text: '3', src: 'songs/intro3.ogg' },
      { text: '2', src: 'songs/intro2.ogg' },
      { text: '1', src: 'songs/intro1.ogg' },
      { text: 'GO', src: 'songs/introGo.ogg' }
    ];

    function processChartEventsUpTo(song, targetTimeMs, nowSec) {
      while (
        Array.isArray(GameState.chartEvents) &&
        GameState.chartEventIndex < GameState.chartEvents.length &&
        GameState.chartEvents[GameState.chartEventIndex].time <= targetTimeMs
      ) {
        const chartEv = GameState.chartEvents[GameState.chartEventIndex];
        if (chartEv.type === 'play-sound') {
          EventSoundController.play(chartEv, song);
        } else if (chartEv.type === 'character-focus' || chartEv.type === 'camera-movement') {
          if (typeof CameraController !== 'undefined' && Array.isArray(CameraController.tweens)) {
            CameraController.tweens = CameraController.tweens.filter(tw => tw.prop !== 'x' && tw.prop !== 'y');
          }
          if (chartEv.allowCameraMovement !== false) {
            const offX = Number.isFinite(Number(chartEv.camOffsetX)) ? Number(chartEv.camOffsetX) : 0;
            const offY = Number.isFinite(Number(chartEv.camOffsetY)) ? Number(chartEv.camOffsetY) : 0;
            GameState.camSpeedMult = Number.isFinite(Number(chartEv.camSpeed)) && Number(chartEv.camSpeed) > 0
              ? Number(chartEv.camSpeed)
              : 1;

            if (!isLegacyCameraSystem(song)) {
              const targetId = chartEv.lineId && chartEv.lineId !== 'center' ? chartEv.lineId : 'opponent';
              GameState.focusedCharacterId = targetId;
              GameState.focusedCamOffset = { x: offX, y: offY };
              const pos = getCharacterCameraFocusPoint(song, targetId);
              GameState.targetCamX = pos.x + offX;
              GameState.targetCamY = pos.y + offY;
              if (typeof CameraController !== 'undefined') {
                CameraController.targetX = GameState.targetCamX;
                CameraController.targetY = GameState.targetCamY;
                CameraController.isCenterFocus = false;
              }
            } else {
              GameState.focusedCharacterId = null;
              const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
              const targetLine = lines.find(l => l.id === chartEv.lineId);
              const camPositions = song?.customStage?.cameraPositions || {};
              let targetKey = 'center';
              if (chartEv.lineId === 'player' || targetLine?.attachment === 'player') targetKey = 'player';
              else if (chartEv.lineId === 'opponent' || targetLine?.attachment === 'opponent') targetKey = 'opponent';
              const pos = camPositions[chartEv.lineId] || camPositions[targetKey] || camPositions.center;
              if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
                GameState.targetCamX = Number(pos.x) + offX;
                GameState.targetCamY = Number(pos.y) + offY;
                if (typeof CameraController !== 'undefined') {
                  CameraController.targetX = GameState.targetCamX;
                  CameraController.targetY = GameState.targetCamY;
                  CameraController.isCenterFocus = targetKey === 'center' && !camPositions[chartEv.lineId];
                }
              }
            }
          }
        } else if (chartEv.type === 'icon-change') {
          if (chartEv.changeIcon !== false) {
            GameState.runtimeIconOverrides = GameState.runtimeIconOverrides || {};
            const targetId = chartEv.targetIconLineId || 'opponent';
            const sourceId = chartEv.sourceIconLineId || 'player';
            if (targetId === sourceId) {
              delete GameState.runtimeIconOverrides[targetId];
            } else {
              GameState.runtimeIconOverrides[targetId] = {
                sourceSide: sourceId,
                updateColor: chartEv.updateIconColor !== false
              };
            }
          }
          if (chartEv.changeHealthbarOpacity && typeof HealthbarTweenController !== 'undefined') {
            HealthbarTweenController.trigger(chartEv);
          }
        } else if (chartEv.type === 'strumline-editor') {
          if (typeof StrumlineTweenController !== 'undefined') {
            StrumlineTweenController.trigger(chartEv, song);
          }
        } else if (chartEv.type === 'camera-position') {
          GameState.focusedCharacterId = null;
          if (typeof CameraController !== 'undefined') {
            CameraController.x = GameState.camX;
            CameraController.y = GameState.camY;
          }
          if (chartEv.useCharacterPos && chartEv.targetCharacterId) {
            const ox = Number.isFinite(Number(chartEv.charOffsetX)) ? Number(chartEv.charOffsetX) : 0;
            const oy = Number.isFinite(Number(chartEv.charOffsetY)) ? Number(chartEv.charOffsetY) : 0;
            let resolvedX = Number(chartEv.x);
            let resolvedY = Number(chartEv.y);
            if (!isLegacyCameraSystem(song)) {
              const targetId = chartEv.targetCharacterId !== 'center' ? chartEv.targetCharacterId : 'opponent';
              const pt = getCharacterCameraFocusPoint(song, targetId);
              resolvedX = pt.x + ox;
              resolvedY = pt.y + oy;
            } else {
              const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
              const targetLine = lines.find(l => l.id === chartEv.targetCharacterId);
              const camPositions = song?.customStage?.cameraPositions || {};
              let key = 'center';
              if (chartEv.targetCharacterId === 'player' || targetLine?.attachment === 'player') key = 'player';
              else if (chartEv.targetCharacterId === 'opponent' || targetLine?.attachment === 'opponent') key = 'opponent';
              const pos = camPositions[chartEv.targetCharacterId] || camPositions[key] || camPositions.center;
              if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
                resolvedX = Number(pos.x) + ox;
                resolvedY = Number(pos.y) + oy;
              }
            }
            dispatchChartEvent({ ...chartEv, x: resolvedX, y: resolvedY }, song, GameState.linePoses, nowSec, GameState.lineAltIdle);
          } else {
            dispatchChartEvent(chartEv, song, GameState.linePoses, nowSec, GameState.lineAltIdle);
          }
          if (typeof CameraController !== 'undefined') {
            GameState.camX = CameraController.x;
            GameState.camY = CameraController.y;
            GameState.targetCamX = CameraController.x;
            GameState.targetCamY = CameraController.y;
          }
        } else if (false) {
          const ox = Number.isFinite(Number(chartEv.charOffsetX)) ? Number(chartEv.charOffsetX) : 0;
          const oy = Number.isFinite(Number(chartEv.charOffsetY)) ? Number(chartEv.charOffsetY) : 0;
          let resolvedX = Number(chartEv.x);
          let resolvedY = Number(chartEv.y);
          if (!isLegacyCameraSystem(song)) {
            const targetId = chartEv.targetCharacterId !== 'center' ? chartEv.targetCharacterId : 'opponent';
            const pt = getCharacterCameraFocusPoint(song, targetId);
            resolvedX = pt.x + ox;
            resolvedY = pt.y + oy;
          } else {
            const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
            const targetLine = lines.find(l => l.id === chartEv.targetCharacterId);
            const camPositions = song?.customStage?.cameraPositions || {};
            let key = 'center';
            if (chartEv.targetCharacterId === 'player' || targetLine?.attachment === 'player') key = 'player';
            else if (chartEv.targetCharacterId === 'opponent' || targetLine?.attachment === 'opponent') key = 'opponent';
            const pos = camPositions[chartEv.targetCharacterId] || camPositions[key] || camPositions.center;
            if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
              resolvedX = Number(pos.x) + ox;
              resolvedY = Number(pos.y) + oy;
            }
          }
          dispatchChartEvent({ ...chartEv, x: resolvedX, y: resolvedY }, song, GameState.linePoses, nowSec, GameState.lineAltIdle);
        } else {
          dispatchChartEvent(chartEv, song, GameState.linePoses, nowSec, GameState.lineAltIdle);
          if (chartEv.type === 'play-animation') {
            const targetId = chartEv.lineId || 'opponent';
            const revertToIdle = chartEv.revertToIdle !== false;
            const endSec = Number(chartEv.endTime);
            if (GameState.linePoses[targetId]) {
              GameState.linePoses[targetId].revertToIdle = revertToIdle;
              if (!revertToIdle) {
                delete GameState.linePoses[targetId].endTimeSec;
                GameState.linePoses[targetId].timer = Infinity;
              } else if (Number.isFinite(endSec) && endSec > 0) {
                GameState.linePoses[targetId].endTimeSec = endSec;
                GameState.linePoses[targetId].timer = Math.max(GameState.linePoses[targetId].timer || 0, endSec);
              }
            }
          }
        }
        GameState.chartEventIndex++;
      }
    }

    async function playGameplayCountdown(song) {
      if (AppState.screen !== 'game') return;
      const overlay = document.getElementById('game-countdown-overlay');
      const label = document.getElementById('game-countdown-text');
      const effectiveBpm = song.bpm * getSongPlaybackRate(song);
      if (!Number.isFinite(effectiveBpm) || effectiveBpm <= 0) {
        throw new Error('Cannot start countdown without a valid song tempo.');
      }
      const beatDurationMs = 60000 / effectiveBpm;
      const clips = GAMEPLAY_COUNTDOWN_CUES.map(cue => {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = cue.src;
        audio.playbackRate = 1;
        audio.volume = AppState.options.volume;
        return { cue, audio };
      });

      await Promise.all(clips.map(({ cue, audio }) => new Promise((resolve, reject) => {
        if (audio.readyState >= 3) {
          resolve();
          return;
        }
        const cleanup = () => {
          audio.removeEventListener('canplay', onReady);
          audio.removeEventListener('error', onError);
        };
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error(`Could not load countdown audio: ${cue.src}`));
        };
        audio.addEventListener('canplay', onReady);
        audio.addEventListener('error', onError);
        audio.load();
      })));

      const introOffsetMs = Math.max(0, (Number(song?.introDuration) || 0) * 1000);
      const countdownLabels = ['3', '2', '1', 'GO!'];
      const hudTargets = [
        document.getElementById('hud'),
        document.getElementById('strumline-container'),
        document.getElementById('player-strumline'),
        document.getElementById('opponent-strumline'),
        document.getElementById('btn-game-pause'),
        document.getElementById('btn-game-editor')
      ].filter(Boolean);

      const setHudFade = (opacity, durationMs = 400) => {
        hudTargets.forEach(el => {
          el.style.transition = `opacity ${durationMs}ms ease`;
          el.style.opacity = String(opacity);
          el.style.pointerEvents = opacity > 0 ? '' : 'none';
        });
      };

      const startNoUi = Boolean(song.startIntroNoUi);
      const hideUiDuringIntro = introOffsetMs > 0 && (startNoUi || song.showUiAfterIntro !== false);
      if (startNoUi && typeof HealthbarTweenController !== 'undefined') {
        HealthbarTweenController.opacity = 0;
        HealthbarTweenController.tween = null;
      }
      if (startNoUi && typeof StrumlineTweenController !== 'undefined' && typeof getSongStrumLines === 'function') {
        getSongStrumLines(song).forEach(line => {
          if (!line || !line.id) return;
          const st = StrumlineTweenController.getLineState(line);
          st.opacity = 0;
        });
      }
      if (introOffsetMs > 0) {
        GameState.hudAlpha = hideUiDuringIntro ? 0 : 1;
        setHudFade(GameState.hudAlpha, 0);
        GameState.introRemainingSec = introOffsetMs / 1000;
        const introStart = performance.now();
        await new Promise(resolve => {
          const tickIntro = (now) => {
            if (GameState.paused) {
              requestAnimationFrame(tickIntro);
              return;
            }
            const elapsedSec = (now - introStart) / 1000;
            const introSongTimeMs = -introOffsetMs + elapsedSec * 1000;
            GameState.introRemainingSec = Math.max(0, introOffsetMs / 1000 - elapsedSec);
            processChartEventsUpTo(song, introSongTimeMs, now / 1000);
            if (elapsedSec * 1000 >= introOffsetMs || !GameState.starting || AppState.screen !== 'game') {
              GameState.introRemainingSec = 0;
              resolve();
              return;
            }
            requestAnimationFrame(tickIntro);
          };
          requestAnimationFrame(tickIntro);
        });
      }

      if (AppState.screen !== 'game' || !GameState.starting) {
        overlay.classList.add('hidden');
        return;
      }
      GameState.introRemainingSec = 0;
      if (hideUiDuringIntro && !startNoUi) {
        setHudFade(1, 450);
      } else if (startNoUi) {
        GameState.hudAlpha = 1;
        setHudFade(1, 0);
      }

      if (introOffsetMs > 0 && song.skipCountdownAfterIntro) {
        overlay.classList.add('hidden');
        return;
      }
      overlay.classList.remove('hidden');
      GameState.countdownStartMs = performance.now();
      GameState.countdownTotalMs = beatDurationMs * clips.length;
      try {
        const playPromises = [];
        for (let i = 0; i < clips.length; i++) {
          if (i > 0) await new Promise(resolve => setTimeout(resolve, beatDurationMs));
          if (AppState.screen !== 'game' || !GameState.starting) break;
          const labelEl = document.getElementById('game-countdown-text');
          if (labelEl) {
            labelEl.textContent = countdownLabels[i] ?? '';
          }
          const { cue, audio } = clips[i];
          label.textContent = cue.text;
          try {
            const playPromise = audio.play();
            if (playPromise) {
              playPromises.push(Promise.resolve(playPromise).then(
                () => null,
                error => ({ cue, error })
              ));
            }
          } catch (error) {
            playPromises.push(Promise.resolve({ cue, error }));
          }
        }

        await new Promise(resolve => setTimeout(resolve, beatDurationMs));
        const failedCue = (await Promise.all(playPromises)).find(result => result);
        if (failedCue) {
          throw new Error(`Could not play countdown audio: ${failedCue.cue.src}`);
        }
      } finally {
        GameState.countdownTotalMs = 0;
        GameState.countdownStartMs = 0;
        overlay.classList.add('hidden');
      }
    }

    const gameplayVisualizer = {
      generation: 0,
      analyser: null,
      samples: null,
      audioBuffer: null,
      loading: false,
      lastUpdate: 0
    };

    function resolveIconHealthColor(song, side, fallbackHex) {
      const icon = typeof getHealthIcon === 'function' && song ? getHealthIcon(song, side) : null;
      const color = icon && typeof icon.healthColor === 'string' ? icon.healthColor.trim() : '';
      return /^#[0-9a-f]{6}$/i.test(color) ? color : fallbackHex;
    }

    function getVisualizerPalette(song) {
      const opts = (typeof AppState !== 'undefined' && AppState.options) ? AppState.options : {};
      const colorMode = opts.visualizerColorMode || 'custom';
      const playerColor = resolveIconHealthColor(song, 'player', '#26ff6b');
      const opponentColor = resolveIconHealthColor(song, 'opponent', '#a855f7');

      if (colorMode === 'icons') {
        return { start: opponentColor, end: playerColor };
      }
      if (colorMode === 'player') {
        return { start: playerColor, end: playerColor };
      }
      if (colorMode === 'opponent') {
        return { start: opponentColor, end: opponentColor };
      }
      if (colorMode === 'swapped-icons') {
        return { start: playerColor, end: opponentColor };
      }
      return {
        start: opts.visualizerColorStart || opponentColor,
        end: opts.visualizerColorEnd || playerColor
      };
    }

    function applyVisualizerLayerMode(container, edge) {
      if (!container) return;
      const opts = (typeof AppState !== 'undefined' && AppState.options) ? AppState.options : {};
      // 'below' = behind strumlines/HUD, 'above' = in front of strumlines/HUD
      const layerMode = opts.visualizerLayer === 'above' ? 'above' : 'below';
      container.dataset.visualizerLayer = layerMode;
      container.style.pointerEvents = 'none';
      container.style.zIndex = layerMode === 'above' ? '45' : '5';

      // Move inside/above strumline or HUD wrapper if present so layering works even without custom CSS z-index
      const hudAnchor = document.getElementById('game-hud') || document.getElementById('game-strumlines');
      if (hudAnchor && hudAnchor.parentElement) {
        if (layerMode === 'above' && container.parentElement !== hudAnchor) {
          hudAnchor.appendChild(container);
        } else if (layerMode === 'below' && container.parentElement === hudAnchor) {
          hudAnchor.parentElement.insertBefore(container, hudAnchor);
        }
      }
    }

    function stopGameplayVisualizer() {
      gameplayVisualizer.generation++;
      if (gameplayVisualizer.analyser) SoundEngine.masterGain.disconnect(gameplayVisualizer.analyser);
      gameplayVisualizer.analyser = null;
      gameplayVisualizer.samples = null;
      gameplayVisualizer.audioBuffer = null;
      gameplayVisualizer.loading = false;
      document.getElementById('game-visualizer-status').classList.add('hidden');
      ['top', 'bottom'].forEach(edge => {
        const container = document.getElementById(`game-visualizer-${edge}`);
        container.classList.add('hidden');
        container.classList.remove('flex');
        container.replaceChildren();
      });
    }

    function resetGameplayVisualizerBars() {
      ['top', 'bottom'].forEach(edge => {
        for (const bar of document.getElementById(`game-visualizer-${edge}`).children) bar.style.height = '4px';
      });
    }

    async function startGameplayVisualizer(song) {
      stopGameplayVisualizer();
      const position = AppState.options.visualizerPosition;
      if (position === 'off') return;
      if (MediaController.mode === 'youtube') {
        showToast('Gameplay visualizer is unavailable for YouTube audio.', '#ffe600');
        return;
      }

      const ctx = SoundEngine.ensureContext();
      if (!ctx || !SoundEngine.masterGain) {
        showToast('Gameplay visualizer requires Web Audio support.', '#ffe600');
        return;
      }
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      SoundEngine.masterGain.connect(analyser);
      gameplayVisualizer.analyser = analyser;
      gameplayVisualizer.samples = new Float32Array(analyser.fftSize);
      gameplayVisualizer.lastUpdate = -Infinity;
      const palette = getVisualizerPalette(song);
      const opacity = Number.isFinite(Number(AppState?.options?.visualizerOpacity))
        ? Number(AppState.options.visualizerOpacity) / 100
        : 0.85;
      ['top', 'bottom'].forEach(edge => {
        const container = document.getElementById(`game-visualizer-${edge}`);
        if (!container) return;
        applyVisualizerLayerMode(container, edge);
        if (position !== edge && position !== 'both') return;
        container.style.opacity = String(opacity);
        for (let i = 0; i < 48; i++) {
          const bar = document.createElement('div');
          bar.style.cssText = `flex: 1; min-width: 0; height: 4px; border-radius: 4px; transition: height 75ms linear; background: linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'}, ${palette.start}, ${palette.end})`;
          container.appendChild(bar);
        }
      });

      if (song.mediaType !== 'audio' || !song.audioUrl) {
        updateGameplayVisualizer(performance.now());
        return;
      }
      const cached = getCachedSongAudio(song.audioUrl);
      if (cached) {
        gameplayVisualizer.audioBuffer = cached;
        updateGameplayVisualizer(performance.now());
        return;
      }
      const generation = gameplayVisualizer.generation;
      gameplayVisualizer.loading = true;
      document.getElementById('game-visualizer-status').classList.remove('hidden');
      updateGameplayVisualizer(performance.now());
      try {
        const buffer = await getDecodedSongAudio(song.audioUrl);
        if (generation === gameplayVisualizer.generation) gameplayVisualizer.audioBuffer = buffer;
      } catch (error) {
        if (generation !== gameplayVisualizer.generation || error.name === 'AbortError') return;
        console.warn('Could not decode gameplay visualizer audio:', error);
        if (MediaController.mode !== 'synth') showToast('Gameplay visualizer unavailable for this audio source.', '#ffe600');
      } finally {
        if (generation === gameplayVisualizer.generation) {
          gameplayVisualizer.loading = false;
          document.getElementById('game-visualizer-status').classList.add('hidden');
          gameplayVisualizer.lastUpdate = -Infinity;
          updateGameplayVisualizer(performance.now());
        }
      }
    }

    function updateGameplayVisualizer(now) {
      const visualizer = gameplayVisualizer;
      if (!visualizer.analyser || now - visualizer.lastUpdate < 80) return;
      visualizer.lastUpdate = now;
      const isSynth = MediaController.mode === 'synth';
      document.getElementById('game-visualizer-status').classList.toggle('hidden', !visualizer.loading || isSynth);
      const available = isSynth || (MediaController.mode === 'audio' && (visualizer.audioBuffer || visualizer.loading));
      const position = AppState.options.visualizerPosition;
      ['top', 'bottom'].forEach(edge => {
        const container = document.getElementById(`game-visualizer-${edge}`);
        const visible = Boolean(available) && (position === edge || position === 'both');
        container.classList.toggle('hidden', !visible);
        container.classList.toggle('flex', visible);
      });
      if (!available) return;
      if (!isSynth && !visualizer.audioBuffer) {
        resetGameplayVisualizerBars();
        return;
      }
      let heights;
      if (isSynth) {
        visualizer.analyser.getFloatTimeDomainData(visualizer.samples);
        heights = waveformBarHeights(visualizer.samples, 48, 1, 64);
      } else {
        const buffer = visualizer.audioBuffer;
        const end = Math.min(buffer.length, Math.max(0, Math.floor(audioEl.currentTime * buffer.sampleRate)));
        const volume = audioEl.paused || audioEl.muted ? 0 : audioEl.volume;
        heights = Array(48).fill(4);
        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
          const samples = buffer.getChannelData(channel).subarray(Math.max(0, end - visualizer.samples.length), end);
          const channelHeights = waveformBarHeights(samples, 48, volume, 64, 80);
          heights = heights.map((height, index) => Math.max(height, channelHeights[index]));
        }
      }
      ['top', 'bottom'].forEach(edge => {
        Array.from(document.getElementById(`game-visualizer-${edge}`).children).forEach((bar, index) => {
          bar.style.height = `${heights[index]}px`;
        });
      });
    }

    async function preloadSongAssets(song) {
      const overlay = document.getElementById('game-loading-overlay');
      const songLabel = document.getElementById('game-loading-song');
      const bar = document.getElementById('game-loading-bar');
      const detail = document.getElementById('game-loading-detail');

      const setProgress = (pct, text) => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        if (bar) bar.style.width = `${clamped}%`;
        if (detail) detail.textContent = `${clamped}% • ${text}`;
      };

      if (overlay) {
        const customLoadCfg = typeof normalizeCustomLoadingScreen === 'function'
          ? normalizeCustomLoadingScreen(song?.customLoadingScreen)
          : null;
        if (typeof applyCustomLoadingScreenLayout === 'function') {
          applyCustomLoadingScreenLayout(song, customLoadCfg);
        }
        if (customLoadCfg && customLoadCfg.enabled && customLoadCfg.imageUrl) {
          const imgEl = overlay.querySelector('img');
          if (imgEl && !imgEl.complete) {
            await new Promise(resolve => {
              const done = () => resolve();
              imgEl.addEventListener('load', done, { once: true });
              imgEl.addEventListener('error', done, { once: true });
              setTimeout(done, 1500);
            });
            if (typeof applyCustomLoadingScreenLayout === 'function') {
              applyCustomLoadingScreenLayout(song, customLoadCfg);
            }
          }
        }
        if (songLabel) songLabel.textContent = `${song.title} (${song.bpm} BPM)`;
        setProgress(5, 'Checking assets...');
        overlay.classList.remove('hidden');
        overlay.classList.add('flex');
      }


      try {
        // Yield a frame so the loading overlay renders immediately
        await new Promise(resolve => requestAnimationFrame(resolve));

        if (typeof resolveLinkedStageAndCharacters === 'function') {
          const hadModifiedStage = Boolean(song?.customStage?.modified && Array.isArray(song.customStage.items) && song.customStage.items.length > 0);
          const preservedStage = hadModifiedStage ? JSON.parse(JSON.stringify(song.customStage)) : null;
          const hadModifiedChars = Boolean(
            song?.customCharacters && (
              song.customCharacters.opponentModified ||
              song.customCharacters.playerModified ||
              song.customCharacters.linesModified ||
              song.customCharacters.cameraOffsets
            )
          );
          const preservedChars = hadModifiedChars ? JSON.parse(JSON.stringify(song.customCharacters)) : null;

          setProgress(10, 'Resolving linked stage & characters...');
          await resolveLinkedStageAndCharacters(song);

          if (preservedStage) {
            song.customStage = preservedStage;
          }
          if (preservedChars) {
            song.customCharacters = preservedChars;
          }
        }

        // 1. Collect all image URLs & sprite sheets (custom characters, strumline presets, icons, stage items)
        const imageUrls = new Set();
        const resolvedSheets = [];
        const seenSheetKeys = new Set();
        const registerSheet = (sheet) => {
          if (!sheet || typeof sheet !== 'object') return;
          const sources = typeof getAllCharacterSheetSources === 'function'
            ? getAllCharacterSheetSources(sheet)
            : [sheet, ...(Array.isArray(sheet.linkedSheets) ? sheet.linkedSheets : [])];
          sources.forEach(src => {
            if (!src || typeof src.pngUrl !== 'string' || !src.pngUrl) return;
            imageUrls.add(src.pngUrl);
            const key = `${src.pngUrl}|${Object.keys(src.animations || {}).length}`;
            if (!seenSheetKeys.has(key)) {
              seenSheetKeys.add(key);
              resolvedSheets.push(src);
            }
          });
        };

        const sheets = song?.customCharacters?.spriteSheets;
        if (sheets && typeof sheets === 'object') {
          Object.values(sheets).forEach(registerSheet);
        }
        if (typeof getSongStrumLines === 'function' && typeof getCharacterSpriteSheet === 'function') {
          getSongStrumLines(song).forEach(line => {
            if (line && line.id) registerSheet(getCharacterSpriteSheet(song, line.id));
          });
          registerSheet(getCharacterSpriteSheet(song, 'opponent'));
          registerSheet(getCharacterSpriteSheet(song, 'player'));
        }
        const charIcons = song?.customCharacters?.characterIcons;
        if (charIcons && typeof charIcons === 'object') {
          Object.values(charIcons).forEach(icon => {
            if (icon && typeof icon.url === 'string' && icon.url) imageUrls.add(icon.url);
          });
        }
        if (song?.healthIcons) {
          ['opponent', 'player'].forEach(side => {
            const url = song.healthIcons[side]?.url;
            if (typeof url === 'string' && url) imageUrls.add(url);
          });
        }
        if (Array.isArray(song?.customStage?.items)) {
          song.customStage.items.forEach(item => {
            if (!item) return;
            if (typeof item.imageUrl === 'string' && item.imageUrl) imageUrls.add(item.imageUrl);
            if (typeof item.url === 'string' && item.url) imageUrls.add(item.url);
            if (item.type === 'spritesheet' && typeof item.pngUrl === 'string' && item.pngUrl) imageUrls.add(item.pngUrl);
          });
        }

        // 2. Wait for all images to finish downloading & explicitly decode off-thread
        const urlList = Array.from(imageUrls);
        let loadedImages = 0;
        setProgress(15, urlList.length ? `Loading & decoding sprites (${loadedImages}/${urlList.length})...` : 'Preparing audio...');

        await Promise.all(urlList.map(url => new Promise(resolve => {
          const asset = typeof getImageAsset === 'function' ? getImageAsset(url) : null;
          const img = asset && asset.image ? asset.image : new Image();
          let settled = false;
          let timer = null;
          const finish = async () => {
            if (settled) return;
            settled = true;
            if (timer !== null) clearTimeout(timer);
            try {
              if (typeof img.decode === 'function' && img.naturalWidth > 0) {
                await img.decode();
              }
            } catch (_) {}
            loadedImages++;
            setProgress(15 + (loadedImages / urlList.length) * 45, `Decoding sprites (${loadedImages}/${urlList.length})...`);
            resolve();
          };
          if ((asset && asset.loaded) || (img.src && img.complete)) {
            finish();
            return;
          }
          timer = setTimeout(finish, 10000);
          img.crossOrigin = 'anonymous';
          img.decoding = 'async';
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
          if (!img.src) img.src = url;
        })));

        // 3. Verify & pre-buffer instrumental and vocal audio files before starting
        setProgress(65, 'Verifying audio files...');
        if (song.mediaType === 'audio') {
          const checkAudioElementReady = (el, url, label) => new Promise((resolve, reject) => {
            if (!url) {
              reject(new Error(`Missing ${label} audio URL.`));
              return;
            }
            const resolvedUrl = (url.startsWith('blob:') || url.startsWith('data:'))
              ? url
              : (typeof normalizeGitHubAudioUrl === 'function' ? normalizeGitHubAudioUrl(url) : url);
            if (!el) {
              reject(new Error(`${label} audio player is unavailable.`));
              return;
            }
            if (!el.error && el.src && el.src.includes(resolvedUrl) && el.readyState >= 2) {
              resolve();
              return;
            }
            let settled = false;
            const timeoutId = setTimeout(() => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(new Error(`Timed out loading ${label} audio file.`));
            }, 15000);
            const cleanup = () => {
              clearTimeout(timeoutId);
              el.removeEventListener('canplay', onReady);
              el.removeEventListener('canplaythrough', onReady);
              el.removeEventListener('loadeddata', onReady);
              el.removeEventListener('error', onError);
            };
            const onReady = () => {
              if (settled) return;
              settled = true;
              cleanup();
              resolve();
            };
            const onError = () => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(new Error(`Could not load ${label} audio file.`));
            };
            el.addEventListener('canplay', onReady);
            el.addEventListener('canplaythrough', onReady);
            el.addEventListener('loadeddata', onReady);
            el.addEventListener('error', onError);
            if (el.error || !el.src || !el.src.includes(resolvedUrl)) {
              el.src = resolvedUrl;
              el.load();
            } else if (el.readyState >= 2) {
              onReady();
            }
          });

          const audioChecks = [
            checkAudioElementReady(audioEl, song.audioUrl, 'instrumental')
          ];
          if (song.voicesUrl) {
            audioChecks.push(checkAudioElementReady(voicesEl, song.voicesUrl, 'voices'));
          }
          const tracks = typeof ensureSongAudioTracks === 'function' ? ensureSongAudioTracks(song) : [];
          tracks.slice(2).forEach((track, offsetIdx) => {
            if (track && track.url && typeof getPooledExtraAudio === 'function') {
              audioChecks.push(
                checkAudioElementReady(getPooledExtraAudio(offsetIdx), track.url, track.name || `Track ${offsetIdx + 3}`)
              );
            }
          });
          await Promise.all(audioChecks);

                    if (typeof ensureDecodedAudioBuffer === 'function') {
            const allTrackUrls = tracks
              .map(t => t && t.url)
              .filter(Boolean);
            await Promise.all(
              allTrackUrls.map(u => ensureDecodedAudioBuffer(u).catch(() => null))
            );
          } else if (song.audioUrl && typeof getDecodedSongAudio === 'function') {
            try {
              await getDecodedSongAudio(song.audioUrl);
            } catch (_) {}
          }

        }

        // 4. Pre-crop all sprite sheet frames & upload textures to GPU VRAM (chunked so UI never freezes)
        setProgress(80, 'Preloading animations into GPU...');
        if (typeof getImageAsset === 'function' && typeof getCachedSpriteFrame === 'function') {
          const framesToBake = [];
          const stageSheets = Array.isArray(song?.customStage?.items)
            ? song.customStage.items.filter(item => item && item.type === 'spritesheet')
            : [];
          const allSheets = [
            ...resolvedSheets,
            ...stageSheets
          ];
          allSheets.forEach(sheet => {
            if (!sheet || !sheet.pngUrl || !sheet.animations) return;
            const asset = getImageAsset(sheet.pngUrl);
            if (!asset || !asset.image || (!asset.loaded && !asset.image.complete)) return;
            Object.values(sheet.animations).forEach(frames => {
              if (Array.isArray(frames)) {
                frames.forEach(frame => {
                  if (frame && frame.width > 0 && frame.height > 0) framesToBake.push({ asset, frame });
                });
              }
            });
          });

          // Draw every baked frame onto the real #game-canvas so the browser uploads each texture to GPU VRAM now
          const mainCanvas = document.getElementById('game-canvas');
          const mainCtx = mainCanvas ? mainCanvas.getContext('2d') : null;
          if (mainCtx) {
            mainCtx.save();
            mainCtx.globalAlpha = 0.01;
          }

          for (let i = 0; i < framesToBake.length; i++) {
            const baked = getCachedSpriteFrame(framesToBake[i].asset, framesToBake[i].frame);
            if (baked && mainCtx) {
              mainCtx.drawImage(baked, 0, 0, 2, 2);
            }
            // Yield every 20 frames so the progress bar animates smoothly without stalling the browser
            if (i % 20 === 19) {
              setProgress(80 + ((i + 1) / framesToBake.length) * 18, `Preloading animations (${i + 1}/${framesToBake.length})...`);
              await new Promise(resolve => setTimeout(resolve, 0));
            }
          }

          if (mainCtx) {
            mainCtx.restore();
            mainCtx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);
          }
        }

        const stageVideos = (Array.isArray(song?.customStage?.items) ? song.customStage.items : [])
          .filter(it => it && it.type === 'video' && typeof it.url === 'string' && it.url);
        const videoEvents = (Array.isArray(song?.events) ? song.events : [])
          .filter(ev => ev && ev.type === 'play-video' && typeof ev.videoUrl === 'string' && ev.videoUrl);
        const soundEvents = (Array.isArray(song?.events) ? song.events : [])
          .filter(ev => ev && ev.type === 'play-sound' && !ev.stopSounds && typeof ev.soundUrl === 'string' && ev.soundUrl);
        if (videoEvents.length || stageVideos.length || soundEvents.length) {
          setProgress(98, `Loading media (${videoEvents.length + stageVideos.length + soundEvents.length})...`);
          await Promise.all([
            ...videoEvents.map(ev => EventVideoController.preload(ev.videoUrl, ev.channel || 'main', ev.startTime)),
            ...stageVideos.map(it => EventVideoController.preload(it.url, `stage:${it.id || it.url}`, it.startTime)),
            ...soundEvents.map(ev => EventSoundController.preload(ev.soundUrl))
          ]);
        }

        if (typeof StageSubtitleController !== 'undefined' && typeof StageSubtitleController.preloadFontsForSong === 'function') {
          await StageSubtitleController.preloadFontsForSong(song);
        }
        if (song?.customCharacters?.spriteSheets) {
          const resetNow = performance.now() / 1000;
          Object.values(song.customCharacters.spriteSheets).forEach(sh => {
            if (Array.isArray(sh?.attachments)) {
              sh.attachments.forEach(att => {
                delete att._activeAnimation;
                delete att._activeLooping;
                delete att._revertToIdle;
                att._startedAt = resetNow;
              });
            }
          });
        }
        if (typeof preloadAllCharacterSheets === 'function') {
          await preloadAllCharacterSheets(song);
        }
        if (typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled()) {
          FunkinNoteSprites.ensureLoaded();
          if (typeof FunkinNoteSprites.preloadForSong === 'function') {
            await FunkinNoteSprites.preloadForSong(song);
          }
        }
        if (typeof SawAttackController !== 'undefined') {
          await SawAttackController.preload();
        }
        setProgress(100, 'Ready!');
        await new Promise(resolve => setTimeout(resolve, 120));
      } finally {
        if (overlay) {
          overlay.classList.add('hidden');
          overlay.classList.remove('flex');
        }
      }
    }
    async function startGameplay() {
      if (GameState.starting || GameState.running) return;
      GameState.starting = true;
      // Synchronously unlock Web Audio & HTML5 audio elements inside the user tap gesture for iOS/mobile
      try {
        SoundEngine.ensureContext();
        [audioEl, voicesEl].forEach(el => {
          if (el && !el.src) {
            el.muted = true;
            el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; });
          }
        });
      } catch (_) {}
      try {
        const check = await validateActiveMedia();
        if (!check.valid) {
          showInvalidAudioError(check.reason);
          return;
        }

        switchScreen('game');
        document.getElementById('modal-pause').classList.add('hidden');
        document.getElementById('modal-pause').classList.remove('flex');
        document.getElementById('modal-results').classList.add('hidden');
        document.getElementById('modal-results').classList.remove('flex');

        const isFromEditor = AppState.activeSong && (
          AppState.activeSong.isCustomDraft ||
          AppState.activeSong.isImported ||
          Number(AppState.activeSong.cameraSystemVersion) === 2 ||
          Number(AppState.activeSong.customStage?.cameraSystemVersion) === 2 ||
          Boolean(AppState.activeSong.customStage && AppState.activeSong.customStage.modified) ||
          Boolean(AppState.activeSong.customCharacters && (
            AppState.activeSong.customCharacters.opponentModified ||
            AppState.activeSong.customCharacters.playerModified ||
            AppState.activeSong.customCharacters.linesModified
          )) ||
          /^(imported|codename|vslice|fnf-bundle|sfg)-/.test(String(AppState.activeSong.id || '')) ||
          savedStudioCharts.has(AppState.activeSong) ||
          (Array.isArray(AppState.activeSong.strumLines) && AppState.activeSong.strumLines.length > 2) ||
          String(AppState.activeSong.audioUrl || '').startsWith('blob:') ||
          String(AppState.activeSong.voicesUrl || '').startsWith('blob:')
        );
        const hadStartBlackout = Boolean(AppState.activeSong && AppState.activeSong.startBlackout);
        const preservedIntroDuration = Math.max(0, Number(AppState.activeSong && AppState.activeSong.introDuration) || 0);
        const preservedEndingDuration = Math.max(0, Number(AppState.activeSong && AppState.activeSong.endingDuration) || 0);
        const preservedAudioTracks = Array.isArray(AppState.activeSong && AppState.activeSong.audioTracks)
          ? AppState.activeSong.audioTracks.map(t => ({ ...t }))
          : null;
        if (!isFromEditor && typeof resolvePlayableSong === 'function' && AppState.activeSong) {
          AppState.activeSong = resolvePlayableSong(AppState.activeSong);
        }
        const song = AppState.activeSong;
        if (song && Number(song.customStage?.cameraSystemVersion) === 2) {
          song.cameraSystemVersion = 2;
          song.isLegacyCamera = false;
        }
        if (song && hadStartBlackout) song.startBlackout = true;
        if (song && preservedIntroDuration > 0 && !(Number(song.introDuration) > 0)) {
          song.introDuration = preservedIntroDuration;
        }
        if (song && preservedEndingDuration > 0 && !(Number(song.endingDuration) > 0)) {
          song.endingDuration = preservedEndingDuration;
        }
        if (song && preservedAudioTracks && preservedAudioTracks.length > 0) {
          song.audioTracks = preservedAudioTracks;
          if (typeof syncLegacySongAudioFields === 'function') {
            syncLegacySongAudioFields(song);
          }
        }
        try {
          await preloadSongAssets(song);
        } catch (audioLoadError) {
          console.warn('Audio preload warning (continuing with fallback):', audioLoadError);
          showToast(audioLoadError.message || 'Audio preload warning; starting playback...', '#ffe600');
        }
        if (AppState.screen !== 'game') return;

        GameState.notes = JSON.parse(JSON.stringify(song.notes))
          .sort((a, b) => a.time - b.time)
          .map(n => ({ ...n, hit: false, missed: false, holding: false }));
        GameState.chartEvents = (Array.isArray(song.events) ? song.events : [])
          .filter(event => event && Number.isFinite(event.time))
          .slice()
          .sort((a, b) => a.time - b.time);
        GameState.chartEventIndex = 0;

        GameState.running = false;
        GameState.paused = false;
        GameState.introRemainingSec = 0;
        GameState.endingFadeStarted = false;
        GameState.endingElapsedSec = 0;
        GameState.countdownTotalMs = 0;
        GameState.countdownStartMs = 0;
        const hasIntroOffset = Math.max(0, (Number(song?.introDuration) || 0) * 1000) > 0 &&
          (Boolean(song?.startIntroNoUi) || song?.showUiAfterIntro !== false);
        GameState.hudAlpha = hasIntroOffset ? 0 : 1;
        [
          document.getElementById('btn-game-pause'),
          document.getElementById('btn-game-editor')
        ].filter(Boolean).forEach(el => {
          el.style.transition = 'none';
          el.style.opacity = String(GameState.hudAlpha);
          el.style.pointerEvents = hasIntroOffset ? 'none' : '';
        });
        GameState.score = 0;
        GameState.health = 50;
        GameState.combo = 0;
        GameState.maxCombo = 0;
        if (typeof GfComboState !== 'undefined') GfComboState.reset();
        GameState.hits = { sick: 0, good: 0, bad: 0, miss: 0 };
        heldLaneKeys.clear();
        GameState.receptorsPressed = [false, false, false, false];
        GameState.botReceptorsFlash = [0, 0, 0, 0];
        GameState.cpuReceptorsFlash = [0, 0, 0, 0];
        GameState.bfPose = -1;
        GameState.bfPoseTimer = 0;
        GameState.cpuPose = -1;
        GameState.cpuPoseTimer = 0;
        GameState.linePoses = {};
        GameState.lineAltIdle = {};
        const introOffsetMs = Math.max(0, (Number(song?.introDuration) || 0) * 1000);
        const startSongMs = -introOffsetMs;
        const heldTargets = new Set();
        for (const ev of GameState.chartEvents) {
          const evTime = Number(ev?.time);
          if (!Number.isFinite(evTime) || evTime < startSongMs) continue;
          if (ev.type === 'play-animation' && ev.holdFirstFrameBefore &&
              typeof ev.lineId === 'string' && typeof ev.animation === 'string' && ev.animation &&
              !heldTargets.has(ev.lineId)) {
            heldTargets.add(ev.lineId);
            if (ev.lineId.startsWith('att:')) {
              const parts = ev.lineId.split(':');
              const ownerSheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, parts[1]) : null;
              const attId = parts.slice(2).join(':');
              const att = Array.isArray(ownerSheet?.attachments)
                ? ownerSheet.attachments.find(a => a && (a.id === attId || a.name === attId))
                : null;
              if (att) {
                att._activeAnimation = ev.animation;
                att._holdFirstFrame = true;
                att._revertToIdle = false;
                att._startedAt = 0;
              }
            } else {
              GameState.linePoses[ev.lineId] = {
                pose: -1,
                timer: Infinity,
                revertToIdle: false,
                isHoldFirstFrame: true,
                animation: ev.animation,
                frameIndex: 0
              };
            }
          }
        }
        GameState.judgementPopup = null;
        GameState.splashes = [];
        GameState.lastBeat = -1;
        GameState._loggedStartZoom = false;
        const stageZoom = Number(song && song.customStage && song.customStage.cameraZoom);
        const legacyZoom = (typeof getStageCameraZoom === 'function') ? Number(getStageCameraZoom(song)) : 1;
        const rawStartZoom = (Number.isFinite(stageZoom) && stageZoom > 0)
          ? stageZoom
          : (Number.isFinite(legacyZoom) && legacyZoom > 0 ? legacyZoom : 1);
        const finiteStartZoom = Number.isFinite(rawStartZoom) && rawStartZoom > 0 ? rawStartZoom : 1;
        const clampedStartZoom = typeof clampStageCameraZoom === 'function' ? clampStageCameraZoom(finiteStartZoom) : finiteStartZoom;
        GameState.cameraZoom = (song && song.customStage && Number(song.customStage.cameraZoom) > 0)
          ? clampedStartZoom
          : finiteStartZoom;
        if (song && (!song.customStage || !Array.isArray(song.customStage.items))) {
          song.customStage = createDefaultStageData(song);
        }
        if (typeof ensureStageCameraPositions === 'function' && song) {
          ensureStageCameraPositions(song);
        }
        const hasCustomStartCam = Boolean(
          song?.initialCamPos &&
          song.initialCamPos.enabled &&
          Number.isFinite(Number(song.initialCamPos.x)) &&
          Number.isFinite(Number(song.initialCamPos.y))
        );
        const introStartMs = -Math.max(0, Number(song?.introDuration) || 0) * 1000;
        const initialFocusEv = Array.isArray(song?.events)
          ? song.events.find(ev =>
              ev &&
              (ev.type === 'character-focus' || ev.type === 'camera-movement') &&
              ev.allowCameraMovement !== false &&
              (Math.abs(Number(ev.time) || 0) <= 50 || Math.abs((Number(ev.time) || 0) - introStartMs) <= 50)
            )
          : null;

        const isV2Cam = !isLegacyCameraSystem(song);
        const initEvOffX = initialFocusEv && Number.isFinite(Number(initialFocusEv.camOffsetX)) ? Number(initialFocusEv.camOffsetX) : 0;
        const initEvOffY = initialFocusEv && Number.isFinite(Number(initialFocusEv.camOffsetY)) ? Number(initialFocusEv.camOffsetY) : 0;
        const initTargetId = initialFocusEv?.lineId
          ? (isV2Cam && initialFocusEv.lineId === 'center' ? 'opponent' : initialFocusEv.lineId)
          : 'opponent';

        GameState.focusedCharacterId = isV2Cam && (!hasCustomStartCam || initialFocusEv) ? initTargetId : null;
        GameState.focusedCamOffset = { x: initEvOffX, y: initEvOffY };

        let resolvedInitFocus = null;
        if (initialFocusEv) {
          if (isV2Cam) {
            const pt = getCharacterCameraFocusPoint(song, initTargetId);
            resolvedInitFocus = { x: pt.x + initEvOffX, y: pt.y + initEvOffY };
          } else {
            const lines = typeof getSongStrumLines === 'function' ? getSongStrumLines(song) : [];
            const targetLine = lines.find(l => l.id === initialFocusEv.lineId);
            const camPositions = song?.customStage?.cameraPositions || {};
            let targetKey = 'center';
            if (initialFocusEv.lineId === 'player' || targetLine?.attachment === 'player') targetKey = 'player';
            else if (initialFocusEv.lineId === 'opponent' || targetLine?.attachment === 'opponent') targetKey = 'opponent';
            const pos = camPositions[initialFocusEv.lineId] || camPositions[targetKey] || camPositions.center;
            if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
              resolvedInitFocus = { x: Number(pos.x) + initEvOffX, y: Number(pos.y) + initEvOffY };
            }
          }
        }

        const v2StartFocus = isV2Cam ? getCharacterCameraFocusPoint(song, 'opponent') : null;
        const startCam = resolvedInitFocus
          || (hasCustomStartCam ? { x: Number(song.initialCamPos.x), y: Number(song.initialCamPos.y) } : null)
          || v2StartFocus
          || song?.customStage?.cameraPositions?.center
          || song?.customStage?.cameraPositions?.opponent
          || song?.customStage?.cameraPositions?.player;
        GameState.camX = Number.isFinite(Number(startCam?.x)) ? Number(startCam.x) : 640;
        GameState.camY = Number.isFinite(Number(startCam?.y)) ? Number(startCam.y) : 360;
        GameState.targetCamX = GameState.camX;
        GameState.targetCamY = GameState.camY;
        GameState.camSpeedMult = 1;
        GameState.screenShake = 0;
        if (typeof SawAttackController !== 'undefined') {
          SawAttackController.clear();
          SawAttackController.refreshLayout(song);
          // =====================================================================
          // TEMP SAW OFFSET PREVIEW - DELETE THESE LINES WHEN DONE TUNING OFFSETS
          // Spawns a looping preview warning + saw at song start so you can check X/Y
          // =====================================================================
          // SawAttackController.spawnWarning('alert-1-attack', 999999);
          // SawAttackController.spawnSaw('attack', 999999, false);
          // =====================================================================
          // END TEMP SAW OFFSET PREVIEW
          // =====================================================================
        }
        EventVideoController.stop();
        EventSoundController.stopAll();
        StageBlackoutController.reset(Boolean(song && song.startBlackout));
        if (typeof PixelateToBlackController !== 'undefined') PixelateToBlackController.reset();
        CinematicBlackBarsController.reset(Boolean(song && song.startBlackBars));
        if (typeof StageCoverSlideController !== 'undefined') StageCoverSlideController.reset();
        if (typeof NotesBurstEventController !== 'undefined') NotesBurstEventController.reset();
        if (typeof ObliteratedErectWarningOverlay !== 'undefined') ObliteratedErectWarningOverlay.reset(song);
        if (typeof SpookyLightningController !== 'undefined') SpookyLightningController.reset(song);
        CameraFlashController.reset();
        if (typeof CameraController !== 'undefined') {
          CameraController.reset(song);
          const resolvedStageZoom = typeof getStageCameraZoom === 'function'
            ? Number(getStageCameraZoom(song))
            : Number(song?.customStage?.cameraZoom ?? song?.customStage?.defaultZoom);
          if (Number.isFinite(resolvedStageZoom) && resolvedStageZoom > 0) {
            CameraController.defaultZoom = resolvedStageZoom;
            CameraController.zoom = resolvedStageZoom;
            CameraController.targetZoom = resolvedStageZoom;
            GameState.cameraZoom = resolvedStageZoom;
            GameState.camZoom = resolvedStageZoom;
            GameState.targetCamZoom = resolvedStageZoom;
          }
          CameraController.x = GameState.camX;
          CameraController.y = GameState.camY;
          CameraController.targetX = GameState.camX;
          CameraController.targetY = GameState.camY;
          CameraController.isCenterFocus = false;
        }
        StageSubtitleController.reset();
        StageElementTweenController.reset();
        StageShaderTweenController.reset();
        GameState.runtimeIconOverrides = {};
        if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(song);
        if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
        if (typeof StageElementTweenController.captureInitialStates === 'function') {
          StageElementTweenController.captureInitialStates(song);
        }
        if (typeof StageVideoController !== 'undefined') StageVideoController.resetForSong(song);
        if (Array.isArray(song?.customStage?.items)) {
          const resetTime = performance.now() / 1000;
          song.customStage.items.forEach(item => {
            if (item && item.type === 'spritesheet') {
              item._startedAt = resetTime;
              delete item._prevAnimation;
              delete item._resetAnimOnEnd;
              if (item.looping === undefined) item.looping = true;
            }
          });
        }

        if (introOffsetMs === 0) {
          processChartEventsUpTo(song, 0, performance.now() / 1000);
        }
        requestAnimationFrame(gameLoop);
        try {
          await playGameplayCountdown(song);
        } catch (error) {
          console.error('Could not play gameplay countdown:', error);
          showToast('Countdown audio unavailable; starting song without it.', '#ffe600');
        }

        if (AppState.screen !== 'game') return;
        GameState.running = true;
        console.log('[PrePlayCheck]', {
          songId: song?.id,
          mediaType: song?.mediaType,
          audioUrl: song?.audioUrl,
          audioTracks: song?.audioTracks,
          sameRef: song === AppState.activeSong
        });
        if (!MediaController.play(0)) {
          GameState.running = false;
          switchScreen('menu');
          return;
        }
        console.log('[PostPlayCheck]', {
          mode: MediaController.mode,
          audioSrc: audioEl?.src,
          audioPaused: audioEl?.paused,
          audioReadyState: audioEl?.readyState,
          audioError: audioEl?.error
        });
        startGameplayVisualizer(song);
      } finally {
        GameState.starting = false;
      }
    }

    function pauseGameplay() {
      if (!GameState.running || GameState.paused) return;
      GameState.paused = true;
      GameState.pausedAtSec = performance.now() / 1000;
      MediaController.pause();
      if (typeof SawAttackController !== 'undefined' && typeof SawAttackController.pause === 'function') {
        SawAttackController.pause();
      }
      if (typeof SpookyLightningController !== 'undefined') SpookyLightningController.pauseSounds();
      if (typeof EventSoundController !== 'undefined') {
        if (typeof EventSoundController.pauseAll === 'function') {
          EventSoundController.pauseAll();
        } else {
          EventSoundController._pausedElements = [];
          Object.values(EventSoundController).forEach(collection => {
            const items = collection instanceof Set || Array.isArray(collection)
              ? Array.from(collection)
              : collection instanceof Map
                ? Array.from(collection.values())
                : [];
            items.forEach(entry => {
              const el = entry?.audio || entry?.element || entry;
              if (el && typeof el.pause === 'function' && !el.paused && !el.ended) {
                try {
                  el.pause();
                  EventSoundController._pausedElements.push(el);
                } catch (_) {}
              }
            });
          });
        }
      }
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.pauseAll === 'function') {
        EventVideoController.pauseAll();
      }
      resetGameplayVisualizerBars();
      document.getElementById('pause-song-info').textContent =
        `${AppState.activeSong.title} • ${AppState.activeSong.bpm} BPM`;
      document.getElementById('modal-pause').classList.remove('hidden');
      document.getElementById('modal-pause').classList.add('flex');
    }

    function resumeGameplay() {
      if (!GameState.paused) return;
      const pauseDurationSec = GameState.pausedAtSec > 0
        ? Math.max(0, performance.now() / 1000 - GameState.pausedAtSec)
        : 0;
      GameState.pausedAtSec = 0;
      if (pauseDurationSec > 0 && GameState.linePoses) {
        Object.values(GameState.linePoses).forEach(pose => {
          if (pose && Number.isFinite(pose.startedAt)) {
            pose.startedAt += pauseDurationSec;
          }
        });
      }
      GameState.paused = false;
      document.getElementById('modal-pause').classList.add('hidden');
      document.getElementById('modal-pause').classList.remove('flex');
      MediaController.resume();
      if (typeof SawAttackController !== 'undefined' && typeof SawAttackController.resume === 'function') {
        SawAttackController.resume();
      }
      if (typeof SpookyLightningController !== 'undefined') SpookyLightningController.resumeSounds();
      if (typeof EventSoundController !== 'undefined') {
        if (typeof EventSoundController.resumeAll === 'function') {
          EventSoundController.resumeAll();
        } else if (Array.isArray(EventSoundController._pausedElements)) {
          EventSoundController._pausedElements.forEach(el => {
            try { el.play().catch(() => {}); } catch (_) {}
          });
          EventSoundController._pausedElements = [];
        }
      }
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.resumeAll === 'function') {
        EventVideoController.resumeAll();
      }
      requestAnimationFrame(gameLoop);
    }

    function getRunAccuracy(hits) {
      const total = hits.sick + hits.good + hits.bad + hits.miss;
      if (!total) return null;
      if (AppState.options.accuracySystem === 'weighted') {
        return (hits.sick + hits.good * 0.75 + hits.bad * 0.4) * 100 / total;
      }
      return Math.max(0, (hits.sick + hits.good - hits.miss) * 100 / total);
    }

    function getRunRank(hits) {
      const accuracy = getRunAccuracy(hits);
      if (accuracy === null) return null;
      if (accuracy === 100) return hits.good === 0 ? 'perfectGold' : 'perfect';
      if (accuracy >= 90) return 'excellent';
      if (accuracy >= 80) return 'great';
      if (accuracy >= 60) return 'good';
      return 'loss';
    }

    function formatRunAccuracy(accuracy) {
      if (accuracy === null) return AppState.options.accuracySystem === 'weighted' ? '100%' : '—';
      const percent = AppState.options.accuracySystem === 'weighted' ? Math.round(accuracy) : Math.floor(accuracy);
      return `${percent}%`;
    }

    function finishGameplay(isGameOver = false) {
      GameState.running = false;
      GameState.endingFadeStarted = false;
      GameState.endingElapsedSec = 0;
      [
        document.getElementById('hud'),
        document.getElementById('strumline-container'),
        document.getElementById('player-strumline'),
        document.getElementById('opponent-strumline'),
        document.getElementById('btn-game-pause'),
        document.getElementById('btn-game-editor')
      ].filter(Boolean).forEach(el => {
        el.style.transition = '';
        el.style.opacity = '1';
        el.style.pointerEvents = '';
      });
      stopGameplayVisualizer();
      MediaController.stopAll();
      EventVideoController.stop();
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }
      const judged = GameState.hits.sick + GameState.hits.good + GameState.hits.bad + GameState.hits.miss;
      const playerNotes = GameState.notes.filter(note => isPlayerNote(note, AppState.activeSong)).length;
      const hits = {
        ...GameState.hits,
        miss: GameState.hits.miss + (isGameOver ? 0 : Math.max(0, playerNotes - judged))
      };
      const accuracy = getRunAccuracy(hits);
      const rank = isGameOver ? 'loss' : getRunRank(hits);
      if (!isGameOver && AppState.activeSong && !AppState.options.botplay) saveHighScore(AppState.activeSong, GameState.score, rank);
      if (!isGameOver && AppState.activeSong && AppState.activeSong.isGithub) {
        markGithubSongCompleted(AppState.activeSong);
      }

      const banner = document.getElementById('results-banner');
      banner.textContent = isGameOver ? 'BLUEBALLED! (GAME OVER)' : 'STAGE CLEAR!';
      banner.style.color = isGameOver ? '#ff3355' : '#26ff6b';

      document.getElementById('results-song-name').textContent =
        `${AppState.activeSong.title} (${AppState.activeSong.bpm} BPM)`;
      document.getElementById('res-sick').textContent = GameState.hits.sick;
      document.getElementById('res-good').textContent = GameState.hits.good;
      document.getElementById('res-bad').textContent = GameState.hits.bad;
      document.getElementById('res-miss').textContent = hits.miss;
      document.getElementById('res-score').textContent = GameState.score.toLocaleString();
      document.getElementById('res-acc').textContent = formatRunAccuracy(accuracy);
      const rankStyle = RANK_STYLES[rank];
      const rankEl = document.getElementById('res-rank');
      rankEl.textContent = rankStyle ? rankStyle[0] : '—';
      rankEl.className = `font-display text-4xl fnf-stroke ${rankStyle ? rankStyle[2] : 'text-slate-400'}`;
      document.getElementById('res-rank-name').textContent = rankStyle ? rankStyle[1] : 'No notes judged';

      document.getElementById('modal-results').classList.remove('hidden');
      document.getElementById('modal-results').classList.add('flex');
    }

    function setMissPose(lane, lineId, duration, forceAlt = false) {
      const existing = GameState.linePoses?.[lineId] || GameState.linePoses?.player;
      if (existing?.isSawAnim && existing.timer > 0) return;
      GameState.bfPose = 4;
      GameState.bfPoseTimer = duration;
      const isAlt = Boolean(forceAlt || (GameState.lineAltIdle && GameState.lineAltIdle[lineId]));
      GameState.linePoses[lineId] = {
        pose: 4,
        missLane: lane,
        alt: isAlt,
        timer: duration,
        startedAt: performance.now() / 1000
      };
    }

    function getCharacterSingTimeSec(song, lineId, sustainMs = 0, playbackRate = 1) {
      const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
      const sheet = (song && typeof getCharacterSpriteSheet === 'function')
        ? getCharacterSpriteSheet(song, lineId)
        : null;
      const stepSec = ((60 / (song?.bpm || 120)) * 0.25) / rate; // 1 step = 1/4 beat
      const rawSteps = sheet ? Number(sheet.singTime) : NaN;
      const singSteps = Number.isFinite(rawSteps) && rawSteps > 0 ? rawSteps : 8;
      const singTimeSec = stepSec * singSteps;
      const sustainSec = (Math.max(0, Number(sustainMs) || 0) / 1000) / rate + 0.12;
      return Math.max(0.22, singTimeSec, sustainSec);
    }

    function triggerPlayerNoteHit(target, lane, timingDiffMs, playbackRate, isBot = false) {
      const simultaneousTargets = GameState.notes.filter(note =>
        isPlayerNote(note, AppState.activeSong) && !note.hit && !note.missed &&
        note.lane === lane && Math.abs(note.time - target.time) < 1);
      simultaneousTargets.forEach(note => {
        note.hit = true;
        if (note.sustain > 0) note.holding = true;
      });
      const animatingTargets = simultaneousTargets.filter(note => {
        if (note.type === 'no-animation') return false;
        const line = getNoteStrumLine(note, AppState.activeSong);
        const lineId = line ? line.id : 'player';
        const curPose = GameState.linePoses?.[lineId] || GameState.linePoses?.player;
        if (curPose?.isSawAnim && curPose.timer > 0) return false;
        return true;
      });
      const maxAnimatingSustain = animatingTargets.reduce((max, note) => Math.max(max, note.sustain || 0), 0);
      const hitStrumLine = getNoteStrumLine(target, AppState.activeSong);
      const hitLineId = hitStrumLine ? hitStrumLine.id : 'player';
      const animatedLines = dispatchNoteAnimations(
        animatingTargets, AppState.activeSong, lane,
        getCharacterSingTimeSec(AppState.activeSong, hitLineId, maxAnimatingSustain, playbackRate),
        GameState.linePoses
      );
      MediaController.setStrumLineAudioMuted(hitLineId, false);

      if (AppState.options.hitsounds) SoundEngine.playMenuSFX('hit');
      if (AppState.activeSong.mediaType === 'synth') {
        SoundEngine.playVocalNote(lane, true, (target.sustain || 120) / 1000 / playbackRate);
      }
      const hitNowSec = performance.now() / 1000;
      animatingTargets.forEach(note => {
        const hitLine = getNoteStrumLine(note, AppState.activeSong);
        const targetId = hitLine ? hitLine.id : 'player';
        if (GameState.linePoses[targetId]?.isSawAnim) return;

        // Check for any simultaneous chord note on this same strumline with a longer sustain (including across slightly staggered key presses)
        const chordPeers = GameState.notes.filter(other =>
          other && other.type !== 'no-animation' && !other.missed &&
          Math.abs(other.time - note.time) <= 25 &&
          ((getNoteStrumLine(other, AppState.activeSong)?.id || 'player') === targetId)
        );
        const winningNote = chordPeers.reduce(
          (best, other) => ((Number(other.sustain) || 0) > (Number(best.sustain) || 0) ? other : best),
          note
        );
        const winningLane = winningNote.lane;
        const poseDuration = getCharacterSingTimeSec(AppState.activeSong, targetId, winningNote.sustain || 0, playbackRate);
        const noteSuffix = (typeof winningNote.type === 'string' && winningNote.type.startsWith('suffix:'))
          ? winningNote.type.slice('suffix:'.length)
          : '';
        const existingPose = GameState.linePoses[targetId];
        const keepExistingTime = Boolean(
          existingPose &&
          !existingPose.animation &&
          existingPose.pose === winningLane &&
          Math.abs((existingPose.startedAt || 0) - hitNowSec) < 0.05
        );
        GameState.linePoses[targetId] = {
          pose: winningLane,
          alt: winningNote.type === 'alt-animation',
          ...(noteSuffix ? { suffix: noteSuffix } : {}),
          timer: poseDuration,
          startedAt: keepExistingTime ? existingPose.startedAt : hitNowSec
        };
        if (isMainStrumLine(hitLine, 'player')) {
          GameState.bfPose = winningLane;
          GameState.bfPoseTimer = poseDuration;
          GameState.linePoses.player = { ...GameState.linePoses[targetId] };
        }
      });
      const mainPlayerAnimNote = animatingTargets.find(note =>
        isMainStrumLine(getSongStrumLines(AppState.activeSong)[getChartStrumLineIndex(note, AppState.activeSong)], 'player')
      );
      if (mainPlayerAnimNote && !GameState.linePoses.player?.isSawAnim) {
        const playerPoseDuration = getCharacterSingTimeSec(AppState.activeSong, 'player', maxAnimatingSustain, playbackRate);
        GameState.bfPose = lane;
        GameState.bfPoseTimer = playerPoseDuration;
        const mainPlayerSuffix = (typeof mainPlayerAnimNote.type === 'string' && mainPlayerAnimNote.type.startsWith('suffix:'))
          ? mainPlayerAnimNote.type.slice('suffix:'.length)
          : '';
        GameState.linePoses.player = {
          pose: lane,
          alt: mainPlayerAnimNote.type === 'alt-animation',
          ...(mainPlayerSuffix ? { suffix: mainPlayerSuffix } : {}),
          timer: playerPoseDuration,
          startedAt: hitNowSec
        };
      }
      if (animatedLines.has('opponent')) {
        const oppPoseDuration = getCharacterSingTimeSec(AppState.activeSong, 'opponent', maxAnimatingSustain, playbackRate);
        GameState.cpuPose = lane;
        GameState.cpuPoseTimer = oppPoseDuration;
        GameState.linePoses.opponent = {
          pose: lane,
          alt: Boolean(GameState.linePoses.opponent && GameState.linePoses.opponent.alt),
          timer: oppPoseDuration,
          startedAt: hitNowSec
        };
      }

            const confirmSec = target.sustain > 0
        ? Math.max(0.16, (target.sustain / 1000) / playbackRate)
        : 0.16;
      if (!Array.isArray(GameState.playerConfirmTimers)) {
        GameState.playerConfirmTimers = new Array(4).fill(0);
      }
      GameState.playerConfirmTimers[lane] = Math.max(GameState.playerConfirmTimers[lane] || 0, confirmSec);

      if (isBot) {
        if (!Array.isArray(GameState.botReceptorsFlash)) {
          GameState.botReceptorsFlash = new Array(4).fill(0);
        }
        GameState.botReceptorsFlash[lane] = Math.max(GameState.botReceptorsFlash[lane] || 0, confirmSec);
      }


      GameState.combo++;
      if (GameState.combo > GameState.maxCombo) GameState.maxCombo = GameState.combo;
      if (typeof GfComboState !== 'undefined') {
        GfComboState.onComboHit(GameState.combo, AppState.activeSong, GameState.linePoses);
      }

      let label = 'SICK!';
      let color = '#00f0ff';
      let pts = 350;
      let hpGain = 2.8;

      if (timingDiffMs <= 55) {
        GameState.hits.sick++;
        if (!AppState.options.disableSplashes) {
          GameState.splashes.push({
            lane,
            timer: 0.28,
            duration: 0.28,
            variant: Math.random() < 0.5 ? 0 : 1,
            rotation: (Math.random() - 0.5) * 0.45
          });
        }
      } else if (timingDiffMs <= 105) {
        label = 'GOOD!';
        color = '#26ff6b';
        pts = 200;
        hpGain = 1.6;
        GameState.hits.good++;
      } else {
        label = 'BAD';
        color = '#ffe600';
        pts = 100;
        hpGain = 0.4;
        GameState.hits.bad++;
      }

      GameState.score += pts;
      GameState.health = Math.min(100, GameState.health + hpGain);
      GameState.judgementPopup = {
        text: label,
        color,
        timer: 0.55,
        combo: GameState.combo
      };
    }

    // Player Input Handling for 4 Lanes
    function handleLanePress(lane) {
      if (AppState.options.botplay) return;
      if (AppState.screen !== 'game' || !GameState.running || GameState.paused) return;
      GameState.receptorsPressed[lane] = true;

      const playbackRate = MediaController.playbackRate;
      const songTimeMs = MediaController.getCurrentTimeSec() * 1000 - AppState.options.offsetMs * playbackRate;
      // Hit windows in ms
      const MAX_WINDOW = 165;

      // Find closest unhit player note in this lane
      let target = null;
      let minDiff = Infinity;
      for (const n of GameState.notes) {
        if (isPlayerNote(n, AppState.activeSong) && !n.hit && !n.missed && n.lane === lane) {
          const diff = Math.abs(n.time - songTimeMs) / playbackRate;
          if (diff <= MAX_WINDOW && diff < minDiff) {
            minDiff = diff;
            target = n;
          }
        }
      }

      if (target) {
        triggerPlayerNoteHit(target, lane, minDiff, playbackRate, false);
      } else if (!AppState.options.ghostTap) {
        // Ghost tap penalty if disabled
        if (typeof GfComboState !== 'undefined') {
          GfComboState.onComboBreak(GameState.combo, AppState.activeSong, GameState.linePoses);
        }
        GameState.combo = 0;
        GameState.health = Math.max(0, GameState.health - 3.5);
        GameState.score = Math.max(0, GameState.score - 50);
        const playerLines = getSongStrumLines(AppState.activeSong).filter(l => isPlayerStrumLine(l));
        if (playerLines.length) {
          playerLines.forEach(l => setMissPose(lane, l.id, 0.35));
        } else {
          setMissPose(lane, 'player', 0.35);
        }
        SoundEngine.playMenuSFX('miss');
      }
    }

    function handleLaneRelease(lane) {
      GameState.receptorsPressed[lane] = false;
      for (const n of GameState.notes) {
        if (isPlayerNote(n, AppState.activeSong) && n.lane === lane && n.holding) {
          n.holding = false;
        }
      }
    }

    function transitionPoseToEndOrIdle(song, lineId, pose, nowSec) {
      if (!pose || pose._playingEndAnim || pose.revertToIdle === false) return false;
      const sheet = typeof getCharacterSpriteSheet === 'function' ? getCharacterSpriteSheet(song, lineId) : null;
      if (!sheet || typeof findEndAnimationName !== 'function') return false;

      const currentAnimName = pose.animation || (typeof getSpriteAnimationName === 'function'
        ? getSpriteAnimationName(sheet, pose.pose ?? -1, Boolean(pose.alt), pose.missLane ?? null, null, pose.suffix || '')
        : '');
      const endAnimName = findEndAnimationName(sheet, currentAnimName);
      if (!endAnimName) return false;

      const activeSheet = typeof resolveAnimationSourceSheet === 'function'
        ? resolveAnimationSourceSheet(sheet, endAnimName)
        : sheet;
      const frames = activeSheet?.animations?.[endAnimName];
      if (!Array.isArray(frames) || !frames.length) return false;

      const settings = (sheet.animationSettings && sheet.animationSettings[endAnimName]) ||
        (activeSheet.animationSettings && activeSheet.animationSettings[endAnimName]);
      const fps = Number.isFinite(settings?.fps) && settings.fps > 0
        ? settings.fps
        : (Number.isFinite(activeSheet.frameRate) ? Math.max(1, activeSheet.frameRate) : 24);
      const endDurSec = Math.max(0.05, frames.length / fps);

      GameState.linePoses[lineId] = {
        pose: -1,
        animation: endAnimName,
        revertToIdle: true,
        _playingEndAnim: true,
        timer: endDurSec,
        endTimeSec: endDurSec,
        startedAt: nowSec
      };
      return true;
    }

    const MirrorRepeatLensPass = (() => {
      let state = null;
      const srcCanvas = document.createElement('canvas');
      const srcCtx = srcCanvas.getContext('2d');

      function init() {
        if (state !== null) return state;
        try {
          const canvas = document.createElement('canvas');
          const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true }) ||
                     canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true });
          if (!gl) { state = false; return false; }

          const vsSrc = `
            attribute vec2 a_pos;
            varying vec2 v_uv;
            void main() {
              v_uv = a_pos * 0.5 + 0.5;
              gl_Position = vec4(a_pos, 0.0, 1.0);
            }
          `;

          // P-Slice / Flixel mirrorRepeat.frag: radial pinch/barrel warp + angle rotation + mirrored edge tiling
          const fsSrc = `
            precision mediump float;
            varying vec2 v_uv;
            uniform sampler2D u_tex;
            uniform float u_zoom;
            uniform float u_angleRad;
            uniform float u_aspect;

            vec2 mirrorUV(vec2 uv) {
              vec2 m = mod(uv, 2.0);
              return mix(m, 2.0 - m, step(1.0, m));
            }

            void main() {
              vec2 uv = v_uv - 0.5;
              uv.x *= u_aspect;

              // Rotate around screen center
              float cs = cos(u_angleRad);
              float sn = sin(u_angleRad);
              uv = mat2(cs, -sn, sn, cs) * uv;

              // Radial barrel/pinch lens warp matching P-Slice mirrorRepeat
              float r2 = dot(uv, uv);
              float warp = mix(1.0, 1.0 + (u_zoom - 1.0) * (1.25 - r2 * 1.15), 1.0);
              uv *= max(0.05, warp);

              uv.x /= u_aspect;
              uv += 0.5;

              vec2 tiled = mirrorUV(uv);
              gl_FragColor = texture2D(u_tex, tiled);
            }
          `;

          const compile = (type, src) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
          };
          const vs = compile(gl.VERTEX_SHADER, vsSrc);
          const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
          if (!vs || !fs) { state = false; return false; }

          const prog = gl.createProgram();
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { state = false; return false; }

          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

          state = {
            canvas,
            gl,
            prog,
            buf,
            tex,
            aPos: gl.getAttribLocation(prog, 'a_pos'),
            uTex: gl.getUniformLocation(prog, 'u_tex'),
            uZoom: gl.getUniformLocation(prog, 'u_zoom'),
            uAngle: gl.getUniformLocation(prog, 'u_angleRad'),
            uAspect: gl.getUniformLocation(prog, 'u_aspect')
          };
          return state;
        } catch (_) {
          state = false;
          return false;
        }
      }

      return {
        isActive() {
          if (typeof AppState !== 'undefined' && AppState?.options?.shadersEnabled === false) return false;
          if (typeof CameraController === 'undefined') return false;
          const z = Number(CameraController.mirrorZoom) || 1;
          const a = Number(CameraController.mirrorAngle) || 0;
          return Math.abs(z - 1) > 0.001 || Math.abs(a) > 0.01;
        },

        applyToRegion(ctx, viewX, viewY, viewW, viewH, zoom, angleDeg) {
          const glState = init();
          if (!glState || viewW <= 0 || viewH <= 0) return;

          if (srcCanvas.width !== viewW || srcCanvas.height !== viewH) {
            srcCanvas.width = viewW;
            srcCanvas.height = viewH;
          }
          srcCtx.fillStyle = '#000000';
          srcCtx.fillRect(0, 0, viewW, viewH);
          srcCtx.drawImage(ctx.canvas, viewX, viewY, viewW, viewH, 0, 0, viewW, viewH);

          const { canvas: glCanvas, gl, prog, buf, tex, aPos, uTex, uZoom, uAngle, uAspect } = glState;
          if (glCanvas.width !== viewW || glCanvas.height !== viewH) {
            glCanvas.width = viewW;
            glCanvas.height = viewH;
          }

          gl.viewport(0, 0, viewW, viewH);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(prog);

          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);

          gl.uniform1i(uTex, 0);
          gl.uniform1f(uZoom, zoom);
          gl.uniform1f(uAngle, (angleDeg * Math.PI) / 180);
          gl.uniform1f(uAspect, viewW / Math.max(1, viewH));

          gl.drawArrays(gl.TRIANGLES, 0, 6);

          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(viewX, viewY, viewW, viewH);
          ctx.drawImage(glCanvas, 0, 0, viewW, viewH, viewX, viewY, viewW, viewH);
          ctx.restore();
        }
      };
    })();

    // Main Gameplay Render & Update Loop
    let lastGameFrameTime = performance.now();
    let lastBeatForZoom = -1;
    function gameLoop(now) {
      const countdownMode = GameState.starting && !GameState.running;
      if ((!GameState.running && !countdownMode) || GameState.paused || AppState.screen !== 'game') return;

      const dt = GameState.paused ? 0 : Math.min(0.05, (now - lastGameFrameTime) / 1000);
      lastGameFrameTime = now;

      const canvas = document.getElementById('game-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      // Compute 16:9 (1280x720) letterboxed/pillarboxed viewport so gameplay never stretches or squeezes
      const TARGET_ASPECT = 16 / 9;
      const screenAspect = canvas.width / Math.max(1, canvas.height);
      let viewW = canvas.width;
      let viewH = canvas.height;
      let viewX = 0;
      let viewY = 0;

      if (screenAspect > TARGET_ASPECT) {
        // Screen is wider than 16:9 -> add pillarbox bars on left & right
        viewW = Math.round(canvas.height * TARGET_ASPECT);
        viewX = Math.floor((canvas.width - viewW) / 2);
      } else if (screenAspect < TARGET_ASPECT) {
        // Screen is taller/narrower than 16:9 -> add letterbox bars on top & bottom
        viewH = Math.round(canvas.width / TARGET_ASPECT);
        viewY = Math.floor((canvas.height - viewH) / 2);
      }

      const song = AppState.activeSong;
      const playbackRate = MediaController.playbackRate;
      const durationSec = MediaController.getDurationSec();
      const rawSongTimeSec = countdownMode
        ? (GameState.countdownTotalMs > 0
            ? Math.min(0, ((now - GameState.countdownStartMs) - GameState.countdownTotalMs) / 1000)
            : -999)
        : MediaController.getCurrentTimeSec();
      const endingDurationSec = Math.max(0, Number(song?.endingDuration) || 0);
      const audioEnded = !countdownMode && durationSec > 0 && rawSongTimeSec >= durationSec;
      if (audioEnded) {
        GameState.endingElapsedSec = (GameState.endingElapsedSec || 0) + dt * playbackRate;
      } else {
        GameState.endingElapsedSec = 0;
      }
      const songTimeSec = audioEnded
        ? durationSec + (GameState.endingElapsedSec || 0)
        : rawSongTimeSec;
      GameState.songTimeSec = songTimeSec;
      const songTimeMs = songTimeSec * 1000 - AppState.options.offsetMs * playbackRate;

            if (!countdownMode) {
        processChartEventsUpTo(song, songTimeMs, now / 1000);
        updateGameplayVisualizer(now);

        updateGameplayVisualizer(now);

        // Check End of Song or Game Over
        if (GameState.health <= 0) {
          finishGameplay(true);
          return;
        }
        if (GameState.introRemainingSec <= 0 && !GameState.endingFadeStarted && (GameState.hudAlpha ?? 1) < 1) {
          GameState.hudAlpha = Math.min(1, (GameState.hudAlpha ?? 0) + (countdownMode ? 1 / 60 : dt) / 0.45);
        }
        if (endingDurationSec > 0 && songTimeSec >= durationSec) {
          if (!GameState.endingFadeStarted) {
            GameState.endingFadeStarted = true;
            [
              document.getElementById('hud'),
              document.getElementById('strumline-container'),
              document.getElementById('player-strumline'),
              document.getElementById('opponent-strumline'),
              document.getElementById('btn-game-pause'),
              document.getElementById('btn-game-editor')
            ].filter(Boolean).forEach(el => {
              el.style.transition = 'opacity 400ms ease';
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
            });
          }
          GameState.hudAlpha = Math.max(0, (GameState.hudAlpha ?? 1) - dt / 0.4);
        }
        if (songTimeSec >= durationSec + endingDurationSec + 0.6 * playbackRate) {
          finishGameplay(false);
          return;
        }

        // Beat Pulse & Camera Zoom
        const stageZoom = Number(song && song.customStage && song.customStage.cameraZoom);
        const legacyZoom = (typeof getStageCameraZoom === 'function') ? Number(getStageCameraZoom(song)) : 1;
        const rawBaseZoom = (Number.isFinite(stageZoom) && stageZoom > 0)
          ? stageZoom
          : (Number.isFinite(legacyZoom) && legacyZoom > 0 ? legacyZoom : 1);
        const finiteBaseZoom = Number.isFinite(rawBaseZoom) && rawBaseZoom > 0 ? rawBaseZoom : 1;
        const clampedBaseZoom = typeof clampStageCameraZoom === 'function' ? clampStageCameraZoom(finiteBaseZoom) : finiteBaseZoom;
        const baseCameraZoom = (song && song.customStage && Number(song.customStage.cameraZoom) > 0)
          ? clampedBaseZoom
          : finiteBaseZoom;
        const inEnding = endingDurationSec > 0 && songTimeSec >= durationSec;
        const beat = Math.floor(songTimeSec / (60 / song.bpm));
        if (!inEnding && !audioEnded && beat !== GameState.lastBeat && beat >= 0) {
          GameState.lastBeat = beat;
          GameState.danceBeat = beat;
          GameState.danceBeatStartedAt = performance.now() / 1000;
          // Camera beat bop handled against targetBaseZoom below
        }
        if (!inEnding && !audioEnded && typeof SpookyLightningController !== 'undefined') {
          SpookyLightningController.update(beat, dt, song);
        }
        const targetBaseZoom = (typeof CameraController !== 'undefined' && Number.isFinite(CameraController.zoom) && CameraController.zoom > 0)
          ? CameraController.zoom
          : baseCameraZoom;
        const isZoomTweening = typeof CameraController !== 'undefined' &&
          Array.isArray(CameraController.tweens) &&
          CameraController.tweens.some(tw => tw.prop === 'zoom');

        if (isZoomTweening) {
          lastBeatForZoom = beat;
          GameState.cameraZoom = targetBaseZoom;
        } else {
          if (!inEnding && !audioEnded && beat !== lastBeatForZoom && beat >= 0) {
            lastBeatForZoom = beat;
            if (beat % 4 === 0) {
              GameState.cameraZoom = targetBaseZoom * 1.015;
            } else {
              GameState.cameraZoom = targetBaseZoom * 1.005;
            }
          }
          const zoomLerpAlpha = 1 - Math.exp(-10 * dt);
          GameState.cameraZoom += (targetBaseZoom - GameState.cameraZoom) * zoomLerpAlpha;
        }

        // Pose Timers
        if (GameState.bfPoseTimer > 0) {
          GameState.bfPoseTimer -= dt;
          if (GameState.bfPoseTimer <= 0) {
            GameState.bfPose = -1;
          }
        }
        if (GameState.cpuPoseTimer > 0) {
          GameState.cpuPoseTimer -= dt;
          if (GameState.cpuPoseTimer <= 0) {
            GameState.cpuPose = -1;
          }
        }
        const poseNowSec = performance.now() / 1000;
        Object.keys(GameState.linePoses).forEach(id => {
          const pose = GameState.linePoses[id];
          if (pose.revertToIdle === false) return;
          pose.timer -= dt;
          if (pose.timer <= 0) {
            if (!transitionPoseToEndOrIdle(song, id, pose, poseNowSec)) {
              delete GameState.linePoses[id];
            }
          }
        });

        // Update Notes (CPU Auto-Hit, Sustain Holds & Player Misses)
        const MISS_WINDOW = 175;
        let vocalMuteChanged = false;
        const missedLinesThisFrame = new Set();
        for (const n of GameState.notes) {
          if (!isPlayerNote(n, song)) {
            // Opponent CPU notes
            if (!n.hit && songTimeMs >= n.time) {
              const cpuLine = getNoteStrumLine(n, song);
              const cpuLineId = cpuLine ? cpuLine.id : 'opponent';
              const simultaneousCpuNotes = GameState.notes.filter(note =>
                !isPlayerNote(note, song) && !note.hit &&
                note.lane === n.lane && Math.abs(note.time - n.time) < 1 &&
                ((getNoteStrumLine(note, song)?.id || 'opponent') === cpuLineId)
              );
              simultaneousCpuNotes.forEach(note => { note.hit = true; });
              MediaController.setStrumLineAudioMuted(cpuLineId, false);

              // Gather all simultaneous chord notes across ALL lanes on this strumline so the longest sustain wins
              const allChordCpuNotes = GameState.notes.filter(note =>
                !isPlayerNote(note, song) && !note.missed &&
                Math.abs(note.time - n.time) < 2 &&
                ((getNoteStrumLine(note, song)?.id || 'opponent') === cpuLineId)
              );
              const animatingCpuNotes = allChordCpuNotes.filter(note => note.type !== 'no-animation');
              if (animatingCpuNotes.length > 0) {
                const primaryCpuNote = animatingCpuNotes.reduce(
                  (best, note) => ((Number(note.sustain) || 0) > (Number(best.sustain) || 0) ? note : best),
                  animatingCpuNotes[0]
                );
                const primaryCpuLane = primaryCpuNote.lane;
                const maxCpuSustain = Number(primaryCpuNote.sustain) || 0;
                const poseDuration = getCharacterSingTimeSec(song, cpuLineId, maxCpuSustain, playbackRate);
                const cpuHitNowSec = performance.now() / 1000;
                const useAlt = primaryCpuNote.type === 'alt-animation' || animatingCpuNotes.some(note => note.type === 'alt-animation');
                const cpuSuffixNote = (typeof primaryCpuNote.type === 'string' && primaryCpuNote.type.startsWith('suffix:'))
                  ? primaryCpuNote
                  : animatingCpuNotes.find(note => typeof note.type === 'string' && note.type.startsWith('suffix:'));
                const cpuSuffix = cpuSuffixNote ? cpuSuffixNote.type.slice('suffix:'.length) : '';
                const animatedLines = dispatchNoteAnimations(animatingCpuNotes, song, primaryCpuLane, poseDuration, GameState.linePoses);
                if (cpuLine && cpuLine.id) {
                  GameState.linePoses[cpuLine.id] = {
                    pose: primaryCpuLane,
                    alt: useAlt,
                    ...(cpuSuffix ? { suffix: cpuSuffix } : {}),
                    timer: poseDuration,
                    startedAt: cpuHitNowSec
                  };
                }
                if (isMainStrumLine(cpuLine, 'opponent')) {
                  const oppPoseDuration = getCharacterSingTimeSec(song, 'opponent', maxCpuSustain, playbackRate);
                  GameState.cpuPose = primaryCpuLane;
                  GameState.cpuPoseTimer = oppPoseDuration;
                  GameState.linePoses.opponent = {
                    pose: primaryCpuLane,
                    alt: useAlt,
                    ...(cpuSuffix ? { suffix: cpuSuffix } : {}),
                    timer: oppPoseDuration,
                    startedAt: cpuHitNowSec
                  };
                }
                if (animatedLines.has('player')) {
                  const playerPoseDuration = getCharacterSingTimeSec(song, 'player', maxCpuSustain, playbackRate);
                  GameState.bfPose = primaryCpuLane;
                  GameState.bfPoseTimer = playerPoseDuration;
                  GameState.linePoses.player = {
                    pose: primaryCpuLane,
                    alt: useAlt,
                    timer: playerPoseDuration,
                    startedAt: cpuHitNowSec
                  };
                }
              }
              const maxHoldSustain = simultaneousCpuNotes.reduce((max, note) => Math.max(max, note.sustain || 0), 0);
              const holdFlashSec = maxHoldSustain > 0
                ? Math.max(0.16, (maxHoldSustain / 1000) / playbackRate)
                : 0.16;
              if (isMainStrumLine(cpuLine, 'opponent') || (cpuLine && cpuLine.attachment === 'opponent')) {
                GameState.cpuReceptorsFlash[n.lane] = Math.max(GameState.cpuReceptorsFlash[n.lane] || 0, holdFlashSec);
              }
              const cpuLineX = getStrumLineX(cpuLine, AppState.options.middleScroll && !song.disableMiddleScroll, 0.24);
              const receiverKey = `${cpuLineX}|false`;
              GameState.lineReceptorsFlash = GameState.lineReceptorsFlash || {};
              const laneTimers = GameState.lineReceptorsFlash[receiverKey] || [0, 0, 0, 0];
              laneTimers[n.lane] = Math.max(laneTimers[n.lane] || 0, holdFlashSec);
              GameState.lineReceptorsFlash[receiverKey] = laneTimers;
              if (song.mediaType === 'synth') {
                SoundEngine.playVocalNote(n.lane, false, (n.sustain || 120) / 1000 / playbackRate);
              }
            }
          } else {
            // Player notes (or Botplay auto-hit with configurable offset)
            const botActive = Boolean(AppState.options.botplay);
            const botOffsetMs = botActive ? (Number(AppState.options.botplayOffsetMs) || 0) : 0;

            if (botActive && !n.hit && !n.missed) {
              const targetHitTime = n.time + botOffsetMs;
              const diffFromExact = Math.abs(botOffsetMs) / playbackRate;
              if (songTimeMs >= targetHitTime && diffFromExact <= 165) {
                triggerPlayerNoteHit(n, n.lane, diffFromExact, playbackRate, true);
              }
            }

            if (n.holding) {
              const holdEndMs = n.time + n.sustain + botOffsetMs;
              const isHeld = botActive ? (songTimeMs <= holdEndMs) : (GameState.receptorsPressed[n.lane] && songTimeMs <= n.time + n.sustain);
              if (isHeld) {
                if (n.type !== 'no-animation') {
                  const line = getNoteStrumLine(n, song);
                  const targetId = line ? line.id : 'player';
                  const currentPose = GameState.linePoses[targetId];
                  // Never interrupt an active saw dodge/hurt animation or a newer pose
                  const sawBlocking = Boolean((currentPose?.isSawAnim && currentPose.timer > 0) || (GameState.linePoses.player?.isSawAnim && GameState.linePoses.player.timer > 0));
                  const canSustainPose = !sawBlocking && (!currentPose || currentPose.pose === n.lane);
                  if (canSustainPose) {
                    const sustainSingSec = getCharacterSingTimeSec(song, targetId, 0, playbackRate);
                    const nextTimer = Math.max(currentPose?.timer || 0, sustainSingSec);
                    if (isMainStrumLine(line, 'player')) {
                      GameState.bfPose = n.lane;
                      GameState.bfPoseTimer = Math.max(GameState.bfPoseTimer || 0, sustainSingSec);
                    }
                    const alt = n.type === 'alt-animation';
                    const holdSuffix = (typeof n.type === 'string' && n.type.startsWith('suffix:'))
                      ? n.type.slice('suffix:'.length)
                      : '';
                    GameState.linePoses[targetId] = {
                      pose: n.lane,
                      timer: nextTimer,
                      alt,
                      ...(holdSuffix ? { suffix: holdSuffix } : {}),
                      startedAt: currentPose && !currentPose.animation && currentPose.pose === n.lane && currentPose.alt === alt && (currentPose.suffix || '') === holdSuffix
                        ? currentPose.startedAt : now / 1000
                    };
                  }
                }
                GameState.score += Math.round(250 * dt);
                GameState.health = Math.min(100, GameState.health + 4 * dt);
              } else {
                n.holding = false;
              }
            }

            if (!n.hit && !n.missed && (songTimeMs - n.time) / playbackRate > MISS_WINDOW) {
              n.missed = true;
              if (typeof GfComboState !== 'undefined') {
                GfComboState.onComboBreak(GameState.combo, song, GameState.linePoses);
              }
              GameState.combo = 0;
              GameState.hits.miss++;
              GameState.health = Math.max(0, GameState.health - 5.5);
              GameState.score = Math.max(0, GameState.score - 100);
              const missedLine = getNoteStrumLine(n, song);
              const missedLineId = missedLine ? missedLine.id : 'player';
              setMissPose(n.lane, missedLineId, 0.4, n.type === 'alt-animation');
              GameState.screenShake = 0.18;
              if (!missedLinesThisFrame.has(missedLineId)) {
                missedLinesThisFrame.add(missedLineId);
                MediaController.setStrumLineAudioMuted(missedLineId, true);
                SoundEngine.playMenuSFX('miss');
                vocalMuteChanged = true;
              }
            }
          }
        }
        MediaController.syncVoicesClock(
          vocalMuteChanged ? MediaController.getCurrentTimeSec() : songTimeSec
        );
      }

      // Fill entire screen with pure black for letterbox / pillarbox bars
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Clip & translate all gameplay rendering into the centered 16:9 viewport
      ctx.save();
      ctx.beginPath();
      ctx.rect(viewX, viewY, viewW, viewH);
      ctx.clip();
      ctx.translate(viewX, viewY);

      // Render Stage & Characters with Camera Zoom
      ctx.save();
      const shakeX = GameState.screenShake > 0 ? (Math.random() - 0.5) * 14 : 0;
      const shakeY = GameState.screenShake > 0 ? (Math.random() - 0.5) * 14 : 0;
      if (GameState.screenShake > 0) GameState.screenShake = Math.max(0, GameState.screenShake - dt);

      const stageScale = viewW / 1280;
      const stageNowSec = GameState.paused && GameState.pausedAtSec > 0 ? GameState.pausedAtSec : performance.now() / 1000;
      if (typeof ChartEventController !== 'undefined' && typeof ChartEventController.update === 'function') {
        ChartEventController.update(stageNowSec, dt);
      }
      const baseStageCamSpeed = typeof getStageCamSpeed === 'function' ? getStageCamSpeed(song) : 8;
      const centerPos = song?.customStage?.cameraPositions?.center || { x: 640, y: 360 };
      const goingToCenter = (typeof CameraController !== 'undefined' && CameraController.isCenterFocus) || (
        Number.isFinite(GameState.targetCamX) &&
        Number.isFinite(GameState.targetCamY) &&
        Math.abs(GameState.targetCamX - centerPos.x) < 1 &&
        Math.abs(GameState.targetCamY - centerPos.y) < 1
      );
      const centerSpeedMult = goingToCenter ? 1.8 : 1; // tweak 1.8 higher for faster centering
      const effectiveCamSpeed = baseStageCamSpeed * (Number(GameState.camSpeedMult) > 0 ? Number(GameState.camSpeedMult) : 1) * centerSpeedMult;
      const camLerp = Math.min(1, Math.max(0, 1 - Math.exp(-effectiveCamSpeed * dt)));

      if (typeof CameraController !== 'undefined' && typeof CameraController.update === 'function') {
        CameraController.update(stageNowSec, Boolean(GameState.paused));
      }

      const hasPosTween = typeof CameraController !== 'undefined' &&
        Array.isArray(CameraController.tweens) &&
        CameraController.tweens.some(tw => tw.prop === 'x' || tw.prop === 'y');

      if (hasPosTween) {
        GameState.focusedCharacterId = null;
      } else if (!isLegacyCameraSystem(song) && GameState.focusedCharacterId) {
        const liveFocus = getCharacterCameraFocusPoint(song, GameState.focusedCharacterId);
        const fOff = GameState.focusedCamOffset || { x: 0, y: 0 };
        GameState.targetCamX = liveFocus.x + (Number(fOff.x) || 0);
        GameState.targetCamY = liveFocus.y + (Number(fOff.y) || 0);
      }

      if (hasPosTween) {
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
        GameState.targetCamX = CameraController.x;
        GameState.targetCamY = CameraController.y;
      } else if (Number.isFinite(GameState.targetCamX) && Number.isFinite(GameState.targetCamY)) {
        GameState.camX += (GameState.targetCamX - GameState.camX) * camLerp;
        GameState.camY += (GameState.targetCamY - GameState.camY) * camLerp;
        if (typeof CameraController !== 'undefined') {
          CameraController.x = GameState.camX;
          CameraController.y = GameState.camY;
        }
      }

      if (countdownMode && typeof CameraController !== 'undefined' && Number.isFinite(CameraController.zoom) && CameraController.zoom > 0) {
        const introZoomLerp = 1 - Math.exp(-10 * dt);
        GameState.cameraZoom += (CameraController.zoom - GameState.cameraZoom) * introZoomLerp;
      }

      const camX = Number.isFinite(GameState.camX) ? GameState.camX : 640;
      const camY = Number.isFinite(GameState.camY) ? GameState.camY : 360;
      const panX = (typeof ChartEventController !== 'undefined' && ChartEventController.camera) ? (ChartEventController.camera.panX || 0) : 0;
      const panY = (typeof ChartEventController !== 'undefined' && ChartEventController.camera) ? (ChartEventController.camera.panY || 0) : 0;
      const zoomOffset = (typeof ChartEventController !== 'undefined' && ChartEventController.camera)
        ? (Number(ChartEventController.camera.zoomOffset) || 0)
        : 0;
      const bumpZoomOffset = (typeof CameraController !== 'undefined' && Number.isFinite(CameraController.bumpZoomOffset))
        ? CameraController.bumpZoomOffset
        : 0;
      const rawEffectiveZoom = GameState.cameraZoom + zoomOffset + bumpZoomOffset;
      const effectiveZoom = typeof clampStageCameraZoom === 'function'
        ? clampStageCameraZoom(rawEffectiveZoom)
        : Math.max(0.2, Math.min(3, rawEffectiveZoom));
      if (GameState.lastBeat <= 0 && !GameState._loggedStartZoom) {
        GameState._loggedStartZoom = true;
        console.log('[ZoomCheck]', {
          baseZoom: typeof getStageCameraZoom === 'function' ? getStageCameraZoom(song) : undefined,
          gameCameraZoom: GameState.cameraZoom,
          camCtrlZoom: typeof CameraController !== 'undefined' ? CameraController.zoom : undefined,
          zoomOffset,
          effectiveZoom,
          stageScale
        });
      }

      ctx.translate(viewW / 2 + shakeX + panX * stageScale, viewH / 2 + shakeY + panY * stageScale);
      ctx.scale(stageScale * effectiveZoom, stageScale * effectiveZoom);
      ctx.translate(-camX, -camY);

      StageElementTweenController.update(Boolean(GameState.paused || countdownMode));
      StageShaderTweenController.update(Boolean(GameState.paused || countdownMode));
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.update === 'function') {
        EventVideoController.update(Boolean(GameState.paused || countdownMode), songTimeMs, playbackRate);
      }
      const stageItemsList = Array.isArray(song?.customStage?.items) ? song.customStage.items : [];
      const burstStrength = typeof NotesBurstEventController !== 'undefined' ? NotesBurstEventController.getFlashStrength() : 0;

      // Temporarily boost character shaders (Hue -42°, Brightness +18%, Contrast +12%) during Notes Burst flash
      const savedCharShaders = [];
      if (burstStrength > 0.002) {
        stageItemsList.forEach(it => {
          if (!it || it.type !== 'character') return;
          const orig = it.shader ? { ...it.shader } : null;
          savedCharShaders.push({ item: it, orig });
          const base = orig || {};
          it.shader = {
            ...base,
            hue: (Number(base.hue) || 0) - 42 * burstStrength,
            brightness: (Number(base.brightness) || 0) + 18 * burstStrength,
            contrast: (Number(base.contrast) || 0) + 12 * burstStrength
          };
        });
      }

      // Pass 1: Elements behind Notes Burst
      const hiddenAboveBurst = [];
      stageItemsList.forEach(it => {
        if (it && it.aboveNoteBurst && it.visible !== false) {
          hiddenAboveBurst.push(it);
          it.visible = false;
        }
      });
      renderSongStage(ctx, 1280, 720, song, GameState.bfPose, GameState.cpuPose, stageNowSec, GameState.linePoses, GameState.lineAltIdle, 'belowVideo', true);
      hiddenAboveBurst.forEach(it => { it.visible = true; });

      // Pass 2: Flying Notes Burst particles
      if (typeof NotesBurstEventController !== 'undefined') {
        NotesBurstEventController.draw(ctx, Boolean(GameState.paused || countdownMode));
      }

      // Pass 3: Elements with "Appear Above Note Burst" checked
      if (hiddenAboveBurst.length > 0) {
        const hiddenBelowBurst = [];
        stageItemsList.forEach(it => {
          if (it && !it.aboveNoteBurst && it.visible !== false) {
            hiddenBelowBurst.push(it);
            it.visible = false;
          }
        });
        renderSongStage(ctx, 1280, 720, song, GameState.bfPose, GameState.cpuPose, stageNowSec, GameState.linePoses, GameState.lineAltIdle, 'belowVideo', true);
        hiddenBelowBurst.forEach(it => { it.visible = true; });
      }

      savedCharShaders.forEach(({ item, orig }) => {
        item.shader = orig;
      });

      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.draw === 'function') {
        EventVideoController.draw(ctx, 1280, 720, 'stage');
      }
      ctx.restore();

      if (typeof NotesBurstEventController !== 'undefined' && NotesBurstEventController.getFlashStrength() > 0.002) {
        NotesBurstEventController.drawGradient(ctx, 0, 0, viewW, viewH);
      }

      // Cover Slide (when set to appear BELOW video events)
      if (typeof StageCoverSlideController !== 'undefined') {
        StageCoverSlideController.draw(ctx, viewW, viewH, Boolean(GameState.paused || countdownMode), false);
      }

      // Full-stage Video Event layer (covers standard stage & characters)
      EventVideoController.draw(ctx, viewW, viewH, 'overlay');

      // Stage elements marked "Appear Above Video Events" render on top of the video event
      ctx.save();
      ctx.translate(viewW / 2 + shakeX + panX * stageScale, viewH / 2 + shakeY + panY * stageScale);
      ctx.scale(stageScale * effectiveZoom, stageScale * effectiveZoom);
      ctx.translate(-camX, -camY);
      renderSongStage(ctx, 1280, 720, song, GameState.bfPose, GameState.cpuPose, stageNowSec, GameState.linePoses, GameState.lineAltIdle, 'aboveVideo', true);
      ctx.restore();

      // Cover Slide (when set to appear ABOVE video events)
      if (typeof StageCoverSlideController !== 'undefined') {
        StageCoverSlideController.draw(ctx, viewW, viewH, Boolean(GameState.paused || countdownMode), true);
      }

      // Blackout & Camera Flash layers (cover stage, video events & above-video stage elements, beneath subtitles & HUD)
      StageBlackoutController.draw(ctx, viewW, viewH, Boolean(GameState.paused || countdownMode));
      CameraFlashController.draw(ctx, viewW, viewH, Boolean(GameState.paused || countdownMode));

      // Cinematic Black Bars (behind strumlines & HUD):
      // 1. Top bar draws first
      CinematicBlackBarsController.drawTop(ctx, viewW, viewH, Boolean(GameState.paused));
      // 2. Stage elements marked "aboveTopBarOnly" draw ON TOP of the top bar (and beneath the bottom bar)
      ctx.save();
      ctx.translate(viewW / 2 + shakeX + panX * stageScale, viewH / 2 + shakeY + panY * stageScale);
      ctx.scale(stageScale * effectiveZoom, stageScale * effectiveZoom);
      ctx.translate(-camX, -camY);
      renderSongStage(ctx, 1280, 720, song, GameState.bfPose, GameState.cpuPose, stageNowSec, GameState.linePoses, GameState.lineAltIdle, 'aboveTopBar', true);
      ctx.restore();
      // 3. Bottom bar draws last so those elements are hidden behind the bottom bar
      CinematicBlackBarsController.drawBottom(ctx, viewW, viewH);

      if (typeof MirrorRepeatLensPass !== 'undefined' && MirrorRepeatLensPass.isActive() && CameraController.mirrorIncludeGame !== false) {
        MirrorRepeatLensPass.applyToRegion(
          ctx,
          viewX,
          viewY,
          viewW,
          viewH,
          Number(CameraController.mirrorZoom) || 1,
          Number(CameraController.mirrorAngle) || 0
        );
      }

      // Strumline & Note Geometry inside the 16:9 viewport
      const isMobile = typeof window.detectMobileDevice === 'function'
        ? window.detectMobileDevice()
        : (navigator.maxTouchPoints > 0 && window.matchMedia('(any-pointer: coarse)').matches);
      const touchPad = document.getElementById('mobile-touch-controls');
      if (touchPad) touchPad.classList.toggle('hidden', !isMobile);
      const downscroll = AppState.options.downscroll;

      // Subtitles & hard-coded Obliterated Erect/Nightmare cross-fading dodge warnings
      StageSubtitleController.draw(ctx, viewW, viewH, downscroll, Boolean(GameState.paused || countdownMode));
      if (typeof ObliteratedErectWarningOverlay !== 'undefined') {
        ObliteratedErectWarningOverlay.draw(ctx, viewW, viewH, songTimeMs, downscroll);
      }

      if (typeof SawAttackController !== 'undefined') {
        SawAttackController.draw(ctx, viewW, viewH, Boolean(GameState.paused || countdownMode), 'warning');
      }

      const hudAlpha = Math.max(0, Math.min(1, GameState.hudAlpha ?? 1));
      const pauseBtn = document.getElementById('btn-game-pause');
      const editorBtn = document.getElementById('btn-game-editor');
      [pauseBtn, editorBtn].forEach(el => {
        if (!el) return;
        el.style.transition = 'none';
        el.style.opacity = String(hudAlpha);
        el.style.pointerEvents = hudAlpha > 0.05 ? '' : 'none';
      });
      ctx.save();
      ctx.globalAlpha = hudAlpha;
      if (hudAlpha > 0.001) {
      const receptorY = downscroll
        ? viewH - (isMobile ? 95 : 120)
        : (isMobile ? 85 : 110);
      const scrollDir = downscroll ? -1 : 1;
      const pxPerMs = 0.48 * AppState.options.scrollSpeed * (viewH / 720) / playbackRate;

      const strumScale = AppState.options.strumScale ?? 1.0;
      const laneGap = Math.min(114, viewW * 0.112) * strumScale;
      const arrowSize = laneGap * 0.90;

      const middleScroll = AppState.options.middleScroll && !song.disableMiddleScroll;
      const midStyle = middleScroll ? (AppState.options.middleScrollStyle || 'psych') : 'off';
      const hideOpponent = middleScroll && AppState.options.hideMiddleOpponent;
      const cpuCenterX = middleScroll ? viewW * 0.5 : viewW * 0.24;
      const bfCenterX = middleScroll ? viewW * 0.5 : viewW * 0.76;

      const isLineMovedByEvent = (line) => Boolean(
        line && line.id &&
        typeof StrumlineTweenController !== 'undefined' &&
        StrumlineTweenController.overrides.has(line.id) &&
        StrumlineTweenController.overrides.get(line.id).moved
      );

      const getMiddleScrollModeForLine = (line) => {
        if (!middleScroll || hideOpponent || !line || isPlayerStrumLine(line) || isLineMovedByEvent(line)) {
          return 'none';
        }
        return midStyle; // 'psych' | 'wslice' | 'vslice'
      };

      const getStrumLaneScreenX = (line, lane, effectiveLineX) => {
        const mode = getMiddleScrollModeForLine(line);
        if (mode === 'psych') {
          // Psych Engine: full-width lane spacing flanking Player's 4 centered lanes with clear separation
          const sideMargin = laneGap * 0.85;
          if (lane < 2) {
            // Opponent Left (0) & Down (1) to the left of Player
            return viewW * 0.5 + (lane - 3.5) * laneGap - sideMargin;
          }
          // Opponent Up (2) & Right (3) to the right of Player
          return viewW * 0.5 + (lane + 0.5) * laneGap + sideMargin;
        }
        if (mode === 'vslice') {
          const miniGap = laneGap * 0.46;
          const hbLeftEdge = (viewW - Math.min(520, viewW * 0.56)) / 2;
          const maxRightEdge = Math.max(miniGap * 4.4, hbLeftEdge - 28 * (viewW / 1280));
          const miniCenterX = Math.min(viewW * 0.14, maxRightEdge - miniGap * 2);
          return Math.max(miniGap * 2.2, miniCenterX) + (lane - 1.5) * miniGap;
        }
        return viewW * effectiveLineX + (lane - 1.5) * laneGap;
      };

      // Draw Strumline Lane Background Underlay (controlled by Strum Background Opacity setting)
      const strumBgAlpha = Math.max(0, Math.min(1, (AppState.options.strumBgOpacity ?? 0) / 100));
      if (strumBgAlpha > 0) {
        const laneBgW = laneGap * 4.35;
        ctx.save();
        ctx.fillStyle = `rgba(9, 7, 18, ${strumBgAlpha.toFixed(3)})`;
        if (!middleScroll) ctx.fillRect(cpuCenterX - laneBgW / 2, 0, laneBgW, viewH);
        ctx.fillRect(bfCenterX - laneBgW / 2, 0, laneBgW, viewH);
        if (!middleScroll) {
          const customPositions = new Set(getSongStrumLines(song)
            .filter(line => line.attachment === 'custom')
            .map(line => line.x ?? 0.5));
          customPositions.forEach(position => {
            const centerX = viewW * position;
            ctx.fillRect(centerX - laneBgW / 2, 0, laneBgW, viewH);
          });
        }

        // Subtle vertical lane dividers & outer border proportional to opacity
        ctx.strokeStyle = `rgba(255, 255, 255, ${(strumBgAlpha * 0.16).toFixed(3)})`;
        ctx.lineWidth = 2;
        if (!middleScroll) ctx.strokeRect(cpuCenterX - laneBgW / 2, -2, laneBgW, viewH + 4);
        ctx.strokeRect(bfCenterX - laneBgW / 2, -2, laneBgW, viewH + 4);
        if (!middleScroll) {
          const customPositions = new Set(getSongStrumLines(song)
            .filter(line => line.attachment === 'custom')
            .map(line => line.x ?? 0.5));
          customPositions.forEach(position => {
            const centerX = viewW * position;
            ctx.strokeRect(centerX - laneBgW / 2, -2, laneBgW, viewH + 4);
          });
        }
        ctx.restore();
      }

      if (typeof StrumlineTweenController !== 'undefined') {
        StrumlineTweenController.update(Boolean(GameState.paused || countdownMode));
      }
      const getEffectiveLineX = (line, fallbackX) => {
        if (line && line.id && typeof StrumlineTweenController !== 'undefined' && StrumlineTweenController.overrides.has(line.id)) {
          const st = StrumlineTweenController.overrides.get(line.id);
          if (st.moved) return st.x;
        }
        return getStrumLineX(line, middleScroll, fallbackX);
      };
      const getEffectiveLineOpacity = (line) => {
        if (line && line.id && typeof StrumlineTweenController !== 'undefined' && StrumlineTweenController.overrides.has(line.id)) {
          return StrumlineTweenController.overrides.get(line.id).opacity;
        }
        return Number.isFinite(Number(line?.opacity)) ? Number(line.opacity) : 1;
      };

      const lineReceivers = new Map();
      getSongStrumLines(song).forEach(line => {
        if (line.visible === false) return;
        const defaultX = line.attachment === 'player' ? 0.76 : line.attachment === 'opponent' ? 0.24 : 0.5;
        const x = getEffectiveLineX(line, defaultX);
        const opacity = getEffectiveLineOpacity(line);
        const player = isPlayerStrumLine(line);
        const isMainOpponent = isMainStrumLine(line, 'opponent');
        const key = `${line.id}|${x}|${player}`;
        if (!lineReceivers.has(key)) lineReceivers.set(key, { line, x, opacity, player, key, isMainOpponent });
      });
      GameState.botReceptorsFlash = (GameState.botReceptorsFlash || [0, 0, 0, 0]).map(timer => Math.max(0, timer - dt));
      GameState.lineReceptorsFlash = GameState.lineReceptorsFlash || {};
      Object.keys(GameState.lineReceptorsFlash).forEach(key => {
        GameState.lineReceptorsFlash[key] = GameState.lineReceptorsFlash[key].map(timer => Math.max(0, timer - dt));
      });
      if (Array.from(lineReceivers.values()).some(receiver => !receiver.player)) {
        GameState.cpuReceptorsFlash = GameState.cpuReceptorsFlash.map(timer => Math.max(0, timer - dt));
      }
      GameState.playerConfirmTimers = (GameState.playerConfirmTimers || [0, 0, 0, 0]).map(t => Math.max(0, t - dt));
      GameState.playerPressElapsed = (GameState.playerPressElapsed || [0, 0, 0, 0]).map((t, i) =>
        GameState.receptorsPressed[i] ? t + dt : 0
      );
      const useFunkinNotes = typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.isEnabled();
      for (const receiver of lineReceivers.values()) {
        if (hideOpponent && !receiver.player) continue;
        const lineFlashTimers = GameState.lineReceptorsFlash[receiver.key];
        const oppMidMode = getMiddleScrollModeForLine(receiver.line);
        const oppArrowSize = oppMidMode === 'vslice'
          ? arrowSize * 0.48
          : arrowSize;
        for (let lane = 0; lane < 4; lane++) {
          const cx = getStrumLaneScreenX(receiver.line, lane, receiver.x);
          if (receiver.player) {
            const isConfirming = GameState.playerConfirmTimers[lane] > 0 || (AppState.options.botplay && GameState.botReceptorsFlash[lane] > 0);
            const pressed = GameState.receptorsPressed[lane] || isConfirming;
            const recState = isConfirming ? 'confirm' : (GameState.receptorsPressed[lane] ? 'press' : 'static');
            const recAnimSec = isConfirming
              ? Math.max(0, 0.16 - GameState.playerConfirmTimers[lane])
              : (GameState.receptorsPressed[lane] ? GameState.playerPressElapsed[lane] : 0);
            const drawSize = useFunkinNotes ? arrowSize : (pressed ? arrowSize * 1.12 : arrowSize);
            const recAlpha = (useFunkinNotes ? 1.0 : 0.95) * hudAlpha * (receiver.opacity ?? 1);
            if (recAlpha > 0.001) {
              drawGameplayNote(ctx, cx, receptorY, drawSize, lane,
                pressed ? LANE_COLORS[lane] : 'rgba(20, 16, 38, 0.75)',
                pressed ? '#ffffff' : 'rgba(255,255,255,0.65)', recAlpha, true, recState, recAnimSec);
            }
          } else {
            const lineFlashing = lineFlashTimers ? lineFlashTimers[lane] > 0 : false;
            const flashing = lineFlashing || (receiver.isMainOpponent && GameState.cpuReceptorsFlash[lane] > 0);
            const recState = flashing ? 'confirm' : 'static';
            const drawSize = useFunkinNotes ? oppArrowSize : (flashing ? oppArrowSize * 1.12 : oppArrowSize);
            const oppReceptorY = oppMidMode === 'vslice'
              ? (downscroll ? Math.round(90 * (viewH / 720)) : viewH - Math.round(90 * (viewH / 720)))
              : receptorY;
            const baseOppAlpha = oppMidMode === 'psych'
              ? 0.3
              : oppMidMode === 'vslice'
                ? (flashing ? 0.95 : 0.8)
                : oppMidMode === 'wslice'
                  ? 0.22
                  : (flashing ? 0.95 : 0.85);
            const oppAlpha = baseOppAlpha * hudAlpha * (receiver.opacity ?? 1);
            if (oppAlpha > 0.001) {
              drawGameplayNote(ctx, cx, oppReceptorY, drawSize, lane,
                flashing ? LANE_COLORS[lane] : 'rgba(20, 16, 38, 0.7)',
                flashing ? '#ffffff' : 'rgba(255,255,255,0.45)', oppAlpha, true, recState, 0);
            }
          }
        }
      }

      // Draw Notes & Sustain Trails
      const allSongLines = getSongStrumLines(song);
      const mainOpponentLine = allSongLines.find(l => l && l.id === 'opponent') || null;
      const mainPlayerLine = allSongLines.find(l => l && l.id === 'player') || null;
      const mainPlayerVisible = Boolean(
        mainPlayerLine &&
        mainPlayerLine.visible !== false &&
        getEffectiveLineOpacity(mainPlayerLine) > 0.001
      );
      const mainOpponentVisible = Boolean(
        mainOpponentLine &&
        mainOpponentLine.visible !== false &&
        getEffectiveLineOpacity(mainOpponentLine) > 0.001
      );
      const noteGroups = getRenderableNoteGroups(GameState.notes, song, middleScroll);
      for (const n of GameState.notes) {
        const line = getNoteStrumLine(n, song);
        const sharesMainOpponentStrum = Boolean(
          line &&
          line.id !== 'opponent' &&
          line.attachment === 'opponent' &&
          mainOpponentVisible
        );
        const sharesMainPlayerStrum = Boolean(
          line &&
          line.id !== 'player' &&
          (line.attachment === 'player' || line.appearOnMainPlayer || line.mirrorToMainPlayer) &&
          mainPlayerVisible
        );
        const renderLine = sharesMainPlayerStrum
          ? mainPlayerLine
          : (sharesMainOpponentStrum ? mainOpponentLine : line);

        if (!sharesMainPlayerStrum && !sharesMainOpponentStrum && line && line.visible === false) continue;
        if (hideOpponent && !isPlayerNote(n, song)) continue;
        if (n.hit && !n.holding && n.sustain <= 0) continue;
        if (n.hit && n.sustain > 0 && songTimeMs > n.time + n.sustain) continue;

        const oppNoteMidMode = getMiddleScrollModeForLine(renderLine);
        if (oppNoteMidMode === 'vslice') continue;
        const lineX = getEffectiveLineX(renderLine, isPlayerNote(n, song) ? 0.76 : 0.24);
        const lineOpacity = getEffectiveLineOpacity(renderLine);
        if (lineOpacity <= 0.001) continue;
        const noteArrowSize = arrowSize;
        const baseX = getStrumLaneScreenX(renderLine, n.lane, lineX);
        const timeDiff = n.time - songTimeMs;
        const yPos = receptorY + timeDiff * pxPerMs * scrollDir;

        const color = LANE_COLORS[n.lane];

        // Sustain Tail (stays pinned at receptorY and shrinks smoothly as it is held/played)
        if (n.sustain > 0) {
          const isClampedToReceptor = (!isPlayerNote(n, song) && n.hit) || (isPlayerNote(n, song) && n.holding);
          const tailStartMs = isClampedToReceptor ? Math.max(n.time, songTimeMs) : n.time;
          const tailEndMs = n.time + n.sustain;
          if (tailEndMs > tailStartMs) {
            const yStart = isClampedToReceptor
              ? receptorY
              : receptorY + (tailStartMs - songTimeMs) * pxPerMs * scrollDir;
            const yEnd = receptorY + (tailEndMs - songTimeMs) * pxPerMs * scrollDir;

            if (Math.max(yStart, yEnd) >= -250 && Math.min(yStart, yEnd) <= viewH + 250) {
              const holdAlpha = (n.missed ? 0.35 : (n.hit && !n.holding && isPlayerNote(n, song) ? 0.45 : 1)) * (oppNoteMidMode === 'psych' ? 0.3 : oppNoteMidMode === 'wslice' ? 0.22 : 1) * hudAlpha * lineOpacity;
              if (typeof FunkinNoteSprites === 'undefined' || !FunkinNoteSprites.drawHoldTrail(ctx, baseX, yStart, yEnd, noteArrowSize, n.lane, holdAlpha, downscroll)) {
                ctx.save();
                ctx.globalAlpha = holdAlpha;
                ctx.strokeStyle = color;
                ctx.lineWidth = noteArrowSize * 0.36;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(baseX, yStart);
                ctx.lineTo(baseX, yEnd);
                ctx.stroke();

                // Bright inner core for sustain trail
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
                ctx.lineWidth = noteArrowSize * 0.14;
                ctx.beginPath();
                ctx.moveTo(baseX, yStart);
                ctx.lineTo(baseX, yEnd);
                ctx.stroke();
                ctx.restore();
              }
            }
          }
        }

        // Arrow Head (drawn before the note is hit, using the exact same position & opacity as its sustain trail)
        if (!n.hit && yPos >= -250 && yPos <= viewH + 250) {
          const headAlpha = (n.missed ? 0.35 : 1) * (oppNoteMidMode === 'psych' ? 0.3 : oppNoteMidMode === 'wslice' ? 0.22 : 1) * hudAlpha * lineOpacity;
          drawGameplayNote(ctx, baseX, yPos, noteArrowSize, n.lane, LANE_COLORS[n.lane], '#0b0814', headAlpha);
        }
      }

      // Note Hit Splashes (Classic FNF Radial Burst with Neon Outline & White Core)
      for (let i = GameState.splashes.length - 1; i >= 0; i--) {
        const sp = GameState.splashes[i];
        sp.timer -= dt;
        if (sp.timer <= 0) {
          GameState.splashes.splice(i, 1);
          continue;
        }
        const sx = bfCenterX + (sp.lane - 1.5) * laneGap;
        const dur = sp.duration || 0.28;
        const progress = Math.min(1, Math.max(0, 1 - sp.timer / dur));
        drawNoteSplashEffect(ctx, sx, receptorY, arrowSize, sp.lane, progress, sp.variant || 0, sp.rotation || 0);
      }

      // Judgement & Combo Popup
      if (GameState.judgementPopup && GameState.judgementPopup.timer > 0) {
        GameState.judgementPopup.timer -= dt;
        const jp = GameState.judgementPopup;
        const popY = viewH * 0.44 - (0.55 - jp.timer) * 45;
        ctx.save();
        ctx.globalAlpha = Math.min(1, jp.timer * 2.5);
        ctx.font = `bold ${Math.max(20, Math.round(34 * (viewW / 1280)))}px "Rubik Mono One", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#0b0814';
        ctx.strokeText(jp.text, viewW / 2, popY);
        ctx.fillStyle = jp.color;
        ctx.fillText(jp.text, viewW / 2, popY);

        if (jp.combo > 1) {
          ctx.font = `bold ${Math.max(13, Math.round(20 * (viewW / 1280)))}px "JetBrains Mono", monospace`;
          ctx.strokeText(`${jp.combo}x COMBO`, viewW / 2, popY + 30);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`${jp.combo}x COMBO`, viewW / 2, popY + 30);
        }
        ctx.restore();
      }

      // HUD: Health Bar, Icons & Score Strip
      const hudScale = Math.max(0.65, viewW / 1280);
      const hbWidth = Math.min(520, viewW * 0.56);
      const hbHeight = Math.max(12, Math.round(18 * hudScale));
      const hbX = (viewW - hbWidth) / 2;
      const hbY = downscroll ? Math.round(36 * hudScale) : viewH - Math.round(58 * hudScale);

      ctx.save();
      const activeBaseZoom = (typeof CameraController !== 'undefined' && Number.isFinite(CameraController.zoom) && CameraController.zoom > 0)
        ? CameraController.zoom
        : getStageCameraZoom(song);
      const zoomPulse = activeBaseZoom > 0 ? Math.max(0, GameState.cameraZoom / activeBaseZoom - 1) : 0;
      const iconPulse = Math.max(0.5, 1 + zoomPulse * 2.5) * hudScale;
      if (typeof HealthbarTweenController !== 'undefined') {
        HealthbarTweenController.update(Boolean(GameState.paused || countdownMode));
      }
      const optHbOpacity = Math.max(0, Math.min(100, Number(AppState.options.healthBarOpacity ?? 100))) / 100;
      const eventHbOpacity = typeof HealthbarTweenController !== 'undefined' ? HealthbarTweenController.opacity : 1;
      const combinedHbOpacity = optHbOpacity * eventHbOpacity;

      if (combinedHbOpacity > 0.001) {
        ctx.globalAlpha *= combinedHbOpacity;
        drawHealthBar(ctx, song, {
          x: hbX, y: hbY, width: hbWidth, height: hbHeight, hudScale,
          health: GameState.health, iconPulse,
          opponentLosing: GameState.health > 80, playerLosing: GameState.health < 20,
          opacity: 1
        });

        // Score & Time Text
        const accuracy = getRunAccuracy(GameState.hits);
        const acc = formatRunAccuracy(accuracy);

        if (typeof ObliteratedErectWarningOverlay !== 'undefined' && typeof ObliteratedErectWarningOverlay.ensureVcrFont === 'function') {
          ObliteratedErectWarningOverlay.ensureVcrFont();
        }
        ctx.font = `${Math.max(12, Math.round(17 * hudScale))}px "VCR_OSD_Mono_Warn", "VCR OSD Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = Math.max(2.5, 4 * hudScale);
        ctx.strokeStyle = '#0b0814';
        const botTag = AppState.options.botplay
          ? `BOTPLAY (${AppState.options.botplayOffsetMs >= 0 ? '+' : ''}${AppState.options.botplayOffsetMs}ms)  |  `
          : '';
        const hudText = `${botTag}SCORE: ${GameState.score.toLocaleString()}  |  MISSES: ${GameState.hits.miss}  |  ACCURACY: ${acc}  |  ${formatTime(songTimeSec)} / ${formatTime(durationSec)}`;
        ctx.strokeText(hudText, viewW / 2, hbY + hbHeight + Math.round(22 * hudScale));
        ctx.fillStyle = '#ffffff';
        ctx.fillText(hudText, viewW / 2, hbY + hbHeight + Math.round(22 * hudScale));
      }
      ctx.restore();
      }

      // End HUD alpha fade wrapper
      ctx.restore();

      // End 16:9 letterboxed gameplay clip
      ctx.restore();

      if (typeof PixelateToBlackController !== 'undefined') {
        PixelateToBlackController.draw(ctx, viewX, viewY, viewW, viewH, Boolean(GameState.paused || countdownMode));
      }

      if (typeof MirrorRepeatLensPass !== 'undefined' && MirrorRepeatLensPass.isActive() && CameraController.mirrorIncludeHud) {
        MirrorRepeatLensPass.applyToRegion(
          ctx,
          viewX,
          viewY,
          viewW,
          viewH,
          Number(CameraController.mirrorZoom) || 1,
          Number(CameraController.mirrorAngle) || 0
        );
      }

      requestAnimationFrame(gameLoop);
    }

    function formatTime(sec) {
      const num = Number(sec) || 0;
      const neg = num < 0;
      const s = Math.floor(Math.abs(num));
      const m = Math.floor(s / 60);
      const rem = s % 60;
      return `${neg ? '-' : ''}${m}:${rem < 10 ? '0' : ''}${rem}`;
    }

    // Classic Friday Night Funkin' Multi-Stage Note Splash Renderer
    function drawNoteSplashEffect(ctx, x, y, arrowSize, lane, progress, variant = 0, baseRotation = 0) {
      if (typeof FunkinNoteSprites !== 'undefined' && FunkinNoteSprites.drawSplash(ctx, x, y, arrowSize, lane, progress, variant)) {
        return;
      }
      const color = LANE_COLORS[lane % 4];
      // 4 animation frames matching classic FNF splash progression
      const frame = Math.min(3, Math.floor(progress * 4));
      const alpha = progress > 0.72 ? Math.max(0, 1 - (progress - 0.72) / 0.28) : 1.0;

      // Preset angular clusters matching the 2 FNF splash variants
      const angles = variant === 0
        ? [-2.75, -2.25, -1.78, -1.32, -0.82, -0.35, 0.28, 0.85, 1.38, 1.88, 2.38, 2.85]
        : [-2.65, -2.05, -1.55, -1.05, -0.45, 0.15, 0.72, 1.25, 1.82, 2.42];

      const lengthFactors = variant === 0
        ? [0.95, 1.25, 0.85, 1.30, 1.0, 0.90, 1.20, 0.88, 1.28, 0.95, 1.18, 0.85]
        : [1.35, 0.92, 1.28, 0.88, 1.32, 0.95, 1.25, 0.90, 1.30, 0.96];

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(baseRotation);
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (frame === 0) {
        // Frame 0: Jagged star-like initial explosion bursts with neon glow & white core
        const innerR = arrowSize * 0.22;
        const outerR = arrowSize * 0.78;

        for (let idx = 0; idx < angles.length; idx++) {
          const ang = angles[idx];
          const len = outerR * lengthFactors[idx];
          const spread = 0.14;

          ctx.beginPath();
          ctx.moveTo(Math.cos(ang - spread) * innerR, Math.sin(ang - spread) * innerR);
          ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
          ctx.lineTo(Math.cos(ang + spread) * innerR, Math.sin(ang + spread) * innerR);
          ctx.closePath();

          ctx.lineWidth = 7;
          ctx.strokeStyle = color;
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
      } else if (frame === 1 || frame === 2) {
        // Frames 1 & 2: Expanding radial teardrop streaks with bright colored outline & white center
        const t = frame === 1 ? 0.45 : 0.75;
        const startDist = arrowSize * (0.36 + t * 0.28);
        const streakLen = arrowSize * (frame === 1 ? 0.46 : 0.34);

        for (let idx = 0; idx < angles.length; idx++) {
          const ang = angles[idx];
          const lMult = lengthFactors[idx];
          const r0 = startDist * (0.85 + (idx % 3) * 0.12);
          const r1 = r0 + streakLen * lMult;

          const x0 = Math.cos(ang) * r0;
          const y0 = Math.sin(ang) * r0;
          const x1 = Math.cos(ang) * r1;
          const y1 = Math.sin(ang) * r1;

          // Colored neon outer capsule
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineWidth = frame === 1 ? 10 : 8.5;
          ctx.strokeStyle = color;
          ctx.stroke();

          // Crisp white inner highlight
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineWidth = frame === 1 ? 4 : 3;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      } else {
        // Frame 3: Outer dissipating glowing droplets/dots with white highlights
        const dotDist = arrowSize * 0.96;
        for (let idx = 0; idx < angles.length; idx++) {
          const ang = angles[idx];
          const dist = dotDist * (0.86 + (idx % 3) * 0.14);
          const dx = Math.cos(ang) * dist;
          const dy = Math.sin(ang) * dist;

          // Neon colored outer dot
          ctx.beginPath();
          ctx.arc(dx, dy, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();

          // White specular core
          ctx.beginPath();
          ctx.arc(dx - 1, dy - 1, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
      }

      ctx.restore();
    }

    // Gameplay Pause / Results Buttons
    document.getElementById('btn-game-pause').addEventListener('click', pauseGameplay);
    document.getElementById('btn-game-editor').addEventListener('click', () => {
      GameState.starting = false;
      GameState.running = false;
      document.getElementById('game-countdown-overlay')?.classList.add('hidden');
      MediaController.stopAll();
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.stop === 'function') EventVideoController.stop();
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      if (typeof StageVideoController !== 'undefined' && AppState.activeSong) {
        StageVideoController.resetForSong(AppState.activeSong);
      }
      openChartEditorWithLoading(AppState.activeSong);
    });
    document.getElementById('btn-pause-resume').addEventListener('click', resumeGameplay);
    document.getElementById('btn-pause-restart').addEventListener('click', () => {
      GameState.running = false;
      GameState.paused = false;
      MediaController.stopAll();
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.stop === 'function') EventVideoController.stop();
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      startGameplay();
    });
    document.getElementById('btn-pause-editor').addEventListener('click', () => {
      GameState.starting = false;
      GameState.running = false;
      document.getElementById('game-countdown-overlay')?.classList.add('hidden');
      MediaController.stopAll();
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.stop === 'function') EventVideoController.stop();
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      if (typeof StageVideoController !== 'undefined' && AppState.activeSong) {
        StageVideoController.resetForSong(AppState.activeSong);
      }
      switchScreen('editor');
    });
    document.getElementById('btn-pause-quit').addEventListener('click', () => {
      GameState.running = false;
      MediaController.stopAll();
      if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.stop === 'function') EventVideoController.stop();
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      if (typeof StageVideoController !== 'undefined' && AppState.activeSong) {
        StageVideoController.resetForSong(AppState.activeSong);
      }
      switchScreen('menu');
    });

    document.getElementById('btn-res-retry').addEventListener('click', () => {
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      startGameplay();
    });
    document.getElementById('btn-res-share').addEventListener('click', () => {
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      switchScreen('menu');
      generateShareExportCode();
      showMenuPanel('panel-share');
    });
    document.getElementById('btn-res-menu').addEventListener('click', () => {
      StageElementTweenController.reset();
      if (typeof StageShaderTweenController !== 'undefined') StageShaderTweenController.reset();
      GameState.runtimeIconOverrides = {};
      if (typeof HealthbarTweenController !== 'undefined') HealthbarTweenController.reset();
if (typeof StrumlineTweenController !== 'undefined') StrumlineTweenController.reset(AppState.activeSong);
      if (typeof CameraController !== 'undefined') {
        CameraController.reset(AppState.activeSong);
        GameState.cameraZoom = CameraController.zoom;
        GameState.camX = CameraController.x;
        GameState.camY = CameraController.y;
      }      switchScreen('menu');
    });

    // Mobile Touch Lane Buttons (Pointer Events cover iPadOS Safari + Pencil/Touch + Mouse)
    document.querySelectorAll('.touch-lane-btn').forEach(btn => {
      const lane = parseInt(btn.dataset.lane, 10);
      btn.style.touchAction = 'none';
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (btn.setPointerCapture) {
          try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        }
        handleLanePress(lane);
      });
      const releaseLane = (e) => {
        e.preventDefault();
        handleLaneRelease(lane);
      };
      btn.addEventListener('pointerup', releaseLane);
      btn.addEventListener('pointercancel', releaseLane);
    });
    // =========================================================================
    // BOTPLAY OPTIONS & PAUSE SIDE MENU
    // =========================================================================
    (function initBotplayUI() {
      function clampBotOffset(val) {
        const num = Number(val);
        if (!Number.isFinite(num)) return 0;
        return Math.max(-250, Math.min(250, Math.round(num)));
      }

      function syncAllBotplayControls() {
        const enabled = Boolean(AppState.options.botplay);
        const offset = clampBotOffset(AppState.options.botplayOffsetMs);
        AppState.options.botplayOffsetMs = offset;

        const optToggle = document.getElementById('opt-botplay');
        if (optToggle) optToggle.checked = enabled;

        const sidePanel = document.getElementById('pause-botplay-side-panel');
        if (sidePanel) {
          sidePanel.classList.toggle('hidden', !enabled);
        }

        const slider = document.getElementById('pause-botplay-offset-slider');
        const numInput = document.getElementById('pause-botplay-offset-input');
        const timingBadge = document.getElementById('pause-botplay-timing-badge');
        if (slider) slider.value = String(offset);
        if (numInput) numInput.value = String(offset);
        if (timingBadge) {
          if (offset === 0) {
            timingBadge.textContent = '0 ms (Exact)';
            timingBadge.className = 'text-xs font-mono-code font-bold text-cyan-300';
          } else if (offset < 0) {
            timingBadge.textContent = `${offset} ms (Early)`;
            timingBadge.className = 'text-xs font-mono-code font-bold text-amber-300';
          } else {
            timingBadge.textContent = `+${offset} ms (Late)`;
            timingBadge.className = 'text-xs font-mono-code font-bold text-pink-300';
          }
        }
      }

      function setBotOffset(nextVal) {
        AppState.options.botplayOffsetMs = clampBotOffset(nextVal);
        saveOptions();
        syncAllBotplayControls();
      }

      // 1. Inject QT Saw Attack, Shaders, and Botplay options into the Options panel
      const optionsPanel = document.getElementById('panel-options');
      if (optionsPanel && !document.getElementById('opt-qt-saw-mode')) {
        const targetList = optionsPanel.querySelector('.space-y-4, .space-y-3, .grid') || optionsPanel;
        if (!['insta-kill', 'damage', 'disabled'].includes(AppState.options.qtSawMode)) {
          AppState.options.qtSawMode = 'damage';
        }
        if (AppState.options.shadersEnabled === undefined) {
          AppState.options.shadersEnabled = true;
        }

        const sawRow = document.createElement('div');
        sawRow.className = 'flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 border border-slate-700 hover:border-rose-400/60 transition';
        sawRow.innerHTML = `
          <div>
            <div class="text-sm font-bold text-white">QT Saw Attack</div>
            <div class="text-xs text-slate-400">Chose how the saw attack functions from the QT Rewired mod</div>
          </div>
          <select id="opt-qt-saw-mode" class="px-2.5 py-1.5 rounded-lg bg-black border border-slate-600 text-xs font-mono-code font-bold text-rose-300 cursor-pointer">
            <option value="insta-kill">Insta-kill</option>
            <option value="damage">Damage</option>
            <option value="disabled">Disabled</option>
          </select>
        `;
        const sawSelect = sawRow.querySelector('#opt-qt-saw-mode');
        sawSelect.value = AppState.options.qtSawMode;
        sawSelect.addEventListener('change', (e) => {
          AppState.options.qtSawMode = e.target.value;
          saveOptions();
        });
        targetList.appendChild(sawRow);

        const shaderRow = document.createElement('label');
        shaderRow.className = 'flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 border border-slate-700 cursor-pointer hover:border-purple-400/60 transition';
        shaderRow.innerHTML = `
          <div>
            <div class="text-sm font-bold text-white">Shaders</div>
            <div class="text-xs text-slate-400">If this option is disabled, shaders for songs will not appear (item blending modes should still work)</div>
          </div>
          <input id="opt-shaders-enabled" type="checkbox" class="w-5 h-5 accent-purple-400 cursor-pointer">
        `;
        const shaderChk = shaderRow.querySelector('#opt-shaders-enabled');
        shaderChk.checked = AppState.options.shadersEnabled !== false;
        shaderChk.addEventListener('change', (e) => {
          AppState.options.shadersEnabled = Boolean(e.target.checked);
          saveOptions();
        });
        targetList.appendChild(shaderRow);

        const hbOpVal = Math.max(0, Math.min(100, Math.round(Number(AppState.options.healthBarOpacity ?? 100))));
        const hbOpRow = document.createElement('div');
        hbOpRow.className = 'p-3 rounded-xl bg-slate-900/90 border border-slate-700 space-y-1.5';
        hbOpRow.innerHTML = `
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-sm font-bold text-white">Change healthbar opacity</div>
              <div class="text-xs text-slate-400">Adjust visibility of the health bar and character icons (0%–100%)</div>
            </div>
            <span id="opt-healthbar-opacity-val" class="text-xs font-mono-code font-bold text-cyan-300">${hbOpVal}%</span>
          </div>
          <input id="opt-healthbar-opacity-slider" type="range" min="0" max="100" step="5" value="${hbOpVal}"
            class="w-full accent-cyan-400 cursor-pointer">
        `;
        const hbSlider = hbOpRow.querySelector('#opt-healthbar-opacity-slider');
        const hbLabel = hbOpRow.querySelector('#opt-healthbar-opacity-val');
        hbSlider.addEventListener('input', (e) => {
          const val = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
          AppState.options.healthBarOpacity = val;
          hbLabel.textContent = `${val}%`;
          saveOptions();
        });
        targetList.appendChild(hbOpRow);
      }

      if (optionsPanel && !document.getElementById('opt-botplay')) {
        const targetList = optionsPanel.querySelector('.space-y-4, .space-y-3, .grid') || optionsPanel;
        const row = document.createElement('label');
        row.className = 'flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 border border-slate-700 cursor-pointer hover:border-cyan-400/60 transition';
        row.innerHTML = `
          <div>
            <div class="text-sm font-bold text-white">Botplay Mode</div>
            <div class="text-xs text-slate-400">Auto-plays notes &amp; unlocks hit offset testing in the pause menu</div>
          </div>
          <input id="opt-botplay" type="checkbox" class="w-5 h-5 accent-cyan-400 cursor-pointer">
        `;
        targetList.appendChild(row);
        row.querySelector('#opt-botplay').addEventListener('change', (e) => {
          AppState.options.botplay = Boolean(e.target.checked);
          saveOptions();
          syncAllBotplayControls();
        });
      }

      // 2. Build the Pause Menu Side Panel for Botplay Hit Offset Testing
      const pauseModal = document.getElementById('modal-pause');
      if (pauseModal && !document.getElementById('pause-botplay-side-panel')) {
        pauseModal.classList.add('gap-4', 'flex-wrap', 'sm:flex-nowrap');
        const sidePanel = document.createElement('div');
        sidePanel.id = 'pause-botplay-side-panel';
        sidePanel.className = 'hidden w-full max-w-xs p-5 rounded-2xl bg-slate-950/95 border-2 border-cyan-400/70 shadow-2xl text-left space-y-4';
        sidePanel.innerHTML = `
          <div class="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div>
              <div class="text-[11px] font-mono-code uppercase tracking-wider text-cyan-400">Testing Tools</div>
              <h3 class="text-base font-extrabold text-white">Botplay Hit Offset</h3>
            </div>
            <span id="pause-botplay-timing-badge" class="text-xs font-mono-code font-bold text-cyan-300">0 ms (Exact)</span>
          </div>

          <p class="text-xs text-slate-400 leading-relaxed">
            Shift when the bot strikes notes relative to the chart timestamp. Negative hits <span class="text-amber-300 font-semibold">early</span>, positive hits <span class="text-pink-300 font-semibold">late</span>.
          </p>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label for="pause-botplay-offset-input" class="text-xs font-bold text-slate-300">Offset (ms)</label>
              <input id="pause-botplay-offset-input" type="number" min="-250" max="250" step="1" value="0"
                class="w-24 px-2.5 py-1 rounded-lg bg-black border border-slate-700 text-right font-mono-code text-sm text-white">
            </div>
            <input id="pause-botplay-offset-slider" type="range" min="-250" max="250" step="1" value="0"
              class="w-full accent-cyan-400 cursor-pointer">
            <div class="flex justify-between text-[10px] font-mono-code text-slate-500">
              <span>-250ms (Early)</span>
              <span>0ms</span>
              <span>+250ms (Late)</span>
            </div>
          </div>

          <div class="grid grid-cols-5 gap-1.5 pt-1">
            <button type="button" data-bot-offset="-60" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-code font-bold text-amber-300">-60</button>
            <button type="button" data-bot-offset="-20" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-code font-bold text-amber-200">-20</button>
            <button type="button" data-bot-offset="0" class="py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/60 text-[11px] font-mono-code font-bold text-cyan-200">0</button>
            <button type="button" data-bot-offset="20" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-code font-bold text-pink-200">+20</button>
            <button type="button" data-bot-offset="60" class="py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono-code font-bold text-pink-300">+60</button>
          </div>
        `;
        pauseModal.appendChild(sidePanel);

        sidePanel.querySelector('#pause-botplay-offset-slider').addEventListener('input', (e) => {
          setBotOffset(e.target.value);
        });
        sidePanel.querySelector('#pause-botplay-offset-input').addEventListener('change', (e) => {
          setBotOffset(e.target.value);
        });
        sidePanel.querySelectorAll('[data-bot-offset]').forEach(btn => {
          btn.addEventListener('click', () => setBotOffset(btn.dataset.botOffset));
        });
      }

      // Sync whenever pause or options open
      document.getElementById('btn-game-pause')?.addEventListener('click', syncAllBotplayControls);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || e.key === 'Enter') setTimeout(syncAllBotplayControls, 0);
      });
      syncAllBotplayControls();
    })();


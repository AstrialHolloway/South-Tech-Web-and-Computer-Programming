    // =========================================================================
    // 7. CUSTOM STAGE & CHARACTER RENDERERS + FNF ARROW RENDERING HELPERS
    // =========================================================================
    const ChartEventController = {
      activeEvents: new Map(),
      camera: {
        zoomOffset: 0,
        panX: 0,
        panY: 0,
        targetZoomOffset: 0,
        targetPanX: 0,
        targetPanY: 0,
        bumpZoom: 0,
        bumpStartSec: 0,
        bumpDuration: 0,
        bumpEase: null
      },

      reset(song = AppState.activeSong) {
        this.activeEvents.clear();
        this.camera.zoomOffset = 0;
        this.camera.panX = 0;
        this.camera.panY = 0;
        this.camera.targetZoomOffset = 0;
        this.camera.targetPanX = 0;
        this.camera.targetPanY = 0;
        this.camera.bumpZoom = 0;
        this.camera.bumpStartSec = 0;
        this.camera.bumpDuration = 0;
        this.camera.bumpEase = null;

        if (song && song.customStage && Array.isArray(song.customStage.items)) {
          for (const item of song.customStage.items) {
            if (item._eventOverride) {
              if (item._prevOpacity !== undefined) item.opacity = item._prevOpacity;
              if (item._prevDefaultAnimation !== undefined) item.defaultAnimation = item._prevDefaultAnimation;
              if (item._prevStartedAt !== undefined) item._startedAt = item._prevStartedAt;
              delete item._eventOverride;
              delete item._prevOpacity;
              delete item._prevDefaultAnimation;
              delete item._prevStartedAt;
              delete item._resetAnimOnEnd;
              delete item._prevAnimation;
            }
          }
        }
      },

      trigger(eventObj, nowSec = performance.now() / 1000, linePoses = {}) {
        if (!eventObj || !eventObj.type) return;
        const durationSec = Math.max(0, Number(eventObj.durationSec ?? eventObj.duration ?? 0) || 0);
        const endSec = durationSec > 0 ? nowSec + durationSec : null;
        const data = eventObj.data || eventObj;

        switch (eventObj.type) {
          case 'cameraZoom': {
            const rawDelta = Number(data.zoomOffset ?? data.zoomDelta ?? data.value ?? 0) || 0;
            const delta = Math.max(-(MAX_STAGE_CAMERA_ZOOM - MIN_STAGE_CAMERA_ZOOM), Math.min(MAX_STAGE_CAMERA_ZOOM - MIN_STAGE_CAMERA_ZOOM, rawDelta));
            this.camera.targetZoomOffset = delta;
            if (durationSec === 0) this.camera.zoomOffset = delta;
            this.activeEvents.set('cameraZoom', { type: 'cameraZoom', startSec: nowSec, endSec });
            break;
          }

          case 'cameraPan': {
            this.camera.targetPanX = Number(data.x ?? data.panX ?? 0) || 0;
            this.camera.targetPanY = Number(data.y ?? data.panY ?? 0) || 0;
            if (durationSec === 0) {
              this.camera.panX = this.camera.targetPanX;
              this.camera.panY = this.camera.targetPanY;
            }
            this.activeEvents.set('cameraPan', { type: 'cameraPan', startSec: nowSec, endSec });
            break;
          }

          case 'cameraFocus': {
            const target = data.target || data.focus || 'center';
            const song = AppState.activeSong;
            const camPositions = (song && song.customStage && song.customStage.cameraPositions) || {
              opponent: { x: 460, y: 360 },
              center: { x: 640, y: 360 },
              player: { x: 820, y: 360 }
            };
            const pos = camPositions[target] || camPositions.center || { x: 640, y: 360 };
            if (typeof CameraController !== 'undefined') {
              CameraController.targetX = Number.isFinite(Number(pos.x)) ? Number(pos.x) : 640;
              CameraController.targetY = Number.isFinite(Number(pos.y)) ? Number(pos.y) : 360;
              CameraController.isCenterFocus = target === 'center';
              if (durationSec === 0) {
                CameraController.x = CameraController.targetX;
                CameraController.y = CameraController.targetY;
              }
            }
            this.camera.targetPanX = 0;
            this.camera.targetPanY = 0;
            if (durationSec === 0) {
              this.camera.panX = 0;
              this.camera.panY = 0;
            }
            this.activeEvents.set('cameraPan', { type: 'cameraPan', startSec: nowSec, endSec });
            break;
          }

          case 'characterAnim': {
            const target = data.target || data.lineId || 'opponent';
            const animName = data.animation || data.anim;
            if (!animName) break;
            const isEditingCharacter = typeof AppState !== 'undefined' && AppState.screen === 'editor' &&
              typeof EditorState !== 'undefined' && EditorState.activeTab === 'char';
            if (isEditingCharacter) break;

            const poseEntry = linePoses[target] || (linePoses[target] = { pose: -1 });
            poseEntry.animation = animName;
            poseEntry.startedAt = nowSec;
            poseEntry.endTimeSec = durationSec > 0 ? durationSec : undefined;
            poseEntry.endSec = endSec || undefined;
            poseEntry.isEvent = true;
            poseEntry.forced = Boolean(data.forced);
            poseEntry.alt = Boolean(data.alt);
            delete poseEntry.finished;
            delete poseEntry.frameIndex;
            break;
          }

          case 'stageItemAnim': {
            const song = AppState.activeSong;
            const items = song && song.customStage && Array.isArray(song.customStage.items)
              ? song.customStage.items
              : [];
            const match = items.find(it => it.id === data.itemId || it.name === data.itemName);
            if (!match) break;

            if (!match._eventOverride) {
              match._prevDefaultAnimation = match.defaultAnimation;
              match._prevStartedAt = match._startedAt;
              match._eventOverride = true;
            }
            if (data.animation) {
              match._prevAnimation = match._prevDefaultAnimation ?? match.defaultAnimation;
              match.defaultAnimation = data.animation;
              match._startedAt = nowSec;
              match._resetAnimOnEnd = data.revertOnEnd !== false;
            }
            if (typeof data.opacity === 'number') {
              if (match._prevOpacity === undefined) match._prevOpacity = match.opacity;
              match.opacity = Math.max(0, Math.min(1, data.opacity));
            }
            this.activeEvents.set(`stageItem:${match.id}`, {
              type: 'stageItemAnim',
              startSec: nowSec,
              endSec,
              item: match
            });
            break;
          }

          case 'stageTheme': {
            if (AppState.activeSong && AppState.activeSong.customStage && data.theme) {
              AppState.activeSong.customStage.theme = data.theme;
            }
            break;
          }

          case 'videoEvent': {
            if (typeof EventVideoController !== 'undefined' && typeof EventVideoController.trigger === 'function') {
              EventVideoController.trigger(data, nowSec);
            }
            break;
          }

          default:
            break;
        }
      },

      update(nowSec = performance.now() / 1000, dt = 1 / 60) {
        for (const [key, ev] of this.activeEvents.entries()) {
          if (ev.endSec !== null && nowSec >= ev.endSec) {
            if (ev.type === 'cameraZoom') this.camera.targetZoomOffset = 0;
            if (ev.type === 'cameraPan') {
              this.camera.targetPanX = 0;
              this.camera.targetPanY = 0;
            }
            if (ev.type === 'stageItemAnim' && ev.item && ev.item._eventOverride) {
              if (ev.item._prevOpacity !== undefined) ev.item.opacity = ev.item._prevOpacity;
              if (ev.item._resetAnimOnEnd && ev.item._prevDefaultAnimation !== undefined) {
                ev.item.defaultAnimation = ev.item._prevDefaultAnimation;
                ev.item._startedAt = ev.item._prevStartedAt ?? nowSec;
              }
              delete ev.item._eventOverride;
              delete ev.item._prevOpacity;
              delete ev.item._prevDefaultAnimation;
              delete ev.item._prevStartedAt;
              delete ev.item._resetAnimOnEnd;
              delete ev.item._prevAnimation;
            }
            this.activeEvents.delete(key);
          }
        }

        const camSpeed = typeof getStageCamSpeed === 'function' ? getStageCamSpeed(AppState.activeSong) : 8;
        const lerpRate = Math.min(1, Math.max(0, 1 - Math.exp(-camSpeed * dt)));
        const maxZoomDelta = MAX_STAGE_CAMERA_ZOOM - MIN_STAGE_CAMERA_ZOOM;
        this.camera.targetZoomOffset = Math.max(-maxZoomDelta, Math.min(maxZoomDelta, this.camera.targetZoomOffset));
        let bumpOffset = 0;
        if (this.camera.bumpDuration > 0 && Math.abs(this.camera.bumpZoom) > 0.0001) {
          const rawT = Math.max(0, Math.min(1, (nowSec - this.camera.bumpStartSec) / this.camera.bumpDuration));
          const easedT = typeof this.camera.bumpEase === 'function' ? this.camera.bumpEase(rawT) : rawT;
          bumpOffset = this.camera.bumpZoom * (1 - easedT);
          if (rawT >= 1) {
            this.camera.bumpZoom = 0;
            this.camera.bumpDuration = 0;
          }
        }
        this.camera.zoomOffset += (this.camera.targetZoomOffset - this.camera.zoomOffset) * lerpRate;
        this.camera.zoomOffset = Math.max(-maxZoomDelta, Math.min(maxZoomDelta, this.camera.zoomOffset + bumpOffset));
        this.camera.panX += (this.camera.targetPanX - this.camera.panX) * lerpRate;
        this.camera.panY += (this.camera.targetPanY - this.camera.panY) * lerpRate;
      }
    };
    function createSkidAndPumpParts() {
      return [
        // Pump (Bottom / Base character in dark suit with pumpkin head)
        { id: 'sp-pump-leg-l', type: 'shape', shape: 'square', name: 'Pump Left Leg', partGroup: 'legL', x: -16, y: 45, scaleX: 0.22, scaleY: 0.50, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-leg-r', type: 'shape', shape: 'square', name: 'Pump Right Leg', partGroup: 'legR', x: 16, y: 45, scaleX: 0.22, scaleY: 0.50, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-arm-l', type: 'shape', shape: 'square', name: 'Pump Left Arm', partGroup: 'armL', x: -38, y: -4, scaleX: 0.16, scaleY: 0.42, rotation: 22, cornerRadius: 6, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-arm-r', type: 'shape', shape: 'square', name: 'Pump Right Arm', partGroup: 'armR', x: 38, y: -4, scaleX: 0.16, scaleY: 0.42, rotation: -22, cornerRadius: 6, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-body', type: 'shape', shape: 'square', name: 'Pump Suit', partGroup: 'torso', x: 0, y: 2, scaleX: 0.62, scaleY: 0.52, rotation: 0, cornerRadius: 12, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-shirt', type: 'shape', shape: 'triangle', name: 'Pump White Shirt', partGroup: 'torso', x: 0, y: -12, scaleX: 0.24, scaleY: 0.24, rotation: 180, cornerRadius: 0, opacity: 1, fillColor: '#ffffff', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-head', type: 'shape', shape: 'circle', name: 'Pump Pumpkin Head', partGroup: 'head', x: 0, y: -48, scaleX: 0.62, scaleY: 0.54, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#f97316', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-eye-l', type: 'shape', shape: 'triangle', name: 'Pump Left Eye', partGroup: 'head', x: -11, y: -52, scaleX: 0.12, scaleY: 0.12, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#fde047', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-eye-r', type: 'shape', shape: 'triangle', name: 'Pump Right Eye', partGroup: 'head', x: 11, y: -52, scaleX: 0.12, scaleY: 0.12, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#fde047', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-pump-mouth', type: 'shape', shape: 'arc', name: 'Pump Grin', partGroup: 'head', x: 0, y: -42, scaleX: 0.24, scaleY: 0.16, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#fde047', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: true, cropDir: 'bottom', poseVis: 'all' },

        // Skid (Riding on Pump's shoulders in skeleton costume & skull mask!)
        { id: 'sp-skid-arm-l', type: 'shape', shape: 'square', name: 'Skid Left Arm', partGroup: 'armL', x: -28, y: -96, scaleX: 0.13, scaleY: 0.34, rotation: 40, cornerRadius: 5, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-arm-r', type: 'shape', shape: 'square', name: 'Skid Right Arm', partGroup: 'armR', x: 28, y: -96, scaleX: 0.13, scaleY: 0.34, rotation: -40, cornerRadius: 5, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-body', type: 'shape', shape: 'square', name: 'Skid Skeleton Torso', partGroup: 'topRider', x: 0, y: -92, scaleX: 0.42, scaleY: 0.36, rotation: 0, cornerRadius: 10, opacity: 1, fillColor: '#18181b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-rib1', type: 'shape', shape: 'line', name: 'Skid Rib Top', partGroup: 'topRider', x: 0, y: -96, scaleX: 0.24, scaleY: 1, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ffffff', strokeColor: '#ffffff', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-rib2', type: 'shape', shape: 'line', name: 'Skid Rib Bottom', partGroup: 'topRider', x: 0, y: -88, scaleX: 0.20, scaleY: 1, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ffffff', strokeColor: '#ffffff', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-head', type: 'shape', shape: 'circle', name: 'Skid Skull Mask', partGroup: 'topHead', x: 0, y: -130, scaleX: 0.50, scaleY: 0.46, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ffffff', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-eye-l', type: 'shape', shape: 'circle', name: 'Skid Left Eye', partGroup: 'topHead', x: -10, y: -132, scaleX: 0.13, scaleY: 0.15, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-eye-r', type: 'shape', shape: 'circle', name: 'Skid Right Eye', partGroup: 'topHead', x: 10, y: -132, scaleX: 0.13, scaleY: 0.15, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'sp-skid-mouth', type: 'shape', shape: 'arc', name: 'Skid Smile', partGroup: 'topHead', x: 0, y: -124, scaleX: 0.20, scaleY: 0.14, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: true, cropDir: 'bottom', poseVis: 'all' }
      ];
    }

    function isSkidAndPumpSong(song) {
      return Boolean(song && (song.style === 'fresh' || (song.opponent && song.opponent.toLowerCase().includes('skid'))));
    }

    function isDaddyDearestSong(song) {
      return Boolean(song && (song.style === 'bopeebo' || song.style === 'dad' || (song.opponent && song.opponent.toLowerCase().includes('daddy'))));
    }

    // Lightning state for the Spooky Basement stage
    const SpookyStageState = {
      flashAlpha: 0,
      nextStrikeTime: 0
    };

    function updateSpookyLightning(nowSec) {
      if (SpookyStageState.nextStrikeTime === 0) {
        SpookyStageState.nextStrikeTime = nowSec + 2.5;
      }
      if (nowSec >= SpookyStageState.nextStrikeTime) {
        SpookyStageState.flashAlpha = 1.0;
        SpookyStageState.nextStrikeTime = nowSec + 4.5 + Math.random() * 5.5;
        if (typeof AppState !== 'undefined' && AppState.activeSong && typeof GameState !== 'undefined' && GameState.linePoses && typeof triggerGfReactionAnimation === 'function') {
          triggerGfReactionAnimation(AppState.activeSong, 'Fear', GameState.linePoses, 1.4);
        }
      } else if (SpookyStageState.flashAlpha > 0) {
        SpookyStageState.flashAlpha = Math.max(0, SpookyStageState.flashAlpha - 0.035);
      }
      return SpookyStageState.flashAlpha;
    }

    function createDefaultCharacterParts(role, song = AppState.activeSong) {
      if (role === 'spooky' || (role !== 'player' && role !== 'bf' && role !== 'dad' && isSkidAndPumpSong(song))) {
        return createSkidAndPumpParts();
      }
      if (role === 'player' || role === 'bf') {
        return [
          { id: 'bf-shoe-l', type: 'shape', shape: 'square', name: 'Left Shoe', partGroup: 'legL', x: -20, y: 59, scaleX: 0.28, scaleY: 0.22, rotation: 0, cornerRadius: 8, opacity: 1, fillColor: '#ff2a85', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-shoe-r', type: 'shape', shape: 'square', name: 'Right Shoe', partGroup: 'legR', x: 20, y: 59, scaleX: 0.28, scaleY: 0.22, rotation: 0, cornerRadius: 8, opacity: 1, fillColor: '#ff2a85', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-jeans', type: 'shape', shape: 'square', name: 'Baggy Jeans', partGroup: 'legL', x: 0, y: 33, scaleX: 0.56, scaleY: 0.42, rotation: 0, cornerRadius: 10, opacity: 1, fillColor: '#2563eb', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-arm-r', type: 'shape', shape: 'square', name: 'Right Sleeve', partGroup: 'armR', x: 34, y: -6, scaleX: 0.18, scaleY: 0.34, rotation: -15, cornerRadius: 8, opacity: 1, fillColor: '#ffffff', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-shirt', type: 'shape', shape: 'square', name: 'White Tee', partGroup: 'torso', x: 0, y: -8, scaleX: 0.60, scaleY: 0.48, rotation: 0, cornerRadius: 12, opacity: 1, fillColor: '#ffffff', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-emblem', type: 'shape', shape: 'arc', name: 'Shirt Emblem Ring', partGroup: 'torso', x: 0, y: -8, scaleX: 0.22, scaleY: 0.22, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ff2a85', strokeColor: '#ff2a85', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-head', type: 'shape', shape: 'circle', name: 'Head', partGroup: 'head', x: 0, y: -64, scaleX: 0.68, scaleY: 0.68, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ffd5b8', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-hair-crown', type: 'shape', shape: 'polygon', name: 'Spiky Cyan Hair', partGroup: 'head', x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#00f0ff', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all', points: [[-36, -68], [-46, -92], [-18, -94], [-8, -112], [14, -95], [42, -90], [34, -64]] },
          { id: 'bf-cap', type: 'shape', shape: 'circle', name: 'Red Cap Dome', partGroup: 'head', x: 0, y: -76, scaleX: 0.64, scaleY: 0.64, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ff2a85', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: true, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-cap-brim', type: 'shape', shape: 'square', name: 'Cap Brim', partGroup: 'head', x: 31, y: -78, scaleX: 0.34, scaleY: 0.12, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#38bdf8', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-eye-l', type: 'shape', shape: 'circle', name: 'Left Eye', partGroup: 'head', x: -12, y: -62, scaleX: 0.08, scaleY: 0.08, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'normal' },
          { id: 'bf-eye-r', type: 'shape', shape: 'circle', name: 'Right Eye', partGroup: 'head', x: 8, y: -62, scaleX: 0.08, scaleY: 0.08, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'normal' },
          { id: 'bf-miss-eye-l', type: 'shape', shape: 'star', name: 'Miss Eye Left (X)', partGroup: 'head', x: -12, y: -62, scaleX: 0.14, scaleY: 0.14, rotation: 45, cornerRadius: 0, opacity: 1, fillColor: '#a855f7', strokeColor: '#a855f7', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'miss' },
          { id: 'bf-miss-eye-r', type: 'shape', shape: 'star', name: 'Miss Eye Right (X)', partGroup: 'head', x: 8, y: -62, scaleX: 0.14, scaleY: 0.14, rotation: 45, cornerRadius: 0, opacity: 1, fillColor: '#a855f7', strokeColor: '#a855f7', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'miss' },
          { id: 'bf-mouth-sing', type: 'shape', shape: 'circle', name: 'Singing Mouth', partGroup: 'head', x: -2, y: -48, scaleX: 0.16, scaleY: 0.16, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ff3355', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 3, cropped: false, cropDir: 'top', poseVis: 'sing' },
          { id: 'bf-mic-handle', type: 'shape', shape: 'square', name: 'Mic Handle', partGroup: 'armL', x: -46, y: -12, scaleX: 0.12, scaleY: 0.28, rotation: 0, cornerRadius: 4, opacity: 1, fillColor: '#94a3b8', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
          { id: 'bf-mic-head', type: 'shape', shape: 'circle', name: 'Mic Grille', partGroup: 'armL', x: -46, y: -30, scaleX: 0.20, scaleY: 0.20, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#334155', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' }
        ];
      }
      return [
        { id: 'opp-leg-l', type: 'shape', shape: 'square', name: 'Left Leg', partGroup: 'legL', x: -17, y: 41, scaleX: 0.22, scaleY: 0.62, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#1e1b4b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-leg-r', type: 'shape', shape: 'square', name: 'Right Leg', partGroup: 'legR', x: 17, y: 41, scaleX: 0.22, scaleY: 0.62, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#1e1b4b', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-arm-l', type: 'shape', shape: 'square', name: 'Left Arm', partGroup: 'armL', x: -44, y: -18, scaleX: 0.18, scaleY: 0.56, rotation: 10, cornerRadius: 8, opacity: 1, fillColor: '#312e81', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-arm-r', type: 'shape', shape: 'square', name: 'Right Arm (Mic)', partGroup: 'armR', x: 46, y: -22, scaleX: 0.18, scaleY: 0.52, rotation: -18, cornerRadius: 8, opacity: 1, fillColor: '#312e81', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-mic-head', type: 'shape', shape: 'circle', name: 'Opponent Mic', partGroup: 'armR', x: 54, y: -50, scaleX: 0.18, scaleY: 0.18, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#334155', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-jacket', type: 'shape', shape: 'square', name: 'Rockstar Jacket', partGroup: 'torso', x: 0, y: -20, scaleX: 0.76, scaleY: 0.72, rotation: 0, cornerRadius: 14, opacity: 1, fillColor: '#312e81', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-chest', type: 'shape', shape: 'square', name: 'Torso Shirtless', partGroup: 'torso', x: 0, y: -21, scaleX: 0.32, scaleY: 0.66, rotation: 0, cornerRadius: 6, opacity: 1, fillColor: '#d8b4fe', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-chain', type: 'shape', shape: 'arc', name: 'Gold Chain', partGroup: 'torso', x: 0, y: -34, scaleX: 0.28, scaleY: 0.28, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ffe600', strokeColor: '#ffe600', hasOutline: true, strokeWidth: 4, cropped: true, cropDir: 'bottom', poseVis: 'all' },
        { id: 'opp-head', type: 'shape', shape: 'square', name: 'Head', partGroup: 'head', x: 0, y: -84, scaleX: 0.56, scaleY: 0.56, rotation: 0, cornerRadius: 18, opacity: 1, fillColor: '#d8b4fe', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-hair-crown', type: 'shape', shape: 'polygon', name: 'Devilish Purple Hair', partGroup: 'head', x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#7e22ce', strokeColor: '#0b0814', hasOutline: true, strokeWidth: 4, cropped: false, cropDir: 'top', poseVis: 'all', points: [[-34, -95], [-42, -132], [-10, -124], [0, -142], [16, -124], [42, -130], [34, -95]] },
        { id: 'opp-eye-l', type: 'shape', shape: 'circle', name: 'Left Eye', partGroup: 'head', x: -11, y: -86, scaleX: 0.10, scaleY: 0.10, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ff2a85', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-eye-r', type: 'shape', shape: 'circle', name: 'Right Eye', partGroup: 'head', x: 11, y: -86, scaleX: 0.10, scaleY: 0.10, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#ff2a85', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'all' },
        { id: 'opp-mouth', type: 'shape', shape: 'circle', name: 'Singing Mouth', partGroup: 'head', x: 0, y: -68, scaleX: 0.24, scaleY: 0.18, rotation: 0, cornerRadius: 0, opacity: 1, fillColor: '#0b0814', strokeColor: '#0b0814', hasOutline: false, strokeWidth: 2, cropped: false, cropDir: 'top', poseVis: 'sing' }
      ];
    }

    const MIN_STAGE_CAMERA_ZOOM = 0.2;
    const MAX_STAGE_CAMERA_ZOOM = 3;
    const DEFAULT_STAGE_CAMERA_ZOOM = 1;

    function clampStageCameraZoom(value) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return DEFAULT_STAGE_CAMERA_ZOOM;
      return Math.round(Math.min(MAX_STAGE_CAMERA_ZOOM, Math.max(MIN_STAGE_CAMERA_ZOOM, numeric)) * 1000) / 1000;
    }

    function getStageCameraZoom(song = AppState.activeSong) {
      const candidates = [
        song && song.customStage && song.customStage.cameraZoom,
        song && song.cameraZoom,
        song && song.defaultCamZoom
      ];
      for (const raw of candidates) {
        const zoom = Number(raw);
        if (Number.isFinite(zoom) && zoom > 0) {
          return clampStageCameraZoom(zoom);
        }
      }
      return DEFAULT_STAGE_CAMERA_ZOOM;
    }

    function createDefaultStageData(song = AppState.activeSong) {
      const theme = isSkidAndPumpSong(song) ? 'basement' : isDaddyDearestSong(song) ? 'main' : 'auto';
      const items = [
        {
          id: 'bg-sky',
          type: 'builtInBg',
          name: theme === 'basement' ? 'Spooky Basement Backdrop' : theme === 'main' ? 'Main Stage Backdrop' : 'Stage Backdrop & Spotlights',
          x: 640,
          y: 360,
          scaleX: 1,
          scaleY: 1,
          opacity: 1
        },

        {
          id: 'char-opponent',
          type: 'character',
          role: 'opponent',
          name: 'Opponent Character',
          x: 256,
          y: 518,
          scaleX: 1,
          scaleY: 1,
          opacity: 1
        },
        {
          id: 'char-player',
          type: 'character',
          role: 'player',
          name: 'Player Character (BF)',
          x: 1024,
          y: 518,
          scaleX: 1,
          scaleY: 1,
          opacity: 1
        }
      ];
      getSongStrumLines(song).forEach((line, index) => {
        if (line.id === 'opponent' || line.id === 'player') return;
        items.push({
          id: `char-${line.id}`,
          type: 'character',
          role: 'custom',
          lineId: line.id,
          name: `${getStrumLineDisplayName(line, index)} Character`,
          x: (line.x ?? 0.5) * 1280,
          y: 518,
          scaleX: 1,
          scaleY: 1,
          opacity: 1
        });
      });
      const legacy = Boolean(song && song.isLegacyCamera);
      if (legacy) {
        return {
          modified: false,
          theme,
          allowCameraMovement: false,
          cameraZoom: getStageCameraZoom(song),
          cameraPositions: {
            opponent: { x: 460, y: 360 },
            center: { x: 640, y: 360 },
            player: { x: 820, y: 360 }
          },
          items
        };
      }
      return {
        cameraSystemVersion: 2,
        cameraMode: 'vslice',
        modified: false,
        theme,
        allowCameraMovement: true,
        cameraZoom: getStageCameraZoom(song),
        charCameraOffsets: {
          opponent: { x: 150, y: -100 },
          player: { x: -100, y: -100 },
          gf: { x: 0, y: 0 }
        },
        items
      };
    }

    const imageAssetCache = new Map();
    const spriteFrameCache = new Map();
    const MAX_CACHED_SPRITE_FRAMES = 1000;

    function dataUrlToBlobUrl(dataUrl) {
      try {
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) return dataUrl;
        const header = dataUrl.slice(0, commaIdx);
        const mimeMatch = /^data:([^;]+)/.exec(header);
        const mime = mimeMatch ? mimeMatch[1] : 'image/png';
        const b64 = dataUrl.slice(commaIdx + 1);
        const binStr = atob(b64);
        const len = binStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type: mime }));
      } catch (e) {
        return dataUrl;
      }
    }

    function getImageAsset(url) {
      if (!url || typeof url !== 'string' || /^https?:\/\/(?:www\.)?github\.com\/?$/i.test(url.trim())) {
        return { image: new Image(), loaded: false, failed: true };
      }
      if (typeof url !== 'string' || !url) return null;
      const cacheKey = url.length > 2048 ? `${url.length}:${url.slice(0, 64)}:${url.slice(-64)}` : normalizeGitHubAudioUrl(url);
      let asset = imageAssetCache.get(cacheKey);
      if (!asset) {
        const resolvedUrl = url.startsWith('data:') && url.length > 1024 * 1024
          ? dataUrlToBlobUrl(url)
          : normalizeGitHubAudioUrl(url);
        const image = new Image();
        image.decoding = 'async';
        asset = {
          image,
          cacheKey,
          loaded: false,
          failed: false,
          bitmap: null,
          stageBitmap: null,
          isLarge: false
        };
        image.onload = () => {
          asset.loaded = true;
          const w = image.naturalWidth || 0;
          const h = image.naturalHeight || 0;
          // Treat anything over 4096px or >16MP as a large texture to avoid GPU stalls
          if (w > 4096 || h > 4096 || (w * h) > 16777216) {
            asset.isLarge = true;
          }
          if (window.createImageBitmap) {
            if (!asset.isLarge) {
              createImageBitmap(image)
                .then(bm => { asset.bitmap = bm; })
                .catch(() => {});
            } else {
              // Create a downscaled max-2048px bitmap for standalone stage images
              const scale = Math.min(1, 2048 / Math.max(w, h));
              const targetW = Math.max(1, Math.round(w * scale));
              const targetH = Math.max(1, Math.round(h * scale));
              createImageBitmap(image, { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'medium' })
                .then(bm => { asset.stageBitmap = bm; })
                .catch(() => {});
            }
          }
        };
        image.onerror = () => { asset.failed = true; };
        image.src = resolvedUrl;
        imageAssetCache.set(cacheKey, asset);
      }
      return asset;
    }

    function getCachedSpriteFrame(asset, frame) {
      const isRotated = Boolean(frame.rotated);
      const srcW = Number.isFinite(frame.rawWidth) ? frame.rawWidth : (isRotated ? frame.height : frame.width);
      const srcH = Number.isFinite(frame.rawHeight) ? frame.rawHeight : (isRotated ? frame.width : frame.height);
      const outW = isRotated ? srcH : srcW;
      const outH = isRotated ? srcW : srcH;
      const frameKey = `${asset.cacheKey}|${frame.x},${frame.y},${srcW},${srcH},${isRotated ? 1 : 0}`;
      let cached = spriteFrameCache.get(frameKey);
      if (cached) {
        spriteFrameCache.delete(frameKey);
        spriteFrameCache.set(frameKey, cached);
        return cached;
      }
      if (spriteFrameCache.size >= MAX_CACHED_SPRITE_FRAMES) {
        const oldestKey = spriteFrameCache.keys().next().value;
        spriteFrameCache.delete(oldestKey);
      }
      const offCanvas = document.createElement('canvas');
      offCanvas.width = outW;
      offCanvas.height = outH;
      const offCtx = offCanvas.getContext('2d', { alpha: true });
      if (isRotated) {
        offCtx.save();
        offCtx.translate(0, outH);
        offCtx.rotate(-Math.PI / 2);
        offCtx.drawImage(
          asset.bitmap || asset.image,
          frame.x, frame.y, srcW, srcH,
          0, 0, srcW, srcH
        );
        offCtx.restore();
      } else {
        offCtx.drawImage(
          asset.bitmap || asset.image,
          frame.x, frame.y, srcW, srcH,
          0, 0, outW, outH
        );
      }
      spriteFrameCache.set(frameKey, offCanvas);
      return offCanvas;
    }

    function getCharacterSpriteSheet(song, target) {
      const sheets = song && song.customCharacters && song.customCharacters.spriteSheets;
      return sheets && sheets[target] && typeof sheets[target] === 'object' ? sheets[target] : null;
    }

    function getAllCharacterSheetSources(sheet) {
      if (!sheet || typeof sheet !== 'object') return [];
      const linked = Array.isArray(sheet.linkedSheets)
        ? sheet.linkedSheets.filter(s => s && typeof s === 'object' && s.animations)
        : [];
      return [sheet, ...linked];
    }

    function getMergedSheetAnimations(sheet) {
      const merged = {};
      const sources = getAllCharacterSheetSources(sheet);

      for (let i = sources.length - 1; i >= 0; i--) {
        const src = sources[i];
        if (!src.animations || typeof src.animations !== 'object') continue;

        Object.entries(src.animations).forEach(([animName, frames]) => {
          if (Array.isArray(frames)) {
            merged[animName] = frames;
          }
        });
      }

      return merged;
    }

    function preloadAllCharacterSheets(song = AppState.activeSong) {
      const sheets = song && song.customCharacters && song.customCharacters.spriteSheets;
      if (!sheets || typeof sheets !== 'object') return Promise.resolve();
      const jobs = [];
      const queueSrc = src => {
        if (!src || !src.pngUrl) return;
        const asset = getImageAsset(src.pngUrl);
        if (asset && !asset.loaded && asset.image && typeof asset.image.decode === 'function') {
          jobs.push(asset.image.decode().catch(() => {}));
        }
      };
      Object.values(sheets).forEach(sheet => {
        getAllCharacterSheetSources(sheet).forEach(queueSrc);
        if (Array.isArray(sheet?.attachments)) {
          sheet.attachments.forEach(att => getAllCharacterSheetSources(att).forEach(queueSrc));
        }
      });
      return jobs.length ? Promise.all(jobs) : Promise.resolve();
    }

    function drawCharacterSpriteAttachments(ctx, sheet, x, y, scaleX, scaleY, opacity, nowSec, charId, shader, aboveCharacter, skipShader = false) {
      if (!sheet || !Array.isArray(sheet.attachments) || !sheet.attachments.length) return;
      const safeNow = Number.isFinite(nowSec) ? nowSec : performance.now() / 1000;
      const isEditingChar = typeof AppState !== 'undefined' && AppState.screen === 'editor' &&
        typeof EditorState !== 'undefined' && EditorState.activeTab === 'char';

      sheet.attachments.forEach(att => {
        if (!att || !att.pngUrl || !att.animations) return;
        if (Boolean(att.aboveCharacter) !== Boolean(aboveCharacter)) return;
        const animKeys = Object.keys(att.animations).filter(k => Array.isArray(att.animations[k]) && att.animations[k].length > 0);
        if (!animKeys.length) return;

        let activeAnim = att._activeAnimation && animKeys.includes(att._activeAnimation)
          ? att._activeAnimation
          : (att.defaultAnimation && animKeys.includes(att.defaultAnimation) ? att.defaultAnimation : animKeys[0]);
        let frames = att.animations[activeAnim];
        const settings = (att.animationSettings && att.animationSettings[activeAnim]) || {};
        const fps = Number.isFinite(Number(settings.fps)) && settings.fps > 0
          ? Number(settings.fps)
          : (Number.isFinite(Number(att.frameRate)) && att.frameRate > 0 ? Number(att.frameRate) : 24);
        const isLooped = att._activeAnimation
          ? Boolean(att._activeLooping)
          : (att.looping !== false);

        const startedAt = Number.isFinite(att._startedAt) ? att._startedAt : safeNow;
        const elapsed = Math.max(0, safeNow - startedAt);
        let rawIndex = Math.floor(elapsed * fps);

        if (!isEditingChar && att._activeAnimation && att._revertToIdle && !isLooped && rawIndex >= frames.length) {
          delete att._activeAnimation;
          delete att._activeLooping;
          delete att._revertToIdle;
          att._startedAt = safeNow;
          activeAnim = att.defaultAnimation && animKeys.includes(att.defaultAnimation) ? att.defaultAnimation : animKeys[0];
          frames = att.animations[activeAnim];
          rawIndex = 0;
        }

        const frameIndex = att._holdFirstFrame
          ? 0
          : isLooped
            ? ((rawIndex % frames.length) + frames.length) % frames.length
            : Math.min(frames.length - 1, Math.max(0, rawIndex));

        const attX = x + (Number(att.offsetX) || 0) * (scaleX || 1);
        const attY = y + (Number(att.offsetY) || 0) * (scaleY || 1);
        const attLinePose = {
          pose: -1,
          animation: activeAnim,
          frameIndex,
          revertToIdle: false
        };
        const resolvedAttShader = skipShader
          ? null
          : ((hasActiveShader(shader) ? shader : null) ||
             (att && hasActiveShader(att.shader) ? att.shader : null) ||
             (sheet && hasActiveShader(sheet.shader) ? sheet.shader : null));

        drawSpriteSheetCharacter(
          ctx, att, attX, attY, -1,
          scaleX || 1, scaleY || 1,
          opacity, safeNow, attLinePose, false, false,
          `${charId}:att:${att.id || att.name}`,
          resolvedAttShader,
          skipShader
        );
      });
    }

    function resolveAnimationSourceSheet(sheet, animationName) {
      const sources = getAllCharacterSheetSources(sheet);

      for (const src of sources) {
        if (
          src.animations &&
          Object.prototype.hasOwnProperty.call(src.animations, animationName) &&
          Array.isArray(src.animations[animationName])
        ) {
          return src;
        }
      }

      return sheet;
    }

    function resolveDancePairNames(sheet, alt = false) {
      const mergedAnimations = getMergedSheetAnimations(sheet);
      const names = Object.keys(mergedAnimations).filter(
        k => Array.isArray(mergedAnimations[k]) && mergedAnimations[k].length > 0
      );
      if (!names.length) return null;

      const findByNorm = candidates => {
        for (const cand of candidates) {
          const target = cand.toLowerCase().replace(/[\s_-]+/g, '');
          const hit = names.find(n => n.toLowerCase().replace(/[\s_-]+/g, '') === target);
          if (hit) return hit;
        }
        return '';
      };

      if (alt) {
        const leftAlt = findByNorm(['danceLeft-alt', 'danceLeftAlt', 'dance left alt', 'dance_left_alt']);
        const rightAlt = findByNorm(['danceRight-alt', 'danceRightAlt', 'dance right alt', 'dance_right_alt']);
        if (leftAlt && rightAlt) return { left: leftAlt, right: rightAlt };
      }

      const left = findByNorm(['danceLeft', 'dance left', 'dance_left']);
      const right = findByNorm(['danceRight', 'dance right', 'dance_right']);
      if (left && right) return { left, right };
      return null;
    }

    function getSpriteAnimationName(sheet, pose, alt = false, missLane = null, danceDir = null, customSuffix = '') {
      const animations = getMergedSheetAnimations(sheet);
      if (!animations || !Object.keys(animations).length) return '';
      if (customSuffix && pose >= 0 && pose <= 3) {
        const dir = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][pose];
        const sfx = customSuffix.startsWith('-') ? customSuffix : `-${customSuffix}`;
        const plain = sfx.slice(1);
        const validKeys = Object.keys(animations).filter(name => Array.isArray(animations[name]) && animations[name].length);
        const suffixCandidates = [
          `${dir}${sfx}`,
          `${dir}_${plain}`,
          `${dir} ${plain}`,
          `${dir}${plain}`
        ];
        for (const cand of suffixCandidates) {
          if (Array.isArray(animations[cand]) && animations[cand].length) return cand;
        }
        for (const lc of suffixCandidates.map(c => c.toLowerCase())) {
          const hit = validKeys.find(k => k.toLowerCase() === lc);
          if (hit) return hit;
        }
      }
      if (pose === -1) {
        const dancePair = resolveDancePairNames(sheet, alt);
        if (dancePair) {
          return danceDir === 'right' ? dancePair.right : dancePair.left;
        }
      }
      if (pose === 4) {
        const laneIdx = missLane ?? 0;
        const missDir = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][laneIdx];
        const dirWord = ['LEFT', 'DOWN', 'UP', 'RIGHT'][laneIdx];
        const standardMisses = [
          `${missDir}miss`, `${missDir}Miss`, `${missDir}-miss`, `${missDir}_miss`, `${missDir} miss`,
          'miss', 'singLEFTmiss', 'singDOWNmiss', 'singUPmiss', 'singRIGHTmiss'
        ];
        const missCandidates = alt
          ? [
              `${missDir}miss-alt`, `${missDir}miss_alt`, `${missDir}miss alt`,
              `${missDir}-alt-miss`, `${missDir}_alt_miss`, `${missDir}AltMiss`, `${missDir}MissAlt`,
              `alt${missDir}miss`, 'miss-alt', 'miss_alt', 'alt-miss',
              ...standardMisses
            ]
          : standardMisses;
        const validKeys = Object.keys(animations).filter(name => Array.isArray(animations[name]) && animations[name].length);
        for (const candidate of missCandidates) {
          if (candidate && Array.isArray(animations[candidate]) && animations[candidate].length) return candidate;
        }
        for (const lc of missCandidates.map(c => c.toLowerCase())) {
          const match = validKeys.find(key => key.toLowerCase() === lc);
          if (match) return match;
        }
        // Fallback: match any animation key containing both the direction (LEFT/DOWN/UP/RIGHT) and "miss"
        const fuzzyMiss = validKeys.find(key => {
          const upper = key.toUpperCase();
          return upper.includes('MISS') && upper.includes(dirWord) && (!alt || upper.includes('ALT'));
        }) || validKeys.find(key => {
          const upper = key.toUpperCase();
          return upper.includes('MISS') && upper.includes(dirWord);
        }) || validKeys.find(key => key.toUpperCase().includes('MISS'));
        if (fuzzyMiss) return fuzzyMiss;
        return validKeys[0] || '';
      }
      const direction = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][pose];
      const base = pose >= 0 && pose <= 3 ? direction : 'idle';
      const candidates = alt
        ? (direction
            ? [`${direction}-alt`, `${direction}_alt`, `${direction} alt`, `alt${direction}`, direction]
            : ['idle-alt', 'idle_alt', 'idle alt', 'alt-idle', 'alt_idle', 'alt idle', 'altIdle', 'idleAlt', 'altidle', 'idle', sheet.previewAnimation])
        : [base, base.toLowerCase(), sheet.previewAnimation];
      const validKeys = Object.keys(animations).filter(name => Array.isArray(animations[name]) && animations[name].length);
      for (const candidate of candidates) {
        if (candidate && Array.isArray(animations[candidate]) && animations[candidate].length) return candidate;
      }
      const lowerCandidates = candidates.filter(Boolean).map(c => c.toLowerCase());
      for (const lc of lowerCandidates) {
        const match = validKeys.find(key => key.toLowerCase() === lc);
        if (match) return match;
      }
      return validKeys[0] || '';
    }

    function parseAnimateTextureAtlas(animJsonRaw, spritemapJsonRaw, pngUrl) {
      const animData = typeof animJsonRaw === 'string' ? JSON.parse(animJsonRaw.replace(/^\uFEFF/, '')) : animJsonRaw;
      const mapData = typeof spritemapJsonRaw === 'string' ? JSON.parse(spritemapJsonRaw.replace(/^\uFEFF/, '')) : spritemapJsonRaw;

      const sprites = {};
      const spritelist = mapData && mapData.ATLAS && Array.isArray(mapData.ATLAS.SPRITES)
        ? mapData.ATLAS.SPRITES
        : [];
      spritelist.forEach(entry => {
        const sp = entry && entry.SPRITE;
        if (!sp || !sp.name) return;
        sprites[sp.name] = {
          name: sp.name,
          x: Number(sp.x) || 0,
          y: Number(sp.y) || 0,
          w: Number(sp.w) || 0,
          h: Number(sp.h) || 0,
          rotated: Boolean(sp.rotated)
        };
      });
      if (!Object.keys(sprites).length) {
        throw new Error('spritemap1.json contains no ATLAS.SPRITES entries.');
      }

      const normalizeTimeline = tl => {
        const rawLayers = (tl && (tl.L || tl.LAYERS)) || [];
        return {
          L: rawLayers.map(layer => ({
            LN: layer.LN ?? layer.Layer_name ?? '',
            LT: layer.LT ?? layer.Layer_type ?? '',
            Clpb: layer.Clpb ?? layer.Clipped_by ?? '',
            FR: ((layer && (layer.FR || layer.Frames)) || []).map(kf => ({
              I: Number(kf.I ?? kf.index) || 0,
              DU: Math.max(1, Number(kf.DU ?? kf.duration) || 1),
              N: kf.N ?? kf.name ?? '',
              E: ((kf && (kf.E || kf.elements)) || []).map(el => {
                if (el.ASI || el.ATLAS_SPRITE_instance) {
                  const a = el.ASI || el.ATLAS_SPRITE_instance;
                  return {
                    ASI: {
                      N: String(a.N ?? a.name ?? ''),
                      M: a.M || a.MX || a.Matrix || a.matrix,
                      M3D: a.M3D || a.Matrix3D
                    }
                  };
                }
                if (el.SI || el.SYMBOL_Instance) {
                  const s = el.SI || el.SYMBOL_Instance;
                  return {
                    SI: {
                      SN: s.SN ?? s.SYMBOL_name ?? '',
                      FF: Number(s.FF ?? s.firstFrame) || 0,
                      LP: s.LP ?? s.loop ?? 'LP',
                      M: s.M || s.MX || s.Matrix || s.matrix,
                      M3D: s.M3D || s.Matrix3D,
                      C: s.C || s.color
                    }
                  };
                }
                return el;
              })
            }))
          }))
        };
      };

      const symbols = {};
      const rawSymbolDict = animData && (animData.SD || animData.SYMBOL_DICTIONARY);
      const symbolList = rawSymbolDict && Array.isArray(rawSymbolDict.S || rawSymbolDict.Symbols)
        ? (rawSymbolDict.S || rawSymbolDict.Symbols)
        : [];
      symbolList.forEach(sym => {
        const symName = sym && (sym.SN || sym.SYMBOL_name);
        const symTl = sym && (sym.TL || sym.TIMELINE);
        if (!symName || !symTl) return;
        symbols[symName] = { SN: symName, TL: normalizeTimeline(symTl) };
      });

      const rawMainAnim = animData && (animData.AN || animData.ANIMATION);
      const rawMainTl = rawMainAnim && (rawMainAnim.TL || rawMainAnim.TIMELINE);
      if (!rawMainAnim || !rawMainTl || !Array.isArray(rawMainTl.L || rawMainTl.LAYERS)) {
        throw new Error('Animation.json is missing timeline layers (AN.TL.L or ANIMATION.TIMELINE.LAYERS).');
      }
      const mainTl = normalizeTimeline(rawMainTl);

      const meta = animData.MD || animData.metadata || {};
      const fps = Number(meta.FRT ?? meta.framerate) > 0 ? Number(meta.FRT ?? meta.framerate) : 24;
      const mainSymbolName = rawMainAnim.SN || rawMainAnim.SYMBOL_name || rawMainAnim.name || '';

      // Calculate total frame count across all layers of the main timeline
      let totalFrames = 0;
      mainTl.L.forEach(layer => {
        if (!layer || !Array.isArray(layer.FR)) return;
        layer.FR.forEach(kf => {
          const end = (Number(kf.I) || 0) + (Number(kf.DU) || 1);
          if (end > totalFrames) totalFrames = end;
        });
      });
      if (totalFrames <= 0) totalFrames = 1;

    
      function sliceAnimateAtlasByLabels(animData, fallbackFps = 24) {
        const rawMainAnim = animData?.AN || animData?.ANIMATION || {};
        const rawMainTl = rawMainAnim?.TL || rawMainAnim?.TIMELINE || {};
        const layers = Array.isArray(rawMainTl.L || rawMainTl.LAYERS)
          ? (rawMainTl.L || rawMainTl.LAYERS)
          : [];
        const meta = animData?.MD || animData?.metadata || {};
        const fps = Number(meta.FRT ?? meta.framerate) > 0
          ? Number(meta.FRT ?? meta.framerate)
          : fallbackFps;

        let totalFrames = 1;
        const rawLabels = [];

        for (const layer of layers) {
          const frames = Array.isArray(layer?.FR || layer?.Frames)
            ? (layer.FR || layer.Frames)
            : [];

          for (const kf of frames) {
            const start = Math.max(0, Number(kf.I ?? kf.index) || 0);
            const du = Math.max(1, Number(kf.DU ?? kf.duration) || 1);
            const end = start + du;

            if (end > totalFrames) totalFrames = end;

            const labelName = typeof (kf.N ?? kf.name) === 'string'
              ? (kf.N ?? kf.name).trim()
              : '';

            if (labelName) {
              rawLabels.push({ name: labelName, start, duration: du, end });
            }
          }
        }

  rawLabels.sort((a, b) => a.start - b.start || a.end - b.end);

  const slices = {};

  for (let i = 0; i < rawLabels.length; i++) {
    const cur = rawLabels[i];
    const next = rawLabels[i + 1];

    const sliceEnd = next && next.start > cur.start
      ? (cur.duration > 1 ? Math.min(cur.end, next.start) : next.start)
      : cur.end;

    const frameIndices = [];

    for (let f = cur.start; f < Math.max(cur.start + 1, sliceEnd); f++) {
      frameIndices.push(f);
    }

    slices[cur.name] = {
      name: cur.name,
      startFrame: cur.start,
      endFrame: frameIndices[frameIndices.length - 1] + 1,
      frameCount: frameIndices.length,
      frames: frameIndices,
      fps,
      looped: /idle|dance|loop/i.test(cur.name)
    };
  }

  return { fps, totalFrames, slices };
}


      const labelData = sliceAnimateAtlasByLabels(animData, fps);
      const animations = {};
      const animationSettings = {};

      Object.entries(labelData.slices).forEach(([name, slice]) => {
        animations[name] = slice.frames;
        animationSettings[name] = {
          fps: slice.fps,
          looped: slice.looped
        };
      });

      if (!Object.keys(animations).length) {
        const fallbackName = mainSymbolName || 'idle';
        animations[fallbackName] = Array.from(
          { length: totalFrames },
          (_, index) => index
        );
        animationSettings[fallbackName] = {
          fps,
          looped: true
        };
      }

      return {
        isTextureAtlas: true,
        format: 'atlas',
        pngUrl,
        frameRate: fps,
        animations,
        animationSettings,
        atlasData: {
          mainTimeline: mainTl,
          symbols,
          sprites,
          totalFrames
        }
      };
    }

    function extractAnimateMatrix2D(element) {
      // Adobe Animate exports either 2D M / MX ([a, b, c, d, tx, ty]) or 4x4 row-major M3D (16 floats)
      const mat2D = Array.isArray(element.M) ? element.M : (Array.isArray(element.MX) ? element.MX : null);
      if (mat2D && mat2D.length >= 6) {
        const m = mat2D;
        return new DOMMatrix([Number(m[0]) || 1, Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 1, Number(m[4]) || 0, Number(m[5]) || 0]);
      }
      if (Array.isArray(element.M3D) && element.M3D.length >= 16) {
        const m = element.M3D;
        return new DOMMatrix([
          Number(m[0]) || 1,
          Number(m[1]) || 0,
          Number(m[4]) || 0,
          Number(m[5]) || 1,
          Number(m[12]) || 0,
          Number(m[13]) || 0
        ]);
      }
      return new DOMMatrix();
    }

    function getAnimateTimelineMaxFrames(timeline) {
      if (!timeline || !Array.isArray(timeline.L)) return 1;
      if (timeline._maxFrames !== undefined) return timeline._maxFrames;
      let maxF = 1;
      for (const layer of timeline.L) {
        if (!layer || !Array.isArray(layer.FR)) continue;
        for (const kf of layer.FR) {
          const end = (Number(kf.I) || 0) + (Number(kf.DU) || 1);
          if (end > maxF) maxF = end;
        }
      }
      timeline._maxFrames = maxF;
      return maxF;
    }

    function getAnimateTimelineFrameBounds(atlasData, timeline, frameIndex, depth = 0, parentMatrix = null, bounds = null) {
      if (!bounds) bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      if (!timeline || !Array.isArray(timeline.L) || depth > 12) return bounds;
      const baseMatrix = parentMatrix || new DOMMatrix();

      for (let li = timeline.L.length - 1; li >= 0; li--) {
        const layer = timeline.L[li];
        if (!layer || !Array.isArray(layer.FR)) continue;
        let activeKf = null;
        for (let ki = 0; ki < layer.FR.length; ki++) {
          const kf = layer.FR[ki];
          const start = Number(kf.I) || 0;
          const dur = Math.max(1, Number(kf.DU) || 1);
          if (frameIndex >= start && frameIndex < start + dur) {
            activeKf = kf;
            break;
          }
        }
        if (!activeKf || !Array.isArray(activeKf.E)) continue;

        const kfStart = Number(activeKf.I) || 0;
        const localOffset = Math.max(0, frameIndex - kfStart);

        for (let ei = 0; ei < activeKf.E.length; ei++) {
          const entry = activeKf.E[ei];
          if (!entry) continue;

          if (entry.ASI) {
            const asi = entry.ASI;
            const sprite = atlasData.sprites[asi.N];
            if (!sprite || sprite.w <= 0 || sprite.h <= 0) continue;
            const m = baseMatrix.multiply(extractAnimateMatrix2D(asi));
            const corners = sprite.rotated
              ? [
                  new DOMPoint(0, 0),
                  new DOMPoint(0, sprite.w),
                  new DOMPoint(sprite.h, 0),
                  new DOMPoint(sprite.h, sprite.w)
                ]
              : [
                  new DOMPoint(0, 0),
                  new DOMPoint(sprite.w, 0),
                  new DOMPoint(0, sprite.h),
                  new DOMPoint(sprite.w, sprite.h)
                ];
            for (const c of corners) {
              const p = c.matrixTransform(m);
              if (p.x < bounds.minX) bounds.minX = p.x;
              if (p.y < bounds.minY) bounds.minY = p.y;
              if (p.x > bounds.maxX) bounds.maxX = p.x;
              if (p.y > bounds.maxY) bounds.maxY = p.y;
            }
          } else if (entry.SI) {
            const si = entry.SI;
            const sym = atlasData.symbols[si.SN];
            if (!sym || !sym.TL) continue;
            const m = baseMatrix.multiply(extractAnimateMatrix2D(si));
            const firstFrame = Number(si.FF) || 0;
            const loopMode = si.LP || 'LP';
            const symTotal = getAnimateTimelineMaxFrames(sym.TL);
            let subFrame = firstFrame;
            if (loopMode === 'SF') {
              subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame));
            } else if (loopMode === 'PO') {
              subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame + localOffset));
            } else {
              subFrame = ((firstFrame + localOffset) % symTotal + symTotal) % symTotal;
            }
            getAnimateTimelineFrameBounds(atlasData, sym.TL, subFrame, depth + 1, m, bounds);
          }
        }
      }
      return bounds;
    }

    function getCachedAnimateMatrixArray(element) {
      if (element._mat2D) return element._mat2D;
      const mat2D = Array.isArray(element.M) ? element.M : (Array.isArray(element.MX) ? element.MX : null);
      if (mat2D && mat2D.length >= 6) {
        element._mat2D = [
          Number(mat2D[0]) || 1,
          Number(mat2D[1]) || 0,
          Number(mat2D[2]) || 0,
          Number(mat2D[3]) || 1,
          Number(mat2D[4]) || 0,
          Number(mat2D[5]) || 0
        ];
      } else if (Array.isArray(element.M3D) && element.M3D.length >= 16) {
        const m = element.M3D;
        element._mat2D = [
          Number(m[0]) || 1,
          Number(m[1]) || 0,
          Number(m[4]) || 0,
          Number(m[5]) || 1,
          Number(m[12]) || 0,
          Number(m[13]) || 0
        ];
      } else {
        element._mat2D = [1, 0, 0, 1, 0, 0];
      }
      return element._mat2D;
    }

    const KB_EYES_CONFIG = {
  // Must match spriteTarget for KB (e.g. 'opponent' or 'kb')
  charId: 'opponent',

  // Toggle which KB animations show the eyes (true = draw, false = hide)
  enabledAnims: {
    'idle': true,
    'singLEFT': true,
    'singDOWN': true,
    'singUP': true,
    'singRIGHT': true,
    'singLEFT-loop': true,
    'singDOWN-loop': true,
    'singUP-loop': true,
    'singRIGHT-loop': true,
    // Set any animation without eyes to false:
    // 'hey': false,
  },

  // Set true if the eye PNG has a solid black background instead of transparency
  useScreenBlend: true,

  // Single local offset inside "bk head" (tune once on frame 0 of idle)
  offset: { x: 425, y: 363, scale: 1 },

  // Raw GitHub URLs (converted from blob/main so fetch/Image can load them)
  pngUrl: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/characters/kb_export/eyes/spritemap1.png',
  spritemapUrl: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/characters/kb_export/eyes/spritemap1.json',
  animJsonUrl: 'https://raw.githubusercontent.com/AstrialHolloway/South-Tech-Web-and-Computer-Programming/main/Games/songs/qtRewired/images/characters/kb_export/eyes/Animation.json',

  // Leave null to use the first animation label found in Animation.json
  defaultEyeAnim: null,
};

let _kbEyesSheet = null;
let _kbEyesLoading = false;

function loadKbEyesSheet() {
  if (_kbEyesSheet || _kbEyesLoading) return _kbEyesSheet;
  _kbEyesLoading = true;
  getImageAsset(KB_EYES_CONFIG.pngUrl);
  Promise.all([
    fetch(KB_EYES_CONFIG.animJsonUrl).then(r => r.json()),
    fetch(KB_EYES_CONFIG.spritemapUrl).then(r => r.json()),
  ])
    .then(([animJson, mapJson]) => {
      _kbEyesSheet = parseAnimateTextureAtlas(animJson, mapJson, KB_EYES_CONFIG.pngUrl);
      console.log('[KB Eyes] Loaded animations:', Object.keys(_kbEyesSheet.animations));
    })
    .catch(err => {
      console.warn('[KB Eyes] Failed to load eye atlas:', err);
      _kbEyesLoading = false;
    });
  return null;
}

function getKbEyeState(charId, animName, eyeAnimName = null) {
  if (charId !== KB_EYES_CONFIG.charId) return null;
  if (KB_EYES_CONFIG.enabledAnims[animName] !== true) return null;
  const sheet = loadKbEyesSheet();
  if (!sheet || !sheet.atlasData) return null;

  const animKeys = Object.keys(sheet.animations || {});
  if (!animKeys.length) return null;
  const key = (eyeAnimName && sheet.animations[eyeAnimName])
    ? eyeAnimName
    : (KB_EYES_CONFIG.defaultEyeAnim && sheet.animations[KB_EYES_CONFIG.defaultEyeAnim])
      ? KB_EYES_CONFIG.defaultEyeAnim
      : animKeys[0];

  const frames = sheet.animations[key];
  if (!Array.isArray(frames) || !frames.length) return null;
  // Lock to frame 0 so the eye atlas doesn't double-move inside "bk head"
  const timelineFrame = Number.isFinite(frames[0]) ? frames[0] : 0;

  return {
    sheet,
    timelineFrame,
    offset: KB_EYES_CONFIG.offset,
    useScreenBlend: KB_EYES_CONFIG.useScreenBlend,
  };
}

function drawKbEyes(ctx, kbEyeState) {
  const imageAsset = getImageAsset(KB_EYES_CONFIG.pngUrl);
  if (!imageAsset || !imageAsset.loaded) return;
  const { sheet, timelineFrame, offset, useScreenBlend } = kbEyeState;
  ctx.save();
  ctx.translate(offset.x, offset.y);
  ctx.scale(offset.scale, offset.scale);
  if (useScreenBlend) {
    ctx.globalCompositeOperation = 'screen';
  }
  renderAnimateTimelineFrame(
    ctx,
    imageAsset,
    sheet.atlasData,
    sheet.atlasData.mainTimeline,
    timelineFrame
  );
  ctx.restore();
}


    // Reusable offscreen buffer (resize if canvas dimensions change)
const _animateMaskPool = [];

    function getAnimateMaskBuffer(depth, width, height) {
      let buf = _animateMaskPool[depth];
      if (!buf) {
        const canvas = document.createElement('canvas');
        buf = { canvas, ctx: canvas.getContext('2d') };
        _animateMaskPool[depth] = buf;
      }
      if (buf.canvas.width !== width || buf.canvas.height !== height) {
        buf.canvas.width = width;
        buf.canvas.height = height;
      }
      return buf;
    }

    function getAnimateActiveKeyframe(layer, frameIndex) {
      if (!layer || !Array.isArray(layer.FR)) return null;
      for (let ki = 0; ki < layer.FR.length; ki++) {
        const kf = layer.FR[ki];
        const start = Number(kf.I) || 0;
        const dur = Math.max(1, Number(kf.DU) || 1);
        if (frameIndex >= start && frameIndex < start + dur) {
          return kf;
        }
      }
      return null;
    }

    // Reusable offscreen canvas for Animate Tint ("M": "T")
    const _animateTintCanvas = document.createElement('canvas');
    const _animateTintCtx = _animateTintCanvas.getContext('2d');

    function drawAnimateSpriteWithTint(ctx, drawSource, sx, sy, sw, sh, dx, dy, dw, dh, tint) {
      if (!tint || !(tint.tm > 0)) {
        ctx.drawImage(drawSource, sx, sy, sw, sh, dx, dy, dw, dh);
        return;
      }
      const tw = Math.max(1, Math.ceil(sw));
      const th = Math.max(1, Math.ceil(sh));
      if (_animateTintCanvas.width !== tw || _animateTintCanvas.height !== th) {
        _animateTintCanvas.width = tw;
        _animateTintCanvas.height = th;
      }
      _animateTintCtx.globalCompositeOperation = 'source-over';
      _animateTintCtx.globalAlpha = 1;
      _animateTintCtx.clearRect(0, 0, tw, th);
      _animateTintCtx.drawImage(drawSource, sx, sy, sw, sh, 0, 0, tw, th);

      _animateTintCtx.globalCompositeOperation = 'source-atop';
      _animateTintCtx.globalAlpha = Math.max(0, Math.min(1, tint.tm));
      _animateTintCtx.fillStyle = tint.tc || '#000000';
      _animateTintCtx.fillRect(0, 0, tw, th);

      ctx.drawImage(_animateTintCanvas, 0, 0, tw, th, dx, dy, dw, dh);
    }

    function drawAnimateLayerElements(ctx, imageAsset, atlasData, activeKf, frameIndex, depth, kbEyeState, activeTint = null, hiddenLayers = null) {
      if (!activeKf || !Array.isArray(activeKf.E)) return;
      const drawSource = imageAsset.bitmap || imageAsset.image;
      const kfStart = Number(activeKf.I) || 0;
      const localOffset = Math.max(0, frameIndex - kfStart);

      for (let ei = 0; ei < activeKf.E.length; ei++) {
        const entry = activeKf.E[ei];
        if (!entry) continue;

        if (entry.ASI) {
          const asi = entry.ASI;
          const sprite = atlasData.sprites[asi.N];
          if (!sprite || sprite.w <= 0 || sprite.h <= 0) continue;
          const m = getCachedAnimateMatrixArray(asi);
          ctx.save();
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
          if (sprite.rotated) {
            ctx.rotate(-Math.PI / 2);
            drawAnimateSpriteWithTint(
              ctx, drawSource,
              sprite.x, sprite.y, sprite.w, sprite.h,
              -sprite.w, 0, sprite.w, sprite.h,
              activeTint
            );
          } else {
            drawAnimateSpriteWithTint(
              ctx, drawSource,
              sprite.x, sprite.y, sprite.w, sprite.h,
              0, 0, sprite.w, sprite.h,
              activeTint
            );
          }
          ctx.restore();
        } else if (entry.SI) {
          const si = entry.SI;
          const sym = atlasData.symbols[si.SN];
          if (!sym || !sym.TL) continue;
          const m = getCachedAnimateMatrixArray(si);
          const firstFrame = Number(si.FF) || 0;
          const loopMode = si.LP || 'LP';
          const symTotal = getAnimateTimelineMaxFrames(sym.TL);
          let subFrame = firstFrame;
          if (loopMode === 'SF') {
            subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame));
          } else if (loopMode === 'PO') {
            subFrame = Math.min(symTotal - 1, Math.max(0, firstFrame + localOffset));
          } else {
            subFrame = ((firstFrame + localOffset) % symTotal + symTotal) % symTotal;
          }
          ctx.save();
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);

          const symName = String(si.SN || '');
          const isQtSymbol = /qt/i.test(symName);
          let nextTint = isQtSymbol ? null : activeTint;
          if (si.C) {
            const mode = si.C.M;
            if ((mode === 'Alpha' || mode === 'CA' || mode === 'AD') && Number.isFinite(Number(si.C.AM))) {
              const isKbGlow = symName.startsWith('_bta_asi_');
              const alphaMult = isKbGlow ? Number(si.C.AM) * 0.45 : Number(si.C.AM);
              ctx.globalAlpha *= Math.max(0, Math.min(1, alphaMult));
            }
            if (mode === 'T' && Number.isFinite(Number(si.C.TM)) && Number(si.C.TM) > 0) {
              if (!si._loggedTint) {
                console.log('[AtlasTint]', symName, si.C);
                si._loggedTint = true;
              }
              if (!isQtSymbol) {
                nextTint = { tc: si.C.TC || '#000000', tm: Number(si.C.TM) };
              }
            }
          }

          renderAnimateTimelineFrame(ctx, imageAsset, atlasData, sym.TL, subFrame, depth + 1, kbEyeState, nextTint, hiddenLayers);
          if (kbEyeState && si.SN === 'bk head') {
            drawKbEyes(ctx, kbEyeState);
          }
          ctx.restore();
        }
      }
    }

    function renderAnimateTimelineFrame(ctx, imageAsset, atlasData, timeline, frameIndex, depth = 0, kbEyeState = null, activeTint = null, hiddenLayers = null) {
      if (!timeline || !Array.isArray(timeline.L) || depth > 12) return;

      const isClipperType = lt => /^(clp|clipper|mask)$/i.test(String(lt || '').trim());

      const clipperLayers = {};
      for (let i = 0; i < timeline.L.length; i++) {
        const layer = timeline.L[i];
        if (layer && !timeline._loggedMasks) {
          console.log('[AtlasLayer]', { LN: layer.LN, LT: layer.LT, Clpb: layer.Clpb, keys: Object.keys(layer) });
        }
        if (layer && isClipperType(layer.LT) && layer.LN) {
          clipperLayers[layer.LN] = layer;
        }
      }
      timeline._loggedMasks = true;

      for (let li = timeline.L.length - 1; li >= 0; li--) {
        const layer = timeline.L[li];
        if (!layer || !Array.isArray(layer.FR)) continue;
        if (isClipperType(layer.LT)) continue;
        if (hiddenLayers && layer.LN && hiddenLayers.some(h => h.toLowerCase() === String(layer.LN).trim().toLowerCase())) continue;

        const activeKf = getAnimateActiveKeyframe(layer, frameIndex);
        if (!activeKf || !Array.isArray(activeKf.E) || activeKf.E.length === 0) continue;

        const maskLayer = layer.Clpb ? clipperLayers[layer.Clpb] : null;
        if (maskLayer) {
          const maskKf = getAnimateActiveKeyframe(maskLayer, frameIndex);
          if (!maskKf || !Array.isArray(maskKf.E) || maskKf.E.length === 0) continue;

          const buf = getAnimateMaskBuffer(depth, ctx.canvas.width, ctx.canvas.height);
          const mCtx = buf.ctx;
          const currentTransform = ctx.getTransform();

          mCtx.save();
          mCtx.setTransform(1, 0, 0, 1, 0, 0);
          mCtx.clearRect(0, 0, buf.canvas.width, buf.canvas.height);
          mCtx.setTransform(currentTransform);

          mCtx.globalCompositeOperation = 'source-over';
          drawAnimateLayerElements(mCtx, imageAsset, atlasData, activeKf, frameIndex, depth, kbEyeState, activeTint, hiddenLayers);

          mCtx.globalCompositeOperation = 'destination-in';
          drawAnimateLayerElements(mCtx, imageAsset, atlasData, maskKf, frameIndex, depth, kbEyeState, null, hiddenLayers);

          mCtx.restore();

          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(buf.canvas, 0, 0);
          ctx.restore();
        } else {
          drawAnimateLayerElements(ctx, imageAsset, atlasData, activeKf, frameIndex, depth, kbEyeState, activeTint, hiddenLayers);
        }
      }
    }

    // Reusable offscreen buffers & WebGL V-Slice Shader Engine (AdjustColorShader + DropShadowShader)
    const _fxMain = document.createElement('canvas');
    const _fxMainCtx = _fxMain.getContext('2d', { willReadFrequently: false });
    const _fxMask = document.createElement('canvas');
    const _fxMaskCtx = _fxMask.getContext('2d', { willReadFrequently: false });
    const _fxRimBlur = document.createElement('canvas');
    const _fxRimBlurCtx = _fxRimBlur.getContext('2d', { willReadFrequently: false });

    const _fnfGl = (() => {
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false }) ||
                   canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
        if (!gl) return null;

        const vsSrc = `
          attribute vec2 a_pos;
          varying vec2 v_uv;
          void main() {
            v_uv = a_pos * 0.5 + 0.5;
            gl_Position = vec4(a_pos, 0.0, 1.0);
          }
        `;

        // Exact FNF V-Slice AdjustColorShader + DropShadowShader + Bloom/Tint in 1 GPU pass
        const fsSrc = `
          precision mediump float;
          varying vec2 v_uv;
          uniform sampler2D u_tex;
          uniform vec2 u_texel;

          // AdjustColorShader uniforms (-100..100 for B/C/S, -180..180 for Hue)
          uniform float u_hue;
          uniform float u_saturation;
          uniform float u_brightness;
          uniform float u_contrast;

          // Tint & Bloom
          uniform vec3 u_tintColor;
          uniform float u_tintAlpha;
          uniform float u_bloomIntensity;
          uniform float u_bloomRadius;

          // DropShadowShader (Rim Light)
          uniform float u_rimEnabled;
          uniform vec3 u_rimColor;
          uniform float u_rimIntensity;
          uniform vec2 u_rimOffset;
          uniform float u_rimFeather;
          uniform float u_rimThreshold;
          uniform float u_ignoreBlack;

          vec3 rgb2hsv(vec3 c) {
            vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
            vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
            vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
            float d = q.x - min(q.w, q.y);
            float e = 1.0e-10;
            return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
          }

          vec3 hsv2rgb(vec3 c) {
            vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
            vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
            return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
          }

          // Exact FNF AdjustColorShader.hx math
          vec3 applyAdjustColor(vec3 col) {
            // 1. Hue & Saturation in HSV space
            if (u_hue != 0.0 || u_saturation != 0.0) {
              vec3 hsv = rgb2hsv(col);
              hsv.x = fract(hsv.x + u_hue / 360.0);
              hsv.y = clamp(hsv.y * (1.0 + u_saturation / 100.0), 0.0, 1.0);
              col = hsv2rgb(hsv);
            }
            // 2. Brightness (-100..100 -> -1..1 additive offset matching FlxAnimate/V-Slice)
            col += (u_brightness / 255.0) * 2.55;
            // 3. Contrast (-100..100 -> scale factor around 0.5)
            float c = 1.0 + (u_contrast / 100.0);
            col = (col - 0.5) * max(0.0, c) + 0.5;
            return clamp(col, 0.0, 1.0);
          }

          float sampleShiftedAlpha(vec2 uv) {
            if (u_rimFeather <= 0.05) {
              return texture2D(u_tex, uv + u_rimOffset).a;
            }
            // Fast 5-tap feathered alpha sample for smooth rim edge
            vec2 f = u_texel * u_rimFeather;
            vec2 base = uv + u_rimOffset;
            float a = texture2D(u_tex, base).a * 0.4;
            a += texture2D(u_tex, base + vec2(f.x, 0.0)).a * 0.15;
            a += texture2D(u_tex, base - vec2(f.x, 0.0)).a * 0.15;
            a += texture2D(u_tex, base + vec2(0.0, f.y)).a * 0.15;
            a += texture2D(u_tex, base - vec2(0.0, f.y)).a * 0.15;
            return a;
          }

          void main() {
            vec4 raw = texture2D(u_tex, v_uv);
            float alpha = raw.a;

            // Optional Bloom even slightly outside silhouette
            vec3 bloomAdd = vec3(0.0);
            if (u_bloomIntensity > 0.001) {
              vec2 b = u_texel * u_bloomRadius;
              vec4 s1 = texture2D(u_tex, v_uv + vec2(b.x, 0.0));
              vec4 s2 = texture2D(u_tex, v_uv - vec2(b.x, 0.0));
              vec4 s3 = texture2D(u_tex, v_uv + vec2(0.0, b.y));
              vec4 s4 = texture2D(u_tex, v_uv - vec2(0.0, b.y));
              vec4 s5 = texture2D(u_tex, v_uv + b * 0.7);
              vec4 s6 = texture2D(u_tex, v_uv - b * 0.7);
              vec4 s7 = texture2D(u_tex, v_uv + vec2(b.x, -b.y) * 0.7);
              vec4 s8 = texture2D(u_tex, v_uv + vec2(-b.x, b.y) * 0.7);
              vec4 avg = (s1 + s2 + s3 + s4 + s5 + s6 + s7 + s8) * 0.125;
              vec3 bCol = avg.a > 0.001 ? (avg.rgb / avg.a) : vec3(0.0);
              bloomAdd = applyAdjustColor(bCol) * avg.a * u_bloomIntensity * 1.35;
            }

            if (alpha <= 0.001 && length(bloomAdd) <= 0.001) {
              gl_FragColor = vec4(0.0);
              return;
            }

            // Unpremultiply RGB for exact color math
            vec3 rgb = alpha > 0.001 ? clamp(raw.rgb / alpha, 0.0, 1.0) : vec3(0.0);
            float luma = dot(rgb, vec3(0.299, 0.587, 0.114));

            // 1. Base game AdjustColorShader
            rgb = applyAdjustColor(rgb);

            // 2. Color Tint
            if (u_tintAlpha > 0.001) {
              rgb = mix(rgb, u_tintColor, clamp(u_tintAlpha, 0.0, 1.0));
            }

            // 3. Base game DropShadowShader (Directional inner rim light with luma threshold)
            if (u_rimEnabled > 0.5 && alpha > 0.01) {
              float shiftedA = sampleShiftedAlpha(v_uv);
              float edgeMask = clamp(alpha - shiftedA, 0.0, 1.0);
              // Base game DropShadowShader.hx: checks brightness > threshold so black lineart stays dark
              float threshPass = (u_ignoreBlack > 0.5)
                ? smoothstep(u_rimThreshold - 0.04, u_rimThreshold + 0.04, luma)
                : 1.0;
              float rimFactor = edgeMask * threshPass * clamp(u_rimIntensity, 0.0, 1.0);
              // Screen/Add blend matching Flixel DropShadowShader rim highlight
              rgb = clamp(rgb + u_rimColor * rimFactor, 0.0, 1.0);
            }

            vec3 outRgb = clamp(rgb * alpha + bloomAdd, 0.0, 1.0);
            float outA = clamp(alpha + max(bloomAdd.r, max(bloomAdd.g, bloomAdd.b)), 0.0, 1.0);
            gl_FragColor = vec4(outRgb, outA);
          }
        `;

        const compile = (type, src) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.warn('FNF WebGL Shader compile error:', gl.getShaderInfoLog(s));
            return null;
          }
          return s;
        };

        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return null;

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const loc = {};
        [
          'u_tex', 'u_texel', 'u_hue', 'u_saturation', 'u_brightness', 'u_contrast',
          'u_tintColor', 'u_tintAlpha', 'u_bloomIntensity', 'u_bloomRadius',
          'u_rimEnabled', 'u_rimColor', 'u_rimIntensity', 'u_rimOffset',
          'u_rimFeather', 'u_rimThreshold', 'u_ignoreBlack'
        ].forEach(name => { loc[name] = gl.getUniformLocation(prog, name); });

        return { canvas, gl, prog, buf, tex, loc, aPos: gl.getAttribLocation(prog, 'a_pos') };
      } catch (_) {
        return null;
      }
    })();

    function normalizeAnyColorToHex(raw, fallbackHex = '#ffffff') {
      if (typeof raw !== 'string') return fallbackHex;
      const s = raw.trim();
      if (!s) return fallbackHex;

      // 1. 0xAARRGGBB (HaxeFlixel / OpenFL format, e.g. 0xFFB09AB1) or 0xRRGGBB
      const oxMatch = /^0x([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
      if (oxMatch) {
        const hex = oxMatch[1].length === 8 ? oxMatch[1].slice(2) : oxMatch[1];
        return '#' + hex.toLowerCase();
      }

      // 2. #RRGGBB, #AARRGGBB, #RGB, or bare 6-digit hex (B09AB1)
      const hashMatch = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
      if (hashMatch) {
        let hex = hashMatch[1];
        if (hex.length === 3) {
          hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        } else if (hex.length === 8) {
          // Support #AARRGGBB if pasted with # instead of 0x
          hex = hex.slice(2);
        }
        return '#' + hex.toLowerCase();
      }

      // 3. rgb(r, g, b) or rgba(r, g, b, a)
      const rgbMatch = /^rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)/i.exec(s);
      if (rgbMatch) {
        const toByte = n => Math.max(0, Math.min(255, Math.round(Number(n) || 0))).toString(16).padStart(2, '0');
        return '#' + toByte(rgbMatch[1]) + toByte(rgbMatch[2]) + toByte(rgbMatch[3]);
      }

      return fallbackHex;
    }
    window.normalizeAnyColorToHex = normalizeAnyColorToHex;

    function parseHexRgb01(hex, fallback) {
      const normalized = normalizeAnyColorToHex(hex, '');
      const clean = normalized.replace(/^#/, '');
      if (!/^[0-9a-f]{6}$/i.test(clean)) return fallback || new Array(0, 0, 0);
      return new Array(
        parseInt(clean.slice(0, 2), 16) / 255,
        parseInt(clean.slice(2, 4), 16) / 255,
        parseInt(clean.slice(4, 6), 16) / 255
      );
    }

    function normalizeShaderPct(val, isDelta = true) {
      const n = Number(val);
      if (!Number.isFinite(n)) return 100;
      return isDelta ? Math.max(0, 100 + n) : Math.max(0, n);
    }

    function hasActiveStaticShader(shader) {
      if (!shader || typeof shader !== 'object') return false;
      if (typeof AppState !== 'undefined' && AppState?.options?.shadersEnabled === false) return false;
      return Boolean(shader.staticEnabled && (Number(shader.staticIntensity ?? 1) > 0.001));
    }

    const StaticNoiseShaderPass = (() => {
      let state = null;
      function init() {
        if (state !== null) return state;
        try {
          const canvas = document.createElement('canvas');
          const gl = canvas.getContext('webgl2', { alpha: true }) || canvas.getContext('webgl', { alpha: true });
          if (!gl) { state = false; return false; }

          const vsSrc = `
            attribute vec2 a_pos;
            varying vec2 v_uv;
            void main() {
              v_uv = a_pos * 0.5 + 0.5;
              gl_Position = vec4(a_pos, 0.0, 1.0);
            }
          `;
          const fsSrc = `
            precision highp float;
            varying vec2 v_uv;
            uniform float iTime;
            uniform vec2 iResolution;
            uniform float u_alpha;
            void main() {
              vec2 fragCoord = v_uv * iResolution;
              float currentTime = iTime * 1.0;
              float randomColor = fract(sin(dot(fragCoord.xy + vec2(currentTime), vec2(1.9898, 7.233))) * 13758.5453);
              gl_FragColor = vec4(vec3(randomColor) * u_alpha, u_alpha);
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

          state = {
            canvas, gl, prog, buf,
            aPos: gl.getAttribLocation(prog, 'a_pos'),
            uTime: gl.getUniformLocation(prog, 'iTime'),
            uRes: gl.getUniformLocation(prog, 'iResolution'),
            uAlpha: gl.getUniformLocation(prog, 'u_alpha')
          };
          return state;
        } catch (_) {
          state = false;
          return false;
        }
      }

      return {
        draw(ctx, x, y, w, h, timeSec, intensity = 1) {
          const glState = init();
          const absW = Math.max(2, Math.abs(w));
          const absH = Math.max(2, Math.abs(h));
          const rw = Math.max(2, Math.min(2560, Math.round(absW * 0.65)));
          const rh = Math.max(2, Math.min(2560, Math.round(absH * 0.65)));
          if (!glState) return;
          const { canvas, gl, prog, buf, aPos, uTime, uRes, uAlpha } = glState;
          if (canvas.width !== rw || canvas.height !== rh) {
            canvas.width = rw;
            canvas.height = rh;
          }
          gl.viewport(0, 0, rw, rh);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(prog);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          gl.uniform1f(uTime, Number.isFinite(timeSec) ? timeSec : (performance.now() / 1000));
          gl.uniform2f(uRes, rw, rh);
          gl.uniform1f(uAlpha, Math.max(0, Math.min(1, Number(intensity) || 0)));
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(canvas, x, y, w, h);
          ctx.restore();
        }
      };
    })();

    function hasActiveShader(shader) {
      if (typeof AppState !== 'undefined' && AppState?.options?.shadersEnabled === false) return false;
      if (!shader || typeof shader !== 'object') return false;
      const hasFilter =
        (Number(shader.brightness) || 0) !== 0 ||
        (Number(shader.contrast) || 0) !== 0 ||
        (Number(shader.saturation) || 0) !== 0 ||
        (Number(shader.hue) || 0) !== 0 ||
        (Number(shader.blur) || 0) > 0;
      const hasTint = Boolean(shader.tintEnabled && shader.tintColor && Number(shader.tintAlpha ?? 0.25) > 0);
      const hasRim = Boolean(shader.rimEnabled && Number(shader.rimIntensity ?? 0.75) > 0 && Number(shader.rimDistance ?? 3) > 0);
      const hasBloom = Boolean(shader.bloomEnabled && Number(shader.bloomIntensity ?? 0.45) > 0);
      return hasFilter || hasTint || hasRim || hasBloom;
    }

    function getCanvasFilterString(shader) {
      if (!shader) return 'none';
      const toPct = (raw) => {
        const n = Number(raw);
        if (!Number.isFinite(n) || n === 0) return 100;
        return Math.max(0, 100 + n);
      };
      const b = toPct(shader.brightness);
      const c = toPct(shader.contrast);
      const s = toPct(shader.saturation);
      const h = Number(shader.hue) || 0;
      const blur = Number(shader.blur) || 0;
      const parts = new Array();
      if (b !== 100) parts.push('brightness(' + b + '%)');
      if (c !== 100) parts.push('contrast(' + c + '%)');
      if (s !== 100) parts.push('saturate(' + s + '%)');
      if (h !== 0) parts.push('hue-rotate(' + h + 'deg)');
      if (blur > 0) parts.push('blur(' + blur + 'px)');
      return parts.length ? parts.join(' ') : 'none';
    }

    /**
     * Single-pass GPU WebGL shader renderer replicating FNF V-Slice AdjustColorShader + DropShadowShader.
     */
    function drawCharacterWithShader(targetCtx, shader, drawFn) {
      if (!hasActiveShader(shader)) {
        drawFn(targetCtx);
        return;
      }

      const w = targetCtx.canvas.width;
      const h = targetCtx.canvas.height;
      if (w <= 0 || h <= 0) {
        drawFn(targetCtx);
        return;
      }

      const pad = 48;
      const bw = w + pad * 2;
      const bh = h + pad * 2;
      if (_fxMain.width !== bw || _fxMain.height !== bh) {
        _fxMain.width = bw;
        _fxMain.height = bh;
      }

      const baseTransform = targetCtx.getTransform();

      // 1. Capture sprite/character into _fxMain
      _fxMainCtx.save();
      _fxMainCtx.setTransform(1, 0, 0, 1, 0, 0);
      _fxMainCtx.globalCompositeOperation = 'source-over';
      _fxMainCtx.globalAlpha = 1;
      _fxMainCtx.clearRect(0, 0, bw, bh);
      const blurPx = Number(shader.blur) || 0;
      if (blurPx > 0) _fxMainCtx.filter = 'blur(' + blurPx + 'px)';
      _fxMainCtx.translate(pad, pad);
      _fxMainCtx.transform(baseTransform.a, baseTransform.b, baseTransform.c, baseTransform.d, baseTransform.e, baseTransform.f);
      drawFn(_fxMainCtx);
      _fxMainCtx.restore();

      // 2. Fast single-pass WebGL execution (AdjustColor + Rim Light + Tint + Bloom)
      if (_fnfGl) {
        const { canvas: glCanvas, gl, prog, buf, tex, loc, aPos } = _fnfGl;
        if (glCanvas.width !== bw || glCanvas.height !== bh) {
          glCanvas.width = bw;
          glCanvas.height = bh;
        }

        gl.viewport(0, 0, bw, bh);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);

        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, _fxMain);

        const rawTransformScale = Math.hypot(baseTransform.a, baseTransform.b) || (w / 1280);
        const transformScale = Math.min(2.5, Math.max(0.05, rawTransformScale));

        const rimEnabled = Boolean(shader.rimEnabled && Number(shader.rimIntensity ?? 0.75) > 0 && Number(shader.rimDistance ?? 4) > 0);
        const scaledDist = rimEnabled ? Math.max(0.15, Number(shader.rimDistance ?? 4) * transformScale) : 0;
        const rad = (Number(shader.rimAngle ?? -90) * Math.PI) / 180;
        const offU = (Math.cos(rad) * scaledDist) / bw;
        const offV = (Math.sin(rad) * scaledDist) / bh;

        const tintRgb = parseHexRgb01(shader.tintColor, new Array(0.18, 0.1, 0.28));
        const rimRgb = parseHexRgb01(shader.rimColor, new Array(1, 1, 1));

        gl.uniform1i(loc.u_tex, 0);
        gl.uniform2f(loc.u_texel, 1 / bw, 1 / bh);
        gl.uniform1f(loc.u_hue, Number(shader.hue) || 0);
        gl.uniform1f(loc.u_saturation, Number(shader.saturation) || 0);
        gl.uniform1f(loc.u_brightness, Number(shader.brightness) || 0);
        gl.uniform1f(loc.u_contrast, Number(shader.contrast) || 0);

        gl.uniform3f(loc.u_tintColor, tintRgb.at(0), tintRgb.at(1), tintRgb.at(2));
        gl.uniform1f(loc.u_tintAlpha, shader.tintEnabled ? Math.min(1, Math.max(0, Number(shader.tintAlpha ?? 0.25))) : 0);

        gl.uniform1f(loc.u_bloomIntensity, shader.bloomEnabled ? Math.min(1, Math.max(0, Number(shader.bloomIntensity ?? 0.45))) : 0);
        gl.uniform1f(loc.u_bloomRadius, Math.max(1, (Number(shader.bloomRadius) || 16) * transformScale));

        gl.uniform1f(loc.u_rimEnabled, rimEnabled ? 1 : 0);
        gl.uniform3f(loc.u_rimColor, rimRgb.at(0), rimRgb.at(1), rimRgb.at(2));
        gl.uniform1f(loc.u_rimIntensity, Math.min(1, Math.max(0, Number(shader.rimIntensity ?? 0.75))));
        gl.uniform2f(loc.u_rimOffset, offU, offV);
        gl.uniform1f(loc.u_rimFeather, Math.max(0, Number(shader.rimFeather ?? 1.5)) * transformScale);
        gl.uniform1f(loc.u_rimThreshold, Number.isFinite(Number(shader.rimThreshold)) ? Math.max(0, Math.min(1, Number(shader.rimThreshold))) : 0.1);
        gl.uniform1f(loc.u_ignoreBlack, shader.ignoreBlack !== false ? 1 : 0);

        gl.drawArrays(gl.TRIANGLES, 0, 6);

        targetCtx.save();
        targetCtx.setTransform(1, 0, 0, 1, 0, 0);
        targetCtx.drawImage(glCanvas, pad, pad, w, h, 0, 0, w, h);
        targetCtx.restore();
        return;
      }

      // Fallback if WebGL context is unavailable
      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.drawImage(_fxMain, pad, pad, w, h, 0, 0, w, h);
      targetCtx.restore();
    }

function findLoopAnimationName(sheet, animName) {
      if (!animName || /[-_ ]loop$/i.test(animName)) return '';
      const merged = getMergedSheetAnimations(sheet);
      const base = animName.trim().toLowerCase();
      const targets = [`${base}-loop`, `${base}_loop`, `${base} loop`];
      const match = Object.keys(merged).find(
        key => targets.includes(key.trim().toLowerCase()) && Array.isArray(merged[key]) && merged[key].length
      );
      return match || '';
    }

    function findEndAnimationName(sheet, animName) {
      if (!sheet || !animName || /[-_ ]end$/i.test(animName) || /[-_ ]loop$/i.test(animName)) return '';
      const merged = getMergedSheetAnimations(sheet);
      const keys = Object.keys(merged).filter(k => Array.isArray(merged[k]) && merged[k].length > 0);
      if (!keys.length) return '';
      const base = animName.trim();
      const candidates = [
        `${base}-end`,
        `${base}_end`,
        `${base} end`,
        `${base}End`
      ];
      for (const c of candidates) {
        if (keys.includes(c)) return c;
      }
      for (const lc of candidates.map(c => c.toLowerCase())) {
        const hit = keys.find(k => k.toLowerCase() === lc);
        if (hit) return hit;
      }
      return '';
    }
    function drawSpriteSheetCharacter(ctx, sheet, x, y, pose, scaleX, scaleY, opacity, nowSec, linePose = null, altIdleActive = false, originTopLeft = false, charId = '', shader = null, skipShader = false) {
      const safeNowSec = Number.isFinite(nowSec) ? nowSec : performance.now() / 1000;
      const useAlt = Boolean((linePose && linePose.alt) || altIdleActive);

      const inLiveGameplay = typeof AppState !== 'undefined' && AppState.screen === 'game' &&
        typeof GameState !== 'undefined' && (GameState.running || GameState.starting);
      const dancePair = pose === -1 && !(linePose && linePose.animation)
        ? resolveDancePairNames(sheet, useAlt)
        : null;
      const beatSec = 60 / (Number(AppState?.activeSong?.bpm) || 120);
      const danceBeat = dancePair
        ? (inLiveGameplay && Number.isFinite(GameState.danceBeat) && GameState.danceBeat >= 0
            ? GameState.danceBeat
            : Math.floor(Math.max(0, safeNowSec) / beatSec))
        : 0;
      const danceDir = dancePair ? (danceBeat % 2 === 1 ? 'right' : 'left') : null;

      let activeLinePose = linePose;
      let animationName = activeLinePose && activeLinePose.animation
        ? activeLinePose.animation
        : getSpriteAnimationName(sheet, pose, useAlt, activeLinePose && activeLinePose.missLane, danceDir, activeLinePose && activeLinePose.suffix);

      let activeSheet = resolveAnimationSourceSheet(sheet, animationName);
      let imageAsset = getImageAsset(activeSheet && activeSheet.pngUrl);
      if (!imageAsset || !imageAsset.loaded) return;

      let frames = activeSheet.animations && activeSheet.animations[animationName];
      if (!Array.isArray(frames) || !frames.length) {
        const merged = getMergedSheetAnimations(sheet);
        const target = String(animationName || '').toLowerCase();
        const fuzzyKey = Object.keys(merged).find(k => k.toLowerCase() === target && Array.isArray(merged[k]) && merged[k].length);
        if (fuzzyKey) {
          animationName = fuzzyKey;
          activeSheet = resolveAnimationSourceSheet(sheet, animationName);
          imageAsset = getImageAsset(activeSheet && activeSheet.pngUrl);
          if (!imageAsset || !imageAsset.loaded) return;
          frames = activeSheet.animations && activeSheet.animations[animationName];
        } else {
          console.warn('[AnimMiss]', { charId, animationName, available: Object.keys(merged) });
          return;
        }
      }

      let animationSettings = (sheet.animationSettings && sheet.animationSettings[animationName]) ||
        (activeSheet.animationSettings && activeSheet.animationSettings[animationName]);
      let frameRate = Number.isFinite(animationSettings && animationSettings.fps) && animationSettings.fps > 0
        ? animationSettings.fps
        : Number.isFinite(activeSheet.frameRate) ? Math.max(1, activeSheet.frameRate) : 24;
      let hasStartTime = Boolean(activeLinePose && Number.isFinite(activeLinePose.startedAt) && activeLinePose.startedAt > 0);
      let elapsed = hasStartTime
        ? Math.max(0, (performance.now() / 1000) - activeLinePose.startedAt)
        : dancePair
          ? (inLiveGameplay && Number.isFinite(GameState.danceBeatStartedAt) && GameState.danceBeatStartedAt > 0
              ? Math.max(0, (performance.now() / 1000) - GameState.danceBeatStartedAt)
              : (Math.max(0, safeNowSec) % beatSec))
          : safeNowSec;
      let requestedFrameIndex = activeLinePose && Number.isFinite(activeLinePose.frameIndex)
        ? activeLinePose.frameIndex
        : Math.floor(elapsed * frameRate);

      // Only revert non-looped animations to idle during gameplay/chart events—never while editing in the Character tab
      const isEditingCharacter = typeof AppState !== 'undefined' && AppState.screen === 'editor' &&
        typeof EditorState !== 'undefined' && EditorState.activeTab === 'char';
      const isEventAnim = Boolean(activeLinePose && activeLinePose.animation && !isEditingCharacter);
      const isLooped = Boolean(animationSettings && animationSettings.looped === true);
      const endSec = Number(activeLinePose && activeLinePose.endSec);
      const loopEndSec = Number(activeLinePose && activeLinePose.endTimeSec);
      const hasExplicitDuration = (Number.isFinite(endSec) && endSec > 0) || (Number.isFinite(loopEndSec) && loopEndSec > 0);
      const hasTimedEnd = Number.isFinite(endSec) && endSec > 0
        ? (performance.now() / 1000) >= endSec
        : (Number.isFinite(loopEndSec) && loopEndSec > 0 && elapsed >= loopEndSec);
      const loopTimedOut = isEventAnim && hasStartTime && hasTimedEnd;

      const shouldRevertToIdle = !(activeLinePose && activeLinePose.revertToIdle === false);
      let revertedToIdle = false;
      if (isEventAnim && hasStartTime && shouldRevertToIdle && (loopTimedOut || (!hasExplicitDuration && !isLooped && requestedFrameIndex >= frames.length))) {
        const endAnim = !activeLinePose._playingEndAnim ? findEndAnimationName(sheet, animationName) : '';
        if (endAnim) {
          const endSheet = resolveAnimationSourceSheet(sheet, endAnim);
          const endFrames = endSheet?.animations?.[endAnim];
          if (Array.isArray(endFrames) && endFrames.length) {
            const endSettings = (sheet.animationSettings && sheet.animationSettings[endAnim]) ||
              (endSheet.animationSettings && endSheet.animationSettings[endAnim]);
            const endFps = Number.isFinite(endSettings?.fps) && endSettings.fps > 0
              ? endSettings.fps
              : (Number.isFinite(endSheet.frameRate) ? Math.max(1, endSheet.frameRate) : 24);
            const endDur = Math.max(0.05, endFrames.length / endFps);
            const curNowSec = performance.now() / 1000;
            activeLinePose.animation = endAnim;
            activeLinePose._playingEndAnim = true;
            activeLinePose.startedAt = curNowSec;
            activeLinePose.timer = endDur;
            activeLinePose.endTimeSec = endDur;
            activeLinePose.endSec = curNowSec + endDur;
            animationName = endAnim;
            activeSheet = endSheet;
            imageAsset = getImageAsset(activeSheet && activeSheet.pngUrl);
            if (!imageAsset || !imageAsset.loaded) return;
            frames = endFrames;
            animationSettings = endSettings;
            frameRate = endFps;
            elapsed = 0;
            requestedFrameIndex = 0;
          }
        }
        if (!activeLinePose._playingEndAnim) {
          if (activeLinePose.isEvent) activeLinePose.finished = true;
          delete activeLinePose.animation;
        delete activeLinePose.endTimeSec;
        delete activeLinePose.forced;
        delete activeLinePose.isEvent;
        delete activeLinePose.startTime;
        delete activeLinePose.time;
        activeLinePose.timer = 0;
        activeLinePose = null;
        revertedToIdle = true;
        animationName = getSpriteAnimationName(sheet, -1, Boolean(altIdleActive));
        activeSheet = resolveAnimationSourceSheet(sheet, animationName);
        imageAsset = getImageAsset(activeSheet && activeSheet.pngUrl);
        if (!imageAsset || !imageAsset.loaded) return;
        frames = activeSheet.animations && activeSheet.animations[animationName];
        if (!Array.isArray(frames) || !frames.length) return;
        animationSettings = (sheet.animationSettings && sheet.animationSettings[animationName]) ||
          (activeSheet.animationSettings && activeSheet.animationSettings[animationName]);
        frameRate = Number.isFinite(animationSettings && animationSettings.fps) && animationSettings.fps > 0
          ? animationSettings.fps
          : Number.isFinite(activeSheet.frameRate) ? Math.max(1, activeSheet.frameRate) : 24;
        hasStartTime = false;
        requestedFrameIndex = Math.floor(safeNowSec * frameRate);
        }
      }

      // If this animation has a matching "<name>-loop" animation, play it once the intro finishes until reverting to idle
      let forceLoop = false;
      const loopAnimName = (!isEditingCharacter && !revertedToIdle && hasStartTime && requestedFrameIndex >= frames.length)
        ? findLoopAnimationName(sheet, animationName)
        : '';
      if (loopAnimName) {
        const loopSheet = resolveAnimationSourceSheet(sheet, loopAnimName);
        const loopImageAsset = getImageAsset(loopSheet && loopSheet.pngUrl);
        const loopFrames = loopSheet && loopSheet.animations && loopSheet.animations[loopAnimName];
        if (loopImageAsset && loopImageAsset.loaded && Array.isArray(loopFrames) && loopFrames.length) {
          const introDuration = frames.length / frameRate;
          animationName = loopAnimName;
          activeSheet = loopSheet;
          imageAsset = loopImageAsset;
          frames = loopFrames;
          animationSettings = (sheet.animationSettings && sheet.animationSettings[animationName]) ||
            (activeSheet.animationSettings && activeSheet.animationSettings[animationName]);
          frameRate = Number.isFinite(animationSettings && animationSettings.fps) && animationSettings.fps > 0
            ? animationSettings.fps
            : Number.isFinite(activeSheet.frameRate) ? Math.max(1, activeSheet.frameRate) : 24;
          const loopElapsed = Math.max(0, elapsed - introDuration);
          requestedFrameIndex = Math.floor(loopElapsed * frameRate);
          forceLoop = true;
        }
      }

      const isSingOrMiss = pose >= 0 && pose <= 4;
      const explicitLoop = animationSettings && typeof animationSettings.looped === 'boolean'
        ? animationSettings.looped
        : !isSingOrMiss;
      const holdLastFrame = !forceLoop && isEventAnim && !shouldRevertToIdle && (loopTimedOut || requestedFrameIndex >= frames.length);
      const shouldClamp = !forceLoop && (holdLastFrame || (hasStartTime && !explicitLoop));
      const frameIndex = shouldClamp
        ? Math.min(frames.length - 1, Math.max(0, requestedFrameIndex))
        : ((requestedFrameIndex % frames.length) + frames.length) % frames.length;
      const frame = frames[frameIndex];

      ctx.save();
      ctx.globalAlpha *= opacity === undefined ? 1 : opacity;
      const usePsychOffsets = Boolean(sheet.usePsychOffsets || activeSheet.usePsychOffsets);
      const usePositionFix = Boolean(sheet.positionFix === true || activeSheet.positionFix === true);
      const effectiveTopLeft = originTopLeft || (usePsychOffsets && !usePositionFix);
      const baseOffsetX = Number.isFinite(activeSheet.offsetX) ? activeSheet.offsetX : (sheet.offsetX || 0);
      const baseOffsetY = Number.isFinite(activeSheet.offsetY) ? activeSheet.offsetY : (sheet.offsetY || 0);
      const rawOffsetX = Number.isFinite(animationSettings && animationSettings.offsetX)
        ? animationSettings.offsetX : baseOffsetX;
      const rawOffsetY = Number.isFinite(animationSettings && animationSettings.offsetY)
        ? animationSettings.offsetY : baseOffsetY;
      const isFlippedX = Boolean(activeSheet.flipX !== undefined ? activeSheet.flipX : sheet.flipX);
      const flipScaleX = isFlippedX ? -1 : 1;
      const sheetScaleX = Number.isFinite(activeSheet.scaleX) ? activeSheet.scaleX : (sheet.scaleX || 1);
      const sheetScaleY = Number.isFinite(activeSheet.scaleY) ? activeSheet.scaleY : (sheet.scaleY || 1);
      const totalScaleX = (scaleX || 1) * sheetScaleX;
      const totalScaleY = (scaleY || 1) * sheetScaleY;
      const offsetX = usePsychOffsets ? (-rawOffsetX * totalScaleX) : rawOffsetX;
      const offsetY = usePsychOffsets ? (-rawOffsetY * totalScaleY) : rawOffsetY;
      ctx.translate(x + offsetX, y + offsetY);
      ctx.scale(totalScaleX * flipScaleX, totalScaleY);
      if (x === 1330 && y === 1040 && Math.random() < 0.02) {
        console.log('[DrawChar]', { animationName, frame, x, y, offsetX, offsetY, totalScaleX: (scaleX || 1) * sheetScaleX * flipScaleX, totalScaleY: (scaleY || 1) * sheetScaleY, originTopLeft });
      }


      const activeShader = skipShader
        ? null
        : ((hasActiveShader(shader) ? shader : null) ||
           (activeSheet && hasActiveShader(activeSheet.shader) ? activeSheet.shader : null) ||
           (sheet && hasActiveShader(sheet.shader) ? sheet.shader : null));

      if (activeSheet.isTextureAtlas && activeSheet.atlasData) {
        const timelineFrame = Number.isFinite(frame) ? frame : 0;
        if (!effectiveTopLeft) {
          if (!activeSheet._cachedBottomCenterAnchor) {
            const idleAnimName = getSpriteAnimationName(activeSheet, -1, false);
            const idleFrames = idleAnimName && activeSheet.animations && activeSheet.animations[idleAnimName];
            const refFrame = Array.isArray(idleFrames) && Number.isFinite(idleFrames[0]) ? idleFrames[0] : 0;
            const refBounds = getAnimateTimelineFrameBounds(
              activeSheet.atlasData,
              activeSheet.atlasData.mainTimeline,
              refFrame
            );
            activeSheet._cachedBottomCenterAnchor = (Number.isFinite(refBounds.minX) && Number.isFinite(refBounds.maxY))
              ? { x: -(refBounds.minX + refBounds.maxX) / 2, y: -refBounds.maxY }
              : { x: 0, y: 0 };
          }
          ctx.translate(activeSheet._cachedBottomCenterAnchor.x, activeSheet._cachedBottomCenterAnchor.y);
        }
        const kbEyeState = getKbEyeState(charId, animationName);
        const hiddenLayers = Array.isArray(activeSheet.hiddenAtlasLayers) ? activeSheet.hiddenAtlasLayers : null;
        drawCharacterWithShader(ctx, activeShader, targetCtx => {
          renderAnimateTimelineFrame(targetCtx, imageAsset, activeSheet.atlasData, activeSheet.atlasData.mainTimeline, timelineFrame, 0, kbEyeState, null, hiddenLayers);
        });
        ctx.restore();
        return;
      }


      if (!frame || ![frame.x, frame.y, frame.width, frame.height].every(Number.isFinite) ||
          frame.width <= 0 || frame.height <= 0) {
        ctx.restore();
        return;
      }
      const frameSource = getCachedSpriteFrame(imageAsset, frame);
      const drawW = frameSource.width;
      const drawH = frameSource.height;
      let refFrame = frame;
      if (usePsychOffsets) {
        if (!sheet._psychRefFrame) {
          const idleName = getSpriteAnimationName(sheet, -1, false);
          const idleSrc = idleName ? resolveAnimationSourceSheet(sheet, idleName) : activeSheet;
          const idleFrames = idleName && idleSrc?.animations?.[idleName];
          const firstIdle = Array.isArray(idleFrames) && idleFrames[0] && typeof idleFrames[0] === 'object'
            ? idleFrames[0]
            : frame;
          sheet._psychRefFrame = firstIdle;
        }
        refFrame = sheet._psychRefFrame || frame;
      }
      const refW = Number.isFinite(refFrame.frameWidth) && refFrame.frameWidth > 0
        ? refFrame.frameWidth
        : (Number.isFinite(refFrame.width) && refFrame.width > 0 ? refFrame.width : drawW);
      const refH = Number.isFinite(refFrame.frameHeight) && refFrame.frameHeight > 0
        ? refFrame.frameHeight
        : (Number.isFinite(refFrame.height) && refFrame.height > 0 ? refFrame.height : drawH);
      const frameX = Number.isFinite(frame.frameX) ? frame.frameX : 0;
      const frameY = Number.isFinite(frame.frameY) ? frame.frameY : 0;

      const anchorX = effectiveTopLeft ? 0 : -refW / 2;
      const anchorY = effectiveTopLeft ? 0 : -refH;
      drawCharacterWithShader(ctx, activeShader, targetCtx => {
        targetCtx.drawImage(
          frameSource,
          anchorX - frameX, anchorY - frameY, drawW, drawH
        );
      });
      ctx.restore();
    }

    function drawBuiltInStageBackdrop(ctx, width, height, song = AppState.activeSong) {
      const theme = song && song.customStage && song.customStage.theme;
      const useBasement = theme && theme !== 'auto' ? theme === 'basement' : isSkidAndPumpSong(song);
      if (useBasement) {
        const hasCustomLightning = Boolean(song?.customStage?.lightningEnabled);
        const flash = hasCustomLightning ? 0 : updateSpookyLightning(performance.now() / 1000);

        // Dark Spooky Mansion / Basement Walls
        const wallGrad = ctx.createLinearGradient(0, 0, 0, height);
        wallGrad.addColorStop(0, flash > 0.2 ? '#29325c' : '#0d0c18');
        wallGrad.addColorStop(0.75, flash > 0.2 ? '#343f70' : '#161426');
        wallGrad.addColorStop(1, '#090812');
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, width, height);

        // Wooden Wall Wainscoting & Beams
        ctx.fillStyle = '#1b1421';
        ctx.fillRect(0, height * 0.56, width, height * 0.20);
        ctx.strokeStyle = '#09070d';
        ctx.lineWidth = 3;
        for (let x = 40; x < width; x += 90) {
          ctx.beginPath();
          ctx.moveTo(x, height * 0.56);
          ctx.lineTo(x, height * 0.76);
          ctx.stroke();
        }

        // Basement Window with Storm Sky & Lightning Bolt
        const winW = Math.min(260, width * 0.24);
        const winH = Math.min(180, height * 0.26);
        const winX = width * 0.5 - winW / 2;
        const winY = height * 0.14;

        ctx.fillStyle = flash > 0.15 ? `rgba(186, 230, 253, ${0.35 + flash * 0.65})` : '#131b36';
        ctx.fillRect(winX, winY, winW, winH);

        // Jagged Lightning Bolt inside Window during Strike
        if (flash > 0.35) {
          ctx.save();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.moveTo(winX + winW * 0.35, winY + 8);
          ctx.lineTo(winX + winW * 0.52, winY + winH * 0.45);
          ctx.lineTo(winX + winW * 0.40, winY + winH * 0.48);
          ctx.lineTo(winX + winW * 0.62, winY + winH - 10);
          ctx.stroke();
          ctx.restore();
        }

        // Window Frame & Mullions
        ctx.strokeStyle = '#0b0814';
        ctx.lineWidth = 8;
        ctx.strokeRect(winX, winY, winW, winH);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(winX + winW / 2, winY);
        ctx.lineTo(winX + winW / 2, winY + winH);
        ctx.moveTo(winX, winY + winH / 2);
        ctx.lineTo(winX + winW, winY + winH / 2);
        ctx.stroke();

        // Moonbeam / Lightning Shaft cast onto Basement Floor
        ctx.fillStyle = `rgba(125, 211, 252, ${0.05 + flash * 0.24})`;
        ctx.beginPath();
        ctx.moveTo(winX, winY + winH);
        ctx.lineTo(winX + winW, winY + winH);
        ctx.lineTo(winX + winW + 110, height);
        ctx.lineTo(winX - 110, height);
        ctx.closePath();
        ctx.fill();

        // Basement Stone/Wood Floor
        ctx.fillStyle = '#12101c';
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
        ctx.strokeStyle = '#2c2542';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, height * 0.76);
        ctx.lineTo(width, height * 0.76);
        ctx.stroke();
        return;
      }

      if (theme === 'main' || ((!theme || theme === 'auto') && isDaddyDearestSong(song))) {
        // Concert Theater Backdrop for Daddy Dearest
        const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
        bgGrad.addColorStop(0, '#190a29');
        bgGrad.addColorStop(0.7, '#2d1145');
        bgGrad.addColorStop(1, '#0e0717');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // Back Stage Wall & Speakers
        const spkW = Math.min(130, width * 0.12);
        const spkH = Math.min(190, height * 0.28);
        [width * 0.34 - spkW / 2, width * 0.66 - spkW / 2].forEach(sx => {
          const sy = height * 0.76 - spkH;
          ctx.fillStyle = '#14111f';
          ctx.strokeStyle = '#090710';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.roundRect(sx, sy, spkW, spkH, 10);
          ctx.fill();
          ctx.stroke();

          // Woofer cones
          [sy + spkH * 0.3, sy + spkH * 0.72].forEach(cy => {
            ctx.fillStyle = '#272238';
            ctx.beginPath();
            ctx.arc(sx + spkW / 2, cy, spkW * 0.28, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        });

        // Crimson Velvet Stage Curtains on Left & Right
        ctx.fillStyle = '#7f1d1d';
        ctx.strokeStyle = '#0b0814';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(width * 0.16, 0);
        ctx.quadraticCurveTo(width * 0.11, height * 0.45, width * 0.15, height * 0.78);
        ctx.lineTo(0, height * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(width, 0);
        ctx.lineTo(width * 0.84, 0);
        ctx.quadraticCurveTo(width * 0.89, height * 0.45, width * 0.85, height * 0.78);
        ctx.lineTo(width, height * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Top Stage Valance Curtain
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(0, 0, width, height * 0.08);
        ctx.strokeRect(0, 0, width, height * 0.08);

        // Wooden Concert Stage Floor with Footlights
        const floorGrad = ctx.createLinearGradient(0, height * 0.76, 0, height);
        floorGrad.addColorStop(0, '#3b1d2a');
        floorGrad.addColorStop(1, '#180c14');
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, height * 0.76, width, height * 0.24);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, height * 0.76);
        ctx.lineTo(width, height * 0.76);
        ctx.stroke();

        // Warm Overhead Spotlights
        ctx.fillStyle = 'rgba(255, 42, 133, 0.08)';
        ctx.beginPath();
        ctx.moveTo(width * 0.2, 0);
        ctx.lineTo(width * 0.04, height * 0.82);
        ctx.lineTo(width * 0.36, height * 0.82);
        ctx.fill();

        ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
        ctx.beginPath();
        ctx.moveTo(width * 0.8, 0);
        ctx.lineTo(width * 0.64, height * 0.82);
        ctx.lineTo(width * 0.96, height * 0.82);
        ctx.fill();
        return;
      }

      // Default Neutral Stage for Custom Tracks
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#140b2e');
      bgGrad.addColorStop(0.65, '#251047');
      bgGrad.addColorStop(1, '#0b0717');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#18112c';
      ctx.fillRect(0, height * 0.76, width, height * 0.24);
      ctx.strokeStyle = '#ff2a85';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.76);
      ctx.lineTo(width, height * 0.76);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0, 240, 255, 0.06)';
      ctx.beginPath();
      ctx.moveTo(width * 0.8, 0);
      ctx.lineTo(width * 0.6, height);
      ctx.lineTo(width, height);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 42, 133, 0.06)';
      ctx.beginPath();
      ctx.moveTo(width * 0.2, 0);
      ctx.lineTo(0, height);
      ctx.lineTo(width * 0.4, height);
      ctx.fill();
    }

    const pixelShapeCanvas = document.createElement('canvas');

    function drawCustomShapeItem(ctx, item) {
      if (item.antialias === false) {
        const bounds = item.shape === 'polygon' && Array.isArray(item.points) && item.points.length
          ? item.points.reduce((result, point) => ({
              left: Math.min(result.left, point[0]),
              right: Math.max(result.right, point[0]),
              top: Math.min(result.top, point[1]),
              bottom: Math.max(result.bottom, point[1])
            }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity })
          : { left: -50, right: 50, top: -50, bottom: 50 };
        const padding = Math.max(4, (item.strokeWidth || 4) / 2) + 2;
        const left = bounds.left - padding;
        const top = bounds.top - padding;
        const width = Math.max(1, bounds.right - bounds.left + padding * 2);
        const height = Math.max(1, bounds.bottom - bounds.top + padding * 2);
        if (![left, top, width, height].every(Number.isFinite) || width > 4096 || height > 4096) {
          drawCustomShapeItem(ctx, { ...item, antialias: true });
          return;
        }
        const pixelScale = 0.5;
        pixelShapeCanvas.width = Math.ceil(width * pixelScale);
        pixelShapeCanvas.height = Math.ceil(height * pixelScale);
        const pixelCtx = pixelShapeCanvas.getContext('2d');
        pixelCtx.translate(-left * pixelScale, -top * pixelScale);
        pixelCtx.scale(pixelScale, pixelScale);
        drawCustomShapeItem(pixelCtx, {
          ...item,
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          opacity: 1,
          antialias: true
        });

        ctx.save();
        ctx.globalAlpha *= item.opacity !== undefined ? item.opacity : 1;
        ctx.translate(item.x, item.y);
        if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
        ctx.scale(item.scaleX || 1, item.scaleY || 1);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pixelShapeCanvas, left, top, pixelShapeCanvas.width / pixelScale, pixelShapeCanvas.height / pixelScale);
        ctx.restore();
        return;
      }

      ctx.save();
      ctx.globalAlpha *= item.opacity !== undefined ? item.opacity : 1;
      ctx.translate(item.x, item.y);
      if (item.rotation) {
        ctx.rotate((item.rotation * Math.PI) / 180);
      }
      ctx.scale(item.scaleX || 1, item.scaleY || 1);

      const size = 50;
      const hasOutline = item.hasOutline !== false;
      const strokeW = item.strokeWidth || 4;
      const fillColor = typeof item.fillColor === 'string' && /^#[0-9a-f]{6}$/i.test(item.fillColor)
        ? item.fillColor : '#ff2a85';
      const strokeColor = item.strokeColor || '#0b0814';
      const gradientColor = typeof item.gradientColor === 'string' && /^#[0-9a-f]{6}$/i.test(item.gradientColor)
        ? item.gradientColor : fillColor;
      const cropped = Boolean(item.cropped);
      const cropDir = item.cropDir || 'top';
      const radius = item.cornerRadius || 0;
      let fillStyle = fillColor;
      if (item.gradientEnabled) {
        const angle = ((Number(item.gradientAngle) || 0) * Math.PI) / 180;
        const dx = Math.cos(angle) * size;
        const dy = Math.sin(angle) * size;
        const gradient = ctx.createLinearGradient(-dx, -dy, dx, dy);
        gradient.addColorStop(0, fillColor);
        gradient.addColorStop(1, gradientColor);
        fillStyle = gradient;
      }

      ctx.fillStyle = fillStyle;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (item.shape === 'polygon' && Array.isArray(item.points) && item.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(item.points[0][0], item.points[0][1]);
        for (let i = 1; i < item.points.length; i++) {
          ctx.lineTo(item.points[i][0], item.points[i][1]);
        }
        ctx.closePath();
        ctx.fill();
        if (hasOutline) ctx.stroke();
      } else if (item.shape === 'line') {
        const len = size;
        ctx.beginPath();
        if (cropped) {
          if (cropDir === 'left') {
            ctx.moveTo(-len, 0);
            ctx.lineTo(0, 0);
          } else {
            ctx.moveTo(0, 0);
            ctx.lineTo(len, 0);
          }
        } else {
          ctx.moveTo(-len, 0);
          ctx.lineTo(len, 0);
        }
        ctx.strokeStyle = item.gradientEnabled ? fillStyle : hasOutline ? strokeColor : fillStyle;
        ctx.lineWidth = Math.max(2, strokeW);
        ctx.stroke();
      } else if (item.shape === 'square') {
        let rx = -size;
        let ry = -size;
        let rw = size * 2;
        let rh = size * 2;

        if (cropped) {
          if (cropDir === 'top') rh = size;
          else if (cropDir === 'bottom') { ry = 0; rh = size; }
          else if (cropDir === 'left') rw = size;
          else if (cropDir === 'right') { rx = 0; rw = size; }
        }

        ctx.beginPath();
        if (radius > 0 && ctx.roundRect) {
          ctx.roundRect(rx, ry, rw, rh, radius);
        } else {
          ctx.rect(rx, ry, rw, rh);
        }
        ctx.fill();
        if (hasOutline) ctx.stroke();
      } else if (item.shape === 'triangle') {
        ctx.beginPath();
        if (cropped && cropDir === 'bottom') {
          ctx.moveTo(0, size);
          ctx.lineTo(-size, -size);
          ctx.lineTo(size, -size);
        } else {
          ctx.moveTo(0, -size);
          ctx.lineTo(size, size);
          ctx.lineTo(-size, size);
        }
        ctx.closePath();
        ctx.fill();
        if (hasOutline) ctx.stroke();
      } else if (item.shape === 'star') {
        const spikes = 5;
        const outerR = size;
        const innerR = size * 0.45;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = (i * Math.PI) / spikes - Math.PI / 2;
          const px = Math.cos(angle) * r;
          const py = Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        if (hasOutline) ctx.stroke();
      } else if (item.shape === 'arc') {
        let startA = 0;
        let endA = Math.PI * 2;
        if (cropped) {
          if (cropDir === 'top') { startA = Math.PI; endA = 0; }
          else if (cropDir === 'bottom') { startA = 0; endA = Math.PI; }
          else if (cropDir === 'left') { startA = Math.PI * 0.5; endA = Math.PI * 1.5; }
          else if (cropDir === 'right') { startA = -Math.PI * 0.5; endA = Math.PI * 0.5; }
        }
        ctx.beginPath();
        ctx.arc(0, 0, size, startA, endA);
        ctx.strokeStyle = item.gradientEnabled ? fillStyle : hasOutline ? strokeColor : fillStyle;
        ctx.lineWidth = Math.max(3, strokeW);
        ctx.stroke();
      } else {
        // Default: Circle / Half-Circle
        let startA = 0;
        let endA = Math.PI * 2;
        if (cropped) {
          if (cropDir === 'top') { startA = Math.PI; endA = 0; }
          else if (cropDir === 'bottom') { startA = 0; endA = Math.PI; }
          else if (cropDir === 'left') { startA = Math.PI * 0.5; endA = Math.PI * 1.5; }
          else if (cropDir === 'right') { startA = -Math.PI * 0.5; endA = Math.PI * 0.5; }
        }
        ctx.beginPath();
        ctx.arc(0, 0, size, startA, endA);
        if (cropped) ctx.closePath();
        ctx.fill();
        if (hasOutline) ctx.stroke();
      }

      ctx.restore();
    }

    function drawArrowShape(ctx, x, y, size, lane, fillColor, strokeColor = '#0b0814', alpha = 1) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(LANE_ANGLES[lane % 4]);

      const r = size * 0.48;
      ctx.fillStyle = fillColor;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2.5, size * 0.08);
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(0, -r);
      ctx.lineTo(0, -r * 0.42);
      ctx.lineTo(-r * 0.92, -r * 0.42);
      ctx.lineTo(-r * 0.92, r * 0.42);
      ctx.lineTo(0, r * 0.42);
      ctx.lineTo(0, r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    const FUNKIN_NOTE_ASSETS = (() => {
      const base = [
        'https:/',
        'raw.' + 'githubusercontent.com',
        'AstrialHolloway',
        'South-Tech-Web-and-Computer-Programming',
        'main',
        'Games',
        'songs',
        'images',
        'gui',
        'regular',
        ''
      ].join('/');
      return {
        repoRoot: base,
        notesPng: base + 'default.png',
        notesXml: base + 'default.xml',
        splashesPng: base + 'noteSplashes.png',
        splashesXml: base + 'noteSplashes.xml'
      };
    })();

    const FunkinNoteSprites = {
      notesAtlas: null,
      splashesAtlas: null,
      loading: false,
      loaded: false,
      customNoteCache: new Map(),
      customSplashCache: new Map(),
      guiJsonCatalog: null,
      guiJsonPromise: null,
      namedSkinCache: new Map(),

      async loadGuiSkinCatalog(forceRefresh = false) {
        if (this.guiJsonCatalog && !forceRefresh) return this.guiJsonCatalog;
        if (this.guiJsonPromise && !forceRefresh) return this.guiJsonPromise;
        const runPromise = (async () => {
          const list = new Array();
          if (typeof getGithubSongFiles === 'function') {
            try {
              const files = await getGithubSongFiles(forceRefresh);
              files.forEach(f => {
                const p = f && f.path ? String(f.path) : '';
                if (!/\.json$/i.test(p)) return;
                const parts = p.split('/');
                const guiIdx = parts.findIndex(seg => seg.toLowerCase() === 'gui');
                if (guiIdx === -1 || guiIdx === parts.length - 1) return;
                if (guiIdx > 0 && parts[guiIdx - 1].toLowerCase() === 'images') return;
                const fileName = parts[parts.length - 1].replace(/\.json$/i, '');
                const isSplash = /splash$/i.test(fileName);
                const rawUrl = typeof githubSongRawUrl === 'function'
                  ? normalizeGitHubAudioUrl(githubSongRawUrl(p))
                  : FUNKIN_NOTE_ASSETS.repoRoot.replace(/images\/gui\/regular\/$/, '') + p.split('/').map(encodeURIComponent).join('/');
                list.push({
                  name: fileName,
                  baseName: isSplash ? fileName.replace(/splash$/i, '') : fileName,
                  kind: isSplash ? 'splash' : 'note',
                  path: p,
                  url: rawUrl
                });
              });
            } catch (_) {}
          }
          this.guiJsonCatalog = list;
          if (this.guiJsonPromise === runPromise) {
            this.guiJsonPromise = null;
          }
          return list;
        })();
        this.guiJsonPromise = runPromise;
        return runPromise;
      },

      resolveNamedSkin(skinRef, kind) {
        if (!skinRef) return null;
        if (typeof skinRef === 'object' && skinRef.xmlUrl && skinRef.pngUrl) return skinRef;
        const targetName = (typeof skinRef === 'string' ? skinRef : (skinRef.name || '')).trim().replace(/\.json$/i, '');
        if (!targetName) return null;
        const cacheKey = kind + ':' + targetName.toLowerCase();
        if (this.namedSkinCache.has(cacheKey)) {
          return this.namedSkinCache.get(cacheKey);
        }
        this.namedSkinCache.set(cacheKey, null);
        this.loadGuiSkinCatalog().then(async catalog => {
          const match = catalog.find(entry => entry.name.toLowerCase() === targetName.toLowerCase());
          if (!match) return;
          const res = await fetch(match.url);
          if (!res.ok) return;
          const parsed = await res.json();
          if (parsed && parsed.xmlUrl && parsed.pngUrl) {
            parsed.name = parsed.name || match.name;
            this.namedSkinCache.set(cacheKey, parsed);
          }
        }).catch(() => {});
        return null;
      },

      isEnabled() {
        return Boolean(typeof AppState !== 'undefined' && AppState.options && AppState.options.funkinStyleMenus);
      },

      async preloadSkinSheet(skinObj, cacheMap) {
        if (!skinObj || !skinObj.xmlUrl || !skinObj.pngUrl) return;
        const key = skinObj.xmlUrl + '|' + skinObj.pngUrl;
        let entry = cacheMap.get(key);
        if (!entry) {
          entry = { atlas: null, loading: true, failed: false, pngUrl: normalizeGitHubAudioUrl(skinObj.pngUrl) };
          cacheMap.set(key, entry);
        }
        const imgAsset = getImageAsset(entry.pngUrl);
        const imgPromise = (!imgAsset || imgAsset.loaded || imgAsset.failed)
          ? Promise.resolve()
          : new Promise(resolve => {
              const t = setTimeout(resolve, 10000);
              imgAsset.image.addEventListener('load', () => { clearTimeout(t); resolve(); }, { once: true });
              imgAsset.image.addEventListener('error', () => { clearTimeout(t); resolve(); }, { once: true });
            });
        const xmlPromise = entry.atlas
          ? Promise.resolve()
          : fetch(normalizeGitHubAudioUrl(skinObj.xmlUrl))
              .then(r => {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.text();
              })
              .then(txt => {
                entry.atlas = parseSparrowAtlas(txt);
              })
              .catch(() => {
                entry.failed = true;
              })
              .finally(() => {
                entry.loading = false;
              });
        await Promise.all([imgPromise, xmlPromise]);
      },

      async preloadForSong(song) {
        if (!song || !this.isEnabled()) return;
        const rawNoteRef = song.noteSkin || (typeof song.customNoteSkin === 'string' ? song.customNoteSkin : song.customNoteSkin?.name || '');
        const rawSplashRef = song.splashSkin || (typeof song.customSplashSkin === 'string' ? song.customSplashSkin : song.customSplashSkin?.name || '');

        if (rawNoteRef || rawSplashRef) {
          const catalog = await this.loadGuiSkinCatalog(true);
          const fetchFreshSkin = async (ref, kind) => {
            if (!ref || typeof ref !== 'string' || !ref.trim()) return null;
            const target = ref.trim().replace(/\.json$/i, '').toLowerCase();
            const key = kind + ':' + target;
            const match = catalog.find(e => e.name.toLowerCase() === target) ||
              (kind === 'splash' ? catalog.find(e => e.kind === 'splash' && e.baseName.toLowerCase() === target) : null);
            if (!match) return null;
            try {
              const bustUrl = `${match.url}${match.url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
              const res = await fetch(bustUrl, { cache: 'no-store' });
              if (!res.ok) return this.namedSkinCache.get(key) || null;
              const parsed = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
              if (parsed && parsed.xmlUrl && parsed.pngUrl) {
                parsed.name = parsed.name || match.name;
                this.namedSkinCache.set(key, parsed);
                if (kind === 'note') {
                  song.noteSkin = match.name;
                  song.customNoteSkin = parsed;
                } else {
                  song.splashSkin = match.name;
                  song.customSplashSkin = parsed;
                }
                return parsed;
              }
            } catch (_) {}
            return this.namedSkinCache.get(key) || null;
          };

          await fetchFreshSkin(rawNoteRef, 'note');
          // Use explicit splashSkin if provided, otherwise auto-pair [noteNameHere]splash.json
          const effectiveSplashRef = rawSplashRef || (rawNoteRef ? `${rawNoteRef.replace(/\.json$/i, '')}splash` : '');
          if (effectiveSplashRef) {
            await fetchFreshSkin(effectiveSplashRef, 'splash');
          }
        }

        const resolvedNote = this.resolveNamedSkin(song.customNoteSkin || song.noteSkin, 'note');
        const resolvedSplash = this.resolveNamedSkin(song.customSplashSkin || song.splashSkin, 'splash');
        await Promise.all([
          this.preloadSkinSheet(resolvedNote, this.customNoteCache),
          this.preloadSkinSheet(resolvedSplash, this.customSplashCache)
        ]);
      },

      getActiveNoteSkin(song = typeof AppState !== 'undefined' ? AppState.activeSong : null) {
        const rawRef = song && (song.customNoteSkin || song.noteSkin);
        const skin = this.resolveNamedSkin(rawRef, 'note');
        if (!skin || !skin.xmlUrl || !skin.pngUrl) return null;
        const key = skin.xmlUrl + '|' + skin.pngUrl;
        let entry = this.customNoteCache.get(key);
        if (!entry) {
          entry = { atlas: null, loading: true, failed: false, pngUrl: normalizeGitHubAudioUrl(skin.pngUrl) };
          this.customNoteCache.set(key, entry);
          getImageAsset(entry.pngUrl);
          fetch(normalizeGitHubAudioUrl(skin.xmlUrl))
            .then(r => {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.text();
            })
            .then(txt => {
              entry.atlas = parseSparrowAtlas(txt);
            })
            .catch(() => {
              entry.failed = true;
            })
            .finally(() => {
              entry.loading = false;
            });
        }
        return entry.atlas ? { ...skin, atlas: entry.atlas, resolvedPngUrl: entry.pngUrl } : null;
      },

      getActiveSplashSkin(song = typeof AppState !== 'undefined' ? AppState.activeSong : null) {
        const rawRef = song && (song.customSplashSkin || song.splashSkin);
        const skin = this.resolveNamedSkin(rawRef, 'splash');
        if (!skin || !skin.xmlUrl || !skin.pngUrl) return null;
        const key = `${skin.xmlUrl}|${skin.pngUrl}`;
        let entry = this.customSplashCache.get(key);
        if (!entry) {
          entry = { atlas: null, loading: true, failed: false, pngUrl: normalizeGitHubAudioUrl(skin.pngUrl) };
          this.customSplashCache.set(key, entry);
          getImageAsset(entry.pngUrl);
          fetch(normalizeGitHubAudioUrl(skin.xmlUrl))
            .then(r => {
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              return r.text();
            })
            .then(txt => {
              entry.atlas = parseSparrowAtlas(txt);
            })
            .catch(() => {
              entry.failed = true;
            })
            .finally(() => {
              entry.loading = false;
            });
        }
        return entry.atlas ? { ...skin, atlas: entry.atlas, resolvedPngUrl: entry.pngUrl } : null;
      },


      async resolveAssetUrls() {
        if (typeof getGithubSongFiles !== 'function') return;
        try {
          const files = await getGithubSongFiles();
          const nonEditorFiles = files.filter(
            f => f && f.path && !/(?:^|\/)editor(?:\/|$)/i.test(f.path)
          );
          const toRaw = (p) => typeof githubSongRawUrl === 'function'
            ? normalizeGitHubAudioUrl(githubSongRawUrl(p))
            : FUNKIN_NOTE_ASSETS.repoRoot + 'songs/' + p.split('/').map(encodeURIComponent).join('/');

          const noteXml = nonEditorFiles.find(f => /(?:^|\/)default\.xml$/i.test(f.path));
          if (noteXml) {
            const noteDir = noteXml.path.replace(/\/default\.xml$/i, '');
            const notePng = nonEditorFiles.find(f => f.path.toLowerCase() === `${noteDir}/default.png`.toLowerCase());
            FUNKIN_NOTE_ASSETS.notesXml = toRaw(noteXml.path);
            if (notePng) FUNKIN_NOTE_ASSETS.notesPng = toRaw(notePng.path);
          }

          const splashXml = nonEditorFiles.find(f => /(?:^|\/)noteSplashes\.xml$/i.test(f.path));
          if (splashXml) {
            const splashDir = splashXml.path.replace(/\/noteSplashes\.xml$/i, '');
            const splashPng = nonEditorFiles.find(f => f.path.toLowerCase() === `${splashDir}/noteSplashes.png`.toLowerCase());
            FUNKIN_NOTE_ASSETS.splashesXml = toRaw(splashXml.path);
            if (splashPng) FUNKIN_NOTE_ASSETS.splashesPng = toRaw(splashPng.path);
          }
        } catch (_) {}
      },

      async ensureLoaded() {
        if (this.loaded || this.loading) return;
        this.loading = true;
        try {
          await this.resolveAssetUrls();
          getImageAsset(FUNKIN_NOTE_ASSETS.notesPng);
          getImageAsset(FUNKIN_NOTE_ASSETS.splashesPng);
          const [notesXmlText, splashesXmlText] = await Promise.all([
            fetch(FUNKIN_NOTE_ASSETS.notesXml).then(r => {
              if (!r.ok) throw new Error(`notesXml HTTP ${r.status}`);
              return r.text();
            }),
            fetch(FUNKIN_NOTE_ASSETS.splashesXml).then(r => {
              if (!r.ok) throw new Error(`splashesXml HTTP ${r.status}`);
              return r.text();
            })
          ]);
          this.notesAtlas = parseSparrowAtlas(notesXmlText);
          this.splashesAtlas = parseSparrowAtlas(splashesXmlText);
          this.loaded = true;
        } catch (err) {
          console.error('[FunkinNoteSprites] Failed to load:', err);
        } finally {
          this.loading = false;
        }
      },

      drawSubTexture(ctx, pngUrl, frame, x, y, scale, alpha = 1, alignTop = false, offsetX = 0, offsetY = 0, noAntialias = false) {
        const asset = getImageAsset(pngUrl);
        if (!asset || !asset.loaded || !frame) return false;
        const src = getCachedSpriteFrame(asset, frame);
        const fw = Number.isFinite(frame.frameWidth) && frame.frameWidth > 0 ? frame.frameWidth : src.width;
        const fh = Number.isFinite(frame.frameHeight) && frame.frameHeight > 0 ? frame.frameHeight : src.height;
        const fx = Number.isFinite(frame.frameX) ? frame.frameX : 0;
        const fy = Number.isFinite(frame.frameY) ? frame.frameY : 0;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.imageSmoothingEnabled = !noAntialias;
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        const ax = -fw / 2 + offsetX;
        const ay = alignTop ? offsetY : (-fh / 2 + offsetY);
        ctx.drawImage(src, ax - fx, ay - fy, src.width, src.height);
        ctx.restore();
        return true;
      },

      drawNoteOrReceptor(ctx, x, y, size, lane, alpha, isReceptor, receptorState = 'static', animTimeSec = 0, skinOverride = null) {
        if (!skinOverride && !this.isEnabled()) return false;
        const song = typeof AppState !== 'undefined' ? AppState.activeSong : null;
        const customSkin = skinOverride || this.getActiveNoteSkin(song);
        if (!customSkin) {
          this.ensureLoaded();
          if (!this.loaded || !this.notesAtlas) return false;
        }

        const atlas = customSkin ? customSkin.atlas : this.notesAtlas;
        const pngUrl = customSkin ? customSkin.resolvedPngUrl : FUNKIN_NOTE_ASSETS.notesPng;
        const laneKeys = ['left', 'down', 'up', 'right'];
        const dirNames = ['left', 'down', 'up', 'right'];
        const arrowDirs = ['arrowLEFT', 'arrowDOWN', 'arrowUP', 'arrowRIGHT'];
        const noteColors = ['purple', 'blue', 'green', 'red'];
        const idx = ((lane % 4) + 4) % 4;
        const laneKey = laneKeys[idx];

        let animKey;
        if (!isReceptor) {
          animKey = (customSkin?.prefixes?.note?.[laneKey]) || noteColors[idx];
        } else if (receptorState === 'confirm') {
          animKey = (customSkin?.prefixes?.confirm?.[laneKey]) || `${dirNames[idx]} confirm`;
        } else if (receptorState === 'press') {
          animKey = (customSkin?.prefixes?.press?.[laneKey]) || `${dirNames[idx]} press`;
        } else {
          animKey = (customSkin?.prefixes?.static?.[laneKey]) || arrowDirs[idx];
        }

        const staticKey = (customSkin?.prefixes?.static?.[laneKey]) || arrowDirs[idx];
        const staticFrames = atlas.animations[staticKey] || atlas.animations[arrowDirs[idx]];
        const frames = atlas.animations[animKey] || staticFrames;
        if (!Array.isArray(frames) || !frames.length) return false;

        const fps = Number(customSkin?.fps) > 0 ? Number(customSkin.fps) : 24;
        const frameIdx = (receptorState === 'confirm' || receptorState === 'press')
          ? Math.min(frames.length - 1, Math.floor(animTimeSec * fps))
          : 0;
        const frame = frames[frameIdx];

        let offX = 0;
        let offY = 0;
        const isDefaultDefaultSkin = !customSkin ||
          String(customSkin.name || '').trim().toLowerCase() === 'default' ||
          /\/default\.xml(?:[?#]|$)/i.test(String(customSkin.xmlUrl || ''));
        if (customSkin && customSkin.offsets && !isDefaultDefaultSkin) {
          const stateKey = !isReceptor ? 'note' : receptorState;
          const customOff = customSkin.offsets[stateKey]?.[laneKey];
          if (Array.isArray(customOff)) {
            offX = Number(customOff[0]) || 0;
            offY = Number(customOff[1]) || 0;
          }
        } else if (isReceptor && receptorState === 'confirm') {
          if (idx === 0) { offX = -1; offY = 0; }
          else if (idx === 1) { offX = 1; offY = 1; }
          else if (idx === 2) { offX = 0; offY = 0; }
          else if (idx === 3) { offX = -1; offY = 0; }
        } else if (isReceptor && receptorState === 'press') {
          if (idx === 3) { offX = 0; offY = -1; }
        }

        const scaleMult = Number(customSkin?.scale) > 0 ? Number(customSkin.scale) : 1.0;
        const spriteScale = (size / 156) * 1.12 * scaleMult;
        const finalAlpha = (isReceptor && receptorState !== 'static' && alpha >= 0.8) ? Math.min(1, alpha / 0.95) : alpha;
        return this.drawSubTexture(ctx, pngUrl, frame, x, y, spriteScale, finalAlpha, false, offX, offY, Boolean(customSkin?.noAntialias));
      },

      drawHoldTrail(ctx, x, yStart, yEnd, arrowSize, lane, alpha, downscroll = false, skinOverride = null) {
        if (!skinOverride && !this.isEnabled()) return false;
        const song = typeof AppState !== 'undefined' ? AppState.activeSong : null;
        const customSkin = skinOverride || this.getActiveNoteSkin(song);
        if (!customSkin) {
          this.ensureLoaded();
          if (!this.loaded || !this.notesAtlas) return false;
        }

        const atlas = customSkin ? customSkin.atlas : this.notesAtlas;
        const pngUrl = customSkin ? customSkin.resolvedPngUrl : FUNKIN_NOTE_ASSETS.notesPng;
        const laneKeys = ['left', 'down', 'up', 'right'];
        const holdPieces = ['purple hold piece', 'blue hold piece', 'green hold piece', 'red hold piece'];
        const holdEnds = ['pruple end hold', 'blue hold end', 'green hold end', 'red hold end'];
        const idx = ((lane % 4) + 4) % 4;
        const laneKey = laneKeys[idx];
        const pieceKey = (customSkin?.prefixes?.holdPiece?.[laneKey]) || holdPieces[idx];
        const endKey = (customSkin?.prefixes?.holdEnd?.[laneKey]) || holdEnds[idx];
        const pieceFrames = atlas.animations[pieceKey] || atlas.animations[holdPieces[idx]];
        const endFrames = atlas.animations[endKey] || atlas.animations[holdEnds[idx]];
        const piece = pieceFrames && pieceFrames[0];
        const endCap = endFrames && endFrames[0];
        if (!piece || !endCap) return false;
        const scaleMult = Number(customSkin?.scale) > 0 ? Number(customSkin.scale) : 1.0;
        const scale = (arrowSize / 156) * 1.12 * scaleMult;
        const totalSpan = Math.abs(yEnd - yStart);
        if (totalSpan <= 1) return true;
        const capH = endCap.height * scale;
        const pieceH = Math.max(1, piece.height * scale);
        const dir = yEnd >= yStart ? 1 : -1;
        const bodySpan = Math.max(0, totalSpan - capH * 0.85);
        const noAA = Boolean(customSkin?.noAntialias);
        const pOff = customSkin?.offsets?.holdPiece?.[laneKey] || new Array(0, 0);
        const eOff = customSkin?.offsets?.holdEnd?.[laneKey] || new Array(0, 0);
        const pieceOffX = Number(pOff[0]) || 0;
        const pieceOffY = Number(pOff[1]) || 0;
        const endOffX = Number(eOff[0]) || 0;
        const endOffY = Number(eOff[1]) || 0;
        const overlapPx = Number.isFinite(Number(customSkin?.holdOverlap)) ? Number(customSkin.holdOverlap) : 4;
        const stepH = Math.max(1, pieceH - overlapPx * scale);

        const bufW = Math.max(4, Math.ceil(arrowSize * 2.5));
        const bufH = Math.max(4, Math.ceil(totalSpan + 4));
        if (!this._holdBufCanvas) {
          this._holdBufCanvas = document.createElement('canvas');
          this._holdBufCtx = this._holdBufCanvas.getContext('2d');
        }
        const hCanvas = this._holdBufCanvas;
        const hCtx = this._holdBufCtx;
        if (hCanvas.width < bufW) hCanvas.width = bufW;
        if (hCanvas.height < bufH) hCanvas.height = bufH;

        const topY = dir > 0 ? yStart : (yStart - totalSpan);
        const localX = bufW / 2;
        const localStartY = yStart - topY;

        hCtx.save();
        hCtx.setTransform(1, 0, 0, 1, 0, 0);
        hCtx.clearRect(0, 0, bufW, bufH);
        hCtx.beginPath();
        hCtx.rect(0, 0, bufW, totalSpan);
        hCtx.clip();

        if (bodySpan > 0) {
          hCtx.save();
          hCtx.beginPath();
          if (dir > 0) {
            hCtx.rect(0, localStartY, bufW, bodySpan);
          } else {
            hCtx.rect(0, localStartY - bodySpan, bufW, bodySpan);
          }
          hCtx.clip();
          const steps = Math.ceil(bodySpan / stepH) + 3;
          for (let i = 0; i < steps; i++) {
            const py = dir > 0 ? (localStartY + i * stepH) : (localStartY - (i + 1) * stepH);
            this.drawSubTexture(hCtx, pngUrl, piece, localX, py, scale, 1, true, pieceOffX, pieceOffY, noAA);
          }
          hCtx.restore();
        }

        const capBaseY = localStartY + dir * Math.max(0, totalSpan - capH);
        hCtx.save();
        hCtx.translate(localX, capBaseY);
        if (dir < 0 || downscroll) hCtx.scale(1, -1);
        this.drawSubTexture(hCtx, pngUrl, endCap, 0, 0, scale, 1, true, endOffX, endOffY, noAA);
        hCtx.restore();
        hCtx.restore();

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha * 0.88));
        ctx.drawImage(hCanvas, 0, 0, bufW, Math.ceil(totalSpan), x - bufW / 2, topY, bufW, Math.ceil(totalSpan));
        ctx.restore();
        return true;
        },
      drawSplash(ctx, x, y, arrowSize, lane, progress, variant = 0, skinOverride = null) {
        if (!skinOverride && !this.isEnabled()) return false;
        const song = typeof AppState !== 'undefined' ? AppState.activeSong : null;
        const rawConfig = skinOverride || (song && typeof song.customSplashSkin === 'object' ? song.customSplashSkin : null);
        const loadedCustom = (skinOverride && skinOverride.atlas) ? skinOverride : this.getActiveSplashSkin(song);
        if (!loadedCustom) {
          this.ensureLoaded();
          if (!this.loaded || !this.splashesAtlas) return false;
        }
        const atlas = loadedCustom ? loadedCustom.atlas : this.splashesAtlas;
        const pngUrl = loadedCustom ? loadedCustom.resolvedPngUrl : FUNKIN_NOTE_ASSETS.splashesPng;
        const activeConfig = loadedCustom || rawConfig;
        const laneKeys = ['left', 'down', 'up', 'right'];
        const colorNames = ['purple', 'blue', 'green', 'red'];
        const idx = ((lane % 4) + 4) % 4;
        const laneKey = laneKeys[idx];
        const impactNum = variant === 1 ? 2 : 1;
        const customPrefix = (activeConfig?.prefixes?.[laneKey] || '').trim();
        const animKey = customPrefix || `note impact ${impactNum} ${colorNames[idx]}`;
        const animKeys = Object.keys(atlas.animations || {});
        const matchedKey = atlas.animations[animKey]
          ? animKey
          : animKeys.find(k => k.trim().toLowerCase() === animKey.toLowerCase()) ||
            (customPrefix ? animKeys.find(k => k.toLowerCase().startsWith(customPrefix.toLowerCase())) : null);
        const frames = (matchedKey && atlas.animations[matchedKey]) ||
          atlas.animations[`note impact ${impactNum} ${colorNames[idx]}`] ||
          atlas.animations[`note impact 1 ${colorNames[idx]}`] ||
          Object.values(atlas.animations)[0];
        if (!Array.isArray(frames) || !frames.length) return false;
        const frameIdx = Math.min(frames.length - 1, Math.floor(progress * frames.length));
        const frame = frames[frameIdx];
        const scaleMult = Number(activeConfig?.scale) > 0 ? Number(activeConfig.scale) : 1.0;
        const scale = (arrowSize / 156) * 1.15 * scaleMult;
        const customOff = activeConfig?.offsets?.[laneKey];
        const offX = Array.isArray(customOff) ? (Number(customOff[0]) || 0) : 0;
        const offY = Array.isArray(customOff) ? (Number(customOff[1]) || 0) : 0;
        const alphaMult = Number.isFinite(Number(activeConfig?.alpha)) ? Number(activeConfig.alpha) : 0.92;
        return this.drawSubTexture(ctx, pngUrl, frame, x, y, scale, alphaMult, false, offX, offY, Boolean(activeConfig?.noAntialias));
      }
        };

    function drawGameplayNote(ctx, x, y, size, lane, fillColor, strokeColor, alpha, isReceptor = false, receptorState = 'static', animTimeSec = 0) {
      if (FunkinNoteSprites.drawNoteOrReceptor(ctx, x, y, size, lane, alpha, isReceptor, receptorState, animTimeSec)) {
        return;
      }
      if (!AppState.options.circleNotes) {
        drawArrowShape(ctx, x, y, size, lane, fillColor, strokeColor, alpha);
        return;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.44, 0, Math.PI * 2);
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(2.5, size * 0.08);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, size * (isReceptor ? 0.15 : 0.23), 0, Math.PI * 2);
      if (isReceptor) {
        ctx.fillStyle = LANE_COLORS[lane];
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = Math.max(1, size * 0.04);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawCharacterAvatar(ctx, x, y, isPlayer, pose = -1, scale = 1) {
      const parts = createDefaultCharacterParts(isPlayer ? 'player' : 'opponent');
      drawCustomCharacterShapes(ctx, parts, x, y, pose, scale, scale, 1);
    }

    function getCharacterRigTransform(pose, nowSec, bpm = 120) {
      const beatPhase = nowSec * (bpm / 60) * Math.PI;
      const idleBounce = Math.abs(Math.sin(beatPhase));

      const rig = {
        bodyX: 0,
        bodyY: idleBounce * 6,
        bodyRot: 0,
        bodyScaleX: 1 + idleBounce * 0.03,
        bodyScaleY: 1 - idleBounce * 0.04,
        headX: 0,
        headY: idleBounce * 8,
        headRot: Math.sin(beatPhase * 0.5) * 0.04,
        armLX: 0,
        armLY: idleBounce * 6,
        armLRot: Math.sin(beatPhase) * 0.06,
        armRX: 0,
        armRY: idleBounce * 6,
        armRRot: -Math.sin(beatPhase) * 0.06,
        legLX: 0,
        legLY: idleBounce * 2.5,
        legLRot: 0,
        legRX: 0,
        legRY: idleBounce * 2.5,
        legRRot: 0,
        micX: 0,
        micY: idleBounce * 5,
        micRot: Math.sin(beatPhase) * 0.05,
        topRiderX: 0,
        topRiderY: idleBounce * 9,
        topHeadX: 0,
        topHeadY: idleBounce * 11,
        topHeadRot: -Math.sin(beatPhase * 0.5) * 0.05
      };

      if (pose === 0) {
        rig.bodyX = -10; rig.bodyRot = -0.07;
        rig.headX = -16; rig.headRot = -0.14;
        rig.micX = -14; rig.micY = -6; rig.micRot = -0.22;
        rig.armLX = -12; rig.armLRot = 0.25;
        rig.legLX = -4; rig.legLRot = -0.05;
        rig.topRiderX = -14; rig.topHeadX = -18; rig.topHeadRot = -0.18;
      } else if (pose === 1) {
        rig.bodyY = 14; rig.bodyScaleX = 1.07; rig.bodyScaleY = 0.90;
        rig.headY = 20; rig.headRot = 0.08;
        rig.micY = 16; rig.micRot = 0.18;
        rig.armLY = 14; rig.armRY = 14;
        rig.legLY = 5; rig.legRY = 5;
        rig.topRiderY = 22; rig.topHeadY = 26;
      } else if (pose === 2) {
        rig.bodyY = -12; rig.bodyScaleX = 0.94; rig.bodyScaleY = 1.07;
        rig.headY = -18; rig.headRot = -0.08;
        rig.micY = -20; rig.micRot = -0.28;
        rig.armLY = -14; rig.armLRot = -0.3;
        rig.armRY = -14; rig.armRRot = 0.3;
        rig.legLY = -4; rig.legRY = -4;
        rig.topRiderY = -18; rig.topHeadY = -24;
      } else if (pose === 3) {
        rig.bodyX = 10; rig.bodyRot = 0.07;
        rig.headX = 16; rig.headRot = 0.14;
        rig.micX = 14; rig.micY = -4; rig.micRot = 0.22;
        rig.armRX = 12; rig.armRRot = -0.25;
        rig.legRX = 4; rig.legRRot = 0.05;
        rig.topRiderX = 14; rig.topHeadX = 18; rig.topHeadRot = 0.18;
      } else if (pose === 4) {
        rig.bodyX = -6; rig.bodyY = 8; rig.bodyRot = -0.10;
        rig.headX = -10; rig.headY = 12; rig.headRot = -0.18;
        rig.micY = 14; rig.micRot = 0.35;
      }

      return rig;
    }

    function getCharacterPartRigMatrix(group, rig) {
      const m = new DOMMatrix();
      const rotate = angle => angle * 180 / Math.PI;
      if (group === 'legL') return m.translate(rig.legLX, rig.legLY).rotate(rotate(rig.legLRot));
      if (group === 'legR') return m.translate(rig.legRX, rig.legRY).rotate(rotate(rig.legRRot));
      if (group === 'legs') return m.translate(rig.bodyX * 0.35, rig.bodyY * 0.45).scale(rig.bodyScaleX, 1 - (1 - rig.bodyScaleY) * 0.5);
      if (group === 'head') return m.translate(rig.headX, rig.headY).rotate(rotate(rig.headRot));
      if (group === 'micArm') return m.translate(rig.micX, rig.micY).rotate(rotate(rig.micRot));
      if (group === 'armL') return m.translate(rig.armLX, rig.armLY).rotate(rotate(rig.armLRot));
      if (group === 'armR') return m.translate(rig.armRX, rig.armRY).rotate(rotate(rig.armRRot));
      if (group === 'topRider') return m.translate(rig.topRiderX, rig.topRiderY).rotate(rotate(rig.bodyRot * 1.2));
      if (group === 'topHead') return m.translate(rig.topHeadX, rig.topHeadY).rotate(rotate(rig.topHeadRot));
      return m.translate(rig.bodyX, rig.bodyY).rotate(rotate(rig.bodyRot)).scale(rig.bodyScaleX, rig.bodyScaleY);
    }

    function isCharacterPartVisible(shape, pose) {
      if (Array.isArray(shape.poseVisibility)) {
        const poseKey = pose === -1 ? 'idle' : pose === 4 ? 'miss' : ['left', 'down', 'up', 'right'][pose];
        return poseKey !== undefined && shape.poseVisibility.includes(poseKey);
      }
      const vis = shape.poseVis || 'all';
      return !(vis === 'idle' && pose !== -1) &&
        !(vis === 'sing' && (pose < 0 || pose > 3)) &&
        !(vis === 'normal' && pose === 4) &&
        !(vis === 'miss' && pose !== 4);
    }

    function drawCharacterParts(ctx, shapes, pose, rig) {
      for (const shape of shapes) {
        if (!isCharacterPartVisible(shape, pose)) continue;
        ctx.save();
        const m = getCharacterPartRigMatrix(shape.partGroup || 'torso', rig);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        drawCustomShapeItem(ctx, shape);
        ctx.restore();
      }
    }

    function drawCharacterOutline(ctx, shapes, pose, rig, outline) {
      const visible = shapes.filter(shape => isCharacterPartVisible(shape, pose));
      if (!visible.length) return;
      const width = Math.max(1, Math.min(24, Number(outline.width) || 6));
      const bounds = visible.map(shape => getShapeBounds(shape, getCharacterPartRigMatrix(shape.partGroup || 'torso', rig)));
      const transform = ctx.getTransform();
      const determinant = transform.a * transform.d - transform.b * transform.c;
      if (!ctx.canvas.width || !ctx.canvas.height || !Number.isFinite(determinant) || determinant === 0) return;
      const inverse = transform.inverse();
      const view = [
        new DOMPoint(0, 0), new DOMPoint(ctx.canvas.width, 0),
        new DOMPoint(ctx.canvas.width, ctx.canvas.height), new DOMPoint(0, ctx.canvas.height)
      ].map(point => point.matrixTransform(inverse));
      const left = Math.floor(Math.max(Math.min(...bounds.map(b => b.cx - b.halfW)) - width - 2, Math.min(...view.map(p => p.x)) - width - 2));
      const top = Math.floor(Math.max(Math.min(...bounds.map(b => b.cy - b.halfH)) - width - 2, Math.min(...view.map(p => p.y)) - width - 2));
      const right = Math.ceil(Math.min(Math.max(...bounds.map(b => b.cx + b.halfW)) + width + 2, Math.max(...view.map(p => p.x)) + width + 2));
      const bottom = Math.ceil(Math.min(Math.max(...bounds.map(b => b.cy + b.halfH)) + width + 2, Math.max(...view.map(p => p.y)) + width + 2));
      if (right <= left || bottom <= top) return;

      const sx = Math.min(2, Math.hypot(transform.a, transform.b));
      const sy = Math.min(2, Math.hypot(transform.c, transform.d));
      if (!sx || !sy) return;
      const pixelWidth = Math.ceil((right - left) * sx);
      const pixelHeight = Math.ceil((bottom - top) * sy);
      if (!drawCharacterOutline.mask) {
        drawCharacterOutline.mask = document.createElement('canvas');
        drawCharacterOutline.ring = document.createElement('canvas');
      }
      const mask = drawCharacterOutline.mask;
      const ring = drawCharacterOutline.ring;
      if (mask.width !== pixelWidth || mask.height !== pixelHeight) {
        mask.width = ring.width = pixelWidth;
        mask.height = ring.height = pixelHeight;
      }
      const maskCtx = mask.getContext('2d');
      const ringCtx = ring.getContext('2d');
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.globalCompositeOperation = 'source-over';
      maskCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      maskCtx.save();
      maskCtx.scale(sx, sy);
      maskCtx.translate(-left, -top);
      drawCharacterParts(maskCtx, visible, pose, rig);
      maskCtx.restore();
      maskCtx.globalCompositeOperation = 'source-in';
      maskCtx.fillStyle = outline.color || '#00f0ff';
      maskCtx.fillRect(0, 0, pixelWidth, pixelHeight);

      ringCtx.setTransform(1, 0, 0, 1, 0, 0);
      ringCtx.globalCompositeOperation = 'source-over';
      ringCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      for (let radius = 1; radius <= width; radius++) {
        const steps = Math.max(8, Math.ceil(Math.PI * radius));
        for (let i = 0; i < steps; i++) {
          const angle = i * Math.PI * 2 / steps;
          ringCtx.drawImage(mask, Math.cos(angle) * radius * sx, Math.sin(angle) * radius * sy);
        }
      }
      ringCtx.globalCompositeOperation = 'destination-out';
      ringCtx.drawImage(mask, 0, 0);
      ctx.drawImage(ring, left, top, pixelWidth / sx, pixelHeight / sy);
    }

    function drawCustomCharacterShapes(ctx, shapes, x, y, pose = -1, scaleX = 1, scaleY = 1, opacity = 1, nowSec = performance.now() / 1000, outline = null) {
      ctx.save();
      ctx.globalAlpha = opacity !== undefined ? opacity : 1;
      ctx.translate(x, y);
      ctx.scale(scaleX || 1, scaleY || 1);
      ctx.translate(0, -75);

      const bpm = (AppState.activeSong && AppState.activeSong.bpm) || 120;
      const rig = getCharacterRigTransform(pose, nowSec, bpm);

      // Shadow on floor
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(rig.bodyX * 0.4, 75, 55 * rig.bodyScaleX, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      if (outline && outline.enabled) drawCharacterOutline(ctx, shapes, pose, rig, outline);
      drawCharacterParts(ctx, shapes, pose, rig);

      ctx.restore();
    }

    function drawSpookyForegroundOverlay(ctx, width, height, song) {
      const theme = song && song.customStage && song.customStage.theme;
      if (theme && theme !== 'auto' ? theme !== 'basement' : !isSkidAndPumpSong(song)) return;
      const flash = SpookyStageState.flashAlpha;
      const darkAlpha = Math.max(0.04, 0.46 * (1 - flash));
      ctx.save();
      ctx.fillStyle = `rgba(6, 5, 16, ${darkAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);

      if (flash > 0.05) {
        ctx.fillStyle = `rgba(186, 230, 253, ${(flash * 0.22).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }

    function renderSongCharacter(ctx, song, isPlayer, x, y, pose = -1, scaleX = 1, scaleY = 1, opacity = 1) {
      const customList = song && song.customCharacters
        ? (isPlayer ? song.customCharacters.player : song.customCharacters.opponent)
        : null;

      if (customList && customList.length > 0) {
        drawCustomCharacterShapes(ctx, customList, x, y, pose, scaleX, scaleY, opacity);
      } else if (!isPlayer && isSkidAndPumpSong(song)) {
        drawCustomCharacterShapes(ctx, createSkidAndPumpParts(), x, y, pose, scaleX, scaleY, opacity);
      } else {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.translate(x, y);
        ctx.scale(scaleX, scaleY);
        drawCharacterAvatar(ctx, 0, 0, isPlayer, pose, 1);
        ctx.restore();
      }
    }

    function renderSongStage(ctx, width, height, song = AppState.activeSong, bfPose = -1, cpuPose = -1, nowSec = performance.now() / 1000, linePoses = {}, lineAltIdle = null, layerMode = 'all', cameraApplied = false) {
      const stageData = (song && song.customStage && Array.isArray(song.customStage.items))
        ? song.customStage
        : createDefaultStageData(song);
      const stageItems = stageData.items.slice();
      getSongStrumLines(song).forEach((line, index) => {
        if (line.id === 'opponent' || line.id === 'player') return;
        if (!stageItems.some(item => item.type === 'character' && item.lineId === line.id)) {
          stageItems.push({
            id: `char-${line.id}`, type: 'character', role: 'custom', lineId: line.id,
            name: `${getStrumLineDisplayName(line, index)} Character`, x: (line.x ?? 0.5) * 1280, y: 518,
            scaleX: 1, scaleY: 1, opacity: 1
          });
        }
      });

      const hasCustomStageProps = stageItems.some(
        it => it && it.type !== 'builtInBg' && it.type !== 'character'
      );
      const filteredStageItems = hasCustomStageProps
        ? stageItems.filter(it => it && it.type !== 'builtInBg')
        : stageItems;

      const visibleStageItems = layerMode === 'belowVideo'
        ? filteredStageItems.filter(it => !it.aboveVideoEvents && !it.aboveTopBarOnly)
        : layerMode === 'aboveVideo'
          ? filteredStageItems.filter(it => Boolean(it.aboveVideoEvents) && !it.aboveTopBarOnly)
          : layerMode === 'aboveTopBar'
            ? filteredStageItems.filter(it => Boolean(it.aboveTopBarOnly))
            : filteredStageItems;

      if (!visibleStageItems.length) return;

      const scaleXRatio = width / 1280;
      const scaleYRatio = height / 720;

      const isStageOrCharEditor = typeof AppState !== 'undefined' && AppState.screen === 'editor' &&
        typeof EditorState !== 'undefined' && (EditorState.activeTab === 'stage' || EditorState.activeTab === 'char');
      

      ctx.save();
      if (!cameraApplied) {
        ctx.scale(scaleXRatio, scaleYRatio);
      }
      const isCharEditor = typeof AppState !== 'undefined' && AppState.screen === 'editor' &&
        typeof EditorState !== 'undefined' && EditorState.activeTab === 'char';
      const stageBaseZoom = typeof getStageCameraZoom === 'function' ? getStageCameraZoom(song) : DEFAULT_STAGE_CAMERA_ZOOM;
      const baseZoom = (isStageOrCharEditor || cameraApplied)
        ? 1
        : (typeof GameState !== 'undefined' && Number.isFinite(GameState.cameraZoom)
            ? GameState.cameraZoom
            : (typeof CameraController !== 'undefined' && Number.isFinite(CameraController.zoom)
                ? CameraController.zoom
                : stageBaseZoom));
      const zoomOffset = !(isStageOrCharEditor || cameraApplied) && typeof ChartEventController !== 'undefined'
        ? (Number(ChartEventController.camera && ChartEventController.camera.zoomOffset) || 0)
        : 0;
      const rawEffectiveZoom = baseZoom + zoomOffset;
      const effectiveZoom = typeof clampStageCameraZoom === 'function'
        ? clampStageCameraZoom(rawEffectiveZoom)
        : Math.max(MIN_STAGE_CAMERA_ZOOM, Math.min(MAX_STAGE_CAMERA_ZOOM, rawEffectiveZoom));
      if (!cameraApplied && effectiveZoom !== 1) {
        ctx.translate(640, 360);
        ctx.scale(effectiveZoom, effectiveZoom);
        ctx.translate(-640, -360);
      }

      const allowCameraMovement = !(
        song && song.customStage && song.customStage.allowCameraMovement === false
      );
      const baseCamX = allowCameraMovement && !isStageOrCharEditor && typeof CameraController !== 'undefined' && Number.isFinite(CameraController.x)
        ? CameraController.x
        : (allowCameraMovement && !isStageOrCharEditor && typeof GameState !== 'undefined' && Number.isFinite(GameState.camX)
            ? GameState.camX
            : 640);
      const baseCamY = allowCameraMovement && !isStageOrCharEditor && typeof CameraController !== 'undefined' && Number.isFinite(CameraController.y)
        ? CameraController.y
        : (allowCameraMovement && !isStageOrCharEditor && typeof GameState !== 'undefined' && Number.isFinite(GameState.camY)
            ? GameState.camY
            : 360);
      const camX = baseCamX + (!isStageOrCharEditor && typeof ChartEventController !== 'undefined' ? (Number(ChartEventController.camera && ChartEventController.camera.panX) || 0) : 0);
      const camY = baseCamY + (!isStageOrCharEditor && typeof ChartEventController !== 'undefined' ? (Number(ChartEventController.camera && ChartEventController.camera.panY) || 0) : 0);

      // Respect exact array order from the Stage Layers list (with explicit zIndex tie-breaking only when all items define it)
      const allHaveExplicitZ = visibleStageItems.every(it => it && Number.isFinite(Number(it.zIndex)));
      const sortedStageItems = allHaveExplicitZ
        ? visibleStageItems.slice().sort((a, b) => Number(a.zIndex) - Number(b.zIndex))
        : visibleStageItems.slice();

      const livePanX = !isStageOrCharEditor && typeof ChartEventController !== 'undefined'
        ? (Number(ChartEventController.camera && ChartEventController.camera.panX) || 0)
        : 0;
      const livePanY = !isStageOrCharEditor && typeof ChartEventController !== 'undefined'
        ? (Number(ChartEventController.camera && ChartEventController.camera.panY) || 0)
        : 0;
      const liveZoom = cameraApplied && typeof GameState !== 'undefined' && Number.isFinite(GameState.cameraZoom)
        ? Math.max(0.2, GameState.cameraZoom + (typeof ChartEventController !== 'undefined' ? (Number(ChartEventController.camera && ChartEventController.camera.zoomOffset) || 0) : 0))
        : effectiveZoom;
      const liveCamX = cameraApplied && typeof GameState !== 'undefined' && Number.isFinite(GameState.camX)
        ? GameState.camX - livePanX / liveZoom
        : camX;
      const liveCamY = cameraApplied && typeof GameState !== 'undefined' && Number.isFinite(GameState.camY)
        ? GameState.camY - livePanY / liveZoom
        : camY;
      const camOffsetX = liveCamX - 640;
      const camOffsetY = liveCamY - 360;
      const sawPaused = typeof GameState !== 'undefined' && Boolean(GameState.paused);
      let sawBehindDrawn = false;
      let sawFrontDrawn = false;

      const hasGfInStage = sortedStageItems.some(
        it => it && it.type === 'character' && (it.lineId === 'gf' || it.id === 'char-gf' || Boolean(it.isGfCharacter))
      );

      for (const item of sortedStageItems) {
        const isGfItem = Boolean(
          item && item.type === 'character' && (item.lineId === 'gf' || item.id === 'char-gf' || item.isGfCharacter)
        );
        if (!sawBehindDrawn && !hasGfInStage && item.type === 'character' && typeof SawAttackController !== 'undefined') {
          SawAttackController.draw(ctx, 1280, 720, sawPaused, 'saw-behind');
          sawBehindDrawn = true;
        }
        const rawScrollX = item.scrollX;
        const rawScrollY = item.scrollY;
        const scrollX = rawScrollX !== undefined && rawScrollX !== null && rawScrollX !== '' && Number.isFinite(Number(rawScrollX))
          ? Number(rawScrollX)
          : 1;
        const scrollY = rawScrollY !== undefined && rawScrollY !== null && rawScrollY !== '' && Number.isFinite(Number(rawScrollY))
          ? Number(rawScrollY)
          : 1;
        const parallaxX = isStageOrCharEditor
          ? (window._editorCamOffset ? window._editorCamOffset.x * (1 - scrollX) : 0)
          : (cameraApplied ? camOffsetX * (1 - scrollX) : -camOffsetX * scrollX);
        const parallaxY = isStageOrCharEditor
          ? (window._editorCamOffset ? window._editorCamOffset.y * (1 - scrollY) : 0)
          : (cameraApplied ? camOffsetY * (1 - scrollY) : -camOffsetY * scrollY);
        ctx.save();
        if (parallaxX !== 0 || parallaxY !== 0) {
          ctx.translate(parallaxX, parallaxY);
        }
        const prevComposite = ctx.globalCompositeOperation;
        ctx.globalCompositeOperation = typeof getCanvasBlendOp === 'function'
          ? getCanvasBlendOp(item.blend)
          : 'source-over';
        if (item.type === 'builtInBg') {
          ctx.save();
          ctx.globalAlpha = item.opacity !== undefined ? item.opacity : 1;
          ctx.translate(item.x, item.y);
          ctx.scale(item.scaleX || 1, item.scaleY || 1);
          ctx.translate(-640, -360);
          drawBuiltInStageBackdrop(ctx, 1280, 720, song);
          ctx.restore();
          ctx.globalCompositeOperation = prevComposite;
          EventVideoController.draw(ctx, 1280, 720, 'background');
        } else if (item.type === 'character') {
          const allLines = getSongStrumLines(song);
          const isCustomLineItem = Boolean(item.lineId && item.lineId !== 'player' && item.lineId !== 'opponent');
          const line = isCustomLineItem
            ? allLines.find(entry => entry.id === item.lineId)
            : allLines.find(entry => entry.id === (item.role === 'player' ? 'player' : 'opponent')) ||
              allLines.find(entry => (item.role === 'player' ? isPlayerStrumLine(entry) : !isPlayerStrumLine(entry)));
          const isPlayer = isCustomLineItem ? Boolean(line && isPlayerStrumLine(line)) : (line ? isPlayerStrumLine(line) : item.role === 'player');
          const spriteTarget = isCustomLineItem ? item.lineId : (line ? line.id : (isPlayer ? 'player' : 'opponent'));
          const activeLinePose = isCustomLineItem
            ? (linePoses[spriteTarget] || null)
            : (linePoses[spriteTarget] || (isPlayer ? linePoses.player : linePoses.opponent) || null);
          const pose = activeLinePose
            ? activeLinePose.pose
            : (isCustomLineItem ? -1 : (isPlayer ? bfPose : cpuPose));
          const customList = song && song.customCharacters
            ? (isCustomLineItem
                ? (song.customCharacters.lines && song.customCharacters.lines[item.lineId])
                : (isPlayer ? song.customCharacters.player : song.customCharacters.opponent))
            : null;
          const spriteSheet = isCustomLineItem
            ? getCharacterSpriteSheet(song, spriteTarget)
            : (getCharacterSpriteSheet(song, spriteTarget) || getCharacterSpriteSheet(song, isPlayer ? 'player' : 'opponent'));
          if (spriteSheet) {
            const altIdleMap = lineAltIdle || (linePoses && linePoses._altIdle);
            const isAltIdle = Boolean(altIdleMap && (
              isCustomLineItem
                ? altIdleMap[spriteTarget]
                : (altIdleMap[spriteTarget] || altIdleMap[isPlayer ? 'player' : 'opponent'])
            ));
            const effectiveLinePose = activeLinePose || (pose === -1 && isAltIdle ? { pose: -1, alt: true } : null);
            const baseCharOpacity = item.opacity !== undefined ? item.opacity : 1;
            const combinedShader = (hasActiveShader(item.shader) ? item.shader : null) ||
              (hasActiveShader(spriteSheet.shader) ? spriteSheet.shader : null);
            const hasAttachments = Array.isArray(spriteSheet.attachments) && spriteSheet.attachments.length > 0;

            if (combinedShader && hasAttachments) {
              drawCharacterWithShader(ctx, combinedShader, targetCtx => {
                drawCharacterSpriteAttachments(
                  targetCtx, spriteSheet, item.x, item.y,
                  item.scaleX || 1, item.scaleY || 1,
                  baseCharOpacity, nowSec, spriteTarget,
                  null, false, true
                );
                drawSpriteSheetCharacter(
                  targetCtx, spriteSheet, item.x, item.y, pose,
                  item.scaleX || 1, item.scaleY || 1,
                  baseCharOpacity,
                  nowSec, effectiveLinePose, isAltIdle,
                  false,
                  spriteTarget,
                  null, true
                );
                drawCharacterSpriteAttachments(
                  targetCtx, spriteSheet, item.x, item.y,
                  item.scaleX || 1, item.scaleY || 1,
                  baseCharOpacity, nowSec, spriteTarget,
                  null, true, true
                );
              });
            } else {
              drawCharacterSpriteAttachments(
                ctx, spriteSheet, item.x, item.y,
                item.scaleX || 1, item.scaleY || 1,
                baseCharOpacity, nowSec, spriteTarget,
                item.shader || null, false
              );
              drawSpriteSheetCharacter(
                ctx, spriteSheet, item.x, item.y, pose,
                item.scaleX || 1, item.scaleY || 1,
                baseCharOpacity,
                nowSec, effectiveLinePose, isAltIdle,
                false,
                spriteTarget,
                item.shader || null
              );
              drawCharacterSpriteAttachments(
                ctx, spriteSheet, item.x, item.y,
                item.scaleX || 1, item.scaleY || 1,
                baseCharOpacity, nowSec, spriteTarget,
                item.shader || null, true
              );
            }

            // Render Erect Spooky "Cover Character" (Cov Char) overlay ONLY when stage lightning is enabled in Erect mode
            const isErectLightningStage = Boolean(
              song?.customStage?.lightningEnabled && song?.customStage?.lightningMode === 'erect'
            );
            const covTargetKey = `cov-${spriteTarget}`;
            const covSheet = isErectLightningStage
              ? (song?.customCharacters?.spriteSheets?.[covTargetKey] || spriteSheet?.coverSheet || null)
              : null;
            const covAlpha = !isErectLightningStage
              ? 0
              : (typeof SpookyLightningController !== 'undefined'
                  ? SpookyLightningController.getCoverCharacterOpacity(song)
                  : 1);
            if (covSheet && covAlpha > 0.001) {
              drawSpriteSheetCharacter(
                ctx, covSheet, item.x, item.y, pose,
                item.scaleX || 1, item.scaleY || 1,
                baseCharOpacity * covAlpha,
                nowSec, effectiveLinePose, isAltIdle,
                false,
                covTargetKey,
                item.shader || null
              );
            }
            ctx.restore();
            if (!sawBehindDrawn && isGfItem && typeof SawAttackController !== 'undefined') {
              SawAttackController.draw(ctx, 1280, 720, sawPaused, 'saw-behind');
              sawBehindDrawn = true;
            }
            if (!sawFrontDrawn && isPlayer && typeof SawAttackController !== 'undefined') {
              SawAttackController.draw(ctx, 1280, 720, sawPaused, 'saw-front');
              sawFrontDrawn = true;
            }
            continue;
          }
          const parts = (customList && customList.length > 0)
            ? customList
            : createDefaultCharacterParts(line && line.preset || (isPlayer ? 'player' : 'opponent'), song);

          drawCustomCharacterShapes(
            ctx,
            parts,
            item.x,
            item.y,
            pose,
            item.scaleX || 1,
            item.scaleY || 1,
            item.opacity !== undefined ? item.opacity : 1,
            nowSec,
            song && song.customCharacters
              ? (item.lineId && song.customCharacters.linesOutline && song.customCharacters.linesOutline[item.lineId]) ||
                (!item.lineId && song.customCharacters[isPlayer ? 'playerOutline' : 'opponentOutline'])
              : null
          );
          if (!sawFrontDrawn && isPlayer && typeof SawAttackController !== 'undefined') {
            SawAttackController.draw(ctx, 1280, 720, sawPaused, 'saw-front');
            sawFrontDrawn = true;
          }
        } else if (item.type === 'image') {
          const asset = getImageAsset(item.url || item.imageUrl);
          if (asset && asset.loaded) {
            const drawImg = asset.stageBitmap || asset.bitmap || asset.image;
            const safeTime = (Number.isFinite(nowSec) ? nowSec : performance.now() / 1000) + (Number(item.bobPhase) || 0);
            const velX = Number(item.velocityX) || 0;
            const velY = Number(item.velocityY) || 0;
            const bobSpeed = Number(item.bobSpeed) || 0;
            const bobAmp = Number(item.bobAmplitude) || 0;
            const swaySpeed = Number(item.swaySpeed) || 0;
            const swayAmp = Number(item.swayAmplitude) || 0;
            const swayX = (swaySpeed !== 0 && swayAmp !== 0) ? Math.sin(safeTime * swaySpeed) * swayAmp : 0;
            const bobY = (bobSpeed !== 0 && bobAmp !== 0) ? Math.sin(safeTime * bobSpeed) * bobAmp : 0;

            const sx = item.scaleX || 1;
            const sy = item.scaleY || 1;
            const nw = asset.image.naturalWidth;
            const nh = asset.image.naturalHeight;
            const scaledW = nw * Math.abs(sx);
            const scaledH = nh * Math.abs(sy);

            // Keep item.x / item.y anchored consistently by center even when Origin: Top-Left is checked
            const centerX = (item.originTopLeft ? (item.x + scaledW / 2) : item.x) + swayX;
            const centerY = (item.originTopLeft ? (item.y + scaledH / 2) : item.y) + bobY;

            ctx.save();
            ctx.globalAlpha = item.opacity !== undefined ? item.opacity : 1;
            ctx.translate(centerX, centerY);
            if (item.rotation) {
              ctx.rotate((Number(item.rotation) * Math.PI) / 180);
            }

            const bpm = Number(song?.bpm) > 0 ? Number(song.bpm) : 120;
            const isInGame = typeof AppState !== 'undefined' && AppState.screen === 'game' && typeof GameState !== 'undefined' && Number.isFinite(GameState.songTimeSec);
            const isInChartTab = typeof AppState !== 'undefined' && AppState.screen === 'editor' && typeof EditorState !== 'undefined' && EditorState.activeTab === 'chart' && typeof MediaController !== 'undefined';
            const isPlayingInStageTab = typeof AppState !== 'undefined' && AppState.screen === 'editor' && typeof MediaController !== 'undefined' && MediaController.isPlaying;
            const bopClockSec = isInGame
              ? Math.max(0, GameState.songTimeSec + (Number(item.bobPhase) || 0))
              : (isInChartTab || isPlayingInStageTab)
                ? Math.max(0, MediaController.getCurrentTimeSec() + (Number(item.bobPhase) || 0))
                : safeTime;
            const beatFloat = Math.max(0, bopClockSec * (bpm / 60));
            const beatIndex = Math.floor(beatFloat);
            const beatFrac = beatFloat - beatIndex;

            let bopRotRad = 0;
            let betweenShiftX = 0;
            let betweenShiftY = 0;
            if (item.bopEnabled) {
              const maxDeg = Number.isFinite(Number(item.bopAngle)) ? Number(item.bopAngle) : 12;
              const dirSign = (beatIndex % 2 === 0) ? -1 : 1;
              const rotEnv = beatFrac < 0.55 ? Math.cos((beatFrac / 0.55) * (Math.PI / 2)) : 0;
              bopRotRad = ((dirSign * maxDeg * rotEnv) * Math.PI) / 180;

              const stepX = Number(item.bopStepShiftX) || 0;
              const stepY = Number(item.bopStepShiftY) || 0;
              const subStep = beatFrac <= 0.5 ? 0 : ((beatFrac - 0.5) / 0.5);
              const easedStep = subStep * subStep * (3 - 2 * subStep);
              const totalBeatsMoved = beatIndex + easedStep;
              betweenShiftX = totalBeatsMoved * stepX;
              betweenShiftY = totalBeatsMoved * stepY;
            }

            const drawCenteredSprite = (targetCtx, cx, cy) => {
              targetCtx.save();
              targetCtx.translate(cx, cy);
              if (bopRotRad !== 0) targetCtx.rotate(bopRotRad);
              targetCtx.scale(sx, sy);
              targetCtx.drawImage(drawImg, -nw / 2, -nh / 2, nw, nh);
              targetCtx.restore();
            };

            const effectiveImgShader = (item.runtimeColorTint && String(item.runtimeColorTint).toLowerCase() !== '#ffffff')
              ? { ...(item.shader || {}), tintEnabled: true, tintColor: item.runtimeColorTint, tintAlpha: 0.65 }
              : (item.shader || null);

            drawCharacterWithShader(ctx, effectiveImgShader, targetCtx => {
              if ((item.tileX || item.tileY) && nw > 0 && nh > 0) {
                // World-space center-to-center spacing (unscaled by item.scaleX / scaleY)
                const stepW = Math.max(4, Number(item.tileGapX) || scaledW || 150);
                const stepH = Math.max(4, Number(item.tileGapY) || scaledH || 150);
                const shiftX = item.tileX ? (((safeTime * velX + betweenShiftX) % stepW + stepW) % stepW) : 0;
                const shiftY = item.tileY ? (((safeTime * velY + betweenShiftY) % stepH + stepH) % stepH) : 0;
                const startX = item.tileX ? (-1920 - stepW + shiftX) : 0;
                const startY = item.tileY ? (-1080 - stepH + shiftY) : 0;
                const endX = item.tileX ? 1920 : 1;
                const endY = item.tileY ? 1080 : 1;
                for (let tx = startX; tx < endX; tx += stepW) {
                  for (let ty = startY; ty < endY; ty += stepH) {
                    drawCenteredSprite(targetCtx, tx, ty);
                  }
                }
              } else {
                const driftX = velX !== 0 ? (safeTime * velX) : 0;
                const driftY = velY !== 0 ? (safeTime * velY) : 0;
                drawCenteredSprite(targetCtx, driftX + betweenShiftX, driftY + betweenShiftY);
              }
            });

            if (hasActiveStaticShader(item.shader) && scaledW > 0 && scaledH > 0) {
              const itemAlpha = item.opacity !== undefined ? Number(item.opacity) : 1;
              const staticAlpha = itemAlpha * (Number(item.shader.staticIntensity) ?? 1);
              if (staticAlpha > 0.001) {
                StaticNoiseShaderPass.draw(ctx, -scaledW / 2, -scaledH / 2, scaledW, scaledH, nowSec, staticAlpha);
              }
            }
            ctx.restore();
          }
        } else if (item.type === 'video') {
          const videoEl = item._previewVideoEl
            ? item._previewVideoEl
            : (typeof StageVideoController !== 'undefined'
              ? StageVideoController.syncElementSettings(item, song, false)
              : null);
          const drawW = Number.isFinite(Number(item.width)) && Number(item.width) > 0
            ? Number(item.width)
            : (videoEl && videoEl.videoWidth ? videoEl.videoWidth : 1280);
          const drawH = Number.isFinite(Number(item.height)) && Number(item.height) > 0
            ? Number(item.height)
            : (videoEl && videoEl.videoHeight ? videoEl.videoHeight : 720);
          ctx.save();
          ctx.globalAlpha = item.opacity !== undefined ? item.opacity : 1;
          ctx.translate(item.x, item.y);
          if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
          ctx.scale(item.scaleX || 1, item.scaleY || 1);
          const vidAnchorX = item.originTopLeft ? 0 : -drawW / 2;
          const vidAnchorY = item.originTopLeft ? 0 : -drawH / 2;
          if (videoEl && videoEl.readyState >= 2) {
            ctx.drawImage(videoEl, vidAnchorX, vidAnchorY, drawW, drawH);
          } else {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3;
            ctx.fillRect(vidAnchorX, vidAnchorY, drawW, drawH);
            ctx.strokeRect(vidAnchorX, vidAnchorY, drawW, drawH);
            ctx.fillStyle = '#7dd3fc';
            ctx.font = 'bold 18px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(item.url ? 'LOADING VIDEO...' : 'VIDEO ELEMENT (NO SOURCE)', vidAnchorX + drawW / 2, vidAnchorY + drawH / 2);
          }
          ctx.restore();
        } else if (item.type === 'spritesheet') {
          if (item.pngUrl && item.animations && typeof item.animations === 'object') {
            const asset = getImageAsset(item.pngUrl);
            if (asset && asset.loaded) {
              if (item._animKeysRef !== item.animations || !Array.isArray(item._animKeys)) {
                item._animKeys = Object.keys(item.animations).filter(
                  k => Array.isArray(item.animations[k]) && item.animations[k].length > 0
                );
                item._animKeysRef = item.animations;
              }
              const animKeys = item._animKeys;
              let animName = item.defaultAnimation && animKeys.includes(item.defaultAnimation)
                ? item.defaultAnimation
                : animKeys[0];
              let frames = animName ? item.animations[animName] : null;
              if (frames && frames.length) {
                const fps = Number.isFinite(Number(item.frameRate)) && Number(item.frameRate) > 0 ? Number(item.frameRate) : 24;
                const safeNow = Number.isFinite(nowSec) ? nowSec : performance.now() / 1000;
                if (!Number.isFinite(item._startedAt) || item._startedAt <= 0) {
                  item._startedAt = safeNow;
                }
                let elapsed = Math.max(0, safeNow - item._startedAt);
                let rawIndex = Math.floor(elapsed * fps);

                if (item._resetAnimOnEnd && rawIndex >= frames.length) {
                  const prevAnim = item._prevAnimation;
                  delete item._resetAnimOnEnd;
                  delete item._prevAnimation;
                  if (prevAnim && animKeys.includes(prevAnim)) {
                    item.defaultAnimation = prevAnim;
                    item._startedAt = safeNow;
                    animName = prevAnim;
                    frames = item.animations[prevAnim];
                    elapsed = 0;
                    rawIndex = 0;
                  }
                }

                const isLooped = item.looping === undefined || item.looping === null
                  ? true
                  : (item.looping === true || item.looping === 'true' || item.looping === 1);
                if (item.looping !== isLooped) item.looping = isLooped;
                const frameIndex = isLooped
                  ? ((rawIndex % frames.length) + frames.length) % frames.length
                  : Math.min(frames.length - 1, Math.max(0, rawIndex));
                const frame = frames[frameIndex];
                if (item.isTextureAtlas && item.atlasData) {
                  const timelineFrame = Number.isFinite(frame) ? frame : 0;
                  ctx.save();
                  ctx.globalAlpha *= item.opacity !== undefined ? item.opacity : 1;
                  ctx.translate(item.x, item.y);
                  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
                  ctx.scale((item.scaleX || 1) * (item.flipX ? -1 : 1), item.scaleY || 1);
                  drawCharacterWithShader(ctx, item.shader || null, targetCtx => {
                    renderAnimateTimelineFrame(targetCtx, asset, item.atlasData, item.atlasData.mainTimeline, timelineFrame, 0);
                  });
                  ctx.restore();
                } else if (frame && [frame.x, frame.y, frame.width, frame.height].every(Number.isFinite) &&
                    frame.width > 0 && frame.height > 0) {
                  const frameWidth = Number.isFinite(frame.frameWidth) && frame.frameWidth > 0 ? frame.frameWidth : frame.width;
                  const frameHeight = Number.isFinite(frame.frameHeight) && frame.frameHeight > 0 ? frame.frameHeight : frame.height;
                  const frameX = Number.isFinite(frame.frameX) ? frame.frameX : 0;
                  const frameY = Number.isFinite(frame.frameY) ? frame.frameY : 0;
                  ctx.save();
                  ctx.globalAlpha *= item.opacity !== undefined ? item.opacity : 1;
                  ctx.translate(item.x, item.y);
                  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
                  ctx.scale((item.scaleX || 1) * (item.flipX ? -1 : 1), item.scaleY || 1);
                  const frameSource = getCachedSpriteFrame(asset, frame);
                  const ssAnchorX = item.originTopLeft ? 0 : -frameWidth / 2;
                  const ssAnchorY = item.originTopLeft ? 0 : -frameHeight / 2;
                  drawCharacterWithShader(ctx, item.shader || null, targetCtx => {
                    targetCtx.drawImage(frameSource, ssAnchorX - frameX, ssAnchorY - frameY, frame.width, frame.height);
                  });
                  ctx.restore();
                }
              }
            }
          }
        } else if (item.type === 'shape') {
          drawCustomShapeItem(ctx, item);
          if (hasActiveStaticShader(item.shader)) {
            const sx = item.scaleX || 1;
            const sy = item.scaleY || 1;
            const sw = 100 * sx;
            const sh = 100 * sy;
            const itemAlpha = item.opacity !== undefined ? Number(item.opacity) : 1;
            const staticAlpha = itemAlpha * (Number(item.shader.staticIntensity) ?? 1);
            if (staticAlpha > 0.001) {
              StaticNoiseShaderPass.draw(ctx, item.x - sw / 2, item.y - sh / 2, sw, sh, nowSec, staticAlpha);
            }
          }
        }
        ctx.restore();
      }

      if (layerMode !== 'aboveVideo') {
        drawSpookyForegroundOverlay(ctx, 1280, 720, song);
      }
      ctx.restore();
    }

    const MAX_HEALTH_ICON_BYTES = 4 * 1024 * 1024;

    function isGifHealthIcon(src) {
      return typeof src === 'string' && (src.startsWith('data:image/gif;') || /\.gif(?:[?#]|$)/i.test(src));
    }

    function isValidHealthIconImage(image) {
      if (typeof image !== 'string') return false;
      const prefix = /^data:image\/(?:png|gif);base64,/.exec(image)?.[0];
      if (prefix) {
        const data = image.slice(prefix.length);
        if (!data.length || data.length > Math.ceil(MAX_HEALTH_ICON_BYTES / 3) * 4 ||
            data.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return false;
        const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
        if (data.length === padding || (padding && data.length % 4 !== 0)) return false;
        return Math.floor(data.length * 3 / 4) - padding <= MAX_HEALTH_ICON_BYTES;
      }
      return image.length <= 2000 && isHttpsUrl(image);
    }

    function normalizeHealthIcons(icons) {
      if (icons == null) return null;
      if (typeof icons !== 'object' || Array.isArray(icons)) {
        console.warn('Invalid health icons:', icons);
        return null;
      }
      const result = {};
      const normalizeImageUrl = image => typeof image === 'string' && !image.startsWith('data:')
        ? normalizeGitHubAudioUrl(image) : image;
      const validColor = color => color == null || (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color));
      const pickIconFields = icon => {
        const fields = {};
        if (typeof icon.iconName === 'string' && icon.iconName.trim()) fields.iconName = icon.iconName.trim();
        if (typeof icon.category === 'string' && icon.category.trim()) fields.category = icon.category.trim();
        if (typeof icon.flip === 'boolean') fields.flip = icon.flip;
        if (validColor(icon.healthColor) && icon.healthColor) fields.healthColor = icon.healthColor;
        if (typeof icon.noAntialias === 'boolean') fields.noAntialias = icon.noAntialias;
        [['scale', 0.5, 2], ['offsetX', -100, 100], ['offsetY', -100, 100]].forEach(([key, min, max]) => {
          if (icon[key] === undefined) return;
          if (Number.isFinite(icon[key]) && icon[key] >= min && icon[key] <= max) fields[key] = icon[key];
          else console.warn(`Invalid health icon ${key}:`, icon[key]);
        });
        if (icon.variantOffsets !== undefined) {
          if (icon.variantOffsets && typeof icon.variantOffsets === 'object' && !Array.isArray(icon.variantOffsets)) {
            const variantOffsets = {};
            ['neutral', 'losing'].forEach(variant => {
              const offsets = icon.variantOffsets[variant];
              if (offsets == null) return;
              if (typeof offsets !== 'object' || Array.isArray(offsets)) {
                console.warn(`Invalid ${variant} health icon offsets`);
                return;
              }
              const validOffsets = {};
              ['x', 'y'].forEach(axis => {
                if (offsets[axis] === undefined) return;
                if (Number.isFinite(offsets[axis]) && offsets[axis] >= -100 && offsets[axis] <= 100) {
                  validOffsets[axis] = offsets[axis];
                } else console.warn(`Invalid ${variant} health icon offset ${axis}:`, offsets[axis]);
              });
              if (Object.keys(validOffsets).length) variantOffsets[variant] = validOffsets;
            });
            if (Object.keys(variantOffsets).length) fields.variantOffsets = variantOffsets;
          } else console.warn('Invalid health icon variant offsets');
        }
        return fields;
      };
      ['player', 'opponent'].forEach(side => {
        const icon = icons[side];
        if (icon == null) return;
        const image = normalizeImageUrl(icon.image);
        const isGhIcon = typeof icon.preset === 'string' && icon.preset.startsWith('gh-icon:');
        const validPreset = icon.preset === 'custom' || isGhIcon || Object.prototype.hasOwnProperty.call(healthIconPresets, icon.preset);
        if (typeof icon !== 'object' || !validPreset ||
            (image != null && !isValidHealthIconImage(image)) ||
            ((icon.preset === 'custom' || isGhIcon) && !image) ||
            !validColor(icon.healthColor)) {
          console.warn(`Invalid ${side} health icon`);
          return;
        }
        result[side] = { preset: icon.preset, image: image || null, ...pickIconFields(icon) };
      });
      if (icons.library != null) {
        if (!Array.isArray(icons.library) || icons.library.length > 20) {
          console.warn('Invalid saved health icon list');
        } else {
          const names = new Set();
          result.library = icons.library.map(icon => icon && ({ ...icon, image: normalizeImageUrl(icon.image) })).filter(icon => {
            const valid = icon && typeof icon.name === 'string' && icon.name.trim() === icon.name &&
              icon.name.length > 0 && icon.name.length <= 40 && !names.has(icon.name) && isValidHealthIconImage(icon.image);
            if (!valid) console.warn('Invalid saved health icon');
            else names.add(icon.name);
            return valid;
          }).map(icon => ({ name: icon.name, image: icon.image, ...pickIconFields(icon) }));
          if (!result.library.length) delete result.library;
        }
      }
      return Object.keys(result).length ? result : null;
    }

    function normalizeCharacterIcons(characterIcons) {
      if (characterIcons == null) return {};
      if (typeof characterIcons !== 'object' || Array.isArray(characterIcons)) {
        console.warn('Invalid character icons:', characterIcons);
        return {};
      }
      const result = {};
      Object.entries(characterIcons).forEach(([target, icon]) => {
        if (!/^[a-z0-9_-]{1,80}$/i.test(target)) {
          console.warn('Invalid character icon target:', target);
          return;
        }
        const normalized = normalizeHealthIcons({ player: icon });
        if (normalized && normalized.player) result[target] = normalized.player;
      });
      return result;
    }

    function isHttpsUrl(value) {
      try {
        return new URL(value).protocol === 'https:';
      } catch (err) {
        return false;
      }
    }

    const healthIconPresetBaseUrl = ['https:/', 'raw.githubusercontent.com', 'AstrialHolloway', 'South-Tech-Web-and-Computer-Programming', 'main', 'Games', 'songs', 'baseGame', 'images', 'Icons', ''].join('/');
    const healthIconPresets = {
      bf: { preset: 'bf', label: 'bf', image: healthIconPresetBaseUrl + 'icon-bf.png', flip: true, scale: 2, offsetX: 13, offsetY: 0, healthColor: '#31b0d1', variantOffsets: { losing: { y: 15 } } },
      'bf-old': { preset: 'bf-old', label: 'bf-old', image: healthIconPresetBaseUrl + 'icon-bf-old.png', flip: true, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#e9ff48' },
      'bf-pixel': { preset: 'bf-pixel', label: 'bf-pixel', image: healthIconPresetBaseUrl + 'icon-bf-pixel.png', flip: true, scale: 2, offsetX: 0, offsetY: 0, noAntialias: true, healthColor: '#7bd6f6' },
      chaewon: { preset: 'chaewon', label: 'chaewon', image: healthIconPresetBaseUrl + 'icon-chaewon.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#af66ce' },
      dad: { preset: 'dad', label: 'dad', image: healthIconPresetBaseUrl + 'icon-dad.png', flip: false, scale: 2, offsetX: -7, offsetY: 0, healthColor: '#af66ce' },
      darnell: { preset: 'darnell', label: 'darnell', image: healthIconPresetBaseUrl + 'icon-darnell.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#735eb5' },
      eunchae: { preset: 'eunchae', label: 'eunchae', image: healthIconPresetBaseUrl + 'icon-eunchae.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#af66ce' },
      face: { preset: 'face', label: 'face', image: healthIconPresetBaseUrl + 'icon-face.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#a1a1a1' },
      gf: { preset: 'gf', label: 'gf', image: healthIconPresetBaseUrl + 'icon-gf.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#a5004d' },
      kazuha: { preset: 'kazuha', label: 'kazuha', image: healthIconPresetBaseUrl + 'icon-kazuha.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#af66ce' },
      mom: { preset: 'mom', label: 'mom', image: healthIconPresetBaseUrl + 'icon-mom.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#d8558e' },
      monster: { preset: 'monster', label: 'monster', image: healthIconPresetBaseUrl + 'icon-monster.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#f3ff6e' },
      parents: { preset: 'parents', label: 'parents', image: healthIconPresetBaseUrl + 'icon-parents.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#c45eae' },
      pico: { preset: 'pico', label: 'pico', image: healthIconPresetBaseUrl + 'icon-pico.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#b7d855' },
      'pico-pixel': { preset: 'pico-pixel', label: 'pico-pixel', image: healthIconPresetBaseUrl + 'icon-pico-pixel.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, noAntialias: true, healthColor: '#b7d855' },
      sakura: { preset: 'sakura', label: 'sakura', image: healthIconPresetBaseUrl + 'icon-sakura.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#af66ce' },
      senpai: { preset: 'senpai', label: 'senpai', image: healthIconPresetBaseUrl + 'icon-senpai.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, noAntialias: true, healthColor: '#ffaa6f' },
      'senpai-angry': { preset: 'senpai-angry', label: 'senpai-angry', image: healthIconPresetBaseUrl + 'icon-senpai-angry.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, noAntialias: true, healthColor: '#ffaa6f' },
      spirit: { preset: 'spirit', label: 'spirit', image: healthIconPresetBaseUrl + 'icon-spirit.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, noAntialias: true, healthColor: '#ff3c6e' },
      spooky: { preset: 'spooky', label: 'spooky', image: healthIconPresetBaseUrl + 'icon-spooky.png', flip: false, scale: 2, offsetX: -9, offsetY: 0, healthColor: '#d57e00', variantOffsets: { losing: { x: -15, y: 5 } } },
      tankman: { preset: 'tankman', label: 'tankman', image: healthIconPresetBaseUrl + 'icon-tankman.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#e1e1e1' },
      'tankman-bloody': { preset: 'tankman-bloody', label: 'tankman-bloody', image: healthIconPresetBaseUrl + 'icon-tankman-bloody.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#e1e1e1' },
      yunjin: { preset: 'yunjin', label: 'yunjin', image: healthIconPresetBaseUrl + 'icon-yunjin.png', flip: false, scale: 2, offsetX: 0, offsetY: 0, healthColor: '#af66ce' }
    };

    function formatHealthIconDisplayName(rawName) {
      return String(rawName || '')
        .replace(/\.[^/.]+$/, '')
        .replace(/^icon[-_.]+/i, '')
        .replace(/[-_.]+icon$/i, '')
        .trim();
    }

    function populateHealthIconPresetSelects() {
      const selects = [
        document.getElementById('icon-preset'),
        document.getElementById('icon-preset-select')
      ].filter(Boolean);
      const optionSources = selects.length
        ? selects
        : Array.from(document.querySelectorAll('select')).filter(sel =>
            Array.from(sel.options).some(opt => /custom drawing/i.test(opt.textContent))
          );

      const builtInEntries = [];

      const ghIcons = (typeof githubPresetCatalog !== 'undefined' && Array.isArray(githubPresetCatalog.icons))
        ? githubPresetCatalog.icons
        : [];

      optionSources.forEach(select => {
        const currentVal = select.value;
        const customOpt = Array.from(select.options).find(opt => opt.value === 'custom' || /custom drawing/i.test(opt.textContent));
        const customValue = customOpt ? customOpt.value : 'custom';
        const customLabel = customOpt ? customOpt.textContent : 'Custom drawing / upload';

        if (typeof populateGroupedSelectOptions === 'function' && ghIcons.length > 0) {
          populateGroupedSelectOptions(
            select,
            [...builtInEntries, [customValue, customLabel]],
            ghIcons,
            true
          );
        } else {
          select.replaceChildren();
          builtInEntries.forEach(([key, label]) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = label;
            select.appendChild(opt);
          });
          const endOpt = document.createElement('option');
          endOpt.value = customValue;
          endOpt.textContent = customLabel;
          select.appendChild(endOpt);
        }

        if (Array.from(select.options).some(opt => opt.value === currentVal)) {
          select.value = currentVal;
        }
      });
    }

    async function loadGithubHealthIconPresets() {
      if (typeof loadGithubStageAndCharacterPresets === 'function') {
        await loadGithubStageAndCharacterPresets();
      }
      populateHealthIconPresetSelects();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        populateHealthIconPresetSelects();
        loadGithubHealthIconPresets();
      });
    } else {
      populateHealthIconPresetSelects();
      loadGithubHealthIconPresets();
    }


    function getHealthIcon(song, side, skipOverride = false) {
      const inGameScreen = typeof AppState !== 'undefined' && AppState.screen === 'game';
      if (!skipOverride && inGameScreen && typeof GameState !== 'undefined' && GameState.runtimeIconOverrides && GameState.runtimeIconOverrides[side]) {
        const ov = GameState.runtimeIconOverrides[side];
        if (!ov.sourceSide || ov.sourceSide === side) {
          return getHealthIcon(song, side, true);
        }
        const sourceIcon = getHealthIcon(song, ov.sourceSide, true);
        if (ov.updateColor) return sourceIcon;
        const origIcon = getHealthIcon(song, side, true);
        return { ...sourceIcon, healthColor: origIcon.healthColor };
      }
      const line = song && Array.isArray(song.strumLines)
        ? song.strumLines.find(entry => entry.id === side) : null;
      const baseSide = side === 'player' || (line && (line.attachment === 'player' ||
        (line.attachment === 'custom' && line.playable))) ? 'player' : 'opponent';
      const assigned = song?.customCharacters?.characterIcons?.[side] || song?.healthIcons?.[side];
      if (assigned?.preset === 'custom' || String(assigned?.preset || '').startsWith('gh-icon:')) return assigned;
      const characterPreset = line?.preset || song?.customCharacters?.[baseSide + 'Preset'];
      const preset = assigned?.preset || (Object.hasOwn(healthIconPresets, characterPreset) ? characterPreset
        : baseSide === 'player' ? 'bf' : (isSkidAndPumpSong(song) ? 'spooky' : 'dad'));
      const defaults = healthIconPresets[preset];
      return { ...defaults, ...assigned, image: defaults.image };
    }

    function drawPositionedHealthBarIcon(ctx, x, y, pulseScale, unitScale, isPlayer, song, isDanger) {
      const icon = getHealthIcon(song, isPlayer ? 'player' : 'opponent');
      const scale = Number.isFinite(icon.scale) && icon.scale >= 0.5 && icon.scale <= 2 ? icon.scale : 1;
      const offsetX = Number.isFinite(icon.offsetX) && Math.abs(icon.offsetX) <= 100 ? icon.offsetX : 0;
      const offsetY = Number.isFinite(icon.offsetY) && Math.abs(icon.offsetY) <= 100 ? icon.offsetY : 0;
      const variantOffset = icon.variantOffsets?.[isDanger ? 'losing' : 'neutral'];
      const variantOffsetX = Number.isFinite(variantOffset?.x) && Math.abs(variantOffset.x) <= 100 ? variantOffset.x : 0;
      const variantOffsetY = Number.isFinite(variantOffset?.y) && Math.abs(variantOffset.y) <= 100 ? variantOffset.y : 0;
      drawHealthBarIcon(ctx, x + (offsetX + variantOffsetX) * unitScale, y + (offsetY + variantOffsetY) * unitScale,
        pulseScale * scale, isPlayer, song, isDanger);
    }

    function drawHealthBar(ctx, song, { x, y, width, height, hudScale, health, iconPulse, opponentLosing, playerLosing, opacity = 1 }) {
      const alpha = Math.max(0, Math.min(1, Number.isFinite(Number(opacity)) ? Number(opacity) : 1));
      if (alpha <= 0.001) return;
      const ratio = Math.max(0, Math.min(100, health)) / 100;
      const splitX = x + width * (1 - ratio);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.fillStyle = getHealthIcon(song, 'opponent').healthColor || '#a855f7';
      ctx.fillRect(x, y, splitX - x, height);
      ctx.fillStyle = getHealthIcon(song, 'player').healthColor || '#26ff6b';
      ctx.fillRect(splitX, y, x + width - splitX, height);
      ctx.strokeStyle = '#0b0814';
      ctx.lineWidth = Math.max(2.5, 4 * hudScale);
      ctx.strokeRect(x, y, width, height);
      drawPositionedHealthBarIcon(ctx, splitX - 24 * hudScale, y + height / 2,
        iconPulse, hudScale, false, song, opponentLosing);
      drawPositionedHealthBarIcon(ctx, splitX + 24 * hudScale, y + height / 2,
        iconPulse, hudScale, true, song, playerLosing);
      ctx.restore();
    }

    const healthIconImages = { player: null, opponent: null };
    function getHealthIconImage(src, side) {
      let entry = healthIconImages[side];
      if (!entry || entry.src !== src) {
        const image = new Image();
        if (Object.values(healthIconPresets).some(icon => icon.image === src)) image.crossOrigin = 'anonymous';
        entry = { src, image };
        healthIconImages[side] = entry;
        image.onload = () => {
          if (healthIconImages[side] === entry && AppState.screen === 'editor' && EditorState.activeTab === 'icon') renderIconPreview();
        };
        image.onerror = () => {
          if (healthIconImages[side] !== entry || getHealthIcon(AppState.activeSong, side).image !== src) return;
          console.warn(`Could not decode ${side} health icon image`);
          showToast(`Could not load ${side} health icon image`, '#ff3355');
        };
        image.src = src;
      }
      return entry.image;
    }

    function drawHealthBarIcon(ctx, x, y, pulseScale, target, song, isDanger) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pulseScale, pulseScale);

      const side = typeof target === 'string' ? target : target ? 'player' : 'opponent';
      const line = song && Array.isArray(song.strumLines)
        ? song.strumLines.find(entry => entry.id === side) : null;
      const isPlayer = line
        ? line.attachment === 'player' || (line.attachment === 'custom' && line.playable)
        : side === 'player';
      const icon = getHealthIcon(song, side);
      if (icon.flip) ctx.scale(-1, 1);
      if (icon.image) {
        const image = getHealthIconImage(icon.image, side);
        if (image.complete && image.naturalWidth) {
          // A 2:1 image is a sheet: left half is neutral, right half is losing.
          // GIFs are always split down the middle; other images are sheets only when exactly 2:1.
          const isSheet = isGifHealthIcon(icon.image) || image.naturalWidth === image.naturalHeight * 2;
          const half = Math.floor(image.naturalWidth / 2);
          const sx = isSheet && isDanger ? half : 0;
          const sw = isSheet ? half : image.naturalWidth;
          // Icons use antialiasing unless it is explicitly disabled.
          ctx.imageSmoothingEnabled = icon.noAntialias !== true;
          ctx.drawImage(image, sx, 0, sw, image.naturalHeight, -25, -25, 50, 50);
        }
      }
      ctx.restore();
    }


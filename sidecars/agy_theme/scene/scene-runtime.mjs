// Self-contained WebWallGL adapter (serialized into the CDP renderer bundle).
export function mountSceneCanvas(layer, sceneUrl, opts, onReady, onFailure) {
  const api = globalThis.WebWallGL;
  if (!api || typeof api.mount !== 'function' || typeof api.httpSource !== 'function') {
    onFailure?.();
    return null;
  }
  const host = document.createElement('div');
  host.className = 'agy-theme-bg-wp-scene';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;';
  layer.append(host);

  const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {}, removeEventListener() {} };
  const mapFit = mode => mode === 'fill' ? 'stretch' : mode === 'contain' ? 'contain' : 'cover';
  const calcDpr = scale => {
    const s = Number.isFinite(scale) ? Math.max(50, Math.min(200, scale)) : 200;
    return s < 100 ? s / 100 : Math.min(window.devicePixelRatio || 1, s / 100);
  };
  const calcVol = (muted, volume) => muted ? 0 : Math.max(0, Math.min(1, (Number.isFinite(volume) ? volume : 50) / 100));
  const calcFps = fps => fps === 60 ? 60 : 30;
  const calcQuality = q => ({
    postProcessing: q?.postProcessing === 'off' ? 'off' : (q?.postProcessing === 'medium' || q?.postProcessing === 'low') ? 'medium' : 'high',
    particles: ['off', 'low', 'medium', 'high'].includes(q?.particles) ? q.particles : 'high',
    antiAliasing: q?.antiAliasing === 'fxaa' ? 'fxaa' : 'off',
  });

  let curFit = mapFit(opts?.fitMode);
  let curFps = calcFps(opts?.fps);
  let curScale = Number.isFinite(opts?.scale) ? opts.scale : 200;
  let curDpr = calcDpr(curScale);
  let curVol = calcVol(opts?.muted !== false, opts?.volume);
  let curQuality = calcQuality(opts?.quality);
  let curQualitySig = JSON.stringify(curQuality);
  let curProps = opts?.properties && typeof opts.properties === 'object' ? { ...opts.properties } : {};
  let curPropsSig = JSON.stringify(curProps);
  let disposed = false;
  let ready = false;
  let readyNotified = false;
  let failed = false;
  let paused = false;
  let player = null;
  let audioRecoverTimer = 0;
  let audioRecoverRaf = 0;
  let audioRecoverCount = 0;

  const clearAudioRecover = () => {
    if (audioRecoverTimer) { clearTimeout(audioRecoverTimer); audioRecoverTimer = 0; }
    if (audioRecoverRaf) { cancelAnimationFrame(audioRecoverRaf); audioRecoverRaf = 0; }
  };

  const mountedFit = curFit;
  const mountedFps = curFps;
  const mountedDpr = curDpr;
  const mountedVol = curVol;
  let appliedVol = mountedVol;
  const mountedQualitySig = curQualitySig;
  const mountedPropsSig = curPropsSig;

  const pushVolume = () => {
    if (!player || disposed) return;
    try {
      player.setVolume?.(curVol);
      appliedVol = curVol;
    } catch {}
  };

  const notifyReady = () => {
    if (disposed || readyNotified) return;
    readyNotified = true;
    ready = true;
    onReady?.();
  };

  // Recover after WebWallGL disables a failing SceneScript that pinned audio.volume to 0 (capped per instance).
  const scheduleAudioRecover = () => {
    if (disposed || audioRecoverCount >= 3) return;
    clearAudioRecover();
    audioRecoverTimer = setTimeout(() => {
      audioRecoverTimer = 0;
      audioRecoverRaf = requestAnimationFrame(() => {
        audioRecoverRaf = 0;
        if (!disposed && player && curVol > 0 && audioRecoverCount < 3) {
          audioRecoverCount++;
          pushVolume();
        }
      });
    }, 260);
  };

  const applyAllToPlayer = () => {
    if (!player || disposed) return;
    if (curFit !== mountedFit) try { player.setFit?.(curFit); } catch {}
    if (curFps !== mountedFps) try { player.setFps?.(curFps); } catch {}
    // Sync volume before any renderDpr remount so WebWallGL retains userVolume/muted.
    if (curVol !== mountedVol || curVol > 0) pushVolume();
    if (curDpr !== mountedDpr) try { player.setRenderDpr?.(curDpr); } catch {}
    if (curQualitySig !== mountedQualitySig) try { player.setQuality?.(curQuality); } catch {}
    if (curPropsSig !== mountedPropsSig && Object.keys(curProps).length) {
      try { player.setProperties?.(curProps); } catch {}
    }
  };

  const syncPause = () => {
    if (!player || disposed) return;
    const shouldPause = paused || document.hidden || motion.matches;
    try {
      if (shouldPause && !player.paused) player.pause();
      else if (!shouldPause && player.paused) player.resume();
    } catch {}
  };

  const onVis = () => syncPause();
  const onMotion = () => syncPause();
  document.addEventListener('visibilitychange', onVis);
  motion.addEventListener?.('change', onMotion);

  const destroyPlayer = p => {
    try { p?.destroy?.({ releasePkgCache: true }); } catch {}
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    ready = false;
    clearAudioRecover();
    document.removeEventListener('visibilitychange', onVis);
    motion.removeEventListener?.('change', onMotion);
    if (player) {
      destroyPlayer(player);
      player = null;
    }
    host.remove();
  };

  const fail = () => {
    if (disposed || failed) return;
    failed = true;
    dispose();
    onFailure?.();
  };

  const assetsBase = typeof opts?.assetsBase === 'string' ? opts.assetsBase : '';
  globalThis.__agyWebWallGlAssetsBase = assetsBase;

  const mountTimeoutMs = Number.isFinite(opts?.mountTimeoutMs) && opts.mountTimeoutMs >= 1000 ? opts.mountTimeoutMs : 20000;

  void api.mount(host, {
    source: api.httpSource(sceneUrl),
    fit: curFit,
    renderDpr: curDpr,
    fps: curFps,
    volume: curVol,
    autoplay: true,
    autoQuality: false,
    quality: curQuality,
    scriptTrust: 'isolated',
    localAssets: assetsBase ? 'fonts' : 'off',
    properties: opts?.properties && typeof opts.properties === 'object' ? opts.properties : {},
    autoRecover: true,
    mountTimeoutMs,
    onDiagnostic(msg, lvl) {
      if (disposed || lvl !== 'warn') return;
      if (/\bisPlaying\b|audio\.volume\b|script.*(?:audio|sound|volume)|(?:audio|sound).*disabled/i.test(String(msg || ''))) {
        scheduleAudioRecover();
      }
    },
    onError() { fail(); },
    onReady() {
      notifyReady();
    },
  }).then(mounted => {
    if (disposed) {
      destroyPlayer(mounted);
      return;
    }
    player = mounted;
    applyAllToPlayer();
    syncPause();
    notifyReady();
  }).catch(() => {
    fail();
  });

  return {
    canvas: host,
    ready: () => ready && !disposed,
    dispose,
    pause(value) {
      paused = Boolean(value);
      syncPause();
    },
    syncQuality() {
      if (player && !disposed) {
        try { player.setQuality?.(curQuality); } catch {}
      }
    },
    syncAudio() {
      if (player && !disposed && curVol !== appliedVol) {
        pushVolume();
      }
    },
    update(next = {}) {
      if (disposed) return;
      if (next.fitMode !== undefined) {
        const nextFit = mapFit(next.fitMode);
        if (nextFit !== curFit) {
          curFit = nextFit;
          if (player) try { player.setFit?.(curFit); } catch {}
        }
      }
      if (next.fps !== undefined) {
        const nextFps = calcFps(next.fps);
        if (nextFps !== curFps) {
          curFps = nextFps;
          if (player) try { player.setFps?.(curFps); } catch {}
        }
      }
      if (next.scale !== undefined) {
        const nextScale = Number.isFinite(next.scale) ? next.scale : curScale;
        const nextDpr = calcDpr(nextScale);
        if (nextDpr !== curDpr) {
          curScale = nextScale;
          curDpr = nextDpr;
          if (player) {
            pushVolume();
            try { player.setRenderDpr?.(curDpr); } catch {}
          }
        }
      }
      if (next.muted !== undefined || next.volume !== undefined) {
        const nextVol = calcVol(next.muted !== false, next.volume);
        if (nextVol !== curVol) {
          curVol = nextVol;
          if (player) pushVolume();
        }
      }
      if (next.quality !== undefined) {
        const nextQuality = calcQuality(next.quality);
        const nextQualitySig = JSON.stringify(nextQuality);
        if (nextQualitySig !== curQualitySig) {
          curQuality = nextQuality;
          curQualitySig = nextQualitySig;
          if (player) try { player.setQuality?.(curQuality); } catch {}
        }
      }
      if (next.properties !== undefined) {
        const nextProps = next.properties && typeof next.properties === 'object' ? { ...next.properties } : {};
        const nextPropsSig = JSON.stringify(nextProps);
        if (nextPropsSig !== curPropsSig) {
          curProps = nextProps;
          curPropsSig = nextPropsSig;
          if (player) try { player.setProperties?.(curProps); } catch {}
        }
      }
    },
  };
}

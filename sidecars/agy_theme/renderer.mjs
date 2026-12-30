import { createSceneAudioRuntime } from './scene/audio-runtime.mjs';
import { mountSceneCanvas } from './scene/scene-runtime.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BUBBLE_COLOR_CSS, BUBBLE_COLOR_PRESETS, createBubbleColorRuntime } from './bubble_colors.mjs';
import { BG_WALLPAPER_CSS, createBgWallpaperRuntime } from './bg_wallpaper.mjs';
import { createGlassMaterials } from './glass_materials.mjs';
import { createAmbientEffects } from './ambient_effects.mjs';
import { createSmartPaletteRuntime, rankWallpaperColors } from './smart_palette.mjs';

const MCU_IIFE = readFileSync(new URL('./vendor/material_color_utilities.iife.js', import.meta.url), 'utf8');

function readConversationState(node, conversationId) {
  const key = Object.keys(node).find(key => key.startsWith('__reactFiber$'));
  for (let fiber = key && node[key], depth = 0; fiber && depth < 100; fiber = fiber.return, depth++) {
    const values = [fiber.memoizedProps?.value];
    for (let dep = fiber.dependencies?.firstContext; dep; dep = dep.next) values.push(dep.memoizedValue);
    for (const value of values) {
      const state = value?.getAgentStates?.()?.get?.(conversationId)?.provider?.getState?.();
      if (state?.conversationId === conversationId) return state;
    }
  }
  return null;
}

function installThemeRenderer(hash) {
  const old = globalThis.__agyThemeRenderer;
  if (old?.hash === hash && !old.disposed) return true;
  if (old?.dispose() === false) return false;
  let disposed = false;
  const bridgeLeaseMs = 6000;
  let lastBridgeTouch = performance.now();
  let bridgeTimer;
  let leaseSource = null;
  let leaseUrlCurrent = '';
  let leaseConnectedOnce = false;
  let leaseProbeTimer = 0;
  let leaseProbeAbort = null;
  let leaseRetryTimer = 0;
  let leaseRetryCount = 0;
  let leaseGen = 0;
  const LEASE_RETRY_BACKOFFS = [2000, 5000, 15000];
  let palettePrefs;
  let lastApplied = null;
  let inApply = false;
  let surfaceState = 'active';
  let surfaceGen = 0;
  let graceTimer = 0;
  let recoverTimer = 0;
  let recoverRaf = 0;
  let lastActiveSurface = null;
  let surfaceObserver = null;
  let routeBound = false;
  const isElVisible = el => {
    if (!el?.isConnected) return false;
    if (el.closest('[data-pane-unfocused], [data-side-panel-composer], [hidden], [inert]')) return false;
    if (typeof el.checkVisibility === 'function') {
      return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    return true;
  };
  const getMainScope = () => document.querySelector('[data-main-content-body]') || document;
  const getView = () => {
    const scope = getMainScope();
    return [...scope.querySelectorAll('[data-testid="conversation-view"]')].find(view => isElVisible(view));
  };
  const getWelcomeBox = () => {
    const scope = getMainScope();
    return [...scope.querySelectorAll('[data-testid="agent-input-box"]')].find(box =>
      !box.closest('[data-testid="conversation-view"], [role="dialog"], dialog, [popover]') && isElVisible(box));
  };
  const getWelcomeStage = () => {
    const box = getWelcomeBox();
    if (!box) return null;
    const candidate = box.closest('[data-main-content-body]') || box.closest('main, section') || box.parentElement;
    return candidate && candidate !== document.body && candidate !== document.documentElement && isElVisible(candidate) ? candidate : null;
  };
  const NON_CHAT_ROUTE_RE = /^\/(?:customizations|plugins|automations|settings|marketplace|extensions|mcp|skills|workflows)(?:\/|$)/i;
  const isNonChatRoute = () => NON_CHAT_ROUTE_RE.test(String(location?.pathname || ''));
  const cancelGrace = () => {
    if (graceTimer) { clearTimeout(graceTimer); graceTimer = 0; }
  };
  const cancelRecovery = () => {
    if (recoverTimer) { clearTimeout(recoverTimer); recoverTimer = 0; }
    if (recoverRaf) { cancelAnimationFrame(recoverRaf); recoverRaf = 0; }
  };
  const commitHidden = () => {
    cancelGrace();
    cancelRecovery();
    if (surfaceState === 'hidden') return;
    surfaceGen++;
    surfaceState = 'hidden';
    lastActiveSurface = null;
    wallpaper.setSurfaceState('hidden');
    if (markedWelcomeNodes.size) syncWelcomeMarks(null, false);
    glass.sync(null);
    ambient.sync({ view: null, data: { prefs: lastApplied?.prefs } });
  };
  let pendingBubblesApply = null;
  const runRecovery = gen => {
    if (disposed || gen !== surfaceGen || surfaceState !== 'hidden') return;
    if (isNonChatRoute()) {
      commitHidden();
      return;
    }
    const view = getView();
    const welcomeStage = view ? null : getWelcomeStage();
    const active = view || welcomeStage || null;
    if (!active) return;
    surfaceState = 'active';
    lastActiveSurface = active;
    if (view) {
      if (markedWelcomeNodes.size) syncWelcomeMarks(null, false);
    } else if (welcomeStage && wallpaper.state().wallpaperKey && !hasLegacyWallpaper()) {
      syncWelcomeMarks(welcomeStage, true);
    }
    if (!inApply) {
      if (pendingBubblesApply) {
        const b = pendingBubblesApply;
        pendingBubblesApply = null;
        bubbles.applyServerColors(b.id, b.colors, b.follow, b.prefs, b.avatars);
      }
      if (lastApplied?.prefs) {
        const entry = { view: active, data: { prefs: lastApplied.prefs } };
        glass.sync(entry);
        if (view) bubbles.scheduleSync();
        ambient.sync(entry);
        palette.sync(palettePrefs);
      }
    }
    wallpaper.setSurfaceState('active');
    wallpaperMounted = hasMountedWallpaper();
  };
  const scheduleRecovery = () => {
    if (recoverTimer || recoverRaf || disposed) return;
    const gen = ++surfaceGen;
    recoverTimer = setTimeout(() => {
      recoverTimer = 0;
      if (disposed || gen !== surfaceGen || surfaceState !== 'hidden') return;
      recoverRaf = requestAnimationFrame(() => {
        recoverRaf = 0;
        runRecovery(gen);
      });
    }, 120);
  };
  const checkSurfaceActive = (commitHide = false) => {
    if (disposed) return false;
    if (commitHide) {
      commitHidden();
      return false;
    }
    if (isNonChatRoute()) {
      commitHidden();
      return false;
    }
    const view = getView();
    const welcomeStage = view ? null : getWelcomeStage();
    const active = view || welcomeStage || null;
    if (active) {
      cancelGrace();
      if (surfaceState === 'hidden') {
        scheduleRecovery();
        return false;
      }
      if (surfaceState === 'grace') {
        surfaceState = 'active';
        wallpaper.setSurfaceState('active');
      }
      if (active !== lastActiveSurface && !inApply && lastApplied?.prefs) {
        lastActiveSurface = active;
        if (view && markedWelcomeNodes.size) syncWelcomeMarks(null, false);
        else if (welcomeStage && wallpaper.state().wallpaperKey && !hasLegacyWallpaper()) syncWelcomeMarks(welcomeStage, true);
        const entry = { view: active, data: { prefs: lastApplied.prefs } };
        glass.syncLight(entry);
        if (view) bubbles.scheduleSync();
        ambient.sync(entry);
      }
      return true;
    }
    // Transient empty gap on a chat/welcome route: keep round 22 180ms grace window.
    cancelRecovery();
    if (surfaceState === 'active') {
      surfaceState = 'grace';
      wallpaper.setSurfaceState('grace');
      graceTimer = setTimeout(() => {
        graceTimer = 0;
        if (!disposed && surfaceState === 'grace') {
          if (!getView() && !getWelcomeStage()) commitHidden();
          else {
            surfaceState = 'active';
            wallpaper.setSurfaceState('active');
          }
        }
      }, 180);
    }
    return false;
  };
  const onRouteChange = () => {
    if (disposed) return;
    checkSurfaceActive(false);
  };
  let surfaceObsRaf = 0;
  const ensureSurfaceObservers = () => {
    if (!routeBound) {
      routeBound = true;
      globalThis.navigation?.addEventListener?.('currententrychange', onRouteChange);
      window.addEventListener('popstate', onRouteChange);
    }
    if (!surfaceObserver && typeof MutationObserver === 'function' && document.body) {
      surfaceObserver = new MutationObserver(() => {
        if (disposed) return;
        if (surfaceState === 'hidden' || surfaceState === 'grace' || isNonChatRoute() || !lastActiveSurface?.isConnected) {
          checkSurfaceActive(false);
          return;
        }
        if (!surfaceObsRaf) {
          surfaceObsRaf = requestAnimationFrame(() => {
            surfaceObsRaf = 0;
            if (!disposed) checkSurfaceActive(false);
          });
        }
      });
      surfaceObserver.observe(document.body, { childList: true, subtree: true });
    }
  };
  const stopSurfaceObservers = () => {
    if (surfaceObsRaf) { cancelAnimationFrame(surfaceObsRaf); surfaceObsRaf = 0; }
    if (routeBound) {
      routeBound = false;
      globalThis.navigation?.removeEventListener?.('currententrychange', onRouteChange);
      window.removeEventListener('popstate', onRouteChange);
    }
    surfaceObserver?.disconnect();
    surfaceObserver = null;
  };
  const wallpaper = createBgWallpaperRuntime(BG_WALLPAPER_CSS, () => { if (!disposed) palette.sync(palettePrefs); }, (commitHide = false) => checkSurfaceActive(commitHide));
  const palette = createSmartPaletteRuntime(wallpaper.paletteMedia);
  const bubbles = createBubbleColorRuntime(BUBBLE_COLOR_PRESETS, BUBBLE_COLOR_CSS, readConversationState);
  const glass = createGlassMaterials();
  const ambient = createAmbientEffects(() => surfaceState !== 'active');
  const welcomeAttrs = ['data-agy-theme-welcome-stage', 'data-agy-theme-welcome-backing', 'data-agy-theme-welcome-chip'];
  const isFaintBg = el => {
    const bg = (getComputedStyle(el).backgroundColor || '').trim().toLowerCase();
    if (!bg || bg === 'transparent') return true;
    const m = bg.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)/) || bg.match(/\/\s*([\d.]+)(%)?\s*\)/);
    if (!m) return false;
    return Number(m[1]) <= (m[2] ? 45 : 0.45);
  };
  const markedWelcomeNodes = new Set();
  const syncWelcomeMarks = (stage, enabled) => {
    const next = new Map();
    if (enabled && stage) {
      next.set(stage, 'data-agy-theme-welcome-stage');
      const box = getWelcomeBox();
      if (box && stage.contains(box)) {
        const sr = stage.getBoundingClientRect();
        for (let node = box.parentElement; node && node !== stage; node = node.parentElement) {
          if (node.matches('button, a, input, textarea, select, [role="menu"], [role="dialog"], dialog, [popover]')) continue;
          const r = node.getBoundingClientRect();
          if (r.width >= sr.width - 32 && r.height >= sr.height - 80) {
            next.set(node, 'data-agy-theme-welcome-backing');
          }
        }
      }
      for (const el of stage.querySelectorAll('button, a, [role="button"]')) {
        if (el.closest('[data-testid="agent-input-box"], [role="menu"], [role="dialog"], dialog, [popover], [hidden]')) continue;
        if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) continue;
        if ((el.textContent || '').trim().length < 2) continue;
        if (el.getBoundingClientRect().width < 48) continue;
        if (el.getAttribute('data-agy-theme-welcome-chip') === 'true' || isFaintBg(el)) {
          next.set(el, 'data-agy-theme-welcome-chip');
        }
      }
    }
    for (const node of markedWelcomeNodes) {
      if (!next.has(node)) {
        for (const attr of welcomeAttrs) node.removeAttribute(attr);
        markedWelcomeNodes.delete(node);
      }
    }
    for (const [node, attr] of next) {
      for (const other of welcomeAttrs) {
        if (other !== attr) node.removeAttribute(other);
      }
      if (node.getAttribute(attr) !== 'true') node.setAttribute(attr, 'true');
      markedWelcomeNodes.add(node);
    }
  };
  ensureSurfaceObservers();
  const instanceId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  let currentView = null;
  let viewRevision = 0;
  let wallpaperMounted = false;
  function observeView() {
    if (isNonChatRoute()) {
      if (currentView !== null) {
        currentView = null;
        viewRevision++;
      }
      return { view: null, welcomeStage: null, surface: null };
    }
    const view = getView() || null;
    const welcomeStage = view ? null : getWelcomeStage();
    const surface = view || welcomeStage || null;
    if (surface !== currentView) {
      currentView = surface;
      viewRevision++;
    }
    return { view, welcomeStage, surface };
  }
  const hasLegacyWallpaper = () => Boolean(document.getElementById('agy-bg-wallpaper'));
  const hasMountedWallpaper = () => Boolean(document.getElementById('agy-theme-bg-wallpaper'));
  let lastPrefs = '';
  let lastConversation = '';
  const runtimes = new Set([wallpaper, palette, bubbles, glass, ambient]);
  const closeLease = () => {
    leaseGen++;
    if (leaseProbeTimer) {
      clearTimeout(leaseProbeTimer);
      leaseProbeTimer = 0;
    }
    if (leaseRetryTimer) {
      clearTimeout(leaseRetryTimer);
      leaseRetryTimer = 0;
    }
    if (leaseProbeAbort) {
      try { leaseProbeAbort.abort(); } catch {}
      leaseProbeAbort = null;
    }
    if (leaseSource) {
      leaseSource.onopen = null;
      leaseSource.onerror = null;
      try { leaseSource.close(); } catch {}
      leaseSource = null;
    }
  };
  const connectLease = (url, isRetry = false) => {
    if (!url || typeof EventSource !== 'function' || disposed || globalThis.__agyThemeRenderer !== api) return;
    if (!isRetry || url !== leaseUrlCurrent) leaseRetryCount = 0;
    closeLease();
    const gen = leaseGen;
    leaseUrlCurrent = url;
    leaseConnectedOnce = false;
    let es;
    try {
      es = new EventSource(url);
    } catch {
      return;
    }
    leaseSource = es;
    es.addEventListener?.('shutdown', () => {
      if (leaseSource !== es || gen !== leaseGen || disposed || globalThis.__agyThemeRenderer !== api) return;
      if (!api.dispose()) console.warn('[agy-theme] Renderer cleanup incomplete after shutdown event');
    });
    es.onopen = () => {
      if (leaseSource !== es || gen !== leaseGen || disposed) return;
      leaseConnectedOnce = true;
      leaseRetryCount = 0;
      if (leaseProbeTimer) { clearTimeout(leaseProbeTimer); leaseProbeTimer = 0; }
      if (leaseRetryTimer) { clearTimeout(leaseRetryTimer); leaseRetryTimer = 0; }
    };
    es.onerror = () => {
      if (leaseSource !== es || gen !== leaseGen || disposed) return;
      const hadConnection = leaseConnectedOnce;
      const targetUrl = leaseUrlCurrent;
      es.onopen = null;
      es.onerror = null;
      try { es.close(); } catch {}
      leaseSource = null;
      if (!hadConnection) {
        // Initial SSE failure may be transient or policy-blocked: never dispose, retry boundedly.
        if (leaseRetryCount < LEASE_RETRY_BACKOFFS.length) {
          const delay = LEASE_RETRY_BACKOFFS[leaseRetryCount++];
          leaseRetryTimer = setTimeout(() => {
            leaseRetryTimer = 0;
            if (!disposed && gen === leaseGen && globalThis.__agyThemeRenderer === api) {
              connectLease(targetUrl, true);
            }
          }, delay);
        }
        return;
      }
      const droppedAt = performance.now();
      if (leaseProbeTimer) clearTimeout(leaseProbeTimer);
      leaseProbeTimer = setTimeout(() => {
        leaseProbeTimer = 0;
        if (disposed || gen !== leaseGen || globalThis.__agyThemeRenderer !== api) return;
        if (lastBridgeTouch > droppedAt) {
          connectLease(targetUrl, true);
          return;
        }
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        leaseProbeAbort = ctrl;
        const abortTimer = ctrl ? setTimeout(() => ctrl.abort(), 500) : 0;
        const handleAmbiguous = () => {
          if (disposed || gen !== leaseGen || globalThis.__agyThemeRenderer !== api) return;
          // Ambiguous timeout/stall: wait past one full 950ms heartbeat before deciding, leaving final call to 6s watchdog.
          const remaining = Math.max(0, 1200 - (performance.now() - droppedAt));
          leaseProbeTimer = setTimeout(() => {
            leaseProbeTimer = 0;
            if (disposed || gen !== leaseGen || globalThis.__agyThemeRenderer !== api) return;
            if (lastBridgeTouch > droppedAt) connectLease(targetUrl, true);
          }, remaining);
        };
        fetch(targetUrl, { method: 'HEAD', cache: 'no-store', ...(ctrl ? { signal: ctrl.signal } : {}) })
          .then(res => {
            if (abortTimer) clearTimeout(abortTimer);
            if (leaseProbeAbort === ctrl) leaseProbeAbort = null;
            if (disposed || gen !== leaseGen || globalThis.__agyThemeRenderer !== api) return;
            if (res.ok || lastBridgeTouch > droppedAt) {
              connectLease(targetUrl, true);
            } else {
              handleAmbiguous();
            }
          })
          .catch(() => {
            if (abortTimer) clearTimeout(abortTimer);
            if (leaseProbeAbort === ctrl) leaseProbeAbort = null;
            if (disposed || gen !== leaseGen || globalThis.__agyThemeRenderer !== api) return;
            if (lastBridgeTouch > droppedAt) {
              connectLease(targetUrl, true);
            } else {
              // Fetch rejection cannot distinguish refusal from browser policy or a transient network failure.
              handleAmbiguous();
            }
          });
      }, 250);
    };
  };
  const api = {
    hash,
    get disposed() { return disposed; },
    touchBridge() {
      if (disposed || globalThis.__agyThemeRenderer !== api) return false;
      lastBridgeTouch = performance.now();
      return true;
    },
    state() {
      const { view, surface } = observeView();
      const conversationId = view?.getAttribute('data-cascade-id') || '';
      const anchor = view?.querySelector('.agy-composer-footer > div:first-child, [data-testid="agent-input-box"], [data-testid="user-message"]');
      const state = conversationId && anchor ? readConversationState(anchor, conversationId) : null;
      const slice = state?.trajectorySlice;
      const meta = slice?.conversationId === conversationId ? slice?.metadata : null;
      const workspaceUri = meta?.workspaces?.length > 1 || meta?.workspaceUris?.length > 1 ? ''
        : meta?.workspaces?.[0]?.workspaceFolderAbsoluteUri || meta?.workspaceUris?.[0] || '';
      return { instanceId, viewRevision, ready:document.documentElement.getAttribute('data-agy-theme-ready') === hash,
        legacyWallpaper:hasLegacyWallpaper(), wallpaperMountIntact:wallpaperMounted === hasMountedWallpaper(),
        hasWebWallGl:Boolean(globalThis.WebWallGL?.mount),
        avatarSig: bubbles.avatarSig(),
        conversationId, projectId: meta?.projectId || '', workspaceUri, active: document.hasFocus(), hasView: Boolean(surface),
        wallpaper: wallpaper.state(), palette: palette.state(), batterySupported: typeof navigator.getBattery === 'function', saver: api.saver };
    },
    saver: matchMedia('(prefers-reduced-motion: reduce)').matches,
    apply({ prefs, conversationId, colors, media, view, sig, avatars, avatarSig, leaseUrl, expectedInstance, expectedViewRevision, expectedLegacyWallpaper }) {
      if (disposed) return false;
      const { view: chatView, welcomeStage, surface: active } = observeView();
      const id = chatView?.getAttribute('data-cascade-id') || '';
      const legacyLayer = hasLegacyWallpaper();
      if (id !== conversationId ||
          (expectedInstance !== undefined && expectedInstance !== instanceId) ||
          (expectedViewRevision !== undefined && expectedViewRevision !== viewRevision) ||
          (expectedLegacyWallpaper !== undefined && expectedLegacyWallpaper !== legacyLayer)) return false;
      if (leaseUrl && leaseUrl !== leaseUrlCurrent) {
        connectLease(leaseUrl, false);
      } else if (leaseUrl && !leaseSource && !leaseProbeTimer && !leaseProbeAbort && !leaseRetryTimer && leaseRetryCount < LEASE_RETRY_BACKOFFS.length) {
        connectLease(leaseUrl, true);
      }
      palettePrefs = prefs;
      lastApplied = { prefs, id, colors };
      inApply = true;
      try {
        const nonChat = isNonChatRoute();
        if (nonChat) {
          commitHidden();
        } else {
          checkSurfaceActive(false);
        }
        const deferVisuals = nonChat || surfaceState === 'hidden' || surfaceState === 'grace' || Boolean(recoverTimer || recoverRaf);
        if (!deferVisuals) {
          syncWelcomeMarks(welcomeStage, Boolean(welcomeStage && media && !legacyLayer));
        }
        if (wallpaper.state().sig !== sig) wallpaper.apply(view, sig);
        // During handover, give the official renderer time to release its layer.
        if (media && !legacyLayer) {
          const meta = { assetsBase: media.sceneAssetsBase || '', properties: media.sceneProps || {}, fallbackVideoUrl: media.fallbackVideoUrl || '' };
          const metaSig = JSON.stringify([media.key, media.sceneUrl || '', media.videoUrl || '', media.audioUrl || '', meta]);
          if (wallpaper.state().wallpaperKey !== media.key || wallpaper.state().metaSig !== metaSig) {
            wallpaper.applyWallpaper(media.key, media.dataUrl || '', media.kind, media.videoUrl || '', media.sceneUrl || '', media.audioUrl || '', meta);
          }
        }
        if ((!media || legacyLayer) && wallpaper.state().wallpaperKey) wallpaper.applyWallpaper('', '');
        const nextAvatarSig = avatars?.sig ?? avatarSig ?? bubbles.avatarSig();
        const key = JSON.stringify([prefs, colors, nextAvatarSig]);
        if (deferVisuals) {
          if (key !== lastPrefs || id !== lastConversation) {
            pendingBubblesApply = { id, colors, follow: prefs.bubbleFollowTheme ? prefs.themeColor : 'none', prefs, avatars };
            lastPrefs = key;
            lastConversation = id;
          }
        } else {
          if (key !== lastPrefs || id !== lastConversation) {
            pendingBubblesApply = null;
            bubbles.applyServerColors(id, colors, prefs.bubbleFollowTheme ? prefs.themeColor : 'none', prefs, avatars);
            lastPrefs = key;
            lastConversation = id;
          } else {
            bubbles.scheduleSync();
          }
          wallpaper.sync();
          wallpaperMounted = hasMountedWallpaper();
          palette.sync(prefs);
          const entry = { view: active, data: { prefs } };
          glass.sync(active ? entry : null);
          ambient.sync(entry);
        }
        document.documentElement.setAttribute('data-agy-theme-ready', hash);
      } finally {
        inApply = false;
      }
      return true;
    },
    pendingColors: () => bubbles.readPendingPatches(),
    ackColors: rev => bubbles.ackPendingPatches(rev),
    dispose() {
      disposed = true;
      currentView = null;
      lastActiveSurface = null;
      pendingBubblesApply = null;
      cancelGrace();
      cancelRecovery();
      stopSurfaceObservers();
      syncWelcomeMarks(null, false);
      closeLease();
      clearTimeout(bridgeTimer);
      clearInterval(api.batteryCleanup);
      for (const runtime of runtimes) {
        try {
          runtime.dispose();
          runtimes.delete(runtime);
        } catch {}
      }
      if (globalThis.__agyThemeRenderer === api) {
        document.documentElement.removeAttribute('data-agy-theme-ready');
        if (!runtimes.size) {
          delete globalThis.__agyThemeRenderer;
          delete globalThis.WebWallGL;
          delete globalThis.__agyWebWallGlAssetsBase;
        }
      }
      return runtimes.size === 0;
    }
  };
  void navigator.getBattery?.().then(battery => {
    if (disposed || globalThis.__agyThemeRenderer !== api) return;
    const refresh = () => { api.saver = matchMedia('(prefers-reduced-motion: reduce)').matches || (!battery.charging && battery.level <= .25); };
    refresh();
    api.batteryCleanup = setInterval(refresh, 15000);
  }).catch(() => {});
  function checkBridgeLease() {
    if (disposed || globalThis.__agyThemeRenderer !== api) return;
    const remaining = bridgeLeaseMs - (performance.now() - lastBridgeTouch);
    if (remaining > 0) {
      bridgeTimer = setTimeout(checkBridgeLease, Math.ceil(remaining));
      return;
    }
    if (!api.dispose()) console.warn('[agy-theme] Renderer cleanup incomplete after bridge timeout');
  }
  globalThis.__agyThemeRenderer = api;
  bridgeTimer = setTimeout(checkBridgeLease, bridgeLeaseMs);
  return true;
}

export function buildRendererBundle() {
  const source = [
    MCU_IIFE,
    'const BG_WALLPAPER_CSS=' + JSON.stringify(BG_WALLPAPER_CSS),
    'const BUBBLE_COLOR_CSS=' + JSON.stringify(BUBBLE_COLOR_CSS),
    'const BUBBLE_COLOR_PRESETS=' + JSON.stringify(BUBBLE_COLOR_PRESETS),
    ...[mountSceneCanvas, createSceneAudioRuntime, readConversationState, createBgWallpaperRuntime, rankWallpaperColors, createSmartPaletteRuntime, createBubbleColorRuntime, createGlassMaterials,
      createAmbientEffects, installThemeRenderer].map(fn => fn.toString()),
  ].join(';\n');
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
  return { hash, code: '(()=>{' + source + ';return installThemeRenderer(' + JSON.stringify(hash) + ');})()' };
}

export function loadWebWallGlBundle() {
  return readFileSync(new URL('./vendor/webwallgl.global.min.js', import.meta.url), 'utf8');
}

import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bgWallpaperSignature, buildBgWallpaperView, createBgWallpaperStore } from './bg_wallpaper.mjs';
import { createAvatarStore, createBubbleColorStore } from './bubble_colors.mjs';
import { createGalleryRoutes } from './gallery_routes.mjs';
import { startRendererBridge } from './renderer_bridge.mjs';
import { createSettingsStore } from './settings.mjs';
import { buildSidebar } from './sidebar.mjs';
import { createSteamWallpaperScanner } from './steam_wallpapers.mjs';
import { createThemeStudio } from './theme_studio.mjs';
import { createUpdater } from './updater.mjs';
import { createVideoMediaServer } from './video_server.mjs';
import { scenePreferences } from './wallpaper_scenes.mjs';

const directory = join(homedir(), '.gemini', 'config', 'agy-theme');
export const bubbleSchemes = Object.freeze({
  violet: ['#a78bfa', '#7864b6'],
  blue: ['#60a5fa', '#668ab6'],
  rose: ['#f49ab7', '#ad688a'],
  mint: ['#6bc6aa', '#569787'],
  amber: ['#efb35a', '#af855b'],
});

export function renderPreferences(prefs) {
  const colors = bubbleSchemes[prefs.bubblePreset];
  const unifiedRadius = prefs.bubbleUserRadius >= 0 ? prefs.bubbleUserRadius
    : prefs.bubbleAiRadius >= 0 ? prefs.bubbleAiRadius : -1;
  const unifiedTail = Boolean(prefs.bubbleUserTail || prefs.bubbleAiTail);
  return {
    ...prefs,
    aiReplyCompact: false,
    bubbleFollowTheme: prefs.bubblePreset === 'follow' || (prefs.bubblePreset === 'legacy' && prefs.customBubbleColorEnabled),
    bubbleUserColor: colors?.[0] || '',
    bubbleAiColor: colors?.[1] || '',
    bubbleUserOpacity: -1,
    bubbleAiOpacity: -1,
    bubbleUserRadius: unifiedRadius,
    bubbleAiRadius: unifiedRadius,
    bubbleUserTail: unifiedTail,
    bubbleAiTail: unifiedTail,
    paletteBubbles: prefs.bubblePreset === 'wallpaper' || prefs.bubblePreset === 'custom' || (prefs.bubblePreset === 'legacy' && prefs.paletteBubbles),
    bgPaletteMode: prefs.bubblePreset === 'wallpaper' ? 'auto'
      : prefs.bubblePreset === 'custom' ? 'seed'
      : prefs.bubblePreset === 'legacy' && prefs.paletteBubbles ? prefs.bgPaletteMode : 'off',
  };
}

export function createThemeService(dataDirectory = directory, { steamRoots, updaterOptions } = {}) {
  const settings = createSettingsStore(join(dataDirectory, 'settings.json'));
  const studio = createThemeStudio(settings, join(dataDirectory, 'themes.json'));
  const colors = createBubbleColorStore(join(dataDirectory, 'bubble-colors.json'));
  const avatars = createAvatarStore(dataDirectory);
  const steam = createSteamWallpaperScanner({ roots:steamRoots });
  const gallery = createBgWallpaperStore(dataDirectory, undefined, steam.getSceneSource);
  const video = createVideoMediaServer();
  const updater = createUpdater({
    pluginRoot: resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
    dataDirectory,
    ...updaterOptions,
  });
  const videos = new Map();
  const pendingUnregister = new Map();
  let tipDismissedThisRun = false;
  let status = { count:0, targets:0 };
  function cancelPendingUnregister(id) {
    const timer = pendingUnregister.get(id);
    if (!timer) return;
    clearTimeout(timer);
    pendingUnregister.delete(id);
  }
  function unregisterNow(id) {
    if (!id) return;
    cancelPendingUnregister(id);
    video.unregister(id);
  }
  function release(id) {
    const selected = videos.get(id);
    videos.delete(id);
    if (selected && ![...videos.values()].includes(selected)) {
      cancelPendingUnregister(selected);
      const timer = setTimeout(() => {
        pendingUnregister.delete(selected);
        if (![...videos.values()].includes(selected)) video.unregister(selected);
      }, 8000);
      timer.unref?.();
      pendingUnregister.set(selected, timer);
    }
  }
  async function readPayload(token, state) {
    const base = studio.forWindow(token, state, state.active);
    const prefs = renderPreferences(scenePreferences(base, state.saver || base.scenePower, gallery.read));
    // Keep wallpaper media warm while navigating to plugins/automations/settings so returning is instant.
    let wallpaper = prefs.bgWallpaperEnabled && prefs.bgWallpaper !== 'none' ? gallery.read(prefs.bgWallpaper) : null;
    const scene = wallpaper?.kind === 'scene';
    if (wallpaper?.id !== videos.get(token) || (!wallpaper?.videoPath && !scene)) release(token);
    if (wallpaper?.videoPath || scene) {
      cancelPendingUnregister(wallpaper.id);
      videos.set(token, wallpaper.id);
      const regVideoPath = wallpaper.videoPath || wallpaper.fallbackVideoPath;
      const registeredVideoUrl = regVideoPath ? await video.register(wallpaper.id, regVideoPath).catch(() => '') : '';
      const videoUrl = wallpaper.videoPath ? registeredVideoUrl : '';
      const fallbackVideoUrl = !wallpaper.videoPath && wallpaper.fallbackVideoPath ? registeredVideoUrl : '';
      const sourceKey = wallpaper.sceneSourceKey || wallpaper.key;
      const baseUrl = scene ? await video.registerScene(wallpaper.id, wallpaper.sceneFolder, wallpaper.sceneFiles, sourceKey).catch(() => '') : '';
      const sceneUrl = scene && wallpaper.sceneDir ? await video.registerSceneDir(wallpaper.id, wallpaper.sceneDir, sourceKey).catch(() => '') : '';
      const fontsDir = sceneUrl ? steam.getFontsDir() : '';
      const sceneAssetsBase = sceneUrl && fontsDir ? await video.registerFontsRoot(fontsDir).catch(() => '') : '';
      if (!videoUrl && !fallbackVideoUrl && !baseUrl && !sceneUrl) release(token);
      const originKey = sceneUrl || videoUrl || baseUrl;
      const key = originKey ? wallpaper.key + ':' + createHash('sha256').update(originKey).digest('hex').slice(0, 8) : wallpaper.key;
      wallpaper = {
        ...wallpaper,
        key,
        videoUrl,
        fallbackVideoUrl,
        sceneUrl,
        sceneEngine: sceneUrl ? 'webwallgl' : '',
        sceneAssetsBase,
        audioUrl: baseUrl && wallpaper.audioFile ? baseUrl + wallpaper.audioFile : '',
        dataUrl: baseUrl && wallpaper.posterFile ? baseUrl + wallpaper.posterFile : wallpaper.dataUrl,
      };
    }
    studio.reportPalette(token, prefs.bgWallpaper, wallpaper?.key === state.wallpaper?.wallpaperKey ? state.palette : null);
    const view = prefs.bgWallpaperEnabled ? buildBgWallpaperView(prefs, wallpaper?.key || '') : null;
    const media = wallpaper && {
      key: wallpaper.key,
      kind: wallpaper.kind,
      videoUrl: wallpaper.videoUrl,
      fallbackVideoUrl: wallpaper.fallbackVideoUrl || '',
      sceneUrl: wallpaper.sceneUrl || '',
      sceneEngine: wallpaper.sceneEngine || '',
      sceneAssetsBase: wallpaper.sceneAssetsBase || '',
      sceneProps: wallpaper.sceneProps || {},
      audioUrl: wallpaper.audioUrl || '',
      ...(wallpaper.key !== state.wallpaper?.wallpaperKey && { dataUrl: wallpaper.dataUrl }),
    };
    const avatarAll = avatars.readAll();
    const avatarPayload = avatarAll.sig !== state.avatarSig ? { avatars: avatarAll } : {};
    const leaseUrl = await video.getLeaseUrl().catch(() => '');
    return { prefs, media:media || null, view, sig:bgWallpaperSignature(view), avatarSig: avatarAll.sig, leaseUrl, ...avatarPayload };
  }
  function avatarApi(data = {}) {
    const action = data?.action || 'list';
    if (action === 'set') {
      const res = avatars.set(data.role, data.dataUrl);
      return res.error ? res : { ...res, pairs: avatars.listPairs() };
    }
    if (action === 'remove') {
      const res = avatars.remove(data.role);
      return res.error ? res : { ...res, pairs: avatars.listPairs() };
    }
    if (action === 'apply-pair') return avatars.applyPair(data.id);
    if (action === 'save-pair') return avatars.savePair(data);
    if (action === 'delete-pair') return avatars.deletePair(data.id);
    if (action === 'move-pair') return avatars.movePair(data.id, data.direction);
    return { ...avatars.readAll(), pairs: avatars.listPairs() };
  }
  function updateApi(data = {}) {
    const action = data?.action || 'info';
    if (action === 'check') return updater.checkForUpdate();
    if (action === 'apply') return updater.applyUpdate({ expectedTag: typeof data?.tagName === 'string' ? data.tagName : undefined });
    return { ok: true, currentVersion: updater.getCurrentVersion() };
  }
  const galleryApi = createGalleryRoutes(gallery, steam, studio, id => unregisterNow(id));
  return {
    status: () => status,
    version: () => updater.getCurrentVersion(),
    settings: (data, context) => {
      if (data?.dismissTip === 'session') tipDismissedThisRun = true;
      else if (data?.dismissTip === 'forever') {
        tipDismissedThisRun = true;
        settings.update({ wallpaperTipDismissed: true });
      }
      const prefs = data?.patch ? studio.update(context, data.patch) : studio.preferences(context);
      return { prefs, status, pluginVersion: updater.getCurrentVersion(), showWallpaperTip: !tipDismissedThisRun && !settings.read().wallpaperTipDismissed };
    },
    avatarApi,
    galleryApi,
    updateApi,
    theme: (data, context) => studio.handle({ ...data, ...context }),
    readPayload,
    endLeases: () => video.endLeases(),
    stopVideo: () => {
      for (const timer of pendingUnregister.values()) clearTimeout(timer);
      pendingUnregister.clear();
      return video.stop();
    },
    bridge: {
      readPayload, forget: id => { release(id); studio.forget(id); },
      readColors: colors.readConversation, updateColors: colors.applyPatches, onStatus: next => { status = next; },
    },
  };
}

async function loadSidecarSdk() {
  try {
    return await import('sidecar_sdk');
  } catch (error) {
    const missingPackage = `Cannot find package 'sidecar_sdk' imported from ${fileURLToPath(import.meta.url)}`;
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' || error.message !== missingPackage) throw error;
    const hostSdk = join(homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'index.mjs');
    return import(pathToFileURL(hostSdk).href);
  }
}

export async function startPanel(service, env = process.env, loadSdk = loadSidecarSdk) {
  if (!env.ANTIGRAVITY_SIDECAR_WEB_PORT || !env.ANTIGRAVITY_SIDECAR_UI_TOKEN?.trim()) return;
  const { SidecarApp } = await loadSdk();
  const app = new SidecarApp();
  const context = data => ({
    conversationId:typeof data?.conversationId === 'string' ? data.conversationId : app.config?.conversationId,
    projectId:app.config?.projectId,
  });
  app.page('/', () => buildSidebar({ version: service.version() }));
  app.api('/api/settings', data => service.settings(data, context(data)));
  app.api('/api/avatar', data => service.avatarApi(data));
  app.api('/api/theme-studio', data => service.theme(data, context(data)));
  app.api('/api/bg-wallpaper', data => service.galleryApi(data, context(data)));
  app.api('/api/steam-wallpapers', data => service.galleryApi(data, { ...context(data), steam:true }));
  app.api('/api/update', data => service.updateApi(data));
  app.run();
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) &&
    (process.env.ANTIGRAVITY_LS_ADDRESS || process.env.ANTIGRAVITY_SIDECAR_WEB_PORT)) {
  const service = createThemeService();
  const stop = startRendererBridge(service.bridge);
  let shuttingDown = false;
  const shutdown = async signal => {
    if (shuttingDown) return;
    shuttingDown = true;
    const started = Date.now();
    let exitCode = 0;
    console.log('[agy-theme] Shutdown started:', signal);
    service.endLeases();
    try {
      await stop();
    } catch {
      exitCode = 1;
      console.error('[agy-theme] Bridge shutdown failed');
    } finally {
      try {
        await service.stopVideo();
      } catch {
        exitCode = 1;
        console.error('[agy-theme] Video shutdown failed');
      }
      console.log('[agy-theme] Shutdown finished in', Date.now() - started, 'ms');
      process.exit(exitCode);
    }
  };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { void shutdown(signal); });
  await startPanel(service);
  console.log('[agy-theme] appearance sidecar started');
}

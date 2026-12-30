import { BG_WALLPAPER_MAX_BYTES } from './bg_wallpaper.mjs';

export function createGalleryRoutes(bgWallpaperStore, steamWallpaperScanner, studio, invalidateVideo) {
  function handle(data = {}, context = {}) {
    const settingsStore = { read: () => studio.preferences(context), update: patch => studio.update(context, patch) };
    return context.steam ? handleSteamWallpapers(data, settingsStore) : saveBgWallpaper(data, settingsStore);
  }
  function saveBgWallpaper(data, settingsStore) {
    const action = data?.action || (data?.read === true ? 'read' : data?.remove === true ? 'remove' : 'add');
    if (action === 'thumbnail') return bgWallpaperStore.readSceneThumbnail(data.id,data.key,data.offset);
    if (action === 'list') {
      const prefs = settingsStore.read();
      const items = bgWallpaperStore.list();
      return { items, activeId: prefs.bgWallpaper || 'none' };
    }
    if (action === 'read') {
      const prefs = settingsStore.read();
      const id = typeof data?.id === 'string' && data.id ? data.id : prefs.bgWallpaper;
      const file = bgWallpaperStore.read(id);
      return { id: file?.id || '', key: file?.key || '', kind: file?.kind || '', dataUrl: file?.dataUrl || '', focusX: file?.focusX ?? 50, focusY: file?.focusY ?? 50, zoom: file?.zoom ?? 100 };
    }
    if (action === 'select') {
      const id = typeof data?.id === 'string' ? data.id : 'none';
      if (id === 'none') {
        const prefs = settingsStore.update({ sceneManual:true, bgWallpaper: 'none' });
        return { ...prefs, items: bgWallpaperStore.list() };
      }
      const file = bgWallpaperStore.read(id);
      if (!file) return { error: 'not_found' };
      const prefs = settingsStore.update({ sceneManual:true, bgWallpaper: file.id, bgFocusX: file.focusX, bgFocusY: file.focusY, bgImageZoom: file.zoom });
      return { ...prefs, items: bgWallpaperStore.list() };
    }
    if (action === 'scene-property') {
      const id = typeof data.id === 'string' ? data.id : '';
      if (id !== settingsStore.read().bgWallpaper) return { error:'not_found' };
      const source = steamWallpaperScanner.getSceneSource(bgWallpaperStore.sceneToken(id)) || { token:bgWallpaperStore.sceneToken(id) || '' };
      return bgWallpaperStore.addScene(source, { id, name:data.name, value:data.value }, invalidateVideo)
        .then(result => result.error ? result : { ...settingsStore.read(), items:bgWallpaperStore.list() });
    }
    if (action === 'crop' || action === 'meta') {
      const prefs = settingsStore.read();
      const id = typeof data?.id === 'string' && data.id ? data.id : prefs.bgWallpaper;
      const number = (value, low, high, fallback) => Number.isFinite(value)
        ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
      const focusX = number(data.focusX, 0, 100, prefs.bgFocusX);
      const focusY = number(data.focusY, 0, 100, prefs.bgFocusY);
      const zoom = number(data.zoom, 100, 300, prefs.bgImageZoom);
      if (!id || id === 'none' || bgWallpaperStore.updateMeta(id, { focusX, focusY, zoom }).error) return { error: 'not_found' };
      const next = id === prefs.bgWallpaper
        ? settingsStore.update({ bgFocusX: focusX, bgFocusY: focusY, bgImageZoom: zoom })
        : prefs;
      return { ...next, items: bgWallpaperStore.list() };
    }
    if (action === 'remove') {
      const prefs = settingsStore.read();
      const id = typeof data?.id === 'string' && data.id ? data.id : undefined;
      if (!id || !bgWallpaperStore.read(id)) return { error: 'not_found' };
      invalidateVideo(id);
      const res = bgWallpaperStore.remove(id);
      let nextPrefs = prefs;
      if (!id || prefs.bgWallpaper === id) {
        const fallback = res.items[0];
        nextPrefs = fallback
          ? settingsStore.update({ bgWallpaper: fallback.id, bgFocusX: fallback.focusX, bgFocusY: fallback.focusY, bgImageZoom: fallback.zoom })
          : settingsStore.update({ bgWallpaper: 'none' });
      }
      return { ...nextPrefs, items: res.items };
    }
    const result = bgWallpaperStore.add({ dataUrl: data?.dataUrl, html: data?.html, name: data?.name, thumb: data?.thumb });
    if (result.error) return { error: result.error };
    const item = result.item;
    const prefs = settingsStore.update({ sceneManual:true, bgWallpaper: item.id, bgFocusX: item.focusX, bgFocusY: item.focusY, bgImageZoom: item.zoom });
    return { ...prefs, item, items: bgWallpaperStore.list() };
  }

  // Steam Wallpaper Engine (小红车) local library scanner.
  function selectImported(result, settingsStore) {
    if (result.error) return result;
    const item = result.item;
    const prefs = settingsStore.update({ sceneManual:true, bgWallpaper:item.id,
      bgFocusX:item.focusX, bgFocusY:item.focusY, bgImageZoom:item.zoom });
    const items = bgWallpaperStore.list();
    return { ...prefs, item:items.find(entry => entry.id === item.id), items };
  }

  function handleSteamWallpapers(data, settingsStore) {
    const action = data?.action || 'list';
    if (action === 'thumbs') {
      const tokens = Array.isArray(data?.tokens) ? [...new Set(data.tokens.filter(t => typeof t === 'string'))].slice(0, 3) : [];
      const thumbs = {};
      for (const token of tokens) {
        const url = steamWallpaperScanner.readPreview(token);
        if (url) thumbs[token] = url;
      }
      return { ok: true, thumbs };
    }
    if (action === 'import-scene') {
      const source = steamWallpaperScanner.getSceneSource(data?.token);
      return source ? bgWallpaperStore.addScene(source, null, invalidateVideo).then(result => selectImported(result, settingsStore))
        : { error:'not_found' };
    }
    if (action === 'import-video') {
      const token = typeof data?.token === 'string' ? data.token : '';
      const video = steamWallpaperScanner.getVideoSource(token);
      if (!video) return { error: 'not_found' };
      const preview = steamWallpaperScanner.readPreview(token);
      const posterDataUrl = preview || steamWallpaperScanner.readItem(token, BG_WALLPAPER_MAX_BYTES).dataUrl || '';
      const result = bgWallpaperStore.addVideo({
        name: `${video.title}.${video.ext}`,
        videoPath: video.videoPath,
        posterDataUrl,
        thumb: typeof data?.thumb === 'string' ? data.thumb : '',
      });
      return selectImported(result, settingsStore);
    }
    if (action === 'read') {
      const token = typeof data?.token === 'string' ? data.token : '';
      const res = steamWallpaperScanner.readItem(token);
      if (res.error) return res;
      return res;
    }
    if (action !== 'list') return { error: 'action' };
    const { found, items } = steamWallpaperScanner.scan({ refresh: data?.refresh === true });
    return { found, items };
  }

  return handle;
}

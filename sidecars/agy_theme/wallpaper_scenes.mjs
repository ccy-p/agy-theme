// A window gets a derived view. Never persist automated choices into its gallery or theme.
export function scenePreferences(p,saver,read,now=new Date()) {
  if (!p?.scenesEnabled || !p.bgWallpaperEnabled || p.sceneManual) return p;
  const day = now.getHours() >= 7 && now.getHours() < 19;
  const list = p.scenePlaylist || [];
  const index = list.length ? Math.floor(now.getTime() / (60000 * p.sceneInterval)) % list.length : -1;
  const id = (saver && p.sceneSaver) ||
    (p.sceneMode === 'playlist' ? list[index] : day ? p.sceneDay : p.sceneNight);
  if (!id || id === p.bgWallpaper) return p;
  const item = read(id);
  return item ? {...p,bgWallpaper:id,bgFocusX:item.focusX??50,bgFocusY:item.focusY??50,bgImageZoom:item.zoom??100} : p;
}

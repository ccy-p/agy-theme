import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DEFAULT_SETTINGS, LOCAL_THEME_KEYS, THEME_TEMPLATE_KEYS, validateSettings } from './settings.mjs';

// Positive list only. Never serialize filenames, project bindings, custom text,
// pet images, file paths, or gallery metadata.
const localKeys = LOCAL_THEME_KEYS;
const portableKeys = THEME_TEMPLATE_KEYS;
const fields = (settings, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(settings, k)).map(k => [k, settings[k]]));
const clean = (raw, keys) => fields(validateSettings(fields(raw, keys)), keys);
const format = 'agy-theme/theme@1';
const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function createThemeStudio(settings, file = join(homedir(), '.gemini', 'config', 'agy-theme', 'themes.json')) {
  const windows = new Map();
  let store = { themes: [] };
  let corrupt = false;
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(raw?.themes)) throw Error();
    store = {
      themes: raw.themes.map(t => ({ id: t.id, name: String(t.name).slice(0, 42), style: clean(t.style, localKeys) })),
    };
  } catch (e) { corrupt = e.code !== 'ENOENT'; }

  const find = id => store.themes.find(t => t.id === id);
  function commit(next) {
    if (corrupt) throw Error('Invalid local theme library');
    mkdirSync(dirname(file), { recursive: true });
    const tmp = file + '.' + randomUUID() + '.tmp';
    writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    renameSync(tmp, file);
    store = next;
  }
  // The sidebar and renderer can belong to different windows. Resolve by
  // conversation, never by the last globally focused project.
  function context(data) {
    const matches = [...windows.values()].filter(w => data.conversationId && w.conv === data.conversationId);
    const win = matches.length === 1 ? matches[0] : undefined;
    const prefs = settings.read();
    const palette = win && prefs.bgWallpaperEnabled && prefs.bgPaletteMode === 'auto' && prefs.bgWallpaper === win.wallpaper
      ? win.palette : null;
    return { palette, win };
  }
  function reportPalette(token, wallpaper, palette) {
    const win = windows.get(token);
    if (!win) return;
    if (!isHex(palette?.primary) || !isHex(palette?.accent)) { win.palette = null; return; }
    win.wallpaper = wallpaper;
    win.palette = { primary: palette.primary, accent: palette.accent };
  }
  function forWindow(token, pane, active) {
    const prefs = settings.read();
    const conv = pane?.conversationId || '';
    const prev = windows.get(token);
    const same = prev?.conv === conv;
    windows.set(token, { conv, active, palette: same ? prev.palette : null, wallpaper: same ? prev.wallpaper : null, preview: same ? prev.preview : null });
    const win = windows.get(token);
    const theme = find(win.preview);
    return theme ? { ...prefs, ...theme.style } : prefs;
  }
  function update(data, patch) {
    return settings.update(patch);
  }
  function preferences(data) {
    const { win } = context(data);
    return { ...settings.read(), ...find(win?.preview)?.style };
  }
  function handle(data = {}) {
    const { palette, win } = context(data);
    let selected = data.id;
    const theme = find(selected);
    let patch;
    switch (data.action) {
      case 'list': break;
      case 'preview':
        if (!theme) return { error: 'missing' };
        if (!win) return { error: 'window' };
        win.preview = theme.id;
        break;
      case 'cancel-preview':
        if (win) win.preview = null;
        break;
      case 'save':
      case 'import': {
        if (store.themes.length >= 60) return { error: 'limit' };
        let style;
        if (data.action === 'save') {
          style = clean(preferences(data), localKeys);
        } else {
          const input = data.document;
          if (![format, 'agy-capsule/theme@1'].includes(input?.format) || !input.style || typeof input.style !== 'object' || Array.isArray(input.style)) return { error: 'invalid' };
          const validAll = validateSettings(input.style);
          if (Object.keys(validAll).length !== Object.keys(input.style).length) return { error: 'invalid' };
          style = fields(validAll, portableKeys);
          if (!Object.keys(style).length) return { error: 'invalid' };
          style = { ...fields(DEFAULT_SETTINGS, portableKeys), ...style };
        }
        const name = typeof data.name === 'string' ? data.name.trim().slice(0, 42) : '';
        selected = randomUUID();
        commit({ ...store, themes: [...store.themes, { id: selected, name: name || 'Theme ' + (store.themes.length + 1), style }] });
        break;
      }
      case 'export':
        if (!theme) return { error: 'missing' };
        return { format, style: clean(theme.style, portableKeys) };
      case 'apply':
        if (win) win.preview = null;
        if (!theme) return { error: 'missing' };
        patch = theme.style;
        break;
      case 'reset':
        if (win) win.preview = null;
        patch = fields(DEFAULT_SETTINGS, portableKeys); break;
      case 'delete':
        if (!theme) return { error: 'missing' };
        commit({ themes: store.themes.filter(t => t !== theme) });
        break;
      default: return { error: 'invalid' };
    }
    return {
      themes: store.themes, preview: find(win?.preview)?.id || '', palette,
      ...(selected && { selected }), prefs: patch ? update(data, patch) : preferences(data),
    };
  }
  return { handle, forWindow, reportPalette, preferences, update, forget: token => windows.delete(token) };
}

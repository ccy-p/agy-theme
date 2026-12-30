import { SCENE_ASSET_RE, SCENE_AUDIO_RE, extractProjectControls, validSceneProperty } from './scene/properties.mjs';
// Local image gallery and referenced video/scene wallpapers. One viewport-sized media element
// is blended through a luminance mask for pane opacity and protected foreground surfaces.
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readSync, mkdirSync, readFileSync, readdirSync, rmdirSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, resolve } from 'node:path';

export const BG_WALLPAPER_MAX_BYTES = 8 * 1024 * 1024;
export const BG_WALLPAPER_MAX_ITEMS = 30;

const BG_WALLPAPER_TYPES = [
  ['image/png', 'png', buf => buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47],
  ['image/jpeg', 'jpg', buf => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff],
  ['image/webp', 'webp', buf => buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP'],
  ['image/gif', 'gif', buf => buf.length > 6 && buf.toString('latin1', 0, 4) === 'GIF8'],
];
const MIME_BY_EXT = Object.assign(Object.create(null), Object.fromEntries(BG_WALLPAPER_TYPES.map(([mime, ext]) => [ext, mime])));
const SCENE_POSTER_RE = /^(?:poster|preview)\.(png|jpg|webp|gif)$/;
const VIDEO_TYPES = new Map([['.mp4', 'video/mp4'], ['.m4v', 'video/mp4'], ['.mov', 'video/quicktime'], ['.webm', 'video/webm']]);

function videoStat(path) {
  try {
    if (realpathSync.native(path) !== resolve(path)) return null;
    const stat = statSync(path);
    return stat.isFile() && stat.size > 0 ? stat : null;
  } catch { return null; }
}

function sceneDirStat(path) {
  try {
    if (typeof path !== 'string' || !isAbsolute(path)) return null;
    const real = realpathSync.native(path);
    if (real !== resolve(path)) return null;
    const stat = statSync(real);
    return stat.isDirectory() ? { path: real, mtimeMs: Math.round(stat.mtimeMs) } : null;
  } catch { return null; }
}

export function createBgWallpaperStore(directory = join(homedir(), '.gemini', 'config', 'agy-theme'), maxBytes = BG_WALLPAPER_MAX_BYTES, resolveSceneSource = () => null) {
  const galleryDir = join(directory, 'bg-wallpapers');
  const indexPath = join(galleryDir, 'index.json');
  const cache = new Map();

  const cleanName = value => String(value || '').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, ' ').trim().slice(0, 64) || 'wallpaper';
  const clampNum = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Math.round(Number(v)))) : fallback);

  function writeIndex(items) {
    mkdirSync(galleryDir, { recursive: true });
    const tmp = `${indexPath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ items }, null, 2) + '\n', 'utf8');
    renameSync(tmp, indexPath);
  }

  function readIndex() {
    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8'));
      const raw = Array.isArray(parsed?.items) ? parsed.items : [];
      return raw.filter(item => {
        if (!item || typeof item.id !== 'string' || !/^wp-[a-z0-9_-]{1,56}$/i.test(item.id)) return false;
        if (item.kind === 'video') {
          // Keep offline references removable and allow their cached posters to render.
          return typeof item.videoPath === 'string' && isAbsolute(item.videoPath)
            && VIDEO_TYPES.has(extname(item.videoPath).toLowerCase());
        }
        if (item.kind === 'scene') return ['webwallgl', 'puppet', 'clip', 'hd', 'preview'].includes(item.sceneMode);
        return Boolean(MIME_BY_EXT[item.ext])
          && Boolean(statSync(join(galleryDir, `${item.id}.${item.ext}`), { throwIfNoEntry: false })?.isFile());
      });
    } catch { return []; }
  }

  function thumbFor(item) {
    const thumbPath = join(galleryDir, `${item.id}.thumb.webp`);
    const tStat = statSync(thumbPath, { throwIfNoEntry: false });
    if (tStat?.isFile() && tStat.size <= 160 * 1024) {
      try { return `data:image/webp;base64,${readFileSync(thumbPath).toString('base64')}`; } catch {}
    }
    if (item.kind === 'video') {
      const posterExt = item.posterExt && MIME_BY_EXT[item.posterExt] ? item.posterExt : '';
      if (posterExt) {
        const posterPath = join(galleryDir, `${item.id}.poster.${posterExt}`);
        const pStat = statSync(posterPath, { throwIfNoEntry: false });
        if (pStat?.isFile() && pStat.size <= 600 * 1024) {
          try { return `data:${MIME_BY_EXT[posterExt]};base64,${readFileSync(posterPath).toString('base64')}`; } catch {}
        }
      }
      return '';
    }
    if (item.kind === 'scene') return sceneThumb(item)?.key || '';
    const filePath = join(galleryDir, `${item.id}.${item.ext}`);
    const fStat = statSync(filePath, { throwIfNoEntry: false });
    if (fStat?.isFile() && fStat.size <= 600 * 1024) {
      try { return `data:${MIME_BY_EXT[item.ext]};base64,${readFileSync(filePath).toString('base64')}`; } catch {}
    }
    return '';
  }

  function resolveSceneControls(item) {
    if (Array.isArray(item.sceneControls) && item.sceneControls.length) return item.sceneControls;
    if (!item.sceneToken) return [];
    const src = resolveSceneSource?.(item.sceneToken);
    return src?.propertyDefs ? extractProjectControls(src.propertyDefs, { ...src.userProps, ...item.selections }, src.localization) : [];
  }

  function list() {
    return readIndex().map(item => {
      const sceneControls = item.kind === 'scene' ? resolveSceneControls(item) : [];
      return {
        id: item.id,
        name: item.name,
        kind: item.kind === 'video' || item.kind === 'scene' ? item.kind : 'image',
        ...(item.kind === 'scene' && { sceneMode:item.sceneMode,
          ...(sceneControls.length && { sceneControls }), hasAudio:Boolean(item.audioFile) }),
        hasPoster: item.kind === 'scene' ? Boolean(item.posterFile) : item.kind !== 'video' || Boolean(MIME_BY_EXT[item.posterExt]),
        size: item.size,
        createdAt: item.createdAt,
        focusX: clampNum(item.focusX, 0, 100, 50),
        focusY: clampNum(item.focusY, 0, 100, 50),
        zoom: clampNum(item.zoom, 100, 300, 100),
        thumb: thumbFor(item),
      };
    });
  }

  function read(id = 'custom') {
    if (!id || id === 'none') return null;
    const items = readIndex();
    const item = id === 'custom' ? items[0] : items.find(entry => entry.id === id);
    if (!item) return null;
    if (item.kind === 'scene') {
      const folder = sceneFolder(item);
      const names = sceneFiles(folder);
      const preview = names.find(name => name.startsWith('preview.'));
      const posterFile = SCENE_POSTER_RE.test(item.posterFile) && names.includes(item.posterFile)
        ? item.posterFile : names.find(name => name.startsWith('poster.')) || preview || '';
      const resolved = sceneDirStat(item.sceneDir) || (item.sceneToken ? sceneDirStat(resolveSceneSource?.(item.sceneToken)?.dirPath) : null);
      const sceneDir = resolved?.path || '';
      const sceneEngine = sceneDir ? 'webwallgl' : '';
      const videoPath = !sceneDir && item.sceneMode === 'clip' && videoStat(join(folder, 'clip.mp4')) ? join(folder, 'clip.mp4') : '';
      const fallbackVideoPath = sceneDir && videoStat(join(folder, 'clip.mp4')) ? join(folder, 'clip.mp4') : '';
      const audioFile = SCENE_AUDIO_RE.test(item.audioFile) && names.includes(item.audioFile) ? item.audioFile : '';
      const sceneFilesToServe = names.filter(name => name === posterFile || name === audioFile);
      const sceneProps = item.selections && typeof item.selections === 'object' ? { ...item.selections } : {};
      const propsSig = createHash('sha256').update(JSON.stringify(sceneProps)).digest('hex').slice(0, 8);
      return {
        id: item.id,
        sceneSourceKey: `${item.id}:scene:${item.revision || 'base'}:${sceneEngine || (videoPath ? 'clip' : 'still')}:${posterFile}:${audioFile}`,
        key: `${item.id}:scene:${item.revision || 'base'}:${sceneEngine || (videoPath ? 'clip' : 'still')}:${posterFile}:${audioFile}:${propsSig}`,
        kind: 'scene',
        name: item.name,
        sceneFolder: folder,
        sceneFiles: sceneFilesToServe,
        sceneDir,
        sceneEngine,
        sceneProps,
        posterFile,
        videoPath,
        fallbackVideoPath,
        audioFile,
        focusX: clampNum(item.focusX, 0, 100, 50),
        focusY: clampNum(item.focusY, 0, 100, 50),
        zoom: clampNum(item.zoom, 100, 300, 100),
      };
    }
    if (item.kind === 'video') {
      const vStat = videoStat(item.videoPath);
      const key = vStat ? `${item.id}:video:${vStat.size}:${Math.round(vStat.mtimeMs)}` : `${item.id}:offline`;
      const hit = cache.get(item.id);
      if (hit?.key === key) {
        return {
          ...hit,
          focusX: clampNum(item.focusX, 0, 100, 50),
          focusY: clampNum(item.focusY, 0, 100, 50),
          zoom: clampNum(item.zoom, 100, 300, 100),
        };
      }
      let dataUrl = '';
      const posterExt = item.posterExt && MIME_BY_EXT[item.posterExt] ? item.posterExt : '';
      if (posterExt) {
        const posterPath = join(galleryDir, `${item.id}.poster.${posterExt}`);
        const pStat = statSync(posterPath, { throwIfNoEntry: false });
        if (pStat?.isFile() && pStat.size <= maxBytes) {
          try { dataUrl = `data:${MIME_BY_EXT[posterExt]};base64,${readFileSync(posterPath).toString('base64')}`; } catch {}
        }
      }
      const entry = {
        id: item.id,
        key,
        kind: 'video',
        name: item.name,
        mime: item.mime || 'video/mp4',
        ext: item.ext || 'mp4',
        videoPath: vStat ? item.videoPath : '',
        dataUrl,
        focusX: clampNum(item.focusX, 0, 100, 50),
        focusY: clampNum(item.focusY, 0, 100, 50),
        zoom: clampNum(item.zoom, 100, 300, 100),
      };
      cache.set(item.id, entry);
      return entry;
    }
    const filePath = join(galleryDir, `${item.id}.${item.ext}`);
    const stat = statSync(filePath, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > maxBytes) return null;
    const key = `${item.id}:image:${stat.size}:${Math.round(stat.mtimeMs)}`;
    const hit = cache.get(item.id);
    if (hit?.key === key) {
      return {
        ...hit,
        focusX: clampNum(item.focusX, 0, 100, 50),
        focusY: clampNum(item.focusY, 0, 100, 50),
        zoom: clampNum(item.zoom, 100, 300, 100),
      };
    }
    try {
      const mime = MIME_BY_EXT[item.ext];
      const entry = {
        id: item.id,
        key,
        kind: 'image',
        name: item.name,
        dataUrl: `data:${mime};base64,${readFileSync(filePath).toString('base64')}`,
        focusX: clampNum(item.focusX, 0, 100, 50),
        focusY: clampNum(item.focusY, 0, 100, 50),
        zoom: clampNum(item.zoom, 100, 300, 100),
      };
      cache.set(item.id, entry);
      return entry;
    } catch { return null; }
  }

  function add(input = {}) {
    if (typeof input.html === 'string') return { error: 'type' };
    const items = readIndex();
    if (items.length >= BG_WALLPAPER_MAX_ITEMS) return { error: 'limit' };
    const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof input.dataUrl === 'string' ? input.dataUrl : '');
    if (!match) return { error: 'type' };
    const type = BG_WALLPAPER_TYPES.find(([mime]) => mime === match[1]);
    const buf = Buffer.from(match[2], 'base64');
    if (!buf.length || buf.length > maxBytes) return { error: 'size' };
    if (!type[2](buf)) return { error: 'type' };
    const id = `wp-${Date.now().toString(36)}-${createHash('sha256').update(String(Math.random()) + Date.now()).digest('hex').slice(0, 6)}`;
    mkdirSync(galleryDir, { recursive: true });
    const target = join(galleryDir, `${id}.${type[1]}`);
    const tmp = `${target}.${process.pid}.tmp`;
    writeFileSync(tmp, buf);
    renameSync(tmp, target);
    if (typeof input.thumb === 'string') {
      const tm = /^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.thumb);
      if (tm) {
        const tBuf = Buffer.from(tm[1], 'base64');
        if (tBuf.length > 12 && tBuf.length <= 160 * 1024 && BG_WALLPAPER_TYPES[2][2](tBuf)) {
          try { writeFileSync(join(galleryDir, `${id}.thumb.webp`), tBuf); } catch {}
        }
      }
    }
    const item = {
      id,
      name: cleanName(input.name || `wallpaper.${type[1]}`),
      kind: 'image',
      ext: type[1],
      size: buf.length,
      createdAt: Date.now(),
      focusX: 50,
      focusY: 50,
      zoom: 100,
    };
    items.unshift(item);
    writeIndex(items);
    return { ok: true, item };
  }

  function updateMeta(id, patch = {}) {
    const items = readIndex();
    const target = items.find(entry => entry.id === id);
    if (!target) return { error: 'not_found' };
    if (patch.focusX !== undefined) target.focusX = clampNum(patch.focusX, 0, 100, target.focusX);
    if (patch.focusY !== undefined) target.focusY = clampNum(patch.focusY, 0, 100, target.focusY);
    if (patch.zoom !== undefined) target.zoom = clampNum(patch.zoom, 100, 300, target.zoom);
    writeIndex(items);
    return { ok: true, item: target };
  }

  function addVideo(input = {}) {
    const items = readIndex();
    const videoPath = typeof input.videoPath === 'string' ? input.videoPath : '';
    const suffix = extname(videoPath).toLowerCase();
    if (!isAbsolute(videoPath) || !VIDEO_TYPES.has(suffix)) return { error: 'type' };
    const vStat = videoStat(videoPath);
    if (!vStat?.isFile() || vStat.size <= 0) return { error: 'not_found' };
    // Reuse existing entry if this exact videoPath was already imported.
    const existing = items.find(entry => entry.kind === 'video' && entry.videoPath === videoPath);
    if (existing) {
      const next = [existing, ...items.filter(entry => entry.id !== existing.id)];
      writeIndex(next);
      return { ok: true, item: existing };
    }
    if (items.length >= BG_WALLPAPER_MAX_ITEMS) return { error: 'limit' };
    const id = `wp-${Date.now().toString(36)}-${createHash('sha256').update(String(Math.random()) + Date.now()).digest('hex').slice(0, 6)}`;
    mkdirSync(galleryDir, { recursive: true });
    let posterExt = '';
    if (typeof input.posterDataUrl === 'string') {
      const pm = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.posterDataUrl);
      if (pm) {
        const pType = BG_WALLPAPER_TYPES.find(([mime]) => mime === pm[1]);
        const pBuf = Buffer.from(pm[2], 'base64');
        if (pType && pBuf.length > 0 && pBuf.length <= maxBytes && pType[2](pBuf)) {
          try {
            writeFileSync(join(galleryDir, `${id}.poster.${pType[1]}`), pBuf);
            posterExt = pType[1];
          } catch {}
        }
      }
    }
    if (typeof input.thumb === 'string') {
      const tm = /^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.thumb);
      if (tm) {
        const tBuf = Buffer.from(tm[1], 'base64');
        if (tBuf.length > 12 && tBuf.length <= 160 * 1024 && BG_WALLPAPER_TYPES[2][2](tBuf)) {
          try { writeFileSync(join(galleryDir, `${id}.thumb.webp`), tBuf); } catch {}
        }
      }
    }
    const ext = suffix.slice(1);
    const item = {
      id,
      name: cleanName(input.name || `wallpaper.${ext}`),
      kind: 'video',
      ext,
      mime: VIDEO_TYPES.get(suffix),
      size: vStat.size,
      videoPath,
      posterExt,
      createdAt: Date.now(),
      focusX: 50,
      focusY: 50,
      zoom: 100,
    };
    items.unshift(item);
    writeIndex(items);
    return { ok: true, item };
  }

  function sceneFolder(item) {
    const root = join(galleryDir, item.id);
    return /^rev-[a-f0-9]{16}$/.test(item.revision) ? join(root, item.revision) : root;
  }

  function sceneFiles(folder) {
    try {
      if (realpathSync.native(folder) !== resolve(folder)) return [];
      return readdirSync(folder, { withFileTypes:true })
        .filter(file => file.isFile() && SCENE_ASSET_RE.test(file.name)).map(file => file.name);
    } catch { return []; }
  }

  function removeSceneFolder(folder, includeRevisions = false) {
    try {
      if (realpathSync.native(folder) !== resolve(folder)) return;
      for (const file of readdirSync(folder, { withFileTypes:true })) {
        const target = join(folder, file.name);
        if (file.isFile() && (SCENE_ASSET_RE.test(file.name) || file.name === 'clip.mp4')) {
          try { unlinkSync(target); } catch {}
        } else if (includeRevisions && file.isDirectory() && /^rev-[a-f0-9]{16}$/.test(file.name)) {
          removeSceneFolder(target);
        }
      }
      rmdirSync(folder);
    } catch {}
  }

  function sceneToken(id) {
    return readIndex().find(item => item.kind === 'scene' && item.id === id)?.sceneToken;
  }

  async function addScene(source, change) {
    const items = readIndex();
    if (change) {
      const existing = items.find(item => item.kind === 'scene' && item.id === change.id);
      if (!existing) return { error: 'not_found' };
      const baseControls = Array.isArray(existing.sceneControls) && existing.sceneControls.length
        ? existing.sceneControls
        : (source?.propertyDefs ? extractProjectControls(source.propertyDefs, { ...source.userProps, ...existing.selections }, source.localization) : resolveSceneControls(existing));
      const control = baseControls.find(c => c.name === change.name);
      if (!validSceneProperty(control, change.value)) return { error: 'scene_property' };
      const nextControls = baseControls.map(c => c.name === change.name ? { ...c, value: change.value } : c);
      const nextItem = {
        ...existing,
        sceneControls: nextControls,
        selections: { ...(existing.selections || {}), [change.name]: change.value },
      };
      writeIndex(items.map(entry => entry.id === existing.id ? nextItem : entry));
      return { ok: true, item: nextItem };
    }
    const dirInfo = sceneDirStat(source?.dirPath);
    if (!dirInfo) return { error: 'scene_failed' };
    const fingerprint = createHash('sha256').update(JSON.stringify(
      [source.token, source.size, source.mtimeMs])).digest('hex');
    const schemaHash = createHash('sha256').update(JSON.stringify(source.propertyDefs || {})).digest('hex');
    const existing = items.find(item => item.kind === 'scene'
      && (item.sceneToken === source.token || item.sceneDir === dirInfo.path));
    if (!existing && items.length >= BG_WALLPAPER_MAX_ITEMS) return { error: 'limit' };
    const controls = extractProjectControls(source.propertyDefs, { ...source.userProps, ...existing?.selections }, source.localization);
    if (existing) {
      const nextItem = {
        ...existing,
        name: cleanName(source.title),
        sceneMode: 'webwallgl',
        sceneDir: dirInfo.path,
        sceneToken: source.token,
        sceneControls: controls,
        fingerprint,
        schemaHash,
        size: source.size,
      };
      writeIndex([nextItem, ...items.filter(entry => entry.id !== existing.id)]);
      return { ok: true, item: nextItem };
    }
    const id = `wp-${Date.now().toString(36)}-${fingerprint.slice(0, 10)}`;
    const root = join(galleryDir, id);
    mkdirSync(root, { recursive: true });
    let posterFile = '';
    if (typeof source.preview === 'string') {
      const pm = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(source.preview);
      if (pm) {
        const pType = BG_WALLPAPER_TYPES.find(([mime]) => mime === pm[1]);
        const pBuf = Buffer.from(pm[2], 'base64');
        if (pType && pBuf.length > 0 && pBuf.length <= maxBytes && pType[2](pBuf)) {
          posterFile = `poster.${pType[1]}`;
          writeFileSync(join(root, posterFile), pBuf);
        }
      }
    }
    const item = {
      id,
      name: cleanName(source.title),
      kind: 'scene',
      createdAt: Date.now(),
      focusX: 50,
      focusY: 50,
      zoom: 100,
      sceneMode: 'webwallgl',
      sceneDir: dirInfo.path,
      sceneToken: source.token,
      posterFile,
      audioFile: '',
      sceneControls: controls,
      selections: {},
      sceneFormat: 3,
      fingerprint,
      schemaHash,
      size: source.size,
    };
    writeIndex([item, ...items]);
    return { ok: true, item };
  }

  function remove(id) {
    const items = readIndex();
    const deleteAssets = item => {
      if (item.kind === 'scene') {
        removeSceneFolder(join(galleryDir, item.id), true);
      } else if (item.kind === 'video') {
        if (MIME_BY_EXT[item.posterExt]) { try { unlinkSync(join(galleryDir, `${item.id}.poster.${item.posterExt}`)); } catch {} }
      } else {
        try { unlinkSync(join(galleryDir, `${item.id}.${item.ext}`)); } catch {}
      }
      try { unlinkSync(join(galleryDir, `${item.id}.thumb.webp`)); } catch {}
    };
    if (!id) {
      for (const item of items) deleteAssets(item);
      cache.clear();
      if (items.length) writeIndex([]);
      return { ok: true, items: [] };
    }
    const target = items.find(entry => entry.id === id);
    if (!target) return { ok: true, items: list() };
    deleteAssets(target);
    cache.delete(target.id);
    const next = items.filter(entry => entry.id !== id);
    writeIndex(next);
    return { ok: true, items: list() };
  }

  function sceneThumb(item) {
    const folder = sceneFolder(item);
    const names = sceneFiles(folder);
    const preferPreview = item.sceneMode === 'preview' || item.sceneMode === 'clip' || !item.posterFile;
    const previews = names.filter(name => name.startsWith('preview.'));
    const posters = [item.posterFile, ...names.filter(name => name.startsWith('poster.'))];
    const options = preferPreview ? [...previews, ...posters] : [...posters, ...previews];
    for (const name of new Set(options)) {
      if (!SCENE_POSTER_RE.test(name) || !names.includes(name)) continue;
      const path = join(folder,name);
      const stat = videoStat(path);
      if (!stat || stat.size > 64 * 1024 * 1024) continue;
      const key = `scene-thumb:${item.id}:${item.revision || 'base'}:${name}:${stat.size}:${stat.mtimeMs}`;
      return { key,path,stat,mime:MIME_BY_EXT[extname(name).slice(1)] };
    }
    return null;
  }

  function readSceneThumbnail(id,key,offset = 0) {
    const item = readIndex().find(entry => entry.id === id && entry.kind === 'scene');
    const thumb = item && sceneThumb(item);
    if (!thumb || key !== thumb.key || !Number.isSafeInteger(offset) || offset < 0 || offset >= thumb.stat.size) {
      return { error:'not_found' };
    }
    let fd;
    try {
      fd = openSync(thumb.path,'r');
      const stat = fstatSync(fd);
      if (stat.ino !== thumb.stat.ino || stat.dev !== thumb.stat.dev || stat.size !== thumb.stat.size
          || stat.mtimeMs !== thumb.stat.mtimeMs || realpathSync.native(thumb.path) !== thumb.path) return { error:'not_found' };
      const part = Buffer.allocUnsafe(Math.min(1024 * 1024,stat.size-offset));
      let pos = 0;
      while (pos < part.length) {
        const length = readSync(fd,part,pos,part.length-pos,offset+pos);
        if (!length) return { error:'not_found' };
        pos += length;
      }
      return { mime:thumb.mime, bytes:part.toString('base64'), next:offset+pos < stat.size ? offset+pos : null };
    } catch { return { error:'not_found' }; }
    finally { if (fd !== undefined) closeSync(fd); }
  }

  function thumbnail(id) {
    const item = readIndex().find(entry => entry.id === id);
    return item ? thumbFor(item) : '';
  }
  return { list, read, add, addVideo, addScene, sceneToken, updateMeta, remove, thumbnail, readSceneThumbnail };
}

export function buildBgWallpaperView(prefs = {}, wallpaperKey = '') {
  if (prefs.bgWallpaperEnabled !== true || !wallpaperKey) return null;
  const clamp = (v, min, max, fb) => (Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Math.round(Number(v)))) : fb);
  const fitModes = ['cover', 'contain', 'fill', 'none', 'tile'];
  const filters = ['none', 'grayscale', 'sepia', 'warm', 'cool', 'vivid', 'soft', 'contrast', 'invert'];
  return {
    wallpaperKey: String(wallpaperKey),
    themeMode: 'auto',
    innerOpacity: clamp(prefs.bgInnerOpacity, 0, 100, 20),
    outerOpacity: clamp(prefs.bgOuterOpacity, 0, 100, 35),
    blur: clamp(prefs.bgInnerBlur ?? prefs.bgBlur, 0, 24, 0),
    innerBlur: clamp(prefs.bgInnerBlur ?? prefs.bgBlur, 0, 24, 0),
    outerBlur: clamp(prefs.bgOuterBlur ?? prefs.bgBlur, 0, 24, 0),
    outerGlass: ['off', 'tint', 'frost', 'acrylic', 'liquid'].includes(prefs.bgOuterGlass) ? prefs.bgOuterGlass : 'off',
    sidePanelCap: clamp(prefs.sidebarWallpaperCap, 0, 100, 35),
    focusX: clamp(prefs.bgFocusX, 0, 100, 50),
    focusY: clamp(prefs.bgFocusY, 0, 100, 50),
    zoom: clamp(prefs.bgImageZoom, 100, 300, 100),
    fitMode: fitModes.includes(prefs.bgFitMode) ? prefs.bgFitMode : 'cover',
    flipX: prefs.bgFlipX === true,
    flipY: prefs.bgFlipY === true,
    filterPreset: filters.includes(prefs.bgFilterPreset) ? prefs.bgFilterPreset : 'none',
    colorOptions: prefs.bgColorOptions === true,
    brightness: clamp(prefs.bgBrightness, 20, 200, 100),
    contrast: clamp(prefs.bgContrast, 20, 200, 100),
    saturate: clamp(prefs.bgSaturate, 0, 200, 100),
    hue: clamp(prefs.bgHue, -180, 180, 0),
    muted: prefs.bgVideoMuted !== false,
    volume: clamp(prefs.bgVideoVolume, 0, 100, 50),
    playbackRate: clamp(prefs.bgPlaybackRate, 25, 200, 100),
    sceneFps: prefs.bgSceneFps === 60 ? 60 : 30,
    sceneScale: [75, 100, 150, 200].includes(prefs.bgSceneScale) ? prefs.bgSceneScale : 200,
    scenePost: prefs.bgScenePost === 'off' ? 'off' : (prefs.bgScenePost === 'medium' || prefs.bgScenePost === 'low') ? 'medium' : 'high',
    sceneParticles: ['off', 'low', 'medium', 'high'].includes(prefs.bgSceneParticles) ? prefs.bgSceneParticles : 'high',
    sceneAa: prefs.bgSceneAa === 'fxaa' ? 'fxaa' : 'off',
  };
}

export function bgWallpaperSignature(view) {
  return JSON.stringify(view || null);
}

const underlayView = ':is([data-testid="conversation-view"]:is([data-agy-theme-dual-bubble="glass"],[data-agy-theme-dual-bubble="solid"],[data-agy-theme-dual-bubble="translucent"],[data-agy-theme-dual-bubble="outline"],:has([data-agy-theme-composer-surface])), [data-agy-theme-welcome-stage="true"])';

export const BG_WALLPAPER_CSS = `
#agy-theme-bg-wallpaper {
  position: fixed;
  inset: 0;
  z-index: 2147483640;
  pointer-events: none;
  overflow: hidden;
}
#agy-theme-bg-wallpaper:not([data-agy-theme-active="true"]),
body:not(:has([data-testid="conversation-view"], [data-agy-theme-welcome-stage="true"])) > #agy-theme-bg-wallpaper {
  display: none !important;
}
/* The host puts both side panes at 10 and the overview at 30 or 50.
   Blend over the panes, then paint native scrolling content above the mask. */
body:has(${underlayView}) > #agy-theme-bg-wallpaper[data-agy-theme-active="true"],
body > #agy-theme-bg-wallpaper[data-agy-theme-active="true"]:has(> [data-agy-theme-chrome-layer]) {
  z-index: 20;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) .agy-sheet:has(${underlayView}) {
  z-index: auto !important;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) ${underlayView} {
  z-index: 21 !important;
  background-color: transparent !important;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) [data-agy-theme-welcome-stage="true"] {
  position: relative;
  z-index: 21 !important;
  background-color: transparent !important;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) [data-agy-theme-welcome-backing="true"] {
  background-color: transparent !important;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) [data-agy-theme-welcome-stage="true"] :is(h1, h2, h3):not([data-testid="agent-input-box"] *, [role="menu"] *, [role="dialog"] *, dialog *, [popover] *) {
  text-shadow: 0 1px 10px rgba(255,255,255,0.72), 0 1px 2px rgba(255,255,255,0.85);
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]):is(.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]) [data-agy-theme-welcome-stage="true"] :is(h1, h2, h3):not([data-testid="agent-input-box"] *, [role="menu"] *, [role="dialog"] *, dialog *, [popover] *) {
  text-shadow: 0 2px 14px rgba(0,0,0,0.52), 0 1px 3px rgba(0,0,0,0.68);
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) [data-agy-theme-welcome-stage="true"] [data-agy-theme-welcome-chip="true"] {
  background-color: rgba(255,255,255,0.72) !important;
  color: var(--foreground, #1d2233) !important;
  border-radius: 10px;
  box-shadow: inset 0 0 0 1px rgba(30,42,68,0.14), 0 2px 10px rgba(15,23,42,0.08);
  backdrop-filter: blur(10px) saturate(135%);
  -webkit-backdrop-filter: blur(10px) saturate(135%);
  transition: background-color 0.14s ease;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) [data-agy-theme-welcome-stage="true"] [data-agy-theme-welcome-chip="true"]:hover {
  background-color: rgba(255,255,255,0.86) !important;
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]):is(.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]) [data-agy-theme-welcome-stage="true"] [data-agy-theme-welcome-chip="true"] {
  background-color: rgba(14,17,26,0.64) !important;
  color: var(--foreground, #f2f4fa) !important;
  border-radius: 10px;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16), 0 2px 12px rgba(0,0,0,0.24);
  backdrop-filter: blur(10px) saturate(135%) brightness(0.84);
  -webkit-backdrop-filter: blur(10px) saturate(135%) brightness(0.84);
}
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]):is(.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]) [data-agy-theme-welcome-stage="true"] [data-agy-theme-welcome-chip="true"]:hover {
  background-color: rgba(18,22,34,0.78) !important;
}
/* The browser hole clips the main card, trapping conversation-view below
   the wallpaper. Keep the native browser's own clip and hit region intact. */
body[data-has-browser-hole="true"]:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) .agy-sheet[data-sheet-inset]
  [data-main-content-body]:has(${underlayView}) {
  clip-path: none !important;
  box-shadow: none !important;
}
/* A fixed pool creates its own stacking context. Raise it only for a live
   stop control, above the side pane but below menus. Preserve host handlers. */
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) > [data-testid="builtin-browser-webview-pool"]:has(
  [data-testid="builtin-browser-overlay-host"]:not([inert]) [data-testid="webview-agent-cursor-stop-container"][data-visible="true"]
) {
  z-index: 22;
}
/* The titlebar sits above the wallpaper. Clear just the two shell fills,
   leaving the actual window controls, hover states and drag regions alone. */
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]):has(${underlayView})
  :is([data-testid="window-controls-reserve"], .relative.flex:has(~ [data-testid="window-controls-reserve"])) {
  background-color: transparent !important;
}
/* Remove only the host's bottom fade next to the message viewport. */
body:has(> #agy-theme-bg-wallpaper[data-agy-theme-active="true"]) ${underlayView}
  .relative:has([data-testid="autoscroll-viewport"]) > .absolute.bottom-0.pointer-events-none[style*="linear-gradient(to top"] {
  background-image: none !important;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  will-change: opacity;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-stage {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-slot {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
  will-change: opacity;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-img,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-video,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-scene,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-tile {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
  will-change: transform, filter;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-scene canvas {
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-video,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-scene,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-tile {
  display: none;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-tile {
  background-repeat: repeat;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-outer-glass,
#agy-theme-bg-wallpaper .agy-theme-bg-wp-inner-blur {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
  display: none;
}
#agy-theme-bg-wallpaper .agy-theme-bg-wp-rim {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 4;
  pointer-events: none;
  display: none;
}
`;

export function createBgWallpaperRuntime(css, onPaletteMediaChanged, checkSurfaceActive = null) {
  const welcomeStageSelector = '[data-agy-theme-welcome-stage="true"]';
  const inUnderlayView = el => {
    if (readClosest(el, welcomeStageSelector)) return true;
    const view = readClosest(el, chatAnchorSelector);
    return view && (['glass','solid','translucent','outline'].includes(view.dataset.agyThemeDualBubble) || readQuery(view, '[data-agy-theme-composer-surface]'));
  };
  let currentView = null;
  let currentSig = '';
  let targetSpec = null;
  let targetMetaSig = '';
  let activeSlot = null;
  let pendingSlot = null;
  let playbackPaused = false;
  let surfaceHidden = false;
  let surfaceGrace = false;
  let pendingMediaReplay = false;
  let appliedSig = '';
  let appliedMetaSig = '';
  let surfaceCheckRaf = 0;
  let surfaceHideTimer = 0;
  let revealTimer = 0;
  let revealRaf1 = 0;
  let revealRaf2 = 0;
  let mediaWakeRaf = 0;
  let visibilityBound = false;
  let rootEl = null;
  let layer = null;
  let stage = null;
  let outerGlassEl = null;
  let innerBlurEl = null;
  let rimSvg = null;
  let rimPath = null;
  let lastPanePath = '';
  let lastPaneBox = null;
  let lastVw = 0;
  let lastVh = 0;
  let maskParts = null;
  let baseStyleEl = null;
  let themeObserver = null;
  let themeChecks = [];
  let domObserver = null;
  let observedBody = null;
  const inputBoxSelector = '[data-testid="agent-input-box"]';
  let clipReads;
  const chatAnchorSelector = '[data-testid="conversation-view"]';
  const mediaAnchorSelector = '[data-media-drop-scope]';
  const fallbackAnchorSelector = 'main, ' + inputBoxSelector;
  const launchPanelSelector = '[data-agy-launch-panel]';
  let resizeObserver = null;
  let observedNodes = new Set();
  let resizeBound = false;
  let rafId = 0;

  // Clean up any leftover attributes/styles from an older runtime version.
  const clearLegacyArtifacts = () => {
    document.getElementById('agy-theme-bg-wallpaper-override-style')?.remove();
    for (const el of document.querySelectorAll('[data-agy-theme-bg]')) {
      el.removeAttribute('data-agy-theme-bg');
      el.style.removeProperty('--agy-theme-bg-orig');
    }
  };

  const isDarkTheme = () => {
    if (currentView?.themeMode === 'dark') return true;
    if (currentView?.themeMode === 'light') return false;
    try {
      // The desktop shell can mark body while html only has scrollbar classes.
      for (const el of [document.body, document.documentElement]) {
        if (!el) continue;
        if (el.matches('.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]')) return true;
        if (el.matches('.light, .light-theme, .theme-light, .vscode-light, [data-theme="light"]')) return false;
      }
      const bg = getComputedStyle(document.body || document.documentElement).backgroundColor || '';
      const m = bg.match(/[\d.]+/g);
      if (m && m.length >= 3 && (m.length < 4 || Number(m[3]) >= 0.5)) {
        const lum = (0.2126 * Number(m[0]) + 0.7152 * Number(m[1]) + 0.0722 * Number(m[2])) / 255;
        return lum < 0.5;
      }
    } catch {}
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  };

  const syncBlendMode = () => {
    if (!rootEl || !currentView) return;
    const mode = isDarkTheme() ? 'screen' : 'multiply';
    if (rootEl.style.mixBlendMode !== mode) rootEl.style.mixBlendMode = mode;
  };

  const readRect = el => {
    let rect = clipReads.rects.get(el);
    if (!rect) {
      rect = el.getBoundingClientRect();
      clipReads.rects.set(el, rect);
    }
    return rect;
  };
  const readStyle = el => {
    let style = clipReads.styles.get(el);
    if (!style) {
      style = getComputedStyle(el);
      clipReads.styles.set(el, style);
    }
    return style;
  };
  const readSelector = (cache, el, selector, method) => {
    let selectors = cache.get(el);
    if (!selectors) {
      selectors = new Map();
      cache.set(el, selectors);
    }
    if (!selectors.has(selector)) selectors.set(selector, el[method](selector));
    return selectors.get(selector);
  };
  const readClosest = (el, selector) => readSelector(clipReads.closest, el, selector, 'closest');
  const readQuery = (el, selector) => readSelector(clipReads.queries, el, selector, 'querySelector');

  const isActivePaneAnchor = el => {
    if (!el?.isConnected) return false;
    if (el.closest('[data-pane-unfocused], [data-side-panel-composer], [hidden], [aria-hidden="true"]')) return false;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) return false;
    const r = clipReads ? readRect(el) : el.getBoundingClientRect();
    return r.width >= 160 && r.height >= 120;
  };

  // A generic main or drop target may wrap both the chat and an auxiliary panel.
  const findChatAnchor = () => {
    const anchors = readCandidates('pane');
    return anchors.find(el => el.matches(chatAnchorSelector) && isActivePaneAnchor(el))
      || anchors.find(el => el.matches(welcomeStageSelector) && isActivePaneAnchor(el))
      || anchors.find(el => el.matches(mediaAnchorSelector) && isActivePaneAnchor(el))
      || anchors.find(el => el.matches(fallbackAnchorSelector) && isActivePaneAnchor(el))
      || anchors.find(el => el.matches(chatAnchorSelector))
      || anchors.find(el => el.matches(welcomeStageSelector));
  };

  const findInnerPane = anchor => {
    const vw = window.innerWidth || 1200;
    if (!anchor) return null;
    let cur = anchor.matches('[data-testid="agent-input-box"]') ? anchor.parentElement : anchor;
    const startNode = cur;
    let bestRounded = null;
    let bestBelowBar = null;
    let bestAny = null;
    let baseRect = null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const rect = readRect(cur);
      // Stop before a shared row adds a sidebar on either side of the chat.
      if (cur !== startNode && rect.width >= vw - 8) break;
      if (baseRect && (rect.left < baseRect.left - 48 || rect.right > baseRect.right + 48)) break;
      if (rect.width >= 160 && rect.height >= 120) {
        baseRect ??= rect;
        bestAny = cur;
        if (rect.top >= 24) bestBelowBar = cur;
        try {
          const rad = parseFloat(readStyle(cur).borderRadius) || 0;
          if (rad >= 4 && !bestRounded) bestRounded = cur;
        } catch {}
      }
      cur = cur.parentElement;
    }
    return bestRounded || bestBelowBar || bestAny;
  };

  const measureInnerBox = pane => {
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const r = readRect(pane);
    // Only the chat pane defines the inner mask. Adjacent panels use the outer opacity.
    const inset = value => {
      const px = Math.round(parseFloat(value) || 0);
      return px > 0 && px <= 24 ? px : 0;
    };
    let left = r.left, top = r.top, right = r.right, bottom = r.bottom, radius = 0;
    try {
      const st = readStyle(pane);
      radius = Math.max(0, Math.min(20, Math.round(parseFloat(st.borderRadius) || 0)));
      if (!radius) {
        left += inset(st.paddingLeft);
        top += inset(st.paddingTop);
        right -= inset(st.paddingRight);
        bottom -= inset(st.paddingBottom);
      }
    } catch {}
    const l = Math.max(0, Math.round(left));
    let t = Math.round(top);
    let ri = Math.min(vw, Math.round(right));
    let b = Math.min(vh, Math.round(bottom));
    if (!radius && pane.firstElementChild) {
      try {
        radius = Math.max(0, Math.min(20, Math.round(parseFloat(readStyle(pane.firstElementChild).borderRadius) || 0)));
      } catch {}
    }

    // Exclude the top titlebar & tab strip from the inner frame.
    if (t < 48) {
      let headerBottom = 0;
      const header = readQuery(pane, 'header, [role="banner"]') || pane.firstElementChild;
      if (header) {
        const hr = readRect(header);
        if (hr.top <= r.top + 8 && hr.height >= 28 && hr.height <= 64) headerBottom = Math.round(hr.bottom);
      }
      if (headerBottom > t && headerBottom <= 104) t = headerBottom;
      else if (t < 28) t = 40;
    }

    // Keep the outermost window margin (~6-8px) in the outer frame when flush against viewport edges.
    if (ri >= vw - 2) ri = vw - 8;
    if (b >= vh - 2) b = vh - 8;

    if (!radius && t >= 24 && l >= 40) radius = 10;
    return { l, t, ri, b, vw, vh, radius };
  };

  const readCornerRadii = (el, fallback = 0) => {
    const clampR = v => Math.max(0, Number.isFinite(v) ? v : 0);
    try {
      const st = readStyle(el);
      const radius = value => {
        const n = parseFloat(value);
        if (!value?.includes('%')) return clampR(n);
        const rect = readRect(el);
        return clampR(Math.min(rect.width, rect.height) * n / 100);
      };
      const tl = radius(st.borderTopLeftRadius);
      const tr = radius(st.borderTopRightRadius);
      const br = radius(st.borderBottomRightRadius);
      const bl = radius(st.borderBottomLeftRadius);
      if (tl || tr || br || bl) return { tl, tr, br, bl };
    } catch {}
    const r = clampR(fallback);
    return { tl: r, tr: r, br: r, bl: r };
  };

  const roundedRectPath = (l, t, ri, b, radOrObj) => {
    const w = ri - l;
    const h = b - t;
    if (w <= 0 || h <= 0) return '';
    const raw = (radOrObj && typeof radOrObj === 'object')
      ? radOrObj
      : { tl: radOrObj || 0, tr: radOrObj || 0, br: radOrObj || 0, bl: radOrObj || 0 };
    // CSS scales all corners together when adjacent radii would overlap.
    const radii = [raw.tl, raw.tr, raw.br, raw.bl].map(n => Math.max(0, Number(n) || 0));
    const [a, c, d, e] = radii;
    const scale = Math.min(1, w / (a + c), w / (d + e), h / (a + e), h / (c + d));
    const [tl, tr, br, bl] = radii.map(n => n * scale);
    const f = n => Number(n.toFixed(2));
    return `M ${f(l + tl)} ${f(t)}`
      + ` H ${f(ri - tr)}`
      + (tr > 0 ? ` A ${f(tr)} ${f(tr)} 0 0 1 ${f(ri)} ${f(t + tr)}` : '')
      + ` V ${f(b - br)}`
      + (br > 0 ? ` A ${f(br)} ${f(br)} 0 0 1 ${f(ri - br)} ${f(b)}` : '')
      + ` H ${f(l + bl)}`
      + (bl > 0 ? ` A ${f(bl)} ${f(bl)} 0 0 1 ${f(l)} ${f(b - bl)}` : '')
      + ` V ${f(t + tl)}`
      + (tl > 0 ? ` A ${f(tl)} ${f(tl)} 0 0 1 ${f(l + tl)} ${f(t)}` : '')
      + ' Z';
  };

  const measureLaunchPanelCutout = () => {
    const host = readCandidates('pane').find(el => el.matches(launchPanelSelector));
    if (!host || host.style.display === 'none') return null;
    const card = host.shadowRoot?.querySelector('.lp') || host;
    if (card.classList?.contains('bare')) return null;
    const cr = readRect(card);
    if (cr.width < 80 || cr.height < 60) return null;
    const rad = readCornerRadii(card);
    const l = Math.round(cr.left);
    const t = Math.round(cr.top);
    const ri = Math.round(cr.right);
    const b = Math.round(cr.bottom);
    return { card, rect: { l, t, ri, b, rad } };
  };

  const measureImageCutouts = (vw, vh) => {
    const rects = [];
    const imgs = readCandidates('image');
    for (const img of imgs) {
      if (readClosest(img, '#agy-theme-bg-wallpaper, [data-agy-input-pet], [data-agy-launch-panel], [data-agy-capsule], [data-agy-capsule-subagent]')) continue;
      const overlay = readClosest(img, overlaySelector);
      if (overlay && isClosingOverlay(overlay)) continue;
      // The chat is already above the mask, including all inline images.
      if (inUnderlayView(img)) continue;
      if (img.complete && img.naturalWidth === 0) continue;
      const r = readRect(img);
      if (r.width < 28 || r.height < 28 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
      try {
        const st = readStyle(img);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        if (parseFloat(st.opacity) <= 0.05 && !(typeof img.getAnimations === 'function' && img.getAnimations().length > 0)) continue;
      } catch {}
      const rad = readCornerRadii(img, 0);
      const inset = 0.5;
      const clipped = clipRectToScrollAncestors({
        l: r.left + inset,
        t: r.top + inset,
        ri: r.right - inset,
        b: r.bottom - inset,
        rad,
      }, img, vw, vh);
      if (clipped) rects.push(clipped);
    }
    return rects;
  };

  const hasVisibleSurface = st => {
    if (st.backgroundImage && st.backgroundImage !== 'none') return true;
    const bg = st.backgroundColor || '';
    if (!bg || bg === 'transparent') return false;
    const alpha = bg.match(/(?:\/|^rgba?\([^,]+,[^,]+,[^,]+,)\s*([\d.]+)(%)?\s*\)$/i);
    return !alpha || Number(alpha[1]) > (alpha[2] ? 8 : 0.08);
  };

  // Only the positioned overview hosts are overlays. The outer host also contains the chat.
  const overviewHost = '[data-testid="overview-panel-host-overlay"], [data-testid="overview-panel-host-sibling"], [data-testid="overview-panel-host-gutter"]';
  const menuPopup = '[role="menu"], [data-radix-menu-content], [data-testid="context-menu-popup"], [data-testid="context-menu-submenu-popup"]';
  const overlayCard = overviewHost + ', ' + menuPopup + ', [role="listbox"], [role="dialog"], [role="alertdialog"], [role="tooltip"], dialog[open], [aria-modal="true"], [popover]';
  const overlaySelector = overlayCard + ', [data-radix-popper-content-wrapper], [data-floating-ui-portal], [data-base-ui-portal], [data-floating-ui-focusable]';
  const browserSelector = '[data-testid="builtin-browser-pane"], [data-testid="remote-stream-browser-content"], webview, video';
  const candidateSelectors = new Map([
    ['overlay', overlaySelector],
    ['image', 'img'],
    ['browser', browserSelector],
    ['pane', [chatAnchorSelector, welcomeStageSelector, mediaAnchorSelector, fallbackAnchorSelector, launchPanelSelector].join(', ')],
    ['input', inputBoxSelector],
    ['sidepanel', 'iframe'],
  ]);
  const candidateSelector = [...candidateSelectors.values()].join(', ');
  const candidateAttributes = new Set([
    'data-testid', 'data-media-drop-scope', 'data-agy-launch-panel', 'data-agy-theme-welcome-stage',
    'data-pane-unfocused',
    'role', 'open', 'popover', 'aria-modal', 'data-radix-menu-content',
    'data-radix-popper-content-wrapper', 'data-floating-ui-portal',
    'data-base-ui-portal', 'data-floating-ui-focusable',
  ]);
  const candidatesByKind = new Map();
  const readCandidates = kind => {
    if (domObserver && candidatesByKind.has(kind)) {
      const cached = candidatesByKind.get(kind);
      const intact = cached.every(n => n.isConnected);
      if (intact && (kind !== 'pane' || cached.some(el => (el.matches(chatAnchorSelector) || el.matches(welcomeStageSelector)) && isActivePaneAnchor(el)))) {
        return cached;
      }
      candidatesByKind.delete(kind);
    }
    const nodes = [...document.querySelectorAll(candidateSelectors.get(kind))];
    if (domObserver) candidatesByKind.set(kind, nodes);
    return nodes;
  };

  const invalidateCandidates = mutation => {
    const { target, attributeName } = mutation;
    if (mutation.type === 'attributes') {
      if (!candidateAttributes.has(attributeName)) return false;
      let affected = false;
      for (const [kind, nodes] of candidatesByKind) {
        // Even if both values match the pane union, anchor priority can change.
        const isCandidate = target.matches(candidateSelectors.get(kind));
        const wasCandidate = nodes.includes(target);
        if (isCandidate || wasCandidate) affected = true;
        if (isCandidate !== wasCandidate || (kind === 'pane' && isCandidate)) {
          candidatesByKind.delete(kind);
        }
      }
      return affected;
    }
    if (!candidatesByKind.size) return false;
    const added = [];
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches(candidateSelector)) added.push(node);
      if (node.childElementCount) {
        for (const child of node.querySelectorAll(candidateSelector)) added.push(child);
      }
    }
    let changed = false;
    for (const [kind, nodes] of candidatesByKind) {
      const selector = candidateSelectors.get(kind);
      const removed = [...mutation.removedNodes].some(node =>
        node.nodeType === 1 && nodes.some(candidate => node.contains(candidate)));
      if (removed || added.some(node => node.matches(selector))) {
        candidatesByKind.delete(kind);
        changed = true;
      }
    }
    return changed;
  };
  const isClosingOverlay = el => {
    // A portal and its menu can stay mounted and measurable throughout exit.
    if (readClosest(el, '[hidden], [data-state="closed"], [data-closed], [data-ending-style]')) return true;
    // A submenu can take focus and pointer input while its parent is still painted.
    // Open markers override only these interaction hints, never an actual exit or fade.
    const menu = readClosest(el, menuPopup + ', [role="listbox"]');
    if (readClosest(el, '[aria-hidden="true"]') || (menu && readStyle(menu).pointerEvents === 'none')) {
      const stillOpen = menu?.matches(menuPopup) && (
        menu.matches('[data-open], [data-state="open"]') ||
        readQuery(menu, ':is([role="menuitem"], [aria-haspopup="menu"]):is([aria-expanded="true"], [data-popup-open], [data-state="open"])')
      );
      if (!stillOpen) return true;
    }
    // ResizeObserver misses transforms. Track the popup and its positioner until
    // their finite entrance motion settles, including the first zero-opacity frame.
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const transparent = Number(readStyle(node).opacity) <= 0.05;
      for (const animation of node.getAnimations?.() || []) {
        if (animation.playState !== 'running' || animation.playbackRate === 0 || animation.effect?.target !== node) continue;
        const effect = animation.effect;
        const { direction, iterations } = effect.getTiming();
        if (!Number.isFinite(iterations)) continue;
        const reverse = (animation.playbackRate < 0) !== direction.endsWith('reverse');
        const frames = effect.getKeyframes();
        const end = reverse ? frames[0] : frames[frames.length - 1];
        // CSS-only exits can start while the computed opacity is still nearly 1.
        if (iterations === 1 && end?.computedOffset === (reverse ? 0 : 1) && Number(end.opacity) <= 0.05) return true;
        if (frames.some(f => f.transform != null || f.translate != null || f.scale != null ||
          (transparent && f.opacity != null))) scheduleClipUpdate();
      }
      if (transparent) return true;
    }
    return false;
  };

  // Electron's live WebContentsView sits behind a transparent renderer surface.
  // Exclude the wallpaper, not the native page. The toolbar and snapshot stay
  // protected by the same panel bounds while the agent swaps rendering modes.
  const measureBrowserCutouts = (vw, vh) => {
    const rects = [];
    const panes = readCandidates('browser');
    for (const el of panes) {
      if (readClosest(el, '#agy-theme-bg-wallpaper, [data-agy-input-pet], [data-agy-launch-panel], [data-agy-capsule], [data-agy-capsule-subagent]')) continue;
      if (el.tagName === 'VIDEO' && inUnderlayView(el)) continue;
      const r = readRect(el);
      if (r.width <= 1 || r.height <= 1 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
      const style = readStyle(el);
      if (style.visibility !== 'visible' || Number(style.opacity) <= 0.05) continue;
      const clipped = clipRectToScrollAncestors({
        l: r.left, t: r.top, ri: r.right, b: r.bottom, rad: readCornerRadii(el),
      }, el, vw, vh);
      if (clipped) rects.push(clipped);
    }
    return rects;
  };

  const measureOverlayCutouts = (vw, vh) => {
    const rects = [];
    const seen = new Set();
    const candidates = readCandidates('overlay');
    const pushTarget = (el, depth = 0) => {
      if (!el || seen.has(el) || depth > 5) return;
      if (readClosest(el, '#agy-theme-bg-wallpaper, [data-agy-input-pet], [data-agy-launch-panel], [data-agy-capsule], [data-agy-capsule-subagent]')) return;
      seen.add(el);
      if (isClosingOverlay(el)) return;
      // A painted positioning wrapper must not leave a second hole behind its card.
      // An overview card can itself contain a menu, even when that menu is closed.
      if (!el.matches(overlayCard) && !readClosest(el, overviewHost) && readQuery(el, overlayCard)) return;
      const st = readStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return;
      const r = readRect(el);
      // Portals may have zero area or cover the viewport. Only cut their painted cards.
      if (!hasVisibleSurface(st) || (r.width >= vw - 8 && r.height >= vh - 8)) {
        if (el.matches(overviewHost)) {
          // Stacked cards can sit several scroll wrappers deep. Keep the gaps transparent.
          for (const card of el.querySelectorAll('.bg-card, [data-testid="overview-panel-overview-card"]')) {
            pushTarget(card, depth + 1);
          }
          return;
        }
        for (const child of el.children) pushTarget(child, depth + 1);
        return;
      }
      if (r.width < 12 || r.height < 10 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return;
      const rad = readCornerRadii(el);
      const inset = 0.5;
      const clipped = clipRectToScrollAncestors({
        l: r.left + inset,
        t: r.top + inset,
        ri: r.right - inset,
        b: r.bottom - inset,
        rad,
      }, el, vw, vh);
      if (clipped) rects.push(clipped);
    };
    for (const el of candidates) pushTarget(el);
    return rects;
  };

  // All the surfaces in a chat share most of their ancestors. Read each ancestor's
  // clipping bounds once per frame and let SVG crop the original arcs at scroll edges.
  const clipRectToScrollAncestors = (rect, el, vw, vh) => {
    let l = Math.max(0, rect.l), t = Math.max(0, rect.t);
    let ri = Math.min(vw, rect.ri), b = Math.min(vh, rect.b);
    for (let cur = el.parentElement; cur && cur !== document.documentElement; cur = cur.parentElement) {
      let clip = clipReads.ancestorClips.get(cur);
      if (!clip) {
        const st = readStyle(cur);
        const hidden = st.display === 'none' || st.visibility === 'hidden'
          || (Number(st.opacity) <= 0.05 && !cur.getAnimations?.().length);
        const x = /^(hidden|clip|scroll|auto)$/.test(st.overflowX);
        const y = /^(hidden|clip|scroll|auto)$/.test(st.overflowY);
        const bounds = x || y ? readRect(cur) : null;
        clip = { hidden, x, y, bounds };
        clipReads.ancestorClips.set(cur, clip);
      }
      if (clip.hidden) return null;
      if (clip.x) {
        l = Math.max(l, clip.bounds.left);
        ri = Math.min(ri, clip.bounds.right);
      }
      if (clip.y) {
        t = Math.max(t, clip.bounds.top);
        b = Math.min(b, clip.bounds.bottom);
      }
      if (ri <= l || b <= t) return null;
    }
    const clipped = l > rect.l || t > rect.t || ri < rect.ri || b < rect.b;
    return { ...rect, el, clip: clipped ? { l, t, ri, b } : null };
  };

  const measureInputBoxCutouts = (vw, vh) => {
    const rects = [];
    const findRoundedChild = (root, rootRect, depth = 0) => {
      if (!root || depth > 5) return null;
      for (const ch of root.children || []) {
        if (!ch || ch.nodeType !== 1) continue;
        const cr = readRect(ch);
        const st = readStyle(ch);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) <= 0.05) continue;
        if (st.display === 'contents') {
          const target = findRoundedChild(ch, rootRect, depth + 1);
          if (target) return target;
          continue;
        }
        if (Math.abs(cr.width - rootRect.width) > 24 || Math.abs(cr.height - rootRect.height) > 24
            || Math.abs(cr.left - rootRect.left) > 24 || Math.abs(cr.top - rootRect.top) > 24) continue;
        const crad = readCornerRadii(ch, 0);
        if (crad.tl || crad.tr || crad.br || crad.bl) {
          return { el: ch, rect: cr, rad: crad };
        }
        const deep = findRoundedChild(ch, rootRect, depth + 1);
        if (deep) return deep;
      }
      return null;
    };
    const boxes = readCandidates('input');
    for (const box of boxes) {
      // Here the native chat already sits above the wallpaper. Keep the backdrop
      // under glass, but preserve the protected hole for foreground blend mode.
      if (box.hasAttribute('data-agy-theme-composer-surface') && inUnderlayView(box)) continue;
      const r = readRect(box);
      if (r.width < 120 || r.height < 36 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
      const style = readStyle(box);
      if (style.visibility === 'hidden' || Number(style.opacity) <= 0.05) continue;
      let target = box;
      let targetRect = r;
      let rad = readCornerRadii(box, 0);
      let hasAnyRad = box.hasAttribute('data-agy-theme-composer-surface') || Boolean(rad.tl || rad.tr || rad.br || rad.bl);
      if (!hasAnyRad) {
        const inner = findRoundedChild(box, r, 0);
        if (inner) {
          target = inner.el;
          targetRect = inner.rect;
          rad = inner.rad;
          hasAnyRad = true;
        }
      }
      if (!hasAnyRad && box.parentElement) {
        const pr = readRect(box.parentElement);
        if (pr.width >= r.width && pr.width <= r.width + 8 && pr.height >= r.height && pr.height <= r.height + 8) {
          const prad = readCornerRadii(box.parentElement, 0);
          if (prad.tl || prad.tr || prad.br || prad.bl) {
            target = box.parentElement;
            targetRect = pr;
            rad = prad;
            hasAnyRad = true;
          }
        }
      }
      if (!hasAnyRad) rad = { tl: 16, tr: 16, br: 16, bl: 16 };
      // Round slightly inward (+0.5px) so the cutout never spills outside the rounded border.
      const inset = 0.5;
      const clipped = clipRectToScrollAncestors({
        l: targetRect.left + inset,
        t: targetRect.top + inset,
        ri: targetRect.right - inset,
        b: targetRect.bottom - inset,
        rad,
      }, target, vw, vh);
      if (clipped) rects.push(clipped);
    }
    return rects;
  };

  const measureSidePanelRects = (vw, vh) => {
    const rects = [];
    for (const el of readCandidates('sidepanel')) {
      if (readClosest(el, '#agy-theme-bg-wallpaper, [data-agy-input-pet], [data-agy-launch-panel], [data-agy-capsule], [data-agy-capsule-subagent], [data-testid="conversation-view"], [data-pane-unfocused], [hidden], [aria-hidden="true"]')) continue;
      if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) continue;
      const r = readRect(el);
      if (r.width < 160 || r.height < 160 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
      const st = readStyle(el);
      if (st.visibility !== 'visible' || Number(st.opacity) <= 0.05) continue;
      const clipped = clipRectToScrollAncestors({
        l: r.left, t: r.top, ri: r.right, b: r.bottom, rad: readCornerRadii(el),
      }, el, vw, vh);
      if (clipped) rects.push(clipped);
    }
    return rects;
  };

  // One mask, one decoder. Paint the pane over the frame, cap right-side plugin iframes
  // when needed, then subtract all foreground shapes in one nonzero path. Same-direction overlapping subpaths form a union.
  const createMask = () => {
    const svg = (tag, attrs) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
      return node;
    };
    const defs = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
    const mask = svg('mask', { id: 'agy-theme-bg-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 0, 'mask-type': 'luminance', 'color-interpolation': 'sRGB' });
    const frame = svg('rect', { x: 0, y: 0 });
    const pane = svg('path', {});
    const sidePanel = svg('path', {});
    const holes = svg('path', { fill: 'black', 'fill-rule': 'nonzero' });
    mask.append(frame, pane, sidePanel, holes);
    defs.append(mask);
    rootEl.append(defs);
    layer.style.maskImage = 'url("#agy-theme-bg-mask")';
    return { mask, frame, pane, sidePanel, holes, svg, crops: [] };
  };

  const updateClipPaths = () => {
    if (surfaceHidden || surfaceGrace || !maskParts || !currentView) return;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const innerOp = Math.max(0, Math.min(100, currentView.innerOpacity)) / 100;
    const outerOp = Math.max(0, Math.min(100, currentView.outerOpacity)) / 100;
    const sideCap = Math.max(0, Math.min(100, Number(currentView.sidePanelCap ?? 35))) / 100;
    const needsSideCap = sideCap < outerOp;
    // Synchronous render can run before queued mutation records are delivered.
    for (const mutation of domObserver?.takeRecords() || []) {
      if (!rootEl?.contains(mutation.target)) invalidateCandidates(mutation);
    }
    let anchor, pane, box, lpCard, rawCutouts, sideRects = [], needsPane = false;
    clipReads = {
      rects: new WeakMap(), styles: new WeakMap(), closest: new WeakMap(),
      queries: new WeakMap(), ancestorClips: new WeakMap(),
    };
    try {
      needsPane = innerOp !== outerOp
        || (currentView.innerBlur || 0) !== (currentView.outerBlur || 0)
        || (currentView.outerGlass && currentView.outerGlass !== 'off');
      const lpCutout = measureLaunchPanelCutout();
      lpCard = lpCutout?.card || null;
      anchor = needsPane ? findChatAnchor() : null;
      pane = findInnerPane(anchor);
      rawCutouts = [
        ...measureBrowserCutouts(vw, vh),
        ...measureOverlayCutouts(vw, vh),
        ...measureInputBoxCutouts(vw, vh),
        ...measureImageCutouts(vw, vh),
      ];
      if (needsSideCap) sideRects = measureSidePanelRects(vw, vh);
      if (lpCutout) rawCutouts.push(lpCutout.rect);
      box = pane && measureInnerBox(pane);
    } finally {
      clipReads = null;
    }
    if (typeof ResizeObserver === 'function') {
      resizeObserver ??= new ResizeObserver(scheduleClipUpdate);
      const next = new Set(rawCutouts.map(r => r.el).filter(Boolean));
      for (const r of sideRects) if (r.el) next.add(r.el);
      if (lpCard) next.add(lpCard);
      // Reopening a sidebar can shrink only the chat while its parent row stays fixed.
      if (anchor) next.add(anchor);
      if (pane) {
        next.add(pane);
        if (pane.parentElement && pane.parentElement !== document.body) next.add(pane.parentElement);
      }
      for (const node of next) if (!observedNodes.has(node)) resizeObserver.observe(node);
      for (const node of observedNodes) if (!next.has(node)) resizeObserver.unobserve(node);
      observedNodes = next;
    }

    const rawPanePath = box ? roundedRectPath(box.l, box.t, box.ri, box.b, box.radius) : '';
    // Keep the previous cutout during the 180ms conversation-switch grace window to prevent blur spill.
    const panePath = (needsPane && !rawPanePath && lastPanePath && (surfaceHideTimer || surfaceGrace)) ? lastPanePath : rawPanePath;
    const sidePanelPath = needsSideCap ? sideRects.map(r => {
      if (r.clip) return roundedRectPath(r.clip.l, r.clip.t, r.clip.ri, r.clip.b, 0);
      return roundedRectPath(r.l, r.t, r.ri, r.b, r.rad);
    }).filter(Boolean).join(' ') : '';
    lastPaneBox = box || (panePath && panePath === lastPanePath ? lastPaneBox : null);
    lastPanePath = panePath;
    lastVw = vw;
    lastVh = vh;
    syncGlassGeometry();
    const set = (node, attr, value) => {
      if (node.getAttribute(attr) !== String(value)) node.setAttribute(attr, value);
    };
    const gray = opacity => {
      const v = Math.round(opacity * 255);
      return `rgb(${v},${v},${v})`;
    };
    for (const node of [maskParts.mask, maskParts.frame]) {
      set(node, 'width', vw);
      set(node, 'height', vh);
    }
    set(maskParts.frame, 'fill', gray(panePath ? outerOp : (needsPane ? Math.min(innerOp, outerOp) : outerOp)));
    set(maskParts.pane, 'fill', gray(innerOp));
    set(maskParts.pane, 'd', panePath);
    set(maskParts.sidePanel, 'fill', gray(sideCap));
    set(maskParts.sidePanel, 'd', sidePanelPath);
    const { svg, crops, mask } = maskParts;
    const paths = [];
    let count = 0;
    for (const r of rawCutouts) {
      const path = roundedRectPath(r.l, r.t, r.ri, r.b, r.rad);
      if (!r.clip) { paths.push(path); continue; }
      const { l, t, ri, b } = r.clip;
      let crop = crops[count++];
      if (!crop) {
        const id = 'agy-theme-bg-crop-' + count;
        const clip = svg('clipPath', { id, clipPathUnits: 'userSpaceOnUse' });
        const bounds = svg('rect', {});
        const shape = svg('path', { fill: 'black', 'clip-path': `url(#${id})` });
        clip.append(bounds);
        mask.parentNode.append(clip);
        mask.append(shape);
        crop = { clip, bounds, shape };
        crops.push(crop);
      }
      set(crop.bounds, 'x', l);
      set(crop.bounds, 'y', t);
      set(crop.bounds, 'width', ri - l);
      set(crop.bounds, 'height', b - t);
      set(crop.shape, 'd', path);
    }
    while (crops.length > count) {
      const { clip, shape } = crops.pop();
      clip.remove();
      shape.remove();
    }
    set(maskParts.holes, 'd', paths.join(' '));
  };

  const scheduleClipUpdate = () => {
    if (surfaceHidden || surfaceGrace || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!surfaceHidden && !surfaceGrace) updateClipPaths();
    });
  };

  const FILTER_PRESETS = {
    grayscale: 'grayscale(1)',
    sepia: 'sepia(0.85)',
    warm: 'sepia(0.28) saturate(1.18) brightness(1.03)',
    cool: 'saturate(0.88) contrast(1.04) brightness(1.03) hue-rotate(-14deg)',
    vivid: 'saturate(1.45) contrast(1.08)',
    soft: 'contrast(0.9) brightness(1.06) saturate(0.92)',
    contrast: 'contrast(1.35)',
    invert: 'invert(1)',
  };

  const OUTER_GLASS_PRESETS = {
    tint: {
      defaultBlur: 0,
      darkFilter: 'saturate(86%) contrast(96%) brightness(0.68)',
      lightFilter: 'saturate(88%) contrast(96%) brightness(1.06)',
      darkSheen: 'linear-gradient(160deg, rgba(10,12,20,0.34), rgba(12,15,24,0.28) 55%, rgba(10,12,20,0.36))',
      lightSheen: 'linear-gradient(160deg, rgba(255,255,255,0.46), rgba(244,247,252,0.40) 55%, rgba(255,255,255,0.48))',
      darkRim: 'rgba(255,255,255,0.18)',
      lightRim: 'rgba(30,42,68,0.14)',
      rimWidth: 1,
    },
    frost: {
      defaultBlur: 10,
      darkFilter: 'saturate(140%) contrast(103%) brightness(0.90)',
      lightFilter: 'saturate(145%) contrast(102%)',
      darkSheen: 'linear-gradient(155deg, rgba(255,255,255,0.08), rgba(215,235,255,0.025) 45%, rgba(255,255,255,0.045))',
      lightSheen: 'linear-gradient(155deg, rgba(255,255,255,0.22), rgba(240,246,255,0.08) 50%, rgba(220,232,250,0.12))',
      darkRim: 'rgba(255,255,255,0.24)',
      lightRim: 'rgba(30,42,68,0.16)',
      rimWidth: 1,
    },
    acrylic: {
      defaultBlur: 14,
      darkFilter: 'saturate(158%) contrast(105%) brightness(0.91)',
      lightFilter: 'saturate(165%) contrast(105%)',
      darkSheen: 'repeating-conic-gradient(from 45deg, rgba(255,255,255,0.028) 0% 25%, transparent 0% 50%) 0 0 / 3px 3px, linear-gradient(160deg, rgba(235,245,255,0.075), transparent 55%)',
      lightSheen: 'repeating-conic-gradient(from 45deg, rgba(20,30,50,0.022) 0% 25%, transparent 0% 50%) 0 0 / 3px 3px, linear-gradient(160deg, rgba(255,255,255,0.20), transparent 55%)',
      darkRim: 'rgba(255,255,255,0.28)',
      lightRim: 'rgba(30,42,68,0.18)',
      rimWidth: 1,
    },
    liquid: {
      defaultBlur: 8,
      darkFilter: 'saturate(168%) contrast(105%) brightness(0.94)',
      lightFilter: 'saturate(168%) contrast(105%)',
      darkSheen: 'linear-gradient(150deg, rgba(255,255,255,0.14) 0%, rgba(205,232,255,0.045) 24%, transparent 50%, rgba(200,226,255,0.05) 78%, rgba(255,220,248,0.11) 100%)',
      lightSheen: 'linear-gradient(150deg, rgba(255,255,255,0.34) 0%, rgba(210,235,255,0.10) 24%, transparent 50%, rgba(190,220,255,0.08) 78%, rgba(255,215,245,0.18) 100%)',
      darkRim: 'rgba(240,248,255,0.38)',
      lightRim: 'rgba(30,42,68,0.22)',
      rimWidth: 1.25,
    },
  };

  const computeBlurPlan = () => {
    const preset = OUTER_GLASS_PRESETS[currentView?.outerGlass] || null;
    const innerEff = Number.isFinite(currentView?.innerBlur) ? Math.max(0, Math.min(24, currentView.innerBlur)) : (Number.isFinite(currentView?.blur) ? currentView.blur : 0);
    const rawOuter = Number.isFinite(currentView?.outerBlur) ? Math.max(0, Math.min(24, currentView.outerBlur)) : innerEff;
    const outerEff = rawOuter > 0 ? rawOuter : (preset ? preset.defaultBlur : 0);
    const baseBlur = Math.min(innerEff, outerEff);
    return {
      preset,
      innerEff,
      outerEff,
      baseBlur,
      extraOuter: Math.max(0, outerEff - baseBlur),
      extraInner: Math.max(0, innerEff - baseBlur),
    };
  };

  const syncGlassGeometry = () => {
    if (!currentView || !outerGlassEl || !innerBlurEl) return;
    const { preset, innerEff, outerEff, extraOuter, extraInner } = computeBlurPlan();
    const dark = isDarkTheme();
    const vw = lastVw || window.innerWidth || 1200;
    const vh = lastVh || window.innerHeight || 800;
    if ((extraOuter > 0 || preset) && lastPanePath) {
      const bf = [extraOuter > 0 ? `blur(${extraOuter}px)` : '', preset ? (dark ? preset.darkFilter : preset.lightFilter) : ''].filter(Boolean).join(' ');
      outerGlassEl.style.display = 'block';
      outerGlassEl.style.backdropFilter = bf || 'none';
      outerGlassEl.style.webkitBackdropFilter = bf || 'none';
      outerGlassEl.style.background = preset ? (dark ? preset.darkSheen : preset.lightSheen) : 'none';
      outerGlassEl.style.clipPath = `path(evenodd, "M 0 0 H ${vw} V ${vh} H 0 Z ${lastPanePath}")`;
    } else {
      outerGlassEl.style.display = 'none';
      outerGlassEl.style.backdropFilter = 'none';
      outerGlassEl.style.webkitBackdropFilter = 'none';
      outerGlassEl.style.background = 'none';
      outerGlassEl.style.clipPath = 'none';
    }
    if (extraInner > 0 && lastPanePath) {
      const bf = `blur(${extraInner}px)`;
      innerBlurEl.style.display = 'block';
      innerBlurEl.style.backdropFilter = bf;
      innerBlurEl.style.webkitBackdropFilter = bf;
      innerBlurEl.style.clipPath = `path("${lastPanePath}")`;
    } else {
      innerBlurEl.style.display = 'none';
      innerBlurEl.style.backdropFilter = 'none';
      innerBlurEl.style.webkitBackdropFilter = 'none';
    }
    if (rimSvg && rimPath) {
      if (preset && lastPanePath) {
        rimSvg.style.display = 'block';
        rimSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
        rimPath.setAttribute('d', lastPanePath);
        rimPath.setAttribute('stroke', dark ? preset.darkRim : preset.lightRim);
        rimPath.setAttribute('stroke-width', String(preset.rimWidth));
      } else {
        rimSvg.style.display = 'none';
      }
    }
  };

  const FADE_MS = 380;
  const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const specMediaId = spec => {
    if (!spec) return '';
    if (spec.sceneUrl && spec.kind === 'scene') return 'scene:' + spec.sceneUrl;
    if (spec.videoUrl) return 'video:' + spec.videoUrl;
    return 'img:' + spec.key + '|' + spec.url;
  };
  const makeMetaSig = spec => JSON.stringify([
    spec?.key || '',
    spec?.sceneUrl || '',
    spec?.videoUrl || '',
    spec?.audioUrl || '',
    {
      assetsBase: spec?.sceneAssetsBase || '',
      properties: spec?.sceneProps || {},
      fallbackVideoUrl: spec?.sceneFallbackVideoUrl || '',
    },
  ]);

  const releaseVideo = (slot, vid = slot?.video) => {
    if (slot) {
      slot.playAttempt = null;
      slot.videoHasPlayed = false;
      slot.pauseRecoveryUsed = false;
    }
    if (!vid) return;
    if (slot?.onPauseHandler) vid.removeEventListener('pause', slot.onPauseHandler);
    if (!vid.hasAttribute('src')) return;
    vid.pause();
    vid.removeAttribute('src');
    vid.removeAttribute('poster');
    vid.load();
  };

  const syncSlotVideoMute = slot => {
    const vid = slot?.video;
    if (!vid?.hasAttribute('src')) return;
    const baseMuted = slot.mutedOverride || currentView?.muted !== false;
    vid.muted = baseMuted || (slot.spec.kind === 'scene'
      && (Boolean(slot.spec.audioUrl) || slot.sceneVideoLocked || !document.hasFocus()));
  };

  const syncSlotAudio = slot => {
    if (!slot || slot.disposed) return;
    if (surfaceHidden || (slot.spec.sceneUrl && !slot.sceneFailed && slot.scene)) {
      slot.sceneAudio.release();
      return;
    }
    const effectiveMuted = slot.mutedOverride || currentView?.muted !== false;
    slot.sceneAudio.sync(slot.el, slot.spec.audioUrl, effectiveMuted,
      Number.isFinite(currentView?.volume) ? Math.max(0, Math.min(1, currentView.volume / 100)) : 0.5,
      playbackPaused);
  };

  const handleSlotVideoError = slot => {
    if (!slot || slot.disposed || slot.videoFailedKey === slot.spec.key) return;
    slot.videoFailedKey = slot.spec.key;
    releaseVideo(slot);
    styleSlot(slot);
    if (slot === activeSlot) onPaletteMediaChanged?.();
    if (!slot.ready) {
      if (slot.spec.url) watchImageReady(slot, slot.image);
      else markSlotReady(slot);
    }
  };

  const syncSlotVideoPlayback = (slot, recovering = false) => {
    if (!slot || slot.disposed) return;
    const vid = slot.video;
    if (!vid?.hasAttribute('src') || slot.videoFailedKey === slot.spec.key) return;
    if (playbackPaused || surfaceHidden || document.visibilityState === 'hidden') {
      slot.playAttempt = null;
      vid.pause();
      return;
    }
    if (!vid.paused || slot.playAttempt || slot.sceneVideoWait || slot.pauseRecoveryUsed) return;
    if (recovering) slot.pauseRecoveryUsed = true;
    const attempt = {};
    slot.playAttempt = attempt;
    const play = async () => {
      try {
        await vid.play();
        if (slot.playAttempt === attempt) slot.videoHasPlayed = true;
      } catch (error) {
        if (slot.disposed || slot.playAttempt !== attempt || error.name === 'AbortError') return;
        if (error.name === 'NotAllowedError') {
          if (slot.spec.kind === 'scene') {
            slot.sceneVideoLocked = true;
            if (vid.muted) { slot.sceneVideoWait = true; return; }
          }
          if (!vid.muted) {
            vid.muted = true;
            return play();
          }
        }
        if (recovering) {
          syncSlotVideoMute(slot);
          return;
        }
        handleSlotVideoError(slot);
      }
    };
    void play().finally(() => { if (slot.playAttempt === attempt) slot.playAttempt = null; });
  };

  const disposeSlot = slot => {
    if (!slot || slot.disposed) return;
    slot.disposed = true;
    slot.readyCleanup?.();
    slot.readyCleanup = null;
    if (slot.fadeTimer) {
      clearTimeout(slot.fadeTimer);
      slot.fadeTimer = 0;
    }
    if (slot.fadeRaf1) { cancelAnimationFrame(slot.fadeRaf1); slot.fadeRaf1 = 0; }
    if (slot.fadeRaf2) { cancelAnimationFrame(slot.fadeRaf2); slot.fadeRaf2 = 0; }
    if (slot.fadeEndHandler) {
      slot.el.removeEventListener('transitionend', slot.fadeEndHandler);
      slot.fadeEndHandler = null;
    }
    slot.scene?.dispose();
    slot.scene = null;
    slot.sceneAudio?.release();
    releaseVideo(slot);
    slot.el.remove();
  };

  const styleSlot = slot => {
    if (!slot || slot.disposed || !currentView) return;
    const { spec, image: img, video: vid, tile: tileEl } = slot;
    const fx = Number.isFinite(currentView.focusX) ? currentView.focusX : 50;
    const fy = Number.isFinite(currentView.focusY) ? currentView.focusY : 50;
    const zoom = Number.isFinite(currentView.zoom) ? currentView.zoom : 100;
    const blur = computeBlurPlan().baseBlur;
    const fitMode = ['cover', 'contain', 'fill', 'none', 'tile'].includes(currentView.fitMode) ? currentView.fitMode : 'cover';
    const flipX = currentView.flipX === true;
    const flipY = currentView.flipY === true;
    const pad = blur * 2;
    const filterParts = [];
    if (blur > 0) filterParts.push(`blur(${blur}px)`);
    if (FILTER_PRESETS[currentView.filterPreset]) filterParts.push(FILTER_PRESETS[currentView.filterPreset]);
    const br = Number.isFinite(currentView.brightness) ? currentView.brightness : 100;
    const ct = Number.isFinite(currentView.contrast) ? currentView.contrast : 100;
    const sa = Number.isFinite(currentView.saturate) ? currentView.saturate : 100;
    const hu = Number.isFinite(currentView.hue) ? currentView.hue : 0;
    if (br !== 100) filterParts.push(`brightness(${br}%)`);
    if (ct !== 100) filterParts.push(`contrast(${ct}%)`);
    if (sa !== 100) filterParts.push(`saturate(${sa}%)`);
    if (hu !== 0) filterParts.push(`hue-rotate(${hu}deg)`);
    const filterCss = filterParts.length ? filterParts.join(' ') : 'none';
    const flipParts = [];
    if (flipX) flipParts.push('scaleX(-1)');
    if (flipY) flipParts.push('scaleY(-1)');
    const tParts = [...flipParts];
    if (zoom !== 100) tParts.push(`scale(${(zoom / 100).toFixed(3)})`);
    const transformCss = tParts.length ? tParts.join(' ') : 'none';
    const applyBox = el => {
      el.style.top = pad > 0 ? `-${pad}px` : '0';
      el.style.left = pad > 0 ? `-${pad}px` : '0';
      el.style.width = pad > 0 ? `calc(100% + ${pad * 2}px)` : '100%';
      el.style.height = pad > 0 ? `calc(100% + ${pad * 2}px)` : '100%';
      el.style.filter = filterCss;
      el.style.transformOrigin = `${flipX ? 50 : fx}% ${flipY ? 50 : fy}%`;
    };
    const effectiveVideoUrl = slot.videoUrl || (slot.sceneFailed || slot.waitingEngine ? spec.sceneFallbackVideoUrl : '');
    const hasSceneEngine = Boolean(globalThis.WebWallGL?.mount);
    const wantsScene = Boolean(spec.sceneUrl && !slot.sceneFailed && fitMode !== 'tile');
    const keepFallback = Boolean(slot.waitingEngine);
    const sceneExpected = wantsScene && hasSceneEngine && !keepFallback;
    if (wantsScene && !hasSceneEngine) slot.waitingEngine = true;
    const useVideo = Boolean(effectiveVideoUrl) && !sceneExpected && slot.videoFailedKey !== spec.key && Boolean(vid);
    if (useVideo) {
      img.style.display = 'none';
      img.removeAttribute('src');
      tileEl.style.display = 'none';
      tileEl.style.backgroundImage = '';
      vid.style.display = 'block';
      if (vid.getAttribute('src') !== effectiveVideoUrl) {
        releaseVideo(slot, vid);
        vid.muted = true;
        // Never set low-resolution video poster to avoid mosaic flash during switch.
        vid.removeAttribute('poster');
        vid.src = effectiveVideoUrl;
        vid.addEventListener('pause', slot.onPauseHandler);
        try { vid.load(); } catch {}
        watchVideoReady(slot, vid);
      }
      vid.style.objectFit = fitMode === 'tile' ? 'cover' : fitMode;
      vid.style.objectPosition = `${fx}% ${fy}%`;
      applyBox(vid);
      vid.style.transform = transformCss;
      const rate = Number.isFinite(currentView.playbackRate) ? Math.max(0.25, Math.min(2, currentView.playbackRate / 100)) : 1;
      vid.defaultPlaybackRate = vid.playbackRate = rate;
      vid.volume = Number.isFinite(currentView.volume) ? Math.max(0, Math.min(1, currentView.volume / 100)) : 0.5;
      syncSlotVideoMute(slot);
      syncSlotVideoPlayback(slot);
      syncSlotAudio(slot);
      return;
    }
    if (vid) {
      vid.style.display = 'none';
      releaseVideo(slot, vid);
    }
    if (sceneExpected && !slot.scene && globalThis.WebWallGL?.mount) {
      mountSlotScene(slot);
    }
    if (slot.scene) {
      const canvas = slot.scene.canvas;
      canvas.style.display = fitMode !== 'tile' ? 'block' : 'none';
      applyBox(canvas);
      canvas.style.transform = transformCss;
      slot.scene.update?.({
        fitMode,
        fps: currentView.sceneFps,
        scale: currentView.sceneScale,
        muted: slot.mutedOverride || currentView.muted !== false,
        volume: currentView.volume,
        quality: {
          postProcessing: currentView.scenePost,
          particles: currentView.sceneParticles,
          antiAliasing: currentView.sceneAa,
        },
        properties: spec.sceneProps || {},
      });
      slot.scene.pause(playbackPaused || fitMode === 'tile');
    }
    // Keep low-res poster hidden while a WebWallGL scene is expected/loading.
    if (sceneExpected) {
      img.style.display = 'none';
      tileEl.style.display = 'none';
      tileEl.style.backgroundImage = '';
      syncSlotAudio(slot);
      return;
    }
    if (!spec.url) {
      img.style.display = 'none';
      tileEl.style.display = 'none';
      syncSlotAudio(slot);
      if (!slot.ready && !slot.scene) markSlotReady(slot);
      return;
    }
    if (fitMode === 'tile') {
      img.style.display = 'none';
      img.removeAttribute('src');
      tileEl.style.display = 'block';
      tileEl.style.backgroundImage = `url(${spec.url})`;
      if (spec.kind === 'scene') {
        img.crossOrigin = 'anonymous';
        img.src = spec.url;
      }
      tileEl.style.backgroundPosition = `${fx}% ${fy}%`;
      tileEl.style.backgroundSize = zoom === 100 ? 'auto' : `${zoom}%`;
      applyBox(tileEl);
      tileEl.style.transform = flipParts.length ? flipParts.join(' ') : 'none';
    } else {
      tileEl.style.display = 'none';
      tileEl.style.backgroundImage = '';
      img.style.display = 'block';
      if (img.getAttribute('src') !== spec.url) {
        if (spec.kind === 'scene') img.crossOrigin = 'anonymous';
        else img.removeAttribute('crossorigin');
        img.src = spec.url;
      }
      img.style.objectFit = fitMode === 'tile' ? 'cover' : fitMode;
      img.style.objectPosition = `${fx}% ${fy}%`;
      applyBox(img);
      img.style.transform = transformCss;
    }
    if (!slot.ready) watchImageReady(slot, img);
    syncSlotAudio(slot);
  };

  const watchImageReady = (slot, img) => {
    if (slot.ready || slot.disposed || slot.readyCleanup) return;
    let done = false;
    const finish = () => {
      if (done || slot.disposed) return;
      done = true;
      clearTimeout(timer);
      slot.readyCleanup = null;
      markSlotReady(slot);
    };
    const timer = setTimeout(finish, 1500);
    slot.readyCleanup = () => clearTimeout(timer);
    if (img?.complete && img.naturalWidth > 0) {
      finish();
      return;
    }
    if (typeof img?.decode === 'function') {
      img.decode().then(finish, finish);
      return;
    }
    const onDone = () => {
      img?.removeEventListener('load', onDone);
      img?.removeEventListener('error', onDone);
      finish();
    };
    img?.addEventListener('load', onDone, { once: true });
    img?.addEventListener('error', onDone, { once: true });
  };

  const watchVideoReady = (slot, vid) => {
    if (slot.ready || slot.disposed) return;
    slot.readyCleanup?.();
    let done = false;
    let vfcId = null;
    let rafLocal = 0;
    const cleanup = () => {
      clearTimeout(timer);
      if (rafLocal) { cancelAnimationFrame(rafLocal); rafLocal = 0; }
      if (vfcId !== null && typeof vid.cancelVideoFrameCallback === 'function') {
        try { vid.cancelVideoFrameCallback(vfcId); } catch {}
        vfcId = null;
      }
      vid.removeEventListener('loadeddata', onLoaded);
      vid.removeEventListener('canplay', onLoaded);
      vid.removeEventListener('error', onError);
    };
    const finish = () => {
      if (done || slot.disposed) return;
      done = true;
      cleanup();
      slot.readyCleanup = null;
      markSlotReady(slot);
    };
    const onLoaded = () => {
      if (done || slot.disposed) return;
      if (typeof vid.requestVideoFrameCallback === 'function' && vfcId === null) {
        try { vfcId = vid.requestVideoFrameCallback(finish); } catch {}
      }
      if (!rafLocal) rafLocal = requestAnimationFrame(() => finish());
    };
    const onError = () => {
      if (done || slot.disposed) return;
      done = true;
      cleanup();
      slot.readyCleanup = null;
      handleSlotVideoError(slot);
    };
    const timer = setTimeout(finish, 3500);
    slot.readyCleanup = cleanup;
    if (typeof vid.requestVideoFrameCallback === 'function') {
      try { vfcId = vid.requestVideoFrameCallback(finish); } catch {}
    }
    vid.addEventListener('loadeddata', onLoaded, { once: true });
    vid.addEventListener('canplay', onLoaded, { once: true });
    vid.addEventListener('error', onError, { once: true });
    if (vid.readyState >= 2) onLoaded();
  };

  const mountSlotScene = slot => {
    if (!slot || slot.disposed || slot.scene || slot.sceneFailed || !slot.spec.sceneUrl || !globalThis.WebWallGL?.mount) return;
    slot.waitingEngine = false;
    let sceneTimer = 0;
    let readyRaf1 = 0;
    let readyRaf2 = 0;
    let sceneDone = false;
    const clearSceneWait = () => {
      if (sceneTimer) { clearTimeout(sceneTimer); sceneTimer = 0; }
      if (readyRaf1) { cancelAnimationFrame(readyRaf1); readyRaf1 = 0; }
      if (readyRaf2) { cancelAnimationFrame(readyRaf2); readyRaf2 = 0; }
    };
    const finishScene = () => {
      if (sceneDone || slot.disposed) return;
      sceneDone = true;
      clearSceneWait();
      slot.readyCleanup = null;
      markSlotReady(slot);
    };
    const failScene = () => {
      if (slot.disposed || slot.sceneFailed) return;
      sceneDone = true;
      clearSceneWait();
      slot.readyCleanup = null;
      slot.sceneFailed = true;
      slot.scene?.dispose();
      slot.scene = null;
      // Preserve live fallback on activeSlot when a late engine upgrade fails/times out.
      if (slot === pendingSlot && activeSlot && !activeSlot.disposed && activeSlot.waitingEngine && activeSlot.mediaId === slot.mediaId) {
        activeSlot.waitingEngine = false;
        activeSlot.sceneFailed = true;
        abortPending();
        return;
      }
      if (slot.spec.sceneFallbackVideoUrl && !slot.videoUrl) slot.videoUrl = slot.spec.sceneFallbackVideoUrl;
      if (surfaceHidden) {
        slot.needsFallbackReplay = true;
        pendingMediaReplay = true;
        return;
      }
      styleSlot(slot);
      if (slot === activeSlot) onPaletteMediaChanged?.();
      if (!slot.ready && !slot.videoUrl) {
        if (slot.spec.url) watchImageReady(slot, slot.image);
        else markSlotReady(slot);
      }
    };
    if (!slot.ready) {
      slot.readyCleanup?.();
      sceneTimer = setTimeout(failScene, 20500);
      slot.readyCleanup = clearSceneWait;
    }
    slot.scene = mountSceneCanvas(slot.el, slot.spec.sceneUrl, {
      fitMode: currentView?.fitMode || 'cover',
      fps: currentView?.sceneFps,
      scale: currentView?.sceneScale,
      muted: slot.mutedOverride || currentView?.muted !== false,
      volume: currentView?.volume,
      mountTimeoutMs: 20000,
      quality: {
        postProcessing: currentView?.scenePost,
        particles: currentView?.sceneParticles,
        antiAliasing: currentView?.sceneAa,
      },
      assetsBase: slot.spec.sceneAssetsBase,
      properties: slot.spec.sceneProps || {},
    }, () => {
      if (slot.disposed || sceneDone || readyRaf1 || readyRaf2) return;
      readyRaf1 = requestAnimationFrame(() => {
        readyRaf1 = 0;
        if (slot.disposed || sceneDone) return;
        readyRaf2 = requestAnimationFrame(() => {
          readyRaf2 = 0;
          finishScene();
        });
      });
    }, failScene);
  };

  const commitPending = slot => {
    if (!slot || slot.disposed || slot !== pendingSlot || slot.committing || surfaceHidden) return;
    slot.committing = true;
    const oldActive = activeSlot;
    // Hand over audio cleanly at the start of the fade to prevent dual BGM.
    if (oldActive && !oldActive.disposed) {
      oldActive.mutedOverride = true;
      syncSlotVideoMute(oldActive);
      syncSlotAudio(oldActive);
      if (oldActive.scene) {
        oldActive.scene.update?.({ muted: true, volume: currentView?.volume });
      }
    }
    slot.mutedOverride = false;
    syncSlotVideoMute(slot);
    syncSlotAudio(slot);
    if (slot.scene) {
      slot.scene.update?.({ muted: currentView?.muted !== false, volume: currentView?.volume });
    }
    let finalized = false;
    const finalize = () => {
      if (finalized || slot.disposed || slot !== pendingSlot) return;
      finalized = true;
      if (slot.fadeTimer) { clearTimeout(slot.fadeTimer); slot.fadeTimer = 0; }
      if (slot.fadeRaf1) { cancelAnimationFrame(slot.fadeRaf1); slot.fadeRaf1 = 0; }
      if (slot.fadeRaf2) { cancelAnimationFrame(slot.fadeRaf2); slot.fadeRaf2 = 0; }
      if (slot.fadeEndHandler) {
        slot.el.removeEventListener('transitionend', slot.fadeEndHandler);
        slot.fadeEndHandler = null;
      }
      if (oldActive && oldActive !== slot) disposeSlot(oldActive);
      slot.scene?.syncQuality?.();
      slot.scene?.syncAudio?.();
      activeSlot = slot;
      pendingSlot = null;
      slot.committing = false;
      slot.el.style.transition = '';
      slot.el.style.opacity = '1';
      onPaletteMediaChanged?.();
      upgradeWaitingSlot();
    };
    if (prefersReducedMotion()) {
      slot.el.style.transition = '';
      slot.el.style.opacity = '1';
      finalize();
      return;
    }
    slot.el.style.transition = '';
    slot.el.style.opacity = '0';
    slot.fadeRaf1 = requestAnimationFrame(() => {
      slot.fadeRaf1 = 0;
      if (finalized || slot.disposed || slot !== pendingSlot) return;
      if (surfaceHidden) { settlePendingOnHide(); return; }
      slot.fadeRaf2 = requestAnimationFrame(() => {
        slot.fadeRaf2 = 0;
        if (finalized || slot.disposed || slot !== pendingSlot) return;
        if (surfaceHidden) { settlePendingOnHide(); return; }
        slot.el.style.transition = `opacity ${FADE_MS}ms ease`;
        slot.fadeEndHandler = event => {
          if (event.target === slot.el && event.propertyName === 'opacity') finalize();
        };
        slot.el.addEventListener('transitionend', slot.fadeEndHandler);
        slot.fadeTimer = setTimeout(finalize, FADE_MS + 50);
        slot.el.style.opacity = '1';
      });
    });
  };

  const markSlotReady = slot => {
    if (!slot || slot.disposed || slot.ready) return;
    slot.ready = true;
    if (slot === pendingSlot && !surfaceHidden) commitPending(slot);
  };

  const createSlot = spec => {
    const el = document.createElement('div');
    el.className = 'agy-theme-bg-wp-slot';
    el.style.opacity = '0';
    const image = document.createElement('img');
    image.className = 'agy-theme-bg-wp-img';
    image.alt = '';
    image.decoding = 'async';
    const video = document.createElement('video');
    // Our loopback media server permits anonymous frame sampling for the palette.
    video.crossOrigin = 'anonymous';
    video.className = 'agy-theme-bg-wp-video';
    video.autoplay = false;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    const tile = document.createElement('div');
    tile.className = 'agy-theme-bg-wp-tile';
    el.append(image, video, tile);
    const slot = {
      spec,
      mediaId: specMediaId(spec),
      el,
      image,
      video,
      tile,
      videoUrl: spec.videoUrl,
      scene: null,
      sceneFailed: false,
      videoFailedKey: '',
      sceneAudio: createSceneAudioRuntime(),
      sceneVideoLocked: false,
      sceneVideoWait: false,
      playAttempt: null,
      videoHasPlayed: false,
      pauseRecoveryUsed: false,
      mutedOverride: true,
      ready: false,
      committing: false,
      disposed: false,
      readyCleanup: null,
      waitingEngine: false,
      needsFallbackReplay: false,
      fadeTimer: 0,
      fadeRaf1: 0,
      fadeRaf2: 0,
      fadeEndHandler: null,
      onPauseHandler: null,
    };
    slot.onPauseHandler = event => {
      const vid = event.currentTarget;
      if (slot.disposed || vid !== slot.video || !slot.videoHasPlayed || vid.error ||
          vid.getAttribute('src') !== (slot.videoUrl || slot.spec.sceneFallbackVideoUrl) ||
          playbackPaused || surfaceHidden || document.visibilityState === 'hidden' || slot.sceneVideoLocked) return;
      syncSlotVideoPlayback(slot, true);
    };
    video.addEventListener('error', () => {
      if (!slot.disposed && video.error && video.hasAttribute('src') && slot.videoFailedKey !== slot.spec.key) {
        handleSlotVideoError(slot);
      }
    });
    return slot;
  };

  const abortPending = () => {
    if (!pendingSlot) return;
    const oldPending = pendingSlot;
    pendingSlot = null;
    disposeSlot(oldPending);
    if (activeSlot && !activeSlot.disposed) {
      activeSlot.mutedOverride = false;
      syncSlotVideoMute(activeSlot);
      syncSlotAudio(activeSlot);
      if (activeSlot.scene) {
        activeSlot.scene.update?.({ muted: currentView?.muted !== false, volume: currentView?.volume });
      }
    }
  };

  const onVisibilityChange = event => {
    if (surfaceHidden) return;
    const isFocusOrVisible = event?.type === 'focus' ||
      (event?.type === 'visibilitychange' && document.visibilityState === 'visible');
    for (const slot of [activeSlot, pendingSlot]) {
      if (!slot || slot.disposed) continue;
      if (isFocusOrVisible) slot.pauseRecoveryUsed = false;
      if (slot.spec.kind === 'scene') syncSlotVideoMute(slot);
      syncSlotVideoPlayback(slot);
    }
  };
  const unlockSceneVideo = event => {
    if (!event.isTrusted || surfaceHidden) return;
    let woke = false;
    for (const slot of [activeSlot, pendingSlot]) {
      if (!slot || slot.disposed) continue;
      if (slot.sceneVideoLocked || slot.pauseRecoveryUsed) {
        slot.pauseRecoveryUsed = false;
        slot.sceneVideoWait = slot.sceneVideoLocked = false;
        woke = true;
      }
    }
    if (woke) onVisibilityChange();
  };

  const cancelReveal = () => {
    if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
    if (revealRaf1) { cancelAnimationFrame(revealRaf1); revealRaf1 = 0; }
    if (revealRaf2) { cancelAnimationFrame(revealRaf2); revealRaf2 = 0; }
    if (mediaWakeRaf) { cancelAnimationFrame(mediaWakeRaf); mediaWakeRaf = 0; }
    if (rootEl) rootEl.style.transition = '';
  };

  const revealLayer = () => {
    if (!rootEl) return;
    cancelReveal();
    rootEl.setAttribute('data-agy-theme-active', 'true');
    if (prefersReducedMotion()) {
      rootEl.style.display = '';
      rootEl.style.opacity = '1';
      return;
    }
    rootEl.style.opacity = '0';
    rootEl.style.display = '';
    revealRaf1 = requestAnimationFrame(() => {
      revealRaf1 = 0;
      if (!rootEl || surfaceHidden) return;
      revealRaf2 = requestAnimationFrame(() => {
        revealRaf2 = 0;
        if (!rootEl || surfaceHidden) return;
        rootEl.style.transition = 'opacity 220ms ease-out';
        rootEl.style.opacity = '1';
        revealTimer = setTimeout(() => {
          revealTimer = 0;
          if (rootEl && !surfaceHidden) rootEl.style.transition = '';
        }, 250);
      });
    });
  };

  const cancelSurfaceHide = () => {
    if (surfaceHideTimer) { clearTimeout(surfaceHideTimer); surfaceHideTimer = 0; }
  };

  const settlePendingOnHide = () => {
    const slot = pendingSlot;
    if (!slot || slot.disposed) return;
    if (slot.fadeTimer) { clearTimeout(slot.fadeTimer); slot.fadeTimer = 0; }
    if (slot.fadeRaf1) { cancelAnimationFrame(slot.fadeRaf1); slot.fadeRaf1 = 0; }
    if (slot.fadeRaf2) { cancelAnimationFrame(slot.fadeRaf2); slot.fadeRaf2 = 0; }
    if (slot.fadeEndHandler) {
      slot.el.removeEventListener('transitionend', slot.fadeEndHandler);
      slot.fadeEndHandler = null;
    }
    if (slot.committing || slot.ready) {
      const oldActive = activeSlot;
      if (oldActive && oldActive !== slot) disposeSlot(oldActive);
      activeSlot = slot;
      pendingSlot = null;
      slot.committing = false;
      slot.mutedOverride = false;
      slot.el.style.transition = '';
      slot.el.style.opacity = '1';
      onPaletteMediaChanged?.();
    } else {
      slot.committing = false;
    }
  };

  const upgradeWaitingSlot = () => {
    if (surfaceHidden || surfaceGrace || pendingSlot || !activeSlot || activeSlot.disposed) return;
    if (!activeSlot.waitingEngine || !activeSlot.spec.sceneUrl || activeSlot.sceneFailed || !globalThis.WebWallGL?.mount) return;
    if (currentView?.fitMode === 'tile' || !stage) return;
    const spec = { ...targetSpec, url: targetSpec?.url || activeSlot.spec.url || '' };
    const next = createSlot(spec);
    pendingSlot = next;
    stage.append(next.el);
    styleSlot(next);
  };

  const wakeSlots = () => {
    if (surfaceHidden || surfaceGrace) return;
    upgradeWaitingSlot();
    for (const slot of [activeSlot, pendingSlot]) {
      if (!slot || slot.disposed) continue;
      if (slot === pendingSlot && slot.ready && !slot.committing) commitPending(slot);
      slot.scene?.pause(playbackPaused || currentView?.fitMode === 'tile');
      syncSlotVideoPlayback(slot);
      syncSlotAudio(slot);
    }
  };

  const commitSurfaceHidden = (notifyHost = true) => {
    cancelSurfaceHide();
    cancelReveal();
    surfaceGrace = false;
    const wasHidden = surfaceHidden;
    surfaceHidden = true;
    settlePendingOnHide();
    if (wasHidden) {
      if (rootEl) {
        rootEl.removeAttribute('data-agy-theme-active');
        rootEl.style.display = 'none';
      }
      return;
    }
    candidatesByKind.clear();
    lastPanePath = '';
    lastPaneBox = null;
    if (rootEl) {
      rootEl.removeAttribute('data-agy-theme-active');
      rootEl.style.display = 'none';
    }
    resizeObserver?.disconnect();
    observedNodes.clear();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    for (const slot of [activeSlot, pendingSlot]) {
      if (!slot || slot.disposed) continue;
      slot.scene?.pause(true);
      if (slot.video?.hasAttribute('src')) slot.video.pause();
      slot.sceneAudio?.release();
    }
    if (notifyHost) try { checkSurfaceActive?.(true); } catch {}
  };

  const syncSurfaceVisibility = (fromReturnCheck = false) => {
    if (typeof checkSurfaceActive !== 'function') return true;
    const active = Boolean(checkSurfaceActive(false));
    if (!active) {
      if (surfaceHidden) return false;
      if (surfaceGrace) return false;
      if (!surfaceHideTimer) {
        surfaceHideTimer = setTimeout(() => {
          surfaceHideTimer = 0;
          if (typeof checkSurfaceActive === 'function' && !checkSurfaceActive(false)) commitSurfaceHidden();
        }, 180);
      }
      return true;
    }
    cancelSurfaceHide();
    if (surfaceHidden) {
      // Renderer manages deferred return recovery when active; standalone callers recover here.
      if (!fromReturnCheck) return false;
      resumeFromHidden();
    } else if (surfaceGrace) {
      surfaceGrace = false;
    } else if (fromReturnCheck && rootEl?.style.display === 'none') {
      revealLayer();
    }
    return true;
  };

  const scheduleSurfaceCheck = () => {
    if (surfaceCheckRaf) return;
    surfaceCheckRaf = requestAnimationFrame(() => {
      surfaceCheckRaf = 0;
      syncSurfaceVisibility(true);
    });
  };

  const ensureObservers = () => {
    if (!themeObserver && typeof MutationObserver === 'function' && document.documentElement) {
      themeObserver = new MutationObserver(syncBlendMode);
      const options = { attributes: true, attributeFilter: ['class', 'data-theme', 'data-agy-theme', 'style'] };
      themeObserver.observe(document.documentElement, options);
      if (document.body) themeObserver.observe(document.body, options);
      // Late stylesheets can change computed colors without an attribute mutation.
      themeChecks = [250, 1200, 3000].map(ms => setTimeout(syncBlendMode, ms));
    }
    if (observedBody !== document.body) {
      domObserver?.disconnect();
      domObserver = null;
      candidatesByKind.clear();
    }
    if (!domObserver && typeof MutationObserver === 'function' && document.body) {
      domObserver = new MutationObserver(mutations => {
        if (typeof checkSurfaceActive === 'function') {
          const active = Boolean(checkSurfaceActive(false));
          if (!active || surfaceHidden || surfaceGrace) return;
        } else if (surfaceHidden || surfaceGrace) {
          return;
        }
        let needsClipUpdate = false;
        for (const mutation of mutations) {
          const target = mutation.target;
          if (rootEl?.contains(target)) continue;
          const changed = invalidateCandidates(mutation);
          if (needsClipUpdate) continue;
          if (mutation.attributeName === 'data-testid' && !changed) continue;
          needsClipUpdate = !target.closest?.('#agy-theme-bg-wallpaper, [data-agy-input-pet], [data-agy-capsule], [data-agy-capsule-subagent]');
        }
        if (needsClipUpdate) scheduleClipUpdate();
      });
      observedBody = document.body;
      domObserver.observe(observedBody, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: [
          ...candidateAttributes, 'hidden', 'aria-hidden', 'src', 'class', 'style',
          'data-state', 'data-open', 'data-closed', 'data-starting-style', 'data-ending-style',
          'data-popup-open', 'aria-expanded', 'data-pane-unfocused', 'data-agy-theme-composer-surface', 'data-agy-theme-dual-bubble', 'data-agy-theme-collapsed',
        ],
      });
    }
    if (!visibilityBound) {
      visibilityBound = true;
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('focus', onVisibilityChange);
      window.addEventListener('blur', onVisibilityChange);
      document.addEventListener('pointerdown', unlockSceneVideo, true);
      document.addEventListener('keydown', unlockSceneVideo, true);
    }
    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', scheduleClipUpdate, { passive: true });
      document.addEventListener('scroll', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('click', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('load', scheduleClipUpdate, true);
      document.addEventListener('toggle', scheduleClipUpdate, true);
      document.addEventListener('animationstart', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('animationend', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('animationcancel', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('transitionstart', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('transitionend', scheduleClipUpdate, { capture: true, passive: true });
      document.addEventListener('transitioncancel', scheduleClipUpdate, { capture: true, passive: true });
    }
  };

  const stopObservers = () => {
    themeObserver?.disconnect();
    themeObserver = null;
    themeChecks.forEach(id => clearTimeout(id));
    themeChecks = [];
    domObserver?.disconnect();
    domObserver = null;
    observedBody = null;
    candidatesByKind.clear();
    resizeObserver?.disconnect();
    resizeObserver = null;
    observedNodes.clear();
    if (visibilityBound) {
      visibilityBound = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onVisibilityChange);
      window.removeEventListener('blur', onVisibilityChange);
      document.removeEventListener('pointerdown', unlockSceneVideo, true);
      document.removeEventListener('keydown', unlockSceneVideo, true);
    }
    if (resizeBound) {
      resizeBound = false;
      window.removeEventListener('resize', scheduleClipUpdate);
      document.removeEventListener('scroll', scheduleClipUpdate, true);
      document.removeEventListener('click', scheduleClipUpdate, true);
      document.removeEventListener('load', scheduleClipUpdate, true);
      document.removeEventListener('toggle', scheduleClipUpdate, true);
      document.removeEventListener('animationstart', scheduleClipUpdate, true);
      document.removeEventListener('animationend', scheduleClipUpdate, true);
      document.removeEventListener('animationcancel', scheduleClipUpdate, true);
      document.removeEventListener('transitionstart', scheduleClipUpdate, true);
      document.removeEventListener('transitionend', scheduleClipUpdate, true);
      document.removeEventListener('transitioncancel', scheduleClipUpdate, true);
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    cancelSurfaceHide();
    if (surfaceCheckRaf) {
      cancelAnimationFrame(surfaceCheckRaf);
      surfaceCheckRaf = 0;
    }
  };

  const clearVisuals = () => {
    cancelSurfaceHide();
    cancelReveal();
    surfaceHidden = false;
    surfaceGrace = false;
    pendingMediaReplay = false;
    appliedSig = '';
    appliedMetaSig = '';
    if (pendingSlot) { disposeSlot(pendingSlot); pendingSlot = null; }
    if (activeSlot) { disposeSlot(activeSlot); activeSlot = null; }
    clearLegacyArtifacts();
    if (rootEl) {
      rootEl.remove();
      rootEl = null;
      layer = stage = outerGlassEl = innerBlurEl = rimSvg = rimPath = maskParts = null;
      lastPanePath = '';
      lastPaneBox = null;
    }
  };

  const replayFallbackIfNeeded = slot => {
    if (!slot || slot.disposed || !slot.needsFallbackReplay) return;
    slot.needsFallbackReplay = false;
    styleSlot(slot);
    if (slot === activeSlot) onPaletteMediaChanged?.();
    if (!slot.ready && !slot.videoUrl) {
      if (slot.spec.url) watchImageReady(slot, slot.image);
      else markSlotReady(slot);
    }
  };

  const reconcileSlots = () => {
    const targetId = specMediaId(targetSpec);
    if (pendingSlot && pendingSlot.mediaId === targetId) {
      pendingSlot.spec = { ...targetSpec, url: targetSpec.url || pendingSlot.spec.url || '' };
      if (pendingSlot.needsFallbackReplay) replayFallbackIfNeeded(pendingSlot);
      else styleSlot(pendingSlot);
      if (activeSlot && !activeSlot.disposed) {
        if (activeSlot.needsFallbackReplay) replayFallbackIfNeeded(activeSlot);
        else styleSlot(activeSlot);
      }
    } else if (!pendingSlot && activeSlot && activeSlot.mediaId === targetId) {
      activeSlot.spec = { ...targetSpec, url: targetSpec.url || activeSlot.spec.url || '' };
      if (activeSlot.needsFallbackReplay) {
        replayFallbackIfNeeded(activeSlot);
      } else if (activeSlot.waitingEngine && globalThis.WebWallGL?.mount && !activeSlot.sceneFailed && currentView?.fitMode !== 'tile') {
        upgradeWaitingSlot();
      } else {
        styleSlot(activeSlot);
      }
    } else {
      abortPending();
      const slot = createSlot(targetSpec);
      pendingSlot = slot;
      stage.append(slot.el);
      styleSlot(slot);
      if (activeSlot && !activeSlot.disposed) {
        if (activeSlot.needsFallbackReplay) replayFallbackIfNeeded(activeSlot);
        else styleSlot(activeSlot);
      }
    }
  };

  const render = (fromResume = false) => {
    clearLegacyArtifacts();
    const hasMedia = Boolean(targetSpec && (targetSpec.url || targetSpec.sceneUrl || targetSpec.videoUrl));
    const hasLayer = Boolean(currentView && hasMedia && (currentView.innerOpacity > 0 || currentView.outerOpacity > 0));
    if (!hasLayer) {
      stopObservers();
      clearVisuals();
      return;
    }
    ensureObservers();
    if (surfaceHidden && !fromResume) {
      pendingMediaReplay = true;
      return;
    }
    if (!baseStyleEl || !baseStyleEl.isConnected) {
      baseStyleEl = document.getElementById('agy-theme-bg-wallpaper-base-style') || document.createElement('style');
      baseStyleEl.id = 'agy-theme-bg-wallpaper-base-style';
      baseStyleEl.textContent = css;
      (document.head || document.documentElement).appendChild(baseStyleEl);
    }
    if (!rootEl || !rootEl.isConnected) {
      if (pendingSlot) { disposeSlot(pendingSlot); pendingSlot = null; }
      if (activeSlot) { disposeSlot(activeSlot); activeSlot = null; }
      rootEl = document.getElementById('agy-theme-bg-wallpaper') || document.createElement('div');
      rootEl.id = 'agy-theme-bg-wallpaper';
      rootEl.setAttribute('aria-hidden', 'true');
      rootEl.replaceChildren();

      layer = document.createElement('div');
      layer.className = 'agy-theme-bg-wp-layer';
      stage = document.createElement('div');
      stage.className = 'agy-theme-bg-wp-stage';
      outerGlassEl = document.createElement('div');
      outerGlassEl.className = 'agy-theme-bg-wp-outer-glass';
      innerBlurEl = document.createElement('div');
      innerBlurEl.className = 'agy-theme-bg-wp-inner-blur';
      rimSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      rimSvg.setAttribute('class', 'agy-theme-bg-wp-rim');
      rimSvg.setAttribute('aria-hidden', 'true');
      rimPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      rimPath.setAttribute('fill', 'none');
      rimSvg.append(rimPath);
      layer.append(stage, outerGlassEl, innerBlurEl, rimSvg);
      rootEl.append(layer);
      maskParts = createMask();
      if (document.body) document.body.appendChild(rootEl);
    }

    if (!fromResume && !syncSurfaceVisibility()) {
      pendingMediaReplay = true;
      return;
    }
    rootEl.setAttribute('data-agy-theme-active', 'true');
    syncBlendMode();
    if (!surfaceGrace) updateClipPaths();
    reconcileSlots();
    appliedSig = currentSig;
    appliedMetaSig = targetMetaSig;
    pendingMediaReplay = false;
    syncGlassGeometry();
  };

  const resumeFromHidden = () => {
    cancelSurfaceHide();
    cancelReveal();
    surfaceHidden = false;
    surfaceGrace = false;
    candidatesByKind.clear();
    const hasMedia = Boolean(targetSpec && (targetSpec.url || targetSpec.sceneUrl || targetSpec.videoUrl));
    const hasLayer = Boolean(currentView && hasMedia && (currentView.innerOpacity > 0 || currentView.outerOpacity > 0));
    if (!hasLayer) {
      stopObservers();
      clearVisuals();
      return;
    }
    if (pendingMediaReplay || !rootEl?.isConnected || appliedSig !== currentSig || appliedMetaSig !== targetMetaSig || (!activeSlot && !pendingSlot)) {
      render(true);
    } else {
      rootEl.setAttribute('data-agy-theme-active', 'true');
      syncBlendMode();
      updateClipPaths();
      syncGlassGeometry();
    }
    revealLayer();
    mediaWakeRaf = requestAnimationFrame(() => {
      mediaWakeRaf = 0;
      wakeSlots();
    });
  };

  return {
    apply(view, sig) {
      currentView = view && typeof view === 'object' ? view : null;
      currentSig = String(sig || '');
      render();
      return true;
    },
    applyWallpaper(key, url, kind = 'image', nextVideoUrl = '', nextSceneUrl = '', nextAudioUrl = '', nextSceneMeta = null) {
      const nextKey = String(key || '');
      if (!nextKey) {
        targetSpec = null;
        targetMetaSig = makeMetaSig(null);
        abortPending();
        if (activeSlot) { disposeSlot(activeSlot); activeSlot = null; }
        pendingMediaReplay = false;
        appliedMetaSig = targetMetaSig;
        render();
        return true;
      }
      const nextSpec = {
        key: nextKey,
        url: String(url || ''),
        kind,
        videoUrl: String(nextVideoUrl || ''),
        sceneUrl: String(nextSceneUrl || ''),
        sceneAssetsBase: String(nextSceneMeta?.assetsBase || ''),
        sceneProps: nextSceneMeta?.properties && typeof nextSceneMeta.properties === 'object' ? nextSceneMeta.properties : {},
        sceneFallbackVideoUrl: String(nextSceneMeta?.fallbackVideoUrl || ''),
        audioUrl: String(nextAudioUrl || ''),
      };
      const nextId = specMediaId(nextSpec);
      if (!nextSpec.url) {
        if (pendingSlot?.mediaId === nextId) nextSpec.url = pendingSlot.spec.url;
        else if (activeSlot?.mediaId === nextId) nextSpec.url = activeSlot.spec.url;
      }
      targetSpec = nextSpec;
      targetMetaSig = makeMetaSig(nextSpec);
      render();
      return true;
    },
    setSurfaceState(state) {
      if (state === 'hidden') {
        commitSurfaceHidden(false);
      } else if (state === 'grace') {
        cancelSurfaceHide();
        surfaceGrace = true;
      } else if (state === 'active') {
        if (surfaceHidden) resumeFromHidden();
        else {
          surfaceGrace = false;
          if (pendingMediaReplay) render(true);
        }
      }
    },
    resumeFromHidden,
    sync() {
      if (!currentView || !targetSpec || surfaceHidden || surfaceGrace) return;
      if (!rootEl?.isConnected) { render(); return; }
      if (!syncSurfaceVisibility()) return;
      syncBlendMode();
      scheduleClipUpdate();
      upgradeWaitingSlot();
      for (const slot of [activeSlot, pendingSlot]) {
        if (!slot || slot.disposed) continue;
        slot.scene?.pause(playbackPaused || currentView?.fitMode === 'tile');
        syncSlotVideoPlayback(slot);
      }
    },
    pause(value) {
      if (playbackPaused === value) return;
      playbackPaused = value;
      if (surfaceHidden) return;
      for (const slot of [activeSlot, pendingSlot]) {
        if (!slot || slot.disposed) continue;
        if (!value) slot.pauseRecoveryUsed = false;
        slot.scene?.pause(value || currentView?.fitMode === 'tile');
        syncSlotVideoPlayback(slot);
        syncSlotAudio(slot);
      }
    },
    paletteMedia() {
      if (!rootEl?.isConnected) return null;
      const slot = activeSlot && !activeSlot.disposed ? activeSlot : (pendingSlot && !pendingSlot.disposed ? pendingSlot : null);
      if (!slot) return null;
      const key = slot.spec.key;
      if (slot.video?.hasAttribute('src')) return { element: slot.video, key, kind: 'video', url: slot.videoUrl || slot.spec.sceneFallbackVideoUrl, poster: slot.spec.url };
      if (slot.scene?.ready() && currentView?.fitMode !== 'tile') {
        if (slot.spec.url) return { element: slot.image, key, kind: 'tile', url: slot.spec.url };
        return null;
      }
      if (slot.tile?.style.display === 'block' && slot.spec.url) return { element: slot.tile, key, kind: 'tile', url: slot.spec.url };
      if (slot.image?.hasAttribute('src')) return { element: slot.image, key, kind: 'image', url: slot.spec.url };
      return null;
    },
    state() {
      return {
        sig: currentSig,
        wallpaperKey: targetSpec?.key || '',
        metaSig: targetMetaSig,
        appliedSig,
        appliedMetaSig,
        surfaceHidden,
      };
    },
    dispose() {
      currentView = null;
      currentSig = '';
      targetSpec = null;
      targetMetaSig = '';
      stopObservers();
      clearVisuals();
      baseStyleEl?.remove();
      baseStyleEl = null;
    },
  };
}

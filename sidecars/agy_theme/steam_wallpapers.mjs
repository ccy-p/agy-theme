// Local Steam Wallpaper Engine (小红车) discovery and safe image/preview reader.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readdirSync, realpathSync, fstatSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, resolve, sep } from 'node:path';

const IMAGE_SIGNATURES = [
  ['image/png', 'png', buf => buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47],
  ['image/jpeg', 'jpg', buf => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff],
  ['image/webp', 'webp', buf => buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP'],
  ['image/gif', 'gif', buf => buf.length > 6 && buf.toString('latin1', 0, 4) === 'GIF8'],
];
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i;
const VIDEO_MIME_BY_EXT = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
const PREVIEW_FILE_RE = /^preview\.(png|jpe?g|webp|gif)$/i;
const WALLPAPER_ENGINE_APP_ID = '431960';
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_CACHE_MS = 5000;

function detectImageType(buf) {
  if (!Buffer.isBuffer(buf)) return null;
  for (const [mime, ext, match] of IMAGE_SIGNATURES) {
    if (match(buf)) return { mime, ext };
  }
  return null;
}

// Minimal header-only image dimension parser (zero dependencies).
export function parseImageDimensions(buf, mime) {
  try {
    if (!Buffer.isBuffer(buf) || buf.length < 16) return { width: 0, height: 0 };
    if (mime === 'image/png' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === 'image/gif' && buf.length >= 10) {
      return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    }
    if (mime === 'image/webp' && buf.length >= 30) {
      const chunk = buf.toString('latin1', 12, 16);
      if (chunk === 'VP8X' && buf.length >= 30) {
        return {
          width: 1 + buf.readUIntLE(24, 3),
          height: 1 + buf.readUIntLE(27, 3),
        };
      }
      if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
        return {
          width: buf.readUInt16LE(26) & 0x3fff,
          height: buf.readUInt16LE(28) & 0x3fff,
        };
      }
      if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
        const b1 = buf[21], b2 = buf[22], b3 = buf[23], b4 = buf[24];
        return {
          width: 1 + (((b2 & 0x3f) << 8) | b1),
          height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
        };
      }
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i += 1; continue; }
        while (i < buf.length && buf[i] === 0xff) i += 1;
        if (i >= buf.length) break;
        const marker = buf[i];
        i += 1;
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
        if (i + 2 > buf.length) break;
        const len = buf.readUInt16BE(i);
        if (len < 2 || i + len > buf.length) break;
        const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)
          || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
        if (isSof && i + 7 <= buf.length) {
          return { width: buf.readUInt16BE(i + 5), height: buf.readUInt16BE(i + 3) };
        }
        i += len;
      }
    }
  } catch {}
  return { width: 0, height: 0 };
}

function normalizeKey(p) {
  const full = resolve(p);
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

function addUniquePath(list, seen, candidate) {
  if (!candidate || typeof candidate !== 'string') return;
  const cleaned = candidate.trim().replace(/^"+|"+$/g, '');
  if (!cleaned) return;
  const full = resolve(cleaned);
  const key = normalizeKey(full);
  if (seen.has(key)) return;
  if (!existsSync(full)) return;
  seen.add(key);
  list.push(full);
}

function queryWindowsRegistryValue(keyPath, valueName) {
  try {
    const out = execFileSync('reg', ['query', keyPath, '/v', valueName], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const re = new RegExp(`^\\s*${valueName}\\s+REG_\\w+\\s+(.+)$`, 'im');
    const match = re.exec(out);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

function parseLibraryFoldersVdf(vdfPath) {
  try {
    const text = readBoundedFile(vdfPath, 4 * 1024 * 1024).toString('utf8');
    const out = [];
    const re = /"(?:path|\d+)"\s+"((?:\\.|[^"\\])*)"/gi;
    let match;
    while ((match = re.exec(text))) {
      const unescaped = match[1].replace(/\\\\/g, '\\').replace(/\\"/g, '"').trim();
      if (unescaped) out.push(unescaped);
    }
    return out;
  } catch {
    return [];
  }
}

function discoverSteamRoots() {
  const roots = [];
  const seen = new Set();
  if (process.platform === 'win32') {
    addUniquePath(roots, seen, queryWindowsRegistryValue('HKCU\\Software\\Valve\\Steam', 'SteamPath'));
    addUniquePath(roots, seen, queryWindowsRegistryValue('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'));
    addUniquePath(roots, seen, queryWindowsRegistryValue('HKLM\\SOFTWARE\\Valve\\Steam', 'InstallPath'));
    for (const drive of ['C', 'D', 'E', 'F', 'G', 'H']) {
      addUniquePath(roots, seen, `${drive}:\\Program Files (x86)\\Steam`);
      addUniquePath(roots, seen, `${drive}:\\Program Files\\Steam`);
      addUniquePath(roots, seen, `${drive}:\\Steam`);
      addUniquePath(roots, seen, `${drive}:\\STEAM`);
      addUniquePath(roots, seen, `${drive}:\\SteamLibrary`);
    }
  } else if (process.platform === 'darwin') {
    addUniquePath(roots, seen, join(homedir(), 'Library', 'Application Support', 'Steam'));
  } else {
    addUniquePath(roots, seen, join(homedir(), '.local', 'share', 'Steam'));
    addUniquePath(roots, seen, join(homedir(), '.steam', 'steam'));
  }

  return expandLibraries(roots);
}

function expandLibraries(roots) {
  const allLibs = [];
  const seenLibs = new Set();
  for (const root of roots) {
    addUniquePath(allLibs, seenLibs, root);
    for (const vdf of [join(root, 'config', 'libraryfolders.vdf'), join(root, 'steamapps', 'libraryfolders.vdf')]) {
      if (!existsSync(vdf)) continue;
      for (const lib of parseLibraryFoldersVdf(vdf)) {
        if (isAbsolute(lib)) addUniquePath(allLibs, seenLibs, lib);
      }
    }
  }
  return allLibs;
}

function safeResolveInside(baseDir, relPath) {
  if (typeof relPath !== 'string' || !relPath.trim() || isAbsolute(relPath)
      || /[:\0]/.test(relPath) || relPath.split(/[\\/]/).includes('..')) return '';
  const full = resolve(baseDir, relPath.trim());
  if (!normalizeKey(full).startsWith(normalizeKey(baseDir) + sep)) return '';
  try {
    const real = realpathSync.native(full);
    return normalizeKey(real) === normalizeKey(full) ? real : '';
  } catch { return ''; }
}

// Repeat the check at use time. A cached project directory can be replaced by a junction.
function checkedStat(filePath) {
  if (!filePath) throw new Error('missing path');
  const stat = statSync(filePath, { bigint: true });
  if (!stat.isFile() || stat.size <= 0n || normalizeKey(realpathSync.native(filePath)) !== normalizeKey(filePath)) throw new Error('invalid file');
  return stat;
}

function readBoundedFile(filePath, limit, headerOnly = false) {
  const stat = checkedStat(filePath);
  if (!headerOnly && stat.size > limit) throw new RangeError('size');
  const fd = openSync(filePath, 'r');
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size
        || normalizeKey(realpathSync.native(filePath)) !== normalizeKey(filePath)) throw new Error('changed');
    const buf = Buffer.allocUnsafe(Math.min(Number(stat.size), limit));
    let offset = 0;
    while (offset < buf.length) {
      const n = readSync(fd, buf, offset, buf.length - offset, offset);
      if (!n) throw new Error('truncated');
      offset += n;
    }
    return buf;
  } finally { closeSync(fd); }
}

function normalizeWallpaperType(rawType, mainFile) {
  const t = String(rawType || '').trim().toLowerCase();
  if (t === 'video' || t === 'scene' || t === 'web' || t === 'application') return t;
  if (typeof mainFile === 'string') {
    const ext = extname(mainFile).toLowerCase();
    if (['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi', '.wmv'].includes(ext)) return 'video';
    if (['.html', '.htm'].includes(ext)) return 'web';
    if (IMAGE_EXT_RE.test(ext)) return 'image';
    if (ext === '.pkg' || mainFile.toLowerCase() === 'scene.json') return 'scene';
  }
  return 'unknown';
}

function cleanTitle(value, fallback) {
  const s = String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return (s || fallback || 'wallpaper').slice(0, 120);
}

function readHeaderSlice(filePath, maxLen = 65536) {
  try {
    const slice = readBoundedFile(filePath, maxLen, true);
    return { size: statSync(filePath).size, slice, type: detectImageType(slice) };
  } catch { return null; }
}

function inspectWallpaperDir(dirPath, folderName, source) {
  let project = {};
  const projectPath = join(dirPath, 'project.json');
  try {
    const raw = readBoundedFile(projectPath, 4 * 1024 * 1024).toString('utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') project = parsed;
  } catch {}

  const declaredScene = normalizeWallpaperType(project.type, project.file) === 'scene';
  const packageFile = typeof project.file === 'string' && /\.pkg$/i.test(project.file)
    ? project.file : declaredScene ? 'scene.pkg' : '';
  const pkgPath = packageFile ? safeResolveInside(dirPath, packageFile) : '';
  const looseScene = declaredScene && !pkgPath ? safeResolveInside(dirPath, 'scene.json') : '';
  const sceneFile = pkgPath || looseScene;
  const hasScene = Boolean(sceneFile && statSync(sceneFile, { throwIfNoEntry:false })?.isFile());
  let previewPath = '';
  let imagePath = '';
  let videoPath = '';
  let videoExt = '';
  let videoSize = 0;
  let sourceKind = 'preview';

  // Detect playable video file (MP4/WebM/MOV) declared in project.json or in the wallpaper folder.
  if (typeof project.file === 'string' && VIDEO_EXT_RE.test(project.file)) {
    const candidate = safeResolveInside(dirPath, project.file);
    const vStat = candidate ? statSync(candidate, { throwIfNoEntry: false }) : null;
    if (vStat?.isFile() && vStat.size > 0) {
      videoPath = candidate;
      videoExt = extname(candidate).toLowerCase();
      videoSize = vStat.size;
    }
  }

  // Prefer the project's declared file if it is directly an image (highest quality).
  if (typeof project.file === 'string' && IMAGE_EXT_RE.test(project.file)) {
    const candidate = safeResolveInside(dirPath, project.file);
    if (candidate && statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
      imagePath = candidate;
      sourceKind = 'image';
    }
  }

  // Resolve project's declared preview image.
  if (typeof project.preview === 'string' && IMAGE_EXT_RE.test(project.preview)) {
    const candidate = safeResolveInside(dirPath, project.preview);
    if (candidate && statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
      previewPath = candidate;
    }
  }

  // Fallback: scan the wallpaper root for preview.* or any top-level image.
  if (!previewPath || !imagePath || (!videoPath && !project.file)) {
    try {
      const entries = readdirSync(dirPath, { withFileTypes: true }).filter(e => e.isFile());
      if (!previewPath) {
        const hit = entries.find(e => PREVIEW_FILE_RE.test(e.name));
        if (hit) previewPath = join(dirPath, hit.name);
      }
      if (!videoPath && !imagePath) {
        const vid = entries.find(e => VIDEO_EXT_RE.test(e.name));
        if (vid) {
          const vp = join(dirPath, vid.name);
          const vStat = statSync(vp, { throwIfNoEntry: false });
          if (vStat?.isFile() && vStat.size > 0) {
            videoPath = vp;
            videoExt = extname(vid.name).toLowerCase();
            videoSize = vStat.size;
          }
        }
      }
      if (!imagePath && previewPath) {
        imagePath = previewPath;
      } else if (!imagePath) {
        const img = entries.find(e => IMAGE_EXT_RE.test(e.name));
        if (img) {
          imagePath = join(dirPath, img.name);
          previewPath = img ? join(dirPath, img.name) : '';
          sourceKind = 'image';
        }
      }
    } catch {}
  }

  if (!previewPath) previewPath = imagePath;
  let info = readHeaderSlice(imagePath);
  if (!info?.type && previewPath !== imagePath) {
    imagePath = previewPath;
    sourceKind = 'preview';
    info = readHeaderSlice(imagePath);
  }
  if (!info?.type) {
    if (!videoPath && !hasScene) return null;
    imagePath = previewPath = '';
    info = { type: { mime: '', ext: '' }, size: 0 };
  }
  const dims = parseImageDimensions(info.slice, info.type.mime);
  const type = normalizeWallpaperType(project.type, project.file || videoPath);
  const safeFolder = folderName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
  // Preserve a readable prefix, but disambiguate Unicode and cross-library duplicates.
  const suffix = createHash('sha256').update(normalizeKey(dirPath)).digest('hex').slice(0, 16);
  const token = `we:${source}:${safeFolder}-${suffix}`;
  const isAnimated = info.type.ext === 'gif';
  const dirStat = statSync(dirPath, { throwIfNoEntry: false });

  return {
    meta: {
      token,
      id: folderName,
      hasImage: Boolean(imagePath),
      title: cleanTitle(project.title, folderName),
      type: sourceKind === 'image' && type === 'unknown' ? 'image' : type,
      source,
      sourceKind,
      ext: info.type.ext,
      mime: info.type.mime,
      size: info.size,
      width: dims.width,
      height: dims.height,
      isAnimated,
      hasScene,
      hasVideo: Boolean(videoPath),
      videoExt: videoExt ? videoExt.slice(1) : '',
      videoSize,
      mtimeMs: Math.round(dirStat?.mtimeMs || 0),
    },
    imagePath,
    previewPath,
    dirPath,
    sceneFile: hasScene ? sceneFile : '',
    looseRoot: hasScene && looseScene ? dirPath : '',
    projectPath,
    videoPath,
    videoExt,
    videoMime: videoExt ? (VIDEO_MIME_BY_EXT[videoExt] || 'video/mp4') : '',
    videoSize,
    mime: info.type.mime,
    ext: info.type.ext,
  };
}

export function createSteamWallpaperScanner({ maxBytes = DEFAULT_MAX_BYTES, cacheMs = DEFAULT_CACHE_MS, roots = null } = {}) {
  let cachedAt = 0;
  let cachedResult = null;
  const itemMap = new Map();
  const projectionCache = new Map();
  let fontsDirCache = { checkedAt: 0, value: '' };

  function scan({ refresh = false } = {}) {
    const now = Date.now();
    if (!refresh && cachedResult && now - cachedAt < cacheMs) {
      return cachedResult;
    }
    const steamPaths = roots ? expandLibraries(roots) : discoverSteamRoots();
    const wallpaperDirs = [];
    const seenDirs = new Set();
    const items = [];
    const nextMap = new Map();

    const scanGroup = (lib, relativeDir, source) => {
      const full = safeResolveInside(lib, relativeDir);
      if (!full) return;
      const key = normalizeKey(full);
      if (seenDirs.has(key) || !existsSync(full)) return;
      seenDirs.add(key);
      wallpaperDirs.push(full);
      let entries = [];
      try {
        entries = readdirSync(full, { withFileTypes: true }).filter(e => e.isDirectory());
      } catch { return; }
      for (const entry of entries) {
        let parsed;
        try {
          const projectDir = safeResolveInside(full, entry.name);
          if (projectDir) parsed = inspectWallpaperDir(projectDir, entry.name, source);
        } catch { continue; }
        if (!parsed || nextMap.has(parsed.meta.token)) continue;
        nextMap.set(parsed.meta.token, parsed);
        items.push(parsed.meta);
      }
    };

    for (const lib of steamPaths) {
      scanGroup(lib, join('steamapps', 'workshop', 'content', WALLPAPER_ENGINE_APP_ID), 'workshop');
      scanGroup(lib, join('steamapps', 'common', 'wallpaper_engine', 'projects', 'myprojects'), 'local');
    }
    for (const lib of steamPaths) {
      scanGroup(lib, join('steamapps', 'common', 'wallpaper_engine', 'projects', 'defaultprojects'), 'default');
    }

    // Sort: workshop first, then local, then default; newest first within each group.
    const sourceRank = { workshop: 0, local: 1, default: 2 };
    items.sort((a, b) => (sourceRank[a.source] ?? 9) - (sourceRank[b.source] ?? 9)
      || (b.mtimeMs - a.mtimeMs)
      || a.title.localeCompare(b.title));

    itemMap.clear();
    for (const [k, v] of nextMap) itemMap.set(k, v);
    if (refresh) fontsDirCache.checkedAt = 0;
    cachedAt = Date.now();
    cachedResult = {
      found: steamPaths.length > 0 && wallpaperDirs.length > 0,
      steamPaths,
      wallpaperDirs,
      items,
    };
    return cachedResult;
  }

  function ensureToken(token) {
    if (typeof token !== 'string' || !/^we:(workshop|local|default):[\w.-]{1,80}$/.test(token)) return null;
    if (!itemMap.has(token)) scan();
    return itemMap.get(token) || null;
  }

  function readPreview(token) {
    const entry = ensureToken(token);
    if (!entry) return '';
    try {
      const buf = readBoundedFile(entry.previewPath, 4 * 1024 * 1024);
      const type = detectImageType(buf);
      if (!type) return '';
      return `data:${type.mime};base64,${buf.toString('base64')}`;
    } catch {
      return '';
    }
  }

  function readItem(token, limitBytes = maxBytes) {
    const entry = ensureToken(token);
    if (!entry) return { error: 'not_found' };
    try {
      if (!entry.imagePath) return { error: 'not_found' };
      const buf = readBoundedFile(entry.imagePath, Math.min(limitBytes, maxBytes));
      const type = detectImageType(buf);
      if (!type) return { error: 'type' };
      const dims = parseImageDimensions(buf, type.mime);
      return {
        ok: true,
        token: entry.meta.token,
        name: `${entry.meta.title}.${type.ext}`,
        title: entry.meta.title,
        mime: type.mime,
        ext: type.ext,
        size: buf.length,
        width: dims.width,
        height: dims.height,
        isAnimated: type.ext === 'gif',
        sourceKind: entry.meta.sourceKind,
        type: entry.meta.type,
        dataUrl: `data:${type.mime};base64,${buf.toString('base64')}`,
      };
    } catch (error) {
      if (error instanceof RangeError) return { error: 'size' };
      return { error: 'read_failed' };
    }
  }

  function getVideoSource(token) {
    const entry = ensureToken(token);
    if (!entry || !entry.videoPath) return null;
    try {
      const stat = checkedStat(entry.videoPath);
      return {
        token: entry.meta.token,
        title: entry.meta.title,
        videoPath: entry.videoPath,
        ext: entry.videoExt.replace(/^\./, '') || 'mp4',
        mime: entry.videoMime || 'video/mp4',
        size: Number(stat.size),
      };
    } catch {
      return null;
    }
  }

  function getSceneSource(token) {
    const entry = ensureToken(token);
    if (!entry?.sceneFile) return null;
    try {
      const stat = checkedStat(entry.sceneFile);
      if (stat.size > 4n * 1024n * 1024n * 1024n) return null;
      const userProps = Object.create(null);
      const propertyDefs = Object.create(null);
      let localization = null;
      try {
        const project = JSON.parse(readBoundedFile(entry.projectPath, 4 * 1024 * 1024).toString('utf8').replace(/^\uFEFF/, ''));
        for (const [name, prop] of Object.entries(project.general?.properties || {}).slice(0, 256)) {
          if (!/^[A-Za-z_][\w.$-]{0,79}$/.test(name) || ['constructor','prototype','__proto__'].includes(name)) continue;
          if (['boolean', 'number', 'string'].includes(typeof prop?.value)) userProps[name] = prop.value;
          const isDefaultScheme = name.toLowerCase() === 'schemecolor' && prop?.text === 'ui_browse_properties_scheme_color';
          if (!isDefaultScheme && prop?.editable !== false && ['bool','boolean','combo','slider','color'].includes(prop?.type)) {
            propertyDefs[name] = prop;
          }
        }
        const rawLoc = project.general?.localization;
        if (rawLoc && typeof rawLoc === 'object' && !Array.isArray(rawLoc)) {
          const locKeys = Object.keys(rawLoc);
          const preferred = ['zh-chs', 'zh-cn', 'zh_cn', 'zh-hans', 'zh-cht', 'zh-tw'];
          const matchedKey = preferred.map(p => locKeys.find(k => k.toLowerCase() === p)).find(Boolean);
          const table = matchedKey ? rawLoc[matchedKey] : null;
          if (table && typeof table === 'object' && !Array.isArray(table)) {
            const safe = Object.create(null);
            let count = 0;
            for (const [k, v] of Object.entries(table)) {
              if (count >= 512) break;
              if (typeof k !== 'string' || typeof v !== 'string') continue;
              if (['constructor', 'prototype', '__proto__'].includes(k)) continue;
              const trimmed = v.trim().slice(0, 256);
              if (trimmed) { safe[k] = trimmed; count++; }
            }
            if (count > 0) localization = safe;
          }
        }
      } catch {}
      return { token, title:entry.meta.title, dirPath:entry.dirPath, pkgPath:entry.sceneFile, looseRoot:entry.looseRoot, size:Number(stat.size),
        mtimeMs:statSync(entry.sceneFile).mtimeMs, userProps, propertyDefs, localization, preview:readPreview(token) };
    } catch { return null; }
  }

  function getFontsDir({ refresh = false } = {}) {
    const now = Date.now();
    if (!refresh && fontsDirCache.checkedAt > 0) {
      if (fontsDirCache.value) {
        if (now - fontsDirCache.checkedAt < 15000) return fontsDirCache.value;
        try {
          if (statSync(fontsDirCache.value).isDirectory()) {
            fontsDirCache.checkedAt = now;
            return fontsDirCache.value;
          }
        } catch {}
      } else if (now - fontsDirCache.checkedAt < 60000) {
        return '';
      }
    }
    const steamPaths = roots ? expandLibraries(roots) : discoverSteamRoots();
    let found = '';
    for (const lib of steamPaths) {
      const fontsDir = safeResolveInside(lib, join('steamapps', 'common', 'wallpaper_engine', 'assets', 'fonts'));
      try {
        if (fontsDir && statSync(fontsDir).isDirectory()) { found = fontsDir; break; }
      } catch {}
    }
    fontsDirCache = { checkedAt: now, value: found };
    return found;
  }

  return { scan, readPreview, readItem, getVideoSource, getSceneSource, getFontsDir };

}

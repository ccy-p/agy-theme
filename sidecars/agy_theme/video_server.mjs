import { SCENE_ASSET_RE, SCENE_AUDIO_MIMES } from './scene/properties.mjs';
// Loopback-only, token-gated HTTP Range server for streaming local MP4/WebM wallpaper videos,
// read-only Steam Wallpaper Engine scene directories, and official font assets.
// Never accepts arbitrary file paths from HTTP requests; serves only registered opaque IDs.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { closeSync, createReadStream, fstatSync, openSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, isAbsolute, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';

const ALLOWED_VIDEO_MIMES = new Map([
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
  ['.m4v', 'video/mp4'],
]);

const FONT_EXTS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

const SCENE_MIME = new Map([
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.svg', 'image/svg+xml'],
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
  ['.m4v', 'video/mp4'],
  ['.pkg', 'application/octet-stream'],
  ['.tex', 'application/octet-stream'],
  ['.mdl', 'application/octet-stream'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.frag', 'text/plain; charset=utf-8'],
  ['.vert', 'text/plain; charset=utf-8'],
  ['.h', 'text/plain; charset=utf-8'],
  ['.glsl', 'text/plain; charset=utf-8'],
  ...SCENE_AUDIO_MIMES,
]);

function safeTokenMatch(a, b) {
  const ab = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  return ab.length === bb.length && ab.length > 0 && timingSafeEqual(ab, bb);
}

function normKey(p) {
  const full = resolve(p);
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

function resolveContainedFile(baseDir, rawRel, allowedExts = null) {
  if (!baseDir || !rawRel || rawRel.includes('\0')) return null;
  let decoded;
  try {
    decoded = rawRel.split('/').map(seg => decodeURIComponent(seg)).join('/');
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\') || decoded.includes(':')) return null;
  const parts = decoded.split('/');
  if (parts.some(seg => !seg || seg === '.' || seg === '..')) return null;
  const full = resolve(baseDir, ...parts);
  const baseKey = normKey(baseDir);
  if (!normKey(full).startsWith(baseKey + sep)) return null;
  if (allowedExts && !allowedExts.has(extname(full).toLowerCase())) return null;
  try {
    const real = realpathSync.native(full);
    if (!normKey(real).startsWith(normKey(baseDir) + sep)) return null;
    const stat = statSync(real, { bigint: true });
    if (!stat.isFile() || stat.size <= 0n || stat.size > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return {
      filePath: real,
      mime: SCENE_MIME.get(extname(real).toLowerCase()) || 'application/octet-stream',
      dev: stat.dev,
      ino: stat.ino,
      size: Number(stat.size),
    };
  } catch {
    return null;
  }
}

export function createVideoMediaServer() {
  let token = randomBytes(24).toString('hex');
  const entries = new Map();
  const scenes = new Map();
  const sceneDirs = new Map();
  const active = new Map();
  const leaseClients = new Set();
  let leasesClosing = false;
  let fontsRoot = '';
  let server = null;
  let port = 0;
  let starting = null;

  function parseRange(rangeHeader, totalSize) {
    if (!/^bytes=/i.test(rangeHeader)) return null;
    // A single contiguous range only. Never silently return part of a multipart request.
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader);
    if (!match || (!match[1] && !match[2])) return { invalid: true };
    let start = match[1] === '' ? null : Number(match[1]);
    let end = match[2] === '' ? null : Number(match[2]);
    if (end !== null && !Number.isSafeInteger(end)) return { invalid: true };
    if (start === null) {
      start = Math.max(0, totalSize - end);
      end = totalSize - 1;
    } else if (end === null) {
      end = totalSize - 1;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= totalSize || end < start) {
      return { invalid: true };
    }
    return { start, end: Math.min(end, totalSize - 1) };
  }

  function corsHeaders() {
    return {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range',
      'Cache-Control': 'no-store',
    };
  }

  function streamEntry(req, res, entry, activeKey) {
    let fd, stat;
    try {
      fd = openSync(entry.filePath, 'r');
      const opened = fstatSync(fd, { bigint: true });
      if (opened.dev !== entry.dev || opened.ino !== entry.ino || !opened.isFile()
          || realpathSync.native(entry.filePath) !== entry.filePath
          || opened.size <= 0n || opened.size > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('changed');
      stat = { size: Number(opened.size) };
    } catch {
      if (fd !== undefined) closeSync(fd);
      res.writeHead(404);
      res.end();
      return;
    }
    const commonHeaders = {
      'Content-Type': entry.mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
    };
    const range = parseRange(req.headers.range, stat.size);
    if (range?.invalid) {
      closeSync(fd);
      res.writeHead(416, { ...commonHeaders, 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : stat.size - 1;
    const length = end - start + 1;
    res.writeHead(range ? 206 : 200, {
      ...commonHeaders,
      'Content-Length': String(length),
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {}),
    });
    if (req.method === 'HEAD') {
      closeSync(fd);
      res.end();
      return;
    }
    // Read the verified descriptor, so a later rename cannot redirect the stream.
    const stream = createReadStream(entry.filePath, { fd, start, end });
    active.set(stream, activeKey);
    pipeline(stream, res, () => active.delete(stream));
  }

  function handleRequest(req, res) {
    const method = req.method || 'GET';
    const rawPath = String(req.url || '').split('?')[0];
    const lease = /^\/lease\/([a-f0-9]{48})$/.exec(rawPath);
    const match = /^\/video\/([a-f0-9]{48})\/(wp-[a-zA-Z0-9_-]{1,56})(\.[a-z0-9]+)$/.exec(rawPath);
    const scene = /^\/scene\/([a-f0-9]{48})\/(wp-[a-zA-Z0-9_-]{1,56})\/([a-f0-9]{16})\/([\w.-]+)$/.exec(rawPath);
    const sceneDir = /^\/we-scene\/([a-f0-9]{48})\/(wp-[a-zA-Z0-9_-]{1,56})\/([a-f0-9]{16})\/(.+)$/.exec(rawPath);
    const assetsIndex = /^\/we-assets\/([a-f0-9]{48})$/.exec(rawPath);
    const assetsFont = /^\/we-assets\/([a-f0-9]{48})\/we\/fonts\/(.+)$/.exec(rawPath);
    const matched = lease || match || scene || sceneDir || assetsIndex || assetsFont;
    if (!matched || !safeTokenMatch(matched[1], token)) {
      res.writeHead(403).end();
      return;
    }
    if (method === 'OPTIONS') {
      res.writeHead(204, lease ? { ...corsHeaders(), 'Access-Control-Allow-Private-Network': 'true' } : corsHeaders());
      res.end();
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' });
      res.end();
      return;
    }
    if (lease) {
      if (leasesClosing) { res.writeHead(503).end(); return; }
      const leaseHeaders = {
        ...corsHeaders(),
        'Access-Control-Allow-Private-Network': 'true',
        'Content-Type': 'text/event-stream; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      };
      if (method === 'HEAD') {
        res.writeHead(200, { ...leaseHeaders, 'Content-Length': '0' });
        res.end();
        return;
      }
      res.writeHead(200, { ...leaseHeaders, 'Connection': 'keep-alive' });
      res.setTimeout?.(0);
      req.socket?.setKeepAlive?.(true);
      res.write(':ok\n\n');
      leaseClients.add(res);
      const drop = () => leaseClients.delete(res);
      res.once('close', drop);
      res.once('error', drop);
      return;
    }
    if (assetsIndex) {
      if (!fontsRoot) { res.writeHead(404).end(); return; }
      const body = JSON.stringify({ ok: true, roots: [{ id: 'we' }] });
      res.writeHead(200, {
        ...corsHeaders(),
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Content-Length': String(Buffer.byteLength(body)),
      });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }
    if (assetsFont) {
      if (!fontsRoot) { res.writeHead(404).end(); return; }
      const entry = resolveContainedFile(fontsRoot, assetsFont[2], FONT_EXTS);
      if (!entry) { res.writeHead(404).end(); return; }
      return streamEntry(req, res, entry, '__fonts__');
    }
    if (sceneDir) {
      const registered = sceneDirs.get(sceneDir[2]);
      if (!registered || registered.revision !== sceneDir[3]) {
        res.writeHead(404).end();
        return;
      }
      const entry = resolveContainedFile(registered.rootDir, sceneDir[4]);
      if (!entry) { res.writeHead(404).end(); return; }
      return streamEntry(req, res, entry, sceneDir[2]);
    }
    const id = (match || scene)[2];
    const registered = scene && scenes.get(id);
    const entry = scene ? (registered?.revision === scene[3] ? registered.files.get(scene[4]) : null) : entries.get(id);
    if (!entry || (match && entry.ext !== match[3])) {
      res.writeHead(404).end();
      return;
    }
    return streamEntry(req, res, entry, id);
  }

  async function ensureStarted() {
    if (server && port > 0) return port;
    if (starting) return starting;
    starting = new Promise((resolve, reject) => {
      const srv = createServer(handleRequest);
      srv.once('error', err => {
        if (server === srv) server = starting = null;
        reject(err);
      });
      server = srv;
      srv.listen(0, '127.0.0.1', () => {
        if (server !== srv) { srv.close(); resolve(0); return; }
        const addr = srv.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        srv.unref?.();
        resolve(port);
      });
    });
    return starting;
  }

  async function register(id, filePath) {
    if (typeof id !== 'string' || !/^wp-[a-z0-9_-]{1,56}$/i.test(id)
        || typeof filePath !== 'string' || !isAbsolute(filePath)) return '';
    const ext = extname(filePath).toLowerCase();
    const mime = ALLOWED_VIDEO_MIMES.get(ext);
    if (!mime) return '';
    let stat;
    try {
      filePath = resolve(filePath);
      stat = statSync(filePath, { bigint: true });
      if (realpathSync.native(filePath) !== filePath) return '';
      if (!stat.isFile() || stat.size <= 0n) return '';
    } catch { return ''; }
    const previous = entries.get(id);
    if (!previous || previous.filePath !== filePath || previous.ino !== stat.ino || previous.dev !== stat.dev) {
      entries.delete(id);
      entries.set(id, { filePath, mime, ext, dev: stat.dev, ino: stat.ino });
    }
    const pending = entries.get(id);
    const p = await ensureStarted();
    if (!p || entries.get(id) !== pending) return '';
    return `http://127.0.0.1:${p}/video/${token}/${id}${ext}`;
  }

  async function registerScene(id, folder, names, key) {
    if (!/^wp-[a-z0-9_-]{1,56}$/i.test(id) || !isAbsolute(folder) || !names.length) return '';
    let scene = scenes.get(id);
    if (scene?.key !== key) {
      const files = new Map();
      for (const name of names) {
        if (!SCENE_ASSET_RE.test(name)) continue;
        const filePath = join(folder, name);
        try {
          const stat = statSync(filePath, { bigint: true });
          if (!stat.isFile() || stat.size <= 0n || realpathSync.native(filePath) !== filePath) continue;
          files.set(name, { filePath, mime: SCENE_MIME.get(extname(name).toLowerCase()), dev: stat.dev, ino: stat.ino });
        } catch {}
      }
      scene = { key, files, revision: createHash('sha256').update(key).digest('hex').slice(0, 16) };
      scenes.set(id, scene);
    }
    const p = await ensureStarted();
    return p && scenes.get(id) === scene ? `http://127.0.0.1:${p}/scene/${token}/${id}/${scene.revision}/` : '';
  }

  async function registerSceneDir(id, rootDir, key) {
    if (!/^wp-[a-z0-9_-]{1,56}$/i.test(id) || typeof rootDir !== 'string' || !isAbsolute(rootDir)) return '';
    let realRoot;
    try {
      const resolved = resolve(rootDir);
      realRoot = realpathSync.native(resolved);
      if (normKey(realRoot) !== normKey(resolved)) return '';
      if (!statSync(realRoot).isDirectory()) return '';
    } catch { return ''; }
    let entry = sceneDirs.get(id);
    if (entry?.key !== key || entry?.rootDir !== realRoot) {
      entry = { key, rootDir: realRoot, revision: createHash('sha256').update(`${key}:${realRoot}`).digest('hex').slice(0, 16) };
      sceneDirs.set(id, entry);
    }
    const p = await ensureStarted();
    return p && sceneDirs.get(id) === entry ? `http://127.0.0.1:${p}/we-scene/${token}/${id}/${entry.revision}` : '';
  }

  async function registerFontsRoot(dir) {
    if (typeof dir !== 'string' || !isAbsolute(dir)) return '';
    try {
      const resolved = resolve(dir);
      const real = realpathSync.native(resolved);
      if (normKey(real) !== normKey(resolved) || !statSync(real).isDirectory()) return '';
      fontsRoot = real;
    } catch { return ''; }
    const p = await ensureStarted();
    return p && fontsRoot ? `http://127.0.0.1:${p}/we-assets/${token}` : '';
  }

  function unregister(id) {
    if (id) {
      entries.delete(id);
      scenes.delete(id);
      sceneDirs.delete(id);
    } else {
      entries.clear();
      scenes.clear();
      sceneDirs.clear();
      fontsRoot = '';
    }
    for (const [stream, key] of active) if (!id || key === id) stream.destroy();
  }

  async function getLeaseUrl() {
    if (leasesClosing) return '';
    const p = await ensureStarted();
    return p && !leasesClosing ? `http://127.0.0.1:${p}/lease/${token}` : '';
  }

  function endLeases() {
    leasesClosing = true;
    for (const res of leaseClients) {
      try { res.end('event: shutdown\ndata: bye\n\n'); } catch { res.destroy(); }
    }
    leaseClients.clear();
  }

  function stop() {
    endLeases();
    unregister();
    token = randomBytes(24).toString('hex');
    if (server) {
      // A pending listen callback closes its own server when it sees the stale instance.
      if (port) server.close();
      server.closeAllConnections?.();
      server = null;
      port = 0;
      starting = null;
    }
  }

  return { register, registerScene, registerSceneDir, registerFontsRoot, getLeaseUrl, endLeases, unregister, stop, isRunning: () => Boolean(server && port > 0) };
}

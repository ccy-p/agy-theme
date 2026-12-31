// Zero-dependency GitHub Release checker and transactional backup/auto-updater for agy-theme.
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import * as nodeFs from 'node:fs';
import { dirname, isAbsolute, join, posix, resolve, sep } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import recovery from './bootstrap.cjs';

const { entryDigest, isUpdateEntry, readUpdateTransaction, recoverUpdateTransaction } = recovery;
const checkSyntax = promisify(execFile);

export const DEFAULT_REPO = 'ccy-p/agy-theme';
const ALLOWED_GITHUB_HOSTS = new Set(['api.github.com', 'codeload.github.com', 'github.com']);
const MAX_REDIRECTS = 5;
const MAX_API_BYTES = 2 * 1024 * 1024;
const MAX_ZIP_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_EXTRACTED_BYTES = 40 * 1024 * 1024;
const MAX_NOTES_LEN = 8000;
const MAX_BACKUPS = 3;

const ALLOWLIST_ENTRIES = Object.freeze([
  'plugin.json',
  'logo.svg',
  'README.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'LICENSES',
]);
const SIDECAR_DIR = 'sidecars/agy_theme';
const STABLE_FILES = ['bootstrap.cjs', 'sidecar.json'];

export const REQUIRED_RUNTIME_FILES = Object.freeze([
  'plugin.json',
  'logo.svg',
  'sidecars/agy_theme/sidecar.json',
  'sidecars/agy_theme/bootstrap.cjs',
  'sidecars/agy_theme/ambient_effects.mjs',
  'sidecars/agy_theme/bg_wallpaper.mjs',
  'sidecars/agy_theme/bubble_colors.mjs',
  'sidecars/agy_theme/composer_origin.mjs',
  'sidecars/agy_theme/gallery_routes.mjs',
  'sidecars/agy_theme/glass_materials.mjs',
  'sidecars/agy_theme/loopback_fetch.mjs',
  'sidecars/agy_theme/renderer_bridge.mjs',
  'sidecars/agy_theme/renderer.mjs',
  'sidecars/agy_theme/server.mjs',
  'sidecars/agy_theme/settings.mjs',
  'sidecars/agy_theme/sidebar_styles.mjs',
  'sidecars/agy_theme/sidebar.mjs',
  'sidecars/agy_theme/smart_palette.mjs',
  'sidecars/agy_theme/steam_picker_ui.mjs',
  'sidecars/agy_theme/steam_wallpapers.mjs',
  'sidecars/agy_theme/theme_studio.mjs',
  'sidecars/agy_theme/updater.mjs',
  'sidecars/agy_theme/video_server.mjs',
  'sidecars/agy_theme/wallpaper_scenes.mjs',
  'sidecars/agy_theme/scene/audio-runtime.mjs',
  'sidecars/agy_theme/scene/properties.mjs',
  'sidecars/agy_theme/scene/scene-runtime.mjs',
  'sidecars/agy_theme/vendor/material_color_utilities.iife.js',
  'sidecars/agy_theme/vendor/material_color_utilities.mjs',
  'sidecars/agy_theme/vendor/webwallgl.global.min.js',
  'sidecars/agy_theme/preset-avatars/manifest.json',
]);

const CRC32_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const WIN_ILLEGAL_RE = /[<>:"|?*\x00-\x1f]/;
const WIN_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function parseSemver(raw) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/.exec(String(raw || '').trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function isAllowedGitHubUrl(rawUrl, repo = DEFAULT_REPO, { allowLoopback = false } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || ''));
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (allowLoopback && (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
    return true;
  }
  if (u.protocol !== 'https:' || u.port !== '') return false;
  const host = u.hostname.toLowerCase();
  if (!ALLOWED_GITHUB_HOSTS.has(host)) return false;
  const pathLower = u.pathname.toLowerCase();
  const repoLower = repo.toLowerCase();
  if (host === 'api.github.com') return pathLower.startsWith(`/repos/${repoLower}/`);
  if (host === 'codeload.github.com') return pathLower.startsWith(`/${repoLower}/`);
  if (host === 'github.com') return pathLower.startsWith(`/${repoLower}/`);
  return false;
}

function isPinnedTagZipUrl(rawUrl, repo, tagName, { allowLoopback = false } = {}) {
  if (!isAllowedGitHubUrl(rawUrl, repo, { allowLoopback })) return false;
  const u = new URL(String(rawUrl));
  if (allowLoopback && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return true;
  const host = u.hostname.toLowerCase();
  const pathLower = u.pathname.toLowerCase();
  const repoLower = repo.toLowerCase();
  const tagLower = String(tagName || '').toLowerCase();
  if (!tagLower) return false;
  const encTag = encodeURIComponent(tagName).toLowerCase();
  if (host === 'api.github.com') {
    return pathLower === `/repos/${repoLower}/zipball/${tagLower}` ||
      pathLower === `/repos/${repoLower}/zipball/${encTag}`;
  }
  if (host === 'codeload.github.com') {
    return pathLower === `/${repoLower}/zip/refs/tags/${tagLower}` ||
      pathLower === `/${repoLower}/zip/refs/tags/${encTag}` ||
      pathLower === `/${repoLower}/legacy.zip/refs/tags/${tagLower}` ||
      pathLower === `/${repoLower}/legacy.zip/refs/tags/${encTag}`;
  }
  if (host === 'github.com') {
    return pathLower === `/${repoLower}/archive/refs/tags/${tagLower}.zip` ||
      pathLower === `/${repoLower}/archive/refs/tags/${encTag}.zip`;
  }
  return false;
}

function readBoundedResponse(response, limitBytes) {
  return (async () => {
    const len = Number(response.headers?.get?.('content-length') || 0);
    if (len > limitBytes) throw Object.assign(new Error('Response too large'), { code: 'invalid_zip' });
    const reader = response.body?.getReader?.();
    if (!reader) {
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length > limitBytes) throw Object.assign(new Error('Response too large'), { code: 'invalid_zip' });
      return buf;
    }
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > limitBytes) {
        try { await reader.cancel(); } catch {}
        throw Object.assign(new Error('Response too large'), { code: 'invalid_zip' });
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
  })();
}

function normalizeZipEntryName(rawName, { allowDir = false } = {}) {
  if (!rawName || rawName.includes('\0') || rawName.includes('\\')) return null;
  if (isAbsolute(rawName) || /^[A-Za-z]:/.test(rawName) || rawName.startsWith('/')) return null;
  const trimmed = allowDir && rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
  if (!trimmed) return null;
  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return null;
    if (WIN_ILLEGAL_RE.test(seg)) return null;
    if (seg.endsWith('.') || seg.endsWith(' ')) return null;
    if (WIN_RESERVED_RE.test(seg)) return null;
  }
  const normalized = posix.normalize(trimmed);
  if (!normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    return null;
  }
  return allowDir && rawName.endsWith('/') ? normalized + '/' : normalized;
}

export function extractZipSafely(zipBuf, destDir, fsOps = nodeFs) {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw Object.assign(new Error('Invalid zip buffer'), { code: 'invalid_zip' });
  }
  const minEocdOffset = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minEocdOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = zipBuf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === zipBuf.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset < 0) throw Object.assign(new Error('Missing ZIP EOCD'), { code: 'invalid_zip' });

  const diskNo = zipBuf.readUInt16LE(eocdOffset + 4);
  const cdDisk = zipBuf.readUInt16LE(eocdOffset + 6);
  const cdEntriesDisk = zipBuf.readUInt16LE(eocdOffset + 8);
  const cdEntryCount = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuf.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (diskNo !== 0 || cdDisk !== 0 || cdEntriesDisk !== cdEntryCount) {
    throw Object.assign(new Error('Multi-disk ZIP not supported'), { code: 'invalid_zip' });
  }
  if (cdEntryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw Object.assign(new Error('ZIP64 not supported'), { code: 'invalid_zip' });
  }
  const cdEnd = cdOffset + cdSize;
  if (cdOffset > eocdOffset || cdEnd !== eocdOffset) {
    throw Object.assign(new Error('Corrupt ZIP central directory'), { code: 'invalid_zip' });
  }

  const rawEntries = [];
  let cursor = cdOffset;
  for (let idx = 0; idx < cdEntryCount; idx++) {
    if (cursor + 46 > cdEnd || zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      throw Object.assign(new Error('Invalid ZIP central directory entry'), { code: 'invalid_zip' });
    }
    const flags = zipBuf.readUInt16LE(cursor + 8);
    const method = zipBuf.readUInt16LE(cursor + 10);
    const expectedCrc = zipBuf.readUInt32LE(cursor + 16);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const extAttr = zipBuf.readUInt32LE(cursor + 38);
    const localOffset = zipBuf.readUInt32LE(cursor + 42);
    const entryEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (entryEnd > cdEnd) {
      throw Object.assign(new Error('ZIP central directory entry truncated'), { code: 'invalid_zip' });
    }
    if ((flags & 1) !== 0) {
      throw Object.assign(new Error('Encrypted ZIP entry not supported'), { code: 'invalid_zip' });
    }
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
      throw Object.assign(new Error('ZIP64 entry not supported'), { code: 'invalid_zip' });
    }
    const rawName = zipBuf.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor = entryEnd;

    const isDir = rawName.endsWith('/');
    const cleanName = normalizeZipEntryName(rawName, { allowDir: true });
    if (!cleanName) {
      throw Object.assign(new Error('Unsafe ZIP entry path'), { code: 'invalid_zip' });
    }
    const unixMode = (extAttr >>> 16) & 0o170000;
    const isSymlink = unixMode === 0o120000;
    if (isDir || isSymlink) continue;
    rawEntries.push({ rawName, cleanName, method, expectedCrc, compSize, uncompSize, localOffset });
  }
  if (cursor !== cdEnd) {
    throw Object.assign(new Error('ZIP central directory trailing bytes'), { code: 'invalid_zip' });
  }
  if (rawEntries.length === 0 || rawEntries.length > MAX_FILES) {
    throw Object.assign(new Error('ZIP entry count out of bounds'), { code: 'invalid_zip' });
  }

  // Strip a single common top-level wrapper folder (standard GitHub zipball layout).
  const firstSegs = new Set(rawEntries.map(e => (e.cleanName.includes('/') ? e.cleanName.split('/')[0] : '')));
  const stripPrefix = firstSegs.size === 1 && !firstSegs.has('') ? [...firstSegs][0] + '/' : '';

  const destRoot = resolve(destDir);
  fsOps.mkdirSync(destRoot, { recursive: true });
  const seenLower = new Set();
  const extracted = [];
  let totalExtracted = 0;

  for (const entry of rawEntries) {
    const rel = stripPrefix && entry.cleanName.startsWith(stripPrefix)
      ? entry.cleanName.slice(stripPrefix.length)
      : entry.cleanName;
    const safeRel = normalizeZipEntryName(rel);
    if (!safeRel) {
      throw Object.assign(new Error('Unsafe stripped ZIP path'), { code: 'invalid_zip' });
    }
    const lowerKey = safeRel.toLowerCase();
    if (seenLower.has(lowerKey)) {
      throw Object.assign(new Error('Duplicate or case-colliding ZIP path'), { code: 'invalid_zip' });
    }
    seenLower.add(lowerKey);

    const targetPath = resolve(destRoot, ...safeRel.split('/'));
    if (!targetPath.startsWith(destRoot + sep)) {
      throw Object.assign(new Error('ZIP path escapes destination'), { code: 'invalid_zip' });
    }
    if (entry.localOffset + 30 > cdOffset || zipBuf.readUInt32LE(entry.localOffset) !== 0x04034b50) {
      throw Object.assign(new Error('Invalid ZIP local header'), { code: 'invalid_zip' });
    }
    const localMethod = zipBuf.readUInt16LE(entry.localOffset + 8);
    const localNameLen = zipBuf.readUInt16LE(entry.localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(entry.localOffset + 28);
    const localNameEnd = entry.localOffset + 30 + localNameLen;
    const dataStart = localNameEnd + localExtraLen;
    const dataEnd = dataStart + entry.compSize;
    if (localNameEnd > cdOffset || dataEnd > cdOffset) {
      throw Object.assign(new Error('ZIP entry truncated'), { code: 'invalid_zip' });
    }
    if (localMethod !== entry.method) {
      throw Object.assign(new Error('ZIP local/central method mismatch'), { code: 'invalid_zip' });
    }
    const localName = zipBuf.toString('utf8', entry.localOffset + 30, localNameEnd);
    if (localName !== entry.rawName) {
      throw Object.assign(new Error('ZIP local/central filename mismatch'), { code: 'invalid_zip' });
    }

    const compressed = zipBuf.subarray(dataStart, dataEnd);
    let data;
    if (entry.method === 0) {
      data = compressed;
    } else if (entry.method === 8) {
      data = inflateRawSync(compressed, { maxOutputLength: MAX_EXTRACTED_BYTES - totalExtracted });
    } else {
      throw Object.assign(new Error('Unsupported ZIP compression method'), { code: 'invalid_zip' });
    }
    if (data.length !== entry.uncompSize) {
      throw Object.assign(new Error('ZIP uncompressed size mismatch'), { code: 'invalid_zip' });
    }
    if (crc32(data) !== entry.expectedCrc) {
      throw Object.assign(new Error('ZIP CRC-32 mismatch'), { code: 'invalid_zip' });
    }
    totalExtracted += data.length;
    if (totalExtracted > MAX_EXTRACTED_BYTES) {
      throw Object.assign(new Error('ZIP extracted size exceeded'), { code: 'invalid_zip' });
    }
    fsOps.mkdirSync(dirname(targetPath), { recursive: true });
    fsOps.writeFileSync(targetPath, data);
    extracted.push(safeRel);
  }
  return { fileCount: extracted.length, extractedBytes: totalExtracted, files: extracted };
}

async function validateStagedPackage(stageDir, { pluginRoot, expectedVersion, currentVersion }) {
  const fail = reason => {
    throw Object.assign(new Error(reason), { code: 'invalid_zip' });
  };
  for (const rel of REQUIRED_RUNTIME_FILES) {
    const p = join(stageDir, ...rel.split('/'));
    if (!nodeFs.existsSync(p) || !nodeFs.statSync(p).isFile() || nodeFs.statSync(p).size <= 0) {
      fail(`Missing required file: ${rel}`);
    }
  }
  const stagedManifest = JSON.parse(nodeFs.readFileSync(join(stageDir, 'plugin.json'), 'utf8'));
  const updatedVersion = String(stagedManifest?.version || '').trim().replace(/^v/i, '');
  if (stagedManifest?.name !== 'agy-theme' || !parseSemver(updatedVersion)) {
    fail('Invalid staged plugin.json');
  }
  if (expectedVersion && updatedVersion !== expectedVersion) {
    fail(`Version mismatch: tag=${expectedVersion} manifest=${updatedVersion}`);
  }
  if (compareSemver(updatedVersion, currentVersion) <= 0) {
    fail('Staged version is not newer than current version');
  }

  const sidecar = JSON.parse(nodeFs.readFileSync(join(stageDir, 'sidecars/agy_theme/sidecar.json'), 'utf8'));
  if (sidecar?.command !== 'node' || !Array.isArray(sidecar?.args) ||
      sidecar.args.length !== 1 || sidecar.args[0] !== 'bootstrap.cjs') {
    fail('Invalid staged sidecar.json');
  }
  for (const filename of STABLE_FILES) {
    const rel = join(SIDECAR_DIR, filename);
    const installed = nodeFs.readFileSync(join(pluginRoot, rel));
    if (nodeFs.readFileSync(join(stageDir, rel)).equals(installed)) continue;
    if (filename === 'sidecar.json') {
      // The tag zipball has `node`; installed Windows packages keep `node.exe`.
      let manifest;
      try { manifest = JSON.parse(installed.toString('utf8')); } catch { /* Require manual update. */ }
      if (manifest?.command === 'node.exe' && isDeepStrictEqual({ ...manifest, command: 'node' }, sidecar)) continue;
    }
    throw Object.assign(Error(`Update changes the stable launch file: ${filename}`), { code: 'manual_update_required' });
  }

  // Verify preset-avatars manifest entries exist on disk.
  const avatarsDir = join(stageDir, 'sidecars/agy_theme/preset-avatars');
  const avatarManifest = JSON.parse(nodeFs.readFileSync(join(avatarsDir, 'manifest.json'), 'utf8'));
  if (Array.isArray(avatarManifest?.pairs)) {
    for (const pair of avatarManifest.pairs) {
      for (const field of ['userFile', 'aiFile']) {
        const fname = String(pair?.[field] || '');
        if (!fname || !normalizeZipEntryName(fname) || fname.includes('/')) {
          fail(`Invalid avatar filename in manifest: ${fname}`);
        }
        const ap = join(avatarsDir, fname);
        if (!nodeFs.existsSync(ap) || !nodeFs.statSync(ap).isFile() || nodeFs.statSync(ap).size <= 0) {
          fail(`Missing avatar asset: ${fname}`);
        }
      }
    }
  }

  // Optional release-manifest.json SHA-256 verification when present in archive.
  const relManifestPath = join(stageDir, 'release-manifest.json');
  if (nodeFs.existsSync(relManifestPath)) {
    const relManifest = JSON.parse(nodeFs.readFileSync(relManifestPath, 'utf8'));
    if (relManifest?.files && typeof relManifest.files === 'object') {
      for (const [rel, expectedHash] of Object.entries(relManifest.files)) {
        const safeRel = normalizeZipEntryName(rel);
        if (!safeRel || typeof expectedHash !== 'string') fail('Invalid release-manifest entry');
        const fp = join(stageDir, ...safeRel.split('/'));
        if (!nodeFs.existsSync(fp) || !nodeFs.statSync(fp).isFile()) fail(`Missing manifest file: ${safeRel}`);
        const actual = createHash('sha256').update(nodeFs.readFileSync(fp)).digest('hex');
        if (actual !== expectedHash.toLowerCase()) fail(`Checksum mismatch: ${safeRel}`);
      }
    }
  }

  // Parse required modules without importing or executing anything from the archive.
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  for (const rel of REQUIRED_RUNTIME_FILES.filter(file => /\.[cm]js$/.test(file))) {
    try {
      await checkSyntax(process.execPath, ['--check', join(stageDir, rel)], {
        timeout: 10000,
        windowsHide: true,
        env,
      });
    } catch {
      fail(`Staged syntax check failed: ${rel}`);
    }
  }
  return { updatedVersion };
}

function pruneBackups(backupsRoot, keep = MAX_BACKUPS, fsOps = nodeFs) {
  try {
    if (!fsOps.existsSync(backupsRoot)) return;
    const dirs = fsOps.readdirSync(backupsRoot, { withFileTypes: true })
      .filter(d => d.isDirectory() && d.name.startsWith('prev-'))
      .map(d => ({ name: d.name, path: join(backupsRoot, d.name), mtime: fsOps.statSync(join(backupsRoot, d.name)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const stale of dirs.slice(keep)) {
      fsOps.rmSync(stale.path, { recursive: true, force: true });
    }
  } catch {}
}

export function createUpdater({
  pluginRoot,
  dataDirectory,
  repo = DEFAULT_REPO,
  apiUrl = `https://api.github.com/repos/${repo}/releases/latest`,
  fetchImpl = globalThis.fetch,
  allowLoopback = false,
  fsOps = nodeFs,
} = {}) {
  let updating = false;

  function getCurrentVersion() {
    try {
      const pkg = JSON.parse(fsOps.readFileSync(join(pluginRoot, 'plugin.json'), 'utf8'));
      if (parseSemver(pkg?.version)) return String(pkg.version).trim().replace(/^v/i, '');
    } catch {}
    return '0.0.0';
  }

  async function fetchSafe(url, { timeoutMs = 10000, accept = 'application/vnd.github+json', limitBytes = MAX_API_BYTES, tagName } = {}) {
    let current = String(url || '');
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isAllowedGitHubUrl(current, repo, { allowLoopback }) ||
          (tagName && !isPinnedTagZipUrl(current, repo, tagName, { allowLoopback }))) {
        throw Object.assign(new Error('Blocked disallowed update URL'), { code: 'invalid_source' });
      }
      const response = await fetchImpl(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: accept,
          'User-Agent': `agy-theme/${getCurrentVersion()}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers?.get?.('location');
        if (!loc || hop === MAX_REDIRECTS) {
          throw Object.assign(new Error('Invalid redirect while updating'), { code: 'network' });
        }
        current = new URL(loc, current).href;
        continue;
      }
      if (response.status === 404) throw Object.assign(new Error('No release found'), { code: 'no_release' });
      if (response.status === 403 || response.status === 429) {
        throw Object.assign(new Error('GitHub API rate limit reached'), { code: 'rate_limited' });
      }
      if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { code: 'network' });
      return readBoundedResponse(response, limitBytes);
    }
    throw Object.assign(new Error('Too many redirects'), { code: 'network' });
  }

  async function checkForUpdate() {
    const currentVersion = getCurrentVersion();
    try {
      const buf = await fetchSafe(apiUrl, { timeoutMs: 10000, accept: 'application/vnd.github+json', limitBytes: MAX_API_BYTES });
      const data = JSON.parse(buf.toString('utf8'));
      const tagName = String(data?.tag_name || '').trim();
      const latestParsed = parseSemver(tagName);
      if (!latestParsed) return { error: 'no_release' };
      const latestVersion = tagName.replace(/^v/i, '');
      const rawHtmlUrl = String(data?.html_url || '');
      const htmlUrl = isAllowedGitHubUrl(rawHtmlUrl, repo, { allowLoopback })
        ? rawHtmlUrl
        : `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`;
      const rawZipUrl = String(data?.zipball_url || '');
      const zipUrl = isPinnedTagZipUrl(rawZipUrl, repo, tagName, { allowLoopback }) ? rawZipUrl : '';
      return {
        ok: true,
        currentVersion,
        latestVersion,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        tagName,
        title: String(data?.name || tagName).slice(0, 120),
        publishedAt: String(data?.published_at || ''),
        htmlUrl,
        notes: String(data?.body || '').replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTES_LEN),
        zipUrl,
      };
    } catch (err) {
      const code = err?.code;
      if (['no_release', 'rate_limited', 'invalid_source', 'network', 'invalid_zip'].includes(code)) {
        return { error: code };
      }
      return { error: 'network' };
    }
  }

  async function applyUpdate({ expectedTag } = {}) {
    if (updating) return { error: 'update_busy', rolledBack: true, needsManualRecovery: false };
    updating = true;
    const currentVersion = getCurrentVersion();
    const stamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14) + '-' + randomBytes(4).toString('hex');
    const stageDir = join(pluginRoot, '.agy-update-stage-' + stamp);
    const oldHoldDir = join(pluginRoot, '.agy-update-old-' + stamp);
    const backupsRoot = join(dataDirectory, 'update-backups');
    const backupName = 'prev-' + currentVersion + '-' + stamp;
    const backupDir = join(backupsRoot, backupName);
    const txPath = join(backupsRoot, 'active-tx.json');
    const txTemp = join(backupsRoot, 'tx-' + stamp + '.tmp');
    const cleanup = path => {
      try { fsOps.rmSync(path, { recursive: true, force: true }); } catch {}
    };
    let journalPublished = false;

    try {
      if (fsOps.existsSync(txPath)) {
        let previousBackup;
        try { previousBackup = readUpdateTransaction(dataDirectory, fsOps)?.backupDir; } catch {}
        return { error: 'rollback_incomplete', needsManualRecovery: true, backupDir: previousBackup };
      }
      const info = await checkForUpdate();
      if (info.error) return { error: info.error };
      if (!info.hasUpdate) return { error: 'already_latest', currentVersion };
      if (!expectedTag || info.tagName !== expectedTag) return { error: 'version_changed' };
      if (!info.zipUrl || !isPinnedTagZipUrl(info.zipUrl, repo, info.tagName, { allowLoopback })) {
        return { error: 'invalid_source' };
      }

      const zipBuf = await fetchSafe(info.zipUrl, {
        timeoutMs: 25000,
        accept: 'application/octet-stream, application/zip, */*',
        limitBytes: MAX_ZIP_BYTES,
        tagName: info.tagName,
      });
      extractZipSafely(zipBuf, stageDir, fsOps);
      const { updatedVersion } = await validateStagedPackage(stageDir, {
        pluginRoot,
        expectedVersion: info.latestVersion,
        currentVersion,
      });
      const rootEntries = ALLOWLIST_ENTRIES.filter(entry => entry !== 'plugin.json' && fsOps.existsSync(join(stageDir, entry)));
      const sidecarEntries = fsOps.readdirSync(join(stageDir, SIDECAR_DIR))
        .filter(name => !STABLE_FILES.includes(name))
        .map(name => SIDECAR_DIR + '/' + name);
      const entries = [];
      try {
        if (getCurrentVersion() !== currentVersion) return { error: 'version_changed' };
        fsOps.mkdirSync(backupDir, { recursive: true });
        for (const entry of [...ALLOWLIST_ENTRIES, 'sidecars']) {
          const target = join(pluginRoot, entry);
          if (!fsOps.existsSync(target)) continue;
          const before = entryDigest(target, fsOps);
          const backup = join(backupDir, entry);
          fsOps.cpSync(target, backup, { recursive: true, force: true });
          if (entryDigest(backup, fsOps) !== before) throw Error('Backup verification failed for ' + entry);
        }
        for (const entry of [...rootEntries, ...sidecarEntries, 'plugin.json']) {
          if (!isUpdateEntry(entry)) throw Error('Unsupported staged entry');
          const target = join(pluginRoot, entry);
          const before = fsOps.existsSync(target) ? entryDigest(target, fsOps) : null;
          const after = entryDigest(join(stageDir, entry), fsOps);
          if (before === after) continue;
          if (before !== null && entryDigest(join(backupDir, entry), fsOps) !== before) {
            throw Error('Installed files changed while taking backup: ' + entry);
          }
          entries.push({ entry, before, after });
        }
      } catch (error) {
        cleanup(backupDir);
        return { error: 'backup_failed', rolledBack: true, detail: error.message };
      }

      try {
        // Publish the complete record without clobbering another updater's journal.
        fsOps.writeFileSync(txTemp, JSON.stringify({
          schemaVersion: 1,
          pid: process.pid,
          stamp,
          backupName,
          fromVersion: currentVersion,
          toVersion: updatedVersion,
          entries,
        }, null, 2), { flag: 'wx', flush: true });
        fsOps.linkSync(txTemp, txPath);
        journalPublished = true;
        cleanup(txTemp);
      } catch (error) {
        cleanup(backupDir);
        return { error: 'apply_failed', rolledBack: true, detail: error.message };
      }

      try {
        for (const { entry, before } of entries) {
          const target = join(pluginRoot, entry);
          const staged = join(stageDir, entry);
          // The host must always be able to discover bootstrap.cjs, even after a process exit.
          // plugin.json is a single file: atomically replace it without moving it out first.
          if (before !== null && entry !== 'plugin.json') {
            const held = join(oldHoldDir, entry);
            fsOps.mkdirSync(dirname(held), { recursive: true });
            fsOps.renameSync(target, held);
          }
          fsOps.renameSync(staged, target);
        }
        const completed = recoverUpdateTransaction(pluginRoot, dataDirectory, { fsOps });
        if (completed?.status !== 'committed') throw Error('Installed files failed update verification');
      } catch (error) {
        try {
          const recovered = recoverUpdateTransaction(pluginRoot, dataDirectory, { fsOps, preferRollback: true });
          if (!recovered || recovered.status === 'rolled_back') {
            return { error: 'apply_failed', rolledBack: true, needsManualRecovery: false, backupDir, detail: error.message };
          }
          return { error: 'rollback_incomplete', rolledBack: false, needsManualRecovery: true,
            backupDir, rollbackErrors: recovered.errors, detail: error.message };
        } catch (recoveryError) {
          return { error: 'rollback_incomplete', rolledBack: false, needsManualRecovery: true,
            backupDir, detail: recoveryError.message };
        }
      }

      pruneBackups(backupsRoot, MAX_BACKUPS, fsOps);
      return { ok: true, previousVersion: currentVersion, updatedVersion, tagName: info.tagName,
        backupDir, restartRequired: true };
    } catch (error) {
      const code = error?.code;
      if (['no_release', 'rate_limited', 'invalid_source', 'network', 'invalid_zip', 'manual_update_required'].includes(code)) {
        return { error: code, detail: String(error.message || '').slice(0, 200) };
      }
      return { error: 'apply_failed', detail: String(error.message || '').slice(0, 200) };
    } finally {
      cleanup(txTemp);
      if (!journalPublished) cleanup(stageDir);
      updating = false;
    }
  }

  return { getCurrentVersion, checkForUpdate, applyUpdate };
}

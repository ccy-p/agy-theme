'use strict';

// This entry point and sidecar.json stay in place during self-updates.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { homedir } = require('node:os');
const { dirname, join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const sidecarPrefix = 'sidecars/agy_theme/';
const stableFiles = new Set(['bootstrap.cjs', 'sidecar.json']);
const rootFiles = new Set(['plugin.json', 'logo.svg', 'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'LICENSES']);
const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function isUpdateEntry(entry) {
  if (rootFiles.has(entry)) return true;
  if (typeof entry !== 'string' || !entry.startsWith(sidecarPrefix)) return false;
  const name = entry.slice(sidecarPrefix.length);
  return /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name) && !name.endsWith('.') && !stableFiles.has(name);
}

function entryDigest(path, fsOps = fs) {
  const hash = createHash('sha256');
  function visit(file, rel) {
    const stat = fsOps.lstatSync(file);
    if (stat.isDirectory()) {
      hash.update(JSON.stringify(['dir', rel]) + '\n');
      for (const name of fsOps.readdirSync(file).sort()) visit(join(file, name), `${rel}/${name}`);
    } else if (stat.isFile()) {
      const fileHash = createHash('sha256').update(fsOps.readFileSync(file)).digest('hex');
      hash.update(JSON.stringify(['file', rel, fileHash]) + '\n');
    } else {
      throw Error(`Unsupported update entry: ${rel}`);
    }
  }
  visit(path, '.');
  return hash.digest('hex');
}

function matches(path, digest, fsOps) {
  return digest === null ? !fsOps.existsSync(path) : fsOps.existsSync(path) && entryDigest(path, fsOps) === digest;
}

function readUpdateTransaction(dataDirectory, fsOps = fs) {
  const backupsRoot = join(dataDirectory, 'update-backups');
  const marker = join(backupsRoot, 'active-tx.json');
  if (!fsOps.existsSync(marker)) return null;
  const data = JSON.parse(fsOps.readFileSync(marker, 'utf8'));
  if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.pid) || data.pid <= 0 ||
      !/^[0-9]{14}-[a-z0-9]{4,16}$/.test(data.stamp) || typeof data.backupName !== 'string' ||
      !/^prev-[a-zA-Z0-9.+-]+$/.test(data.backupName) || !data.backupName.endsWith(`-${data.stamp}`) ||
      !Array.isArray(data.entries) || !data.entries.length || data.entries.length > 500 ||
      !data.entries.every(rec => isUpdateEntry(rec?.entry) && (rec.before === null || isHash(rec.before)) && isHash(rec.after)) ||
      new Set(data.entries.map(rec => rec.entry.toLowerCase())).size !== data.entries.length) {
    throw Error('Invalid update transaction record. Keep it and restore from an independent backup.');
  }
  return { ...data, marker, backupDir: join(backupsRoot, data.backupName) };
}

function recoverUpdateTransaction(pluginRoot, dataDirectory, { fsOps = fs, preferRollback = false } = {}) {
  const tx = readUpdateTransaction(dataDirectory, fsOps);
  if (!tx) return null;
  const heldRoot = join(pluginRoot, `.agy-update-old-${tx.stamp}`);
  const stageRoot = join(pluginRoot, `.agy-update-stage-${tx.stamp}`);
  const restoredRoot = join(pluginRoot, `.agy-update-restore-${tx.stamp}`);
  const errors = [];
  const matchLive = (rec, digest) => {
    try { return matches(join(pluginRoot, rec.entry), digest, fsOps); } catch { return false; }
  };
  const keepNew = !preferRollback && tx.entries.every(rec => matchLive(rec, rec.after));
  if (!keepNew) {
    for (const rec of [...tx.entries].reverse()) {
      if (matchLive(rec, rec.before)) continue;
      const live = join(pluginRoot, rec.entry);
      const held = join(heldRoot, rec.entry);
      const backup = join(tx.backupDir, rec.entry);
      const restored = join(restoredRoot, rec.entry);
      try {
        if (rec.before === null) {
          fsOps.rmSync(live, { recursive: true, force: true });
        } else if (matches(held, rec.before, fsOps)) {
          fsOps.rmSync(live, { recursive: true, force: true });
          try { fsOps.renameSync(held, live); } catch {
            restoreBackup();
          }
        } else {
          restoreBackup();
        }
        if (!matchLive(rec, rec.before)) throw Error('Restored content does not match previous version');
      } catch (error) {
        errors.push(`${rec.entry}: ${error.message}`);
      }

      function restoreBackup() {
        if (!matches(backup, rec.before, fsOps)) throw Error('Verified backup is unavailable');
        fsOps.mkdirSync(dirname(restored), { recursive: true });
        fsOps.rmSync(restored, { recursive: true, force: true });
        fsOps.cpSync(backup, restored, { recursive: true, force: true });
        if (!matches(restored, rec.before, fsOps)) throw Error('Backup copy failed verification');
        if (rec.entry !== 'plugin.json') fsOps.rmSync(live, { recursive: true, force: true });
        fsOps.renameSync(restored, live);
      }
    }
  }
  if (errors.length) return { status: 'incomplete', backupDir: tx.backupDir, errors };
  fsOps.rmSync(tx.marker, { force: true });
  for (const dir of [heldRoot, stageRoot, restoredRoot]) {
    try { fsOps.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  return { status: keepNew ? 'committed' : 'rolled_back', backupDir: tx.backupDir };
}

async function start() {
  const pluginRoot = resolve(__dirname, '../..');
  const dataDirectory = join(homedir(), '.gemini', 'config', 'agy-theme');
  const tx = readUpdateTransaction(dataDirectory);
  if (tx) {
    let writerAlive = true;
    try { process.kill(tx.pid, 0); } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      writerAlive = false;
    }
    if (writerAlive) throw Error(`Previous updater is still running. Backup: ${tx.backupDir}`);
    const result = recoverUpdateTransaction(pluginRoot, dataDirectory);
    if (result?.status === 'incomplete') {
      throw Error(`Update recovery incomplete. Backup: ${result.backupDir}. ${result.errors.join(' | ')}`);
    }
  }
  process.argv[1] = join(__dirname, 'server.mjs');
  await import(pathToFileURL(process.argv[1]).href);
}

module.exports = { entryDigest, isUpdateEntry, readUpdateTransaction, recoverUpdateTransaction };
if (require.main === module) {
  start().catch(error => {
    console.error('[agy-theme]', error.message);
    process.exitCode = 1;
  });
}

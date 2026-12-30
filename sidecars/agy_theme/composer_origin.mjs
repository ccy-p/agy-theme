import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loopbackFetch } from './loopback_fetch.mjs';

const isValidPort = port => Number.isInteger(port) && port >= 1 && port <= 65535;

function readDaemonHub(root, httpPort) {
  const daemonDir = join(root, 'daemon');
  const parseValid = file => {
    try {
      const hub = JSON.parse(readFileSync(join(daemonDir, file), 'utf8'));
      if (hub?.httpPort === httpPort && isValidPort(hub.httpPort)) {
        return hub;
      }
    } catch {}
    return null;
  };
  const direct = parseValid('hub_' + httpPort + '.json');
  if (direct) return direct;
  let files;
  try { files = readdirSync(daemonDir).filter(name => /^ls_[0-9a-f]+\.json$/i.test(name)).sort(); }
  catch { return null; }
  for (const name of files) {
    const hub = parseValid(name);
    if (hub) return hub;
  }
  return null;
}

export function createComposerOriginResolver(productRoots = [], env = process.env, now = Date.now) {
  let session;
  return async function composerOrigin() {
    const address = env.ANTIGRAVITY_LS_ADDRESS, token = env.ANTIGRAVITY_CSRF_TOKEN;
    const match = /^(127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(address || '');
    if (!match || +match[2] > 65535 || !token) { session = null; return null; }
    const httpPort = +match[2];
    for (const root of productRoots) {
      const hub = readDaemonHub(root, httpPort);
      if (!hub) continue;
      const origins = Object.freeze([
        new URL('http://127.0.0.1:' + hub.httpPort).origin,
        ...(isValidPort(hub.httpsPort) ? [new URL('https://127.0.0.1:' + hub.httpsPort).origin] : []),
      ]);
      const originKey = origins.join('|');
      if (!session || session.address !== address || session.token !== token || session.originKey !== originKey || session.pid !== hub.pid) {
        session = { address, token, originKey, origins, pid: hub.pid, verified: false, retryAt: 0, delay: 4000 };
      }
      if (session.verified) return session.origins;
      if (now() < session.retryAt) return null;
      // The hub and the sidecar use distinct credentials. Ask the LS itself;
      // never send the sidecar credential to a redirected or non-loopback URL.
      try {
        const res = await loopbackFetch('http://' + match[1] + ':' + match[2] + '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-codeium-csrf-token': token },
          body: '{}', redirect: 'error', signal: AbortSignal.timeout(3000),
        });
        await res.body?.cancel();
        if (res.ok) { session.verified = true; return session.origins; }
      } catch { /* A starting or unavailable LS is not proof of identity. */ }
      session.retryAt = now() + session.delay;
      session.delay = Math.min(60_000, session.delay * 2);
      return null;
    }
    session = null;
    return null;
  };
}

// Native/explicit port files still work. SSH bridges publish one record per
// tunnel instead of overwriting the native file or another desktop's record.
export function readCdpPorts(portFile) {
  const files = [portFile];
  try {
    const records = portFile + '.d';
    for (const name of readdirSync(records).sort()) {
      if (/^[1-9]\d{0,4}\.\d+$/.test(name)) files.push(join(records, name));
    }
  } catch {}
  const ports = new Set();
  let foundFile = false;
  for (const file of files) {
    try {
      const port = readFileSync(file, 'utf8').split(/\r?\n/)[0].trim();
      foundFile = true;
      if (/^\d{1,5}$/.test(port) && +port >= 1 && +port <= 65535) ports.add(String(+port));
    } catch {}
  }
  return { ports: [...ports], foundFile };
}


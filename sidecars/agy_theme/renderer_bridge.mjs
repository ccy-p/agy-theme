import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { buildRendererBundle, loadWebWallGlBundle } from './renderer.mjs';
import { createComposerOriginResolver, readCdpPorts } from './composer_origin.mjs';
import { loopbackFetch } from './loopback_fetch.mjs';

function productRoots(env) {
  if (env.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    for (let directory = resolve(env.ANTIGRAVITY_EXECUTABLE_DATA_DIR); directory !== dirname(directory); directory = dirname(directory)) {
      if (basename(directory) === 'sidecar_data') return [dirname(directory)];
    }
  }
  return ['antigravity', 'antigravity-ide', 'antigravity-cli'].map(name => join(homedir(), '.gemini', name));
}

function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const origin = new URL(target.url).origin;
  const session = { ws, context: null };
  let requestId = 0;
  let frameId;
  const close = () => {
    for (const finish of pending.values()) finish(null);
    pending.clear();
    ws.close();
  };
  const ready = new Promise(resolve => {
    const timer = setTimeout(() => { close(); resolve(false); }, 3000);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(true); }, { once:true });
    ws.addEventListener('close', () => { clearTimeout(timer); resolve(false); }, { once:true });
  });
  ws.addEventListener('error', close);
  ws.addEventListener('close', () => {
    session.context = null;
    for (const finish of pending.values()) finish(null);
  });
  ws.addEventListener('message', event => {
    try {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.executionContextCreated') {
        const ctx = message.params.context;
        if (ctx.auxData?.isDefault && ctx.auxData.frameId === frameId) session.context = ctx.origin === origin ? ctx.uniqueId : null;
      } else if (message.method === 'Runtime.executionContextsCleared') {
        session.context = null;
        session.injectedContext = null;
        session.webWallGlState = null;
        session.installed = null;
        session.lastApply = null;
      } else if (message.method === 'Runtime.executionContextDestroyed') {
        const destroyed = message.params.executionContextUniqueId;
        if (destroyed === session.context) session.context = null;
        if (destroyed === session.injectedContext) session.injectedContext = null;
        if (session.webWallGlState?.context === destroyed) session.webWallGlState = null;
        if (destroyed === session.installed) {
          session.installed = null;
          session.lastApply = null;
        }
      }
      pending.get(message.id)?.(message.result);
    } catch {}
  });
  const command = (method, params = {}, timeoutMs = 3000) => new Promise(resolve => {
    if (ws.readyState !== WebSocket.OPEN) return resolve(null);
    const id = ++requestId;
    const finish = value => { clearTimeout(timer); pending.delete(id); resolve(value); };
    const timer = setTimeout(() => finish(null), timeoutMs);
    pending.set(id, finish);
    try { ws.send(JSON.stringify({ id, method, params })); } catch { finish(null); }
  });
  session.init = async () => {
    if (!await ready) return false;
    frameId = (await command('Page.getFrameTree'))?.frameTree?.frame?.id;
    return Boolean(frameId && await command('Runtime.enable'));
  };
  session.evaluate = async (expression, context = session.context, timeoutMs = 3000) => {
    if (!context || session.context !== context) return null;
    const result = await command('Runtime.evaluate', { expression, uniqueContextId: context, returnByValue: true }, timeoutMs);
    if (result?.exceptionDetails) throw Error('Theme renderer evaluation failed');
    return result?.result?.value;
  };
  session.close = close;
  return session;
}

export function startRendererBridge({ readPayload, readColors, updateColors, forget, onStatus,
  env = process.env, portFile = join(env.APPDATA || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort'),
  composerOrigin = createComposerOriginResolver(productRoots(env), env) }) {
  const bundle = buildRendererBundle();
  let webWallGlCode = null;
  const sessions = new Map();
  let stopped = false;
  let polling;
  let scanAfter = 0;
  let targets = [];
  async function scan() {
    const { ports } = readCdpPorts(portFile);
    const allowed = await composerOrigin();
    if (!allowed?.length || !ports.length) return [];
    const all = await Promise.allSettled(ports.map(async port => {
      const response = await loopbackFetch('http://127.0.0.1:' + port + '/json/list', { redirect:'error', signal:AbortSignal.timeout(2000) });
      const list = await response.json();
      return list.filter(target => {
        if (target.type !== 'page' || typeof target.id !== 'string' || !URL.canParse(target.url) || !URL.canParse(target.webSocketDebuggerUrl)) return false;
        const ws = new URL(target.webSocketDebuggerUrl);
        return allowed.includes(new URL(target.url).origin) && ws.origin === 'ws://127.0.0.1:' + port &&
          ws.pathname === '/devtools/page/' + target.id && !ws.username && !ws.password && !ws.search && !ws.hash;
      });
    }));
    return all.flatMap(item => item.status === 'fulfilled' ? item.value : []);
  }
  async function retire(url, session) {
    sessions.delete(url);
    try {
      forget(url);
      if (!session.injectedContext) return true;
      const cleaned = await session.evaluate(
        '(() => { const renderer = globalThis.__agyThemeRenderer; return !renderer || renderer.dispose() !== false; })()',
        session.injectedContext
      );
      return cleaned === true || !session.injectedContext;
    } catch {
      return false;
    } finally {
      session.close();
    }
  }
  async function update(target) {
    if (stopped) return false;
    const url = target.webSocketDebuggerUrl;
    let session = sessions.get(url);
    if (session?.ws.readyState !== WebSocket.OPEN) {
      if (session && !await retire(url, session)) console.warn('[agy-theme] Renderer cleanup unconfirmed after disconnect');
      if (stopped) return false;
      session = attach(target);
      sessions.set(url, session);
      if (!await session.init()) { await retire(url, session); return false; }
    }
    const context = session.context;
    if (!context || stopped) return false;
    const run = expression => session.evaluate(expression, context);
    if (session.installed !== context) {
      session.injectedContext = context;
      if (!await run(bundle.code) || stopped) return false;
      session.installed = context;
      session.lastApply = null;
    }
    const state = await run(`(() => {
      const renderer = globalThis.__agyThemeRenderer;
      return renderer?.touchBridge() ? renderer.state() : null;
    })()`);
    if (stopped) return false;
    if (!state) {
      session.installed = null;
      session.lastApply = null;
      return false;
    }
    const pending = await run('globalThis.__agyThemeRenderer?.pendingColors()');
    if (stopped) return false;
    if (pending?.patches?.length) {
      updateColors(pending.patches);
      await run('globalThis.__agyThemeRenderer?.ackColors(' + JSON.stringify(pending.rev) + ')');
    }
    if (stopped) return false;
    const payload = await readPayload(url, state);
    if (stopped) return false;
    if (state.hasWebWallGl) {
      session.webWallGlState = { context, instanceId: state.instanceId, count: 0, after: 0, injecting: false, ready: true };
    }
    const wantWebWallGl = payload.media?.sceneEngine === 'webwallgl' && !state.hasWebWallGl;
    if (wantWebWallGl) {
      const cur = session.webWallGlState;
      if (!cur || cur.context !== context || cur.instanceId !== state.instanceId || cur.ready) {
        session.webWallGlState = { context, instanceId: state.instanceId, count: 0, after: 0, injecting: false, ready: false };
      }
    }
    const next = {
      ...payload,
      colors:readColors(state.conversationId),
      conversationId:state.conversationId,
      expectedInstance:state.instanceId,
      expectedViewRevision:state.viewRevision,
      expectedLegacyWallpaper:state.legacyWallpaper,
    };
    // A media key identifies its image bytes; unchanged media omits dataUrl.
    const media = next.media && {
      key:next.media.key, kind:next.media.kind, videoUrl:next.media.videoUrl,
      fallbackVideoUrl:next.media.fallbackVideoUrl, sceneUrl:next.media.sceneUrl,
      sceneEngine:next.media.sceneEngine, sceneAssetsBase:next.media.sceneAssetsBase,
      sceneProps:next.media.sceneProps, audioUrl:next.media.audioUrl,
    };
    const signature = JSON.stringify({ ...next, media, hasWebWallGl: Boolean(state.hasWebWallGl) });
    const expectedKey = state.legacyWallpaper ? '' : media?.key || '';
    const wallpaperCurrent = state.wallpaper?.wallpaperKey === expectedKey && state.wallpaper?.sig === next.sig;
    if (session.context !== context) return false;
    let applied = false;
    if (state.ready && state.wallpaperMountIntact && wallpaperCurrent &&
        session.lastApply?.context === context && session.lastApply.signature === signature) {
      applied = true;
    } else {
      session.lastApply = null;
      applied = await run('globalThis.__agyThemeRenderer?.apply(' + JSON.stringify(next) + ')') === true;
      if (applied && session.context === context) session.lastApply = { context, signature };
    }
    // Inject WebWallGL asynchronously after delivering fallback media so cold start never stalls.
    if (wantWebWallGl && !stopped && session.context === context) {
      const injectState = session.webWallGlState;
      const backoffs = [3000, 8000, 20000];
      if (injectState && !injectState.ready && !injectState.injecting && injectState.count < backoffs.length && Date.now() >= injectState.after) {
        injectState.injecting = true;
        if (webWallGlCode === null) webWallGlCode = loadWebWallGlBundle();
        const targetInstance = state.instanceId;
        void session.evaluate(webWallGlCode + ';Boolean(globalThis.WebWallGL?.mount)', context, 10000)
          .then(ok => {
            if (session.webWallGlState !== injectState || session.context !== context || injectState.instanceId !== targetInstance) return;
            if (ok === true) {
              injectState.ready = true;
              injectState.count = 0;
              injectState.after = 0;
              session.lastApply = null;
            } else {
              injectState.after = Date.now() + backoffs[injectState.count];
              injectState.count++;
            }
          })
          .catch(() => {
            if (session.webWallGlState !== injectState || session.context !== context || injectState.instanceId !== targetInstance) return;
            injectState.after = Date.now() + backoffs[Math.min(injectState.count, backoffs.length - 1)];
            injectState.count++;
          })
          .finally(() => {
            if (session.webWallGlState === injectState) injectState.injecting = false;
          });
      }
    }
    return applied;
  }
  const inFlight = new Map();
  const lastOutcomes = new Map();
  let scanning = false;
  function reportStatus() {
    const active = new Set(targets.map(target => target.webSocketDebuggerUrl));
    let count = 0;
    for (const url of active) if (lastOutcomes.get(url) === true) count++;
    onStatus({ count, targets: targets.length });
  }
  async function tick() {
    if (Date.now() >= scanAfter && !scanning) {
      scanning = true;
      try {
        targets = await scan();
        scanAfter = Date.now() + 3500;
      } finally {
        scanning = false;
      }
    }
    if (stopped) return;
    const active = new Set(targets.map(target => target.webSocketDebuggerUrl));
    for (const url of [...lastOutcomes.keys()]) if (!active.has(url)) lastOutcomes.delete(url);
    const removed = [...sessions].filter(([url]) => !active.has(url));
    if (removed.length) {
      const retired = await Promise.all(removed.map(([url, session]) => retire(url, session)));
      if (retired.includes(false)) console.warn('[agy-theme] Renderer cleanup unconfirmed for removed targets');
    }
    // Run each window independently so one stalled CDP target cannot starve healthy windows' lease heartbeats.
    for (const target of targets) {
      const url = target.webSocketDebuggerUrl;
      if (inFlight.has(url) || stopped) continue;
      const job = update(target)
        .then(ok => { lastOutcomes.set(url, Boolean(ok)); })
        .catch(() => { lastOutcomes.set(url, false); })
        .finally(() => {
          inFlight.delete(url);
          if (!stopped) reportStatus();
        });
      inFlight.set(url, job);
    }
    reportStatus();
  }
  const startTick = () => {
    if (!polling && !stopped) polling = tick().catch(() => onStatus({ count:0, targets:0 })).finally(() => { polling = null; });
  };
  const timer = setInterval(startTick, 950);
  startTick();
  let stopping;
  return () => {
    if (stopping) return stopping;
    stopped = true;
    clearInterval(timer);
    stopping = (async () => {
      try {
        await polling;
        await Promise.allSettled([...inFlight.values()]);
      } finally {
        const results = await Promise.all([...sessions].map(([url, session]) => retire(url, session)));
        const unconfirmed = results.filter(result => !result).length;
        if (unconfirmed) console.warn('[agy-theme] Renderer cleanup unconfirmed:', unconfirmed);
      }
    })();
    return stopping;
  };
}

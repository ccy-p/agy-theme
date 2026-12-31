// Regression suite for the agy-theme plugin.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const pluginRoot = resolve(import.meta.dirname, '..');
const modDir = join(pluginRoot, 'sidecars', 'agy_theme');

const { buildRendererBundle } = await import(new URL('../sidecars/agy_theme/renderer.mjs', import.meta.url));
const { buildSidebar } = await import(new URL('../sidecars/agy_theme/sidebar.mjs', import.meta.url));
const { createThemeService, renderPreferences } = await import(new URL('../sidecars/agy_theme/server.mjs', import.meta.url));
const { createBgWallpaperStore } = await import(new URL('../sidecars/agy_theme/bg_wallpaper.mjs', import.meta.url));
const { createAvatarStore } = await import(new URL('../sidecars/agy_theme/bubble_colors.mjs', import.meta.url));
const { createSteamWallpaperScanner } = await import(new URL('../sidecars/agy_theme/steam_wallpapers.mjs', import.meta.url));
const { extractProjectControls } = await import(new URL('../sidecars/agy_theme/scene/properties.mjs', import.meta.url));
const { normalizeSettings, validateSettings } = await import(new URL('../sidecars/agy_theme/settings.mjs', import.meta.url));
const { createSceneAudioRuntime } = await import(new URL('../sidecars/agy_theme/scene/audio-runtime.mjs', import.meta.url));
const { mountSceneCanvas } = await import(new URL('../sidecars/agy_theme/scene/scene-runtime.mjs', import.meta.url));
const { createVideoMediaServer } = await import(new URL('../sidecars/agy_theme/video_server.mjs', import.meta.url));
const { compareSemver, createUpdater, extractZipSafely, isAllowedGitHubUrl } = await import(new URL('../sidecars/agy_theme/updater.mjs', import.meta.url));
const { createServer: createHttpServer } = await import('node:http');
const { deflateRawSync } = await import('node:zlib');

const bundle = buildRendererBundle();
const sidebarHtml = buildSidebar();
new vm.Script(bundle.code);
const inlineScript = sidebarHtml.match(/<script>([\s\S]+)<\/script>/);
assert.ok(inlineScript, 'sidebar inline script missing');
new vm.Script(inlineScript[1]);

if (process.argv.includes('--bundle')) {
  process.stdout.write(JSON.stringify({ code: bundle.code, hash: bundle.hash, sidebar: sidebarHtml }));
  process.exit(0);
}

const checks = [];
const test = async (name, fn) => {
  await fn();
  checks.push(name);
};

const dir = mkdtempSync(join(tmpdir(), 'agy-webwallgl-test-'));
try {
  await test('sidecar SDK loads normally, falls back for a missing bare package and propagates SDK errors', () => {
    const root = join(dir, 'sdk-测试 space');
    const sidecar = join(root, 'sidecar');
    cpSync(modDir, sidecar, { recursive: true });
    const host = join(root, '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk');
    const local = join(sidecar, 'node_modules', 'sidecar_sdk');
    mkdirSync(host, { recursive: true });
    const fakeSdk = source => `export class SidecarApp {
      source = '${source}'; page() {} api() {} run() {}
    }`;
    writeFileSync(join(host, 'index.mjs'), fakeSdk('host'));

    const runPanel = expression => {
      const env = { ...process.env, HOME: root, USERPROFILE: root };
      delete env.NODE_OPTIONS;
      delete env.NODE_PATH;
      execFileSync(process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict';
        import { startPanel } from ${JSON.stringify(pathToFileURL(join(sidecar, 'server.mjs')).href)};
        const start = () => startPanel({}, { ANTIGRAVITY_SIDECAR_WEB_PORT: '1', ANTIGRAVITY_SIDECAR_UI_TOKEN: 'test' });
        ${expression}
      `], { cwd: sidecar, env, windowsHide: true });
    };
    runPanel("assert.equal((await start()).source, 'host');");

    mkdirSync(local, { recursive: true });
    writeFileSync(join(local, 'package.json'), '{"name":"sidecar_sdk","exports":"./index.mjs"}');
    writeFileSync(join(local, 'index.mjs'), fakeSdk('local'));
    runPanel("assert.equal((await start()).source, 'local');");
    writeFileSync(join(local, 'index.mjs'), "import './missing-sdk-dependency.mjs';");
    runPanel(`await assert.rejects(start, error => error.code === 'ERR_MODULE_NOT_FOUND' &&
      error.message.includes('missing-sdk-dependency.mjs'));`);
    writeFileSync(join(local, 'index.mjs'), "throw new Error('SDK initialization failed');");
    runPanel("await assert.rejects(start, /SDK initialization failed/);");
  });

  // 1. Settings normalization & unified bubble preferences
  await test('settings legacy aliases & unified bubble preferences', () => {
    const n = normalizeSettings({ glassMode: 'liquid2', composerMaterial: 'acrylic2', bgScenePost: 'low', bgBlur: 6 });
    assert.equal(n.glassMode, 'liquid');
    assert.equal(n.composerMaterial, 'acrylic');
    assert.equal(n.bgScenePost, 'medium');
    assert.equal(n.bgInnerBlur, 6);
    assert.equal(n.bgOuterBlur, 6);
    const rp = renderPreferences({
      bubblePreset: 'violet', bubbleUserRadius: -1, bubbleAiRadius: 16,
      bubbleUserTail: false, bubbleAiTail: true, bubbleUserOpacity: 25, bubbleAiOpacity: 85,
    });
    assert.equal(rp.bubbleUserRadius, 16);
    assert.equal(rp.bubbleAiRadius, 16);
    assert.equal(rp.bubbleUserTail, true);
    assert.equal(rp.bubbleAiTail, true);
    assert.equal(rp.bubbleUserOpacity, -1);
    assert.equal(rp.bubbleAiOpacity, -1);
    assert.equal(validateSettings({ __proto__: { x: 1 }, bgWallpaper: 'wp-ok_1' }).x, undefined);
  });

  // 2. P0-2: getFontsDir caching (warm hit < 2ms, missing TTL, explicit refresh)
  await test('steam getFontsDir caches found & missing results', () => {
    const steamRoot = join(dir, 'steam-root');
    const fontsDir = join(steamRoot, 'steamapps', 'common', 'wallpaper_engine', 'assets', 'fonts');
    mkdirSync(fontsDir, { recursive: true });
    const scanner = createSteamWallpaperScanner({ roots: [steamRoot] });
    const first = scanner.getFontsDir();
    assert.ok(first.toLowerCase().endsWith('assets\\fonts') || first.toLowerCase().endsWith('assets/fonts'));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) assert.equal(scanner.getFontsDir(), first);
    const dt = performance.now() - t0;
    assert.ok(dt < 20, `20 cached getFontsDir calls took ${dt.toFixed(2)}ms`);

    // Missing directory is cached without error
    const emptyScanner = createSteamWallpaperScanner({ roots: [join(dir, 'missing-root')] });
    assert.equal(emptyScanner.getFontsDir(), '');
    const t1 = performance.now();
    assert.equal(emptyScanner.getFontsDir(), '');
    assert.ok(performance.now() - t1 < 10);

    // Explicit refresh clears cache
    rmSync(fontsDir, { recursive: true, force: true });
    assert.equal(scanner.getFontsDir({ refresh: true }), '');
  });

  // 3. P2-1: Scene property edits keep sceneUrl stable (no remount churn)
  await test('scene property update preserves sceneUrl revision', async () => {
    const sDir = join(dir, 'scene-rev');
    const srcDir = join(sDir, 'scene-src');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(join(srcDir, 'scene.json'), '{}');
    const store = createBgWallpaperStore(sDir);
    const added = await store.addScene({
      token: 'we:local:TestScene-0001', title: 'TestScene', dirPath: srcDir,
      pkgPath: join(srcDir, 'scene.json'), size: 2, mtimeMs: 1,
      userProps: { rain: true }, propertyDefs: { rain: { type: 'bool', text: 'Rain', value: true } },
      localization: null, preview: '',
    });
    const svc = createThemeService(sDir, { steamRoots: [] });
    try {
      svc.settings({ patch: { bgWallpaperEnabled: true, bgWallpaper: added.item.id } }, {});
      const p1 = await svc.readPayload('w1', { conversationId: 'c1', active: true });
      await store.addScene({
        token: 'we:local:TestScene-0001', dirPath: srcDir,
        propertyDefs: { rain: { type: 'bool', text: 'Rain', value: true } },
        userProps: { rain: true }, localization: null,
      }, { id: added.item.id, name: 'rain', value: false });
      const p2 = await svc.readPayload('w1', { conversationId: 'c1', active: true });
      assert.ok(p1.media?.sceneUrl);
      assert.equal(p1.media.sceneUrl, p2.media.sceneUrl, 'sceneUrl must remain stable on property edit');
      assert.equal(p2.media.sceneProps.rain, false);
      assert.notEqual(p1.media.key, p2.media.key, 'media key tracks property revision');
    } finally {
      svc.stopVideo();
    }
  });

  // 4. Media server Range 206/416/403, 8s warm handover, immediate delete 404, export isolation
  await test('video server Range 206/416/403, warm handover, delete 404, export isolation', async () => {
    const vDir = join(dir, 'video-svc');
    mkdirSync(vDir, { recursive: true });
    const mp4 = join(vDir, 'demo.mp4');
    writeFileSync(mp4, '0123456789ABCDEF');
    const store = createBgWallpaperStore(vDir);
    const { item } = store.addVideo({ name: 'demo.mp4', videoPath: mp4 });
    const svc = createThemeService(vDir, { steamRoots: [] });
    try {
      svc.settings({ patch: { bgWallpaperEnabled: true, bgWallpaper: item.id } }, {});
      const p1 = await svc.readPayload('w1', { conversationId: 'c1', active: true });
      const r206 = await fetch(p1.media.videoUrl, { headers: { Range: 'bytes=2-5' } });
      assert.equal(r206.status, 206);
      assert.equal(r206.headers.get('content-range'), 'bytes 2-5/16');
      assert.equal(await r206.text(), '2345');

      const r416 = await fetch(p1.media.videoUrl, { headers: { Range: 'bytes=99-100' } });
      assert.equal(r416.status, 416);
      await r416.text();

      const r403 = await fetch(p1.media.videoUrl.replace(/\/video\/[a-f0-9]{48}\//, '/video/' + '0'.repeat(48) + '/'));
      assert.equal(r403.status, 403);
      await r403.text();

      // Switch off -> warm URL remains alive inside 8s window
      svc.settings({ patch: { bgWallpaper: 'none' } }, {});
      await svc.readPayload('w1', { conversationId: 'c1', active: true });
      const rWarm = await fetch(p1.media.videoUrl, { headers: { Range: 'bytes=0-1' } });
      assert.equal(rWarm.status, 206);
      await rWarm.text();

      // Export isolation for tip/sidebar/local keys
      svc.settings({ dismissTip: 'forever' }, {});
      const saved = svc.theme({ action: 'save', name: 'T' }, { conversationId: 'c1' });
      const exp = svc.theme({ action: 'export', id: saved.selected }, { conversationId: 'c1' });
      for (const k of ['wallpaperTipDismissed', 'bgWallpaper', 'sidebarThemeColor', 'sidebarCardFinish', 'sidebarWallpaperCap']) {
        assert.equal(k in exp.style, false, `${k} must not leak into export`);
      }

      // Immediate unregister on remove
      svc.settings({ patch: { bgWallpaper: item.id } }, {});
      const p2 = await svc.readPayload('w1', { conversationId: 'c1', active: true });
      const rm = svc.galleryApi({ action: 'remove', id: item.id }, { conversationId: 'c1' });
      assert.equal(rm.items.length, 0);
      const rGone = await fetch(p2.media.videoUrl, { headers: { Range: 'bytes=0-1' } });
      assert.equal(rGone.status, 404);
      await rGone.text();
    } finally {
      svc.stopVideo();
    }
  });

  // 5. Builtin 4 avatar pairs CRUD & localization & legacy themes.json
  await test('avatar pairs CRUD, scene zh-cn localization, legacy themes.json', () => {
    const avStore = createAvatarStore(join(dir, 'av-crud'));
    assert.equal(avStore.listPairs().length, 4);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=';
    const created = avStore.savePair({ label: '回归组', userName: '甲', aiName: '乙', userDataUrl: png, aiDataUrl: png });
    assert.equal(created.pairs.length, 5);
    assert.equal(avStore.movePair(created.savedId, 'up').pairs[3].id, created.savedId);
    assert.equal(avStore.deletePair(created.savedId).pairs.length, 4);

    const controls = extractProjectControls(
      { rain: { type: 'bool', text: 'ui_rain', value: true }, schemecolor: { type: 'color', text: 'ui_browse_properties_scheme_color', value: '1 1 1' } },
      { rain: false }, { ui_rain: '下雨特效' }
    );
    assert.equal(controls.length, 1);
    assert.equal(controls[0].label, '下雨特效');

    const tDir = join(dir, 'legacy-themes');
    mkdirSync(tDir, { recursive: true });
    writeFileSync(join(tDir, 'themes.json'), JSON.stringify({
      themes: [{ id: 'old1', name: 'Old', style: { glassMode: 'liquid2', bgScenePost: 'low', bgWallpaper: 'wp-1' } }],
      bindings: { p: 'old1' },
    }));
    const svc = createThemeService(tDir, { steamRoots: [] });
    try {
      const list = svc.theme({ action: 'list' }, {});
      assert.equal(list.themes[0].style.glassMode, 'liquid');
      assert.equal(list.themes[0].style.bgScenePost, 'medium');
    } finally {
      svc.stopVideo();
    }
  });

  // 6. P1-4: scene/audio-runtime unexpected pause single-shot recovery
  await test('audio-runtime recovers once from unexpected pause while focused', async () => {
    const origDoc = globalThis.document;
    const origWin = globalThis.window;
    const listeners = new Map();
    const audioListeners = new Map();
    let playCalls = 0;
    const fakeAudio = {
      dataset: {}, hidden: false, loop: false, preload: '', src: '', volume: 0, muted: true,
      paused: true, isConnected: true,
      play() { playCalls++; this.paused = false; for (const fn of audioListeners.get('playing') || []) fn(); return Promise.resolve(); },
      pause() { this.paused = true; for (const fn of audioListeners.get('pause') || []) fn(); },
      removeAttribute() { this.src = ''; },
      load() {},
      remove() { this.isConnected = false; },
      addEventListener(type, fn) { audioListeners.set(type, [...(audioListeners.get(type) || []), fn]); },
    };
    globalThis.document = {
      hidden: false,
      hasFocus: () => true,
      createElement: () => fakeAudio,
      addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]); },
    };
    globalThis.window = {
      addEventListener(type, fn) { listeners.set('win:' + type, [...(listeners.get('win:' + type) || []), fn]); },
    };
    try {
      const rt = createSceneAudioRuntime();
      rt.sync({ append() {} }, 'http://127.0.0.1/bgm.ogg', false, 0.8, false);
      await new Promise(r => setImmediate(r));
      assert.equal(playCalls, 1);
      // Unexpected external pause (e.g. Bluetooth blip)
      fakeAudio.paused = true;
      for (const fn of audioListeners.get('pause') || []) fn();
      await new Promise(r => setImmediate(r));
      assert.equal(playCalls, 2, 'must recover once from unexpected pause');
      // Second consecutive unexpected pause does not loop infinitely
      fakeAudio.paused = true;
      for (const fn of audioListeners.get('pause') || []) fn();
      await new Promise(r => setImmediate(r));
      assert.equal(playCalls, 2, 'must cap recovery to once until refocus/unlock');
      rt.release();
    } finally {
      globalThis.document = origDoc;
      globalThis.window = origWin;
    }
  });

  // 7. P2-2: scene-runtime deduplicates onReady & caps diagnostic audio recovery
  await test('scene-runtime deduplicates onReady and passes mountTimeoutMs', async () => {
    const origDoc = globalThis.document;
    const origWin = globalThis.window;
    const origApi = globalThis.WebWallGL;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    let readyCount = 0;
    let seenTimeout = 0;
    let diagCb = null;
    let setVolCalls = 0;
    const timers = [];
    globalThis.window = { devicePixelRatio: 1 };
    globalThis.document = {
      createElement: () => ({ className: '', style: {}, setAttribute() {}, remove() {} }),
      addEventListener() {}, removeEventListener() {}, hidden: false,
    };
    globalThis.setTimeout = (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; };
    globalThis.clearTimeout = () => {};
    globalThis.requestAnimationFrame = fn => { fn(); return 1; };
    globalThis.cancelAnimationFrame = () => {};
    const fakePlayer = { paused: false, pause() {}, resume() {}, setVolume() { setVolCalls++; }, destroy() {} };
    globalThis.WebWallGL = {
      httpSource: u => ({ u }),
      mount(_host, opts) {
        seenTimeout = opts.mountTimeoutMs;
        diagCb = opts.onDiagnostic;
        opts.onReady?.(); // first onReady callback
        return Promise.resolve(fakePlayer); // second notifyReady trigger
      },
    };
    try {
      const handle = mountSceneCanvas(
        { append() {} }, 'http://127.0.0.1/s', { muted: false, volume: 60, mountTimeoutMs: 20000 },
        () => { readyCount++; }, () => {}
      );
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(readyCount, 1, 'onReady must fire exactly once');
      assert.equal(seenTimeout, 20000);
      // Fire 5 matching diagnostic warnings; recovery must be capped at 3
      for (let i = 0; i < 5; i++) {
        diagCb('SceneScript error: thisLayer.isPlaying is not a function', 'warn');
        for (const t of timers.splice(0)) t.fn();
      }
      assert.ok(setVolCalls <= 4, `expected capped volume writes, got ${setVolCalls}`);
      handle.dispose();
    } finally {
      globalThis.document = origDoc;
      globalThis.window = origWin;
      globalThis.WebWallGL = origApi;
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  });

  // 8. Mock CDP: renderer_bridge non-blocking WebWallGL injection & lease-dispose re-injection
  await test('renderer_bridge delivers fallback before async WebWallGL inject and resets after lease dispose', async () => {
    const { createServer } = await import('node:http');
    const { createHash } = await import('node:crypto');
    const { startRendererBridge } = await import(new URL('../sidecars/agy_theme/renderer_bridge.mjs', import.meta.url));
    const events = [];
    let instanceId = 'inst-1';
    let hasWebWallGl = false;
    let injectCalls = 0;
    let applyCount = 0;
    const wsServer = createServer((req, res) => {
      if (req.url === '/json/list') {
        const port = wsServer.address().port;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([{
          type: 'page', id: 'pg1', url: 'http://127.0.0.1:4444/c/1',
          webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/pg1`,
        }]));
        return;
      }
      res.writeHead(404).end();
    });
    const sendWsFrame = (socket, text) => {
      const payload = Buffer.from(text, 'utf8');
      const len = payload.length;
      const header = len < 126 ? Buffer.from([0x81, len])
        : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 0xff])
        : Buffer.alloc(10);
      if (len >= 65536) { header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
      socket.write(Buffer.concat([header, payload]));
    };
    const sockets = new Set();
    wsServer.on('upgrade', (req, socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => sockets.delete(socket));
      const key = req.headers['sec-websocket-key'];
      const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
      );
      let buf = Buffer.alloc(0);
      socket.on('data', chunk => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          const opcode = buf[0] & 0x0f;
          const masked = (buf[1] & 0x80) !== 0;
          let len = buf[1] & 0x7f;
          let off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (masked) { if (buf.length < off + 4 + len) return; }
          else if (buf.length < off + len) return;
          const mask = masked ? buf.subarray(off, off + 4) : null;
          if (masked) off += 4;
          const data = Buffer.from(buf.subarray(off, off + len));
          if (masked) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
          buf = buf.subarray(off + len);
          if (opcode === 0x8) { socket.end(); return; }
          if (data.length === 0) continue;
          let msg;
          try { msg = JSON.parse(data.toString('utf8')); } catch { continue; }
          const reply = result => sendWsFrame(socket, JSON.stringify({ id: msg.id, result }));
          if (msg.method === 'Page.getFrameTree') reply({ frameTree: { frame: { id: 'f1' } } });
          else if (msg.method === 'Runtime.enable') {
            sendWsFrame(socket, JSON.stringify({ method: 'Runtime.executionContextCreated', params: { context: { uniqueId: 10, origin: 'http://127.0.0.1:4444', auxData: { isDefault: true, frameId: 'f1' } } } }));
            reply({});
          } else if (msg.method === 'Runtime.evaluate') {
            const expr = msg.params.expression || '';
            if (expr.includes('installThemeRenderer')) reply({ result: { value: true } });
            else if (expr.includes('touchBridge')) reply({ result: { value: { instanceId, viewRevision: 1, ready: true, legacyWallpaper: false, wallpaperMountIntact: true, hasWebWallGl, avatarSig: '', conversationId: 'c1', active: true, hasView: true, wallpaper: { wallpaperKey: 'wp-sc', sig: 's1' } } } });
            else if (expr.includes('pendingColors')) reply({ result: { value: null } });
            else if (expr.includes('WebWallGL?.mount')) {
              injectCalls++;
              events.push('inject-' + injectCalls);
              setTimeout(() => { hasWebWallGl = true; reply({ result: { value: true } }); }, 120);
            } else if (expr.includes('.apply(')) {
              applyCount++;
              events.push('apply-' + applyCount);
              reply({ result: { value: true } });
            } else if (expr.includes('.dispose()')) reply({ result: { value: true } });
            else reply({ result: { value: true } });
          }
        }
      });
    });
    await new Promise(resolve => wsServer.listen(0, '127.0.0.1', resolve));
    const port = wsServer.address().port;
    const portFile = join(dir, 'DevToolsActivePort');
    writeFileSync(portFile, String(port) + '\n');
    const timersToClear = [];
    const stop = startRendererBridge({
      portFile,
      composerOrigin: async () => ['http://127.0.0.1:4444'],
      readPayload: async () => ({
        prefs: { bgWallpaperEnabled: true }, sig: 's1', view: { wallpaperKey: 'wp-sc' },
        media: { key: 'wp-sc', kind: 'scene', sceneEngine: 'webwallgl', sceneUrl: 'http://127.0.0.1/s' },
      }),
      readColors: () => ({}),
      updateColors: () => {},
      forget: () => {},
      onStatus: () => {},
    });
    try {
      await new Promise(r => setTimeout(r, 450));
      assert.equal(events[0], 'apply-1', `Fallback apply must fire before slow WebWallGL inject, got: ${events.join(',')}`);
      assert.ok(injectCalls >= 1, 'Expected initial WebWallGL injection');
      // Wait for next tick after inject resolves -> upgrade apply fires
      await new Promise(r => setTimeout(r, 1100));
      assert.ok(applyCount >= 2, `Expected upgrade apply after WebWallGL inject, got applyCount=${applyCount}`);
      // Simulate lease dispose & reinstall on SAME CDP context (uniqueId: 10) with new instanceId & lost WebWallGL
      instanceId = 'inst-2';
      hasWebWallGl = false;
      const beforeReinject = injectCalls;
      await new Promise(r => setTimeout(r, 1200));
      assert.ok(injectCalls > beforeReinject, `Expected WebWallGL re-injection after lease dispose on same CDP context (before=${beforeReinject}, after=${injectCalls})`);
    } finally {
      for (const t of timersToClear) clearTimeout(t);
      await stop();
      for (const sock of sockets) sock.destroy();
      wsServer.closeAllConnections?.();
      await new Promise(resolve => wsServer.close(resolve));
    }
  });

  // 9. Check no hardcoded confirm()/alert()/prompt() inside sidebar.mjs
  await test('sidebar source contains no native modal calls', () => {
    const src = readFileSync(join(modDir, 'sidebar.mjs'), 'utf8');
    assert.doesNotMatch(src, /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/);
  });

  // 10. video_server /lease/<token> SSE endpoint & clean shutdown
  await test('video_server /lease SSE returns 200 stream, rejects bad token, closes on stop()', async () => {
    const srv = createVideoMediaServer();
    const leaseUrl = await srv.getLeaseUrl();
    assert.ok(leaseUrl.includes('/lease/'), 'Expected lease URL');
    const badUrl = leaseUrl.replace(/\/lease\/[a-f0-9]+$/, '/lease/' + '0'.repeat(48));
    const badRes = await fetch(badUrl);
    assert.equal(badRes.status, 403);
    const headRes = await fetch(leaseUrl, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.match(headRes.headers.get('content-type') || '', /text\/event-stream/i);
    const ctrl = new AbortController();
    const sseRes = await fetch(leaseUrl, { signal: ctrl.signal });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/i);
    const reader = sseRes.body.getReader();
    const first = await reader.read();
    const chunkText = Buffer.from(first.value || []).toString('utf8');
    assert.ok(chunkText.includes(':ok'), `Expected :ok keepalive, got ${JSON.stringify(chunkText)}`);
    // The real lease server notifies clients before the rest of shutdown drains.
    const t0 = performance.now();
    srv.endLeases();
    const next = await reader.read();
    assert.match(Buffer.from(next.value).toString(), /event: shutdown/);
    assert.equal((await reader.read()).done, true);
    assert.ok(performance.now() - t0 < 1000, 'SSE client did not close on shutdown');
    assert.equal(await srv.getLeaseUrl(), '');
    srv.stop();
    ctrl.abort();
  });

  // 11. updater.mjs full-tree bootability, strict ZIP/URL checks, fault-injection rollback
  await test('updater validates full tree, blocks bad ZIP/ports/versions, handles transactional rollback', async () => {
    const fsMod = await import('node:fs');
    assert.equal(compareSemver('1.9.2', '1.9.1'), 1);
    assert.equal(compareSemver('v1.10.0', '1.9.9'), 1);
    assert.equal(compareSemver('1.9.2', '1.9.2'), 0);
    assert.equal(compareSemver('1.9.1', '1.9.2'), -1);
    assert.equal(isAllowedGitHubUrl('https://api.github.com/repos/ccy-p/agy-theme/releases/latest'), true);
    assert.equal(isAllowedGitHubUrl('https://api.github.com:8443/repos/ccy-p/agy-theme/releases/latest'), false);
    assert.equal(isAllowedGitHubUrl('https://evil.example.com/repos/ccy-p/agy-theme/releases/latest'), false);
    assert.equal(isAllowedGitHubUrl('https://api.github.com/repos/other/repo/releases/latest'), false);

    const crcTable = new Uint32Array(256).map((_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      return c >>> 0;
    });
    const crc32 = buf => {
      let c = 0xffffffff;
      for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const buildZip = (files, { flags = 0, badCrc = false } = {}) => {
      const locals = [];
      const centrals = [];
      let offset = 0;
      for (const [name, content, useDeflate = true] of files) {
        const nameBuf = Buffer.from(name, 'utf8');
        const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
        const comp = useDeflate ? deflateRawSync(raw) : raw;
        const method = useDeflate ? 8 : 0;
        const crc = badCrc ? (crc32(raw) ^ 0xff) >>> 0 : crc32(raw);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(flags, 6);
        lh.writeUInt16LE(method, 8);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(comp.length, 18);
        lh.writeUInt32LE(raw.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        locals.push(lh, nameBuf, comp);
        const cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(flags, 8);
        cd.writeUInt16LE(method, 10);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(comp.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt32LE(offset, 42);
        centrals.push(cd, nameBuf);
        offset += lh.length + nameBuf.length + comp.length;
      }
      const cdBuf = Buffer.concat(centrals);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(files.length, 8);
      eocd.writeUInt16LE(files.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...locals, cdBuf, eocd]);
    };

    // Strict ZIP negative cases
    assert.throws(() => extractZipSafely(buildZip([['ccy-p-agy-theme-abc/../escape.txt', 'bad']]), join(dir, 'z1')), /Unsafe ZIP/);
    assert.throws(() => extractZipSafely(buildZip([['root/a.txt', '1'], ['root/A.txt', '2']]), join(dir, 'z2')), /case-colliding/);
    assert.throws(() => extractZipSafely(buildZip([['root/CON.txt', 'bad']]), join(dir, 'z3')), /Unsafe ZIP/);
    assert.throws(() => extractZipSafely(buildZip([['root/ok.txt', 'hi']], { badCrc: true }), join(dir, 'z4')), /CRC-32/);
    assert.throws(() => extractZipSafely(buildZip([['root/enc.txt', 'hi']], { flags: 1 }), join(dir, 'z5')), /Encrypted/);

    // Build complete real plugin tree entries from active pluginRoot (skip repo-only metadata).
    const SKIP_TOP = new Set(['.git', 'tests', 'scripts', 'node_modules', '__pycache__', '.gitignore', '.gitattributes']);
    const collectTree = (base, cur = base, out = []) => {
      for (const e of readdirSync(cur, { withFileTypes: true })) {
        if (cur === base && SKIP_TOP.has(e.name)) continue;
        const full = join(cur, e.name);
        if (e.isDirectory()) collectTree(base, full, out);
        else out.push([full.slice(base.length + 1).replace(/\\/g, '/'), readFileSync(full)]);
      }
      return out;
    };
    const baseEntries = collectTree(pluginRoot);
    const makeReleaseZip = ({ version, omit } = {}) => {
      const entries = [];
      for (const [rel, buf] of baseEntries) {
        if (omit && rel === omit) continue;
        if (rel === 'plugin.json') {
          const pkg = JSON.parse(buf.toString('utf8'));
          pkg.version = version;
          entries.push([`ccy-p-agy-theme-r/${rel}`, JSON.stringify(pkg)]);
        } else if (rel === 'sidecars/agy_theme/vendor/webwallgl.global.min.js') {
          entries.push([`ccy-p-agy-theme-r/${rel}`, Buffer.concat([buf, Buffer.from('\n')]), false]);
        } else {
          entries.push([`ccy-p-agy-theme-r/${rel}`, buf, false]);
        }
      }
      return buildZip(entries);
    };

    const valid193Zip = makeReleaseZip({ version: '1.9.3' });
    const wrongVerZip = makeReleaseZip({ version: '1.9.4' });
    const missingVendorZip = makeReleaseZip({ version: '1.9.3', omit: 'sidecars/agy_theme/vendor/webwallgl.global.min.js' });
    let activeZip = valid193Zip;
    let releaseTag = 'v1.9.2';

    const mockServer = createHttpServer((req, res) => {
      const port = mockServer.address().port;
      if (req.url === '/latest') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          tag_name: releaseTag,
          name: `agy-theme ${releaseTag}`,
          published_at: '2026-12-30T03:00:00Z',
          html_url: `https://github.com/ccy-p/agy-theme/releases/tag/${releaseTag}`,
          zipball_url: `http://127.0.0.1:${port}/zipball`,
          assets: [{ name: 'agy-theme-v1.9.3-windows.zip', browser_download_url: `http://127.0.0.1:${port}/windows.zip` }],
          body: '### 新特性\n- 修复停用延迟',
        }));
        return;
      }
      if (req.url === '/zipball') {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(activeZip);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise(r => mockServer.listen(0, '127.0.0.1', r));
    try {
      const port = mockServer.address().port;
      const seedFakeInstall = name => {
        const fakePlugin = join(dir, `fp-${name}`);
        const fakeData = join(dir, `fd-${name}`);
        mkdirSync(fakePlugin, { recursive: true });
        mkdirSync(fakeData, { recursive: true });
        for (const [rel, buf] of baseEntries) {
          const dst = join(fakePlugin, ...rel.split('/'));
          mkdirSync(join(dst, '..'), { recursive: true });
          const content = rel === 'plugin.json' ? JSON.stringify({ ...JSON.parse(buf), version: '1.9.2' }) : buf;
          writeFileSync(dst, content);
        }
        writeFileSync(join(fakeData, 'settings.json'), '{"keepMe":true}');
        return { fakePlugin, fakeData };
      };

      // (a) Up-to-date check
      const instA = seedFakeInstall('ok');
      const uOk = createUpdater({ pluginRoot: instA.fakePlugin, dataDirectory: instA.fakeData, apiUrl: `http://127.0.0.1:${port}/latest`, allowLoopback: true });
      const sameRes = await uOk.checkForUpdate();
      assert.equal(sameRes.ok, true);
      assert.equal(sameRes.hasUpdate, false);

      // (b) Version/tag mismatch (v1.9.3 tag vs 1.9.4 manifest) -> rejected, live untouched
      releaseTag = 'v1.9.3';
      activeZip = wrongVerZip;
      const badVer = await uOk.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(badVer.error, 'invalid_zip');
      assert.equal(JSON.parse(readFileSync(join(instA.fakePlugin, 'plugin.json'), 'utf8')).version, '1.9.2');

      // (c) Missing required vendor file -> rejected, live untouched
      activeZip = missingVendorZip;
      const missRes = await uOk.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(missRes.error, 'invalid_zip');
      assert.ok(existsSync(join(instA.fakePlugin, 'sidecars/agy_theme/vendor/webwallgl.global.min.js')));

      // (d) Happy path with full tree + syntax-only staging verification
      activeZip = valid193Zip;
      const applied = await uOk.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(applied.ok, true);
      assert.equal(applied.updatedVersion, '1.9.3');
      assert.equal(JSON.parse(readFileSync(join(instA.fakePlugin, 'plugin.json'), 'utf8')).version, '1.9.3');
      assert.equal(JSON.parse(readFileSync(join(applied.backupDir, 'plugin.json'), 'utf8')).version, '1.9.2');
      assert.equal(readFileSync(join(instA.fakeData, 'settings.json'), 'utf8'), '{"keepMe":true}');

      const windows = seedFakeInstall('windows-launch');
      const windowsSidecar = join(windows.fakePlugin, 'sidecars/agy_theme/sidecar.json');
      const manifest = JSON.parse(readFileSync(windowsSidecar, 'utf8'));
      manifest.command = 'node.exe';
      const windowsUpdater = createUpdater({ pluginRoot: windows.fakePlugin, dataDirectory: windows.fakeData,
        apiUrl: `http://127.0.0.1:${port}/latest`, allowLoopback: true });
      writeFileSync(windowsSidecar, JSON.stringify({ ...manifest, args: ['other.cjs'] }));
      const altered = await windowsUpdater.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(altered.error, 'manual_update_required');
      assert.equal(JSON.parse(readFileSync(join(windows.fakePlugin, 'plugin.json'), 'utf8')).version, '1.9.2');
      const windowsManifest = JSON.stringify(manifest, null, 2) + '\n';
      writeFileSync(windowsSidecar, windowsManifest);
      const windowsApplied = await windowsUpdater.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(windowsApplied.updatedVersion, '1.9.3');
      assert.equal(readFileSync(windowsSidecar, 'utf8'), windowsManifest);

      // (e) Fault injection: backup failure -> backup_failed, live untouched
      const instB = seedFakeInstall('bakfail');
      const uBakFail = createUpdater({
        pluginRoot: instB.fakePlugin, dataDirectory: instB.fakeData,
        apiUrl: `http://127.0.0.1:${port}/latest`, allowLoopback: true,
        fsOps: { ...fsMod, cpSync: () => { throw new Error('disk full'); } },
      });
      const rBak = await uBakFail.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(rBak.error, 'backup_failed');
      assert.equal(rBak.rolledBack, true);
      assert.equal(JSON.parse(readFileSync(join(instB.fakePlugin, 'plugin.json'), 'utf8')).version, '1.9.2');

      // (f) Fault injection: mid-swap failure -> rolledBack true, all old entries restored
      const instC = seedFakeInstall('swapfail');
      let renameCalls = 0;
      const uSwapFail = createUpdater({
        pluginRoot: instC.fakePlugin, dataDirectory: instC.fakeData,
        apiUrl: `http://127.0.0.1:${port}/latest`, allowLoopback: true,
        fsOps: {
          ...fsMod,
          renameSync: (from, to) => {
            renameCalls++;
            if (renameCalls === 3) throw new Error('injected mid-swap error');
            return fsMod.renameSync(from, to);
          },
        },
      });
      const rSwap = await uSwapFail.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(rSwap.error, 'apply_failed');
      assert.equal(rSwap.rolledBack, true);
      assert.equal(rSwap.needsManualRecovery, false);
      assert.equal(JSON.parse(readFileSync(join(instC.fakePlugin, 'plugin.json'), 'utf8')).version, '1.9.2');
      assert.ok(existsSync(join(instC.fakePlugin, 'sidecars/agy_theme/vendor/webwallgl.global.min.js')));

      // (g) Fault injection: mid-swap + rollback failure -> needsManualRecovery true with backupDir
      const instD = seedFakeInstall('rbfail');
      const uRbFail = createUpdater({
        pluginRoot: instD.fakePlugin, dataDirectory: instD.fakeData,
        apiUrl: `http://127.0.0.1:${port}/latest`, allowLoopback: true,
        fsOps: {
          ...fsMod,
          renameSync: (from, to) => {
            // Fail publishing the vendor directory and restoring its held copy.
            if (String(to).endsWith('vendor') && !String(to).includes('.agy-update-old-')) {
              throw new Error('locked dir');
            }
            return fsMod.renameSync(from, to);
          },
          cpSync: (from, to, opts) => {
            if (String(from).includes('update-backups')) throw new Error('backup read locked');
            return fsMod.cpSync(from, to, opts);
          },
        },
      });
      const rRb = await uRbFail.applyUpdate({ expectedTag: 'v1.9.3' });
      assert.equal(rRb.error, 'rollback_incomplete');
      assert.equal(rRb.needsManualRecovery, true);
      assert.equal(rRb.rolledBack, false);
      assert.ok(rRb.backupDir && existsSync(rRb.backupDir), 'Expected valid backupDir on incomplete rollback');
      assert.equal((await uRbFail.applyUpdate({ expectedTag: 'v1.9.3' })).error, 'rollback_incomplete');

      // A process exit skips JS catch/finally. Launch the same bootstrap used by Antigravity.
      const { execFile } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const { pathToFileURL } = await import('node:url');
      const runNode = promisify(execFile);
      for (const commit of [false, true]) {
        const inst = seedFakeInstall(`interrupted-${commit}`);
        const profile = join(inst.fakeData, 'profile');
        const data = join(profile, '.gemini', 'config', 'agy-theme');
        const updaterPath = pathToFileURL(join(inst.fakePlugin, 'sidecars/agy_theme/updater.mjs')).href;
        const opts = { pluginRoot: inst.fakePlugin, dataDirectory: data, allowLoopback: true,
          apiUrl: `http://127.0.0.1:${port}/latest` };
        const crash = `import * as fs from 'node:fs';
          import { createUpdater } from ${JSON.stringify(updaterPath)};
          const commit = ${commit};
          const fsOps = { ...fs,
            renameSync(from, to) {
              fs.renameSync(from, to);
              if (!fs.existsSync(${JSON.stringify(join(inst.fakePlugin, 'plugin.json'))})) process.exit(93);
              if (!commit && to.endsWith('vendor') && to.includes('.agy-update-old-')) process.exit(91);
            },
            rmSync(file, opts) {
              if (commit && file.endsWith('active-tx.json')) process.exit(91);
              fs.rmSync(file, opts);
            }
          };
          await createUpdater({...${JSON.stringify(opts)}, fsOps}).applyUpdate({expectedTag: 'v1.9.3'});`;
        await assert.rejects(runNode(process.execPath, ['--input-type=module', '-e', crash], { timeout: 20000 }),
          error => error.code === 91);
        const marker = join(data, 'update-backups', 'active-tx.json');
        assert.ok(existsSync(marker));
        const sidecarDir = join(inst.fakePlugin, 'sidecars/agy_theme');
        assert.equal(existsSync(join(sidecarDir, 'vendor')), commit);
        const env = { ...process.env, HOME: profile, USERPROFILE: profile };
        delete env.ANTIGRAVITY_LS_ADDRESS;
        delete env.ANTIGRAVITY_SIDECAR_WEB_PORT;
        await runNode(process.execPath, [join(sidecarDir, 'bootstrap.cjs')], { env, timeout: 10000 });
        assert.equal(existsSync(marker), false);
        assert.equal(JSON.parse(readFileSync(join(inst.fakePlugin, 'plugin.json'), 'utf8')).version,
          commit ? '1.9.3' : '1.9.2');
        const oldVendor = readFileSync(join(pluginRoot, 'sidecars/agy_theme/vendor/webwallgl.global.min.js'));
        assert.deepEqual(readFileSync(join(sidecarDir, 'vendor/webwallgl.global.min.js')),
          commit ? Buffer.concat([oldVendor, Buffer.from('\n')]) : oldVendor);
      }
    } finally {
      mockServer.closeAllConnections?.();
      await new Promise(r => mockServer.close(r));
    }
  });

  // 12. renderer_bridge isolates stalled target so healthy window keeps receiving touchBridge()
  await test('renderer_bridge isolates stalled CDP target from healthy window heartbeat', async () => {
    const { startRendererBridge } = await import(new URL('../sidecars/agy_theme/renderer_bridge.mjs', import.meta.url));
    const http = await import('node:http');
    const crypto = await import('node:crypto');
    const sockets = new Set();
    let healthyTouches = 0;
    const timersToClear = new Set();
    const wsServer = http.createServer((req, res) => {
      const p = wsServer.address().port;
      if (req.url === '/json/list') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([
          { type: 'page', id: 'slow', url: 'http://127.0.0.1:4444/', webSocketDebuggerUrl: `ws://127.0.0.1:${p}/devtools/page/slow` },
          { type: 'page', id: 'fast', url: 'http://127.0.0.1:4444/', webSocketDebuggerUrl: `ws://127.0.0.1:${p}/devtools/page/fast` },
        ]));
        return;
      }
      res.writeHead(404).end();
    });
    wsServer.on('upgrade', (req, socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      const isSlow = req.url.endsWith('/slow');
      const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
      const send = obj => {
        if (socket.destroyed) return;
        const payload = Buffer.from(JSON.stringify(obj), 'utf8');
        let hdr;
        if (payload.length < 126) hdr = Buffer.from([0x81, payload.length]);
        else { hdr = Buffer.alloc(4); hdr[0] = 0x81; hdr[1] = 126; hdr.writeUInt16BE(payload.length, 2); }
        socket.write(Buffer.concat([hdr, payload]));
      };
      let buf = Buffer.alloc(0);
      socket.on('data', chunk => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          let len = buf[1] & 0x7f; let off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (buf.length < off + 4 + len) return;
          const mask = buf.subarray(off, off + 4);
          const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
          for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
          buf = buf.subarray(off + 4 + len);
          if ((buf[0] & 0x0f) === 8) continue;
          let msg;
          try { msg = JSON.parse(data.toString('utf8')); } catch { continue; }
          if (msg.method === 'Page.getFrameTree') send({ id: msg.id, result: { frameTree: { frame: { id: 'f1' } } } });
          else if (msg.method === 'Runtime.enable') {
            send({ id: msg.id, result: {} });
            send({ method: 'Runtime.executionContextCreated', params: { context: { uniqueId: 10, origin: 'http://127.0.0.1:4444', auxData: { isDefault: true, frameId: 'f1' } } } });
          } else if (msg.method === 'Runtime.evaluate') {
            const expr = msg.params.expression || '';
            if (isSlow && expr.includes('touchBridge')) {
              const t = setTimeout(() => { timersToClear.delete(t); send({ id: msg.id, result: { result: { value: null } } }); }, 2600);
              timersToClear.add(t);
              continue;
            }
            if (!isSlow && expr.includes('touchBridge')) {
              healthyTouches++;
              send({ id: msg.id, result: { result: { value: { instanceId: 'i1', viewRevision: 1, ready: true, wallpaperMountIntact: true, hasWebWallGl: false, conversationId: '', wallpaper: { wallpaperKey: '', sig: 's1' } } } } });
            } else {
              send({ id: msg.id, result: { result: { value: true } } });
            }
          }
        }
      });
    });
    await new Promise(r => wsServer.listen(0, '127.0.0.1', r));
    const port = wsServer.address().port;
    const pf = join(dir, 'iso-port');
    writeFileSync(pf, String(port));
    const stop = startRendererBridge({
      portFile: pf,
      composerOrigin: async () => ['http://127.0.0.1:4444'],
      readPayload: async () => ({ prefs: { bgWallpaperEnabled: false }, sig: 's1', view: null, media: null }),
      readColors: () => ({}),
      updateColors: () => {},
      forget: () => {},
      onStatus: () => {},
    });
    try {
      await new Promise(r => setTimeout(r, 2500));
      assert.ok(healthyTouches >= 2, `Healthy window starved by stalled window: healthyTouches=${healthyTouches}`);
    } finally {
      for (const t of timersToClear) clearTimeout(t);
      await stop();
      for (const s of sockets) s.destroy();
      wsServer.closeAllConnections?.();
      await new Promise(r => wsServer.close(r));
    }
  });

} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(JSON.stringify({ ok: true, bundleHash: bundle.hash, passed: checks.length, checks }, null, 2));

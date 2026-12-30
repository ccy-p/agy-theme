// Regression suite for agy-theme v1.9.1 (WebWallGL).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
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

} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(JSON.stringify({ ok: true, bundleHash: bundle.hash, passed: checks.length, checks }, null, 2));

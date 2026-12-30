"""Browser regression suite for agy-theme v1.9.1 (WebWallGL)."""
import json
import subprocess
from io import BytesIO
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

PLUGIN = Path(__file__).resolve().parents[1]


def load_bundles():
    code = """
import { buildRendererBundle } from './sidecars/agy_theme/renderer.mjs';
import { buildSidebar } from './sidecars/agy_theme/sidebar.mjs';
import { DEFAULT_SETTINGS } from './sidecars/agy_theme/settings.mjs';
import { createAvatarStore } from './sidecars/agy_theme/bubble_colors.mjs';
import os from 'node:os';
import path from 'node:path';
const av = createAvatarStore(path.join(os.tmpdir(), 'agy-wwgl-av-empty'));
const b = buildRendererBundle();
process.stdout.write(JSON.stringify({
  rendererCode: b.code,
  hash: b.hash,
  sidebarHtml: buildSidebar(),
  defaults: DEFAULT_SETTINGS,
  pairs: av.listPairs(),
}));
"""
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=PLUGIN, encoding="utf-8"))


def test_navigation_and_streaming(browser, bundles):
    page = browser.new_page(viewport={"width": 1280, "height": 760}, color_scheme="dark")
    page.route("http://127.0.0.1:49888/**", lambda route: route.fulfill(
        status=200,
        content_type="text/html; charset=utf-8",
        body="""<!doctype html><html class="dark"><head><style>
          body{margin:0;background:#131417;color:#efefff;--background:#131417;--card:#23252d;--foreground:#efefff;overflow:hidden;height:100vh}
          #shell{display:flex;height:100vh}
          #left{width:220px;background:#181a20;z-index:10}
          #main-content{flex:1;height:100%;position:relative;overflow:hidden}
          #right{width:320px;background:#181a20;z-index:10}
          .agy-sheet{position:relative;z-index:0;flex:1;height:100%}
        </style></head><body class="dark">
          <div id="shell">
            <aside id="left"></aside>
            <div class="agy-sheet" data-sheet-inset><div id="main-content" data-main-content-body="true"></div></div>
            <aside id="right"></aside>
          </div>
        </body></html>""",
    ))
    page.goto("http://127.0.0.1:49888/c/11111111-1111-1111-1111-111111111111")
    page.evaluate(r"""() => {
      window.__prof = { gcs: 0, gbcr: 0, qsa: 0, cv: 0, reset() { this.gcs = this.gbcr = this.qsa = this.cv = 0; } };
      const origGCS = window.getComputedStyle.bind(window);
      window.getComputedStyle = function(...a) { window.__prof.gcs++; return origGCS(...a); };
      const origGBCR = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function(...a) { window.__prof.gbcr++; return origGBCR.apply(this, a); };
      const origQSA = Document.prototype.querySelectorAll;
      Document.prototype.querySelectorAll = function(...a) { window.__prof.qsa++; return origQSA.apply(this, a); };
      if (Element.prototype.checkVisibility) {
        const origCV = Element.prototype.checkVisibility;
        Element.prototype.checkVisibility = function(...a) { window.__prof.cv++; return origCV.apply(this, a); };
      }
      window.__mkChat = (convId, count = 60) => {
        let html = `<div data-testid="autoscroll-viewport" style="flex:1;overflow:auto;height:520px;position:relative">`;
        for (let i = 0; i < count; i++) {
          html += `<div style="padding:8px 16px">
            <div data-testid="user-message"><div class="agy-user-bubble-frame"><div data-testid="user-message-bubble">用户消息 #${i}</div></div></div>
            <article data-testid="agent-response"><div data-markdown-root="true"><p>AI 回复 #${i}</p></div></article>
          </div>`;
        }
        html += `<div id="chat-blank" style="height:100px"></div></div>
          <div style="padding:8px 16px"><div data-testid="agent-input-box" style="border-radius:14px;padding:8px;background:#1e2230">
            <textarea style="width:100%;height:42px"></textarea>
            <div class="agy-composer-footer"><div><button type="button">模型</button></div></div>
          </div></div>`;
        document.getElementById('main-content').innerHTML = `<section data-testid="conversation-view" data-cascade-id="${convId}" style="display:flex;flex-direction:column;height:100%;position:relative;border-radius:10px;overflow:hidden">${html}</section>`;
      };
      window.__mkPlugins = () => {
        let cards = '';
        for (let i = 0; i < 160; i++) cards += `<div class="plugin-card" style="padding:10px;margin:6px;background:#1b1e28"><p>插件 #${i}</p><button>启用</button></div>`;
        document.getElementById('main-content').innerHTML = `<div data-testid="plugins-page" style="height:100%;overflow:auto">${cards}</div>`;
      };
      window.__mkChat('11111111-1111-1111-1111-111111111111', 60);
    }""")
    page.evaluate(bundles["rendererCode"])
    page.evaluate(r"""() => {
      const mkUrl = color => {
        const c = document.createElement('canvas'); c.width = 640; c.height = 360;
        const ctx = c.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 640, 360);
        return c.toDataURL();
      };
      window.__wpA = mkUrl('#2563eb');
      window.__wpB = mkUrl('#e11d48');
      window.__prefs = {
        bgWallpaperEnabled: true, bgWallpaper: 'wp-a',
        bgInnerOpacity: 90, bgOuterOpacity: 50, bgInnerBlur: 0, bgOuterBlur: 4, bgOuterGlass: 'liquid',
        glassMode: 'liquid', aiBubbleEnabled: true, aiBubbleStyle: 'solid', aiBubbleOpacity: 82,
        bubblePreset: 'neutral', ambientMode: 'sakura', ambientDensity: 32, ambientSpeed: 100, ambientFps: 24,
      };
      window.__apply = (convId, wpKey, wpUrl, brightness = 100, sig = 'sA') => __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: wpKey, bgBrightness: brightness },
        conversationId: convId, colors: {},
        media: { key: wpKey, kind: 'image', dataUrl: wpUrl },
        view: {
          wallpaperKey: wpKey, themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 4, outerGlass: 'liquid', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', brightness, muted: true, volume: 50, playbackRate: 100,
        },
        sig,
      });
      window.__apply('11111111-1111-1111-1111-111111111111', 'wp-a', window.__wpA, 100, 'sA');
    }""")
    page.wait_for_timeout(300)

    # P0-1: Streaming storm check (10 text appends must NOT bypass bubble throttle or thrash glass)
    stream_prof = page.evaluate(r"""async () => {
      window.__prof.reset();
      const p = document.querySelector('[data-testid="agent-response"] p');
      for (let i = 0; i < 10; i++) {
        p.textContent += ' chunk-' + i;
        await new Promise(r => setTimeout(r, 20));
      }
      await new Promise(r => requestAnimationFrame(r));
      return { gcs: window.__prof.gcs, gbcr: window.__prof.gbcr, cv: window.__prof.cv };
    }""")
    assert stream_prof["gcs"] < 25, f"Streaming layout/style storm not fixed: {stream_prof}"

    # P0-1: Navigate to /customizations -> immediate 0ms hide, zero work during plugins scroll/mutate
    leave = page.evaluate(r"""async () => {
      history.pushState({}, '', '/customizations');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkPlugins();
      const activeAttr = document.getElementById('agy-theme-bg-wallpaper')?.getAttribute('data-agy-theme-active');
      const disp = getComputedStyle(document.getElementById('agy-theme-bg-wallpaper')).display;
      const ambientGone = !document.querySelector('canvas[data-agy-theme-ambient]');
      const glassGone = !document.querySelector('style[data-agy-theme-glass]');
      // Apply new wallpaper B + brightness 70 while hidden (tests hidden-state replay!)
      window.__apply('', 'wp-b', window.__wpB, 70, 'sB');
      window.__prof.reset();
      const pg = document.querySelector('[data-testid="plugins-page"]');
      for (let i = 0; i < 5; i++) {
        pg.scrollTop = i * 180;
        pg.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
      const d = document.createElement('div'); d.textContent = 'x'; pg.appendChild(d);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { activeAttr, disp, ambientGone, glassGone, idleProf: { ...window.__prof } };
    }""")
    assert leave["activeAttr"] is None, f"Wallpaper stayed active on /customizations: {leave}"
    assert leave["disp"] == "none"
    assert leave["ambientGone"] and leave["glassGone"]
    assert leave["idleProf"]["gbcr"] == 0, f"Hidden plugins page still measured layout: {leave}"

    # P0-1: Return to /c/... -> first frame NOT blocked by wallpaper, deferred recovery replays wp-b & brightness 70
    ret = page.evaluate(r"""async () => {
      history.pushState({}, '', '/c/11111111-1111-1111-1111-111111111111');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkChat('11111111-1111-1111-1111-111111111111', 60);
      await new Promise(r => requestAnimationFrame(r));
      const firstFrameActive = document.getElementById('agy-theme-bg-wallpaper')?.getAttribute('data-agy-theme-active') === 'true';
      await new Promise(r => setTimeout(r, 700));
      const st = __agyThemeRenderer.state().wallpaper;
      const imgs = [...document.querySelectorAll('.agy-theme-bg-wp-img')];
      const img = imgs[imgs.length - 1];
      return {
        firstFrameActive,
        recoveredActive: document.getElementById('agy-theme-bg-wallpaper')?.getAttribute('data-agy-theme-active') === 'true',
        recoveredAmbient: Boolean(document.querySelector('canvas[data-agy-theme-ambient]')),
        recoveredGlass: Boolean(document.querySelector('style[data-agy-theme-glass]')),
        wallpaperKey: st.wallpaperKey,
        appliedSig: st.appliedSig,
        imgCount: imgs.length,
        imgIsB: img?.getAttribute('src') === window.__wpB,
        filterHas70: (img?.style.filter || '').includes('brightness(70%)'),
      };
    }""")
    assert ret["firstFrameActive"] is False, f"Return recovery must defer past first frame: {ret}"
    assert ret["recoveredActive"] and ret["recoveredAmbient"] and ret["recoveredGlass"], f"Recovery failed: {ret}"
    assert ret["wallpaperKey"] == "wp-b" and ret["appliedSig"] == "sB" and ret["imgIsB"] and ret["filterHas70"], f"Hidden A->B replay failed: {ret}"

    # P1-2: Ambient visibilitychange recovery (chat active vs plugins hidden)
    vis = page.evaluate(r"""async () => {
      const canvas = document.querySelector('canvas[data-agy-theme-ambient]');
      const ctx = canvas.getContext('2d');
      let draws = 0;
      const orig = ctx.clearRect.bind(ctx);
      ctx.clearRect = function(...a) { draws++; return orig(...a); };
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 100));
      draws = 0;
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 220));
      return { drawsAfterVisible: draws };
    }""")
    assert vis["drawsAfterVisible"] > 0, f"Ambient failed to resume on visibilitychange: {vis}"

    # Round 22: Rapid conversation switch on /c/... stays alive without collapse
    rapid = page.evaluate(r"""async () => {
      const origAmbient = document.querySelector('canvas[data-agy-theme-ambient]');
      let collapses = 0;
      const og = document.querySelector('.agy-theme-bg-wp-outer-glass');
      const mo = new MutationObserver(() => {
        if (og && og.style.display === 'block' && og.style.clipPath === 'none') collapses++;
      });
      if (og) mo.observe(og, { attributes: true, attributeFilter: ['style'] });
      for (let i = 0; i < 6; i++) {
        document.getElementById('main-content').innerHTML = '<div class="loading"></div>';
        await new Promise(r => setTimeout(r, 35));
        window.__mkChat(i % 2 === 0 ? '22222222-2222-2222-2222-222222222222' : '33333333-3333-3333-3333-333333333333', 10);
        await new Promise(r => setTimeout(r, 45));
      }
      await new Promise(r => setTimeout(r, 120));
      mo.disconnect();
      return {
        sameAmbient: document.querySelector('canvas[data-agy-theme-ambient]') === origAmbient,
        collapses,
      };
    }""")
    assert rapid["sameAmbient"] and rapid["collapses"] == 0, f"Rapid conv switch regressed: {rapid}"

    # P1-3: Missing WebWallGL engine keeps fallback poster visible, late slow engine keeps fallback until ready,
    # and failed engine upgrade keeps fallback undisturbed.
    fallback = page.evaluate(r"""async () => {
      delete globalThis.WebWallGL;
      const convId = document.querySelector('[data-testid="conversation-view"]').dataset.cascadeId;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-sc' },
        conversationId: convId,
        colors: {},
        media: { key: 'wp-sc', kind: 'scene', sceneUrl: 'http://127.0.0.1/scene', dataUrl: window.__wpB },
        view: {
          wallpaperKey: 'wp-sc', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sSC',
      });
      await new Promise(r => setTimeout(r, 480));
      const posterVisibleNoEngine = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpB);

      // Test 1: late failing engine must NOT clear live fallback poster
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (_host, opts) => new Promise((_res, rej) => setTimeout(() => { opts.onError?.(); rej(new Error('boom')); }, 80)),
      };
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-sc', bgBrightness: 99 },
        conversationId: convId, colors: {},
        media: { key: 'wp-sc', kind: 'scene', sceneUrl: 'http://127.0.0.1/scene', dataUrl: window.__wpB },
        view: {
          wallpaperKey: 'wp-sc', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', brightness: 99, muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sSC2',
      });
      await new Promise(r => setTimeout(r, 40));
      const posterDuringPendingFail = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpB);
      await new Promise(r => setTimeout(r, 120));
      const posterAfterFail = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpB);

      // Test 2: fresh scene with slow-ready engine keeps fallback poster during pending mount, then swaps to scene
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => new Promise(resolve => {
          setTimeout(() => {
            const c = document.createElement('canvas'); c.width = 40; c.height = 40;
            host.append(c);
            opts.onReady?.();
            resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
          }, 180);
        }),
      };
      // Reset to no-engine fallback first on a fresh key wp-sc-slow
      delete globalThis.WebWallGL;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-sc-slow' },
        conversationId: convId, colors: {},
        media: { key: 'wp-sc-slow', kind: 'scene', sceneUrl: 'http://127.0.0.1/scene-slow', dataUrl: window.__wpA },
        view: {
          wallpaperKey: 'wp-sc-slow', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sSCSlow1',
      });
      await new Promise(r => setTimeout(r, 480));
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => new Promise(resolve => {
          setTimeout(() => {
            const c = document.createElement('canvas'); c.width = 40; c.height = 40;
            host.append(c);
            opts.onReady?.();
            resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
          }, 180);
        }),
      };
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-sc-slow', bgBrightness: 98 },
        conversationId: convId, colors: {},
        media: { key: 'wp-sc-slow', kind: 'scene', sceneUrl: 'http://127.0.0.1/scene-slow', dataUrl: window.__wpA },
        view: {
          wallpaperKey: 'wp-sc-slow', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', brightness: 98, muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sSCSlow2',
      });
      await new Promise(r => setTimeout(r, 50));
      const posterDuringSlowUpgrade = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpA);
      await new Promise(r => setTimeout(r, 680));
      const sceneMountedAfterSlow = document.querySelectorAll('.agy-theme-bg-wp-scene canvas').length === 1;
      delete globalThis.WebWallGL;
      return { posterVisibleNoEngine, posterDuringPendingFail, posterAfterFail, posterDuringSlowUpgrade, sceneMountedAfterSlow };
    }""")
    assert all(fallback.values()), f"Fallback/upgrade race failed: {fallback}"

    # Codex Race 1: Leave to /customizations INSIDE double-rAF fade window -> must NOT freeze on old slot A
    double_raf = page.evaluate(r"""async () => {
      const convId = document.querySelector('[data-testid="conversation-view"]').dataset.cascadeId;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-ra' },
        conversationId: convId, colors: {},
        media: { key: 'wp-ra', kind: 'image', dataUrl: window.__wpA },
        view: {
          wallpaperKey: 'wp-ra', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sRA',
      });
      await new Promise(r => setTimeout(r, 520));
      // Trigger A -> B and immediately jump to /customizations before rAFs run
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-rb' },
        conversationId: convId, colors: {},
        media: { key: 'wp-rb', kind: 'image', dataUrl: window.__wpB },
        view: {
          wallpaperKey: 'wp-rb', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sRB',
      });
      await Promise.resolve();
      history.pushState({}, '', '/customizations');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkPlugins();
      await new Promise(r => setTimeout(r, 120));
      // Return to chat and wait past fade duration
      history.pushState({}, '', '/c/' + convId);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkChat(convId, 10);
      await new Promise(r => setTimeout(r, 600));
      const slots = [...document.querySelectorAll('.agy-theme-bg-wp-slot')];
      const imgs = [...document.querySelectorAll('.agy-theme-bg-wp-img')];
      return {
        slotCount: slots.length,
        finalOpacity: slots[0]?.style.opacity,
        finalIsB: imgs[imgs.length - 1]?.getAttribute('src') === window.__wpB,
        wpKey: __agyThemeRenderer.state().wallpaper.wallpaperKey,
      };
    }""")
    assert double_raf["slotCount"] == 1 and double_raf["finalOpacity"] == "1" and double_raf["finalIsB"] and double_raf["wpKey"] == "wp-rb", double_raf

    # Codex Race 2: Bridge apply() during 180ms grace window preserves ambient/glass,
    # wallpaper-off active->active DOM replacement rebinds glass/ambient,
    # unknown route with visible conversation-view does NOT hide.
    grace_and_off = page.evaluate(r"""async () => {
      const convId = document.querySelector('[data-testid="conversation-view"]').dataset.cascadeId;
      // Part A: Unknown route with visible conversation-view stays active
      history.pushState({}, '', '/future-chat-route');
      window.dispatchEvent(new PopStateEvent('popstate'));
      await new Promise(r => setTimeout(r, 60));
      const unknownRouteActive = document.getElementById('agy-theme-bg-wallpaper')?.getAttribute('data-agy-theme-active') === 'true';
      history.pushState({}, '', '/c/' + convId);
      window.dispatchEvent(new PopStateEvent('popstate'));

      // Part B: Bridge apply() during 180ms grace gap must keep glass & ambient alive
      const origAmbient = document.querySelector('canvas[data-agy-theme-ambient]');
      document.getElementById('main-content').innerHTML = '<div class="loading"></div>';
      await new Promise(r => setTimeout(r, 30));
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-rb' },
        conversationId: '', colors: {},
        media: { key: 'wp-rb', kind: 'image', dataUrl: window.__wpB },
        view: {
          wallpaperKey: 'wp-rb', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sRB',
      });
      const graceKeptAmbient = document.querySelector('canvas[data-agy-theme-ambient]') === origAmbient;
      const graceKeptGlass = Boolean(document.querySelector('style[data-agy-theme-glass]'));
      window.__mkChat(convId, 10);
      await new Promise(r => setTimeout(r, 60));
      const afterGraceSameAmbient = document.querySelector('canvas[data-agy-theme-ambient]') === origAmbient;

      // Part C: Wallpaper OFF, direct active->active DOM replacement rebinds composer glass without bridge apply
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaperEnabled: false, bgWallpaper: 'none', glassMode: 'liquid', ambientMode: 'sakura' },
        conversationId: convId, colors: {}, media: null, view: null, sig: 'null',
      });
      await new Promise(r => setTimeout(r, 60));
      window.__mkChat('55555555-5555-5555-5555-555555555555', 6);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const newBoxMarked = Boolean(document.querySelector('[data-testid="agent-input-box"][data-agy-theme-composer-surface]'));
      return { unknownRouteActive, graceKeptAmbient, graceKeptGlass, afterGraceSameAmbient, newBoxMarked };
    }""")
    assert all(grace_and_off.values()), f"Grace/route/wallpaper-off check failed: {grace_and_off}"

    # Codex Race 3:
    # (a) Engine arrives mid-fade of waitingEngine fallback pendingSlot + apply(brightness) -> zero blank frames, then upgrades.
    # (b) Upgrade Scene errors AFTER onReady (mid-fade) -> abortPending restores old fallback BGM muted=false.
    # (c) Playing Scene errors while hidden on /customizations -> stays silent/hidden, replays fallback on return.
    codex_edges = page.evaluate(r"""async () => {
      const convId = document.querySelector('[data-testid="conversation-view"]').dataset.cascadeId;
      // Ensure clean active image A first
      delete globalThis.WebWallGL;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e0', bgVideoMuted: false, bgVideoVolume: 70 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e0', kind: 'image', dataUrl: window.__wpA },
        view: {
          wallpaperKey: 'wp-e0', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: false, volume: 70, playbackRate: 100,
        },
        sig: 'sE0',
      });
      await new Promise(r => setTimeout(r, 520));

      // (a) Start waitingEngine fallback B fading over A; inject slow engine mid-fade + apply brightness
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e1', bgVideoMuted: false, bgVideoVolume: 70 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e1', kind: 'scene', sceneUrl: 'http://127.0.0.1/e1', dataUrl: window.__wpB, audioUrl: 'http://127.0.0.1/e1.ogg' },
        view: {
          wallpaperKey: 'wp-e1', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: false, volume: 70, playbackRate: 100,
        },
        sig: 'sE1',
      });
      await new Promise(r => setTimeout(r, 80)); // mid-fade of B over A
      let triggerMidFadeErr = null;
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => new Promise(resolve => {
          triggerMidFadeErr = opts.onError;
          setTimeout(() => {
            const c = document.createElement('canvas'); c.width = 40; c.height = 40;
            host.append(c);
            opts.onReady?.();
            resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
          }, 120);
        }),
      };
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e1', bgBrightness: 95, bgVideoMuted: false, bgVideoVolume: 70 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e1', kind: 'scene', sceneUrl: 'http://127.0.0.1/e1', dataUrl: window.__wpB, audioUrl: 'http://127.0.0.1/e1.ogg' },
        view: {
          wallpaperKey: 'wp-e1', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', brightness: 95, muted: false, volume: 70, playbackRate: 100,
        },
        sig: 'sE1b',
      });
      const fallbackKeptMidFade = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpB);
      // Wait for fallback fade to finish -> independent upgrade slot mounts -> ready -> enters upgrade fade
      await new Promise(r => setTimeout(r, 640));
      // (b) Trigger onError on the upgrade Scene AFTER onReady (during/just after fade)
      // Re-run a dedicated clean mid-fade error case for deterministic timing
      delete globalThis.WebWallGL;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e2', bgVideoMuted: false, bgVideoVolume: 70 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e2', kind: 'scene', sceneUrl: 'http://127.0.0.1/e2', dataUrl: window.__wpA, audioUrl: 'http://127.0.0.1/e2.ogg' },
        view: {
          wallpaperKey: 'wp-e2', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: false, volume: 70, playbackRate: 100,
        },
        sig: 'sE2',
      });
      await new Promise(r => setTimeout(r, 520));
      let e2Err = null;
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => {
          e2Err = opts.onError;
          const c = document.createElement('canvas'); c.width = 40; c.height = 40;
          host.append(c);
          opts.onReady?.();
          return Promise.resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
        },
      };
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e2', bgBrightness: 94, bgVideoMuted: false, bgVideoVolume: 70 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e2', kind: 'scene', sceneUrl: 'http://127.0.0.1/e2', dataUrl: window.__wpA, audioUrl: 'http://127.0.0.1/e2.ogg' },
        view: {
          wallpaperKey: 'wp-e2', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', brightness: 94, muted: false, volume: 70, playbackRate: 100,
        },
        sig: 'sE2b',
      });
      // Wait 2 rAFs so upgrade scene enters commitPending fade (old fallback audio gets muted)
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      e2Err?.();
      await new Promise(r => setTimeout(r, 60));
      const oldAudio = document.querySelector('audio[data-agy-scene-audio]');
      const audioUnmutedAfterRollback = Boolean(oldAudio) && oldAudio.muted === false;
      const oldPosterAfterRollback = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpA);

      // (c) Playing Scene errors while hidden on /customizations -> replays fallback on return
      let e3Err = null;
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => {
          e3Err = opts.onError;
          const c = document.createElement('canvas'); c.width = 40; c.height = 40;
          host.append(c);
          opts.onReady?.();
          return Promise.resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
        },
      };
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e3', bgVideoMuted: true, bgVideoVolume: 50 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e3', kind: 'scene', sceneUrl: 'http://127.0.0.1/e3', dataUrl: window.__wpB },
        view: {
          wallpaperKey: 'wp-e3', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sE3',
      });
      await new Promise(r => setTimeout(r, 520));
      // Navigate to /customizations and trigger scene error while hidden
      history.pushState({}, '', '/customizations');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkPlugins();
      e3Err?.();
      const hiddenStillNoImg = [...document.querySelectorAll('.agy-theme-bg-wp-img')].every(el => el.style.display !== 'block');
      // Return to chat -> fallback poster wp-e3 (wpB) must replay visibly
      history.pushState({}, '', '/c/' + convId);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkChat(convId, 10);
      await new Promise(r => setTimeout(r, 380));
      const replayedPosterAfterHiddenErr = [...document.querySelectorAll('.agy-theme-bg-wp-img')].some(el => getComputedStyle(el).display === 'block' && el.getAttribute('src') === window.__wpB);
      // (d) Fallback pending + engine just arrived + immediate leave to /customizations:
      // mountCalls MUST remain 0 while hidden (only 1 settled slot), and become 1 after return recovery.
      delete globalThis.WebWallGL;
      __agyThemeRenderer.apply({
        prefs: { ...window.__prefs, bgWallpaper: 'wp-e4', bgVideoMuted: true, bgVideoVolume: 50 },
        conversationId: convId, colors: {},
        media: { key: 'wp-e4', kind: 'scene', sceneUrl: 'http://127.0.0.1/e4', dataUrl: window.__wpA },
        view: {
          wallpaperKey: 'wp-e4', themeMode: 'dark', innerOpacity: 90, outerOpacity: 50,
          blur: 0, innerBlur: 0, outerBlur: 0, outerGlass: 'off', sidePanelCap: 35,
          focusX: 50, focusY: 50, zoom: 100, fitMode: 'cover', muted: true, volume: 50, playbackRate: 100,
        },
        sig: 'sE4',
      });
      await new Promise(r => setTimeout(r, 40)); // mid-fade pending fallback
      let e4Mounts = 0;
      globalThis.WebWallGL = {
        httpSource: u => ({ u }),
        mount: (host, opts) => {
          e4Mounts++;
          const c = document.createElement('canvas'); c.width = 40; c.height = 40;
          host.append(c);
          opts.onReady?.();
          return Promise.resolve({ paused: false, pause() {}, resume() {}, setFit() {}, setFps() {}, setVolume() {}, setRenderDpr() {}, setQuality() {}, setProperties() {}, destroy() {} });
        },
      };
      history.pushState({}, '', '/customizations');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkPlugins();
      await new Promise(r => setTimeout(r, 120));
      const hiddenMounts = e4Mounts;
      const hiddenSlots = document.querySelectorAll('.agy-theme-bg-wp-slot').length;
      history.pushState({}, '', '/c/' + convId);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.__mkChat(convId, 10);
      await new Promise(r => setTimeout(r, 420));
      const afterReturnMounts = e4Mounts;
      delete globalThis.WebWallGL;
      return {
        fallbackKeptMidFade,
        audioUnmutedAfterRollback,
        oldPosterAfterRollback,
        hiddenStillNoImg,
        replayedPosterAfterHiddenErr,
        hiddenMounts,
        hiddenSlots,
        afterReturnMounts,
      };
    }""")
    assert (codex_edges["fallbackKeptMidFade"] and codex_edges["audioUnmutedAfterRollback"]
            and codex_edges["oldPosterAfterRollback"] and codex_edges["hiddenStillNoImg"]
            and codex_edges["replayedPosterAfterHiddenErr"]
            and codex_edges["hiddenMounts"] == 0 and codex_edges["hiddenSlots"] == 1
            and codex_edges["afterReturnMounts"] == 1), f"Codex fallback edge check failed: {codex_edges}"

    # Bubbles collapse + dispose cleanup
    clean = page.evaluate(r"""async () => {
      const replies = [...document.querySelectorAll('[data-testid="agent-response"]')];
      const expanded = replies.every(el => el.getAttribute('data-agy-theme-collapsed') === 'false');
      const blank = document.getElementById('chat-blank');
      blank.scrollIntoView();
      blank.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, isPrimary: true, clientX: 10, clientY: 10 }));
      blank.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 10, clientY: 10 }));
      const collapsed = replies.every(el => el.getAttribute('data-agy-theme-collapsed') === 'true');
      const ok = __agyThemeRenderer.dispose();
      return {
        expanded, collapsed, ok,
        leftoverWp: Boolean(document.getElementById('agy-theme-bg-wallpaper')),
        leftoverGlass: Boolean(document.querySelector('style[data-agy-theme-glass]')),
        leftoverAmbient: Boolean(document.querySelector('canvas[data-agy-theme-ambient]')),
      };
    }""")
    assert clean == {"expanded": True, "collapsed": True, "ok": True, "leftoverWp": False, "leftoverGlass": False, "leftoverAmbient": False}, clean
    page.close()
    return {"stream_prof": stream_prof, "leave": leave, "ret": ret, "vis": vis, "rapid": rapid}


def test_mask_clip_fixed_controls(browser, bundles):
    page = browser.new_page(viewport={"width": 1000, "height": 700}, color_scheme="dark")
    page.set_content("""<!doctype html><body class="dark" style="margin:0;height:100vh;background:#101018">
      <section data-testid="conversation-view" data-cascade-id="44444444-4444-4444-4444-444444444444" style="display:flex;flex-direction:column;height:600px;width:700px;margin:40px 0 0 100px;position:relative">
        <div id="scroll-wrap" style="position:relative;flex:1;min-height:0">
          <div data-testid="autoscroll-viewport" style="height:100%;overflow:auto;position:relative">
            <div style="height:700px;background:#ffffff;color:#000">
              <button id="fixed-out" style="position:fixed;left:820px;top:560px;width:80px;height:30px;z-index:9999;background:#ff0000;border:0;color:#fff">OUT</button>
            </div>
          </div>
        </div>
        <div id="footer-wrap" style="position:relative">
          <div data-testid="agent-input-box" style="height:70px;width:500px;border-radius:14px"><textarea></textarea></div>
        </div>
      </section></body>""")
    page.evaluate(bundles["rendererCode"])
    page.evaluate("""() => {
      window.__fixedClicks = 0;
      document.getElementById('fixed-out').onclick = () => { window.__fixedClicks++; };
      __agyThemeRenderer.apply({
        prefs: { glassMode: 'liquid', aiBubbleEnabled: true, aiBubbleStyle: 'solid', aiBubbleOpacity: 80 },
        conversationId: '44444444-4444-4444-4444-444444444444', colors: {}, media: null, view: null, sig: 'null'
      });
      document.querySelector('[data-testid="autoscroll-viewport"]').scrollTop = 120;
    }""")
    page.wait_for_timeout(120)
    img = Image.open(BytesIO(page.screenshot())).convert("RGB")
    px_out = img.getpixel((860, 575))
    px_mid = img.getpixel((150, 300))
    px_above = img.getpixel((150, 560))
    px_bot = img.getpixel((150, 588))
    info = page.evaluate("""() => ({
      hasAttr: document.querySelector('[data-testid="autoscroll-viewport"]').hasAttribute('data-agy-theme-glass-viewport'),
      hitOut: document.elementFromPoint(860, 575)?.id || null,
      maskClip: getComputedStyle(document.querySelector('[data-testid="autoscroll-viewport"]')).maskClip,
    })""")
    page.locator("#fixed-out").click()
    clicks = page.evaluate("() => window.__fixedClicks")
    page.close()
    assert info["hasAttr"] and info["maskClip"] == "no-clip", info
    assert info["hitOut"] == "fixed-out" and clicks == 1, (info, clicks)
    assert px_out[0] > 230 and px_out[1] < 30, f"fixed-out not red: {px_out}"
    assert px_mid == (255, 255, 255) and px_above[0] < px_mid[0] and px_bot[0] < px_above[0], f"bottom fade missing: mid={px_mid}, above={px_above}, bot={px_bot}"
    return {"px_out": px_out, "px_above": px_above, "px_bot": px_bot, "clicks": clicks, **info}


def test_sidebar_dialogs_and_layout(browser, bundles):
    page = browser.new_page(viewport={"width": 315, "height": 900}, color_scheme="dark")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("http://127.0.0.1:49889/", lambda route: route.fulfill(
        status=200,
        content_type="text/html; charset=utf-8",
        body=bundles["sidebarHtml"].replace('<script src="/preload.js"></script>', ''),
    ))
    page.add_init_script(f"""
      window.confirm = () => false;
      window.__mockState = {{
        prefs: {json.dumps(bundles["defaults"])},
        items: [{{ id: 'wp-1', name: '测试壁纸', kind: 'image', hasPoster: true, size: 100, createdAt: 1, focusX: 50, focusY: 50, zoom: 100, thumb: '' }}],
        themes: [{{ id: 'th-1', name: '测试预设', style: {{ glassMode: 'liquid' }} }}],
        pairs: {json.dumps(bundles["pairs"])},
      }};
      window.sidecar = {{
        conversationId: 'c1',
        fetch: async (url, init) => {{
          const body = init?.body ? JSON.parse(init.body) : {{}};
          let data = {{}};
          if (url === '/api/settings') {{
            if (body.patch) Object.assign(window.__mockState.prefs, body.patch);
            data = {{ prefs: window.__mockState.prefs, status: {{ count: 1 }}, showWallpaperTip: true }};
          }} else if (url === '/api/bg-wallpaper') {{
            if (body.action === 'list') data = {{ items: window.__mockState.items, activeId: window.__mockState.prefs.bgWallpaper }};
            else if (body.action === 'remove') {{
              window.__mockState.items = window.__mockState.items.filter(i => i.id !== body.id);
              data = {{ ...window.__mockState.prefs, items: window.__mockState.items }};
            }}
          }} else if (url === '/api/theme-studio') {{
            if (body.action === 'list') data = {{ themes: window.__mockState.themes, preview: '', prefs: window.__mockState.prefs }};
            else if (body.action === 'delete') {{
              window.__mockState.themes = window.__mockState.themes.filter(t => t.id !== body.id);
              data = {{ themes: window.__mockState.themes, preview: '', prefs: window.__mockState.prefs }};
            }}
          }} else if (url === '/api/avatar') {{
            data = {{ user: '', ai: '', sig: '', activePairId: '', pairs: window.__mockState.pairs }};
          }}
          return new Response(JSON.stringify(data), {{ status: 200, headers: {{ 'Content-Type': 'application/json' }} }});
        }}
      }};
    """)
    page.goto("http://127.0.0.1:49889/")
    page.wait_for_selector(".pv-wp-tile .pv-wp-del", state="attached", timeout=5000)
    page.locator(".pv-wp-tile .pv-wp-del").first.click(force=True)
    assert page.locator("#wallpaper-remove").evaluate("el => el.open")
    page.locator("#wallpaper-remove-confirm").click()
    page.wait_for_timeout(120)
    assert page.evaluate("() => window.__mockState.items.length === 0")

    page.locator("#themes").select_option("th-1")
    page.locator("#delete-theme").click()
    assert page.locator("#theme-remove").evaluate("el => el.open")
    page.locator("#theme-remove-confirm").click()
    page.wait_for_timeout(120)
    assert page.evaluate("() => window.__mockState.themes.length === 0")

    page.locator("details.panel-card > summary", has_text="头像与聊天气泡").click()
    page.locator("#avatar-settings-subcard > summary").click()
    page.locator("#avatar-presets-title").dblclick()
    assert page.locator("#avatar-preset-manager").evaluate("el => el.open")
    page.locator("#avatar-mgr-close").click()

    overflow = {}
    for w in (315, 330, 720):
        page.set_viewport_size({"width": w, "height": 900})
        page.wait_for_timeout(40)
        ov = page.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth")
        assert ov, f"Horizontal overflow at {w}px"
        overflow[str(w)] = ov

    assert not errors, f"Sidebar errors: {errors}"
    page.close()
    return {"errors": errors, "overflow": overflow}


def main():
    bundles = load_bundles()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        out = {
            "bundleHash": bundles["hash"],
            "navigation_and_streaming": test_navigation_and_streaming(browser, bundles),
            "mask_clip_fixed_controls": test_mask_clip_fixed_controls(browser, bundles),
            "sidebar_dialogs_and_layout": test_sidebar_dialogs_and_layout(browser, bundles),
        }
        browser.close()
    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

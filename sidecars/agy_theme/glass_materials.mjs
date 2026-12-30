export function createGlassMaterials() {
  let style, signature, chromeLayer, dock, lastView = null, lastKey = '';
  const chromeSurfaces = new Map();
  const chromeMarks = new Map();
  const marked = new Set();
  const markedChips = new Set();
  const shadowStyles = new Map();
  const materials = {
    frost: {
      light: {
        filter: 'blur(14px) saturate(140%) brightness(1.02)',
        fill: 'color-mix(in srgb,var(--card,#f4f5f8) 62%,transparent)',
        shine: 'linear-gradient(160deg,rgba(255,255,255,0.42),rgba(255,255,255,0.10) 48%,rgba(235,242,255,0.18)),',
        rim: '1px solid rgba(30,42,68,0.14)',
        focusRim: 'rgba(30,42,68,0.28)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.68),inset 0 -1px 0 rgba(30,42,68,0.06),0 10px 26px rgba(15,23,42,0.10),0 2px 6px rgba(15,23,42,0.05)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.62),inset 0 -1px 0 rgba(30,42,68,0.05)',
      },
      dark: {
        filter: 'blur(14px) saturate(135%) brightness(0.86)',
        fill: 'color-mix(in srgb,var(--card,#181b26) 52%,transparent)',
        shine: 'linear-gradient(160deg,rgba(255,255,255,0.10),rgba(255,255,255,0.02) 48%,rgba(210,225,255,0.05)),',
        rim: '1px solid rgba(255,255,255,0.18)',
        focusRim: 'rgba(255,255,255,0.30)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.24),inset 0 -1px 0 rgba(255,255,255,0.06),0 10px 28px rgba(6,8,20,0.26),0 2px 6px rgba(6,8,20,0.14)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.20),inset 0 -1px 0 rgba(255,255,255,0.05)',
      },
    },
    acrylic: {
      light: {
        filter: 'blur(20px) saturate(175%) contrast(104%)',
        fill: 'color-mix(in srgb,var(--card,#f5f6fa) 58%,transparent)',
        shine: 'repeating-conic-gradient(from 45deg,rgba(20,30,50,0.022) 0% 25%,transparent 0% 50%) 0 0 / 3px 3px,linear-gradient(155deg,rgba(255,255,255,0.38),rgba(240,246,255,0.10) 54%,transparent),',
        rim: '1px solid rgba(30,42,68,0.16)',
        focusRim: 'rgba(30,42,68,0.30)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.72),inset 0 -1px 0 rgba(30,42,68,0.08),0 12px 28px rgba(15,23,42,0.12),0 2px 6px rgba(15,23,42,0.06)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.65),inset 0 -1px 0 rgba(30,42,68,0.06)',
      },
      dark: {
        filter: 'blur(20px) saturate(160%) contrast(104%) brightness(0.84)',
        fill: 'color-mix(in srgb,var(--card,#181c28) 54%,transparent)',
        shine: 'repeating-conic-gradient(from 45deg,rgba(255,255,255,0.026) 0% 25%,transparent 0% 50%) 0 0 / 3px 3px,linear-gradient(155deg,rgba(235,245,255,0.08),transparent 55%),',
        rim: '1px solid rgba(255,255,255,0.20)',
        focusRim: 'rgba(255,255,255,0.32)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.28),inset 0 -1px 0 rgba(255,255,255,0.08),0 12px 30px rgba(6,8,20,0.30),0 2px 8px rgba(6,8,20,0.16)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.24),inset 0 -1px 0 rgba(255,255,255,0.06)',
      },
    },
    crystal: {
      light: {
        filter: 'blur(7px) saturate(155%) contrast(105%)',
        fill: 'color-mix(in srgb,var(--card,#f8faff) 46%,transparent)',
        shine: 'linear-gradient(132deg,rgba(255,255,255,0.48) 0%,rgba(215,236,255,0.18) 20%,transparent 42%,transparent 68%,rgba(190,224,255,0.18) 84%,rgba(255,255,255,0.32) 100%),',
        rim: '1px solid rgba(30,52,86,0.18)',
        focusRim: 'rgba(30,52,86,0.34)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.85),inset 1px 0 0 rgba(255,255,255,0.42),inset 0 -1px 0 rgba(30,52,86,0.08),0 10px 26px rgba(15,23,42,0.10),0 2px 6px rgba(15,23,42,0.05)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.75),inset 0 -1px 0 rgba(30,52,86,0.06)',
      },
      dark: {
        filter: 'blur(8px) saturate(145%) contrast(104%) brightness(0.82)',
        fill: 'color-mix(in srgb,var(--card,#161a26) 36%,transparent)',
        shine: 'linear-gradient(132deg,rgba(235,248,255,0.13) 0%,rgba(190,228,255,0.04) 20%,transparent 42%,transparent 68%,rgba(160,210,255,0.06) 82%,rgba(255,255,255,0.10) 100%),',
        rim: '1px solid rgba(225,240,255,0.24)',
        focusRim: 'rgba(225,240,255,0.40)',
        elevatedShadow: 'inset 0 1px 0 rgba(255,255,255,0.34),inset 1px 0 0 rgba(200,232,255,0.16),inset 0 -1px 0 rgba(255,255,255,0.08),0 10px 28px rgba(6,8,20,0.26),0 2px 6px rgba(6,8,20,0.14)',
        flatShadow: 'inset 0 1px 0 rgba(255,255,255,0.28),inset 0 -1px 0 rgba(255,255,255,0.06)',
      },
    },
    liquid: {
      light: {
        filter: 'blur(11px) saturate(185%) contrast(106%) brightness(1.03)',
        fill: 'color-mix(in srgb,var(--card,#f8faff) 44%,transparent)',
        shine: 'linear-gradient(142deg,rgba(255,255,255,0.52) 0%,rgba(210,236,255,0.18) 22%,transparent 46%,rgba(205,228,255,0.12) 74%,rgba(255,218,244,0.24) 100%),',
        rim: '1px solid rgba(36,52,92,0.20)',
        focusRim: 'rgba(36,52,92,0.36)',
        elevatedShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.90),inset 0 -1px 0 rgba(130,180,245,0.22),inset 1px 0 0 rgba(255,195,225,0.24),inset -1px 0 0 rgba(150,225,255,0.26),0 12px 30px rgba(15,23,42,0.12),0 2px 8px rgba(15,23,42,0.06)',
        flatShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.82),inset 1px 0 0 rgba(255,195,225,0.18),inset -1px 0 0 rgba(150,225,255,0.20),inset 0 -1px 0 rgba(130,180,245,0.18)',
      },
      dark: {
        filter: 'blur(12px) saturate(165%) contrast(105%) brightness(0.80)',
        fill: 'color-mix(in srgb,var(--card,#151924) 38%,transparent)',
        shine: 'linear-gradient(142deg,rgba(255,255,255,0.14) 0%,rgba(205,232,255,0.05) 22%,transparent 46%,rgba(190,220,255,0.05) 74%,rgba(255,215,245,0.11) 100%),',
        rim: '1px solid rgba(235,245,255,0.28)',
        focusRim: 'rgba(235,245,255,0.46)',
        elevatedShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.42),inset 0 -1px 0 rgba(165,208,255,0.18),inset 1px 0 0 rgba(255,185,220,0.14),inset -1px 0 0 rgba(155,232,255,0.16),0 12px 32px rgba(6,8,20,0.30),0 2px 8px rgba(6,8,20,0.16)',
        flatShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.34),inset 1px 0 0 rgba(255,185,220,0.12),inset -1px 0 0 rgba(155,232,255,0.14),inset 0 -1px 0 rgba(165,208,255,0.14)',
      },
    },
  };
  const isKnownMode = mode => mode === 'off' || Object.hasOwn(materials, mode);
  const darkPrefix = ':is(.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]) ';
  const attrs = ['data-agy-theme-composer-surface', 'data-agy-theme-composer-inner', 'data-agy-theme-composer-layer'];
  function clean(node) { for (const attr of attrs) node.removeAttribute(attr); }
  const isFaintBg = el => {
    const bg = (getComputedStyle(el).backgroundColor || '').trim().toLowerCase();
    if (!bg || bg === 'transparent') return true;
    const m = bg.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)/) || bg.match(/\/\s*([\d.]+)(%)?\s*\)/);
    if (!m) return false;
    return Number(m[1]) <= (m[2] ? 45 : 0.45);
  };
  const isDarkDoc = () => {
    for (const el of [document.body, document.documentElement]) {
      if (el?.matches?.('.dark, .dark-theme, .theme-dark, .vscode-dark, [data-theme="dark"]')) return true;
      if (el?.matches?.('.light, .light-theme, .theme-light, .vscode-light, [data-theme="light"]')) return false;
    }
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const syncShadowChips = enabled => {
    const activeRoots = new Set();
    if (enabled) {
      const dark = isDarkDoc();
      const css = dark ? `
        #deck-metrics-strip .dk-pill {
          background: rgba(12, 15, 24, 0.50) !important;
          box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.13);
          color: color-mix(in srgb, var(--foreground, #f2f4fa) 94%, transparent);
          border-radius: 7px;
          text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
        }
        #deck-metrics-strip .dk-grp:hover .dk-pill,
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pill,
        #deck-metrics-strip button.dk-pill:hover {
          background: rgba(16, 20, 32, 0.72) !important;
        }
      ` : `
        #deck-metrics-strip .dk-pill {
          background: rgba(255, 255, 255, 0.64) !important;
          box-shadow: inset 0 0 0 1px rgba(30, 42, 68, 0.13);
          color: color-mix(in srgb, var(--foreground, #1d2233) 92%, transparent);
          border-radius: 7px;
        }
        #deck-metrics-strip .dk-grp:hover .dk-pill,
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pill,
        #deck-metrics-strip button.dk-pill:hover {
          background: rgba(255, 255, 255, 0.84) !important;
        }
      `;
      for (const box of document.querySelectorAll('[data-testid="agent-input-box"][data-agy-theme-composer-surface]')) {
        for (const el of box.querySelectorAll('[data-agy-capsule-main], #agy-capsule-host, [data-agy-capsule], .agy-composer-footer > div > *')) {
          const sr = el.shadowRoot;
          if (!sr?.getElementById?.('deck-metrics-strip')) continue;
          activeRoots.add(sr);
          let node = shadowStyles.get(sr);
          if (!node || node.getRootNode() !== sr) {
            node = sr.querySelector('style[data-agy-theme-shadow-chips]') || document.createElement('style');
            node.setAttribute('data-agy-theme-shadow-chips', '');
            sr.append(node);
            shadowStyles.set(sr, node);
          }
          if (node.textContent !== css) node.textContent = css;
        }
      }
    }
    for (const [sr, node] of shadowStyles) {
      if (!activeRoots.has(sr)) {
        node.remove();
        shadowStyles.delete(sr);
      }
    }
  };
  function dispose() {
    style?.remove(); style = signature = null;
    lastView = null; lastKey = '';
    for (const node of marked) clean(node);
    marked.clear();
    for (const node of markedChips) node.removeAttribute('data-agy-theme-composer-chip');
    markedChips.clear();
    for (const node of shadowStyles.values()) node.remove();
    shadowStyles.clear();
    clearDock();
    for (const leaf of chromeSurfaces.values()) leaf.remove();
    chromeSurfaces.clear();
    chromeLayer?.remove(); chromeLayer = null;
    for (const node of chromeMarks.keys()) node.removeAttribute('data-agy-theme-chrome');
    chromeMarks.clear();
  }
  function markSurfaces(enabled, withChips = false) {
    const next = new Map();
    const nextChips = new Set();
    for (const box of enabled ? document.querySelectorAll('[data-testid="agent-input-box"]') : []) {
      next.set(box, 0);
      for (const editor of box.querySelectorAll('textarea,[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]')) {
        if (editor.closest('[data-testid="agent-input-box"]') !== box ||
            editor.closest('[role="menu"],[role="dialog"],[popover],[hidden]')) continue;
        for (let n = editor.parentElement; n && n !== box; n = n.parentElement) {
          if (!next.has(n)) next.set(n, 2);
        }
        next.set(editor, 1);
      }
      if (withChips) {
        for (const btn of box.querySelectorAll('button,[role="button"],[role="combobox"]')) {
          if (btn.closest('[data-testid="agent-input-box"]') !== box) continue;
          if (btn.closest('[role="menu"],[role="dialog"],dialog,[popover],[hidden],#deck-metrics-strip')) continue;
          if (btn.matches('[type="submit"],[data-testid*="send"],[data-agy-theme-composer-inner],[data-agy-theme-composer-layer],textarea,[contenteditable],[role="textbox"]')) continue;
          if (btn.querySelector('textarea,[contenteditable],[role="textbox"]')) continue;
          if ((btn.textContent || '').trim().length === 0) continue;
          if (typeof btn.checkVisibility === 'function' && !btn.checkVisibility()) continue;
          const r = btn.getBoundingClientRect();
          if (r.height > 44 || r.width > 360) continue;
          if (btn.hasAttribute('data-agy-theme-composer-chip') || isFaintBg(btn)) nextChips.add(btn);
        }
      }
    }
    for (const n of marked) if (!next.has(n)) { clean(n); marked.delete(n); }
    for (const [n, index] of next) {
      if (!n.hasAttribute(attrs[index])) { clean(n); n.setAttribute(attrs[index], ''); }
      marked.add(n);
    }
    for (const n of markedChips) if (!nextChips.has(n)) { n.removeAttribute('data-agy-theme-composer-chip'); markedChips.delete(n); }
    for (const n of nextChips) {
      if (!n.hasAttribute('data-agy-theme-composer-chip')) n.setAttribute('data-agy-theme-composer-chip', '');
      markedChips.add(n);
    }
  }
  const setVar = (node, name, value) => {
    if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
  };
  function clearDock() {
    if (!dock) return;
    for (const [node, attr] of [[dock.scroll, 'scroll'], [dock.footer, 'footer'], [dock.viewport, 'viewport']]) {
      node.removeAttribute('data-agy-theme-glass-' + attr);
    }
    dock.scroll.style.removeProperty('--agy-theme-dock-overlap');
    dock = null;
  }
  function syncDock(view) {
    const viewport = view?.querySelector('[data-testid="autoscroll-viewport"]');
    const box = view?.querySelector('[data-agy-theme-composer-surface]');
    const children = view ? [...view.children] : [];
    const scroll = viewport && children.find(node => node !== viewport && node.contains(viewport));
    const footer = box && children.find(node => node !== box && node !== scroll && node.contains(box));
    if (!scroll || !footer || getComputedStyle(view).flexDirection !== 'column' ||
        getComputedStyle(scroll).position !== 'relative' || getComputedStyle(footer).position !== 'relative') {
      clearDock();
      return;
    }
    const rect = box.getBoundingClientRect(), lane = scroll.getBoundingClientRect();
    const baseBottom = lane.bottom - (dock?.scroll === scroll ? dock.overlap : 0);
    if (rect.height < 36 || rect.width < 160 || lane.height < 130 || Math.abs(baseBottom - footer.getBoundingClientRect().top) > 4) {
      clearDock();
      return;
    }
    if (dock?.scroll !== scroll || dock?.footer !== footer || dock?.viewport !== viewport) {
      clearDock();
      scroll.setAttribute('data-agy-theme-glass-scroll', '');
      footer.setAttribute('data-agy-theme-glass-footer', '');
      viewport.setAttribute('data-agy-theme-glass-viewport', '');
    }
    const overlap = 24;
    dock = { scroll, footer, viewport, overlap };
    setVar(scroll, '--agy-theme-dock-overlap', overlap + 'px');
  }
  function surface(mode, fill, radius, elevated = false, scheme = 'dark') {
    if (mode === 'off') {
      return `backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:${fill || 'transparent'}!important;
        border:none!important;outline:none!important;box-shadow:none!important;border-radius:${radius}px!important;`;
    }
    const m = materials[mode][scheme] || materials[mode].dark;
    const effFill = fill || m.fill;
    const shadow = elevated ? m.elevatedShadow : m.flatShadow;
    return `backdrop-filter:${m.filter}!important;-webkit-backdrop-filter:${m.filter}!important;background:${m.shine}${effFill}!important;
      border:${m.rim}!important;outline:none!important;
      box-shadow:${shadow}!important;
      border-radius:${radius}px!important;`;
  }
  function sync(entry, force = true) {
    const p = entry?.data?.prefs;
    const outer = isKnownMode(p?.glassMode) ? p.glassMode : 'off';
    const custom = false;
    const inner = custom && isKnownMode(p.composerMaterial) ? p.composerMaterial : outer;
    const hasGlass = outer !== 'off' || (custom && inner !== 'off');
    if (!entry?.view || (!custom && outer === 'off')) { if (style || marked.size || markedChips.size || shadowStyles.size || dock) dispose(); return; }
    const color = /^#[0-9a-f]{6}$/i.test(p.composerColor) ? p.composerColor : '#293548';
    const radius = custom && Number.isInteger(p.composerRadius) ? p.composerRadius : 14;
    const opacity = Number.isInteger(p.composerOpacity) ? p.composerOpacity : 72;
    const key = [outer, custom, inner, color, radius, opacity].join('/');
    if (!force && entry.view === lastView && key === lastKey && style?.isConnected && entry.view.isConnected) return;
    lastView = entry.view;
    lastKey = key;
    markSurfaces(custom || outer !== 'off', hasGlass);
    syncShadowChips(hasGlass);
    syncDock(hasGlass ? entry.view : null);
    if (key === signature && style?.isConnected) return;
    signature = key;
    if (!style?.isConnected) style = document.head.appendChild(document.createElement('style'));
    style.dataset.agyThemeGlass = outer;
    const frame = surface(outer, '', 14, true, 'light');
    const frameDark = outer !== 'off' ? surface(outer, '', 14, true, 'dark') : '';
    const pillFrame = surface(outer, '', 14, false, 'light');
    const pillFrameDark = outer !== 'off' ? surface(outer, '', 14, false, 'dark') : '';
    const fill = 'color-mix(in srgb,' + color + ' ' + opacity + '%, transparent)';
    const rgb = color.slice(1).match(/../g).map(c => parseInt(c, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
    const ink = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 > .179 ? '#000' : '#fff';
    const tone = custom && opacity >= 65 ? 'color:' + ink + '!important;caret-color:' + ink + '!important;' : '';
    const focusRule = outer === 'off' ? ''
      : `[data-testid="agent-input-box"][data-agy-theme-composer-surface]:focus-within { border-color:${materials[outer].light.focusRim}!important; }
         ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface]:focus-within { border-color:${materials[outer].dark.focusRim}!important; }`;
    const chipCss = !hasGlass ? '' : `
      [data-testid="agent-input-box"][data-agy-theme-composer-surface] {
        --muted-foreground: color-mix(in srgb, var(--foreground, #1d2233) 76%, transparent);
      }
      ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] {
        --muted-foreground: color-mix(in srgb, var(--foreground, #f2f4fa) 82%, transparent);
      }
      [data-testid="agent-input-box"][data-agy-theme-composer-surface] :is([data-agy-theme-composer-chip], #deck-metrics-strip .dk-pill) {
        background-color: rgba(255,255,255,0.62) !important;
        box-shadow: inset 0 0 0 1px rgba(30,42,68,0.12);
        color: color-mix(in srgb, var(--foreground, #1d2233) 92%, transparent);
        border-radius: 7px;
      }
      [data-testid="agent-input-box"][data-agy-theme-composer-surface] :is([data-agy-theme-composer-chip]:hover, #deck-metrics-strip .dk-grp:hover .dk-pill, #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pill) {
        background-color: rgba(255,255,255,0.80) !important;
      }
      ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] :is([data-agy-theme-composer-chip], #deck-metrics-strip .dk-pill) {
        background-color: rgba(12,15,24,0.48) !important;
        box-shadow: inset 0 0 0 1px rgba(255,255,255,0.13);
        color: color-mix(in srgb, var(--foreground, #f2f4fa) 94%, transparent);
        border-radius: 7px;
        text-shadow: 0 1px 2px rgba(0,0,0,0.35);
      }
      ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] :is([data-agy-theme-composer-chip]:hover, #deck-metrics-strip .dk-grp:hover .dk-pill, #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pill) {
        background-color: rgba(16,20,32,0.68) !important;
      }
      ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] textarea::placeholder,
      ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] [contenteditable]::before {
        color: color-mix(in srgb, var(--foreground, #f2f4fa) 78%, transparent);
        text-shadow: 0 1px 2px rgba(0,0,0,0.32);
      }
    `;
    style.textContent = `
      ${chipCss}
      [data-agy-theme-glass-scroll] { margin-bottom:calc(-1 * var(--agy-theme-dock-overlap)); }
      [data-agy-theme-glass-footer] { z-index:15; }
      [data-agy-theme-glass-viewport] {
        padding-bottom:var(--agy-theme-dock-overlap);
        -webkit-mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--agy-theme-dock-overlap) - 36px),rgba(0,0,0,.22) calc(100% - var(--agy-theme-dock-overlap)),transparent 100%);
        mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--agy-theme-dock-overlap) - 36px),rgba(0,0,0,.22) calc(100% - var(--agy-theme-dock-overlap)),transparent 100%);
        -webkit-mask-clip:no-clip;
        mask-clip:no-clip;
        -webkit-mask-repeat:no-repeat;
        mask-repeat:no-repeat;
        -webkit-mask-size:100% 100%;
        mask-size:100% 100%;
      }
      [data-agy-theme-glass-scroll] > .absolute.bottom-0.pointer-events-none[style*="linear-gradient(to top"] {
        background-image:none!important;
      }
      ${outer === 'off' ? '' : `[data-agy-capsule-main]{${pillFrame}} ${darkPrefix}[data-agy-capsule-main]{${pillFrameDark}}`}
      [data-testid="agent-input-box"][data-agy-theme-composer-surface] {
        ${outer !== 'off' ? frame : 'border:1px solid transparent!important;outline:none!important;box-shadow:none!important;'}
      }
      ${outer !== 'off' ? `${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface]{${frameDark}}` : ''}
      ${focusRule}
      [data-testid="agent-input-box"][data-agy-theme-composer-surface] :is(.surface-composer,.surface-composer-card),
      [data-agy-theme-composer-surface] [data-agy-theme-composer-layer],
      [data-agy-theme-composer-surface] [data-agy-theme-composer-inner] {
        background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
        border-color:transparent!important;outline:none!important;box-shadow:none!important;
        border-radius:${radius}px!important;
      }
      ${custom ? `
        [data-testid="agent-input-box"][data-agy-theme-composer-surface]:not(:has([data-agy-theme-composer-inner])),
        [data-testid="agent-input-box"][data-agy-theme-composer-surface] [data-agy-theme-composer-inner] {
          ${surface(inner, fill, radius, false, 'light')} ${tone}
        }
        ${inner !== 'off' ? `${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface]:not(:has([data-agy-theme-composer-inner])),
        ${darkPrefix}[data-testid="agent-input-box"][data-agy-theme-composer-surface] [data-agy-theme-composer-inner] {
          ${surface(inner, fill, radius, false, 'dark')} ${tone}
        }` : ''}` : ''}
    `;
  }
  const syncLight = entry => sync(entry, false);
  return { sync, syncLight, dispose };
}

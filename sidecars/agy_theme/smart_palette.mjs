import * as NODE_MCU from './vendor/material_color_utilities.mjs';

function resolveMcu() {
  return typeof AGY_THEME_MCU === 'object' && AGY_THEME_MCU
    ? AGY_THEME_MCU
    : NODE_MCU;
}

/**
 * Extract Material You seed color & flag near-black frames using official
 * @material/material-color-utilities (QuantizerCelebi + Score).
 */
export function rankWallpaperColors(pixels, mcu = resolveMcu()) {
  const { QuantizerCelebi, Score, Hct, argbFromRgb, hexFromArgb, redFromArgb, greenFromArgb, blueFromArgb } = mcu;
  const argbPixels = [];
  let visible = 0, lit = 0;
  let rSum = 0, gSum = 0, bSum = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    visible++;
    if (Math.max(r, g, b) > 24) lit++;
    rSum += r; gSum += g; bSum += b;
    argbPixels.push(argbFromRgb(r, g, b));
  }
  if (!visible) return null;
  const nearBlack = lit < visible * .025;
  const quantized = QuantizerCelebi.quantize(argbPixels, 128);
  const ranked = Score.score(quantized, { desired: 4, fallbackColorARGB: argbFromRgb(66, 133, 244), filter: true });
  // Detect truly neutral/grayscale images so we don't invent a blue seed.
  let maxChroma = 0;
  for (const [argb, count] of quantized.entries()) {
    if (count < Math.max(4, visible * .005)) continue;
    const c = Hct.fromInt(argb).chroma;
    if (c > maxChroma) maxChroma = c;
  }
  const neutral = maxChroma < 8;
  const avg = [Math.round(rSum / visible), Math.round(gSum / visible), Math.round(bSum / visible)];
  const vividRanked = ranked.filter(argb => Hct.fromInt(argb).tone >= 12);
  const ordered = vividRanked.length ? vividRanked : ranked;
  const seedArgb = neutral ? argbFromRgb(avg[0], avg[1], avg[2]) : ordered[0];
  const secondaryArgb = neutral ? seedArgb : (ordered[1] ?? seedArgb);
  const seedHex = hexFromArgb(seedArgb).toLowerCase();
  const secondaryHex = hexFromArgb(secondaryArgb).toLowerCase();
  return {
    seed: seedArgb,
    neutral,
    nearBlack,
    colors: { primary: seedHex, accent: secondaryHex },
    seedRgb: [redFromArgb(seedArgb), greenFromArgb(seedArgb), blueFromArgb(seedArgb)],
  };
}

export function createSmartPaletteRuntime(activeMedia) {
  const mcu = typeof AGY_THEME_MCU === 'object' && AGY_THEME_MCU
    ? AGY_THEME_MCU
    : NODE_MCU;
  const {
    Hct, SchemeTonalSpot, SchemeNeutral, SchemeVibrant, MaterialDynamicColors,
    argbFromRgb, hexFromArgb, redFromArgb, greenFromArgb, blueFromArgb,
  } = mcu;

  const valid = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
  const rgb = value => value.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  const argbFromHex = value => {
    const [r, g, b] = rgb(value);
    return argbFromRgb(r, g, b);
  };
  const rgbFromArgb = argb => [redFromArgb(argb), greenFromArgb(argb), blueFromArgb(argb)];
  const luminance = color => {
    const [r, g, b] = color.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const contrast = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);

  let style, palette, themeKey = '', mode = 'off';
  let pairing = 'harmonic', schemeName = 'tonalSpot';
  let source, sampled, pending;
  const sameMedia = (a, b) => a?.element === b?.element && a?.url === b?.url && a?.key === b?.key;
  const current = () => source && sameMedia(source, activeMedia());
  const clear = () => { style?.remove(); style = null; themeKey = ''; };

  function readFrame(media) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(media, 0, 0, 48, 48);
    return rankWallpaperColors(ctx.getImageData(0, 0, 48, 48).data, mcu);
  }

  function buildScheme(seedArgb, isDark, variant, isNeutral) {
    const sourceHct = Hct.fromInt(seedArgb);
    if (isNeutral || variant === 'neutral') return new SchemeNeutral(sourceHct, isDark, 0);
    if (variant === 'vibrant') return new SchemeVibrant(sourceHct, isDark, 0);
    return new SchemeTonalSpot(sourceHct, isDark, 0);
  }

  function ensureReadable(argb, textLum, isDarkFill) {
    const hct = Hct.fromInt(argb);
    let candidate = argb;
    let tone = hct.tone;
    for (let step = 0; step < 20 && contrast(luminance(rgbFromArgb(candidate)), textLum) < 6.5; step++) {
      tone = isDarkFill ? Math.max(0, tone - 4) : Math.min(100, tone + 4);
      candidate = Hct.from(hct.hue, hct.chroma, tone).toInt();
    }
    return candidate;
  }

  function pickRoles(scheme, activePairing) {
    const P = MaterialDynamicColors.primaryContainer.getArgb(scheme);
    const S = MaterialDynamicColors.secondaryContainer.getArgb(scheme);
    const T = MaterialDynamicColors.tertiaryContainer.getArgb(scheme);
    const H = MaterialDynamicColors.surfaceContainerHigh.getArgb(scheme);
    const Pe = MaterialDynamicColors.primary.getArgb(scheme);
    const Se = MaterialDynamicColors.secondary.getArgb(scheme);
    const Te = MaterialDynamicColors.tertiary.getArgb(scheme);
    const O = MaterialDynamicColors.outline.getArgb(scheme);
    if (activePairing === 'tiered') return { userFill: P, userEdge: Pe, aiFill: H, aiEdge: O };
    if (activePairing === 'shifted') return { userFill: T, userEdge: Te, aiFill: S, aiEdge: Se };
    return { userFill: P, userEdge: Pe, aiFill: S, aiEdge: Se };
  }

  function paint(result) {
    palette = result?.colors || null;
    if (!result?.colors || !document.body) { clear(); return; }
    const host = getComputedStyle(document.querySelector('[data-testid="conversation-view"]') || document.body);
    const ink = host.getPropertyValue('--foreground').trim();
    const key = [mode, schemeName, pairing, result.colors.primary, result.colors.accent, Boolean(result.neutral), ink, host.color].join('|');
    if (key === themeKey && style?.isConnected) return;
    themeKey = key;
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const parse = value => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'transparent';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const rgba = ctx.getImageData(0, 0, 1, 1).data;
      return rgba[3] >= 240 ? Array.from(rgba.slice(0, 3)) : null;
    };
    const textLum = luminance(parse(ink) || parse(host.color) || [0, 0, 0]);
    const isDark = contrast(0, textLum) >= contrast(1, textLum);
    let userFill, userEdge, aiFill, aiEdge;
    if (mode === 'manual') {
      userFill = ensureReadable(argbFromHex(result.colors.accent), textLum, isDark);
      aiFill = ensureReadable(argbFromHex(result.colors.primary), textLum, isDark);
      userEdge = result.colors.accent;
      aiEdge = result.colors.primary;
    } else {
      const seedArgb = Number.isInteger(result.seed) ? result.seed : argbFromHex(result.colors.primary);
      const scheme = buildScheme(seedArgb, isDark, schemeName, Boolean(result.neutral));
      const roles = pickRoles(scheme, pairing);
      userFill = ensureReadable(roles.userFill, textLum, isDark);
      const fallbackAi = !result.neutral && roles.userFill === roles.aiFill
        ? MaterialDynamicColors.surfaceContainerHigh.getArgb(scheme)
        : roles.aiFill;
      aiFill = ensureReadable(fallbackAi, textLum, isDark);
      userEdge = hexFromArgb(roles.userEdge).toLowerCase();
      aiEdge = hexFromArgb(!result.neutral && roles.userFill === roles.aiFill
        ? MaterialDynamicColors.outline.getArgb(scheme) : roles.aiEdge).toLowerCase();
    }
    if (!style?.isConnected) {
      style = document.createElement('style');
      style.id = 'agy-theme-smart-palette';
      (document.head || document.documentElement).append(style);
    }
    style.textContent = `
      [data-testid="conversation-view"] {
        --agy-theme-smart-user: ${userEdge};
        --agy-theme-smart-ai: ${aiEdge};
        --agy-theme-smart-user-fill: ${hexFromArgb(userFill).toLowerCase()};
        --agy-theme-smart-ai-fill: ${hexFromArgb(aiFill).toLowerCase()};
      }
    `;
  }

  function loadImage(url, signal) {
    if (!url) return Promise.resolve(null);
    const image = new Image();
    if (/^https?:/.test(url)) image.crossOrigin = 'anonymous';
    image.src = url;
    return image.decode().then(() => signal.aborted ? null : readFrame(image)).catch(() => null);
  }
  function videoReady(video, signal) {
    if (video.readyState >= 2 || video.error) return Promise.resolve();
    return new Promise(resolve => {
      const finish = () => {
        video.removeEventListener('loadeddata', finish);
        video.removeEventListener('error', finish);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      video.addEventListener('loadeddata', finish);
      video.addEventListener('error', finish);
      signal.addEventListener('abort', finish, { once: true });
    });
  }
  function videoFrame(video, signal) {
    return new Promise(resolve => {
      let frame = null;
      const finish = () => {
        clearTimeout(timer);
        if (frame !== null) video.cancelVideoFrameCallback?.(frame);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, 340);
      if (video.requestVideoFrameCallback) frame = video.requestVideoFrameCallback(finish);
      signal.addEventListener('abort', finish, { once: true });
    });
  }
  async function sample(candidate, signal) {
    const { element, url, kind, capture, poster } = candidate;
    if (kind === 'tile') return loadImage(url, signal);
    if (kind === 'scene') {
      try {
        const result = capture(readFrame);
        if (result && !result.nearBlack) return result;
      } catch {}
      return loadImage(poster, signal);
    }
    if (kind === 'video') {
      await videoReady(element, signal);
      let result = null;
      for (let attempt = 0; attempt < 5 && !signal.aborted && !element.error && current(); attempt++) {
        await videoFrame(element, signal);
        if (signal.aborted || !current()) return null;
        if (element.readyState < 2 || !element.videoWidth) continue;
        try { result = readFrame(element); } catch { break; }
        if (result && !result.nearBlack) return result;
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      const fallback = await loadImage(poster, signal);
      return (fallback && !fallback.nearBlack) ? fallback : (result || fallback);
    }
    try {
      await element.decode();
      return signal.aborted || !current() ? null : readFrame(element);
    } catch { return null; }
  }
  const reset = () => {
    pending?.abort();
    pending = source = sampled = null;
  };
  function sync(prefs) {
    mode = prefs?.bgPaletteMode;
    pairing = ['harmonic', 'tiered', 'shifted'].includes(prefs?.bgPalettePairing) ? prefs.bgPalettePairing : 'harmonic';
    schemeName = ['tonalSpot', 'neutral', 'vibrant'].includes(prefs?.bgPaletteScheme) ? prefs.bgPaletteScheme : 'tonalSpot';
    if (mode === 'seed') {
      if (pending || !current()) reset();
      const primary = prefs?.bgPalettePrimary;
      if (valid(primary)) {
        const seedArgb = argbFromHex(primary);
        const isNeutral = Hct.fromInt(seedArgb).chroma < 8;
        paint({ seed: seedArgb, neutral: isNeutral, colors: { primary: primary.toLowerCase(), accent: primary.toLowerCase() } });
      } else {
        paint(null);
      }
      return;
    }
    if (mode !== 'auto') {
      if (pending || !current()) reset();
      const { bgPalettePrimary: primary, bgPaletteAccent: accent } = prefs || {};
      paint((mode === 'manual' || mode === 'locked') && valid(primary) && valid(accent)
        ? { colors: { primary, accent }, neutral: false } : null);
      return;
    }
    const candidate = activeMedia();
    if (sameMedia(candidate, source) && sampled) { paint(sampled); return; }
    reset();
    paint(null);
    if (!candidate) return;
    source = candidate;
    pending = new AbortController();
    const { signal } = pending;
    void sample(candidate, signal).catch(() => null).then(result => {
      if (signal.aborted || !current()) return;
      pending = null;
      sampled = result || null;
      paint(sampled);
    });
  }
  return {
    sync,
    state() { return palette && (mode !== 'auto' || current()) ? { ...palette } : null; },
    dispose() { reset(); paint(null); },
  };
}

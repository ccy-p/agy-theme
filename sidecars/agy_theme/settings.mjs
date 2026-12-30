import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const BUBBLE_OPTIONS = Object.freeze({
  paletteBubbles:false,
  bubbleUserAvatar: '',
  bubbleUserColor: '',
  bubbleUserOpacity: -1,
  bubbleUserRadius: -1,
  bubbleUserTail: false,
  bubbleAiAvatar: '',
  bubbleAiColor: '',
  bubbleAiOpacity: -1,
  bubbleAiRadius: -1,
  bubbleAiTail: false,
  bubbleShowModel: false,
  bubbleShowTime: false,
  bubbleShowDuration: false,
  bubbleShowTokens: false,
  bubbleShowSpeed: false,
  bubbleAvatarSize: 34,
});
export const DEFAULT_SETTINGS = Object.freeze({
  ...BUBBLE_OPTIONS,
  scenesEnabled:false,
  sceneMode:'time',
  sceneManual:false,
  sceneInterval:15,
  scenePlaylist:Object.freeze([]),
  sceneDay:'',
  sceneNight:'',
  sceneSaver:'',
  scenePower:false,
  ambientMode:'off',
  ambientDensity:32,
  ambientSpeed:100,
  ambientFps:24,
  glassMode:'off',
  composerCustom:false,
  composerColor:'#293548',
  composerOpacity:72,
  composerRadius:14,
  composerMaterial:'inherit',
  bgPaletteMode: 'off',
  bgPalettePairing: 'harmonic',
  bgPaletteScheme: 'tonalSpot',
  bgPalettePrimary: '#3b82f6',
  bgPaletteAccent: '#a855f7',
  settingsLanguage: 'zh-CN',
  sidebarThemeColor: 'violet',
  sidebarWallpaperCap: 35,
  sidebarCardFinish: 'frost',
  themeColor: 'blue',
  customBubbleColorEnabled: false,
  aiBubbleEnabled: false,
  aiBubbleStyle: 'translucent',
  aiBubbleOpacity: 74,
  aiReplyCompact: false,
  aiReplyCompactLines: 2,
  bgWallpaperEnabled: false,
  bgWallpaper: 'none',
  bgInnerOpacity: 20,
  bgOuterOpacity: 35,
  bgBlur: 0,
  bgInnerBlur: 0,
  bgOuterBlur: 0,
  bgOuterGlass: 'off',
  bgFocusX: 50,
  bgFocusY: 50,
  bgImageZoom: 100,
  bgThemeMode: 'auto',
  bgFitMode: 'cover',
  bgFlipX: false,
  bgFlipY: false,
  bgFilterPreset: 'none',
  bgColorOptions: false,
  bgBrightness: 100,
  bgContrast: 100,
  bgSaturate: 100,
  bgHue: 0,
  bgVideoMuted: true,
  bgVideoVolume: 50,
  bgPlaybackRate: 100,
  bgSceneFps: 30,
  bgSceneScale: 200,
  bgScenePost: 'high',
  bgSceneParticles: 'high',
  bgSceneAa: 'off',
  bubblePreset: 'legacy',
  replyCollapseEnabled: true,
  wallpaperTipDismissed: false,
});
export const CHOICES = {
  bgPaletteMode: ['off', 'auto', 'seed', 'locked', 'manual'],
  bgPalettePairing: ['harmonic', 'tiered', 'shifted'],
  bgPaletteScheme: ['tonalSpot', 'neutral', 'vibrant'],
  paletteBubbles:[true,false],
  scenesEnabled:[true,false],
  sceneMode:['time','playlist'],
  sceneManual:[true,false],
  scenePower:[true,false],
  ambientMode:['off','snow','sakura','firefly','rain','starlight','ember'],
  ambientFps:[12,24,40],
  glassMode:['off','frost','acrylic','crystal','liquid'],
  composerCustom:[true,false],
  composerMaterial:['inherit','off','frost','acrylic','crystal','liquid'],
  bubbleUserTail: [true, false],
  bubbleAiTail: [true, false],
  bubbleShowModel: [true, false],
  bubbleShowTime: [true, false],
  bubbleShowDuration: [true, false],
  bubbleShowTokens: [true, false],
  bubbleShowSpeed: [true, false],
  settingsLanguage: ['en', 'zh-CN', 'zh-TW'],
  sidebarThemeColor: ['blue', 'green', 'amber', 'rose', 'violet', 'teal'],
  sidebarCardFinish: ['flat', 'frost', 'acrylic', 'crystal', 'liquid'],
  themeColor: ['blue', 'green', 'amber', 'rose', 'violet', 'teal'],
  customBubbleColorEnabled: [true, false],
  aiBubbleEnabled: [true, false],
  aiBubbleStyle: ['glass', 'translucent', 'solid', 'outline'],
  aiReplyCompact: [true, false],
  bgWallpaperEnabled: [true, false],
  bgThemeMode: ['auto', 'dark', 'light'],
  bgOuterGlass: ['off', 'tint', 'frost', 'acrylic', 'liquid'],
  bgFitMode: ['cover', 'contain', 'fill', 'none', 'tile'],
  bgFlipX: [true, false],
  bgFlipY: [true, false],
  bgFilterPreset: ['none', 'grayscale', 'sepia', 'warm', 'cool', 'vivid', 'soft', 'contrast', 'invert'],
  bgColorOptions: [true, false],
  bgVideoMuted: [true, false],
  bgSceneFps: [30, 60],
  bgSceneScale: [75, 100, 150, 200],
  bgScenePost: ['off', 'medium', 'high'],
  bgSceneParticles: ['off', 'low', 'medium', 'high'],
  bgSceneAa: ['off', 'fxaa'],
  bubblePreset: ['legacy','neutral','follow','wallpaper','custom','violet','blue','rose','mint','amber'],
  replyCollapseEnabled: [true,false],
  wallpaperTipDismissed: [true,false],
};
export const THEME_TEMPLATE_KEYS = Object.freeze([
  'bgWallpaperEnabled', 'bgFitMode', 'bgFocusX', 'bgFocusY', 'bgImageZoom', 'bgFlipX', 'bgFlipY', 'bgThemeMode',
  'bgInnerOpacity', 'bgOuterOpacity', 'bgBlur', 'bgInnerBlur', 'bgOuterBlur', 'bgOuterGlass',
  'bgFilterPreset', 'bgColorOptions', 'bgBrightness', 'bgContrast', 'bgSaturate', 'bgHue',
  'bgVideoMuted', 'bgVideoVolume', 'bgPlaybackRate',
  'bgSceneFps', 'bgSceneScale', 'bgScenePost', 'bgSceneParticles', 'bgSceneAa',
  'ambientMode', 'ambientDensity', 'ambientSpeed', 'ambientFps',
  'aiBubbleEnabled', 'bubblePreset', 'bgPaletteMode', 'bgPalettePairing', 'bgPaletteScheme',
  'bgPalettePrimary', 'bgPaletteAccent', 'paletteBubbles', 'customBubbleColorEnabled', 'themeColor',
  'aiBubbleStyle', 'aiBubbleOpacity',
  'bubbleUserColor', 'bubbleUserOpacity', 'bubbleUserRadius', 'bubbleUserTail',
  'bubbleAiColor', 'bubbleAiOpacity', 'bubbleAiRadius', 'bubbleAiTail',
  'replyCollapseEnabled', 'aiReplyCompact', 'aiReplyCompactLines',
  'glassMode', 'composerCustom', 'composerColor', 'composerOpacity', 'composerRadius', 'composerMaterial',
]);
export const LOCAL_THEME_KEYS = Object.freeze([...THEME_TEMPLATE_KEYS, 'bgWallpaper']);
export const RANGES = {
  sidebarWallpaperCap:[0,100],
  composerOpacity:[0,100],
  composerRadius:[0,36],
  sceneInterval:[1,1440],
  ambientDensity:[4,120],
  ambientSpeed:[25,250],
  bubbleUserOpacity: [-1, 100],
  bubbleAiOpacity: [-1, 100],
  bubbleUserRadius: [-1, 32],
  bubbleAiRadius: [-1, 32],
  bubbleAvatarSize: [24, 48],
  bgInnerOpacity: [0, 100],
  bgOuterOpacity: [0, 100],
  bgBlur: [0, 24],
  bgInnerBlur: [0, 24],
  bgOuterBlur: [0, 24],
  bgFocusX: [0, 100],
  bgFocusY: [0, 100],
  bgImageZoom: [100, 300],
  bgBrightness: [20, 200],
  bgContrast: [20, 200],
  bgSaturate: [0, 200],
  bgHue: [-180, 180],
  bgVideoVolume: [0, 100],
  bgPlaybackRate: [25, 200],
  aiBubbleOpacity: [0, 100],
  aiReplyCompactLines: [1, 4],
};

export function validateSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const glassAlias = { frost2:'frost', acrylic2:'acrylic', crystal2:'crystal', liquid2:'liquid' };
  const mapped = { ...raw };
  for (const k of ['glassMode', 'composerMaterial']) {
    if (typeof mapped[k] === 'string' && Object.hasOwn(glassAlias, mapped[k])) mapped[k] = glassAlias[mapped[k]];
  }
  if (mapped.bgScenePost === 'low') mapped.bgScenePost = 'medium';
  const accepted = (schema, test) => Object.entries(schema)
    .filter(([key, range]) => Object.hasOwn(mapped, key) && test(mapped[key], range))
    .map(([key]) => [key, mapped[key]]);
  const choices = accepted(CHOICES, (value, values) => values.includes(value));
  const numbers = accepted(RANGES, (value, [min, max]) => Number.isInteger(value) && value >= min && value <= max);
  const validStrings = [];
  const validLists = [];
  for (const key of ['bubbleUserAvatar', 'bubbleAiAvatar']) {
    if (!Object.hasOwn(mapped, key) || typeof mapped[key] !== 'string') continue;
    const avatar = mapped[key].replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    const len = typeof Intl?.Segmenter === 'function'
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(avatar)].length
      : Array.from(avatar).length;
    if (len <= 12 && avatar.length <= 32) {
      validStrings.push([key, avatar]);
    }
  }
  for (const key of ['composerColor','bgPalettePrimary','bgPaletteAccent']) {
    if (Object.hasOwn(raw, key) && typeof raw[key] === 'string' && /^#[0-9a-f]{6}$/i.test(raw[key])) validStrings.push([key, raw[key]]);
  }
  for (const key of ['bubbleUserColor', 'bubbleAiColor']) {
    if (typeof raw?.[key] === 'string') {
      const bg = raw[key].trim().toLowerCase();
      if (bg === '' || /^#[0-9a-f]{6}$/.test(bg)) validStrings.push([key, bg]);
    }
  }
  if (Object.hasOwn(raw, 'bgWallpaper') && typeof raw.bgWallpaper === 'string') {
    const wp = raw.bgWallpaper.trim();
    if (wp === 'none' || /^wp-[a-z0-9_-]{1,56}$/i.test(wp)) validStrings.push(['bgWallpaper', wp]);
  }
  const wallpaperId = id => typeof id === 'string' && /^wp-[a-z0-9_-]{1,56}$/i.test(id);
  for (const key of ['sceneDay','sceneNight','sceneSaver']) {
    if (Object.hasOwn(raw,key) && (raw[key] === '' || wallpaperId(raw[key]))) validStrings.push([key,raw[key]]);
  }
  if (Object.hasOwn(raw,'scenePlaylist') && Array.isArray(raw.scenePlaylist)) {
    validLists.push(['scenePlaylist',[...new Set(raw.scenePlaylist.filter(wallpaperId))].slice(0,100)]);
  }
  return Object.fromEntries([...choices, ...numbers, ...validStrings, ...validLists]);
}

export const normalizeSettings = raw => {
  const valid = validateSettings(raw);
  if (valid.bgBlur > 0) {
    if (!Object.hasOwn(valid, 'bgInnerBlur')) valid.bgInnerBlur = valid.bgBlur;
    if (!Object.hasOwn(valid, 'bgOuterBlur')) valid.bgOuterBlur = valid.bgBlur;
  }
  return { ...DEFAULT_SETTINGS, ...valid };
};

export function createSettingsStore(filePath = join(homedir(), '.gemini', 'config', 'agy-theme', 'settings.json')) {
  let cached = { ...DEFAULT_SETTINGS };
  let lastStat = '';
  function read() {
    try {
      const stat = statSync(filePath, { bigint: true });
      const key = `${stat.ino}:${stat.size}:${stat.mtimeNs}`;
      if (key !== lastStat) {
        const raw = JSON.parse(readFileSync(filePath, 'utf8'));
        cached = normalizeSettings(raw);
        lastStat = key;
      }
    } catch (error) {
      if (error?.code === 'ENOENT' || error instanceof SyntaxError) {
        cached = { ...DEFAULT_SETTINGS };
        lastStat = '';
      }
    }
    return { ...cached, scenePlaylist:[...(cached.scenePlaylist || [])] };
  }
  function update(patch) {
    const current = read();
    const valid = validateSettings(patch);
    const next = normalizeSettings({ ...current, ...valid });
    mkdirSync(dirname(filePath), { recursive: true });
    const tmp = filePath + '.' + process.pid + '.tmp';
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8');
    renameSync(tmp, filePath);
    lastStat = '';
    return next;
  }
  return { read, update };
}

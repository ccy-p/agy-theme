export const SCENE_ASSET_RE = /^(?:live\.json|(?:tex-\d{1,3}|poster|preview)\.(?:png|jpg|webp|gif)|bgm\.(?:mp3|ogg|oga|wav|m4a|flac|aac))$/;
export const SCENE_AUDIO_RE = /^bgm\.(?:mp3|ogg|oga|wav|m4a|flac|aac)$/;
export const SCENE_AUDIO_MIMES = new Map([
  ['.mp3', 'audio/mpeg'],
  ['.ogg', 'audio/ogg'],
  ['.oga', 'audio/ogg'],
  ['.wav', 'audio/wav'],
  ['.m4a', 'audio/mp4'],
  ['.flac', 'audio/flac'],
  ['.aac', 'audio/aac'],
]);

const compact = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100);
const scalar = value => typeof value === 'boolean' || Number.isFinite(value)
  || (typeof value === 'string' && value.length <= 128);

function parseWeColor(value) {
  if (typeof value !== 'string') return null;
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n) || n < 0 || n > 1)) return null;
  return parts.map(n => Number(n.toFixed(3))).join(' ');
}

function localize(text, localization) {
  if (!localization || typeof localization !== 'object' || typeof text !== 'string') return text;
  if (Object.hasOwn(localization, text) && typeof localization[text] === 'string' && localization[text].trim()) {
    return localization[text];
  }
  const trimmed = text.trim();
  if (trimmed && Object.hasOwn(localization, trimmed) && typeof localization[trimmed] === 'string' && localization[trimmed].trim()) {
    return localization[trimmed];
  }
  return text;
}

export function extractProjectControls(definitions = {}, values = {}, localization = null) {
  if (!definitions || typeof definitions !== 'object') return [];
  const entries = Object.entries(definitions)
    .filter(([name, def]) => {
      if (!def || typeof def !== 'object' || def.editable === false) return false;
      if (name.toLowerCase() === 'schemecolor' && def.text === 'ui_browse_properties_scheme_color') return false;
      return ['bool', 'boolean', 'combo', 'slider', 'color'].includes(def.type);
    })
    .sort(([, a], [, b]) => (Number(a.order) || 0) - (Number(b.order) || 0))
    .slice(0, 24);
  return entries.flatMap(([name, def]) => {
    const label = compact(localize(def.text, localization)) || name;
    const raw = Object.hasOwn(values, name) ? values[name] : def.value;
    if (def.type === 'combo') {
      const options = (Array.isArray(def.options) ? def.options : []).slice(0, 64)
        .filter(option => option && scalar(option.value))
        .map(option => ({ label: compact(localize(option.label, localization)) || String(option.value), value: option.value }));
      if (!options.length) return [];
      const current = options.find(option => Object.is(option.value, raw))
        || options.find(option => String(option.value) === String(raw));
      return [{ name, label, type: 'combo', value: current?.value ?? options[0].value, options }];
    }
    if (def.type === 'slider') {
      const min = Number.isFinite(Number(def.min)) ? Number(def.min) : 0;
      const max = Number.isFinite(Number(def.max)) ? Number(def.max) : 100;
      if (max <= min) return [];
      const step = Number.isFinite(Number(def.step)) && Number(def.step) > 0 ? Number(def.step) : (def.fraction ? 0.01 : 1);
      const precision = Number.isInteger(def.precision) ? Math.max(0, Math.min(4, def.precision)) : (def.fraction || step < 1 ? 2 : 0);
      const num = Number.isFinite(Number(raw)) ? Number(raw) : Number(def.value);
      const value = Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : min;
      return [{ name, label, type: 'slider', value: Number(value.toFixed(precision)), min, max, step, precision }];
    }
    if (def.type === 'color') {
      const color = parseWeColor(raw) || parseWeColor(def.value) || '1 1 1';
      return [{ name, label, type: 'color', value: color }];
    }
    const value = [true, 1, '1', 'true', 'on'].includes(raw);
    return [{ name, label, type: 'bool', value }];
  });
}

export function validSceneProperty(control, value) {
  if (!control) return false;
  if (control.type === 'bool') return typeof value === 'boolean';
  if (control.type === 'combo') return control.options.some(option => Object.is(option.value, value));
  if (control.type === 'slider') {
    return typeof value === 'number' && Number.isFinite(value)
      && value >= control.min - 1e-6 && value <= control.max + 1e-6;
  }
  if (control.type === 'color') return parseWeColor(value) !== null;
  return false;
}

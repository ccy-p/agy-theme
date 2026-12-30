import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUBBLE_COLOR_PRESETS = Object.freeze([
  { id: 'blue', hex: '#3b82f6', label: '主线 / 提问' },
  { id: 'green', hex: '#22c55e', label: '已解决 / 确认' },
  { id: 'amber', hex: '#f59e0b', label: '待确认 / 待办' },
  { id: 'rose', hex: '#ef4444', label: '重点 / 排查' },
  { id: 'violet', hex: '#a855f7', label: '分支 / 思路' },
  { id: 'teal', hex: '#14b8a6', label: '参考 / 补充' },
]);

const VALID_COLOR_IDS = new Set(BUBBLE_COLOR_PRESETS.map(p => p.id));

const bubbleSurfaces = ':is([data-testid="user-message-bubble"], [data-testid="agent-response"])';

export const BUBBLE_COLOR_CSS = `
[data-agy-theme-turn-color] [data-testid="user-message-bubble"] {
  background-color: color-mix(in srgb, var(--agy-theme-turn-accent) 13%, transparent) !important;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--agy-theme-turn-accent) 34%, transparent);
  transition: background-color 0.18s ease, box-shadow 0.18s ease;
}
[data-agy-theme-turn-color] > [data-testid="agent-response"]:not([data-agy-theme-no-rail]) {
  border-left: 2.5px solid color-mix(in srgb, var(--agy-theme-turn-accent) 55%, transparent);
  padding-left: 10px;
  border-radius: 2px;
  transition: border-color 0.18s ease;
}
/* Use the host palette when provided and avoid dark fallback fills in light mode. */
[data-agy-theme-dual-bubble] {
  --agy-theme-bubble-base: var(--card, var(--vscode-editor-background, var(--background, #f7f8fa)));
  --agy-theme-avatar-size: 34px;
}
.dark [data-agy-theme-dual-bubble], [data-theme="dark"] [data-agy-theme-dual-bubble] {
  --agy-theme-bubble-base: var(--card, var(--vscode-editor-background, var(--background, #23252d)));
}
/* Keep user and assistant decorations within their own native scroll flow.
   An explicitly marked turn wins over the wallpaper's automatic palette. */
[data-agy-theme-dual-bubble] :is([data-testid="user-message-bubble"], .agy-user-bubble-frame) {
  --agy-theme-bubble-tone: var(--agy-theme-user-color, var(--agy-theme-turn-choice, var(--agy-theme-user-source, var(--agy-theme-turn-accent))));
  --agy-theme-fill-ratio: var(--agy-theme-user-opacity, var(--agy-theme-bubble-bg-op, 55%));
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] {
  --agy-theme-bubble-tone: var(--agy-theme-ai-color, var(--agy-theme-turn-choice, var(--agy-theme-ai-source, var(--agy-theme-turn-accent))));
  --agy-theme-fill-ratio: var(--agy-theme-ai-opacity, var(--agy-theme-bubble-bg-op, 55%));
}
/* The native frame can paint a second fill behind the message. */
[data-agy-theme-dual-bubble] .agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]) {
  background: transparent !important;
  box-shadow: none !important;
}
[data-agy-theme-dual-bubble][data-agy-theme-user-decor] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *)) {
  position: relative;
  overflow: visible !important;
  margin-right: var(--agy-theme-user-gutter) !important;
  max-width: calc(100% - var(--agy-theme-user-gutter)) !important;
  --agy-theme-avatar: var(--agy-theme-user-avatar);
  --agy-theme-avatar-img: var(--agy-theme-user-avatar-img);
  --agy-theme-tail: var(--agy-theme-user-tail);
  --agy-theme-avatar-right: calc(-1 * (var(--agy-theme-avatar-size, 34px) + 10px));
  --agy-theme-tail-right: -7px;
  --agy-theme-tail-shape: polygon(0 0, 100% 38%, 0 100%);
  --agy-theme-tail-top: clamp(12px, var(--agy-theme-user-radius, 14px), 18px);
}
[data-agy-theme-dual-bubble][data-agy-theme-ai-decor] [data-testid="agent-response"] {
  margin-left: var(--agy-theme-ai-gutter) !important;
  min-width: min(160px, 100% - var(--agy-theme-ai-gutter)) !important;
  max-width: calc(100% - var(--agy-theme-ai-gutter)) !important;
  --agy-theme-avatar: var(--agy-theme-ai-avatar);
  --agy-theme-avatar-img: var(--agy-theme-ai-avatar-img);
  --agy-theme-tail: var(--agy-theme-ai-tail);
  --agy-theme-avatar-left: calc(-1 * (var(--agy-theme-avatar-size, 34px) + 10px));
  --agy-theme-tail-left: -7px;
  --agy-theme-tail-shape: polygon(100% 0, 0 38%, 100% 100%);
  --agy-theme-tail-top: clamp(12px, var(--agy-theme-ai-radius, 14px), 18px);
}
[data-agy-theme-dual-bubble][data-agy-theme-user-named="true"] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *)),
[data-agy-theme-dual-bubble][data-agy-theme-ai-named="true"] [data-testid="agent-response"] {
  margin-top: 24px !important;
  position: relative !important;
  overflow: visible !important;
}
[data-agy-theme-dual-bubble][data-agy-theme-ai-decor] [data-testid="agent-response"]::before,
[data-agy-theme-dual-bubble][data-agy-theme-user-decor] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *))::before {
  content: var(--agy-theme-avatar, none);
  position: absolute;
  pointer-events: none;
  user-select: none;
  top: 2px;
  left: var(--agy-theme-avatar-left, auto);
  right: var(--agy-theme-avatar-right, auto);
  width: var(--agy-theme-avatar-size, 34px);
  height: var(--agy-theme-avatar-size, 34px);
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--foreground, currentColor);
  font: 600 clamp(10px, calc(var(--agy-theme-avatar-size, 34px) * 0.38), 16px)/1 system-ui, sans-serif;
  background-color: color-mix(in srgb, var(--agy-theme-bubble-tone) 16%, var(--agy-theme-bubble-base));
  background-image: var(--agy-theme-avatar-img, none);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--agy-theme-bubble-tone) 42%, transparent);
}
[data-agy-theme-dual-bubble][data-agy-theme-ai-avatar-img="true"] [data-testid="agent-response"]::before,
[data-agy-theme-dual-bubble][data-agy-theme-user-avatar-img="true"] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *))::before {
  content: "" !important;
}
[data-agy-theme-dual-bubble][data-agy-theme-ai-named="true"] [data-testid="agent-response"]::before,
[data-agy-theme-dual-bubble][data-agy-theme-user-named="true"] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *))::before {
  top: -18px;
}
.agy-theme-sender-name {
  position: absolute;
  bottom: calc(100% + 4px);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px !important;
  font-weight: 500;
  line-height: 1.25 !important;
  color: var(--foreground, currentColor);
  opacity: .78;
  pointer-events: none;
  user-select: none;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] > .agy-theme-sender-name { left: 2px; }
[data-agy-theme-dual-bubble] :is(.agy-user-bubble-frame, [data-testid="user-message-bubble"]) > .agy-theme-sender-name { right: 2px; }
[data-agy-theme-dual-bubble][data-agy-theme-ai-decor] [data-testid="agent-response"]::after,
[data-agy-theme-dual-bubble][data-agy-theme-user-decor] :is(.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *))::after {
  content: var(--agy-theme-tail, none);
  position: absolute;
  pointer-events: none;
  top: var(--agy-theme-tail-top);
  left: var(--agy-theme-tail-left, auto);
  right: var(--agy-theme-tail-right, auto);
  width: 7px;
  height: 10px;
  clip-path: var(--agy-theme-tail-shape);
  background: color-mix(in srgb, var(--agy-theme-bubble-tone) 55%, var(--agy-theme-bubble-base));
}
.agy-theme-reply-facts {
  margin-top: 8px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
  opacity: .82;
  overflow-wrap: anywhere;
  pointer-events: none;
  user-select: none;
}
[data-agy-theme-dual-bubble] [data-testid="user-message-bubble"] {
  border-radius: var(--agy-theme-user-radius, 14px 4px 14px 14px) !important;
  transition: background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] {
  position: relative !important;
  box-sizing: border-box !important;
  width: fit-content !important;
  min-width: min(160px, 100%) !important;
  max-width: 100% !important;
  border-radius: var(--agy-theme-ai-radius, 4px 14px 14px 14px) !important;
  padding: 10px 14px !important;
  margin-top: 8px !important;
  margin-bottom: 6px !important;
  overflow: visible !important;
  overflow-wrap: anywhere;
  transition: background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}
/* Keep the host's column/full table layouts inside the reply, not the wider chat viewport. */
[data-agy-theme-dual-bubble] [data-testid="agent-response"] .md-table-host {
  width: 100% !important;
  margin-inline: 0 !important;
  transform: none !important;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] :is(
  [data-step-list], [data-step-rows] > *, [data-markdown-root],
  .md-table-host, .md-table-scroll, .md-code-surface, .md-code-surface .line-content, pre
) {
  box-sizing: border-box;
  min-width: 0 !important;
  max-width: 100% !important;
}
/* Relax the generated 20ch column minimum without changing the host's measurement pass. */
[data-agy-theme-dual-bubble] [data-testid="agent-response"] [data-md-table]:not([data-md-table-measuring]) :is(th, td) > div {
  min-width: 4ch !important;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] :is(th, td, .inline-pill-wrap, a) {
  white-space: normal !important;
  overflow-wrap: anywhere !important;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] .inline-pill-wrap {
  min-width: 0 !important;
  max-width: 100% !important;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] .md-table-scroll {
  overflow-x: auto;
}
/* Plain Markdown tables may not have a host scroll wrapper. */
[data-agy-theme-dual-bubble] [data-testid="agent-response"] table:not(.md-table-scroll table) {
  display: block;
  min-width: 0 !important;
  max-width: 100%;
  overflow-x: auto;
}
[data-agy-theme-dual-bubble] [data-testid="agent-response"] :is(pre, code, .md-code-surface .line-content) {
  white-space: pre-wrap !important;
  overflow-wrap: anywhere !important;
}
/* Paint inside the bubble bounds. Backdrop filters on scrolling replies
   create containing blocks for fixed descendants such as tooltips. */
[data-agy-theme-dual-bubble] ${bubbleSurfaces} {
  --agy-theme-bubble-tint: var(--agy-theme-bubble-tone, #8795a9);
  background: transparent !important;
  border: 1px solid transparent !important;
  box-shadow: none !important;
}
[data-agy-theme-palette-bubbles]:not([data-agy-theme-user-custom-color])
  [data-testid="user-message-bubble"]:not([data-agy-theme-turn-mark] *) {
  --agy-theme-palette-fill: var(--agy-theme-smart-user-fill);
}
[data-agy-theme-palette-bubbles]:not([data-agy-theme-ai-custom-color])
  [data-testid="agent-response"]:not([data-agy-theme-turn-mark] *) {
  --agy-theme-palette-fill: var(--agy-theme-smart-ai-fill);
}
[data-agy-theme-dual-bubble="glass"] ${bubbleSurfaces} {
  --agy-theme-glass-highlight: color-mix(in srgb, var(--agy-theme-bubble-tint) 54%, #ffffff);
  --agy-theme-glass-base: var(--agy-theme-palette-fill, color-mix(in srgb, var(--agy-theme-bubble-tint) 33%, var(--agy-theme-bubble-base)));
  --agy-theme-glass-face: var(--agy-theme-palette-fill, color-mix(in srgb, var(--agy-theme-glass-base) 72%, var(--agy-theme-glass-highlight)));
  background: linear-gradient(160deg,
    color-mix(in srgb, var(--agy-theme-glass-face) var(--agy-theme-fill-ratio), transparent),
    color-mix(in srgb, var(--agy-theme-glass-base) calc(var(--agy-theme-fill-ratio) * .84), transparent) 54%,
    color-mix(in srgb, var(--agy-theme-palette-fill, var(--agy-theme-bubble-tint)) calc(var(--agy-theme-fill-ratio) * .32), transparent)) !important;
  border-color: color-mix(in srgb, var(--agy-theme-bubble-tint) 45%, transparent) !important;
  border-top-color: color-mix(in srgb, var(--agy-theme-glass-highlight) 70%, transparent) !important;
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--agy-theme-glass-highlight) 28%, transparent),
              inset 0 -1px 0 color-mix(in srgb, var(--agy-theme-bubble-tint) 20%, transparent) !important;
}
[data-agy-theme-dual-bubble="translucent"] ${bubbleSurfaces} {
  --agy-theme-flat-tint: var(--agy-theme-palette-fill, color-mix(in srgb, var(--agy-theme-bubble-tint) 55%, var(--agy-theme-bubble-base)));
  background-color: color-mix(in srgb, var(--agy-theme-flat-tint) var(--agy-theme-fill-ratio), transparent) !important;
  border-color: color-mix(in srgb, var(--agy-theme-bubble-tint) 24%, transparent) !important;
}
[data-agy-theme-dual-bubble="solid"] ${bubbleSurfaces} {
  --agy-theme-solid-tint: var(--agy-theme-palette-fill, color-mix(in srgb, var(--agy-theme-bubble-tint) 27%, var(--agy-theme-bubble-base)));
  /* Stronger coverage through the middle of the slider with true 0% and 100% endpoints. */
  --agy-theme-solid-alpha: min(calc(var(--agy-theme-fill-ratio) * 1.6), calc(55% + var(--agy-theme-fill-ratio) * .45));
  background-color: color-mix(in srgb, var(--agy-theme-solid-tint) var(--agy-theme-solid-alpha), transparent) !important;
  border-color: color-mix(in srgb, var(--agy-theme-bubble-tint) 44%, var(--agy-theme-bubble-base)) !important;
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--agy-theme-bubble-tint) 16%, transparent) !important;
}
[data-agy-theme-dual-bubble="outline"] ${bubbleSurfaces} {
  background-color: color-mix(in srgb, var(--agy-theme-palette-fill, var(--agy-theme-bubble-tint)) calc(var(--agy-theme-fill-ratio) * .15), transparent) !important;
  border-color: color-mix(in srgb, var(--agy-theme-bubble-tint) 80%, transparent) !important;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--agy-theme-bubble-tint) 33%, transparent) !important;
}
/* Compact / summary collapse bar for long AI replies */
.agy-theme-reply-toggle {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 2px 0;
  margin: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
}
.agy-theme-reply-toggle[data-mode="inline-btn"] {
  justify-content: flex-end;
  padding: 0 0 2px;
  opacity: 0.45;
  transition: opacity 0.14s ease;
}
[data-testid="agent-response"]:hover .agy-theme-reply-toggle[data-mode="inline-btn"],
.agy-theme-reply-toggle[data-mode="inline-btn"]:hover,
.agy-theme-reply-toggle[data-mode="inline-btn"]:focus-visible {
  opacity: 0.95;
}
.agy-theme-reply-summary[hidden] { display: none; }
.agy-theme-reply-summary {
  flex: 1;
  min-width: 0;
  opacity: 0.9;
  display: -webkit-box;
  -webkit-line-clamp: var(--agy-theme-compact-lines, 2);
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.agy-theme-reply-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
  color: inherit;
  opacity: 0.78;
  background: color-mix(in srgb, var(--agy-theme-bubble-tone, var(--agy-theme-turn-accent, currentColor)) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--agy-theme-bubble-tone, var(--agy-theme-turn-accent, currentColor)) 28%, transparent);
  white-space: nowrap;
}
.agy-theme-reply-toggle:hover .agy-theme-reply-pill {
  opacity: 1;
}
[data-testid="agent-response"][data-agy-theme-collapsed="true"] > :not(.agy-theme-reply-toggle):not(.agy-theme-sender-name) {
  display: none !important;
}
[data-testid="agent-response"][data-agy-theme-collapsed="true"] {
  /* Hide direct React text nodes without moving or rewriting them. */
  font-size: 0 !important;
  line-height: 0 !important;
  padding-top: 7px !important;
  padding-bottom: 7px !important;
}
[data-testid="agent-response"][data-agy-theme-collapsed="false"] .agy-theme-reply-toggle[data-mode="summary"] {
  padding-bottom: 6px;
  margin-bottom: 6px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
}
[data-testid="agent-response"][data-agy-theme-collapsed="false"] .agy-theme-reply-toggle[data-mode="summary"] .agy-theme-reply-summary {
  opacity: 0.62;
}
.agy-theme-turn-color-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  cursor: pointer;
}
.agy-theme-turn-color-dot {
  display: block;
  width: 12px;
  height: 12px;
  transition: transform 0.12s ease;
}
.agy-theme-turn-color-dot circle {
  fill: transparent;
  stroke: currentColor;
  stroke-width: 1.4;
  transition: fill 0.15s ease, stroke 0.15s ease;
}
.agy-theme-turn-color-btn[data-colored="true"] .agy-theme-turn-color-dot circle {
  fill: var(--agy-theme-btn-accent);
  stroke: color-mix(in srgb, var(--agy-theme-btn-accent) 72%, #000);
}
.agy-theme-turn-pill-tip {
  position: fixed;
  z-index: 2147483647;
  pointer-events: none;
  padding: 5px 11px;
  border-radius: 999px;
  background: var(--agy-theme-panel-bg, var(--card, #ffffff));
  color: var(--agy-theme-panel-fg, var(--secondary-foreground, var(--foreground, #374151)));
  border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
  backdrop-filter: var(--agy-theme-panel-blur, none);
  -webkit-backdrop-filter: var(--agy-theme-panel-blur, none);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.25;
  white-space: nowrap;
}
.agy-theme-turn-color-pop {
  position: fixed;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 10px;
  background: var(--agy-theme-panel-bg, var(--popover, var(--card, var(--vscode-editorWidget-background, rgba(28, 28, 32, 0.94)))));
  color: var(--agy-theme-panel-fg, var(--popover-foreground, var(--foreground, var(--vscode-editorWidget-foreground, #e5e7eb))));
  border: 1px solid var(--border, color-mix(in srgb, currentColor 14%, transparent));
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
  backdrop-filter: var(--agy-theme-panel-blur, blur(10px));
  -webkit-backdrop-filter: var(--agy-theme-panel-blur, blur(10px));
}
.agy-theme-turn-swatch {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 1.5px solid color-mix(in srgb, currentColor 18%, transparent);
  padding: 0;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.agy-theme-turn-swatch:hover {
  transform: scale(1.18);
}
.agy-theme-turn-swatch[data-active="true"] {
  box-shadow: 0 0 0 2px currentColor;
}
.agy-theme-turn-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-left: 2px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 10%, transparent);
  color: inherit;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.78;
}
.agy-theme-turn-clear:hover {
  opacity: 1;
}
`;

const BUILTIN_PRESET_AVATARS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'preset-avatars');
export const AVATAR_PRESETS = Object.freeze({ pairs: Object.freeze([]) });

export function createAvatarStore(directory = join(homedir(), '.gemini', 'config', 'agy-theme')) {
  const avatarsDir = join(directory, 'avatars');
  const userPresetsDir = join(directory, 'preset-avatars');
  const MAX_BYTES = 512 * 1024;
  const MAX_PAIRS = 32;
  const TYPES = [
    ['image/png', 'png', buf => buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47],
    ['image/jpeg', 'jpg', buf => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff],
    ['image/webp', 'webp', buf => buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP'],
    ['image/gif', 'gif', buf => buf.length > 6 && buf.toString('latin1', 0, 4) === 'GIF8'],
  ];
  const MIME_BY_EXT = Object.fromEntries(TYPES.map(([mime, ext]) => [ext, mime]));
  const SAFE_ID_RE = /^[a-z0-9_-]{1,48}$/i;
  const SAFE_FILE_RE = /^[a-z0-9_-]{1,64}\.(png|jpg|webp|gif)$/i;
  const cache = new Map();
  let presetCacheKey = '';
  let presetCacheList = [];

  function cleanPairLabel(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    if (!cleaned) return '';
    const chars = typeof Intl?.Segmenter === 'function'
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(cleaned)].map(s => s.segment)
      : Array.from(cleaned);
    if (!chars.length || chars.length > 20 || cleaned.length > 48) return '';
    return cleaned;
  }

  function cleanPresetNickname(raw) {
    if (typeof raw !== 'string') return '';
    const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    if (!cleaned) return '';
    const chars = typeof Intl?.Segmenter === 'function'
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(cleaned)].map(s => s.segment)
      : Array.from(cleaned);
    if (chars.length > 12 || cleaned.length > 32) return chars.slice(0, 12).join('');
    return cleaned;
  }

  function parseAvatarDataUrl(dataUrl) {
    const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
    if (!match) return { error: 'type' };
    const type = TYPES.find(([mime]) => mime === match[1]);
    const buf = Buffer.from(match[2], 'base64');
    if (!buf.length || buf.length > MAX_BYTES) return { error: 'size' };
    if (!type[2](buf)) return { error: 'type' };
    return { buf, mime: type[0], ext: type[1] };
  }

  function activeManifestSource() {
    const userManifest = join(userPresetsDir, 'manifest.json');
    try {
      const st = statSync(userManifest, { bigint: true });
      if (st.isFile()) return { dir: userPresetsDir, path: userManifest, key: `u:${st.ino}:${st.size}:${st.mtimeNs}` };
    } catch {}
    const builtinManifest = join(BUILTIN_PRESET_AVATARS_DIR, 'manifest.json');
    try {
      const st = statSync(builtinManifest, { bigint: true });
      if (st.isFile()) return { dir: BUILTIN_PRESET_AVATARS_DIR, path: builtinManifest, key: `b:${st.ino}:${st.size}:${st.mtimeNs}` };
    } catch {}
    return null;
  }

  function readManifestEntries(source) {
    if (!source) return [];
    try {
      const raw = JSON.parse(readFileSync(source.path, 'utf8'));
      const list = Array.isArray(raw?.pairs) ? raw.pairs : [];
      const out = [];
      const seen = new Set();
      for (const entry of list) {
        if (out.length >= MAX_PAIRS) break;
        if (!entry || typeof entry !== 'object') continue;
        if (typeof entry.id !== 'string' || !SAFE_ID_RE.test(entry.id) || seen.has(entry.id)) continue;
        const label = cleanPairLabel(entry.label);
        if (!label) continue;
        if (typeof entry.userFile !== 'string' || !SAFE_FILE_RE.test(entry.userFile)) continue;
        if (typeof entry.aiFile !== 'string' || !SAFE_FILE_RE.test(entry.aiFile)) continue;
        seen.add(entry.id);
        const userName = cleanPresetNickname(entry.userName);
        const aiName = cleanPresetNickname(entry.aiName);
        out.push({
          id: entry.id,
          label,
          userFile: entry.userFile,
          aiFile: entry.aiFile,
          ...(userName && { userName }),
          ...(aiName && { aiName }),
        });
      }
      return out;
    } catch { return []; }
  }

  function readPresetImage(dir, fileName) {
    const m = SAFE_FILE_RE.exec(fileName);
    if (!m) return null;
    try {
      const buf = readFileSync(join(dir, fileName));
      if (!buf.length || buf.length > MAX_BYTES) return null;
      const ext = m[1].toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) return null;
      const hash = createHash('sha256').update(buf).digest('hex');
      const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      return { buf, ext, mime, hash, dataUrl };
    } catch { return null; }
  }

  function loadPairs() {
    const source = activeManifestSource();
    const key = source ? source.key : 'empty';
    if (key === presetCacheKey) return presetCacheList;
    const loaded = [];
    for (const entry of readManifestEntries(source)) {
      const userImg = readPresetImage(source.dir, entry.userFile);
      const aiImg = readPresetImage(source.dir, entry.aiFile);
      if (!userImg || !aiImg) continue;
      loaded.push({
        id: entry.id,
        label: entry.label,
        userName: entry.userName || '',
        aiName: entry.aiName || '',
        userFile: entry.userFile,
        aiFile: entry.aiFile,
        userBuf: userImg.buf,
        userExt: userImg.ext,
        userHash: userImg.hash,
        userDataUrl: userImg.dataUrl,
        aiBuf: aiImg.buf,
        aiExt: aiImg.ext,
        aiHash: aiImg.hash,
        aiDataUrl: aiImg.dataUrl,
      });
    }
    presetCacheKey = key;
    presetCacheList = loaded;
    return presetCacheList;
  }

  function writeUserManifest(entries) {
    mkdirSync(userPresetsDir, { recursive: true });
    const manifestPath = join(userPresetsDir, 'manifest.json');
    const tmp = `${manifestPath}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify({ pairs: entries }, null, 2) + '\n', 'utf8');
    renameSync(tmp, manifestPath);
    presetCacheKey = '';
  }

  function ensureUserEntries() {
    const source = activeManifestSource();
    if (!source) return [];
    const entries = readManifestEntries(source);
    if (source.dir === userPresetsDir) return entries;
    mkdirSync(userPresetsDir, { recursive: true });
    const copied = [];
    for (const entry of entries) {
      try {
        const uBuf = readFileSync(join(source.dir, entry.userFile));
        const aBuf = readFileSync(join(source.dir, entry.aiFile));
        writeFileSync(join(userPresetsDir, entry.userFile), uBuf);
        writeFileSync(join(userPresetsDir, entry.aiFile), aBuf);
        copied.push(entry);
      } catch {}
    }
    return copied;
  }

  function writeFileAtomic(target, buf) {
    const tmp = `${target}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(tmp, buf);
    renameSync(tmp, target);
  }

  function findRoleFile(role) {
    try {
      for (const name of readdirSync(avatarsDir)) {
        const m = new RegExp(`^${role}\\.(png|jpg|webp|gif)$`).exec(name);
        if (m) return { path: join(avatarsDir, name), ext: m[1] };
      }
    } catch {}
    return null;
  }

  function readRole(role) {
    const found = findRoleFile(role);
    if (!found) { cache.delete(role); return { url: '', key: '', hash: '' }; }
    try {
      const st = statSync(found.path, { bigint: true });
      if (!st.isFile() || st.size <= 0n || st.size > BigInt(MAX_BYTES)) return { url: '', key: '', hash: '' };
      const key = `${found.ext}:${st.ino}:${st.size}:${st.mtimeNs}`;
      const hit = cache.get(role);
      if (hit?.key === key) return { url: hit.url, key, hash: hit.hash };
      const buf = readFileSync(found.path);
      const url = `data:${MIME_BY_EXT[found.ext]};base64,${buf.toString('base64')}`;
      const hash = createHash('sha256').update(buf).digest('hex');
      cache.set(role, { key, url, hash });
      return { url, key, hash };
    } catch { return { url: '', key: '', hash: '' }; }
  }

  function readAll() {
    const user = readRole('user');
    const ai = readRole('ai');
    const pairs = loadPairs();
    const matched = user.hash && ai.hash
      ? pairs.find(pair => pair.userHash === user.hash && pair.aiHash === ai.hash)
      : null;
    const rawSig = `${user.key}|${ai.key}`;
    const sig = rawSig === '|' ? '' : createHash('sha256').update(rawSig).digest('hex').slice(0, 12);
    return {
      user: user.url,
      ai: ai.url,
      sig,
      activePairId: matched?.id || '',
    };
  }

  function listPairs() {
    return loadPairs().map(({ id, label, userName, aiName, userDataUrl, aiDataUrl }) => ({ id, label, userName, aiName, userDataUrl, aiDataUrl }));
  }

  function clearRoleFiles(role) {
    try {
      for (const name of readdirSync(avatarsDir)) {
        if (new RegExp(`^${role}\\.(png|jpg|webp|gif)$`).test(name)) {
          try { unlinkSync(join(avatarsDir, name)); } catch {}
        }
      }
    } catch {}
    cache.delete(role);
  }

  function applyPair(pairId) {
    if (typeof pairId !== 'string' || !SAFE_ID_RE.test(pairId)) return { error: 'not_found' };
    const pair = loadPairs().find(entry => entry.id === pairId);
    if (!pair) return { error: 'not_found' };
    mkdirSync(avatarsDir, { recursive: true });
    clearRoleFiles('user');
    clearRoleFiles('ai');
    writeFileAtomic(join(avatarsDir, `user.${pair.userExt}`), pair.userBuf);
    writeFileAtomic(join(avatarsDir, `ai.${pair.aiExt}`), pair.aiBuf);
    return { ...readAll(), pairs: listPairs() };
  }

  function savePair({ id, label, userName, aiName, userDataUrl, aiDataUrl } = {}) {
    const cleanLabel = cleanPairLabel(label);
    if (!cleanLabel) return { error: 'invalid_label' };
    const nextUserName = cleanPresetNickname(userName);
    const nextAiName = cleanPresetNickname(aiName);
    const entries = ensureUserEntries();
    mkdirSync(userPresetsDir, { recursive: true });

    if (id !== undefined && id !== null && id !== '') {
      if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) return { error: 'not_found' };
      const idx = entries.findIndex(entry => entry.id === id);
      if (idx < 0) return { error: 'not_found' };
      const current = { ...entries[idx] };
      let userParsed = null;
      let aiParsed = null;
      if (typeof userDataUrl === 'string' && userDataUrl) {
        userParsed = parseAvatarDataUrl(userDataUrl);
        if (userParsed.error) return userParsed;
      }
      if (typeof aiDataUrl === 'string' && aiDataUrl) {
        aiParsed = parseAvatarDataUrl(aiDataUrl);
        if (aiParsed.error) return aiParsed;
      }
      if (userParsed) {
        const nextUserFile = `${id}-user.${userParsed.ext}`;
        writeFileAtomic(join(userPresetsDir, nextUserFile), userParsed.buf);
        if (nextUserFile !== current.userFile) {
          try { unlinkSync(join(userPresetsDir, current.userFile)); } catch {}
        }
        current.userFile = nextUserFile;
      }
      if (aiParsed) {
        const nextAiFile = `${id}-ai.${aiParsed.ext}`;
        writeFileAtomic(join(userPresetsDir, nextAiFile), aiParsed.buf);
        if (nextAiFile !== current.aiFile) {
          try { unlinkSync(join(userPresetsDir, current.aiFile)); } catch {}
        }
        current.aiFile = nextAiFile;
      }
      current.label = cleanLabel;
      if (userName !== undefined) {
        if (nextUserName) current.userName = nextUserName;
        else delete current.userName;
      }
      if (aiName !== undefined) {
        if (nextAiName) current.aiName = nextAiName;
        else delete current.aiName;
      }
      entries[idx] = current;
      writeUserManifest(entries);
      return { ...readAll(), pairs: listPairs(), savedId: id };
    }

    if (entries.length >= MAX_PAIRS) return { error: 'limit' };
    const userParsed = parseAvatarDataUrl(userDataUrl);
    if (userParsed.error) return userParsed;
    const aiParsed = parseAvatarDataUrl(aiDataUrl);
    if (aiParsed.error) return aiParsed;
    const newId = `pair-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const userFile = `${newId}-user.${userParsed.ext}`;
    const aiFile = `${newId}-ai.${aiParsed.ext}`;
    writeFileAtomic(join(userPresetsDir, userFile), userParsed.buf);
    writeFileAtomic(join(userPresetsDir, aiFile), aiParsed.buf);
    entries.push({
      id: newId,
      label: cleanLabel,
      userFile,
      aiFile,
      ...(nextUserName && { userName: nextUserName }),
      ...(nextAiName && { aiName: nextAiName }),
    });
    writeUserManifest(entries);
    return { ...readAll(), pairs: listPairs(), savedId: newId };
  }

  function deletePair(pairId) {
    if (typeof pairId !== 'string' || !SAFE_ID_RE.test(pairId)) return { error: 'not_found' };
    const entries = ensureUserEntries();
    const target = entries.find(entry => entry.id === pairId);
    if (!target) return { error: 'not_found' };
    try { unlinkSync(join(userPresetsDir, target.userFile)); } catch {}
    try { unlinkSync(join(userPresetsDir, target.aiFile)); } catch {}
    writeUserManifest(entries.filter(entry => entry.id !== pairId));
    return { ...readAll(), pairs: listPairs() };
  }

  function movePair(pairId, direction) {
    if (typeof pairId !== 'string' || !SAFE_ID_RE.test(pairId)) return { error: 'not_found' };
    if (direction !== 'up' && direction !== 'down') return { error: 'invalid' };
    const entries = ensureUserEntries();
    const idx = entries.findIndex(entry => entry.id === pairId);
    if (idx < 0) return { error: 'not_found' };
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < entries.length) {
      [entries[idx], entries[swapIdx]] = [entries[swapIdx], entries[idx]];
      writeUserManifest(entries);
    }
    return { ...readAll(), pairs: listPairs() };
  }

  function set(role, dataUrl) {
    if (role !== 'user' && role !== 'ai') return { error: 'invalid' };
    const parsed = parseAvatarDataUrl(dataUrl);
    if (parsed.error) return parsed;
    mkdirSync(avatarsDir, { recursive: true });
    clearRoleFiles(role);
    writeFileAtomic(join(avatarsDir, `${role}.${parsed.ext}`), parsed.buf);
    return readAll();
  }

  function remove(role) {
    if (role !== 'user' && role !== 'ai') return { error: 'invalid' };
    clearRoleFiles(role);
    return readAll();
  }

  return { readAll, listPairs, applyPair, savePair, deletePair, movePair, set, remove };
}

export function createBubbleColorStore(filePath = join(homedir(), '.gemini', 'config', 'agy-theme', 'bubble-colors.json')) {
  let cached = {};
  let lastStat = '';

  function normalizeMap(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [convId, turns] of Object.entries(raw)) {
      if (typeof convId !== 'string' || !convId || !turns || typeof turns !== 'object' || Array.isArray(turns)) continue;
      const cleanTurns = {};
      for (const [turnKey, colorId] of Object.entries(turns)) {
        if (typeof turnKey === 'string' && turnKey && turnKey.length <= 80 && VALID_COLOR_IDS.has(colorId)) {
          cleanTurns[turnKey] = colorId;
        }
      }
      if (Object.keys(cleanTurns).length > 0) out[convId] = cleanTurns;
    }
    return out;
  }

  function readAll() {
    try {
      const stat = statSync(filePath, { bigint: true });
      const key = `${stat.ino}:${stat.size}:${stat.mtimeNs}`;
      if (key !== lastStat) {
        cached = normalizeMap(JSON.parse(readFileSync(filePath, 'utf8')));
        lastStat = key;
      }
    } catch (error) {
      if (error?.code === 'ENOENT' || error instanceof SyntaxError) {
        cached = {};
        lastStat = '';
      }
    }
    return cached;
  }

  function readConversation(convId) {
    if (typeof convId !== 'string' || !convId) return {};
    const all = readAll();
    return { ...(all[convId] || {}) };
  }

  function applyPatches(patches) {
    if (!Array.isArray(patches) || patches.length === 0) return readAll();
    const current = { ...readAll() };
    let changed = false;
    for (const patch of patches) {
      const convId = typeof patch?.convId === 'string' ? patch.convId.trim() : '';
      const turnKey = typeof patch?.turnKey === 'string' ? patch.turnKey.trim() : '';
      const colorId = typeof patch?.colorId === 'string' ? patch.colorId.trim() : '';
      if (!convId || !turnKey || turnKey.length > 80) continue;
      const prevTurns = current[convId] ? { ...current[convId] } : {};
      if (!colorId) {
        if (turnKey in prevTurns) {
          delete prevTurns[turnKey];
          if (Object.keys(prevTurns).length === 0) delete current[convId];
          else current[convId] = prevTurns;
          changed = true;
        }
      } else if (VALID_COLOR_IDS.has(colorId)) {
        if (prevTurns[turnKey] !== colorId) {
          prevTurns[turnKey] = colorId;
          current[convId] = prevTurns;
          changed = true;
        }
      }
    }
    if (!changed) return current;
    mkdirSync(dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(current, null, 2) + '\n', 'utf8');
    renameSync(tmp, filePath);
    lastStat = '';
    return readAll();
  }

  return { readAll, readConversation, applyPatches };
}

// Self-contained browser runtime helper (serialized into the CDP bundle).
export function createBubbleColorRuntime(presets, cssText, readState = null) {
  const presetMap = new Map(presets.map(p => [p.id, p]));
  const store = new Map(); // convId -> Map(turnKey -> colorId)
  const pending = [];
  let defaultColor = 'none';
  let avatarState = { user: '', ai: '', sig: '' };
  let chatStyle = {
    aiBubbleEnabled: false, aiBubbleStyle: 'glass', aiBubbleOpacity: 55, aiReplyCompact: false, aiReplyCompactLines: 2, avatarSize: 34,
    labels: { expand: '展开 ▾', collapse: '收起 ▴', code: '代码', table: '表格', tools: '工具输出', details: '回复详情' },
  };
  let lastCompactFlag = false;
  let manualCollapse = new WeakMap();
  const summaries = new WeakMap();
  const conversationFor = new WeakMap();
  let rev = 0;
  let activePop = null; // { popEl, btnEl, convId, turnKey }
  let activeTip = null; // { tipEl, anchorEl }
  let styleEl = null;
  let observer = null;
  let railResizeObserver = null;
  const observedResponses = new Set();
  let rafId = 0;

  const getVisibleTableLeft = (table, boundary) => {
    const tr = table.getBoundingClientRect?.();
    if (!tr || tr.width <= 0 || tr.height <= 0) return Infinity;
    let visibleLeft = tr.left;
    for (let el = table.parentElement; el && el !== boundary; el = el.parentElement) {
      const ox = typeof getComputedStyle === 'function' ? getComputedStyle(el)?.overflowX : '';
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') {
        const er = el.getBoundingClientRect?.();
        if (er && er.width > 0) visibleLeft = Math.max(visibleLeft, er.left);
      }
    }
    return visibleLeft;
  };

  const hasBreakoutTable = (responseEl) => {
    const tables = responseEl.querySelectorAll?.('table');
    if (!tables || tables.length === 0) return false;
    const rr = responseEl.getBoundingClientRect?.();
    if (!rr || rr.width <= 0) return false;
    const threshold = rr.left - 1;
    for (const table of tables) {
      if (getVisibleTableLeft(table, responseEl) < threshold) return true;
    }
    return false;
  };

  const getDirectAgentResponses = (turnWrap) => {
    const out = [];
    for (const child of turnWrap.children || []) {
      if (child?.getAttribute?.('data-testid') === 'agent-response') out.push(child);
    }
    return out;
  };

  const syncObservedResponses = (nextObserved) => {
    if (typeof ResizeObserver !== 'function') {
      observedResponses.clear();
      for (const el of nextObserved) observedResponses.add(el);
      return;
    }
    if (nextObserved.size > 0 && !railResizeObserver) {
      railResizeObserver = new ResizeObserver(() => scheduleSync());
    }
    for (const el of observedResponses) {
      if (!nextObserved.has(el)) {
        railResizeObserver?.unobserve(el);
        observedResponses.delete(el);
      }
    }
    for (const el of nextObserved) {
      if (!observedResponses.has(el)) {
        railResizeObserver?.observe(el);
        observedResponses.add(el);
      }
    }
    if (observedResponses.size === 0 && railResizeObserver) {
      railResizeObserver.disconnect();
      railResizeObserver = null;
    }
  };

  const ensureStyle = () => {
    if (styleEl && styleEl.isConnected) return;
    styleEl = document.getElementById('agy-theme-bubble-color-style') || document.createElement('style');
    styleEl.id = 'agy-theme-bubble-color-style';
    styleEl.textContent = cssText;
    (document.head || document.documentElement).appendChild(styleEl);
  };

  const getConvMap = (convId) => {
    let m = store.get(convId);
    if (!m) { m = new Map(); store.set(convId, m); }
    return m;
  };

  const readTurnKey = (turnWrap, fallbackIdx) => {
    try {
      const fk = Object.keys(turnWrap).find(k => k.startsWith('__reactFiber$'));
      for (let f = fk ? turnWrap[fk] : null, d = 0; f && d < 6; f = f.return, d++) {
        if (f.key !== null && f.key !== undefined && String(f.key) !== '') {
          return String(f.key);
        }
      }
    } catch {}
    return `idx:${fallbackIdx}`;
  };

  const hideTip = () => {
    if (!activeTip) return;
    activeTip.tipEl?.remove();
    activeTip = null;
  };

  const showTip = (anchorEl, text) => {
    hideTip();
    if (!text || activePop?.btnEl === anchorEl) return;
    const tipEl = document.createElement('div');
    tipEl.className = 'agy-theme-turn-pill-tip';
    tipEl.textContent = text;
    document.body.appendChild(tipEl);
    const rect = anchorEl.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const top = rect.top - tipRect.height - 8 >= 8 ? rect.top - tipRect.height - 8 : rect.bottom + 8;
    const left = Math.min(Math.max(8, rect.right - tipRect.width), Math.max(8, innerWidth - tipRect.width - 8));
    tipEl.style.top = `${Math.round(top)}px`;
    tipEl.style.left = `${Math.round(left)}px`;
    activeTip = { tipEl, anchorEl };
  };

  const closePopover = () => {
    hideTip();
    if (!activePop) return;
    activePop.btnEl?.removeAttribute('data-open');
    activePop.popEl?.remove();
    activePop = null;
  };

  const setTurnColor = (convId, turnKey, colorId) => {
    const convMap = getConvMap(convId);
    if (!colorId) convMap.delete(turnKey);
    else convMap.set(turnKey, colorId);
    rev++;
    pending.push({ rev, convId, turnKey, colorId: colorId || '' });
    sync();
  };

  const openPopover = (btnEl, convId, turnKey) => {
    if (activePop?.btnEl === btnEl) { closePopover(); return; }
    closePopover();
    const current = getConvMap(convId).get(turnKey) || '';
    const popEl = document.createElement('div');
    popEl.className = 'agy-theme-turn-color-pop';
    popEl.setAttribute('data-agy-theme-bubble-popover', 'true');
    for (const preset of presets) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'agy-theme-turn-swatch';
      sw.title = preset.label;
      sw.style.backgroundColor = preset.hex;
      if (current === preset.id) sw.setAttribute('data-active', 'true');
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        setTurnColor(convId, turnKey, current === preset.id ? '' : preset.id);
        closePopover();
      });
      popEl.appendChild(sw);
    }
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'agy-theme-turn-clear';
    clearBtn.title = '清除颜色';
    clearBtn.textContent = '×';
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setTurnColor(convId, turnKey, '');
      closePopover();
    });
    popEl.appendChild(clearBtn);
    document.body.appendChild(popEl);
    const rect = btnEl.getBoundingClientRect();
    const popRect = popEl.getBoundingClientRect();
    const top = rect.top - popRect.height - 6 >= 8 ? rect.top - popRect.height - 6 : rect.bottom + 6;
    const left = Math.min(Math.max(8, rect.right - popRect.width), Math.max(8, innerWidth - popRect.width - 8));
    popEl.style.top = `${Math.round(top)}px`;
    popEl.style.left = `${Math.round(left)}px`;
    btnEl.setAttribute('data-open', 'true');
    activePop = { popEl, btnEl, convId, turnKey };
  };

  // Only a primary click that starts and ends on empty transcript space may
  // collapse a reply. A selection drag can deliver its click to a common ancestor.
  const protectedContent = [
    '[data-testid="agent-response"]', '[data-testid="user-message-bubble"]',
    '[data-testid="agent-input-box"]', '[data-testid="user-message-actions"]',
    '[data-testid^="overview-panel-host-"]', '[data-agy-capsule]', '[data-markdown-root]',
    'button', 'a', 'input', 'textarea', 'select', 'label', 'summary', 'pre', 'code', 'table',
    'img', 'video', 'svg', 'aside', 'nav', 'dialog', '[popover]', '[contenteditable]',
    '[role="button"]', '[role="link"]', '[role="menu"]', '[role="menuitem"]', '[role="listbox"]',
    '[role="dialog"]', '[role="alertdialog"]', '[role="tooltip"]', '[aria-modal="true"]',
    '[data-base-ui-portal]', '[data-floating-ui-portal]', '[data-radix-popper-content-wrapper]',
  ].join(',');
  const blankView = target => {
    const view = target?.closest?.('[data-testid="conversation-view"][data-cascade-id]');
    if (!view || target.closest(protectedContent)) return null;
    const viewport = view.querySelector('[data-testid="autoscroll-viewport"]') || view;
    if (!viewport.contains(target) || target.isContentEditable) return null;
    if (target !== viewport && (target.matches('[tabindex], [aria-haspopup], [onclick]') ||
        getComputedStyle(target).cursor === 'pointer')) return null;
    for (const child of target.childNodes) {
      if (child.nodeType === 3 && child.nodeValue.trim()) return null;
    }
    return view;
  };
  let blankPress = null;
  const cancelPress = () => { blankPress = null; };
  const hasSelection = () => document.getSelection?.()?.isCollapsed === false;
  const canToggleReplies = () => chatStyle.replyCollapseEnabled !== false;
  const onPointerDown = e => {
    cancelPress();
    if (!canToggleReplies() || activePop || e.button !== 0 || !e.isPrimary ||
        e.ctrlKey || e.shiftKey || e.metaKey || e.altKey || hasSelection()) return;
    const view = blankView(e.target);
    if (view) blankPress = { view, x: e.clientX, y: e.clientY, id: view.dataset.cascadeId };
  };
  const onDocClick = (e) => {
    const press = blankPress;
    cancelPress();
    if (activePop) {
      if (!activePop.popEl.contains(e.target) && !activePop.btnEl.contains(e.target)) closePopover();
      return;
    }
    if (!press || !canToggleReplies() || e.defaultPrevented || !e.detail || hasSelection() ||
        Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5 ||
        press.view.dataset.cascadeId !== press.id || blankView(e.target) !== press.view) return;
    for (const reply of press.view.querySelectorAll('[data-testid="agent-response"][data-agy-theme-collapsed="false"]')) {
      if (reply.closest('[data-testid="conversation-view"]') !== press.view) continue;
      // Collapse existing replies only. Future replies still follow the default.
      manualCollapse.set(reply, true);
      syncReplyToggle(reply);
    }
  };
  const onDocKey = (e) => {
    if (e.key === 'Escape') closePopover();
  };
  const onResize = () => {
    if (observedResponses.size > 0 || document.querySelector?.('[data-agy-theme-turn-color] > [data-testid="agent-response"] table')) {
      scheduleSync();
    }
  };
  document.addEventListener?.('pointerdown', onPointerDown, true);
  document.addEventListener?.('pointercancel', cancelPress, true);
  document.addEventListener?.('click', onDocClick, true);
  document.addEventListener?.('keydown', onDocKey, true);
  globalThis.addEventListener?.('resize', onResize, { passive: true });

  const extractReplySummary = response => {
    const cached = summaries.get(response);
    if (cached) return cached.text || chatStyle.labels[cached.fallback];
    const parts = [];
    let fallback = 'details', visited = 0, length = 0;
    const walk = node => {
      if (++visited > 360 || length >= 200) return;
      if (node.nodeType === 3) {
        const text = node.data.slice(0, 420).replace(/\s+/g, ' ').trim()
          .replace(/^(?:agent|assistant|ai)\s+said\b[\s:：]*/i, '');
        if (!text || /^(?:(?:worked|thought|thinking)(?: for)?\s+[\d.]+(?:ms|s|m|h)|(?:running|thinking|planning)\.{0,3}|(?:已思考|已工作|正在思考|正在处理)[\s\d.秒分钟…]*)$/i.test(text)) return;
        parts.push(text);
        length += text.length;
        return;
      }
      if (node !== response) {
        if (node.nodeType !== 1 || node.matches('.agy-theme-reply-toggle, .agy-theme-reply-facts, .agy-theme-sender-name, .sr-only, .visually-hidden, [hidden], [aria-hidden="true"], button, [role="button"], svg, style, script, template')) return;
        if (node.matches('details, [role="log"], [data-testid*="tool"], [data-testid*="thinking"], [data-testid*="terminal"]')) {
          fallback = 'tools';
          return;
        }
        if (node.matches('pre, table')) {
          fallback = node.tagName === 'PRE' ? 'code' : 'table';
          return;
        }
      }
      for (const child of node.childNodes) {
        if (visited >= 360 || length >= 200) break;
        walk(child);
      }
    };
    walk(response);
    const text = parts.join(' ').replace(/^(?:agent|assistant|ai)\s+said\b[\s:：]*/i, '').trim();
    if (!text) {
      summaries.set(response, { fallback });
      return chatStyle.labels[fallback];
    }
    // Keep dots in version numbers, URLs and file names.
    const sentences = text.match(/.*?(?:[。！？]|[.!?](?=\s|$)|$)/gu) || [text];
    const excerpt = sentences.slice(0, 2).join('').trim();
    const chars = Array.from(excerpt);
    const summary = chars.length > 112 ? chars.slice(0, 110).join('').trimEnd() + '…' : excerpt;
    summaries.set(response, { text: summary });
    return summary;
  };

  const setAttributeIfChanged = (el, name, value) => {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  };
  const setStyleIfChanged = (el, name, value) => {
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
  };

  const syncReplyToggle = (responseEl) => {
    const wantBar = canToggleReplies();
    let bar = responseEl.querySelector?.(':scope > .agy-theme-reply-toggle');
    if (!wantBar) {
      bar?.remove();
      if (responseEl.hasAttribute('data-agy-theme-collapsed')) {
        responseEl.removeAttribute('data-agy-theme-collapsed');
        responseEl.style.removeProperty('--agy-theme-compact-lines');
      }
      return;
    }
    const isCollapsed = manualCollapse.has(responseEl) ? manualCollapse.get(responseEl) : (chatStyle.aiReplyCompact === true);
    if (!bar) {
      bar = document.createElement('button');
      bar.type = 'button';
      bar.className = 'agy-theme-reply-toggle';
      const sum = document.createElement('span');
      sum.className = 'agy-theme-reply-summary';
      const pill = document.createElement('span');
      pill.className = 'agy-theme-reply-pill';
      bar.append(sum, pill);
      bar.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = manualCollapse.has(responseEl) ? manualCollapse.get(responseEl) : (chatStyle.aiReplyCompact === true);
        manualCollapse.set(responseEl, !cur);
        syncReplyToggle(responseEl);
      });
      responseEl.prepend?.(bar);
    } else if (responseEl.firstElementChild !== bar) {
      responseEl.prepend?.(bar);
    }
    const sumEl = bar.querySelector('.agy-theme-reply-summary');
    const pillEl = bar.querySelector('.agy-theme-reply-pill');
    const showSummary = isCollapsed || chatStyle.aiReplyCompact === true;
    setAttributeIfChanged(bar, 'data-mode', showSummary ? 'summary' : 'inline-btn');
    setAttributeIfChanged(bar, 'aria-expanded', String(!isCollapsed));
    if (sumEl) {
      if (showSummary) {
        const nextText = extractReplySummary(responseEl);
        if (sumEl.textContent !== nextText) sumEl.textContent = nextText;
        if (sumEl.hidden) sumEl.hidden = false;
      } else {
        if (!sumEl.hidden) sumEl.hidden = true;
      }
    }
    if (pillEl) {
      const label = isCollapsed ? chatStyle.labels.expand : chatStyle.labels.collapse;
      if (pillEl.textContent !== label) pillEl.textContent = label;
    }
    setAttributeIfChanged(responseEl, 'data-agy-theme-collapsed', String(isCollapsed));
    setStyleIfChanged(responseEl, '--agy-theme-compact-lines', String(chatStyle.aiReplyCompactLines));
  };

  const safeAvatarDataUrl = url => typeof url === 'string' && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) ? url : '';
  const splitGraphemes = text => typeof Intl?.Segmenter === 'function'
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(s => s.segment)
    : Array.from(text);
  const isSingleEmoji = text => /^(?:\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?[\uFE0F]?)(?:\u200D\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?)*$/u.test(text);

  const normalizeSide = (style, prefix, rawImgUrl = '') => {
    const value = suffix => style[prefix + suffix];
    const limit = (key, max) => Number.isInteger(value(key)) && value(key) >= 0 && value(key) <= max ? value(key) : null;
    const rawText = String(value('Avatar') || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    const chars = splitGraphemes(rawText);
    const cleanedText = chars.length <= 12 && rawText.length <= 32 ? rawText : chars.slice(0, 12).join('');
    const imgUrl = safeAvatarDataUrl(rawImgUrl);
    let circleText = '';
    let displayName = '';
    if (imgUrl) {
      displayName = cleanedText;
    } else if (cleanedText) {
      const len = splitGraphemes(cleanedText).length;
      if (len <= 2 || isSingleEmoji(cleanedText)) {
        circleText = cleanedText;
      } else {
        circleText = splitGraphemes(cleanedText)[0];
        displayName = cleanedText;
      }
    }
    return {
      circleText,
      displayName,
      imgUrl,
      color: /^#[0-9a-f]{6}$/i.test(value('Color')) ? value('Color') : '',
      opacity: limit('Opacity', 100), radius: limit('Radius', 32), tail: value('Tail') === true,
    };
  };

  const applySide = (view, role, options) => {
    const set = (name, value) => {
      const variable = '--agy-theme-' + role + '-' + name;
      if (value) setStyleIfChanged(view, variable, value);
      else if (view.style.getPropertyValue(variable)) view.style.removeProperty(variable);
    };
    const flag = (name, on) => {
      const attr = 'data-agy-theme-' + role + '-' + name;
      if (on) setAttributeIfChanged(view, attr, 'true');
      else if (view.hasAttribute(attr)) view.removeAttribute(attr);
    };
    const hasCircle = Boolean(options?.imgUrl || options?.circleText);
    const decorated = Boolean(hasCircle || options?.tail);
    flag('decor', decorated);
    flag('avatar-img', Boolean(options?.imgUrl));
    flag('named', Boolean(options?.displayName));
    flag('custom-color', options?.color);
    if (role === 'user') flag('radius', options?.radius != null);
    set('color', options?.color);
    set('opacity', options?.opacity != null ? options.opacity + '%' : '');
    set('radius', options?.radius != null ? options.radius + 'px' : '');
    set('tail', options?.tail ? '""' : '');
    set('avatar', options?.circleText ? JSON.stringify(options.circleText) : '');
    set('avatar-img', options?.imgUrl ? `url("${options.imgUrl}")` : '');
    set('gutter', hasCircle ? 'calc(var(--agy-theme-avatar-size, 34px) + 12px)' : options?.tail ? '8px' : '');
  };

  const syncSenderName = (host, name) => {
    if (!host) return;
    let tag = host.querySelector(':scope > .agy-theme-sender-name');
    if (!name) { tag?.remove(); return; }
    if (!tag) {
      tag = document.createElement('span');
      tag.className = 'agy-theme-sender-name';
      tag.setAttribute('aria-hidden', 'true');
      host.appendChild(tag);
    }
    if (tag.textContent !== name) tag.textContent = name;
  };

  const currentFiber = el => {
    if (!el) return null;
    const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
    const fiber = key && el[key];
    if (fiber?.alternate) {
      let top = fiber;
      while (top.return) top = top.return;
      if (top.stateNode?.current && top.stateNode.current !== top) return fiber.alternate;
    }
    return fiber;
  };

  // Match the actual host turn, never its DOM position (virtualized histories
  // can begin at any index). Only read names, usage and timing, never prompts.
  const factsContext = (view, convId) => {
    const flags = chatStyle.facts;
    if (!chatStyle.aiBubbleEnabled || !flags) return null;
    const models = new Map(), requests = new Map();
    if (flags.model) {
      const trigger = view.querySelector('[data-testid="model-selector-trigger"]');
      for (let node = currentFiber(trigger); node; node = node.return) {
        const props = node.memoizedProps;
        const list = props?.modelOptions ?? props?.value?.modelOptions;
        if (!Array.isArray(list)) continue;
        for (const opt of list) {
          if (opt?.value && typeof opt.label === 'string') models.set(opt.value, opt.label);
        }
        break;
      }
    }
    let slice = null;
    if (flags.model || flags.speed) {
      try { slice = readState?.(view.querySelector('[data-testid="user-message"]') || view, convId)?.trajectorySlice; } catch {}
      if (slice?.conversationId !== convId) slice = null;
      const records = slice?.generatorMetadatasInSlice;
      for (const g of Array.isArray(records) ? records : []) {
        if (!Array.isArray(g?.stepIndices) || g.error) continue;
        for (const idx of g.stepIndices) {
          if (Number.isSafeInteger(idx)) requests.set(idx, requests.has(idx) ? null : g);
        }
      }
    }
    return { convId, models, requests, trajectoryId: slice?.trajectoryId, flags };
  };

  const seconds = stamp => {
    if (stamp == null) return null;
    const sec = Number(stamp.seconds ?? 0), nanos = Number(stamp.nanos ?? 0);
    return Number.isSafeInteger(sec) && sec >= 0 && Number.isInteger(nanos) && nanos >= 0 && nanos < 1e9 ? sec + nanos / 1e9 : null;
  };

  const turnFacts = (turn, context) => {
    const { convId, flags, models, requests, trajectoryId } = context;
    let container;
    for (let n = currentFiber(turn), i = 0; n && i < 8; n = n.return, i++) {
      const props = n.memoizedProps;
      if (!props?.container?.userStep) continue;
      if (props.cascadeId !== convId || props.isSubtrajectory ||
          (trajectoryId && props.trajectoryId && props.trajectoryId !== trajectoryId)) return '';
      container = props.container;
      break;
    }
    const steps = container?.agentSteps;
    if (!Array.isArray(steps) || !steps.length || steps.some(step => step?.status !== 3)) return '';
    const responses = steps.filter(step => step.type === 15);
    if (!responses.length) return '';
    const labels = [];
    const last = responses.at(-1);
    const meta = last.metadata;
    const range = container.stepRange;
    const index = container.steps?.indexOf(last);
    const fullRange = Number.isInteger(range?.startIndex) && range.startIndex >= 0 &&
      (range.endIndexExclusive == null || range.endIndexExclusive - range.startIndex === container.steps?.length);
    const idx = fullRange && index >= 0 ? range.startIndex + index : -1;
    const req = requests.get(idx);
    const linked = idx >= 0 && req && (!req.executionId || !meta?.executionId || req.executionId === meta.executionId) ? req : null;
    const gen = linked?.metadata?.case === 'chatModel' ? linked.metadata.value : null;
    if (flags.model) {
      const model = gen?.modelDisplayName || models.get(meta?.generatorModel || meta?.modelUsage?.model);
      if (typeof model === 'string' && model.trim()) labels.push(model.trim().slice(0, 80));
    }
    const end = seconds(steps.at(-1)?.metadata?.completedAt);
    if (flags.time && end > 0 && end < 8640000000000) {
      const date = new Date(end * 1000);
      labels.push([date.getHours(), date.getMinutes()].map(v => String(v).padStart(2, '0')).join(':'));
    }
    if (flags.duration && end) {
      const start = seconds(container.userStep.metadata?.createdAt);
      if (start > 0 && end >= start) labels.push((end - start).toFixed(1) + ' s');
    }
    if (flags.tokens) {
      const usage = responses.map(step => Number(step.metadata?.modelUsage?.outputTokens));
      if (usage.every(v => Number.isSafeInteger(v) && v > 0)) labels.push('↑ ' + usage.reduce((a, b) => a + b, 0) + ' tokens');
    }
    // Align with the status capsule: rate of the last measured model request.
    // Step timestamps include tool calls and cannot supply generation speed.
    if (flags.speed && gen && !meta?.retryInfos?.at(-1)?.error) {
      const ttft = seconds(gen.timeToFirstToken), stream = seconds(gen.streamingDuration);
      const count = Number(gen.usage?.outputTokens ?? meta?.modelUsage?.outputTokens);
      if (ttft > 0 && stream > 0 && Number.isSafeInteger(count) && count > 0) {
        labels.push((count / (ttft + stream)).toFixed(1) + ' tok/s');
      }
    }
    return labels.join('  ·  ');
  };

  const notes = new WeakMap();
  const syncFacts = (response, context) => {
    let note = notes.get(response);
    if (!context && !note) return;
    let text = '';
    if (context) {
      try { text = turnFacts(response.parentElement, context); } catch {}
    }
    if (!text) { note?.remove(); notes.delete(response); return; }
    if (!note) {
      note = document.createElement('div');
      note.className = 'agy-theme-reply-facts';
      notes.set(response, note);
    }
    if (note.textContent !== text) note.textContent = text;
    if (response.lastElementChild !== note) response.appendChild(note);
  };

  const sync = () => {
    if (typeof document.querySelectorAll !== 'function') return;
    ensureStyle();
    const nextObserved = new Set();
    const views = document.querySelectorAll('[data-testid="conversation-view"][data-cascade-id]');
    for (const view of views) {
      if (chatStyle.aiBubbleEnabled === true) {
        if (view.getAttribute('data-agy-theme-dual-bubble') !== chatStyle.aiBubbleStyle) {
          view.setAttribute('data-agy-theme-dual-bubble', chatStyle.aiBubbleStyle);
        }
        setStyleIfChanged(view, '--agy-theme-bubble-bg-op', chatStyle.aiBubbleOpacity + '%');
        setStyleIfChanged(view, '--agy-theme-turn-accent', chatStyle.accent);
        for (const side of ['user','ai']) {
          const prop='--agy-theme-'+side+'-source';
          if (chatStyle.paletteBubbles) setStyleIfChanged(view,prop,'var(--agy-theme-smart-'+side+', var(--agy-theme-turn-accent))');
          else if (view.style.getPropertyValue(prop)) view.style.removeProperty(prop);
        }
      } else {
        if (view.hasAttribute('data-agy-theme-dual-bubble')) {
          view.removeAttribute('data-agy-theme-dual-bubble');
          for (const side of ['user','ai']) view.style.removeProperty('--agy-theme-'+side+'-source');
        }
        if (view.style.getPropertyValue('--agy-theme-bubble-bg-op')) view.style.removeProperty('--agy-theme-bubble-bg-op');
        if (view.style.getPropertyValue('--agy-theme-turn-accent')) view.style.removeProperty('--agy-theme-turn-accent');
      }
      view.toggleAttribute('data-agy-theme-palette-bubbles', chatStyle.aiBubbleEnabled && chatStyle.paletteBubbles);
      const convId = view.getAttribute('data-cascade-id') || '';
      if (chatStyle.aiBubbleEnabled) setStyleIfChanged(view, '--agy-theme-avatar-size', (chatStyle.avatarSize || 34) + 'px');
      else if (view.style.getPropertyValue('--agy-theme-avatar-size')) view.style.removeProperty('--agy-theme-avatar-size');
      applySide(view, 'user', chatStyle.aiBubbleEnabled && chatStyle.user);
      applySide(view, 'ai', chatStyle.aiBubbleEnabled && chatStyle.ai);
      const userName = chatStyle.aiBubbleEnabled ? chatStyle.user?.displayName || '' : '';
      const aiName = chatStyle.aiBubbleEnabled ? chatStyle.ai?.displayName || '' : '';
      for (const host of view.querySelectorAll('.agy-user-bubble-frame:has(> [data-testid="user-message-bubble"]), [data-testid="user-message-bubble"]:not(.agy-user-bubble-frame > *)')) {
        syncSenderName(host, userName);
      }
      const facts = factsContext(view, convId);
      for (const resp of view.querySelectorAll('[data-testid="agent-response"]')) {
        if (conversationFor.get(resp) !== convId) {
          conversationFor.set(resp, convId);
          manualCollapse.delete(resp);
          summaries.delete(resp);
        }
        syncReplyToggle(resp);
        syncSenderName(resp, aiName);
        syncFacts(resp, facts);
      }
      if (!/^[0-9a-f-]{36}$/i.test(convId)) continue;
      const convMap = getConvMap(convId);
      const userMsgs = view.querySelectorAll('[data-testid="user-message"]');
      let idx = 0;
      for (const userMsg of userMsgs) {
        const turnWrap = userMsg.parentElement;
        if (!turnWrap) { idx++; continue; }
        const turnKey = readTurnKey(turnWrap, idx++);
        const overrideId = convMap.get(turnKey) || '';
        const overridePreset = overrideId ? presetMap.get(overrideId) : null;
        const effectiveId = overrideId || (defaultColor !== 'none' ? defaultColor : '');
        const preset = effectiveId ? presetMap.get(effectiveId) : null;
        if (overridePreset) {
          setStyleIfChanged(turnWrap, '--agy-theme-turn-choice', overridePreset.hex);
          if (turnWrap.getAttribute('data-agy-theme-turn-mark') !== overridePreset.hex) {
            turnWrap.setAttribute('data-agy-theme-turn-mark', overridePreset.hex);
          }
        } else if (turnWrap.hasAttribute('data-agy-theme-turn-mark')) {
          turnWrap.removeAttribute('data-agy-theme-turn-mark');
          turnWrap.style.removeProperty('--agy-theme-turn-choice');
        }
        if (preset) {
          if (turnWrap.getAttribute('data-agy-theme-turn-color') !== preset.id) {
            turnWrap.setAttribute('data-agy-theme-turn-color', preset.id);
          }
          if (turnWrap.style.getPropertyValue('--agy-theme-turn-accent') !== preset.hex) {
            turnWrap.style.setProperty('--agy-theme-turn-accent', preset.hex);
          }
        } else {
          if (turnWrap.hasAttribute('data-agy-theme-turn-color')) turnWrap.removeAttribute('data-agy-theme-turn-color');
          if (turnWrap.style.getPropertyValue('--agy-theme-turn-accent')) turnWrap.style.removeProperty('--agy-theme-turn-accent');
        }
        for (const responseEl of getDirectAgentResponses(turnWrap)) {
          if (preset) {
            const tables = responseEl.querySelectorAll?.('table');
            if (tables && tables.length > 0) nextObserved.add(responseEl);
            if (hasBreakoutTable(responseEl)) {
              if (responseEl.getAttribute('data-agy-theme-no-rail') !== 'true') {
                responseEl.setAttribute('data-agy-theme-no-rail', 'true');
              }
            } else if (responseEl.hasAttribute?.('data-agy-theme-no-rail')) {
              responseEl.removeAttribute('data-agy-theme-no-rail');
            }
          } else if (responseEl.hasAttribute?.('data-agy-theme-no-rail')) {
            responseEl.removeAttribute('data-agy-theme-no-rail');
          }
        }
        const actions = userMsg.querySelector('[data-testid="user-message-actions"]');
        const actionGroup = actions?.querySelector('div') || actions;
        if (actionGroup && !actionGroup.querySelector('.agy-turn-color-btn')) {
          let btn = actionGroup.querySelector('.agy-theme-turn-color-btn');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'agy-theme-turn-color-btn text-muted-foreground hover:text-secondary-foreground transition-opacity pointer-events-auto p-1 cursor-pointer';
            btn.setAttribute('aria-label', '标记颜色');
            const svgNs = 'http://www.w3.org/2000/svg';
            const dot = document.createElementNS(svgNs, 'svg');
            dot.setAttribute('viewBox', '0 0 12 12');
            dot.setAttribute('width', '12');
            dot.setAttribute('height', '12');
            dot.setAttribute('class', 'agy-theme-turn-color-dot');
            dot.setAttribute('aria-hidden', 'true');
            const circle = document.createElementNS(svgNs, 'circle');
            circle.setAttribute('cx', '6');
            circle.setAttribute('cy', '6');
            circle.setAttribute('r', '4.2');
            dot.appendChild(circle);
            btn.appendChild(dot);
            btn.addEventListener('mouseenter', () => showTip(btn, '标记颜色'));
            btn.addEventListener('mouseleave', hideTip);
            btn.addEventListener('focus', () => showTip(btn, '标记颜色'));
            btn.addEventListener('blur', hideTip);
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              hideTip();
              openPopover(btn, btn._agyConvId, btn._agyTurnKey);
            });
            actionGroup.appendChild(btn);
          }
          btn._agyConvId = convId;
          btn._agyTurnKey = turnKey;
          const btnPreset = overrideId ? presetMap.get(overrideId) : null;
          if (btnPreset) {
            setAttributeIfChanged(btn, 'data-colored', 'true');
            setStyleIfChanged(btn, '--agy-theme-btn-accent', btnPreset.hex);
          } else {
            btn.removeAttribute('data-colored');
            btn.style.removeProperty('--agy-theme-btn-accent');
          }
        }
      }
    }
    syncObservedResponses(nextObserved);
  };

  let syncTimer = 0;
  let lastSyncAt = 0;
  const SYNC_THROTTLE_MS = 150;

  const runScheduledSync = () => {
    rafId = 0;
    lastSyncAt = Date.now();
    sync();
  };

  const scheduleSync = () => {
    if (rafId || syncTimer) return;
    const elapsed = Date.now() - lastSyncAt;
    const trigger = () => {
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(runScheduledSync);
      } else {
        runScheduledSync();
      }
    };
    if (elapsed >= SYNC_THROTTLE_MS || typeof setTimeout !== 'function') {
      trigger();
    } else {
      syncTimer = setTimeout(() => {
        syncTimer = 0;
        trigger();
      }, SYNC_THROTTLE_MS - elapsed);
    }
  };

  const RELEVANT_SELECTOR = '[data-testid="conversation-view"], [data-testid="user-message"], [data-testid="user-message-actions"], [data-testid="agent-response"]';
  const SELF_SELECTOR = '.agy-theme-turn-color-btn, .agy-theme-turn-color-pop, .agy-theme-turn-pill-tip, .agy-theme-reply-toggle, .agy-theme-reply-facts, .agy-theme-sender-name';
  const isRelevantNode = (node) => {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches?.(SELF_SELECTOR)) return false;
    if (node.matches?.(RELEVANT_SELECTOR)) return true;
    return Boolean(node.querySelector?.(RELEVANT_SELECTOR));
  };
  const hasRelevantMutation = (mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes') return true;
      if (m.type !== 'childList') continue;
      if (m.target?.closest?.(SELF_SELECTOR)) continue;
      if ([...m.addedNodes, ...m.removedNodes].every(n => n.matches?.(SELF_SELECTOR))) continue;
      if (m.target?.closest?.('[data-testid="user-message"]')) {
        for (const n of m.addedNodes) {
          if (n?.nodeType === 1 && !n.matches?.(SELF_SELECTOR)) return true;
        }
        for (const n of m.removedNodes) {
          if (n?.nodeType === 1 && !n.matches?.(SELF_SELECTOR)) return true;
        }
        continue;
      }
      if (m.target?.closest?.('[data-agy-theme-turn-color]')) {
        if (m.target.closest?.('table')) return true;
        for (const n of m.addedNodes) {
          if (n?.nodeType === 1 && (n.tagName === 'TABLE' || n.querySelector?.('table'))) return true;
        }
        for (const n of m.removedNodes) {
          if (n?.nodeType === 1 && (n.tagName === 'TABLE' || n.querySelector?.('table'))) return true;
        }
      }
      for (const n of m.addedNodes) {
        if (isRelevantNode(n)) return true;
      }
      for (const n of m.removedNodes) {
        if (isRelevantNode(n)) return true;
      }
    }
    return false;
  };

  if (document.body) {
    observer = new MutationObserver((mutations) => {
      let dirty = false;
      for (const mutation of mutations) {
        const target = mutation.target.nodeType === 3 ? mutation.target.parentElement : mutation.target;
        if (!target || target.closest?.(SELF_SELECTOR)) continue;
        const response = target.closest?.('[data-testid="agent-response"]');
        if (!response) continue;
        if (mutation.type === 'childList' && !mutation.removedNodes.length
            && [...mutation.addedNodes].every(node => node.matches?.(SELF_SELECTOR))) continue;
        summaries.delete(response);
        if (chatStyle.aiReplyCompact || manualCollapse.get(response)
            || (chatStyle.aiBubbleEnabled && !response.querySelector(':scope > .agy-theme-reply-toggle'))) dirty = true;
      }
      if (dirty || hasRelevantMutation(mutations)) scheduleSync();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-cascade-id'] });
  }

  return {
    sync,
    scheduleSync,
    avatarSig: () => avatarState.sig,
    applyServerColors(convId, colorObj, nextDefaultColor = 'none', nextChatStyle = null, nextAvatars = undefined) {
      if (nextAvatars && typeof nextAvatars === 'object') {
        avatarState = {
          user: safeAvatarDataUrl(nextAvatars.user),
          ai: safeAvatarDataUrl(nextAvatars.ai),
          sig: typeof nextAvatars.sig === 'string' ? nextAvatars.sig : '',
        };
      }
      defaultColor = presetMap.has(nextDefaultColor) ? nextDefaultColor : 'none';
      if (nextChatStyle && typeof nextChatStyle === 'object') {
        const nextCompact = nextChatStyle.aiReplyCompact === true;
        if (nextCompact !== lastCompactFlag || (nextChatStyle.replyCollapseEnabled === false && chatStyle.replyCollapseEnabled !== false)) {
          lastCompactFlag = nextCompact;
          // Clear per-message overrides so the global switch immediately applies to all replies.
          manualCollapse = new WeakMap();
        }
        const labels = {
          en: { expand: 'Expand ▾', collapse: 'Collapse ▴', code: 'Code', table: 'Table', tools: 'Tool output', details: 'Reply details' },
          'zh-TW': { expand: '展開 ▾', collapse: '收起 ▴', code: '程式碼', table: '表格', tools: '工具輸出', details: '回覆詳情' },
          'zh-CN': { expand: '展开 ▾', collapse: '收起 ▴', code: '代码', table: '表格', tools: '工具输出', details: '回复详情' },
        };
        const facts = {
          model: nextChatStyle.bubbleShowModel === true, time: nextChatStyle.bubbleShowTime === true,
          duration: nextChatStyle.bubbleShowDuration === true, tokens: nextChatStyle.bubbleShowTokens === true,
          speed: nextChatStyle.bubbleShowSpeed === true,
        };
        chatStyle = {
          user: normalizeSide(nextChatStyle, 'bubbleUser', avatarState.user),
          ai: normalizeSide(nextChatStyle, 'bubbleAi', avatarState.ai),
          avatarSize: Number.isInteger(nextChatStyle.bubbleAvatarSize) ? Math.max(24, Math.min(48, nextChatStyle.bubbleAvatarSize)) : 34,
          facts: Object.values(facts).some(Boolean) ? facts : null,
          labels: labels[nextChatStyle.settingsLanguage] || labels['zh-CN'],
          accent: presetMap.get(defaultColor)?.hex || '#8795a9',
          paletteBubbles: nextChatStyle.paletteBubbles===true,
          aiBubbleEnabled: nextChatStyle.aiBubbleEnabled === true,
          aiBubbleStyle: ['glass', 'translucent', 'solid', 'outline'].includes(nextChatStyle.aiBubbleStyle) ? nextChatStyle.aiBubbleStyle : 'glass',
          aiBubbleOpacity: Number.isFinite(Number(nextChatStyle.aiBubbleOpacity)) ? Math.max(0, Math.min(100, Math.round(Number(nextChatStyle.aiBubbleOpacity)))) : 55,
          aiReplyCompact: nextCompact,
          replyCollapseEnabled: nextChatStyle.replyCollapseEnabled !== false,
          aiReplyCompactLines: Number.isFinite(Number(nextChatStyle.aiReplyCompactLines)) ? Math.max(1, Math.min(4, Math.round(Number(nextChatStyle.aiReplyCompactLines)))) : 2,
        };
      }
      if (convId && colorObj && typeof colorObj === 'object') {
        const convMap = getConvMap(convId);
        const pendingKeys = new Set(pending.filter(p => p.convId === convId).map(p => p.turnKey));
        for (const k of [...convMap.keys()]) {
          if (!pendingKeys.has(k) && !(k in colorObj)) convMap.delete(k);
        }
        for (const [k, v] of Object.entries(colorObj)) {
          if (!pendingKeys.has(k) && presetMap.has(v)) convMap.set(k, v);
        }
      }
      sync();
    },
    readPendingPatches() {
      if (pending.length === 0) return null;
      return { rev, patches: pending.map(({ convId, turnKey, colorId }) => ({ convId, turnKey, colorId })) };
    },
    ackPendingPatches(ackedRev) {
      while (pending.length > 0 && pending[0].rev <= ackedRev) pending.shift();
    },
    dispose() {
      hideTip();
      closePopover();
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; }
      observer?.disconnect();
      observer = null;
      railResizeObserver?.disconnect();
      railResizeObserver = null;
      observedResponses.clear();
      cancelPress();
      document.removeEventListener?.('pointerdown', onPointerDown, true);
      document.removeEventListener?.('pointercancel', cancelPress, true);
      document.removeEventListener?.('click', onDocClick, true);
      document.removeEventListener?.('keydown', onDocKey, true);
      globalThis.removeEventListener?.('resize', onResize);
      for (const btn of document.querySelectorAll?.('.agy-theme-turn-color-btn, .agy-theme-reply-toggle, .agy-theme-reply-facts, .agy-theme-sender-name') || []) btn.remove();
      for (const el of document.querySelectorAll?.('[data-agy-theme-dual-bubble]') || []) {
        applySide(el, 'user', null);
        applySide(el, 'ai', null);
        el.removeAttribute('data-agy-theme-dual-bubble');
        for (const side of ['user','ai']) el.style.removeProperty('--agy-theme-'+side+'-source');
        el.removeAttribute('data-agy-theme-palette-bubbles');
        el.style.removeProperty('--agy-theme-bubble-bg-op');
        el.style.removeProperty('--agy-theme-turn-accent');
        el.style.removeProperty('--agy-theme-avatar-size');
      }
      for (const el of document.querySelectorAll?.('[data-agy-theme-collapsed]') || []) {
        el.removeAttribute('data-agy-theme-collapsed');
        el.style.removeProperty('--agy-theme-compact-lines');
      }
      for (const el of document.querySelectorAll?.('[data-agy-theme-turn-color], [data-agy-theme-turn-mark]') || []) {
        el.removeAttribute('data-agy-theme-turn-color');
        el.removeAttribute('data-agy-theme-turn-mark');
        el.style.removeProperty('--agy-theme-turn-choice');
        el.style.removeProperty('--agy-theme-turn-accent');
      }
      for (const el of document.querySelectorAll?.('[data-agy-theme-no-rail]') || []) {
        el.removeAttribute('data-agy-theme-no-rail');
      }
      styleEl?.remove();
      styleEl = null;
    },
  };
}

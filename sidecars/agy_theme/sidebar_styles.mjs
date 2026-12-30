export const SIDEBAR_CSS = `
:root {
  color-scheme: light dark;
  font: 13px/1.45 system-ui, "Segoe UI", sans-serif;
  /* The host supplies its own --muted and other theme tokens inline. */
  --agy-sidebar-accent: light-dark(#643ec0,#c4b0ff);
  --agy-sidebar-primary: #6d48c7;
  --agy-sidebar-primary-hover: #5a38af;
  --agy-sidebar-ink: light-dark(#171a24,#f7f8fc);
  --agy-sidebar-muted: light-dark(#3b4052,#d5d8e6);
  --agy-sidebar-canvas: light-dark(#eeebf6,#0d0a14);
  --agy-sidebar-surface: light-dark(#f8f6fc,#14111d);
  --agy-sidebar-inset: light-dark(#efeaf8,#1d1829);
  --agy-sidebar-divider: light-dark(#c5b8dc,#463b5e);
  --agy-sidebar-track: light-dark(#c9bfd8,#3e3552);
  --agy-sidebar-highlight: light-dark(#e6dcf8,#2c2340);
  --agy-sidebar-error: light-dark(#8c2340,#ffbcc8);
}
:root[data-sidebar-theme="blue"] {
  --agy-sidebar-accent: light-dark(#1d4ed8,#7db8ff);
  --agy-sidebar-primary: #2563eb;
  --agy-sidebar-primary-hover: #1d4ed8;
  --agy-sidebar-canvas: light-dark(#e8effb,#090d15);
  --agy-sidebar-surface: light-dark(#f5f8fe,#0f141e);
  --agy-sidebar-inset: light-dark(#e9effb,#161e2c);
  --agy-sidebar-divider: light-dark(#b6c7e4,#354863);
  --agy-sidebar-track: light-dark(#bdcbe3,#2d3d54);
  --agy-sidebar-highlight: light-dark(#dce8fc,#1e2e47);
}
:root[data-sidebar-theme="green"] {
  --agy-sidebar-accent: light-dark(#15803d,#6ee7a8);
  --agy-sidebar-primary: #15803d;
  --agy-sidebar-primary-hover: #166534;
  --agy-sidebar-canvas: light-dark(#e6f3ea,#09100c);
  --agy-sidebar-surface: light-dark(#f4fbf6,#0f1713);
  --agy-sidebar-inset: light-dark(#e6f4ea,#15221c);
  --agy-sidebar-divider: light-dark(#afd3bb,#2f4f3f);
  --agy-sidebar-track: light-dark(#b6d5c1,#274134);
  --agy-sidebar-highlight: light-dark(#d5efdd,#1a3326);
}
:root[data-sidebar-theme="amber"] {
  --agy-sidebar-accent: light-dark(#b45309,#fbbf24);
  --agy-sidebar-primary: #b45309;
  --agy-sidebar-primary-hover: #92400e;
  --agy-sidebar-canvas: light-dark(#f5ede0,#110e09);
  --agy-sidebar-surface: light-dark(#fdfaf3,#18140e);
  --agy-sidebar-inset: light-dark(#f6eedc,#231d14);
  --agy-sidebar-divider: light-dark(#decba2,#59482e);
  --agy-sidebar-track: light-dark(#deceab,#4a3c26);
  --agy-sidebar-highlight: light-dark(#f2e2be,#382b18);
}
:root[data-sidebar-theme="rose"] {
  --agy-sidebar-accent: light-dark(#be123c,#fda4af);
  --agy-sidebar-primary: #be123c;
  --agy-sidebar-primary-hover: #9f1239;
  --agy-sidebar-canvas: light-dark(#f7e8ed,#120b0e);
  --agy-sidebar-surface: light-dark(#fdf5f7,#1a1115);
  --agy-sidebar-inset: light-dark(#f8e8ed,#25181e);
  --agy-sidebar-divider: light-dark(#e0bac6,#5c3747);
  --agy-sidebar-track: light-dark(#e0c1cb,#4b2d3a);
  --agy-sidebar-highlight: light-dark(#f4d5df,#3a1f2b);
}
:root[data-sidebar-theme="teal"] {
  --agy-sidebar-accent: light-dark(#0f766e,#5eead4);
  --agy-sidebar-primary: #0f766e;
  --agy-sidebar-primary-hover: #115e59;
  --agy-sidebar-canvas: light-dark(#e4f2f2,#081011);
  --agy-sidebar-surface: light-dark(#f3fbfb,#0e1718);
  --agy-sidebar-inset: light-dark(#e4f3f3,#142223);
  --agy-sidebar-divider: light-dark(#aad0d0,#2d5254);
  --agy-sidebar-track: light-dark(#b2d3d3,#254345);
  --agy-sidebar-highlight: light-dark(#d1eded,#183638);
}
:root[data-side-scheme="light"] { color-scheme: light; }
:root[data-side-scheme="dark"] { color-scheme: dark; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { min-height: 100%; background: var(--background, Canvas); }
body { margin: 0; min-height: 100vh; position: relative; z-index: 0; color: var(--agy-sidebar-ink); background: var(--background, Canvas); }
:root:not([data-sidebar-finish="flat"]) {
  background: var(--agy-sidebar-canvas);
}
:root:not([data-sidebar-finish="flat"]) body {
  background: transparent;
}
:root:not([data-sidebar-finish="flat"]) body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-color: var(--agy-sidebar-canvas);
}
:root[data-sidebar-finish="frost"] body::before {
  background-image: radial-gradient(120% 55% at 15% 0%, color-mix(in srgb, var(--agy-sidebar-accent) 16%, transparent) 0%, transparent 62%), radial-gradient(100% 50% at 90% 100%, color-mix(in srgb, var(--agy-sidebar-accent) 11%, transparent) 0%, transparent 60%), linear-gradient(180deg, light-dark(rgba(255,255,255,0.42), rgba(255,255,255,0.04)) 0%, transparent 45%, light-dark(rgba(15,23,42,0.04), rgba(0,0,0,0.22)) 100%);
}
:root[data-sidebar-finish="acrylic"] body::before {
  background-image: repeating-conic-gradient(from 45deg, light-dark(rgba(20,30,50,0.028), rgba(255,255,255,0.032)) 0% 25%, transparent 0% 50%), radial-gradient(110% 55% at 18% 4%, color-mix(in srgb, var(--agy-sidebar-accent) 18%, transparent) 0%, transparent 60%), linear-gradient(160deg, light-dark(rgba(255,255,255,0.36), rgba(232,242,255,0.045)) 0%, transparent 55%, light-dark(rgba(15,23,42,0.05), rgba(0,0,0,0.24)) 100%);
  background-size: 4px 4px, 100% 100%, 100% 100%;
}
:root[data-sidebar-finish="crystal"] body::before {
  background-image: linear-gradient(132deg, light-dark(rgba(255,255,255,0.62), rgba(210,236,255,0.085)) 0%, light-dark(rgba(190,226,255,0.24), rgba(165,214,255,0.035)) 20%, transparent 42%, transparent 66%, light-dark(rgba(186,222,255,0.22), rgba(150,206,255,0.055)) 84%, light-dark(rgba(255,255,255,0.44), rgba(235,248,255,0.08)) 100%), radial-gradient(95% 45% at 85% 12%, color-mix(in srgb, var(--agy-sidebar-accent) 14%, transparent) 0%, transparent 65%);
}
:root[data-sidebar-finish="liquid"] body::before {
  background-image: radial-gradient(95% 48% at 12% 6%, color-mix(in srgb, var(--agy-sidebar-accent) 22%, transparent) 0%, transparent 62%), radial-gradient(90% 45% at 92% 46%, light-dark(rgba(125,211,252,0.24), rgba(96,195,255,0.095)) 0%, transparent 60%), radial-gradient(100% 48% at 78% 96%, light-dark(rgba(244,114,182,0.20), rgba(244,114,182,0.10)) 0%, transparent 62%), linear-gradient(148deg, light-dark(rgba(255,255,255,0.34), rgba(255,255,255,0.035)) 0%, transparent 55%, light-dark(rgba(15,23,42,0.04), rgba(0,0,0,0.20)) 100%);
}
button, input, select { min-width: 0; font: inherit; color: inherit; }
button, .file, select { -webkit-tap-highlight-color: transparent; }
button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible, .file:focus-within {
  outline: 2px solid var(--agy-sidebar-accent);
  outline-offset: 2px;
}
.panel { color: var(--agy-sidebar-ink); width: min(100%, 720px); margin-inline: auto; padding: 14px 12px 22px; }
.panel-header { display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin: 0 2px 12px; }
.panel-header-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.panel-title-group { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.version-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--agy-sidebar-accent);
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
  white-space: nowrap;
}
.header-update-btn {
  min-height: 26px;
  padding: 2px 10px;
  font-size: 11.5px;
  white-space: nowrap;
}
.header-update-btn:disabled { opacity: .65; cursor: wait; }
h1, h2, p { margin: 0; }
h1 { font-size: 19px; letter-spacing: -.025em; font-weight: 700; }
h2 { font-size: 12px; color: var(--agy-sidebar-ink); font-weight: 650; }
#status {
  color: var(--agy-sidebar-ink);
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 999px;
  padding: 3px 8px;
  font-size: 12px;
  font-weight: 550;
  text-align: end;
  overflow-wrap: anywhere;
}
#status:empty { display: none; }
.wallpaper-tip {
  background: light-dark(#fff7e6, #2d2518);
  border: 1px solid light-dark(#e3b65d, #7a5c24);
  border-radius: 12px;
  padding: 9px 11px;
  margin-bottom: 8px;
  color: var(--agy-sidebar-ink);
  box-shadow: 0 2px 6px #10092812;
}
.wallpaper-tip-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}
.wallpaper-tip-title {
  font-size: 12.5px;
  font-weight: 700;
  color: light-dark(#7a4b00, #ffd88a);
}
.wallpaper-tip-close {
  width: 22px;
  height: 22px;
  padding: 0;
  display: inline-grid;
  place-items: center;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--agy-sidebar-muted);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  flex: none;
}
.wallpaper-tip-close:hover {
  color: var(--agy-sidebar-ink);
  border-color: light-dark(#d9aa4e, #8f6b28);
  background: light-dark(#feefc7, #3d311d);
}
.wallpaper-tip-text {
  font-size: 12px;
  line-height: 1.5;
  color: var(--agy-sidebar-ink);
  overflow-wrap: anywhere;
}
.wallpaper-tip-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 5px;
}
.wallpaper-tip-actions .pv-launch-btn.quiet {
  font-size: 11.5px;
  padding: 2px 7px;
  min-height: 24px;
  color: light-dark(#7a4b00, #ffd88a);
  border-color: light-dark(#e3b65d, #7a5c24);
}
.wallpaper-tip-actions .pv-launch-btn.quiet:hover {
  background: light-dark(#feefc7, #3d311d);
}
.panel-card {
  background: var(--agy-sidebar-surface);
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 12px;
  box-shadow: 0 2px 6px #10092818;
  margin-bottom: 8px;
  contain: layout style;
}
:root[data-sidebar-finish="frost"] .panel-card {
  background-image: linear-gradient(165deg, color-mix(in srgb, var(--agy-sidebar-accent) 10%, light-dark(rgba(255,255,255,0.65), rgba(255,255,255,0.095))) 0%, light-dark(rgba(255,255,255,0.12), rgba(255,255,255,0.02)) 44%, transparent 72%, color-mix(in srgb, var(--agy-sidebar-accent) 6%, transparent) 100%);
  border-color: color-mix(in srgb, var(--agy-sidebar-accent) 26%, var(--agy-sidebar-divider));
  box-shadow: inset 0 1px 0 light-dark(rgba(255,255,255,0.88), rgba(255,255,255,0.18)), 0 2px 7px light-dark(rgba(15,23,42,0.07), rgba(6,8,20,0.24));
}
:root[data-sidebar-finish="acrylic"] .panel-card {
  background-image: repeating-conic-gradient(from 45deg, light-dark(rgba(20,30,50,0.026), rgba(255,255,255,0.036)) 0% 25%, transparent 0% 50%), linear-gradient(155deg, light-dark(rgba(255,255,255,0.58), rgba(232,242,255,0.095)) 0%, light-dark(rgba(235,242,255,0.10), rgba(255,255,255,0.015)) 48%, transparent 100%);
  background-size: 3px 3px, 100% 100%;
  border-color: color-mix(in srgb, var(--agy-sidebar-accent) 30%, light-dark(rgba(30,42,68,0.22), rgba(255,255,255,0.20)));
  box-shadow: inset 0 1px 0 light-dark(rgba(255,255,255,0.92), rgba(255,255,255,0.22)), inset 0 -1px 0 light-dark(rgba(20,30,50,0.05), rgba(0,0,0,0.32)), 0 2px 7px light-dark(rgba(15,23,42,0.08), rgba(6,8,20,0.26));
}
:root[data-sidebar-finish="crystal"] .panel-card {
  background-image: linear-gradient(132deg, light-dark(rgba(255,255,255,0.78), rgba(235,248,255,0.145)) 0%, light-dark(rgba(215,238,255,0.26), rgba(190,228,255,0.05)) 18%, transparent 38%, transparent 66%, light-dark(rgba(190,224,255,0.24), rgba(165,214,255,0.075)) 84%, light-dark(rgba(255,255,255,0.52), rgba(255,255,255,0.12)) 100%);
  border-color: light-dark(rgba(55,95,148,0.30), rgba(215,236,255,0.28));
  box-shadow: inset 0 1px 0 light-dark(rgba(255,255,255,0.96), rgba(235,248,255,0.30)), 0 2px 7px light-dark(rgba(15,23,42,0.07), rgba(6,8,20,0.24));
}
:root[data-sidebar-finish="liquid"] .panel-card {
  background-image: linear-gradient(142deg, color-mix(in srgb, var(--agy-sidebar-accent) 18%, light-dark(rgba(255,255,255,0.76), rgba(255,255,255,0.15))) 0%, light-dark(rgba(186,230,253,0.26), rgba(165,222,255,0.065)) 24%, transparent 48%, light-dark(rgba(216,180,254,0.16), rgba(192,155,255,0.06)) 74%, light-dark(rgba(251,207,232,0.32), rgba(255,196,236,0.125)) 100%);
  border-color: color-mix(in srgb, var(--agy-sidebar-accent) 44%, light-dark(rgba(36,52,92,0.24), rgba(235,245,255,0.28)));
  box-shadow: inset 0 1px 0 light-dark(rgba(255,255,255,0.96), rgba(242,248,255,0.34)), inset 0 -1px 0 color-mix(in srgb, var(--agy-sidebar-accent) 28%, transparent), 0 2px 8px light-dark(rgba(15,23,42,0.08), rgba(6,8,20,0.26));
}
.panel-card.quick-bar {
  padding: 9px 11px;
  display: grid;
  gap: 4px;
}
.quick-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  flex-wrap: wrap;
  min-height: 28px;
}
.quick-theme-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.quick-theme-label {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.pv-theme-strip {
  display: inline-flex;
  align-items: stretch;
  flex: none;
  height: 18px;
  border-radius: 5px;
  overflow: hidden;
  border: 1px solid var(--agy-sidebar-divider);
}
.pv-theme-seg {
  width: 16px;
  height: 100%;
  padding: 0;
  border: 0;
  cursor: pointer;
  position: relative;
  transition: filter .12s ease;
}
.pv-theme-seg:first-child { border-radius: 4px 0 0 4px; }
.pv-theme-seg:last-child { border-radius: 0 4px 4px 0; }
.pv-theme-seg:hover { filter: brightness(1.1); }
.pv-theme-seg[data-active="true"] {
  box-shadow: inset 0 0 0 2px #ffffffdd, inset 0 0 0 3px color-mix(in srgb, var(--pv-seg-hex, #000) 55%, #000);
}
.quick-bar .quick-wp-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-start: auto;
  border-top: 0;
  padding-block: 0;
  min-height: 24px;
}
.quick-wp-toggle label {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.quick-bar .setting-row.pv-launch-srow.quick-audio-row {
  grid-template-columns: auto 2.4rem minmax(0, 1fr) 3.2rem;
  gap: 6px;
}
.quick-audio-row label {
  font-size: 12px;
  white-space: nowrap;
}
.quick-mute-btn {
  width: 26px;
  height: 24px;
  min-height: 24px;
  padding: 0;
  font-size: 12.5px;
  line-height: 1;
  border-radius: 6px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.quick-mute-btn[aria-pressed="true"] {
  background: var(--agy-sidebar-highlight);
  border-color: var(--agy-sidebar-accent);
  color: var(--agy-sidebar-accent);
}
.quick-slider-muted {
  opacity: .55;
}
.quick-bar .setting-row.quick-finish-row {
  grid-template-columns: minmax(0, 1fr) minmax(0, 9.6rem);
  gap: 6px;
}
.quick-bar .setting-row.quick-finish-row :is(label, .setting-label) {
  white-space: nowrap;
}
.quick-bar .setting-row.pv-launch-srow.quick-cap-row {
  grid-template-columns: 7.2rem minmax(0, 1fr) 3.2rem;
  gap: 6px;
}
.quick-bar .setting-row.pv-launch-srow.quick-cap-row :is(label, .setting-label) {
  white-space: nowrap;
}
.quick-bar > .setting-row.pv-launch-srow:last-child {
  grid-template-columns: 7.2rem minmax(0, 1fr) 3.2rem;
  gap: 6px;
}
.quick-bar > .setting-row.pv-launch-srow:last-child label {
  white-space: nowrap;
}
summary {
  align-items: center;
  display: flex;
  gap: 9px;
  padding: 11px 12px;
  font-weight: 650;
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker { display: none; }
summary::before {
  content: "";
  width: 6px;
  height: 6px;
  border: solid var(--agy-sidebar-accent);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(-45deg);
  transition: transform .15s ease;
}
details[open] > summary::before { transform: translateY(-1px) rotate(45deg); }
summary:hover { color: var(--agy-sidebar-accent); }
.card-body { padding: 0 11px 11px; min-width: 0; }
.settings-grid { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr); align-items: start; }
.setting-stack { display: grid; gap: 8px; min-width: 0; }
.setting-card {
  min-width: 0;
  padding: 9px;
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 9px;
}
.setting-card.setting-subcard { padding: 0; }
.setting-subcard > summary {
  padding: 8px 10px;
  gap: 7px;
  font-size: 12px;
  font-weight: 650;
  color: var(--agy-sidebar-ink);
  border-radius: 8px;
}
.setting-subcard > summary::before {
  width: 5px;
  height: 5px;
  border-width: 0 1.4px 1.4px 0;
  border-color: var(--agy-sidebar-muted);
}
.setting-subcard[open] > summary::before,
.setting-subcard > summary:hover::before { border-color: var(--agy-sidebar-accent); }
.setting-subcard > .setting-fields {
  margin-top: 0;
  padding: 2px 9px 9px;
  border-top: 1px solid color-mix(in srgb, var(--agy-sidebar-divider) 55%, transparent);
}
.setting-subcard > .subcard-body {
  padding: 6px 9px 9px;
  border-top: 1px solid color-mix(in srgb, var(--agy-sidebar-divider) 55%, transparent);
}
.setting-subcard > .subcard-body > .setting-fields { margin-top: 0; }
.setting-fields { display: grid; margin-top: 4px; }
.setting-row {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 8.6rem);
  align-items: center;
  gap: 7px;
  min-height: 32px;
  border-top: 1px solid color-mix(in srgb, var(--agy-sidebar-divider) 60%, transparent);
  padding-block: 3px;
}
.setting-row:first-child { border-top: 0; }
.setting-row label { min-width: 0; font-size: 12px; }
.setting-label { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.summary-with-help { display: inline-flex; align-items: center; gap: 5px; }
.setting-label label { min-width: 0; }
.setting-help {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  color: var(--agy-sidebar-muted);
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1;
  display: inline-grid;
  place-items: center;
  cursor: help;
  user-select: none;
  flex: none;
}
.setting-help:hover {
  color: var(--agy-sidebar-accent);
  border-color: var(--agy-sidebar-accent);
  background: var(--agy-sidebar-highlight);
}
.help-tooltip {
  position: fixed;
  z-index: 9999;
  max-width: min(260px, calc(100vw - 16px));
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  color: var(--agy-sidebar-ink);
  font-size: 12px;
  line-height: 1.45;
  box-shadow: 0 8px 22px #0b081b48;
  pointer-events: none;
  overflow-wrap: anywhere;
}
.setting-row.pv-launch-srow { grid-template-columns: 7.6rem minmax(0, 1fr) 3.6rem; }
.pv-launch-srow output {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--agy-sidebar-ink);
  text-align: end;
  white-space: nowrap;
}
.pv-launch-srow input[type="range"] {
  appearance: none;
  width: 100%;
  height: 23px;
  background: transparent;
  margin: 0;
  padding: 0;
  cursor: pointer;
  accent-color: var(--agy-sidebar-accent);
  border-radius: 5px;
}
.pv-launch-srow input::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 99px;
  background: linear-gradient(to right, var(--agy-sidebar-accent) var(--agy-sidebar-range-fill), var(--agy-sidebar-track) var(--agy-sidebar-range-fill));
}
.pv-launch-srow input::-webkit-slider-thumb {
  appearance: none;
  width: 13px;
  height: 13px;
  margin-top: -4.5px;
  border-radius: 50%;
  background: var(--agy-sidebar-accent);
  border: 1px solid var(--agy-sidebar-surface);
  box-shadow: 0 0 0 1px var(--agy-sidebar-accent);
}
.pv-launch-srow input:is(:hover,:active)::-webkit-slider-thumb { box-shadow: 0 0 0 3px color-mix(in srgb, var(--agy-sidebar-accent) 25%, transparent); }
.setting-check { grid-template-columns: minmax(0, 1fr) auto; }
.setting-check label { cursor: pointer; }
.setting-check input[type="checkbox"] {
  appearance: none;
  position: relative;
  margin: 0;
  width: 32px;
  height: 18px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--agy-sidebar-ink) 13%, var(--agy-sidebar-surface));
  border: 1px solid color-mix(in srgb, var(--agy-sidebar-ink) 21%, var(--agy-sidebar-surface));
  cursor: pointer;
  transition: background .18s ease, border-color .18s ease;
}
.setting-check input[type="checkbox"]::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--agy-sidebar-muted);
  transition: transform .18s cubic-bezier(.22,1,.36,1), background .18s ease;
}
.setting-check input[type="checkbox"]:checked {
  background: color-mix(in srgb, var(--agy-sidebar-accent) 24%, var(--agy-sidebar-surface));
  border-color: color-mix(in srgb, var(--agy-sidebar-accent) 70%, var(--agy-sidebar-surface));
}
.setting-check input[type="checkbox"]:checked::after { transform: translateX(14px); background: var(--agy-sidebar-accent); }
.pv-launch-btn, input[type="text"], select {
  min-height: 29px;
  border-radius: 6px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  padding: 4px 8px;
  font-size: 12px;
}
input[type="text"]::placeholder, input[type="search"]::placeholder { color: var(--agy-sidebar-muted); opacity: 1; }
select { text-overflow: ellipsis; }
.pv-launch-btn { display: inline-flex; align-items: center; justify-content: center; cursor: pointer; white-space: nowrap; }
.pv-launch-btn:hover:not(:disabled), .pv-launch-btn[aria-pressed="true"] { background: var(--agy-sidebar-highlight); border-color: var(--agy-sidebar-accent); }
.pv-launch-btn.primary { color: #fff; background: var(--agy-sidebar-primary); border-color: var(--agy-sidebar-primary); font-weight: 650; text-shadow: none; }
.pv-launch-btn.primary:hover { background: var(--agy-sidebar-primary-hover); border-color: var(--agy-sidebar-primary-hover); }
.pv-launch-btn.quiet { background: transparent; border-color: transparent; color: var(--agy-sidebar-muted); min-height: 26px; }
.pv-launch-btn.danger:hover:not(:disabled) { color: var(--agy-sidebar-error); }
.pv-launch-btn:disabled {
  color: var(--agy-sidebar-muted);
  border-color: transparent;
  background: var(--agy-sidebar-inset);
  cursor: not-allowed;
}
.file { position: relative; }
.file input { position: absolute; inset: 0; margin: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.theme-studio, .gallery-body { display: grid; gap: 8px; }
.studio-form { display: grid; grid-template-columns: minmax(0,1.12fr) minmax(0,1fr) auto; gap: 6px; max-width: 512px; }
.studio-row { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
.studio-main .pv-launch-btn { min-width: 53px; }
.studio-secondary { padding-top: 3px; border-top: 1px solid var(--agy-sidebar-divider); }
.section-footer { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 7px; }
.note { font-size: 12px; color: var(--agy-sidebar-muted); overflow-wrap: anywhere; }
#playlist {
  display: grid; gap: 2px; max-height: 150px; overflow-y: auto; margin-top: 7px;
}
#playlist:empty { display: none; }
#playlist label {
  display: grid; grid-template-columns: auto 40px minmax(0, 1fr); align-items: center; gap: 7px;
  padding: 5px 3px; color: var(--agy-sidebar-ink); cursor: pointer; overflow-wrap: anywhere;
}
.playlist-cover { position:relative; width:40px; aspect-ratio:16/9; overflow:hidden;
  background:var(--agy-sidebar-inset); border-radius:4px; }
.wallpaper-cover, .playlist-cover { position:relative; }
.wallpaper-cover .cover-placeholder, .playlist-cover .cover-placeholder {
  position:absolute; inset:0; display:grid; place-items:center;
}
.wallpaper-cover .pv-wp-thumb, .playlist-cover .pv-wp-thumb {
  position:absolute; inset:0; width:100%; height:100%; object-fit:cover; visibility:hidden;
}
.wallpaper-cover.has-thumb .pv-wp-thumb, .playlist-cover.has-thumb .pv-wp-thumb { visibility:visible; }
.has-thumb > .cover-placeholder { visibility:hidden; }
#playlist input { margin: 2px 0 0; accent-color: var(--agy-sidebar-accent); }
/* The card grid and overlay follow the original Steam picker. */
:is(.pv-steam-modal, .wallpaper-remove-modal) {
  width: min(calc(100% - 20px), 660px);
  max-height: min(calc(100% - 20px), 690px);
  padding: 12px;
  color: var(--agy-sidebar-ink);
  background: var(--agy-sidebar-surface);
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 12px;
  box-shadow: 0 18px 42px #0b081b80;
}
:is(.pv-steam-modal, .wallpaper-remove-modal)[open] { display: flex; flex-direction: column; gap: 8px; }
:is(.pv-steam-modal, .wallpaper-remove-modal)::backdrop { background: #110c2094; }
.wallpaper-remove-modal { width: min(calc(100% - 20px), 355px); }
.wallpaper-remove-modal h2 { font-size: 15px; }
.wallpaper-remove-modal p { overflow-wrap: anywhere; }
.wallpaper-remove-modal .studio-row { justify-content: flex-end; }
#wallpaper-remove-error { color: var(--agy-sidebar-error); }
#wallpaper-remove-error:empty { display: none; }
#wallpaper-remove-confirm:not(:disabled) { color: var(--agy-sidebar-error); border-color: currentColor; }
.pv-steam-head { display: flex; align-items: center; gap: 8px; }
#steam-title { font-size: 15px; }
#steam-close { margin-inline-start: auto; }
.pv-steam-count { font-size: 12px; color: var(--agy-sidebar-muted); font-variant-numeric: tabular-nums; }
.pv-steam-search {
  min-height: 32px;
  padding: 5px 8px;
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 6px;
  background: var(--agy-sidebar-inset);
}
.pv-steam-body { min-height: 0; overflow: auto; padding: 3px; scrollbar-width: thin; overscroll-behavior: contain; }
.pv-steam-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.pv-steam-notice { padding: 6px 8px; font-size: 12px; border-radius: 6px; background: var(--agy-sidebar-inset); }
.pv-steam-notice[data-error="true"] { color: var(--agy-sidebar-error); }
.pv-steam-card {
  display: grid;
  padding: 0;
  overflow: hidden;
  text-align: start;
  color: var(--agy-sidebar-ink);
  background: var(--agy-sidebar-inset);
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  cursor: pointer;
}
.pv-steam-card:hover:not(:disabled) { border-color: var(--agy-sidebar-accent); }
.pv-steam-card:disabled { cursor: wait; }
.pv-steam-cover {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 16/9;
  background: var(--agy-sidebar-highlight);
}
.pv-steam-thumb { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.pv-steam-fallback { font-size: 11px; color: var(--agy-sidebar-muted); }
.pv-steam-badge {
  position: absolute;
  top: 4px;
  left: 4px;
  border-radius: 4px;
  padding: 2px 5px;
  font-size: 10px;
  font-weight: 650;
  color: #fff;
  background: #35234c;
}
.pv-steam-badge.is-video { background: #185b57; }
.pv-steam-caption {
  display: block;
  padding: 5px 7px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  font-size: 12px;
}
@media (min-width: 600px) {
  .pv-steam-grid { grid-template-columns: repeat(3,minmax(0,1fr)); }
}
.wallpaper-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(min(100%, 8rem),1fr)); gap: 8px; }
.wallpaper-grid:not(:has(.pv-wp-tile:nth-child(3))) { grid-template-columns: repeat(2,minmax(0,1fr)); max-width: 420px; }
.wallpaper-grid:empty { display: none; }
.pv-wp-tile { min-width: 0; position: relative; }
.wallpaper-choice {
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}
.wallpaper-choice:hover { border-color: var(--agy-sidebar-accent); }
.wallpaper-choice[aria-pressed="true"] { border-color: var(--agy-sidebar-accent); box-shadow: 0 0 0 1px var(--agy-sidebar-accent); }
.wallpaper-choice[aria-pressed="true"] .pv-wp-name { background: var(--agy-sidebar-highlight); }
.wallpaper-none-choice { border-style: dashed; }
.wallpaper-none-cover {
  display: grid !important;
  place-items: center;
  background: var(--agy-sidebar-surface);
  color: var(--agy-sidebar-muted);
}
.wallpaper-none-glyph { font-size: 20px; line-height: 1; opacity: .82; }
.wallpaper-none-choice[aria-pressed="true"] .wallpaper-none-cover { color: var(--agy-sidebar-accent); }
.avatar-upload-row { grid-template-columns: minmax(0, 1fr) auto; }
.avatar-upload-label { font-size: 12px; }
.avatar-upload-controls { display: inline-flex; align-items: center; gap: 5px; }
.avatar-mini {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  color: var(--agy-sidebar-muted);
  display: inline-grid;
  place-items: center;
  overflow: hidden;
  font-size: 10px;
  flex: none;
}
.avatar-mini img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar-btn { min-height: 25px; padding: 2px 7px; font-size: 11.5px; }
.avatar-settings-body { display: grid; gap: 8px; }
.avatar-section-block {
  display: grid;
  gap: 6px;
  padding-top: 7px;
  border-top: 1px solid color-mix(in srgb, var(--agy-sidebar-divider) 60%, transparent);
}
.avatar-section-title { font-size: 12px; color: var(--agy-sidebar-muted); font-weight: 550; user-select: none; }
.avatar-role-fields {
  margin-top: 0;
  padding-top: 4px;
  border-top: 1px solid color-mix(in srgb, var(--agy-sidebar-divider) 60%, transparent);
}
.avatar-pair-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.avatar-pair-grid:empty { display: none; }
.avatar-pair-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 6px 4px 5px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  color: var(--agy-sidebar-ink);
  cursor: pointer;
  min-width: 0;
  transition: border-color .14s ease, background .14s ease;
}
.avatar-pair-btn:hover {
  border-color: var(--agy-sidebar-accent);
  background: var(--agy-sidebar-highlight);
}
.avatar-pair-btn[aria-pressed="true"] {
  border-color: var(--agy-sidebar-accent);
  background: var(--agy-sidebar-highlight);
  box-shadow: 0 0 0 1px var(--agy-sidebar-accent);
}
.avatar-pair-thumbs { display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.avatar-pair-thumb {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  display: block;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
}
.avatar-pair-name {
  font-size: 11px;
  line-height: 1.25;
  color: var(--agy-sidebar-ink);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.avatar-crop-modal { width: min(calc(100% - 20px), 340px); }
.avatar-crop-stage-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 6px;
  border-radius: 8px;
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
}
#avatar-crop-canvas {
  width: 200px;
  height: 200px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  touch-action: none;
  cursor: grab;
  flex: none;
}
#avatar-crop-canvas:active { cursor: grabbing; }
.avatar-crop-mini-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.avatar-crop-mini-label { font-size: 11px; color: var(--agy-sidebar-muted); white-space: nowrap; }
#avatar-crop-mini {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
}
.avatar-crop-zoom-row { border-top: 0; padding-block: 2px; grid-template-columns: 4.5rem minmax(0, 1fr) 3.4rem; }
.avatar-crop-actions { justify-content: flex-end; }
#avatar-crop-reset { margin-inline-end: auto; }
.avatar-manager-modal { width: min(calc(100% - 20px), 440px); max-height: min(calc(100% - 20px), 680px); }
#avatar-mgr-title { font-size: 15px; }
#avatar-mgr-close { margin-inline-start: auto; }
.avatar-mgr-form {
  display: grid;
  gap: 8px;
  padding: 9px;
  border-radius: 9px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
}
.avatar-mgr-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.avatar-mgr-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 7px 6px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
}
.avatar-mgr-slot-label { font-size: 11.5px; color: var(--agy-sidebar-muted); }
.avatar-mgr-preview {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
  color: var(--agy-sidebar-muted);
  display: inline-grid;
  place-items: center;
  overflow: hidden;
  font-size: 11px;
}
.avatar-mgr-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar-mgr-nick { width: 100%; min-height: 25px; padding: 3px 6px; font-size: 11px; text-align: center; }
.avatar-mgr-error { font-size: 12px; color: var(--agy-sidebar-error); }
.avatar-mgr-error:empty { display: none; }
.avatar-mgr-list {
  display: grid;
  gap: 6px;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
  padding-right: 2px;
}
.avatar-mgr-empty { padding: 8px 4px; text-align: center; }
.avatar-mgr-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  padding: 6px 7px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
}
.avatar-mgr-row-thumbs { display: inline-flex; align-items: center; gap: 3px; flex: none; }
.avatar-mgr-row-thumb {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  display: block;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
}
.avatar-mgr-row-info { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.avatar-mgr-row-name {
  font-size: 12px;
  font-weight: 550;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.avatar-mgr-row-meta {
  font-size: 10.5px;
  color: var(--agy-sidebar-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.avatar-mgr-row-ops { display: inline-flex; align-items: center; gap: 3px; flex: none; }
.avatar-mgr-op { min-height: 24px; padding: 2px 6px; font-size: 11px; }
.avatar-mgr-op[data-confirming="true"] {
  color: var(--agy-sidebar-error);
  border-color: currentColor;
  background: var(--agy-sidebar-surface);
}
@media (min-width: 520px) {
  .avatar-pair-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.wallpaper-cover { display: block; aspect-ratio: 16/9; content-visibility: auto; background: var(--agy-sidebar-highlight); }
.wallpaper-cover.no-thumb { display: grid; place-items: center; color: var(--agy-sidebar-muted); }
.pv-wp-thumb { width: 100%; height: 100%; object-fit: cover; display: block; }
.pv-wp-name { display: block; padding: 5px 7px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }
.pv-wp-del {
  position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; padding: 0;
  display: grid; place-items: center;
  border: 1px solid #ffffff4a; border-radius: 50%; background: #171121ba; color: white;
  font-size: 17px; line-height: 1; cursor: pointer;
  opacity: .86; transition: opacity .14s ease;
}
@media (hover:hover) {
  .pv-wp-del { opacity: 0; pointer-events: none; }
  .pv-wp-tile:is(:hover,:focus-within) .pv-wp-del { opacity: 1; pointer-events: auto; }
}
.pv-wp-del:hover { background: #a5304d; }
.bubble-preset-grid { margin-bottom: 9px; }
.combo-body { display: grid; gap: 6px; }
.combo-toggle-row { border-top: 0; padding-block: 0 2px; min-height: 28px; }
.combo-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.combo-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  padding: 7px 9px;
  text-align: left;
  white-space: normal;
}
.combo-title { font-size: 12px; font-weight: 650; color: var(--agy-sidebar-ink); }
.combo-desc { font-size: 11px; color: var(--agy-sidebar-muted); line-height: 1.35; }
.custom-seed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  margin-bottom: 8px;
  border-radius: 8px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-inset);
  font-size: 12px;
}
.custom-seed-controls { display: inline-flex; align-items: center; gap: 6px; flex: none; }
#pref-bubbleSeedColor {
  width: 28px;
  height: 24px;
  padding: 1px;
  border-radius: 5px;
  border: 1px solid var(--agy-sidebar-divider);
  background: var(--agy-sidebar-surface);
  cursor: pointer;
}
.custom-seed-hex {
  font-size: 11.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--agy-sidebar-ink);
  min-width: 58px;
}
@media (min-width: 520px) {
  .combo-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.setting-row[hidden] { display: none; }
.bubble-preset-chip { min-height: 27px; gap: 5px; border-radius: 999px; font-size: 11.5px; }
.bubble-dots { display: inline-flex; }
.bubble-dots i { width: 9px; height: 9px; border-radius: 50%; border: 1px solid #ffffff38; }
.bubble-dots i + i { margin-left: -3px; }
@media (min-width: 600px) {
  .panel { padding-inline: 18px; }
  .card-body { padding-inline: 13px; padding-bottom: 13px; }
  .settings-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
@media (max-width: 315px) {
  .panel { padding-inline: 7px; }
  .setting-row.pv-launch-srow { grid-template-columns: 6.8rem minmax(0,1fr) 3.4rem; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::after, *::before { transition-duration: 0s !important; }
}
.update-modal { width: min(calc(100vw - 24px), 420px); max-width: 420px; }
.update-modal-head { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.update-meta-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.update-ver-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--agy-sidebar-accent);
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
}
.update-date { font-size: 11.5px; color: var(--agy-sidebar-muted); }
.update-notes {
  max-height: 240px;
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--agy-sidebar-inset);
  border: 1px solid var(--agy-sidebar-divider);
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 10px;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.update-notes:focus-visible { outline: 2px solid var(--agy-sidebar-accent); outline-offset: 2px; }
.update-note-heading { margin: 4px 0 1px; font-size: 12px; font-weight: 700; color: var(--agy-sidebar-ink); }
.update-note-heading:first-child { margin-top: 0; }
.update-note-bullet, .update-note-line { margin: 0; color: var(--agy-sidebar-ink); }
.update-progress { margin-bottom: 8px; color: var(--agy-sidebar-ink); }
.update-error { margin: 0 0 8px; font-size: 12px; color: var(--agy-sidebar-error); overflow-wrap: anywhere; }
.update-error:empty { display: none; }
.update-modal-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.update-release-link { display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
`;

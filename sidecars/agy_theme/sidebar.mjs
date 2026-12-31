import { readFileSync } from 'node:fs';
import { CHOICES, DEFAULT_SETTINGS, RANGES } from './settings.mjs';
import { SIDEBAR_CSS } from './sidebar_styles.mjs';
import { mountSteamPicker } from './steam_picker_ui.mjs';

function readPluginVersion() {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../plugin.json', import.meta.url), 'utf8'));
    const raw = String(pkg?.version || '').trim().replace(/^v/i, '');
    if (/^\d+\.\d+\.\d+/.test(raw)) return raw;
  } catch {}
  return '1.9.3';
}

function mountSidebar(defaults, choices, ranges, mountSteamPicker, pluginVersion) {
  const byId = id => document.getElementById(id);
  let prefs = defaults;
  let gallery = [];
  let library = {};
  let sceneControlsSignature = '';
  let queue = Promise.resolve();
  let message = '';
  // Antigravity can use a different scheme from the operating system.
  const swatch = document.createElement('canvas');
  swatch.width = swatch.height = 1;
  const paint = swatch.getContext('2d', { willReadFrequently:true });
  function syncScheme() {
    const root = document.documentElement;
    const background = getComputedStyle(root).getPropertyValue('--background').trim();
    if (!paint || !CSS.supports('color', background)) return;
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = background;
    paint.fillRect(0, 0, 1, 1);
    const [r,g,b,alpha] = paint.getImageData(0, 0, 1, 1).data;
    if (alpha >= 160) root.dataset.sideScheme = (.2126*r + .7152*g + .0722*b < 140) ? 'dark' : 'light';
  }
  syncScheme();
  window.addEventListener('message', event => {
    if (event.source !== window.parent) return;
    if (event.data?.type === 'theme-change') requestAnimationFrame(syncScheme);
  });
  const api = async (route, body = {}, signal) => {
    const response = await window.sidecar.fetch('/api/' + route, {
      method:'POST', headers:{ 'Content-Type':'application/json' }, signal,
      body:JSON.stringify({ ...body, conversationId:window.sidecar.conversationId }),
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const result = await response.json();
    if (result.error) {
      const msg = ({ window:'当前对话还未对应到唯一窗口',
        missing:'请选择预设', invalid:'预设格式或字段无效', invalid_label:'请填写预设名称', limit:'数量已达上限', type:'不支持的图片格式',
        size:'图片超过 8 MiB', not_found:'媒体文件不可用', scene_busy:'场景素材正在处理，请稍后重试', scene_property:'此场景属性或选项已失效',
        scene_source:'Steam 场景来源不可用，请重新扫描并导入',
        scene_failed:'场景导入失败或超时', scene_unsupported:'场景素材无法解码，且没有预览图',
        update_busy:'正在执行更新，请稍候', already_latest:'当前已是最新版本', version_changed:'版本已变化，请重新检查更新',
        manual_update_required:'此版本更新了启动文件，请从发布页下载并手动安装',
        network:'连接 GitHub 失败，请检查网络或代理', rate_limited:'GitHub 请求受限，请稍后再试',
        no_release:'暂无已发布的更新版本', invalid_source:'更新来源校验未通过，已中止',
        invalid_zip:'更新包校验未通过，旧版本未被改动',
        backup_failed:'创建旧版备份失败，已中止且未改动安装目录',
        apply_failed:'写入更新失败，已自动恢复原版本',
        rollback_incomplete:'更新与自动回滚未完全成功，请手动从备份目录恢复' })[result.error] || result.error;
      const err = new Error(msg);
      err.code = result.error;
      err.rolledBack = result.rolledBack;
      err.needsManualRecovery = Boolean(result.needsManualRecovery);
      err.backupDir = typeof result.backupDir === 'string' ? result.backupDir : '';
      err.detail = typeof result.detail === 'string' ? result.detail : '';
      throw err;
    }
    return result;
  };
  function action(work, onError) {
    queue = queue.then(async () => {
      byId('status').textContent = '处理中…';
      try {
        await work();
        byId('status').textContent = message || '已更新';
        return true;
      } catch (error) {
        byId('status').textContent = error.message;
        refreshInputs();
        onError?.(error);
        return false;
      } finally {
        message = '';
      }
    });
    return queue;
  }
  function addButton(parent, label, work) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pv-launch-btn';
    button.textContent = label;
    button.onclick = () => action(work);
    parent.append(button);
    return button;
  }
  function selectOptions(select, options, value) {
    select.replaceChildren(...options.map(([id, label]) => new Option(label, String(id))));
    select.value = value;
  }
  const labels = {
    off:'关闭', auto:'自动', none:'无', time:'按时段', playlist:'播放列表', cover:'铺满', contain:'完整显示', fill:'拉伸', tile:'平铺',
    dark:'深色', light:'浅色', grayscale:'黑白', sepia:'怀旧', warm:'暖色', cool:'冷色', vivid:'鲜艳', soft:'柔和', contrast:'高对比',
    invert:'反相', locked:'锁定', manual:'手动', tint:'烟熏柔纱（无模糊）', frost:'磨砂', acrylic:'亚克力', crystal:'清透水晶', liquid:'液态玻璃', inherit:'跟随胶囊',
    glass:'玻璃', translucent:'半透明', solid:'实色', outline:'描边', snow:'飘雪', sakura:'落樱', firefly:'萤火虫', rain:'雨滴', starlight:'星尘微光', ember:'暖色火星',
    blue:'蓝色', violet:'紫色', green:'绿色', amber:'琥珀', rose:'玫红', teal:'青色',
    harmonic:'同系双色', tiered:'层次对比', shifted:'色相偏移',
    tonalSpot:'标准', neutral:'极简灰', vibrant:'鲜明',
    30:'30 fps（省电）', 60:'60 fps（流畅）',
    75:'0.75× 省电', 100:'1.0× 标准', 150:'1.5× 清晰', 200:'2.0× 原生高清',
    low:'低', medium:'中', high:'高', fxaa:'FXAA 平滑',
  };
  const fields = new Map();
  const pendingRanges = new Map();
  const pendingPlaylist = new Map();
  let playlistItems = '';
  const wallpaperChoices = ['sceneDay', 'sceneNight', 'sceneSaver'];
  const helpHints = {
    sidebarThemeColor: '仅改变本侧栏面板的强调色与卡片微染底色（已针对亮壁纸优化阅读对比度），不影响聊天区气泡与壁纸，也不会随外观预设被覆盖。',
    sidebarCardFinish: '纯表面装饰质感（零提层、零模糊、不掉帧），同步作用于外层主卡片与侧栏底布（「简洁」保留宿主原生底色，内层子卡片保持干爽），并随 6 色主题自动协调；不会随外观预设被覆盖。',
    sidebarWallpaperCap: '限制右侧插件侧栏（含 agy-theme、agy-capsule 等）透出壁纸的最大不透明度，防止外围拉高或亮壁纸时糊字；拉到 100% 即完全跟随外围，全程保持原生最流畅渲染。',
    sceneProperties: '场景图层的选项名称来自 Steam 小红车壁纸原作者的配置文件（project.json），没有统一中文翻译，因此多为英文、少数为中文；修改后会实时作用于当前动态场景。',
    bgInnerBlur: '仅模糊聊天主区域背后的壁纸；设为 0px 时保持聊天区清晰无模糊（不影响文字清晰度）。',
    bgOuterBlur: '仅模糊聊天区以外的外围壁纸；拉到 0px 时，若已选「外框玻璃材质」则使用该材质原生默认模糊（烟熏柔纱 0px 不发晕 / 磨砂 10px / 亚克力 14px / 液态玻璃 8px），关闭材质时为无模糊；拉大数值可手动覆盖。',
    bgOuterGlass: '仅在聊天框外围叠加单层玻璃光泽与 1px 内框描边，聊天内框保持清晰；关闭且内外框模糊为 0px 时零额外图层开销。',
    bgSceneFps: '仅对 Steam 动态场景壁纸生效；30 fps 更省电静音，60 fps 更顺滑但 GPU 负载更高。',
    bgSceneScale: '仅对 Steam 动态场景壁纸生效；渲染分辨率倍率越高画面越清晰，但也更吃显卡（下方光效、粒子、抗锯齿同属动态场景项）。',
    bgPalettePairing: '在「壁纸取色」或「自选调色」模式下生效，控制生成我方与 AI 成对气泡色的搭配算法（同系双色 / 层次对比 / 色相偏移）。',
    aiBubbleOpacity: '控制双气泡的统一底色不透明度；拉到 0% 时仅保留气泡边缘，完全透出壁纸。',
  };
  const tooltip = byId('help-tooltip');
  let tooltipAnchor = null;
  function hideHelp() {
    tooltip.hidden = true;
    tooltipAnchor = null;
  }
  function showHelp(anchor, text) {
    tooltip.textContent = text;
    tooltip.hidden = false;
    tooltipAnchor = anchor;
    const a = anchor.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    let left = a.left + a.width / 2 - t.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - t.width - 8, left));
    let top = a.top - t.height - 6;
    if (top < 8) top = Math.min(window.innerHeight - t.height - 8, a.bottom + 6);
    top = Math.max(8, top);
    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }
  window.addEventListener('scroll', hideHelp, true);
  window.addEventListener('resize', hideHelp);
  document.addEventListener('toggle', event => {
    hideHelp();
    const target = event.target;
    if (!(target instanceof HTMLDetailsElement) || !target.open || !target.classList.contains('setting-subcard')) return;
    const group = target.getAttribute('name');
    if (!group) return;
    for (const sibling of document.querySelectorAll('details.setting-subcard[open]')) {
      if (sibling !== target && sibling.getAttribute('name') === group) sibling.open = false;
    }
  }, true);
  const readouts = {
    bgBlur:'px', bgInnerBlur:'px', bgOuterBlur:'px', bgHue:'°', sceneInterval:' 分钟', ambientDensity:' 粒', ambientFps:' FPS', aiReplyCompactLines:' 行',
    bubbleUserRadius:'px', bubbleAiRadius:'px', bubbleAvatarSize:'px', composerRadius:'px', bgPlaybackRate:'×', ambientSpeed:'×',
  };
  function rangeDisplay(input, output, key, value) {
    const unit = readouts[key] || '%';
    const text = value === -1 ? '跟随'
      : unit === '×' ? (value / 100).toFixed(2).replace(/0$/, '').replace(/\.0$/, '') + unit : value + unit;
    const fill = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.style.setProperty('--agy-sidebar-range-fill', (fill * 100) + '%');
    input.setAttribute('aria-valuetext', text);
    output.value = text;
  }
  function row(parent, key, name) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const label = document.createElement('label');
    label.textContent = name;
    label.htmlFor = 'pref-' + key;
    let labelLead = label;
    if (helpHints[key]) {
      const wrap = document.createElement('span');
      wrap.className = 'setting-label';
      const help = document.createElement('span');
      help.className = 'setting-help';
      help.dataset.helpKey = key;
      help.setAttribute('aria-label', name + '说明');
      help.textContent = '?';
      help.addEventListener('mouseenter', () => showHelp(help, helpHints[key]));
      help.addEventListener('mouseleave', hideHelp);
      wrap.append(label, help);
      labelLead = wrap;
    }
    const isRange = Boolean(ranges[key] || key === 'ambientFps');
    const isSwitch = typeof defaults[key] === 'boolean';
    let input;
    let updateReadout;
    const discrete = key === 'ambientFps' ? choices[key] : null;
    const fieldLabels = { bgScenePost: { off:'关闭', medium:'中（1× 清晰）', high:'高（原生画质）' } };
    if ((choices[key] && !isRange && !isSwitch) || wallpaperChoices.includes(key)) {
      input = document.createElement('select');
      if (choices[key]) selectOptions(input, choices[key].map(value => [value, fieldLabels[key]?.[value] || labels[value] || value]), defaults[key]);
    } else {
      input = document.createElement('input');
      if (isRange) {
        row.classList.add('pv-launch-srow');
        input.type = 'range';
        [input.min, input.max] = discrete ? [0, discrete.length - 1] : ranges[key];
        input.step = 1;
        if (input.min === '-1') input.title = '滑到最左侧可恢复跟随';
        const output = document.createElement('output');
        output.htmlFor = label.htmlFor;
        updateReadout = () => rangeDisplay(input, output, key, discrete ? discrete[Number(input.value)] : Number(input.value));
        input.addEventListener('input', updateReadout);
        row.append(labelLead, input, output);
      } else if (isSwitch) {
        row.classList.add('setting-check');
        input.type = 'checkbox';
        input.setAttribute('role', 'switch');
      } else {
        input.type = 'text';
        if (key.endsWith('Color')) input.placeholder = '#RRGGBB';
        if (key.endsWith('Avatar')) input.placeholder = '1~2字入圈，≥3字外显';
      }
    }
    input.id = label.htmlFor;
    input.name = key;
    input.addEventListener('change', () => {
      const value = isSwitch ? input.checked : isRange
        ? (discrete ? discrete[Number(input.value)] : Number(input.value))
        : (typeof defaults[key] === 'number' ? Number(input.value) : input.value);
      const draft = isRange ? { value } : null;
      if (draft) pendingRanges.set(key, draft);
      action(async () => {
        try {
          await save({ [key]:value });
        } finally {
          if (draft && pendingRanges.get(key) === draft) {
            pendingRanges.delete(key);
            refreshField(key);
          }
        }
      });
    });
    if (!isRange) row.append(labelLead, input);
    parent.append(row);
    fields.set(key, { row, input, updateReadout, discrete });
    refreshField(key);
  }

  function refreshField(key) {
    const { input, updateReadout, discrete } = fields.get(key);
    if (wallpaperChoices.includes(key)) selectOptions(input, [['','未选择'], ...gallery.map(item => [item.id,item.name])], prefs[key]);
    else if (input.type === 'checkbox') input.checked = prefs[key];
    else if (!updateReadout || (!pendingRanges.has(key) && !input.matches(':active'))) {
      input.value = discrete ? discrete.indexOf(prefs[key]) : prefs[key];
      updateReadout?.();
    }
  }

  function weColorToHex(value) {
    const parts = String(value || '').trim().split(/\s+/).map(Number);
    if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return '#ffffff';
    return '#' + parts.map(n => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0')).join('');
  }
  function hexToWeColor(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
    if (!m) return '1 1 1';
    return m.slice(1).map(h => Number((parseInt(h, 16) / 255).toFixed(3))).join(' ');
  }
  function refreshSceneControls() {
    const item = gallery.find(entry => entry.id === prefs.bgWallpaper && entry.kind === 'scene');
    const controls = item?.sceneControls || [];
    const section = byId('scene-properties');
    const signature = JSON.stringify([item?.id, controls]);
    if (signature === sceneControlsSignature) return;
    sceneControlsSignature = signature;
    section.hidden = !controls.length;
    const root = byId('scene-property-rows');
    root.replaceChildren();
    for (const [index, prop] of controls.entries()) {
      const row = document.createElement('div');
      const label = document.createElement('label');
      label.textContent = prop.label;
      const inputId = 'scene-property-' + index;
      label.htmlFor = inputId;
      let input;
      const commit = value => {
        input.disabled = true;
        action(async () => {
          await galleryAction({ action:'scene-property', id:item.id, name:prop.name, value });
          message = '已更新场景属性';
        }, () => { sceneControlsSignature = ''; refreshSceneControls(); })
          .finally(() => { input.disabled = false; });
      };
      if (prop.type === 'bool') {
        row.className = 'setting-row setting-check';
        input = document.createElement('input');
        input.id = inputId;
        input.type = 'checkbox';
        input.setAttribute('role', 'switch');
        input.checked = Boolean(prop.value);
        input.onchange = () => commit(input.checked);
        row.append(label, input);
      } else if (prop.type === 'slider') {
        row.className = 'setting-row pv-launch-srow';
        input = document.createElement('input');
        input.id = inputId;
        input.type = 'range';
        input.min = String(prop.min);
        input.max = String(prop.max);
        input.step = String(prop.step);
        input.value = String(prop.value);
        const output = document.createElement('output');
        output.htmlFor = inputId;
        const syncOut = () => {
          const v = Number(input.value);
          const pct = prop.max > prop.min ? ((v - prop.min) / (prop.max - prop.min)) * 100 : 0;
          input.style.setProperty('--agy-sidebar-range-fill', pct + '%');
          const text = prop.precision > 0 ? v.toFixed(prop.precision).replace(/\.?0+$/, '') : String(Math.round(v));
          output.value = text;
          input.setAttribute('aria-valuetext', text);
        };
        syncOut();
        input.addEventListener('input', syncOut);
        input.addEventListener('change', () => commit(Number(input.value)));
        row.append(label, input, output);
      } else if (prop.type === 'color') {
        row.className = 'setting-row';
        input = document.createElement('input');
        input.id = inputId;
        input.type = 'color';
        input.value = weColorToHex(prop.value);
        input.onchange = () => commit(hexToWeColor(input.value));
        row.append(label, input);
      } else {
        row.className = 'setting-row';
        input = document.createElement('select');
        input.id = inputId;
        const selected = prop.options.findIndex(option => Object.is(option.value, prop.value));
        selectOptions(input, prop.options.map((option, i) => [i, option.label]), String(selected));
        input.onchange = () => commit(prop.options[Number(input.value)]?.value);
        row.append(label, input);
      }
      root.append(row);
    }
  }

  const thumbnailTasks = new Map();
  let thumbnailQueue = Promise.resolve();
  async function fetchSceneThumb(id,key) {
    const parts = [];
    let offset = 0;
    let mime = '';
    do {
      const part = await api('bg-wallpaper',{ action:'thumbnail', id,key,offset });
      if (part.next !== null && (!Number.isSafeInteger(part.next) || part.next <= offset || part.next > 64*1024*1024)) {
        throw Error('Invalid thumbnail stream');
      }
      const decoded = atob(part.bytes);
      parts.push(Uint8Array.from(decoded, char => char.charCodeAt(0)));
      mime = part.mime;
      offset = part.next;
    } while (offset !== null);
    const bitmap = await createImageBitmap(new Blob(parts,{ type:mime }));
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 90;
      const scale = Math.max(canvas.width/bitmap.width,canvas.height/bitmap.height);
      const width = bitmap.width*scale, height = bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,(160-width)/2,(90-height)/2,width,height);
      return canvas.toDataURL('image/webp',.76);
    } finally { bitmap.close(); }
  }
  const thumbObserver = new IntersectionObserver(entries => {
    for (const {target:image,isIntersecting} of entries) {
      if (!isIntersecting) continue;
      thumbObserver.unobserve(image);
      if (!image.isConnected) continue;
      const {thumb:key,wallpaperId:id} = image.dataset;
      if (!thumbnailTasks.has(key)) {
        const task = thumbnailQueue.then(() => fetchSceneThumb(id,key));
        thumbnailTasks.set(key,task);
        thumbnailQueue = task.catch(() => {
          if (thumbnailTasks.get(key) === task) thumbnailTasks.delete(key);
        });
      }
      thumbnailTasks.get(key).then(url => {
        if (image.isConnected) image.src = url;
      }).catch(() => {});
    }
  },{ rootMargin:'120px' });
  function addCover(parent,item,placeholder) {
    const empty = document.createElement('span');
    empty.className = 'cover-placeholder';
    empty.textContent = placeholder;
    parent.append(empty);
    if (!item.thumb) return;
    const image = document.createElement('img');
    image.className = 'pv-wp-thumb';
    image.alt = '';
    image.decoding = 'async';
    image.onload = () => { parent.classList.add('has-thumb'); };
    image.onerror = () => { parent.classList.remove('has-thumb'); };
    parent.append(image);
    if (item.thumb.startsWith('scene-thumb:')) {
      image.dataset.thumb = item.thumb;
      image.dataset.wallpaperId = item.id;
      thumbObserver.observe(image);
    } else {
      image.loading = 'lazy';
      image.src = item.thumb;
    }
  }

  function refreshPlaylist() {
    const list = byId('playlist');
    const key = JSON.stringify(gallery.map(item => [item.id,item.name,item.thumb]));
    if (key !== playlistItems) {
      playlistItems = key;
      for (const image of list.querySelectorAll('img[data-thumb]')) thumbObserver.unobserve(image);
      list.replaceChildren();
      for (const item of gallery) {
        const {id,name} = item;
        const row = document.createElement('label');
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.value = id;
        const cover = document.createElement('span');
        cover.className = 'playlist-cover';
        cover.setAttribute('aria-hidden','true');
        addCover(cover,item,'');
        const title = document.createElement('span');
        title.textContent = name;
        row.append(check,cover,title);
        list.append(row);
      }
      byId('playlist-empty').hidden = gallery.length > 0;
    }
    for (const check of list.querySelectorAll('input')) {
      check.checked = pendingPlaylist.get(check.value)?.checked ?? prefs.scenePlaylist.includes(check.value);
    }
  }

  function refreshInputs() {
    for (const key of fields.keys()) refreshField(key);
    const sideTheme = prefs.sidebarThemeColor || 'violet';
    document.documentElement.dataset.sidebarTheme = sideTheme;
    for (const btn of document.querySelectorAll('[data-sidebar-theme-pick]')) {
      const active = String(btn.dataset.sidebarThemePick === sideTheme);
      btn.dataset.active = active;
      btn.setAttribute('aria-checked', active);
    }
    const quickWp = byId('quick-wp-enabled');
    if (quickWp) quickWp.checked = Boolean(prefs.bgWallpaperEnabled);
    const sideFinish = prefs.sidebarCardFinish || 'frost';
    document.documentElement.dataset.sidebarFinish = sideFinish;
    const quickSideFinish = byId('quick-sidebar-finish');
    if (quickSideFinish) quickSideFinish.value = sideFinish;
    const quickSideCap = byId('quick-sidebar-cap');
    const quickSideCapOut = byId('quick-sidebar-cap-out');
    if (quickSideCap && quickSideCapOut && !pendingRanges.has('sidebarWallpaperCap') && !quickSideCap.matches(':active')) {
      const capVal = prefs.sidebarWallpaperCap ?? 35;
      quickSideCap.value = String(capVal);
      rangeDisplay(quickSideCap, quickSideCapOut, 'sidebarWallpaperCap', capVal);
    }
    const quickMute = byId('quick-mute');
    if (quickMute) {
      const muted = Boolean(prefs.bgVideoMuted);
      quickMute.setAttribute('aria-pressed', String(muted));
      quickMute.textContent = muted ? '🔇' : '🔊';
      quickMute.title = muted ? '点击取消静音' : '点击静音';
      quickMute.setAttribute('aria-label', quickMute.title);
    }
    const quickVol = byId('quick-volume');
    const quickVolOut = byId('quick-volume-out');
    if (quickVol && quickVolOut && !pendingRanges.has('bgVideoVolume') && !quickVol.matches(':active')) {
      quickVol.value = String(prefs.bgVideoVolume ?? 50);
      rangeDisplay(quickVol, quickVolOut, 'bgVideoVolume', Number(quickVol.value));
    }
    if (quickVol) quickVol.classList.toggle('quick-slider-muted', Boolean(prefs.bgVideoMuted));
    const quickInner = byId('quick-inner-opacity');
    const quickInnerOut = byId('quick-inner-opacity-out');
    if (quickInner && quickInnerOut && !pendingRanges.has('bgInnerOpacity') && !quickInner.matches(':active')) {
      quickInner.value = String(prefs.bgInnerOpacity ?? 20);
      rangeDisplay(quickInner, quickInnerOut, 'bgInnerOpacity', Number(quickInner.value));
    }
    const globalRadiusInput = byId('pref-bubbleGlobalRadius');
    const globalRadiusOut = byId('pref-bubbleGlobalRadius-out');
    if (globalRadiusInput && globalRadiusOut && !pendingRanges.has('bubbleGlobalRadius') && !globalRadiusInput.matches(':active')) {
      const rVal = prefs.bubbleUserRadius >= 0 ? prefs.bubbleUserRadius : prefs.bubbleAiRadius >= 0 ? prefs.bubbleAiRadius : -1;
      globalRadiusInput.value = String(rVal);
      const text = rVal === -1 ? '默认' : rVal + 'px';
      const fill = (rVal - Number(globalRadiusInput.min)) / (Number(globalRadiusInput.max) - Number(globalRadiusInput.min));
      globalRadiusInput.style.setProperty('--agy-sidebar-range-fill', (fill * 100) + '%');
      globalRadiusInput.setAttribute('aria-valuetext', text);
      globalRadiusOut.value = text;
    }
    const globalTailInput = byId('pref-bubbleGlobalTail');
    if (globalTailInput) globalTailInput.checked = Boolean(prefs.bubbleUserTail || prefs.bubbleAiTail);
    refreshSceneControls();
    refreshPlaylist();
    byId('scene-state').textContent = prefs.sceneManual ? '当前为手选壁纸' : '当前允许场景轮换';
    // Old exports can carry both auto palette and a theme fallback. Show the active source
    // without writing either legacy field back to storage.
    let source = prefs.bubblePreset;
    if (source === 'legacy') {
      source = prefs.customBubbleColorEnabled ? 'follow' : 'neutral';
      if (prefs.paletteBubbles && prefs.bgPaletteMode !== 'off') {
        source = prefs.bgPaletteMode === 'auto' ? 'wallpaper' : 'saved-palette';
      }
    }
    byId('saved-bubble-palette').hidden = !['saved-palette','follow','violet','blue','rose','mint','amber'].includes(source);
    byId('custom-seed-row').hidden = source !== 'custom';
    const seedHex = /^#[0-9a-f]{6}$/i.test(prefs.bgPalettePrimary) ? prefs.bgPalettePrimary.toLowerCase() : '#3b82f6';
    if (!byId('pref-bubbleSeedColor').matches(':active')) {
      byId('pref-bubbleSeedColor').value = seedHex;
      byId('pref-bubbleSeedHex').textContent = seedHex;
    }
    fields.get('bgPalettePairing')?.row.toggleAttribute('hidden', source !== 'wallpaper' && source !== 'custom');
    fields.get('bgPaletteScheme')?.row.toggleAttribute('hidden', source !== 'wallpaper' && source !== 'custom');
    for (const button of byId('schemes').children) button.setAttribute('aria-pressed', String(button.dataset.scheme === source));
    for (const button of byId('gallery').querySelectorAll('[data-wallpaper]')) {
      button.setAttribute('aria-pressed', String(button.dataset.wallpaper === prefs.bgWallpaper));
    }
  }
  function drawGallery(items) {
    gallery = items;
    const root = byId('gallery');
    const validThumbs = new Set(items.map(item => item.thumb));
    for (const key of thumbnailTasks.keys()) if (!validThumbs.has(key)) thumbnailTasks.delete(key);
    for (const image of root.querySelectorAll('img[data-thumb]')) thumbObserver.unobserve(image);
    root.replaceChildren();
    const noneCard = document.createElement('article');
    noneCard.className = 'pv-wp-tile pv-wp-none-tile';
    const noneBtn = addButton(noneCard, '', () => galleryAction({ action:'select', id:'none' }));
    noneBtn.className = 'wallpaper-choice wallpaper-none-choice';
    noneBtn.dataset.wallpaper = 'none';
    noneBtn.title = '不使用壁纸';
    const noneCover = document.createElement('span');
    noneCover.className = 'wallpaper-cover wallpaper-none-cover';
    const noneGlyph = document.createElement('span');
    noneGlyph.className = 'wallpaper-none-glyph';
    noneGlyph.setAttribute('aria-hidden', 'true');
    noneGlyph.textContent = '⊘';
    noneCover.append(noneGlyph);
    const noneName = document.createElement('span');
    noneName.className = 'pv-wp-name';
    noneName.textContent = '不使用壁纸';
    noneBtn.append(noneCover, noneName);
    root.append(noneCard);
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'pv-wp-tile';
      const button = addButton(card, '', async () => {
        await save({ bgWallpaperEnabled:true });
        await galleryAction({ action:'select', id:item.id });
      });
      button.className = 'wallpaper-choice';
      button.dataset.wallpaper = item.id;
      button.title = item.name;
      const cover = document.createElement('span');
      cover.className = 'wallpaper-cover';
      addCover(cover,item,item.kind === 'video' ? '视频' : item.kind === 'scene' ? '场景' : '图片');
      const name = document.createElement('span');
      name.className = 'pv-wp-name';
      name.textContent = item.name;
      button.append(cover, name);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.className = 'pv-wp-del';
      remove.title = '移除';
      remove.setAttribute('aria-label', '移除 ' + item.name);
      remove.onclick = () => confirmWallpaperRemoval(item);
      card.append(remove);
      root.append(card);
    }
    refreshInputs();
  }
  const removalDialog = byId('wallpaper-remove');
  const removeButton = byId('wallpaper-remove-confirm');
  const cancelRemoval = byId('wallpaper-remove-cancel');
  const removeError = byId('wallpaper-remove-error');
  let removingItem;
  function confirmWallpaperRemoval(item) {
    if (removalDialog.open) return;
    removingItem = item;
    byId('wallpaper-remove-name').textContent = '将从壁纸图库移除「' + item.name + '」。';
    removeError.textContent = '';
    removalDialog.showModal();
  }
  cancelRemoval.onclick = () => removalDialog.close();
  removalDialog.addEventListener('cancel', event => {
    if (removeButton.disabled) event.preventDefault();
  });
  removeButton.onclick = () => {
    if (!removingItem || removeButton.disabled || !removalDialog.open) return;
    const { id } = removingItem;
    removeButton.disabled = cancelRemoval.disabled = true;
    removeError.textContent = '';
    action(async () => {
      await galleryAction({ action:'remove', id });
      message = '已移除壁纸';
      removalDialog.close();
      (byId('gallery').querySelector('[data-wallpaper][aria-pressed="true"], [data-wallpaper]') || byId('image')).focus();
    }, error => {
      removeError.textContent = error.message;
    }).finally(() => {
      removeButton.disabled = cancelRemoval.disabled = false;
      if (removalDialog.open) removeButton.focus();
    });
  };

  async function loadGallery() {
    const result = await api('bg-wallpaper', { action:'list' });
    drawGallery(result.items);
  }
  async function save(patch) {
    const result = await api('settings', { patch });
    prefs = result.prefs;
    refreshInputs();
  }
  async function galleryAction(body, route = 'bg-wallpaper') {
    const result = await api(route, body);
    const { items, item, ...next } = result;
    if (Object.hasOwn(next, 'bgWallpaper')) prefs = next;
    if (items) drawGallery(items);
    else refreshInputs();
    return result;
  }
  function drawThemes(result) {
    library = result;
    if (result.prefs) prefs = result.prefs;
    const select = byId('themes');
    selectOptions(select, [['','选择预设'], ...result.themes.map(theme => [theme.id, theme.name])],
      result.selected || select.value || '');
    if (select.selectedIndex < 0) select.selectedIndex = 0;
    refreshThemeActions();
    refreshInputs();
  }
  async function theme(actionName, extra = {}) {
    const result = await api('theme-studio', { action:actionName, id:byId('themes').value, ...extra });
    if (actionName === 'export') {
      const url = URL.createObjectURL(new Blob([JSON.stringify(result,null,2)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'agy-theme.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } else drawThemes(result);
  }
  const themeActions = {
    'save-theme':() => theme('save', { name:byId('theme-name').value }),
    'apply-theme':() => theme('apply'),
    'preview-theme':() => theme(library.preview ? 'cancel-preview' : 'preview'),
    'export-theme':() => theme('export'),
    'reset-theme':() => theme('reset'),
    'delete-theme':() => confirmThemeRemoval(),
  };
  const themeRemovalDialog = byId('theme-remove');
  const themeRemoveButton = byId('theme-remove-confirm');
  const themeCancelRemoval = byId('theme-remove-cancel');
  const themeRemoveError = byId('theme-remove-error');
  let removingThemeId = '';
  function confirmThemeRemoval() {
    const id = byId('themes').value;
    if (!id || themeRemovalDialog.open) return;
    const item = library.themes.find(entry => entry.id === id);
    removingThemeId = id;
    byId('theme-remove-name').textContent = '将删除外观预设「' + (item?.name || '未命名预设') + '」。';
    themeRemoveError.textContent = '';
    themeRemovalDialog.showModal();
  }
  themeCancelRemoval.onclick = () => themeRemovalDialog.close();
  themeRemovalDialog.addEventListener('cancel', event => {
    if (themeRemoveButton.disabled) event.preventDefault();
  });
  themeRemoveButton.onclick = () => {
    if (!removingThemeId || themeRemoveButton.disabled || !themeRemovalDialog.open) return;
    themeRemoveButton.disabled = themeCancelRemoval.disabled = true;
    themeRemoveError.textContent = '';
    action(async () => {
      await theme('delete', { id:removingThemeId });
      message = '已删除预设';
      themeRemovalDialog.close();
      byId('themes').focus();
    }, error => {
      themeRemoveError.textContent = error.message;
    }).finally(() => {
      themeRemoveButton.disabled = themeCancelRemoval.disabled = false;
      if (themeRemovalDialog.open) themeRemoveButton.focus();
    });
  };
  for (const [id, work] of Object.entries(themeActions)) byId(id).onclick = () => action(work);
  function refreshThemeActions() {
    const selected = byId('themes').value;
    byId('apply-theme').disabled = !selected;
    byId('preview-theme').disabled = !selected && !library.preview;
    byId('preview-theme').textContent = library.preview ? '结束预览' : '预览';
    byId('preview-theme').setAttribute('aria-pressed', String(Boolean(library.preview)));
    byId('export-theme').disabled = byId('delete-theme').disabled = !selected;
  }
  byId('themes').onchange = refreshThemeActions;
  refreshThemeActions();
  byId('import').onchange = event => action(async () => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    if (file.size > 65536) throw Error('预设文件超过 64 KiB');
    await theme('import', { name:file.name.replace(/\.json$/i,''), document:JSON.parse(await file.text()) });
  });
  byId('image').onchange = event => action(async () => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    if (file.size > 8 * 1024 * 1024) throw Error('图片超过 8 MiB');
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    await galleryAction({ action:'add', dataUrl, name:file.name });
    await save({ bgWallpaperEnabled:true });
  });
  mountSteamPicker(api, (item, reportError) => action(async () => {
    if (item.hasScene) {
      const result = await galleryAction({ action:'import-scene', token:item.token }, 'steam-wallpapers');
      message = ({ webwallgl:'已导入动态场景', puppet:'已导入动态骨骼场景', clip:'已导入场景内嵌视频', hd:'已导入场景高清静态图',
        preview:'场景素材暂不支持，已导入预览图' })[result.item?.sceneMode] || '已导入场景';
    } else if (item.hasVideo) {
      await galleryAction({ action:'import-video', token:item.token }, 'steam-wallpapers');
    } else {
      const image = await api('steam-wallpapers', { action:'read', token:item.token });
      await galleryAction({ action:'add', name:item.title, dataUrl:image.dataUrl });
    }
    await save({ bgWallpaperEnabled:true });
    if (!item.hasScene) message = '已导入壁纸';
  }, reportError), count => {
    byId('status').textContent = count ? '发现 ' + count + ' 项' : '未找到 Steam 壁纸';
  });
  const comboVisualBase = {
    bgWallpaperEnabled: true,
    bgFitMode: 'cover', bgFocusX: 50, bgFocusY: 50, bgImageZoom: 100,
    bgFlipX: false, bgFlipY: false, bgThemeMode: 'auto',
    bgFilterPreset: 'none', bgColorOptions: false,
    bgBrightness: 100, bgContrast: 100, bgSaturate: 100, bgHue: 0,
    bgVideoMuted: false, bgVideoVolume: 50, bgPlaybackRate: 100,
    bgSceneFps: 60, bgSceneScale: 200, bgScenePost: 'high', bgSceneParticles: 'high', bgSceneAa: 'fxaa',
    aiBubbleEnabled: true,
    bgPalettePairing: 'harmonic', bgPaletteScheme: 'tonalSpot',
    bgPalettePrimary: '#3b82f6', bgPaletteAccent: '#a855f7',
    bubbleUserColor: '', bubbleAiColor: '',
    bubbleUserOpacity: -1, bubbleAiOpacity: -1,
    bubbleUserRadius: -1, bubbleAiRadius: -1,
    bubbleUserTail: false, bubbleAiTail: false,
    bubbleAvatarSize: 48,
    replyCollapseEnabled: true, aiReplyCompactLines: 2,
    composerCustom: false, composerColor: '#293548', composerOpacity: 72, composerRadius: 14, composerMaterial: 'inherit',
  };
  const quickCombos = [
    {
      name: '液态通透',
      desc: '轻液态外框 · 液态玻璃 · 日常主力',
      patch: {
        ...comboVisualBase,
        bgInnerOpacity: 94, bgOuterOpacity: 52, bgInnerBlur: 0, bgOuterBlur: 4, bgOuterGlass: 'liquid',
        bubblePreset: 'wallpaper', bgPalettePairing: 'harmonic', bgPaletteScheme: 'tonalSpot',
        aiBubbleStyle: 'solid', aiBubbleOpacity: 82, glassMode: 'liquid',
      },
    },
    {
      name: '沉浸影院',
      desc: '烟熏柔纱外框 · 层次实色 · 长文护眼',
      patch: {
        ...comboVisualBase,
        bgInnerOpacity: 72, bgOuterOpacity: 46, bgInnerBlur: 1, bgOuterBlur: 0, bgOuterGlass: 'tint',
        bubblePreset: 'wallpaper', bgPalettePairing: 'tiered', bgPaletteScheme: 'tonalSpot',
        aiBubbleStyle: 'solid', aiBubbleOpacity: 88, glassMode: 'frost',
      },
    },
    {
      name: '水晶轻盈',
      desc: '晶透液态外框 · 鲜明半透 · 通透赏图',
      patch: {
        ...comboVisualBase,
        bgInnerOpacity: 96, bgOuterOpacity: 56, bgInnerBlur: 0, bgOuterBlur: 3, bgOuterGlass: 'liquid',
        bubblePreset: 'wallpaper', bgPalettePairing: 'shifted', bgPaletteScheme: 'vibrant',
        aiBubbleStyle: 'translucent', aiBubbleOpacity: 74, glassMode: 'crystal',
      },
    },
    {
      name: '柔雾呼吸',
      desc: '柔焦内框 · 极简半透 · 适配亮图',
      patch: {
        ...comboVisualBase,
        bgInnerOpacity: 78, bgOuterOpacity: 48, bgInnerBlur: 4, bgOuterBlur: 5, bgOuterGlass: 'frost',
        bubblePreset: 'wallpaper', bgPalettePairing: 'harmonic', bgPaletteScheme: 'neutral',
        aiBubbleStyle: 'translucent', aiBubbleOpacity: 74, glassMode: 'acrylic',
      },
    },
    {
      name: '极简留白',
      desc: '无模糊柔纱 · 中性实色 · 克制清爽',
      patch: {
        ...comboVisualBase,
        bgInnerOpacity: 56, bgOuterOpacity: 44, bgInnerBlur: 1, bgOuterBlur: 0, bgOuterGlass: 'tint',
        bubblePreset: 'neutral',
        aiBubbleStyle: 'solid', aiBubbleOpacity: 78, glassMode: 'frost',
      },
    },
  ];
  const comboGrid = byId('combo-grid');
  for (const combo of quickCombos) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pv-launch-btn combo-card';
    const title = document.createElement('span');
    title.className = 'combo-title';
    title.textContent = combo.name;
    const desc = document.createElement('span');
    desc.className = 'combo-desc';
    desc.textContent = combo.desc;
    btn.append(title, desc);
    btn.onclick = () => action(async () => {
      const wantRandom = Boolean(byId('combo-random-wp')?.checked);
      const wantRandomAvatar = Boolean(byId('combo-random-avatar')?.checked);
      const extras = [];
      let pickedWp = null;
      if (wantRandom && gallery.length > 0) {
        const steamPool = gallery.filter(item => item.kind === 'scene' || item.kind === 'video');
        const pool = steamPool.length ? steamPool : gallery;
        const candidates = pool.length >= 2 ? pool.filter(item => item.id !== prefs.bgWallpaper) : pool;
        pickedWp = candidates[Math.floor(Math.random() * candidates.length)];
        await save({ ...combo.patch, bgWallpaperEnabled: true });
        await galleryAction({ action: 'select', id: pickedWp.id });
        extras.push('壁纸「' + pickedWp.name + '」');
      } else {
        await save(combo.patch);
      }
      if (wantRandomAvatar && avatarPairs.length > 0) {
        const avCandidates = avatarPairs.length >= 2 ? avatarPairs.filter(p => p.id !== activePairId) : avatarPairs;
        const pickedPair = avCandidates[Math.floor(Math.random() * avCandidates.length)];
        await applyAvatarPairWithNicknames(pickedPair);
        extras.push('预设头像「' + pickedPair.label + '」');
      }
      message = extras.length ? '已套用「' + combo.name + '」并切换' + extras.join('、') : '已套用「' + combo.name + '」';
    });
    comboGrid.append(btn);
  }
  for (const [key, label, user, ai] of [
    ['neutral','中性底色','#8795a9','#8795a9'],
    ['wallpaper','壁纸取色','#a855f7','#38bdf8'],
    ['custom','自选调色','#3b82f6','#a855f7'],
  ]) {
    const button = addButton(byId('schemes'), label, () => {
      const patch = { bubblePreset:key, aiBubbleEnabled:true, bubbleUserColor:'', bubbleAiColor:'' };
      if (key === 'custom') patch.bgPalettePrimary = (byId('pref-bubbleSeedColor').value || '#3b82f6').toLowerCase();
      return save(patch);
    });
    button.classList.add('bubble-preset-chip');
    button.dataset.scheme = key;
    const dots = document.createElement('span');
    dots.className = 'bubble-dots';
    dots.setAttribute('aria-hidden','true');
    for (const color of [user, ai]) {
      const dot = document.createElement('i');
      dot.style.backgroundColor = color;
      dots.append(dot);
    }
    button.prepend(dots);
  }
  const seedInput = byId('pref-bubbleSeedColor');
  const seedHexLabel = byId('pref-bubbleSeedHex');
  seedInput.addEventListener('input', () => {
    seedHexLabel.textContent = seedInput.value.toLowerCase();
    const customDot = byId('schemes').querySelector('[data-scheme="custom"] .bubble-dots i');
    if (customDot) customDot.style.backgroundColor = seedInput.value;
  });
  seedInput.addEventListener('change', () => action(() => save({
    bubblePreset: 'custom',
    bgPalettePrimary: seedInput.value.toLowerCase(),
    aiBubbleEnabled: true,
    bubbleUserColor: '',
    bubbleAiColor: '',
  })));
  let avatarUrls = { user: '', ai: '' };
  let activePairId = '';
  let avatarPairs = [];
  const avatarControls = new Map();
  let mgrEditingId = '';
  let mgrDraftUser = '';
  let mgrDraftAi = '';
  let mgrDeleteConfirmId = '';
  let mgrDeleteTimer = 0;

  function syncAvatarResponse(res) {
    avatarUrls = { user: res.user || '', ai: res.ai || '' };
    activePairId = res.activePairId || '';
    if (Array.isArray(res.pairs)) avatarPairs = res.pairs;
  }

  function makeAvatarImg(src, cls, alt = '') {
    const img = document.createElement('img');
    img.className = cls;
    img.src = src;
    img.alt = alt;
    return img;
  }

  async function applyAvatarPairWithNicknames(pair) {
    const presetUserNames = new Set(avatarPairs.map(p => p.userName).filter(Boolean));
    const presetAiNames = new Set(avatarPairs.map(p => p.aiName).filter(Boolean));
    const res = await api('avatar', { action:'apply-pair', id:pair.id });
    syncAvatarResponse(res);
    const nickPatch = {};
    const curUser = (prefs.bubbleUserAvatar || '').trim();
    const curAi = (prefs.bubbleAiAvatar || '').trim();
    if (pair.userName && (!curUser || presetUserNames.has(curUser))) nickPatch.bubbleUserAvatar = pair.userName;
    if (pair.aiName && (!curAi || presetAiNames.has(curAi))) nickPatch.bubbleAiAvatar = pair.aiName;
    if (Object.keys(nickPatch).length) await save(nickPatch);
    refreshAvatars();
  }

  function renderAvatarPairs() {
    const grid = byId('avatar-pair-grid');
    if (grid) {
      grid.replaceChildren();
      for (const pair of avatarPairs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'avatar-pair-btn';
        btn.dataset.avatarPairId = pair.id;
        btn.title = pair.label;
        btn.setAttribute('aria-label', '成对预设头像：' + pair.label);
        btn.setAttribute('aria-pressed', String(activePairId === pair.id));
        const thumbs = document.createElement('span');
        thumbs.className = 'avatar-pair-thumbs';
        thumbs.setAttribute('aria-hidden', 'true');
        thumbs.append(
          makeAvatarImg(pair.userDataUrl, 'avatar-pair-thumb'),
          makeAvatarImg(pair.aiDataUrl, 'avatar-pair-thumb'),
        );
        const name = document.createElement('span');
        name.className = 'avatar-pair-name';
        name.textContent = pair.label;
        btn.append(thumbs, name);
        btn.onclick = () => action(async () => {
          await applyAvatarPairWithNicknames(pair);
          message = '已切换预设「' + pair.label + '」';
        });
        grid.append(btn);
      }
    }
    renderAvatarManagerList();
  }

  function clearMgrDeleteConfirm() {
    if (mgrDeleteTimer) { clearTimeout(mgrDeleteTimer); mgrDeleteTimer = 0; }
    mgrDeleteConfirmId = '';
  }

  function resetMgrForm() {
    mgrEditingId = '';
    mgrDraftUser = '';
    mgrDraftAi = '';
    byId('avatar-mgr-label').value = '';
    byId('avatar-mgr-user-name').value = '';
    byId('avatar-mgr-ai-name').value = '';
    byId('avatar-mgr-error').textContent = '';
    byId('avatar-mgr-save').textContent = '添加到预设';
    byId('avatar-mgr-cancel-edit').hidden = true;
    syncMgrSlotPreview('user', '');
    syncMgrSlotPreview('ai', '');
  }

  function syncMgrSlotPreview(role, src) {
    const img = byId('avatar-mgr-preview-' + role);
    const empty = byId('avatar-mgr-empty-' + role);
    if (!img || !empty) return;
    img.src = src || '';
    img.hidden = !src;
    empty.hidden = Boolean(src);
  }

  function renderAvatarManagerList() {
    const list = byId('avatar-mgr-list');
    if (!list) return;
    list.replaceChildren();
    if (!avatarPairs.length) {
      const tip = document.createElement('p');
      tip.className = 'note avatar-mgr-empty';
      tip.textContent = '暂无预设，在上方填写名称并分别为我方和 AI 选择裁切头像后添加。';
      list.append(tip);
      return;
    }
    avatarPairs.forEach((pair, index) => {
      const row = document.createElement('div');
      row.className = 'avatar-mgr-row';
      row.dataset.mgrPairId = pair.id;
      const thumbs = document.createElement('span');
      thumbs.className = 'avatar-mgr-row-thumbs';
      thumbs.append(
        makeAvatarImg(pair.userDataUrl, 'avatar-mgr-row-thumb'),
        makeAvatarImg(pair.aiDataUrl, 'avatar-mgr-row-thumb'),
      );
      const info = document.createElement('span');
      info.className = 'avatar-mgr-row-info';
      const name = document.createElement('span');
      name.className = 'avatar-mgr-row-name';
      name.textContent = pair.label;
      name.title = pair.label;
      info.append(name);
      const nickParts = [];
      if (pair.userName) nickParts.push('我方: ' + pair.userName);
      if (pair.aiName) nickParts.push('AI: ' + pair.aiName);
      if (nickParts.length) {
        const meta = document.createElement('span');
        meta.className = 'avatar-mgr-row-meta';
        meta.textContent = nickParts.join(' · ');
        info.append(meta);
      }
      const ops = document.createElement('span');
      ops.className = 'avatar-mgr-row-ops';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'pv-launch-btn quiet avatar-mgr-op';
      upBtn.textContent = '↑';
      upBtn.title = '上移';
      upBtn.setAttribute('aria-label', '上移 ' + pair.label);
      upBtn.disabled = index === 0;
      upBtn.onclick = () => action(async () => {
        clearMgrDeleteConfirm();
        const res = await api('avatar', { action:'move-pair', id:pair.id, direction:'up' });
        syncAvatarResponse(res);
        refreshAvatars();
        message = '已调整顺序';
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'pv-launch-btn quiet avatar-mgr-op';
      downBtn.textContent = '↓';
      downBtn.title = '下移';
      downBtn.setAttribute('aria-label', '下移 ' + pair.label);
      downBtn.disabled = index === avatarPairs.length - 1;
      downBtn.onclick = () => action(async () => {
        clearMgrDeleteConfirm();
        const res = await api('avatar', { action:'move-pair', id:pair.id, direction:'down' });
        syncAvatarResponse(res);
        refreshAvatars();
        message = '已调整顺序';
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'pv-launch-btn quiet avatar-mgr-op';
      editBtn.textContent = '编辑';
      editBtn.onclick = () => {
        clearMgrDeleteConfirm();
        mgrEditingId = pair.id;
        mgrDraftUser = '';
        mgrDraftAi = '';
        byId('avatar-mgr-label').value = pair.label;
        byId('avatar-mgr-user-name').value = pair.userName || '';
        byId('avatar-mgr-ai-name').value = pair.aiName || '';
        byId('avatar-mgr-error').textContent = '';
        byId('avatar-mgr-save').textContent = '保存修改';
        byId('avatar-mgr-cancel-edit').hidden = false;
        syncMgrSlotPreview('user', pair.userDataUrl);
        syncMgrSlotPreview('ai', pair.aiDataUrl);
        byId('avatar-mgr-label').focus();
      };

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pv-launch-btn quiet danger avatar-mgr-op';
      const confirming = mgrDeleteConfirmId === pair.id;
      delBtn.textContent = confirming ? '确认?' : '删除';
      delBtn.dataset.confirming = String(confirming);
      delBtn.onclick = () => {
        if (mgrDeleteConfirmId !== pair.id) {
          clearMgrDeleteConfirm();
          for (const other of list.querySelectorAll('button[data-confirming="true"]')) {
            other.dataset.confirming = 'false';
            other.textContent = '删除';
          }
          mgrDeleteConfirmId = pair.id;
          delBtn.dataset.confirming = 'true';
          delBtn.textContent = '确认?';
          mgrDeleteTimer = setTimeout(() => {
            if (mgrDeleteConfirmId === pair.id) {
              clearMgrDeleteConfirm();
              if (delBtn.isConnected) {
                delBtn.dataset.confirming = 'false';
                delBtn.textContent = '删除';
              }
            }
          }, 3000);
          return;
        }
        clearMgrDeleteConfirm();
        action(async () => {
          const res = await api('avatar', { action:'delete-pair', id:pair.id });
          syncAvatarResponse(res);
          if (mgrEditingId === pair.id) resetMgrForm();
          refreshAvatars();
          message = '已删除预设';
        }, err => { byId('avatar-mgr-error').textContent = err.message; });
      };
      delBtn.addEventListener('blur', () => {
        if (mgrDeleteConfirmId === pair.id) {
          setTimeout(() => {
            if (mgrDeleteConfirmId === pair.id && document.activeElement !== delBtn) {
              clearMgrDeleteConfirm();
              if (delBtn.isConnected) {
                delBtn.dataset.confirming = 'false';
                delBtn.textContent = '删除';
              }
            }
          }, 120);
        }
      });

      ops.append(upBtn, downBtn, editBtn, delBtn);
      row.append(thumbs, info, ops);
      list.append(row);
    });
  }

  function refreshAvatars() {
    for (const [role, ctrl] of avatarControls) {
      const url = avatarUrls[role] || '';
      ctrl.preview.src = url || '';
      ctrl.preview.hidden = !url;
      ctrl.empty.hidden = Boolean(url);
      ctrl.clear.disabled = !url;
    }
    renderAvatarPairs();
  }

  const cropDialog = byId('avatar-crop');
  const cropCanvas = byId('avatar-crop-canvas');
  const cropMini = byId('avatar-crop-mini');
  const cropZoom = byId('avatar-crop-zoom');
  const cropZoomOut = byId('avatar-crop-zoom-out');
  const cropTitle = byId('avatar-crop-title');
  const cropReset = byId('avatar-crop-reset');
  const cropCancel = byId('avatar-crop-cancel');
  const cropConfirm = byId('avatar-crop-confirm');
  let cropSession = null;

  function renderCropFrame() {
    if (!cropSession) return;
    const { bitmap, coverScale, zoom, offsetX, offsetY } = cropSession;
    const size = cropCanvas.width;
    const scale = coverScale * (zoom / 100);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    const maxPanX = Math.max(size * 0.45, Math.abs(w - size) / 2 + size * 0.25);
    const maxPanY = Math.max(size * 0.45, Math.abs(h - size) / 2 + size * 0.25);
    cropSession.offsetX = Math.max(-maxPanX, Math.min(maxPanX, offsetX));
    cropSession.offsetY = Math.max(-maxPanY, Math.min(maxPanY, offsetY));
    const dx = (size - w) / 2 + cropSession.offsetX;
    const dy = (size - h) / 2 + cropSession.offsetY;

    const ctx = cropCanvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    const cell = 10;
    const isLight = document.documentElement.dataset.sideScheme === 'light';
    const c1 = isLight ? '#e8e8ee' : '#25252e';
    const c2 = isLight ? '#f7f7fb' : '#31313d';
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? c1 : c2;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.drawImage(bitmap, dx, dy, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fill('evenodd');
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    const miniSize = cropMini.width;
    const mRatio = miniSize / size;
    const mCtx = cropMini.getContext('2d');
    mCtx.clearRect(0, 0, miniSize, miniSize);
    mCtx.save();
    mCtx.beginPath();
    mCtx.arc(miniSize / 2, miniSize / 2, miniSize / 2, 0, Math.PI * 2);
    mCtx.clip();
    mCtx.fillStyle = isLight ? 'rgba(135,149,169,0.22)' : 'rgba(135,149,169,0.25)';
    mCtx.fillRect(0, 0, miniSize, miniSize);
    mCtx.drawImage(bitmap, dx * mRatio, dy * mRatio, w * mRatio, h * mRatio);
    mCtx.restore();

    cropZoom.value = String(zoom);
    const fill = (zoom - Number(cropZoom.min)) / (Number(cropZoom.max) - Number(cropZoom.min));
    cropZoom.style.setProperty('--agy-sidebar-range-fill', (fill * 100) + '%');
    cropZoom.setAttribute('aria-valuetext', zoom + '%');
    cropZoomOut.value = zoom + '%';
  }

  function finishCrop(result) {
    if (!cropSession) return;
    const { bitmap, resolve } = cropSession;
    cropSession = null;
    if (cropDialog.open) cropDialog.close();
    try { bitmap.close(); } catch {}
    resolve(result);
  }

  let cropDrag = null;
  cropCanvas.addEventListener('pointerdown', e => {
    if (!cropSession || e.button !== 0) return;
    cropDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: cropSession.offsetX, startY: cropSession.offsetY };
    cropCanvas.setPointerCapture(e.pointerId);
  });
  cropCanvas.addEventListener('pointermove', e => {
    if (!cropSession || !cropDrag || e.pointerId !== cropDrag.id) return;
    const rect = cropCanvas.getBoundingClientRect();
    const scaleX = rect.width ? cropCanvas.width / rect.width : 1;
    const scaleY = rect.height ? cropCanvas.height / rect.height : 1;
    cropSession.offsetX = cropDrag.startX + (e.clientX - cropDrag.x) * scaleX;
    cropSession.offsetY = cropDrag.startY + (e.clientY - cropDrag.y) * scaleY;
    renderCropFrame();
  });
  const endCropDrag = e => {
    if (cropDrag && e.pointerId === cropDrag.id) cropDrag = null;
  };
  cropCanvas.addEventListener('pointerup', endCropDrag);
  cropCanvas.addEventListener('pointercancel', endCropDrag);
  cropCanvas.addEventListener('wheel', e => {
    if (!cropSession) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 5 : -5;
    cropSession.zoom = Math.max(40, Math.min(300, cropSession.zoom + delta));
    renderCropFrame();
  }, { passive: false });
  cropZoom.addEventListener('input', () => {
    if (!cropSession) return;
    cropSession.zoom = Math.max(40, Math.min(300, Number(cropZoom.value)));
    renderCropFrame();
  });
  cropReset.onclick = () => {
    if (!cropSession) return;
    cropSession.zoom = 100;
    cropSession.offsetX = 0;
    cropSession.offsetY = 0;
    renderCropFrame();
  };
  cropCancel.onclick = () => finishCrop(null);
  cropDialog.addEventListener('cancel', e => {
    e.preventDefault();
    finishCrop(null);
  });
  cropConfirm.onclick = () => {
    if (!cropSession) return;
    const { bitmap, coverScale, zoom, offsetX, offsetY } = cropSession;
    const stageSize = cropCanvas.width;
    const outSize = 160;
    const scale = coverScale * (zoom / 100);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    const dx = (stageSize - w) / 2 + offsetX;
    const dy = (stageSize - h) / 2 + offsetY;
    const ratio = outSize / stageSize;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outCanvas.height = outSize;
    const outCtx = outCanvas.getContext('2d');
    outCtx.clearRect(0, 0, outSize, outSize);
    outCtx.drawImage(bitmap, dx * ratio, dy * ratio, w * ratio, h * ratio);
    let dataUrl = outCanvas.toDataURL('image/webp', 0.88);
    if (!dataUrl.startsWith('data:image/webp')) dataUrl = outCanvas.toDataURL('image/png');
    finishCrop(dataUrl);
  };

  async function openAvatarCropper(file, title = '调整头像大小与位置') {
    if (file.size > 8 * 1024 * 1024) throw Error('头像图片超过 8 MiB');
    const bitmap = await createImageBitmap(file);
    if (cropSession) finishCrop(null);
    return new Promise(resolve => {
      const stageSize = cropCanvas.width;
      const coverScale = Math.max(stageSize / bitmap.width, stageSize / bitmap.height);
      cropTitle.textContent = title;
      cropSession = { bitmap, coverScale, zoom: 100, offsetX: 0, offsetY: 0, resolve };
      renderCropFrame();
      cropDialog.showModal();
      cropConfirm.focus();
    });
  }

  function addAvatarUploader(parent, role, labelText = '头像图片') {
    const r = document.createElement('div');
    r.className = 'setting-row avatar-upload-row';
    const label = document.createElement('span');
    label.className = 'avatar-upload-label';
    label.textContent = labelText;
    const controls = document.createElement('div');
    controls.className = 'avatar-upload-controls';
    const thumb = document.createElement('span');
    thumb.className = 'avatar-mini';
    const empty = document.createElement('span');
    empty.textContent = '无';
    const preview = document.createElement('img');
    preview.alt = '';
    preview.hidden = true;
    thumb.append(empty, preview);
    const pick = document.createElement('label');
    pick.className = 'pv-launch-btn file avatar-btn';
    pick.textContent = '上传';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'avatar-file-' + role;
    fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
    fileInput.setAttribute('aria-label', (role === 'user' ? '我方' : 'AI') + '头像图片');
    fileInput.onchange = async event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      try {
        const dataUrl = await openAvatarCropper(file, (role === 'user' ? '我方' : 'AI') + '头像裁切');
        if (!dataUrl) return;
        await action(async () => {
          const res = await api('avatar', { action:'set', role, dataUrl });
          syncAvatarResponse(res);
          refreshAvatars();
          message = '已更新头像';
        });
      } catch (err) {
        byId('status').textContent = err.message || '图片读取失败';
      }
    };
    pick.append(fileInput);
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'pv-launch-btn quiet avatar-btn';
    clear.id = 'avatar-clear-' + role;
    clear.textContent = '清除';
    clear.disabled = true;
    clear.onclick = () => action(async () => {
      const res = await api('avatar', { action:'remove', role });
      syncAvatarResponse(res);
      refreshAvatars();
      message = '已清除头像图片';
    });
    controls.append(thumb, pick, clear);
    r.append(label, controls);
    parent.prepend(r);
    avatarControls.set(role, { preview, empty, clear });
  }

  const mgrDialog = byId('avatar-preset-manager');
  const presetsTitle = byId('avatar-presets-title');
  if (presetsTitle) {
    presetsTitle.addEventListener('dblclick', () => {
      clearMgrDeleteConfirm();
      resetMgrForm();
      renderAvatarManagerList();
      mgrDialog.showModal();
    });
  }
  byId('avatar-mgr-close').onclick = () => {
    clearMgrDeleteConfirm();
    mgrDialog.close();
  };
  mgrDialog.addEventListener('cancel', () => {
    clearMgrDeleteConfirm();
  });
  byId('avatar-mgr-cancel-edit').onclick = () => resetMgrForm();
  for (const role of ['user', 'ai']) {
    byId('avatar-mgr-file-' + role).onchange = async event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      byId('avatar-mgr-error').textContent = '';
      try {
        const dataUrl = await openAvatarCropper(file, (role === 'user' ? '我方' : 'AI') + '预设头像裁切');
        if (!dataUrl) return;
        if (role === 'user') mgrDraftUser = dataUrl;
        else mgrDraftAi = dataUrl;
        syncMgrSlotPreview(role, dataUrl);
      } catch (err) {
        byId('avatar-mgr-error').textContent = err.message || '图片读取失败';
      }
    };
  }
  byId('avatar-mgr-save').onclick = () => {
    const label = byId('avatar-mgr-label').value.trim();
    const errEl = byId('avatar-mgr-error');
    errEl.textContent = '';
    if (!label) { errEl.textContent = '请填写预设名称'; return; }
    if (!mgrEditingId && (!mgrDraftUser || !mgrDraftAi)) {
      errEl.textContent = '请分别选择并裁切我方和 AI 头像';
      return;
    }
    const payload = {
      action:'save-pair',
      label,
      userName: byId('avatar-mgr-user-name').value.trim(),
      aiName: byId('avatar-mgr-ai-name').value.trim(),
    };
    if (mgrEditingId) payload.id = mgrEditingId;
    if (mgrDraftUser) payload.userDataUrl = mgrDraftUser;
    if (mgrDraftAi) payload.aiDataUrl = mgrDraftAi;
    const isEdit = Boolean(mgrEditingId);
    action(async () => {
      const res = await api('avatar', payload);
      syncAvatarResponse(res);
      resetMgrForm();
      refreshAvatars();
      message = isEdit ? '已保存预设修改' : '已添加成对预设';
    }, err => { errEl.textContent = err.message; });
  };

  const groups = {
    position: { bgWallpaperEnabled:'启用壁纸', bgFitMode:'对齐与平铺', bgFocusX:'水平对齐', bgFocusY:'垂直对齐', bgImageZoom:'缩放',
      bgFlipX:'水平翻转', bgFlipY:'垂直翻转' },
    blending: {
      bgInnerOpacity:'聊天区不透明度', bgOuterOpacity:'外围不透明度',
      bgInnerBlur:'内框模糊', bgOuterBlur:'外框模糊', bgOuterGlass:'外框玻璃材质',
    },
    grading: { bgFilterPreset:'滤镜', bgBrightness:'亮度', bgContrast:'对比度', bgSaturate:'饱和度', bgHue:'色相' },
    playback: {
      bgVideoMuted:'壁纸静音', bgVideoVolume:'音量', bgPlaybackRate:'播放速度',
      bgSceneFps:'场景帧率', bgSceneScale:'场景画质',
      bgScenePost:'场景光效/水波', bgSceneParticles:'场景粒子', bgSceneAa:'场景抗锯齿',
    },
    scenes: { scenesEnabled:'启用轮换', sceneMode:'切换依据', sceneInterval:'每张停留', sceneDay:'白天壁纸', sceneNight:'夜间壁纸',
      sceneSaver:'省电壁纸', scenePower:'立即使用省电壁纸' },
    bubbles: { aiBubbleEnabled:'启用双气泡', bgPalettePairing:'双色配法', bgPaletteScheme:'配色风格',
      aiBubbleStyle:'气泡材质', aiBubbleOpacity:'气泡不透明度',
      replyCollapseEnabled:'允许收起回复', aiReplyCompactLines:'缩略行数' },
    'avatar-size-fields': { bubbleAvatarSize:'头像大小' },
    'avatar-user-fields': { bubbleUserAvatar:'我方昵称' },
    'avatar-ai-fields': { bubbleAiAvatar:'AI 昵称' },
    metadata: { bubbleShowModel:'显示模型', bubbleShowTime:'显示时间', bubbleShowDuration:'显示耗时',
      bubbleShowTokens:'显示输出 Token', bubbleShowSpeed:'显示输出速度' },
    capsule: { glassMode:'玻璃材质' },
    ambient: { ambientMode:'效果', ambientDensity:'粒子数', ambientSpeed:'速度', ambientFps:'帧率上限' },
  };
  for (const [group, rows] of Object.entries(groups)) {
    for (const [key,label] of Object.entries(rows)) row(byId(group),key,label);
  }
  const bubblesBox = byId('bubbles');
  const insertBeforeRow = fields.get('replyCollapseEnabled')?.row;
  if (bubblesBox) {
    const rRow = document.createElement('div');
    rRow.className = 'setting-row pv-launch-srow';
    const rLabel = document.createElement('label');
    rLabel.textContent = '气泡圆角';
    rLabel.htmlFor = 'pref-bubbleGlobalRadius';
    const rInput = document.createElement('input');
    rInput.type = 'range';
    rInput.id = 'pref-bubbleGlobalRadius';
    rInput.min = '-1';
    rInput.max = '32';
    rInput.step = '1';
    rInput.title = '滑到最左侧恢复默认圆角';
    const rOut = document.createElement('output');
    rOut.id = 'pref-bubbleGlobalRadius-out';
    rOut.htmlFor = rInput.id;
    const syncRadiusOut = () => {
      const val = Number(rInput.value);
      const text = val === -1 ? '默认' : val + 'px';
      const fill = (val - Number(rInput.min)) / (Number(rInput.max) - Number(rInput.min));
      rInput.style.setProperty('--agy-sidebar-range-fill', (fill * 100) + '%');
      rInput.setAttribute('aria-valuetext', text);
      rOut.value = text;
    };
    rInput.addEventListener('input', syncRadiusOut);
    rInput.addEventListener('change', () => {
      const value = Number(rInput.value);
      const draft = { value };
      pendingRanges.set('bubbleGlobalRadius', draft);
      action(async () => {
        try {
          await save({ bubbleUserRadius: value, bubbleAiRadius: value });
        } finally {
          if (pendingRanges.get('bubbleGlobalRadius') === draft) {
            pendingRanges.delete('bubbleGlobalRadius');
            refreshInputs();
          }
        }
      });
    });
    rRow.append(rLabel, rInput, rOut);

    const tRow = document.createElement('div');
    tRow.className = 'setting-row setting-check';
    const tLabel = document.createElement('label');
    tLabel.textContent = '气泡尾巴';
    tLabel.htmlFor = 'pref-bubbleGlobalTail';
    const tInput = document.createElement('input');
    tInput.type = 'checkbox';
    tInput.id = 'pref-bubbleGlobalTail';
    tInput.setAttribute('role', 'switch');
    tInput.addEventListener('change', () => {
      const checked = tInput.checked;
      action(() => save({ bubbleUserTail: checked, bubbleAiTail: checked }));
    });
    tRow.append(tLabel, tInput);

    if (insertBeforeRow) {
      bubblesBox.insertBefore(rRow, insertBeforeRow);
      bubblesBox.insertBefore(tRow, insertBeforeRow);
    } else {
      bubblesBox.append(rRow, tRow);
    }
  }
  addAvatarUploader(byId('avatar-user-fields'), 'user', '我方头像');
  addAvatarUploader(byId('avatar-ai-fields'), 'ai', 'AI 头像');
  const sideThemeHelp = byId('sidebar-theme-help');
  if (sideThemeHelp) {
    sideThemeHelp.addEventListener('mouseenter', () => showHelp(sideThemeHelp, helpHints.sidebarThemeColor));
    sideThemeHelp.addEventListener('mouseleave', hideHelp);
  }
  const sideFinishHelp = byId('sidebar-finish-help');
  if (sideFinishHelp) {
    sideFinishHelp.addEventListener('mouseenter', () => showHelp(sideFinishHelp, helpHints.sidebarCardFinish));
    sideFinishHelp.addEventListener('mouseleave', hideHelp);
  }
  const quickSideFinish = byId('quick-sidebar-finish');
  if (quickSideFinish) {
    quickSideFinish.onchange = () => {
      const value = quickSideFinish.value;
      document.documentElement.dataset.sidebarFinish = value;
      action(() => save({ sidebarCardFinish: value }));
    };
  }
  const sideCapHelp = byId('sidebar-cap-help');
  if (sideCapHelp) {
    sideCapHelp.addEventListener('mouseenter', () => showHelp(sideCapHelp, helpHints.sidebarWallpaperCap));
    sideCapHelp.addEventListener('mouseleave', hideHelp);
  }
  const scenePropsHelp = byId('scene-properties-help');
  if (scenePropsHelp) {
    scenePropsHelp.addEventListener('mouseenter', () => showHelp(scenePropsHelp, helpHints.sceneProperties));
    scenePropsHelp.addEventListener('mouseleave', hideHelp);
    scenePropsHelp.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
    });
  }
  for (const btn of document.querySelectorAll('[data-sidebar-theme-pick]')) {
    btn.onclick = () => {
      const id = btn.dataset.sidebarThemePick;
      document.documentElement.dataset.sidebarTheme = id;
      action(() => save({ sidebarThemeColor: id }));
    };
  }
  const quickWp = byId('quick-wp-enabled');
  if (quickWp) quickWp.onchange = () => action(() => save({ bgWallpaperEnabled: quickWp.checked }));
  const quickMute = byId('quick-mute');
  if (quickMute) quickMute.onclick = () => action(() => save({ bgVideoMuted: !prefs.bgVideoMuted }));
  const bindQuickRange = (id, outId, key, buildPatch, onInput) => {
    const input = byId(id);
    const out = byId(outId);
    if (!input || !out) return;
    input.addEventListener('input', () => {
      const value = Number(input.value);
      rangeDisplay(input, out, key, value);
      onInput?.(value);
    });
    input.addEventListener('change', () => {
      const value = Number(input.value);
      const draft = { value };
      pendingRanges.set(key, draft);
      action(async () => {
        try {
          await save(buildPatch ? buildPatch(value) : { [key]: value });
        } finally {
          if (pendingRanges.get(key) === draft) {
            pendingRanges.delete(key);
            refreshInputs();
          }
        }
      });
    });
  };
  bindQuickRange('quick-sidebar-cap', 'quick-sidebar-cap-out', 'sidebarWallpaperCap');
  bindQuickRange('quick-volume', 'quick-volume-out', 'bgVideoVolume', value => (value > 0 && prefs.bgVideoMuted ? { bgVideoVolume: value, bgVideoMuted: false } : { bgVideoVolume: value }));
  bindQuickRange('quick-inner-opacity', 'quick-inner-opacity-out', 'bgInnerOpacity');
  byId('reset-grading').onclick = () => action(() => save({ bgFilterPreset:'none', bgColorOptions:false, bgBrightness:100, bgContrast:100, bgSaturate:100, bgHue:0 }));
  byId('resume-scenes').onclick = () => action(() => save({ sceneManual:false }));
  byId('wallpaper-tip-close').onclick = () => {
    byId('wallpaper-tip').hidden = true;
    action(async () => {
      await api('settings', { dismissTip:'session' });
      message = '本次已关闭提示';
    });
  };
  byId('wallpaper-tip-forever').onclick = () => {
    byId('wallpaper-tip').hidden = true;
    action(async () => {
      await api('settings', { dismissTip:'forever' });
      message = '已设为不再提示';
    });
  };
  byId('playlist').onchange = event => {
    const check = event.target;
    if (!(check instanceof HTMLInputElement) || check.type !== 'checkbox') return;
    const id = check.value;
    const pending = { checked:check.checked };
    pendingPlaylist.set(id,pending);
    action(async () => {
      try {
        const selected = new Set(prefs.scenePlaylist);
        if (pending.checked) selected.add(id);
        else selected.delete(id);
        await save({ scenePlaylist:[...selected] });
      } finally {
        if (pendingPlaylist.get(id) === pending) pendingPlaylist.delete(id);
        refreshPlaylist();
      }
    });
  };
  const updateModal = byId('update-modal');
  const checkUpdateBtn = byId('check-update-btn');
  const updateApplyBtn = byId('update-apply');
  const updateCloseBtn = byId('update-close');
  const updateReleaseLink = byId('update-release-link');
  const updateCopyLinkBtn = byId('update-copy-link');
  const updateNotesEl = byId('update-notes');
  const updateProgressEl = byId('update-progress');
  const updateErrorEl = byId('update-error');
  let pendingUpdateTag = '';
  let pendingReleaseUrl = 'https://github.com/ccy-p/agy-theme/releases';
  let updateInProgress = false;
  function isSafeReleaseUrl(raw) {
    try {
      const u = new URL(String(raw || ''));
      return u.protocol === 'https:' && u.port === '' && !u.username && !u.password &&
        u.hostname.toLowerCase() === 'github.com' &&
        u.pathname.toLowerCase().startsWith('/ccy-p/agy-theme/');
    } catch {
      return false;
    }
  }
  function renderSafeReleaseNotes(rawNotes) {
    const text = String(rawNotes || '').trim();
    updateNotesEl.replaceChildren();
    if (!text) {
      const p = document.createElement('p');
      p.className = 'update-note-line';
      p.textContent = '此版本未填写更新说明。';
      updateNotesEl.append(p);
      return;
    }
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^#{1,4}\s+/.test(line)) {
        const h = document.createElement('h3');
        h.className = 'update-note-heading';
        h.textContent = line.replace(/^#{1,4}\s+/, '');
        updateNotesEl.append(h);
      } else if (/^[-*]\s+/.test(line)) {
        const p = document.createElement('p');
        p.className = 'update-note-bullet';
        p.textContent = '• ' + line.replace(/^[-*]\s+/, '');
        updateNotesEl.append(p);
      } else {
        const p = document.createElement('p');
        p.className = 'update-note-line';
        p.textContent = line;
        updateNotesEl.append(p);
      }
    }
  }
  function resetUpdateModalButtons() {
    updateInProgress = false;
    updateApplyBtn.disabled = false;
    updateApplyBtn.hidden = false;
    updateApplyBtn.textContent = '一键更新';
    updateCloseBtn.disabled = false;
    updateCloseBtn.textContent = '稍后';
    updateProgressEl.hidden = true;
    updateProgressEl.textContent = '';
    updateErrorEl.textContent = '';
  }
  if (checkUpdateBtn) {
    checkUpdateBtn.onclick = async () => {
      if (updateInProgress) return;
      checkUpdateBtn.disabled = true;
      checkUpdateBtn.textContent = '检查中…';
      byId('status').textContent = '正在检查更新…';
      try {
        const res = await api('update', { action:'check' });
        const curVer = String(res.currentVersion || pluginVersion || '').replace(/^v/i, '');
        if (curVer) byId('plugin-version').textContent = 'v' + curVer;
        if (res.hasUpdate) {
          pendingUpdateTag = String(res.tagName || '');
          resetUpdateModalButtons();
          byId('update-modal-title').textContent = '发现新版本：' + (res.title || ('v' + res.latestVersion));
          byId('update-ver-diff').textContent = 'v' + curVer + ' → v' + res.latestVersion;
          const dateText = res.publishedAt ? String(res.publishedAt).slice(0, 10) : '';
          byId('update-date').textContent = dateText ? '发布于 ' + dateText : '';
          byId('update-date').hidden = !dateText;
          renderSafeReleaseNotes(res.notes);
          const safeUrl = isSafeReleaseUrl(res.htmlUrl)
            ? res.htmlUrl : 'https://github.com/ccy-p/agy-theme/releases';
          pendingReleaseUrl = safeUrl;
          updateReleaseLink.href = safeUrl;
          updateModal.showModal();
          byId('status').textContent = '发现新版本 v' + res.latestVersion;
        } else {
          byId('status').textContent = '已是最新版 (v' + curVer + ')';
        }
      } catch (err) {
        byId('status').textContent = err.message || '检查更新失败';
      } finally {
        checkUpdateBtn.disabled = false;
        checkUpdateBtn.textContent = '检查更新';
      }
    };
  }
  if (updateCopyLinkBtn) {
    updateCopyLinkBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(pendingReleaseUrl);
        updateCopyLinkBtn.textContent = '已复制';
        setTimeout(() => { updateCopyLinkBtn.textContent = '复制链接'; }, 1500);
      } catch {
        updateErrorEl.textContent = '发布页链接：' + pendingReleaseUrl;
      }
    };
  }
  if (updateCloseBtn) {
    updateCloseBtn.onclick = () => {
      if (!updateInProgress && updateModal.open) updateModal.close();
    };
  }
  if (updateModal) {
    updateModal.addEventListener('cancel', event => {
      if (updateInProgress) event.preventDefault();
    });
  }
  if (updateApplyBtn) {
    updateApplyBtn.onclick = async () => {
      if (updateInProgress || !pendingUpdateTag) return;
      updateInProgress = true;
      updateApplyBtn.disabled = true;
      updateApplyBtn.textContent = '更新中…';
      updateCloseBtn.disabled = true;
      updateErrorEl.textContent = '';
      updateProgressEl.hidden = false;
      updateProgressEl.textContent = '正在备份旧版并下载更新包（用户配置与图库不受影响）…';
      try {
        const res = await api('update', { action:'apply', tagName:pendingUpdateTag });
        updateInProgress = false;
        updateApplyBtn.hidden = true;
        updateCloseBtn.disabled = false;
        updateCloseBtn.textContent = '知道了';
        const verLabel = 'v' + String(res.updatedVersion || '').replace(/^v/i, '');
        updateProgressEl.textContent = '已更新至 ' + verLabel + '（旧版已备份），请重启或重载 Antigravity 使新版本生效。';
        byId('plugin-version').textContent = verLabel;
        byId('status').textContent = '已更新至 ' + verLabel + '，请重启生效';
      } catch (err) {
        updateInProgress = false;
        updateApplyBtn.disabled = false;
        updateApplyBtn.textContent = '重试更新';
        updateCloseBtn.disabled = false;
        updateProgressEl.hidden = true;
        if (err?.needsManualRecovery || err?.code === 'rollback_incomplete') {
          updateErrorEl.textContent = '更新与自动回滚未完全成功，请勿继续重试，手动从备份目录恢复：' + (err.backupDir || '~/.gemini/config/agy-theme/update-backups/');
        } else if (err?.rolledBack === true) {
          updateErrorEl.textContent = (err.message || '更新失败') + (err.backupDir ? '（备份位置：' + err.backupDir + '）' : '');
        } else {
          updateErrorEl.textContent = '更新失败：' + (err?.message || '未知错误') + '，如异常请检查备份目录。';
        }
      }
    };
  }
  action(async () => {
    const result = await api('settings');
    prefs = result.prefs;
    if (result.pluginVersion) byId('plugin-version').textContent = 'v' + String(result.pluginVersion).replace(/^v/i, '');
    byId('wallpaper-tip').hidden = !result.showWallpaperTip;
    await loadGallery();
    try {
      const av = await api('avatar', { action:'list' });
      syncAvatarResponse(av);
      refreshAvatars();
    } catch {}
    await theme('list');
    message = result.status.count ? '已连接 ' + result.status.count + ' 个界面' : '面板已就绪，等待连接聊天界面';
  });
}

export function buildSidebar({ version } = {}) {
  const activeVersion = String(version || readPluginVersion()).trim().replace(/^v/i, '') || '1.9.3';
  const safeVersion = activeVersion.replace(/[^0-9A-Za-z.+-]/g, '');
  const fields = (id, title) => `<section class="setting-card"><h2>${title}</h2><div class="setting-fields" id="${id}"></div></section>`;
  const subcard = (id, title, group) => `<details class="setting-card setting-subcard" name="${group}"><summary>${title}</summary><div class="setting-fields" id="${id}"></div></details>`;
  const sidebarThemeSwatches = [
    ['blue', '#3b82f6', '蓝色'],
    ['green', '#22c55e', '绿色'],
    ['amber', '#f59e0b', '琥珀'],
    ['rose', '#ef4444', '玫红'],
    ['violet', '#a855f7', '紫色'],
    ['teal', '#14b8a6', '青色'],
  ].map(([id, hex, label]) => `<button type="button" class="pv-theme-seg" role="radio" data-sidebar-theme-pick="${id}" style="background:${hex};--pv-seg-hex:${hex}" data-active="${id === 'violet'}" aria-checked="${id === 'violet'}" title="${label}" aria-label="侧栏主题色：${label}"></button>`).join('');
  return `<!doctype html><html lang="zh-CN" data-sidebar-theme="violet" data-sidebar-finish="frost"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>agy-theme</title><style>${SIDEBAR_CSS}</style><script src="/preload.js"></script></head><body>
  <main class="panel">
    <header class="panel-header">
      <div class="panel-header-bar">
        <div class="panel-title-group"><h1>agy-theme</h1><span id="plugin-version" class="version-badge" title="当前插件版本">v${safeVersion}</span></div>
        <button type="button" class="pv-launch-btn quiet header-update-btn" id="check-update-btn" aria-haspopup="dialog">检查更新</button>
      </div>
      <span id="status" role="status"></span>
    </header>
    <aside id="wallpaper-tip" class="wallpaper-tip" role="note" aria-label="显示效果提示" hidden>
      <div class="wallpaper-tip-head">
        <span class="wallpaper-tip-title">⚠️ 显示效果提示</span>
        <button class="wallpaper-tip-close" type="button" id="wallpaper-tip-close" aria-label="关闭提示" title="本次关闭">×</button>
      </div>
      <p class="wallpaper-tip-text">本插件在深色模式下通过<strong>「滤色（screen）」</strong>混合模式透出壁纸并保持文字清晰（浅色为正片叠底）。若宿主主题底色偏亮、偏灰或带色偏，壁纸叠加后容易发白泛灰。建议前往 <strong>Antigravity → 设置 → 外观</strong> 将主题设为 <strong>「默认深色」</strong>，以获得最佳显示效果。</p>
      <div class="wallpaper-tip-actions">
        <button class="pv-launch-btn quiet" type="button" id="wallpaper-tip-forever">不再提示</button>
      </div>
    </aside>
    <section class="panel-card quick-bar" aria-label="快捷控制">
      <div class="quick-top-row">
        <div class="quick-theme-group">
          <span class="setting-label"><span class="quick-theme-label">侧栏主题色</span><span class="setting-help" id="sidebar-theme-help" data-help-key="sidebarThemeColor" aria-label="侧栏主题色说明">?</span></span>
          <div class="pv-theme-strip" role="radiogroup" aria-label="侧栏主题色">${sidebarThemeSwatches}</div>
        </div>
        <div class="setting-row setting-check quick-wp-toggle">
          <label for="quick-wp-enabled">壁纸</label>
          <input type="checkbox" role="switch" id="quick-wp-enabled" aria-label="启用壁纸">
        </div>
      </div>
      <div class="setting-row quick-finish-row">
        <span class="setting-label"><label for="quick-sidebar-finish">卡片质感</label><span class="setting-help" id="sidebar-finish-help" data-help-key="sidebarCardFinish" aria-label="卡片质感说明">?</span></span>
        <select id="quick-sidebar-finish" aria-label="卡片质感">
          <option value="flat">简洁</option>
          <option value="frost">柔光磨砂</option>
          <option value="acrylic">微纹亚克力</option>
          <option value="crystal">棱镜水晶</option>
          <option value="liquid">液态流光</option>
        </select>
      </div>
      <div class="setting-row pv-launch-srow quick-cap-row">
        <span class="setting-label"><label for="quick-sidebar-cap">侧栏透度上限</label><span class="setting-help" id="sidebar-cap-help" data-help-key="sidebarWallpaperCap" aria-label="侧栏透度上限说明">?</span></span>
        <input type="range" id="quick-sidebar-cap" min="0" max="100" step="1" value="35" aria-label="侧栏透度上限">
        <output id="quick-sidebar-cap-out" for="quick-sidebar-cap">35%</output>
      </div>
      <div class="setting-row pv-launch-srow quick-audio-row">
        <button type="button" class="quick-mute-btn" id="quick-mute" aria-pressed="true" aria-label="点击取消静音" title="点击取消静音">🔇</button>
        <label for="quick-volume">音量</label>
        <input type="range" id="quick-volume" min="0" max="100" step="1" value="50" aria-label="壁纸音量">
        <output id="quick-volume-out" for="quick-volume">50%</output>
      </div>
      <div class="setting-row pv-launch-srow">
        <label for="quick-inner-opacity">聊天区不透明度</label>
        <input type="range" id="quick-inner-opacity" min="0" max="100" step="1" value="20" aria-label="聊天区不透明度">
        <output id="quick-inner-opacity-out" for="quick-inner-opacity">20%</output>
      </div>
    </section>
    <details class="panel-card" open><summary>主题中心</summary>
      <div class="card-body theme-studio">
        <div class="studio-form">
          <select id="themes" aria-label="外观预设"><option value="">选择预设</option></select>
          <input type="text" id="theme-name" maxlength="42" placeholder="预设名称" aria-label="预设名称">
          <button class="pv-launch-btn primary" type="button" id="save-theme">保存当前</button>
        </div>
        <div class="studio-row studio-main">
          <button class="pv-launch-btn" type="button" id="apply-theme">应用</button>
          <button class="pv-launch-btn" type="button" id="preview-theme">预览</button>
        </div>
        <div class="studio-row studio-secondary">
          <label class="pv-launch-btn file quiet">导入<input type="file" id="import" aria-label="导入 JSON" accept=".json,application/json"></label>
          <button class="pv-launch-btn quiet" type="button" id="export-theme">导出</button>
          <button class="pv-launch-btn quiet" type="button" id="reset-theme">恢复默认</button>
          <button class="pv-launch-btn quiet danger" type="button" id="delete-theme">删除预设</button>
        </div>
        <details class="setting-card setting-subcard" id="quick-combos" name="sub-studio">
          <summary>一键组合</summary>
          <div class="subcard-body combo-body">
            <div class="setting-row setting-check combo-toggle-row">
              <label for="combo-random-wp">同时随机切换壁纸</label>
              <input type="checkbox" role="switch" id="combo-random-wp" checked>
            </div>
            <div class="setting-row setting-check combo-toggle-row">
              <label for="combo-random-avatar">同时随机切换预设头像</label>
              <input type="checkbox" role="switch" id="combo-random-avatar" checked>
            </div>
            <div id="combo-grid" class="combo-grid"></div>
          </div>
        </details>
      </div>
    </details>
    <details class="panel-card" open><summary>壁纸图库</summary>
      <div class="card-body gallery-body">
        <div id="gallery-actions" class="studio-row">
          <label class="pv-launch-btn file">添加本地图片<input type="file" id="image" aria-label="添加本地图片" accept="image/png,image/jpeg,image/webp,image/gif"></label>
          <button class="pv-launch-btn" id="steam-open" type="button" aria-haspopup="dialog">扫描 Steam 小红车</button>
        </div>
        <div id="gallery" class="wallpaper-grid"></div>
      <details class="setting-card setting-subcard" id="scene-properties" name="sub-gallery" hidden>
        <summary><span class="summary-with-help">场景图层<span class="setting-help" id="scene-properties-help" data-help-key="sceneProperties" aria-label="场景图层说明">?</span></span></summary>
        <div class="setting-fields" id="scene-property-rows"></div>
      </details>
      </div>
    </details>
    <details class="panel-card"><summary>壁纸样式</summary>
      <div class="card-body settings-grid">
        <div class="setting-stack">${subcard('position','位置与布局','sub-wallpaper-style')}${subcard('blending','透明度与模糊','sub-wallpaper-style')}</div>
        <div class="setting-stack"><details class="setting-card setting-subcard" name="sub-wallpaper-style"><summary>滤镜与色彩</summary>
          <div class="subcard-body">
            <div class="setting-fields" id="grading"></div>
            <div class="section-footer"><button class="pv-launch-btn" type="button" id="reset-grading">重置色彩</button></div>
          </div>
        </details>${subcard('playback','视频与场景播放','sub-wallpaper-style')}</div>
      </div>
    </details>
    <details class="panel-card"><summary>壁纸轮换</summary>
      <div class="card-body settings-grid">
        ${subcard('scenes','切换规则','sub-wallpaper-scenes')}
        <details class="setting-card setting-subcard" name="sub-wallpaper-scenes"><summary id="playlist-title">播放列表</summary>
          <div class="subcard-body">
            <p class="note" id="playlist-empty" hidden>添加壁纸后可勾选要轮换的项目。</p>
            <div id="playlist" role="group" aria-labelledby="playlist-title"></div>
            <div class="section-footer"><p class="note" id="scene-state"></p>
              <button class="pv-launch-btn" type="button" id="resume-scenes">恢复自动轮换</button></div>
          </div>
        </details>
      </div>
    </details>
    <details class="panel-card"><summary>头像与聊天气泡</summary>
      <div class="card-body">
        <div id="schemes" class="studio-row bubble-preset-grid" role="group" aria-label="气泡配色"></div>
        <div id="custom-seed-row" class="custom-seed-row" hidden>
          <label for="pref-bubbleSeedColor">我方主色（AI 自动配色）</label>
          <div class="custom-seed-controls">
            <input type="color" id="pref-bubbleSeedColor" value="#3b82f6" aria-label="选择我方气泡主色">
            <code id="pref-bubbleSeedHex" class="custom-seed-hex">#3b82f6</code>
          </div>
        </div>
        <p id="saved-bubble-palette" class="note" hidden>正在使用旧预设保存的配色。</p>
        <p class="note">中性底色仍沿用气泡材质；关闭「启用双气泡」可恢复原生样式；气泡不透明度为 0% 时仅保留边缘。</p>
        <div class="settings-grid">${subcard('bubbles','气泡与回复','sub-bubbles')}
          <details class="setting-card setting-subcard" id="avatar-settings-subcard" name="sub-bubbles">
            <summary>头像设置</summary>
            <div class="subcard-body avatar-settings-body">
              <div class="setting-fields" id="avatar-size-fields"></div>
              <div class="avatar-section-block" id="avatar-presets-block">
                <span class="avatar-section-title" id="avatar-presets-title">预设头像</span>
                <div id="avatar-pair-grid" class="avatar-pair-grid" role="group" aria-label="成对预设头像"></div>
              </div>
              <div class="setting-fields avatar-role-fields" id="avatar-user-fields"></div>
              <div class="setting-fields avatar-role-fields" id="avatar-ai-fields"></div>
            </div>
          </details>
          ${subcard('metadata','消息信息','sub-bubbles')}</div>
      </div>
    </details>
    <details class="panel-card"><summary>输入框与胶囊材质</summary>
      <div class="card-body settings-grid">${fields('capsule','统一材质')}</div>
    </details>
    <details class="panel-card"><summary>边缘环境特效</summary>
      <div class="card-body settings-grid">${fields('ambient','粒子与帧率')}</div>
    </details>
  </main>
  <div id="help-tooltip" class="help-tooltip" role="tooltip" hidden></div>
  <dialog id="wallpaper-remove" class="wallpaper-remove-modal" aria-labelledby="wallpaper-remove-title" aria-describedby="wallpaper-remove-name">
    <h2 id="wallpaper-remove-title">移除壁纸</h2>
    <p id="wallpaper-remove-name"></p>
    <p id="wallpaper-remove-error" role="alert"></p>
    <div class="studio-row">
      <button class="pv-launch-btn" id="wallpaper-remove-cancel" type="button" autofocus>取消</button>
      <button class="pv-launch-btn danger" id="wallpaper-remove-confirm" type="button">移除</button>
    </div>
  </dialog>
  <dialog id="theme-remove" class="wallpaper-remove-modal" aria-labelledby="theme-remove-title" aria-describedby="theme-remove-name">
    <h2 id="theme-remove-title">删除预设</h2>
    <p id="theme-remove-name"></p>
    <p id="theme-remove-error" role="alert"></p>
    <div class="studio-row">
      <button class="pv-launch-btn" id="theme-remove-cancel" type="button" autofocus>取消</button>
      <button class="pv-launch-btn danger" id="theme-remove-confirm" type="button">删除</button>
    </div>
  </dialog>
  <dialog id="avatar-crop" class="wallpaper-remove-modal avatar-crop-modal" aria-labelledby="avatar-crop-title">
    <h2 id="avatar-crop-title">调整头像大小与位置</h2>
    <div class="avatar-crop-stage-wrap">
      <canvas id="avatar-crop-canvas" width="200" height="200" aria-label="头像裁切区域"></canvas>
      <div class="avatar-crop-mini-wrap">
        <span class="avatar-crop-mini-label">气泡实寸预览</span>
        <canvas id="avatar-crop-mini" width="40" height="40" aria-label="气泡实寸预览"></canvas>
      </div>
    </div>
    <div class="setting-row pv-launch-srow avatar-crop-zoom-row">
      <label for="avatar-crop-zoom">大小比例</label>
      <input type="range" id="avatar-crop-zoom" min="40" max="300" step="1" value="100">
      <output id="avatar-crop-zoom-out" for="avatar-crop-zoom">100%</output>
    </div>
    <p class="note">拖动图片调整位置，滚轮或滑块缩放；低于 100% 可缩小留白。</p>
    <div class="studio-row avatar-crop-actions">
      <button class="pv-launch-btn quiet" id="avatar-crop-reset" type="button">重置</button>
      <button class="pv-launch-btn" id="avatar-crop-cancel" type="button">取消</button>
      <button class="pv-launch-btn primary" id="avatar-crop-confirm" type="button">确认</button>
    </div>
  </dialog>
  <dialog id="avatar-preset-manager" class="pv-steam-modal avatar-manager-modal" aria-labelledby="avatar-mgr-title">
    <div class="pv-steam-head">
      <h2 id="avatar-mgr-title">预设头像管理</h2>
      <button class="pv-launch-btn" id="avatar-mgr-close" type="button" autofocus>关闭</button>
    </div>
    <div id="avatar-mgr-form" class="avatar-mgr-form">
      <input type="text" id="avatar-mgr-label" maxlength="20" placeholder="预设名称（如：星夜搭档）" aria-label="预设名称">
      <div class="avatar-mgr-slots">
        <div class="avatar-mgr-slot">
          <span class="avatar-mgr-slot-label">我方头像</span>
          <span class="avatar-mgr-preview"><span id="avatar-mgr-empty-user">未选</span><img id="avatar-mgr-preview-user" alt="" hidden></span>
          <label class="pv-launch-btn file avatar-btn">选择并裁切<input type="file" id="avatar-mgr-file-user" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="选择我方预设头像"></label>
          <input type="text" id="avatar-mgr-user-name" class="avatar-mgr-nick" maxlength="12" placeholder="我方昵称（选填）" aria-label="我方预设昵称">
        </div>
        <div class="avatar-mgr-slot">
          <span class="avatar-mgr-slot-label">AI 头像</span>
          <span class="avatar-mgr-preview"><span id="avatar-mgr-empty-ai">未选</span><img id="avatar-mgr-preview-ai" alt="" hidden></span>
          <label class="pv-launch-btn file avatar-btn">选择并裁切<input type="file" id="avatar-mgr-file-ai" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="选择 AI 预设头像"></label>
          <input type="text" id="avatar-mgr-ai-name" class="avatar-mgr-nick" maxlength="12" placeholder="AI 昵称（选填）" aria-label="AI 预设昵称">
        </div>
      </div>
      <p id="avatar-mgr-error" class="avatar-mgr-error" role="alert"></p>
      <div class="studio-row">
        <button class="pv-launch-btn primary" type="button" id="avatar-mgr-save">添加到预设</button>
        <button class="pv-launch-btn quiet" type="button" id="avatar-mgr-cancel-edit" hidden>取消编辑</button>
      </div>
    </div>
    <div id="avatar-mgr-list" class="avatar-mgr-list"></div>
  </dialog>
  <dialog id="steam" class="pv-steam-modal" aria-labelledby="steam-title" aria-describedby="steam-hint">
    <div class="pv-steam-head">
      <h2 id="steam-title">Steam 壁纸</h2>
      <span id="steam-count" class="pv-steam-count" aria-live="polite"></span>
      <button class="pv-launch-btn" id="steam-close" type="button" autofocus>关闭</button>
    </div>
    <input class="pv-steam-search" id="steam-search" type="search" placeholder="搜索壁纸" aria-label="搜索壁纸" autocomplete="off" spellcheck="false">
    <p class="pv-steam-notice" id="steam-notice" role="status"></p>
    <div id="steam-body" class="pv-steam-body">
      <div class="pv-steam-grid" id="steam-grid"></div>
    </div>
    <p class="note" id="steam-hint">点击卡片导入。场景优先使用动态素材，网页壁纸使用预览图。</p>
  </dialog>
  <dialog id="update-modal" class="wallpaper-remove-modal update-modal" aria-labelledby="update-modal-title">
    <div class="update-modal-head">
      <h2 id="update-modal-title">发现新版本</h2>
      <div class="update-meta-row">
        <span id="update-ver-diff" class="update-ver-pill"></span>
        <span id="update-date" class="update-date" hidden></span>
      </div>
    </div>
    <div id="update-notes" class="update-notes" role="region" aria-label="更新内容" tabindex="0"></div>
    <p id="update-progress" class="note update-progress" role="status" aria-live="polite" hidden></p>
    <p id="update-error" class="update-error" role="alert"></p>
    <div class="studio-row update-modal-actions">
      <button class="pv-launch-btn primary" id="update-apply" type="button">一键更新</button>
      <a class="pv-launch-btn quiet update-release-link" id="update-release-link" href="https://github.com/ccy-p/agy-theme/releases" target="_blank" rel="noopener noreferrer">查看发布页</a>
      <button class="pv-launch-btn quiet" id="update-copy-link" type="button">复制链接</button>
      <button class="pv-launch-btn quiet" id="update-close" type="button" autofocus>稍后</button>
    </div>
  </dialog>
  <script>(${mountSidebar.toString()})(${JSON.stringify(DEFAULT_SETTINGS)},${JSON.stringify(CHOICES)},${JSON.stringify(RANGES)},${mountSteamPicker.toString()},${JSON.stringify(safeVersion)});</script>
  </body></html>`;
}

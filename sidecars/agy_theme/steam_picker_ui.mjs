export function mountSteamPicker(api, importWallpaper, reportCount) {
  const byId = id => document.getElementById(id);
  const dialog = byId('steam');
  const trigger = byId('steam-open');
  const search = byId('steam-search');
  const body = byId('steam-body');
  const grid = byId('steam-grid');
  const notice = byId('steam-notice');
  const count = byId('steam-count');
  const types = { video:'视频', scene:'场景', web:'网页', application:'应用', image:'图片' };
  let session;
  let importing = false;

  const current = state => dialog.open && state === session && !state.controller.signal.aborted;
  const typeOf = item => item.hasVideo ? types.video : types[item.type] || '壁纸';
  function showNotice(text, error = false) {
    notice.textContent = text;
    notice.dataset.error = String(error);
    notice.hidden = !text;
  }
  function disconnect() {
    if (!session) return;
    session.controller.abort();
    session.observer?.disconnect();
    session = undefined;
    grid.replaceChildren();
  }

  async function loadPreviews(state) {
    if (!current(state) || state.loading) return;
    state.loading = true;
    try {
      while (current(state) && state.pending.size) {
        const tokens = [...state.pending].slice(0, 3);
        for (const token of tokens) {
          state.pending.delete(token);
          // Record misses too so a preview-less tile does not keep retrying.
          state.previews.set(token, '');
        }
        let thumbs = {};
        try {
          const result = await api('steam-wallpapers', { action:'thumbs', tokens }, state.controller.signal);
          thumbs = result.thumbs || {};
        } catch {
          if (!current(state)) break;
        }
        if (!current(state)) break;
        for (const token of tokens) {
          const thumb = thumbs[token];
          if (typeof thumb !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(thumb)) continue;
          state.previews.set(token, thumb);
          const image = state.images.get(token);
          if (image) image.src = thumb;
        }
      }
    } finally {
      state.loading = false;
    }
  }

  function setBusy(value) {
    importing = value;
    grid.setAttribute('aria-busy', String(value));
    for (const button of grid.querySelectorAll('button')) button.disabled = value;
  }
  async function choose(item, state) {
    if (importing || !current(state)) return;
    setBusy(true);
    showNotice('正在导入「' + item.title + '」…');
    try {
      const added = await importWallpaper(item, error => {
        if (current(state)) showNotice(error.message, true);
      });
      if (added && current(state)) dialog.close();
      else if (!current(state) && dialog.open) showNotice('');
    } finally {
      setBusy(false);
    }
  }

  function draw(state) {
    state.observer?.disconnect();
    state.pending.clear();
    state.images.clear();
    grid.replaceChildren();
    body.scrollTop = 0;
    const query = search.value.trim().toLocaleLowerCase();
    const matches = state.items.filter(item => (item.title + ' ' + typeOf(item)).toLocaleLowerCase().includes(query));
    count.textContent = query ? matches.length + ' / ' + state.items.length + ' 项' : state.items.length + ' 项';
    showNotice(!state.items.length ? '未找到可导入的 Steam 壁纸' : !matches.length ? '没有匹配的壁纸' : '');

    const observer = new IntersectionObserver(entries => {
      if (!current(state) || state.observer !== observer) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const token = entry.target.dataset.steamToken;
        if (!state.previews.has(token)) state.pending.add(token);
        observer.unobserve(entry.target);
      }
      void loadPreviews(state);
    }, { root:body, rootMargin:'90px 0px' });
    state.observer = observer;
    for (const item of matches) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'pv-steam-card';
      card.disabled = importing;
      card.title = '导入 ' + item.title;
      card.dataset.steamToken = item.token;
      card.onclick = () => void choose(item, state);

      const cover = document.createElement('span');
      cover.className = 'pv-steam-cover';
      const fallback = document.createElement('span');
      fallback.className = 'pv-steam-fallback';
      fallback.textContent = '暂无预览';
      fallback.setAttribute('aria-hidden','true');
      const image = document.createElement('img');
      image.className = 'pv-steam-thumb';
      image.alt = '';
      image.hidden = true;
      image.decoding = 'async';
      image.onload = () => { image.hidden = false; };
      image.onerror = () => { image.hidden = true; };
      const badge = document.createElement('span');
      badge.className = 'pv-steam-badge';
      badge.textContent = typeOf(item);
      if (item.hasVideo) badge.classList.add('is-video');
      cover.append(fallback, image, badge);

      const title = document.createElement('span');
      title.className = 'pv-steam-caption';
      title.textContent = item.title;
      card.append(cover, title);
      grid.append(card);
      state.images.set(item.token, image);
      const cached = state.previews.get(item.token);
      if (cached) image.src = cached;
      else if (!state.previews.has(item.token)) state.observer.observe(card);
    }
  }

  trigger.addEventListener('click', async () => {
    if (dialog.open) return;
    disconnect();
    search.value = '';
    search.disabled = true;
    count.textContent = '';
    showNotice('正在扫描 Steam 壁纸…');
    const state = session = {
      controller:new AbortController(), items:[], previews:new Map(), images:new Map(), pending:new Set(), loading:false,
    };
    dialog.showModal();
    try {
      const result = await api('steam-wallpapers', { action:'list', refresh:true }, state.controller.signal);
      if (!current(state)) return;
      state.items = result.items;
      search.disabled = !state.items.length;
      draw(state);
      reportCount(state.items.length);
    } catch (error) {
      if (current(state)) showNotice(error.message, true);
    }
  });
  search.addEventListener('input', () => { if (session && current(session)) draw(session); });
  byId('steam-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    dialog.close();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) disconnect(); });
}

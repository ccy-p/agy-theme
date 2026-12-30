export function createAmbientEffects(quiet) {
  let canvas, ctx, width = 0, height = 0, particles = [], ripples = [], frame = 0, last = 0, prefs, view, key;
  let dirty = true, observer, sprites = [], spriteMode = '';

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  }

  function buildSprites(mode) {
    if (spriteMode === mode && sprites.length) return;
    spriteMode = mode;
    sprites = [];
    if (mode === 'snow') {
      const [c, g] = makeCanvas(24, 24);
      const gr = g.createRadialGradient(12, 12, 0.5, 12, 12, 11);
      gr.addColorStop(0, 'rgba(255,255,255,0.98)');
      gr.addColorStop(0.42, 'rgba(232,245,255,0.78)');
      gr.addColorStop(0.75, 'rgba(215,236,255,0.22)');
      gr.addColorStop(1, 'rgba(215,236,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 24, 24);
      sprites.push(c);
    } else if (mode === 'sakura') {
      for (const [tip, mid, base] of [
        ['rgba(255,244,248,0.96)', 'rgba(255,198,218,0.92)', 'rgba(244,142,178,0.88)'],
        ['rgba(255,232,242,0.94)', 'rgba(255,176,204,0.90)', 'rgba(232,118,162,0.86)'],
      ]) {
        const [c, g] = makeCanvas(32, 32);
        g.translate(16, 16);
        const gr = g.createLinearGradient(0, -12, 0, 12);
        gr.addColorStop(0, tip);
        gr.addColorStop(0.55, mid);
        gr.addColorStop(1, base);
        g.fillStyle = gr;
        // Notched sakura petal silhouette
        g.beginPath();
        g.moveTo(0, 12);
        g.bezierCurveTo(-11, 6, -12, -8, -4.2, -12);
        g.quadraticCurveTo(-1.2, -8.5, 0, -7.2);
        g.quadraticCurveTo(1.2, -8.5, 4.2, -12);
        g.bezierCurveTo(12, -8, 11, 6, 0, 12);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.35)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(0, 9);
        g.lineTo(0, -3);
        g.stroke();
        sprites.push(c);
      }
    } else if (mode === 'firefly') {
      const [c, g] = makeCanvas(40, 40);
      const gr = g.createRadialGradient(20, 20, 0.5, 20, 20, 19);
      gr.addColorStop(0, 'rgba(255,255,220,1)');
      gr.addColorStop(0.16, 'rgba(240,255,130,0.92)');
      gr.addColorStop(0.42, 'rgba(182,235,68,0.34)');
      gr.addColorStop(0.75, 'rgba(128,200,50,0.08)');
      gr.addColorStop(1, 'rgba(128,200,50,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 40, 40);
      sprites.push(c);
    } else if (mode === 'starlight') {
      for (const [core, arm, glow] of [
        ['rgba(255,255,255,1)', 'rgba(205,232,255,0.88)', 'rgba(155,205,255,0.22)'],
        ['rgba(255,250,255,1)', 'rgba(224,198,255,0.86)', 'rgba(180,145,255,0.20)'],
      ]) {
        const [c, g] = makeCanvas(36, 36);
        const gr = g.createRadialGradient(18, 18, 0.5, 18, 18, 14);
        gr.addColorStop(0, core);
        gr.addColorStop(0.28, glow);
        gr.addColorStop(1, 'rgba(180,210,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 36, 36);
        g.translate(18, 18);
        g.fillStyle = arm;
        g.beginPath();
        g.moveTo(0, -14);
        g.quadraticCurveTo(1.6, -1.6, 14, 0);
        g.quadraticCurveTo(1.6, 1.6, 0, 14);
        g.quadraticCurveTo(-1.6, 1.6, -14, 0);
        g.quadraticCurveTo(-1.6, -1.6, 0, -14);
        g.closePath();
        g.fill();
        sprites.push(c);
      }
    } else if (mode === 'ember') {
      for (const [core, mid, outer] of [
        ['rgba(255,248,196,1)', 'rgba(255,148,48,0.88)', 'rgba(220,54,18,0)'],
        ['rgba(255,222,130,1)', 'rgba(255,108,32,0.84)', 'rgba(180,32,12,0)'],
      ]) {
        const [c, g] = makeCanvas(28, 28);
        const gr = g.createRadialGradient(14, 14, 0.4, 14, 14, 13);
        gr.addColorStop(0, core);
        gr.addColorStop(0.26, mid);
        gr.addColorStop(0.62, 'rgba(235,72,20,0.22)');
        gr.addColorStop(1, outer);
        g.fillStyle = gr;
        g.fillRect(0, 0, 28, 28);
        sprites.push(c);
      }
    }
  }

  function invalidate() { dirty = true; }
  function resize() {
    dirty = false;
    const r = view.getBoundingClientRect();
    width = Math.max(1, Math.ceil(r.width));
    height = Math.max(1, Math.ceil(r.height));
    Object.assign(canvas.style, { left: r.left + 'px', top: r.top + 'px', width: width + 'px', height: height + 'px' });
    const scale = Math.min(1, Math.sqrt((prefs.ambientFps === 12 ? 550000 : 1500000) / (width * height || 1)));
    const w = Math.max(1, Math.ceil(width * scale));
    const h = Math.max(1, Math.ceil(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function makeParticle() {
    return {
      x: Math.random(),
      right: Math.random() > 0.5,
      y: Math.random(),
      z: 0.35 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 1.15),
      tilt: Math.random() * Math.PI * 2,
      tiltSpeed: 0.9 + Math.random() * 1.8,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: 0.45 + Math.random() * 0.85,
      variant: Math.random() > 0.5 ? 1 : 0,
    };
  }

  function edgeX(p, edge, sway = 0) {
    const base = p.right ? width - p.x * edge : p.x * edge;
    return base + sway;
  }

  function draw(time) {
    frame = 0;
    if (!canvas || quiet() || document.hidden) return;
    if (!view.isConnected) return;
    frame = requestAnimationFrame(draw);
    if (!dirty && time - last < 1000 / prefs.ambientFps) return;
    if (dirty) resize();
    const dt = Math.min(0.1, Math.max(0.001, (time - last) / 1000)) * prefs.ambientSpeed / 100;
    last = time;
    ctx.clearRect(0, 0, width, height);
    const mode = prefs.ambientMode;
    const edge = Math.min(130, width * 0.18);

    for (const p of particles) {
      p.phase += dt * (0.7 + p.z * 0.8);
      p.phase2 += dt * (0.28 + p.z * 0.35);
      p.pulse += dt * p.pulseSpeed;

      if (mode === 'snow') {
        const sway = (Math.sin(p.phase) * 9 + Math.sin(p.phase2 * 1.7) * 5) * p.z;
        const speed = 22 + p.z * 28;
        p.y = (p.y + dt * speed / (height + 36) + 1) % 1;
        const x = edgeX(p, edge, sway);
        const y = p.y * (height + 36) - 18;
        const sz = 5 + p.z * 11;
        ctx.globalAlpha = 0.38 + p.z * 0.52;
        ctx.drawImage(sprites[0], x - sz / 2, y - sz / 2, sz, sz);
      } else if (mode === 'sakura') {
        const sway = (Math.sin(p.phase) * 18 + Math.cos(p.phase2) * 10) * p.z;
        const speed = 28 + p.z * 32;
        p.y += dt * speed / (height + 40);
        p.x += (p.right ? 1 : -1) * dt * (0.012 + 0.016 * p.z) * (Math.sin(p.phase2) * 0.6 + 0.4);
        if (p.y > 1) { p.y -= 1; p.x = Math.random(); }
        if (p.x < 0) p.x += 1;
        if (p.x > 1) p.x -= 1;
        p.angle += dt * p.spin;
        p.tilt += dt * p.tiltSpeed;
        const x = edgeX(p, edge, sway);
        const y = p.y * (height + 40) - 20;
        const sz = 10 + p.z * 11;
        const flip = Math.cos(p.tilt);
        ctx.save();
        ctx.globalAlpha = 0.45 + p.z * 0.5;
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        ctx.scale(0.65 + Math.abs(Math.sin(p.tilt)) * 0.35, Math.sign(flip || 1) * Math.max(0.22, Math.abs(flip)));
        ctx.drawImage(sprites[p.variant % sprites.length], -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      } else if (mode === 'firefly') {
        // Organic dual-frequency wandering with silent dark phase
        const wanderX = Math.sin(p.phase) * 18 + Math.sin(p.phase2 * 2.1) * 10;
        const wanderY = Math.cos(p.phase * 0.7) * 12 + Math.sin(p.phase2 * 1.4) * 8;
        p.y = (p.y - dt * (4 + p.z * 7) / (height + 40) + 1) % 1;
        const wave = Math.sin(p.pulse);
        const glow = Math.max(0, (wave - 0.1) / 0.9);
        if (glow <= 0.02) continue;
        const x = edgeX(p, edge, wanderX);
        const y = p.y * (height + 40) - 20 + wanderY;
        const sz = (12 + p.z * 16) * (0.75 + glow * 0.4);
        ctx.globalAlpha = (0.28 + p.z * 0.68) * Math.pow(glow, 1.15);
        ctx.drawImage(sprites[0], x - sz / 2, y - sz / 2, sz, sz);
      } else if (mode === 'rain') {
        const len = 18 + p.z * 20;
        const speed = 360 + p.z * 290;
        const driftX = -0.18 * len;
        p.y += dt * speed / (height + len + 20);
        p.x += (p.right ? 1 : -1) * dt * 0.08 * p.z;
        if (p.y >= 1) {
          if (ripples.length < 18 && Math.random() < 0.45) {
            ripples.push({
              x: edgeX(p, edge),
              y: height - 3 - Math.random() * 14,
              r: 1.5,
              maxR: 6 + p.z * 8,
              alpha: 0.25 + p.z * 0.25,
            });
          }
          p.y -= 1;
          p.x = Math.random();
        }
        if (p.x < 0) p.x += 1;
        if (p.x > 1) p.x -= 1;
        const x = edgeX(p, edge);
        const y = p.y * (height + len + 20) - len - 10;
        const grad = ctx.createLinearGradient(x, y, x + driftX, y + len);
        grad.addColorStop(0, 'rgba(170,214,255,0)');
        grad.addColorStop(1, `rgba(186,224,255,${(0.22 + p.z * 0.44).toFixed(3)})`);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.8 + p.z * 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + driftX, y + len);
        ctx.stroke();
      } else if (mode === 'starlight') {
        const twinkle = 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(p.pulse), 2);
        p.y = (p.y - dt * (2 + p.z * 4) / (height + 30) + 1) % 1;
        p.angle += dt * p.spin * 0.3;
        const x = edgeX(p, edge, Math.sin(p.phase2) * 8);
        const y = p.y * (height + 30) - 15;
        const sz = (10 + p.z * 14) * (0.72 + twinkle * 0.42);
        ctx.save();
        ctx.globalAlpha = (0.3 + p.z * 0.65) * twinkle;
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        ctx.drawImage(sprites[p.variant % sprites.length], -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      } else if (mode === 'ember') {
        const sway = (Math.sin(p.phase * 1.4) * 14 + Math.cos(p.phase2 * 2.2) * 7) * p.z;
        const speed = 42 + p.z * 58;
        p.y -= dt * speed / (height + 36);
        if (p.y < 0) { p.y += 1; p.x = Math.random(); }
        const heightFade = Math.min(1, p.y * 1.5) * Math.min(1, (1 - p.y) * 5);
        const flicker = 0.7 + 0.3 * Math.sin(p.pulse * 4.5);
        const x = edgeX(p, edge, sway);
        const y = p.y * (height + 36) - 18;
        const sz = (6 + p.z * 10) * (0.65 + 0.45 * p.y);
        ctx.globalAlpha = Math.max(0, (0.35 + p.z * 0.62) * heightFade * flicker);
        ctx.drawImage(sprites[p.variant % sprites.length], x - sz / 2, y - sz / 2, sz, sz);
      }
    }

    if (mode === 'rain' && ripples.length) {
      ctx.globalAlpha = 1;
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += dt * 30;
        rp.alpha -= dt * 0.9;
        if (rp.r >= rp.maxR || rp.alpha <= 0.01) { ripples.splice(i, 1); continue; }
        ctx.strokeStyle = `rgba(186,224,255,${rp.alpha.toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function resume() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!canvas) return;
    canvas.hidden = quiet() || document.hidden || !view?.isConnected;
    if (!canvas.hidden) { dirty = true; last = performance.now(); draw(last); }
  }

  function dispose() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    canvas?.remove();
    canvas = ctx = view = key = null;
    particles = [];
    ripples = [];
    sprites = [];
    spriteMode = '';
    observer?.disconnect();
    observer = null;
    window.removeEventListener('resize', invalidate);
    document.removeEventListener('visibilitychange', resume);
    document.removeEventListener('agy-theme-quiet-change', resume);
  }

  function sync(entry) {
    const p = entry?.data?.prefs;
    if (!p?.ambientMode || p.ambientMode === 'off' || !entry?.view) { if (canvas) dispose(); return; }
    prefs = p;
    const sig = [p.ambientMode, p.ambientDensity, p.ambientFps].join('/');
    if (canvas?.isConnected) {
      if (view !== entry.view) {
        observer.disconnect();
        view = entry.view;
        observer.observe(view);
        dirty = true;
      }
      if (key !== sig) {
        const modeChanged = spriteMode !== p.ambientMode;
        key = sig;
        canvas.dataset.agyThemeAmbient = p.ambientMode;
        buildSprites(p.ambientMode);
        if (modeChanged) ripples = [];
        dirty = true;
        if (particles.length > p.ambientDensity) particles.length = p.ambientDensity;
        while (particles.length < p.ambientDensity) particles.push(makeParticle());
      }
      const r = view.getBoundingClientRect();
      if (Math.ceil(r.width) !== width || Math.ceil(r.height) !== height ||
          parseFloat(canvas.style.left) !== r.left || parseFloat(canvas.style.top) !== r.top) invalidate();
      if (!frame && !quiet()) resume();
      return;
    }
    dispose();
    key = sig;
    view = entry.view;
    canvas = document.createElement('canvas');
    canvas.dataset.agyThemeAmbient = p.ambientMode;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;pointer-events:none!important;z-index:22;contain:strict;transform:translateZ(0)';
    ctx = canvas.getContext('2d');
    if (!ctx) return dispose();
    buildSprites(p.ambientMode);
    document.body.append(canvas);
    particles = Array.from({ length: p.ambientDensity }, makeParticle);
    observer = new ResizeObserver(invalidate);
    observer.observe(view);
    window.addEventListener('resize', invalidate);
    document.addEventListener('visibilitychange', resume);
    document.addEventListener('agy-theme-quiet-change', resume);
    dirty = true;
    resume();
  }

  return { sync, dispose };
}

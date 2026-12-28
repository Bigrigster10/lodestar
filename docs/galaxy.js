/* The Galaxy theme's night sky: a Milky Way band with nebulae (Hubble-palette gold, teal and rose),
 * twinkling stars with telescope diffraction spikes, and shooting stars. Two canvases: a static layer
 * painted once per resize, and a light live layer redrawn each frame. It only runs while the Galaxy
 * theme is on, pauses while the window is hidden, and holds still when animations are off.
 *
 *   Galaxy.enable(on)     show or hide the sky (the theme switches it)
 *   Galaxy.setMotion(on)  twinkle and shooting stars, or a still sky
 *   Galaxy.warp()         stars stretch into light-speed streaks for a moment
 */
(() => {
  'use strict';
  let staticCanvas = null, live = null, sctx = null, ctx = null;
  let enabled = false, motion = true;

  const STAR_COLORS = [[207, 224, 255], [255, 255, 255], [255, 246, 222], [255, 222, 178], [186, 206, 255]];
  let W = 0, H = 0, DPR = 1;
  let stars = [];
  let meteors = [];
  let nextMeteor = 0;
  let warpStart = -1;
  const WARP_MS = 1500;
  let mouseX = 0, mouseY = 0, px = 0, py = 0;
  let raf = 0, last = 0, running = false, resting = false;

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0;
    while (!u) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function band() {
    const ax = -0.12 * W, ay = 0.95 * H, bx = 1.12 * W, by = 0.08 * H;
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    return { ax, ay, bx, by, len, ux, uy, nx: -uy, ny: ux, width: Math.max(W, H) * 0.17 };
  }

  function paintStatic() {
    const g = sctx;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    const r = rng(1337);
    const b = band();

    const base = g.createLinearGradient(0, 0, W, H);
    base.addColorStop(0, '#070b22');
    base.addColorStop(0.5, '#0a0f2e');
    base.addColorStop(1, '#04050f');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);

    // Nebulae strung along the band: O-III teal, H-alpha gold, S-II rose, deep blue.
    const clouds = [
      [0.14, -0.35, 0.62, [47, 179, 196], 0.17], [0.32, 0.45, 0.42, [92, 72, 205], 0.10],
      [0.45, 0.15, 0.55, [240, 179, 91], 0.11], [0.6, -0.4, 0.7, [36, 62, 168], 0.24],
      [0.76, 0.3, 0.48, [224, 96, 126], 0.09], [0.9, -0.2, 0.55, [47, 179, 196], 0.11],
      [0.05, 0.6, 0.5, [36, 62, 168], 0.16],
    ];
    g.globalCompositeOperation = 'screen';
    for (const [t, off, rad, c, a] of clouds) {
      const cx = b.ax + b.ux * b.len * t + b.nx * b.width * off;
      const cy = b.ay + b.uy * b.len * t + b.ny * b.width * off;
      const R = Math.max(W, H) * rad * 0.62;
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      grad.addColorStop(0, rgba(c, a));
      grad.addColorStop(0.45, rgba(c, a * 0.42));
      grad.addColorStop(1, rgba(c, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }

    // The soft glow of the galactic band itself.
    g.save();
    g.translate((b.ax + b.bx) / 2, (b.ay + b.by) / 2);
    g.rotate(Math.atan2(b.uy, b.ux));
    g.scale(1, 0.2);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, b.len * 0.56);
    glow.addColorStop(0, 'rgba(255,236,206,0.11)');
    glow.addColorStop(0.45, 'rgba(196,210,255,0.05)');
    glow.addColorStop(1, 'rgba(196,210,255,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, 0, b.len * 0.56, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.globalCompositeOperation = 'source-over';

    // Dark dust lanes winding through the band.
    g.save();
    g.filter = `blur(${Math.round(b.width * 0.1)}px)`;
    g.lineCap = 'round';
    for (let lane = 0; lane < 2; lane++) {
      g.strokeStyle = `rgba(2,3,12,${lane ? 0.32 : 0.45})`;
      g.lineWidth = b.width * (lane ? 0.07 : 0.11);
      g.beginPath();
      for (let i = 0; i <= 24; i++) {
        const t = 0.05 + (i / 24) * 0.9;
        const wob = Math.sin(t * 9 + lane * 2.1) * 0.12 + (lane ? 0.22 : -0.05);
        const x = b.ax + b.ux * b.len * t + b.nx * b.width * wob;
        const y = b.ay + b.uy * b.len * t + b.ny * b.width * wob;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    g.restore();

    // Thousands of faint stars, densest in the band.
    const count = Math.round((W * H) / 700);
    for (let i = 0; i < count; i++) {
      let x, y;
      if (r() < 0.6) {
        const t = r();
        const off = gauss(r) * b.width * 0.42;
        x = b.ax + b.ux * b.len * t + b.nx * off;
        y = b.ay + b.uy * b.len * t + b.ny * off;
      } else {
        x = r() * W;
        y = r() * H;
      }
      const c = STAR_COLORS[(r() * STAR_COLORS.length) | 0];
      const s = r() < 0.93 ? 0.7 : 1.2;
      g.fillStyle = rgba(c, 0.12 + r() * 0.5);
      g.fillRect(x, y, s, s);
    }

    // Vignette, so the edges fall away into deep space.
    const vig = g.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,4,0.6)');
    g.fillStyle = vig;
    g.fillRect(0, 0, W, H);
  }

  function makeStars() {
    const r = rng(42);
    const n = Math.max(60, Math.round((W * H) / 8500));
    stars = [];
    for (let i = 0; i < n; i++) {
      const depth = r();
      stars.push({
        x: r() * W, y: r() * H, depth,
        size: 0.45 + depth * 0.95 + (r() < 0.05 ? 0.7 : 0),
        c: STAR_COLORS[(r() * STAR_COLORS.length) | 0],
        a: 0.35 + r() * 0.55, speed: 0.5 + r() * 2.4, phase: r() * Math.PI * 2, spikes: 0,
      });
    }
    stars.sort((s1, s2) => s2.size - s1.size);
    const bright = Math.min(7, stars.length);
    for (let i = 0; i < bright; i++) {
      stars[i].spikes = 9 + r() * 13;
      stars[i].size = Math.max(stars[i].size, 1.35);
      stars[i].a = 0.95;
    }
  }

  function grab() {
    if (staticCanvas) return true;
    staticCanvas = document.getElementById('sky-static');
    live = document.getElementById('sky-live');
    if (!staticCanvas || !live) { staticCanvas = live = null; return false; }
    try { sctx = staticCanvas.getContext('2d'); ctx = live.getContext('2d'); } catch { sctx = ctx = null; }
    if (!sctx || !ctx) { staticCanvas = live = null; return false; }
    return true;
  }

  function resize() {
    if (!enabled || !grab()) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    for (const c of [staticCanvas, live]) {
      c.width = Math.round(W * DPR);
      c.height = Math.round(H * DPR);
    }
    paintStatic();
    makeStars();
    meteors = [];
    drawLive(performance.now());
  }

  function warpAmount(now) {
    if (warpStart < 0) return 0;
    const p = (now - warpStart) / WARP_MS;
    if (p >= 1) {
      warpStart = -1;
      return 0;
    }
    return Math.sin(p * Math.PI) ** 1.4;
  }

  function spawnMeteor(now) {
    const fromLeft = Math.random() < 0.5;
    const angle = Math.PI * (0.13 + Math.random() * 0.17);
    const speed = 950 + Math.random() * 850;
    const dir = fromLeft ? 1 : -1;
    meteors.push({
      x: fromLeft ? Math.random() * W * 0.7 : W * 0.3 + Math.random() * W * 0.7,
      y: -30 + Math.random() * H * 0.35,
      vx: Math.cos(angle) * speed * dir,
      vy: Math.sin(angle) * speed,
      len: 120 + Math.random() * 200,
      born: now,
      life: 700 + Math.random() * 700,
      width: 0.9 + Math.random() * 1.3,
    });
  }

  function drawStar(s, x, y, alpha) {
    const c = s.c;
    if (s.size > 1.2) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, s.size * 4.5);
      halo.addColorStop(0, rgba(c, alpha * 0.35));
      halo.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, s.size * 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgba(c, alpha);
    ctx.beginPath();
    ctx.arc(x, y, s.size, 0, Math.PI * 2);
    ctx.fill();
    if (s.spikes) {
      const L = s.spikes * (0.75 + alpha * 0.35);
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const grad = ctx.createLinearGradient(x - dx * L, y - dy * L, x + dx * L, y + dy * L);
        grad.addColorStop(0, rgba(c, 0));
        grad.addColorStop(0.5, rgba(c, alpha * 0.75));
        grad.addColorStop(1, rgba(c, 0));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - dx * L, y - dy * L);
        ctx.lineTo(x + dx * L, y + dy * L);
        ctx.stroke();
      }
    }
  }

  function drawLive(now) {
    if (!ctx) return;
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const isStill = !motion;
    const ease = 1 - Math.pow(0.965, dt / 16.67);   // same glide on 60 Hz and 240 Hz screens
    if (isStill) { px = py = 0; } else { px += (mouseX - px) * ease; py += (mouseY - py) * ease; }
    const t = now / 1000;
    const warp = isStill ? 0 : warpAmount(now);
    const cx = W / 2, cy = H / 2;

    for (const s of stars) {
      const x = s.x + px * s.depth * 12;
      const y = s.y + py * s.depth * 12;
      const tw = isStill ? 1 : 0.72 + 0.28 * Math.sin(t * s.speed + s.phase);
      const alpha = s.a * tw;
      if (warp > 0.01) {
        const k = warp * (0.08 + s.depth * 0.55);
        ctx.strokeStyle = rgba(s.c, Math.min(1, alpha + warp * 0.35));
        ctx.lineWidth = Math.max(0.6, s.size * 0.9);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (x - cx) * k, y + (y - cy) * k);
        ctx.stroke();
      } else {
        drawStar(s, x, y, alpha);
      }
    }

    if (!isStill) {
      if (now > nextMeteor) {
        spawnMeteor(now);
        if (Math.random() < 0.18) setTimeout(() => { if (running) spawnMeteor(performance.now()); }, 140 + Math.random() * 260);
        nextMeteor = now + 2600 + Math.random() * 5600;
      }
      meteors = meteors.filter((m) => now - m.born < m.life);
      for (const m of meteors) {
        m.x += (m.vx * dt) / 1000;
        m.y += (m.vy * dt) / 1000;
        const age = (now - m.born) / m.life;
        const fade = age < 0.12 ? age / 0.12 : Math.max(0, 1 - (age - 0.12) / 0.88);
        const sp = Math.hypot(m.vx, m.vy);
        const tx = m.x - (m.vx / sp) * m.len;
        const ty = m.y - (m.vy / sp) * m.len;
        const tail = ctx.createLinearGradient(m.x, m.y, tx, ty);
        tail.addColorStop(0, `rgba(255,250,236,${0.95 * fade})`);
        tail.addColorStop(0.18, `rgba(244,196,106,${0.5 * fade})`);
        tail.addColorStop(1, 'rgba(110,170,255,0)');
        ctx.strokeStyle = tail;
        ctx.lineWidth = m.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        const head = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 7);
        head.addColorStop(0, `rgba(255,252,242,${fade})`);
        head.addColorStop(1, 'rgba(255,252,242,0)');
        ctx.fillStyle = head;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    staticCanvas.style.transform = isStill ? 'scale(1.03)' : `translate3d(${(px * 5).toFixed(2)}px, ${(py * 5).toFixed(2)}px, 0) scale(1.03)`;
  }

  // Twinkling alone is slow, so about 30 redraws a second is plenty. Shooting stars, the warp and
  // the parallax get every frame the screen shows, so they stay smooth on fast monitors.
  const CALM_MS = 30;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const busy = meteors.length > 0 || warpStart >= 0 || Math.abs(mouseX - px) + Math.abs(mouseY - py) > 0.004;
    if (!busy && now - last < CALM_MS) return;
    drawLive(now);
  }
  function start() {
    if (running || resting || !enabled || !motion || document.hidden || !ctx) return;
    running = true;
    last = performance.now();
    nextMeteor = last + 1200;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    if (!enabled) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });
  window.addEventListener('pointermove', (e) => {
    mouseX = (e.clientX / Math.max(1, W) - 0.5) * 2;
    mouseY = (e.clientY / Math.max(1, H) - 0.5) * 2;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  window.Galaxy = {
    enable(on) {
      on = !!on;
      if (on === enabled) return;
      enabled = on;
      const root = document.documentElement;
      if (on) {
        resize();
        if (!staticCanvas) { enabled = false; return; }
        root.classList.add('galaxy-on');
        start();
      } else {
        stop();
        warpStart = -1;
        meteors = [];
        root.classList.remove('galaxy-on');
      }
    },
    setMotion(on) {
      on = !!on;
      if (on === motion) return;
      motion = on;
      stop();
      warpStart = -1;
      meteors = [];
      if (enabled) { drawLive(performance.now()); start(); nextMeteor = 0; }   // switched on: a shooting star answers right away
    },
    warp() {
      if (!enabled || !motion) return false;
      warpStart = performance.now();
      start();
      return true;
    },
    /** Another program is in front: the sky stands still until you're back. */
    rest(on) { resting = !!on; if (resting) stop(); else start(); },
    get enabled() { return enabled; },
    get meteors() { return meteors.length; },
  };
})();

// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Isometric wave beside the title: a wire-frame sheet (the "data centre floor")
// rippling over a fading isometric grid, with a small readout underneath.
// Every number comes from CSS tokens (--t-wave-*), so the design panel can tune it.
// Hidden with <html data-herovis="off">; frozen when animation is off.
(() => {
  const box = document.querySelector('.hero-vis');
  if (!box) return;
  const cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
  const root = document.documentElement;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;color:var(--txt)';
  box.appendChild(probe);

  let W = 0, H = 0, dpr = 1, t = 0, last = performance.now(), hover = 0, hoverTarget = 0;
  /* Match the canvas to its on-screen size and pixel density. */
  function size() {
    const r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  const ro = new ResizeObserver(size); ro.observe(cv);
  let onScreen = true; new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; }).observe(cv);   // saves battery
  box.addEventListener('pointerenter', () => { hoverTarget = 1; });
  box.addEventListener('pointerleave', () => { hoverTarget = 0; });

  /* Read a number from a CSS variable, or use a default. */
  const tok = (cs, name, d) => { const v = parseFloat(cs.getPropertyValue(name)); return Number.isFinite(v) ? v : d; };

  /* Draw one frame of the wave beside the title.
   *
   * Pseudocode:
   *   if the wave is switched off or the canvas has no size: stop
   *   advance time (only while animation is allowed; faster while hovered)
   *   read height, wavelength, grid density and opacity from CSS variables
   *   draw a fading isometric floor grid
   *   heights z(x) = a travelling sine wave, tapered to zero at both ends
   *   draw the sheet: faint cross lines, faint lengthwise lines, bright edges and end caps
   */
  function frame(now) {
    requestAnimationFrame(frame);
    if (root.dataset.herovis === 'off' || !W || !onScreen) return;
    const cs = getComputedStyle(root);
    const moving = root.dataset.motion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // Still by default; it ripples while you hover it (motion with a reason).
    const speed = (tok(cs, '--t-wave-speed', 0) + hover * 0.8) * tok(cs, '--t-motion', 1);
    if (moving) t += dt * speed;
    hover += (hoverTarget - hover) * 0.06;
    const amp = tok(cs, '--t-wave-h', 55) * (1 + hover * 0.35);
    const len = tok(cs, '--t-wave-len', 1);
    const dens = Math.round(tok(cs, '--t-wave-grid', 14));
    const alpha = tok(cs, '--t-wave-a', 0.75);
    const col = getComputedStyle(probe).color;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = col; ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // Isometric projection: x runs down-right, y runs up-right, z is height.
    const s = Math.min(W / 300, H / 220);
    const cx = W / 2, cy = H * 0.58;
    const P = (x, y, z) => [cx + (x - y) * 0.866 * s, cy + (x + y) * 0.5 * s - z * s];

    // Floor grid, fading away from the centre.
    const G = 120, step = G * 2 / (dens * 2);
    ctx.lineWidth = 1;
    for (let i = -dens * 2; i <= dens * 2; i++) {
      const k = i * step / 2;
      for (const dir of [0, 1]) {
        for (let j = -dens * 2; j < dens * 2; j++) {
          const a = j * step / 2, b = (j + 1) * step / 2;
          const [x1, y1] = dir ? [k, a] : [a, k], [x2, y2] = dir ? [k, b] : [b, k];
          const d = Math.hypot((x1 + x2) / 2, (y1 + y2) / 2) / G;
          const o = Math.max(0, 1 - d) ** 2 * 0.16 * alpha;
          if (o < 0.005) continue;
          ctx.globalAlpha = o; ctx.beginPath();
          const p1 = P(x1, y1, 0), p2 = P(x2, y2, 0);
          ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        }
      }
    }

    // The sheet: length along x, width along y, a travelling wave along x.
    const L = 150, Wd = 56, NX = 60, NY = Math.max(3, Math.round(dens / 2));
    const z = (x) => amp * 0.5 * (1 + Math.sin(x / L * Math.PI * 2 * len - t * 1.6)) * Math.sin(Math.PI * (x + L / 2) / L) ** 0.6;
    const pts = [];
    for (let i = 0; i <= NX; i++) { const x = -L / 2 + L * i / NX; pts.push([x, z(x)]); }
    const line = (yy, a, w) => {
      ctx.globalAlpha = a; ctx.lineWidth = w; ctx.beginPath();
      pts.forEach(([x, zz], i) => { const p = P(x, yy, zz); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      ctx.stroke();
    };
    // cross lines across the width (faint)
    for (let i = 0; i <= NX; i += Math.max(1, Math.round(NX / (dens + 4)))) {
      const [x, zz] = pts[i], a = P(x, -Wd / 2, zz), b = P(x, Wd / 2, zz);
      ctx.globalAlpha = alpha * 0.22; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    // lines along the length (faint), then the two edges (bright)
    for (let j = 1; j < NY; j++) line(-Wd / 2 + Wd * j / NY, alpha * 0.25, 1);
    line(-Wd / 2, alpha, 1.3); line(Wd / 2, alpha, 1.3);
    // end caps
    [pts[0], pts[NX]].forEach(([x, zz]) => {
      const a = P(x, -Wd / 2, zz), b = P(x, Wd / 2, zz);
      ctx.globalAlpha = alpha; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    });
    ctx.globalAlpha = 1;

  }
  requestAnimationFrame(frame);
})();

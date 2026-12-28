// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Isometric wave beside the title on the front page: a wire-frame sheet that keeps moving,
// rises towards the pointer and glows near it, and ripples where the pointer moves over it (or where it is tapped).
// With "reduce motion" switched on (or <html data-motion="off">) it is drawn once and stays still.
// Hidden with <html data-herovis="off"> (style.css).
(() => {
  const box = document.querySelector('.hero-vis');
  if (!box) return;
  const cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
  const L = 170, Wd = 96, NX = 40, NY = 16, AMP = 20;      // sheet length, width, grid lines, wave height
  let W = 0, H = 0, dpr = 1, s = 1, cx = 0, cy = 0, t = 0, last = performance.now();
  let txt = '#ecebe6', amb = '#f0a05a', onScreen = true;
  const ptr = {x: 0, y: 0, tx: 0, ty: 0, on: 0, want: 0, sx: 0, sy: 0};   // pointer in sheet units (eased) and in pixels
  let ripples = [], lastRipple = 0;                          // ripples only start under the pointer, never by themselves

  /* Read a CSS colour variable as a colour the canvas understands. */
  function colour(name) { const e = document.createElement('i'); e.style.color = `var(${name})`; box.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; }
  /* Match the canvas to its on-screen size, then fit the sheet inside it. */
  function size() {
    const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    s = Math.min(W / ((L + Wd) * .866 + 8), H / ((L + Wd) * .5 + AMP * 3.4)); cx = W / 2; cy = H / 2 + AMP * s * .5;
    txt = colour('--txt'); amb = colour('--acc');   // the glow uses the page's accent colour
    if (still) draw();
  }
  new ResizeObserver(size).observe(cv);
  new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; }).observe(cv);
  /* Isometric projection: x runs down-right, y runs up-right, z is height. */
  const P = (x, y, z) => [cx + (x - y) * .866 * s, cy + (x + y) * .5 * s - z * s];
  /* A screen point to sheet units (on the floor, z = 0). */
  function toSheet(px, py) { const u = (px - cx) / (.866 * s), v = (py - cy) / (.5 * s); return [(u + v) / 2, (v - u) / 2]; }
  function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  addEventListener('pointermove', e => { if (!cv.isConnected) return; const [px, py] = local(e); [ptr.tx, ptr.ty] = toSheet(px, py); ptr.sx = px; ptr.sy = py;
    ptr.want = px > -W * .6 && px < W * 1.2 && py > -H * .4 && py < H * 1.4 ? 1 : 0;
    // hovering over the picture itself: a small ripple under the pointer, at most one every 1.4 seconds
    if (e.target === cv && t - lastRipple > 1.4) { ripples.push({x: ptr.tx, y: ptr.ty, t0: t, amp: 3.5}); lastRipple = t; } }, {passive: true});
  document.addEventListener('pointerleave', () => { ptr.want = 0; });
  cv.addEventListener('pointerdown', e => { const [px, py] = local(e); const [x, y] = toSheet(px, py); ripples.push({x, y, t0: t, amp: 7}); lastRipple = t; });

  /* Height of the sheet at (x, y): a travelling wave, a bump under the pointer, and any ripples. */
  function z(x, y) {
    const edge = Math.sin(Math.PI * (x + L / 2) / L) ** .6;
    let h = AMP * .5 * (1 + Math.sin(x / L * Math.PI * 2 - t * 1.1 + y * .012)) * edge + 2.5 * Math.sin(y / Wd * Math.PI * 2 + t * .7) * edge;
    if (ptr.on > .01) { const d2 = (x - ptr.x) ** 2 + (y - ptr.y) ** 2; h += ptr.on * 6 * Math.exp(-d2 / 1400); }      // a gentle rise under the pointer
    for (const r of ripples) { const age = t - r.t0, d = Math.hypot(x - r.x, y - r.y), k = d - age * 55; h += r.amp * Math.cos(k * .16) * Math.exp(-k * k / 500) * Math.exp(-age * .9); }
    return h;
  }
  /* Draw the sheet: faint lines both ways, bright edges, amber near the pointer. */
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineJoin = ctx.lineCap = 'round';
    let stroke = txt;
    if (ptr.on > .02) { const g = ctx.createRadialGradient(ptr.sx, ptr.sy, 0, ptr.sx, ptr.sy, 150 * Math.max(1, s / 2)); g.addColorStop(0, amb); g.addColorStop(1, txt); stroke = g; }
    ctx.strokeStyle = stroke;
    const hs = []; for (let i = 0; i <= NX; i++) { hs.push([]); for (let j = 0; j <= NY; j++) hs[i].push(z(-L / 2 + L * i / NX, -Wd / 2 + Wd * j / NY)); }
    const pt = (i, j) => P(-L / 2 + L * i / NX, -Wd / 2 + Wd * j / NY, hs[i][j]);
    const path = (n, f, a, w) => { ctx.globalAlpha = a; ctx.lineWidth = w; ctx.beginPath(); for (let k = 0; k <= n; k++) { const p = f(k); k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke(); };
    for (let i = 0; i <= NX; i += 2) path(NY, j => pt(i, j), i === 0 || i === NX ? .9 : .2 + ptr.on * .06, i === 0 || i === NX ? 1.4 : 1);
    for (let j = 0; j <= NY; j += 2) path(NX, i => pt(i, j), j === 0 || j === NY ? .9 : .26 + ptr.on * .06, j === 0 || j === NY ? 1.4 : 1);
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!cv.isConnected) { last = now; return; }   // another screen is showing: wait until the front page is back
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!W || !onScreen) return;
    t += dt; ptr.on += (ptr.want - ptr.on) * .035; ptr.x += (ptr.tx - ptr.x) * .045; ptr.y += (ptr.ty - ptr.y) * .045;   // follow the pointer slowly
    ripples = ripples.filter(r => t - r.t0 < 6);
    draw();
  }
  size();
  if (!still) requestAnimationFrame(frame);
})();

// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
/* Draw the zoomable isometric data centre on a canvas and return controls for it.
 * @param {HTMLElement} root  element holding a <canvas>
 * @param {Object} [opts]  {hiding: bool (Developer page), checks: bool (Regulator page), notes: {id: [title, text]},
 *                          onStop(n), onPhase(v), start: number, phaseWords: [str, str],
 *                          onPanel(items): on phones, receives the text that desktop draws inside the picture}
 * @returns {Object}  {go(n), show(id), setPhase(v), stop (getter), count}
 * Uses: CanvasRenderingContext2D, ResizeObserver, requestAnimationFrame, a display list L (array of
 *       {depth, draw function, bb bounding box, lod}).
 *
 * Pseudocode:
 *   set up the canvas, colours (object C) and the isometric projection iso()
 *   build the display list: ground, power yard, halls, racks, servers, chips, plus the extra
 *       shapes each trick or check needs; sort it by depth (back to front)
 *   STOPS = camera framings: 4 briefing levels, or one frame per trick (FRAMES) / check (RFRAMES)
 *   every animation frame: frame(now)
 *   return the control object
 */
function mountDCZoom(root, opts = {}) {
  const cv = root.querySelector('canvas'), ctx = cv.getContext('2d');
  const C = {bg: '#0d0e10', ln: '#cfcdc4', dim: '#4a4945', f0: '#111215', f1: '#16171a', f2: '#1c1d21', led: '#8a8880', chip: '#e8e6df', chipF: '#e8e6df', txt: '#b4b2a9', hud: '#f1efe8', exp: '#8a8880', gpu: '#85B7EB', cpu: '#EF9F27', hide: '#F0997B'};
  const DEV = !!opts.hiding, REG = !!opts.checks, BRIEF = !DEV && !REG;   // briefing, Developer page, Regulator page
  const NET = BRIEF && !!opts.network, O = NET ? 1 : 0;      // briefing with the extra first stop (the network); O shifts the other stops along by one
  const NETC = matchMedia('(max-width: 760px)').matches ? [-66, 66] : [-100, 100], NETH = 15;   // network stop: centre and half-width of the device shore (world units); nearer on a phone, so everything is larger
  const K = Math.cos(Math.PI / 6), S0 = 12;                  // base: 1 world unit = 12px at zoom 1
  /* Project a 3D point to 2D isometric screen coordinates.
   * @param {number} x, y, z  world position (z = height, default 0)
   * @returns {number[]}  [screenX, screenY]
   */
  const iso = (x, y, z = 0) => [(x - y) * K * S0, (x + y) * 0.5 * S0 - z * S0];
  // Phones: the picture is too small to hold text boxes, so they are collected in P (an array of items, rebuilt
  // each frame) and handed to opts.onPanel, which shows them as normal text under the picture. P is null on desktop.
  const PHONE = matchMedia('(max-width: 760px)');
  let P = null, panelKey = '', onScreen = true;
  new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; }).observe(cv);   // pause drawing when scrolled away
  let W = 0, H = 0, dpr = 1;
  let FS = 11;                                        // label size in the picture: the page's small text size
  /* Match the canvas to its on-screen size and pixel density (devicePixelRatio), and read the label font size. */
  function size() { FS = parseFloat(getComputedStyle(cv).fontSize) || 11; const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  new ResizeObserver(size).observe(cv);

  // ---------- scene: a display list sorted back to front ----------
  const L = [];
  /* Add a shape to the display list.
   * @param {number} depth  sort key (bigger = drawn later, in front)
   * @param {Function} draw  draws the shape
   * @param {number[]} bb  bounding box [x0, y0, x1, y1], used to skip off-screen shapes
   * @param {number} [lod=0]  minimum zoom at which it is drawn
   */
  const add = (depth, draw, bb, lod = 0) => L.push({depth, draw, bb, lod});
  /* The three visible faces of a box, projected.
   * @returns {Object}  {left, right, top}, each an array of 4 [x, y] points
   */
  function boxPts(x, y, z, w, d, h) { return {
    left: [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)],
    right: [iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h)],
    top: [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)]}; }
  /* Bounding box of a list of points.
   * @param {number[][]} pts
   * @returns {number[]}  [minX, minY, maxX, maxY]
   */
  const bbOf = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; pts.forEach(([px, py]) => { a = Math.min(a, px); b = Math.min(b, py); c = Math.max(c, px); d = Math.max(d, py); }); return [a, b, c, d]; };
  /* Draw a closed polygon.
   * @param {number[][]} pts  screen points
   * @param {string} [fill]  CSS colour, or null for none
   * @param {string} [stroke]  CSS colour, or null for none
   */
  function poly(pts, fill, stroke) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } }
  /* Draw a line through points.
   * @param {number[][]} pts
   * @param {string} col  CSS colour
   */
  function line(pts, col) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.strokeStyle = col; ctx.stroke(); }
  /* Add an isometric box to the scene.
   * @param {number} x, y, z, w, d, h  position and size in world units
   * @param {Object} [o]  {extra: function drawing detail on top, topFill, bias, lod}
   * Uses: boxPts(), add(), poly().
   */
  function box(x, y, z, w, d, h, o = {}) {
    const p = boxPts(x, y, z, w, d, h), extra = o.extra;
    add(x + w + y + d + z * 0.01 + (o.bias || 0), () => { poly(p.left, C.f1, C.ln); poly(p.right, C.f2, C.ln); poly(p.top, o.topFill || C.f0, C.ln); if (extra) extra(); }, bbOf([...p.left, ...p.right, ...p.top]), o.lod || 0);
  }
  /* Add an upright cylinder (tank or cooling unit).
   * @param {number} x, y, z, r, h  position, radius and height
   * @param {Object} [o]  {fan: bool}
   */
  function cyl(x, y, z, r, h, o = {}) {           // upright cylinder (tank, cooling fan housing)
    const c0 = iso(x, y, z), c1 = iso(x, y, z + h), rx = r * 1.2247 * S0, ry = r * 0.7071 * S0;
    add(x + y + r * 2, () => {
      ctx.beginPath(); ctx.moveTo(c0[0] - rx, c0[1]); ctx.ellipse(c0[0], c0[1], rx, ry, 0, Math.PI, 0, true); ctx.lineTo(c1[0] + rx, c1[1]); ctx.ellipse(c1[0], c1[1], rx, ry, 0, 0, Math.PI, true); ctx.closePath(); ctx.fillStyle = C.f1; ctx.fill(); ctx.strokeStyle = C.ln; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(c1[0], c1[1], rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = C.f0; ctx.fill(); ctx.stroke();
      if (o.fan) { ctx.beginPath(); ctx.ellipse(c1[0], c1[1], rx * .6, ry * .6, 0, 0, Math.PI * 2); ctx.strokeStyle = C.dim; ctx.stroke(); }
    }, [c1[0] - rx, c1[1] - ry, c0[0] + rx, c0[1] + ry]);
  }
  /* Draw a fan (two ellipses) at a point.
   * @param {number} x, y, z, r
   */
  const fan = (x, y, z, r) => { const c = iso(x, y, z); ctx.beginPath(); ctx.ellipse(c[0], c[1], r * 1.2247 * S0, r * .7071 * S0, 0, 0, Math.PI * 2); ctx.strokeStyle = C.ln; ctx.stroke(); ctx.beginPath(); ctx.ellipse(c[0], c[1], r * .5 * 1.2247 * S0, r * .5 * .7071 * S0, 0, 0, Math.PI * 2); ctx.strokeStyle = C.dim; ctx.stroke(); };
  /* Add a flat polygon (floor, road, wall).
   * @param {number[][]} pts3  3D points
   * @param {string} fill, stroke  colours
   * @param {number} depth
   */
  const flat = (pts3, fill, stroke, depth) => { const p = pts3.map(q => iso(...q)); add(depth, () => poly(p, fill, stroke), bbOf(p)); };
  /* Add a line (fence, cable, grid line).
   * @param {number[][]} pts3  3D points
   * @param {string} col
   * @param {number} depth
   * @param {number} [lod]
   */
  const wire = (pts3, col, depth, lod = 0) => { const p = pts3.map(q => iso(...q)); add(depth, () => line(p, col), bbOf(p), lod); };

  // Ground and perimeter
  flat([[-22, -13, 0], [30, -13, 0], [30, 22, 0], [-22, 22, 0]], '#0f1012', null, -100);
  for (let i = -22; i <= 30; i += 2) wire([[i, -13, 0], [i, 22, 0]], '#18191c', -99);
  for (let j = -13; j <= 22; j += 2) wire([[-22, j, 0], [30, j, 0]], '#18191c', -99);
  wire([[-20, -11, 0], [28, -11, 0], [28, 20, 0], [-20, 20, 0], [-20, -11, 0]], C.dim, -98);          // fence
  flat([[-22, 12.5, 0], [-20, 12.5, 0], [-20, 14, 0], [-22, 14, 0]], C.f1, null, -97);                 // gate road
  flat([[-20, 12.5, 0], [-2, 12.5, 0], [-2, 14, 0], [-20, 14, 0]], '#141518', C.dim, -97);

  /* Add an electricity pylon at (x, y). */
  function pylon(x, y) { const b = [iso(x - .4, y, 0), iso(x + .4, y, 0)], t = iso(x, y, 6), a = [iso(x - 1.3, y, 5), iso(x + 1.3, y, 5)], a2 = [iso(x - 1, y, 3.8), iso(x + 1, y, 3.8)], m = [iso(x - .2, y, 3), iso(x + .2, y, 3)];
    add(x + y, () => { line([b[0], m[0], t, m[1], b[1]], C.ln); line([b[0], m[1]], C.dim); line([b[1], m[0]], C.dim); line(a, C.ln); line(a2, C.ln); }, bbOf([...b, t, ...a])); }
  pylon(-21, -9); pylon(-17, -9);
  wire([[-22.3, -9, 5], [-18.3, -9, 5], [-14, -8.2, 2.4]], C.dim, -9); wire([[-19.7, -9, 5], [-15.7, -9, 5], [-12, -8.2, 2.4]], C.dim, -9);
  flat([[-15, -10, 0], [-7, -10, 0], [-7, -4, 0], [-15, -4, 0]], '#131417', C.dim, -90);              // gravel yard
  for (let i = 0; i < 3; i++) box(-14.2 + i * 2.4, -9.2, 0, 1.6, 1.2, 1.4, {extra: () => { for (let k = 0; k < 5; k++) line([iso(-14.2 + i * 2.4 + .2 + k * .3, -8, .15), iso(-14.2 + i * 2.4 + .2 + k * .3, -8, 1.2)], C.dim); }});
  for (let i = 0; i < 4; i++) { const x = -14 + i * 2; wire([[x, -6, 0], [x, -6, 2.2], [x + 2, -6, 2.2], [x + 2, -6, 0]], C.ln, x - 6 + 4); }
  // Generator yard and fuel tanks
  for (let i = 0; i < 8; i++) box(-4 + i * 1.8, -9.5, 0, 1.3, 2.4, 1.2, {extra: () => { const a = iso(-4 + i * 1.8 + .65, -8.6, 1.2), b = iso(-4 + i * 1.8 + .65, -8.6, 2); line([a, b], C.ln); }});
  for (let i = 0; i < 3; i++) cyl(13 + i * 2.2, -8.5, 0, .8, 1.8);
  // Cable trays from substation to halls
  wire([[-7, -5.2, .3], [-1, -5.2, .3], [-1, -1, .3]], C.ln, -2); wire([[-7, -4.8, .3], [-1.4, -4.8, .3], [-1.4, -1, .3]], C.ln, -2);
  // Office block
  box(-14, 2, 0, 5, 4, 2.2, {extra: () => { for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) { const x = -14 + .35 + k * .78; line([iso(x, 6, .5 + r * .9), iso(x + .4, 6, .5 + r * .9)], C.dim); } }});
  // Parking
  for (let k = 0; k < 8; k++) wire([[-12 + k * 1.1, 8.5, 0], [-12 + k * 1.1, 10.5, 0]], C.dim, -50);

  /* Add a roofed data hall with rows of rooftop chillers.
   * @param {number} x, y, w, d  position and size
   */
  function roofedHall(x, y, w, d) {
    box(x, y, 0, w, d, 2.4);
    for (let i = 0; i < Math.floor(w / 1.6); i++) for (let j = 0; j < Math.floor(d / 2.6); j++) box(x + .4 + i * 1.6, y + .5 + j * 2.6, 2.4, 1.1, 1.8, .45, {extra: () => { fan(x + .95 + i * 1.6, y + 1.05 + j * 2.6, 2.85, .3); fan(x + .95 + i * 1.6, y + 1.85 + j * 2.6, 2.85, .3); }, bias: 40});
  }
  roofedHall(0, 11, 13, 8);
  roofedHall(15, 0, 12, 8);
  // Cooling plant
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) cyl(17 + i * 2.4, 12 + j * 2.8, 0, .9, 1.6, {fan: true});
  wire([[16, 13, .6], [13.2, 13, .6], [13.2, 8.3, .6]], C.ln, 21); wire([[16, 13.5, .4], [12.8, 13.5, .4], [12.8, 8.3, .4]], C.ln, 21);

  // Hall A: roof cut away so the racks show
  const HX = 0, HY = 0, HW = 13, HD = 8, HH = 2.4;
  flat([[HX, HY, 0], [HX + HW, HY, 0], [HX + HW, HY + HD, 0], [HX, HY + HD, 0]], C.f0, C.ln, 0.5);
  for (let i = 1; i < HW * 2; i++) wire([[HX + i / 2, HY, 0], [HX + i / 2, HY + HD, 0]], '#1b1c20', 0.6, 2);
  for (let j = 1; j < HD * 2; j++) wire([[HX, HY + j / 2, 0], [HX + HW, HY + j / 2, 0]], '#1b1c20', 0.6, 2);
  flat([[HX, HY, 0], [HX + HW, HY, 0], [HX + HW, HY, HH], [HX, HY, HH]], C.f2, C.ln, 0.7);
  flat([[HX, HY, 0], [HX, HY + HD, 0], [HX, HY + HD, HH], [HX, HY, HH]], C.f1, C.ln, 0.7);
  const RW = .6, RD = .6, RH = 1.5, ROWS = 4, COLS = 15;
  /* Floor position of a rack.
   * @param {number} r  row
   * @param {number} c  column
   * @returns {number[]}  [x, y]
   */
  const rackAt = (r, c) => [HX + .7 + c * .78, HY + .9 + r * 1.75];
  const MOVED = [[2, 12], [2, 13], [2, 14]];        // Developer page: racks that get driven to the secret site
  const SEL = {r: 3, c: 10}; const [SX, SY] = rackAt(SEL.r, SEL.c);
  const U = 9;                                  // servers per rack
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const [x, y] = rackAt(r, c), sel = r === SEL.r && c === SEL.c;
    if ((DEV || REG) && MOVED.some(([a, b]) => a === r && b === c)) continue;
    box(x, y, 0, RW, RD, RH, {extra: () => {
      if (zoom < 3) { for (let k = 0; k < 4; k++) { const z = .2 + k * .32; line([iso(x + .06, y + RD, z), iso(x + RW - .06, y + RD, z)], C.dim); } return; }
      for (let k = 0; k < U; k++) {                     // servers in the rack
        const z = .12 + k * .15; if (sel && k === 4) continue;
        poly([iso(x + .04, y + RD, z), iso(x + RW - .04, y + RD, z), iso(x + RW - .04, y + RD, z + .12), iso(x + .04, y + RD, z + .12)], C.f2, C.dim);
        const l = iso(x + RW - .1, y + RD, z + .06), q = Math.max(.2, .9 / zoom); ctx.fillStyle = C.led; ctx.fillRect(l[0] - q / 2, l[1] - q / 2, q, q);
      }
    }});
  }
  // Overhead cable trays
  for (let r = 0; r < ROWS; r++) { const y = HY + .9 + r * 1.75 + RD / 2; wire([[HX + .4, y, 2], [HX + HW - .4, y, 2]], C.dim, HX + HW + y + 1, 1); }
  // Front walls kept low so the floor shows
  flat([[HX, HY + HD, 0], [HX + HW, HY + HD, 0], [HX + HW, HY + HD, .4], [HX, HY + HD, .4]], C.f1, C.ln, HX + HW + HY + HD + .1);
  flat([[HX + HW, HY, 0], [HX + HW, HY + HD, 0], [HX + HW, HY + HD, .4], [HX + HW, HY, .4]], C.f2, C.ln, HX + HW + HY + HD + .1);

  // The pulled-out server tray with its chips (drawn after the selected rack)
  const TZ = .12 + 4 * .15, TX = SX + .04, TW = RW - .08, TY = SY + RD, TD = .55;   // tray slides out towards the viewer (+y)
  const GX = TX + .2, GY = TY + .035;                // where an unregistered chip sits on the board
  const GPU = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) GPU.push({x: TX + .025 + i * .097, y: TY + .2 + j * .15, w: .075, d: .11, j});
  const HI = 6, CH = 5;                              // CH: the chip the briefing zooms into                                      // the chip singled out in the logs and registry frames
  add(SX + RW + TY + TD + .05, () => {
    if (zoom < (DEV ? 4 : 10)) return;          // the slid-out server appears from the server view on
    const p = boxPts(TX, TY, TZ, TW, TD, .02); poly(p.left, C.f1, C.ln); poly(p.right, C.f2, C.ln); poly(p.top, '#14161a', C.ln);
    // board traces, CPUs and memory
    for (let k = 0; k < 6; k++) line([iso(TX + .03, TY + .04 + k * .025, TZ + .021), iso(TX + TW - .03, TY + .04 + k * .025, TZ + .021)], '#24262b');
    for (let i = 0; i < 2; i++) { const b = boxPts(TX + .08 + i * .26, TY + .05, TZ + .02, .1, .08, .012); poly(b.left, C.f1, C.cpu); poly(b.right, C.f2, C.cpu); poly(b.top, 'rgba(239,159,39,.18)', C.cpu); }
    // chips with heatsinks
    GPU.forEach((g, n) => {
      const mark = (DEV && n === HI && (focus === 'edit' || focus === 'unreg')) || (REG && n === HI && focus === 'logs' && ph > .5), col = mark ? C.hide : C.gpu;
      const b = boxPts(g.x, g.y, TZ + .02, g.w, g.d, .03); ctx.save(); if (mark && focus === 'unreg' && ph > .5) ctx.setLineDash([2 / zoom, 2 / zoom]);
      poly(b.left, C.f1, col); poly(b.right, C.f2, col); poly(b.top, mark ? 'rgba(240,153,123,.16)' : 'rgba(133,183,235,.14)', col); ctx.restore();
      if (BRIEF && n === CH && zoom > 110) {    // close-up: the processor die and its memory stacks
        const z = TZ + .0505, P = (u, v) => iso(g.x + u * g.w, g.y + v * g.d, z);
        poly([P(.3, .28), P(.7, .28), P(.7, .72), P(.3, .72)], 'rgba(133,183,235,.22)', C.gpu);
        for (let k = 1; k < 6; k++) { line([P(.3 + k * .4 / 6, .28), P(.3 + k * .4 / 6, .72)], 'rgba(133,183,235,.35)'); line([P(.3, .28 + k * .44 / 6), P(.7, .28 + k * .44 / 6)], 'rgba(133,183,235,.35)'); }
        [[.1, .28], [.1, .52], [.78, .28], [.78, .52]].forEach(([u, v]) => poly([P(u, v), P(u + .12, v), P(u + .12, v + .2), P(u, v + .2)], C.f2, C.gpu));
      } else for (let f = 1; f < 6; f++) line([iso(g.x + f * g.w / 6, g.y, TZ + .05), iso(g.x + f * g.w / 6, g.y + g.d, TZ + .05)], C.dim);
      const t = iso(g.x + g.w / 2, g.y + g.d / 2, TZ + .051);
      ctx.save(); ctx.globalAlpha = (BRIEF && n === CH && zoom > 110 ? .12 : .5) * work; ctx.fillStyle = C.gpu; ctx.beginPath(); ctx.ellipse(t[0], t[1], g.w * .3 * S0, g.w * .18 * S0, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
  }, bbOf([iso(TX, TY, TZ), iso(TX + TW, TY + TD, TZ)]));

  // ---------- hiding techniques (Developer page only) ----------
  const HL = {};                                  // trick id -> highlight amount (eased)
  /* Highlight amount for a trick or check.
   * @param {string} id
   * @returns {number}  1 if it is the current frame's (or always on the briefing), else 0
   */
  const hl = id => (DEV || REG ? (focus === id ? 1 : 0) : 1);   // Developer page: one technique per frame
  /* Add a dashed orange box shown only in one trick's frame.
   * @param {number} x, y, z, w, d, h
   * @param {string} id  trick id
   * @param {Function} [alpha]  returns extra opacity 0-1
   */
  function ghost(x, y, z, w, d, h, id, alpha = () => 1) {
    const p = boxPts(x, y, z, w, d, h);
    add(x + w + y + d + z * .01 + .02, () => { if (!opts.hiding) return; const a = hl(id) * alpha(); if (a < .01) return; ctx.save(); ctx.globalAlpha = a; ctx.setLineDash([4 / zoom, 3 / zoom]);
      [p.left, p.right, p.top].forEach(f => poly(f, 'rgba(240,153,123,.07)', C.hide)); ctx.restore(); }, bbOf([...p.left, ...p.right, ...p.top]));
  }
  /* Add a rack drawn solid orange or as an empty dashed gap.
   * @param {number} x, y  position
   * @param {number} depthBias
   * @param {Function} alpha  returns opacity 0-1
   * @param {boolean} dashed
   * @param {string|Function} [col]  outline colour
   * @param {string} [top]  top-face fill
   */
  function rackBox(x, y, depthBias, alpha, dashed, col = C.hide, top = 'rgba(240,153,123,.18)') {   // an orange-outlined rack, solid or as an empty dashed spot
    const p = boxPts(x, y, 0, RW, RD, RH);
    add(x + RW + y + RD + depthBias, () => { const a = alpha(); if (a < .01) return; ctx.save(); ctx.globalAlpha = a; if (dashed) ctx.setLineDash([3 / zoom, 2 / zoom]); const cl = typeof col === 'function' ? col() : col;
      poly(p.left, dashed ? null : C.f1, cl); poly(p.right, dashed ? null : C.f2, cl); poly(p.top, dashed ? null : top, cl); ctx.restore(); }, bbOf([...p.left, ...p.right, ...p.top]));
  }
  if (REG) {
    const hp = boxPts(31.5, 8.5, 0, 5, 3.6, 2);          // a hidden data centre, for the intelligence frame
    add(31.5 + 5 + 8.5 + 3.6, () => { if (focus !== 'intel') return; const spotted = ph > .5; ctx.save(); ctx.setLineDash([4 / zoom, 3 / zoom]);
      [hp.left, hp.right, hp.top].forEach(f => poly(f, spotted ? 'rgba(240,153,123,.08)' : 'rgba(207,205,196,.03)', spotted ? C.hide : '#6f6d66')); ctx.restore(); }, bbOf([...hp.left, ...hp.right, ...hp.top]));
    MOVED.forEach(([rr, c]) => { const [x, y] = rackAt(rr, c);
      rackBox(x, y, 0, () => focus === 'reg' ? 0 : 1, false, C.ln, C.f0);                     // ordinary racks elsewhere
      rackBox(x, y, .001, () => focus === 'reg' ? 1 : 0, true, () => ph > .5 ? C.hide : '#6f6d66'); });  // gaps where racks were moved out
    const mp = boxPts(-4.4, -5.75, 0, .9, .7, .8);
    add(-4.4 + .9 - 5.75 + .7 + 2, () => { const a = hl('pow') * ph; if (a < .01) return; ctx.save(); ctx.globalAlpha = a;
      poly(mp.left, C.f1, C.hud); poly(mp.right, C.f2, C.hud); poly(mp.top, C.f0, C.hud);
      const d = iso(-4.4, -5.4, .45); ctx.beginPath(); ctx.ellipse(d[0], d[1], 3, 2.4, 0, 0, Math.PI * 2); ctx.strokeStyle = C.hud; ctx.stroke(); ctx.restore(); }, bbOf([...mp.left, ...mp.right, ...mp.top]));
  }
  if (opts.hiding) {
    const on = id => () => hl(id);
    // 4 · Move to a secret site: the racks leave the hall (dashed gaps) and reappear at the secret site
    ghost(31.5, 0, 0, 4.2, 3, 1.6, 'relocate');
    MOVED.forEach(([rr, c], k) => { const [x, y] = rackAt(rr, c);
      rackBox(x, y, .001, () => hl('relocate') ? 1 - ph : 0, false);
      rackBox(x, y, .001, () => hl('relocate') * ph, true);
      rackBox(32.1 + k * 1.1, 1, .5, () => hl('relocate') * ph, false); });
    const tp = [[13, 4.4, .25], [14.4, 4.4, .25], [14.4, 9.6, .25], [29, 9.6, .25], [29, 1.5, .25], [31.5, 1.5, .25]].map(q => iso(...q));
    add(40, () => { const a = hl('relocate') * ph; if (a < .01) return; ctx.save(); ctx.globalAlpha = a; ctx.setLineDash([5 / zoom, 4 / zoom]); line(tp, C.hide); ctx.restore(); }, bbOf(tp));
    // 5 · Hidden data centre: an empty plot, then a building full of unregistered chips
    ghost(31.5, 8.5, 0, 5, 3.6, 2, 'hidden', () => ph);
    add(37, () => { const a = hl('hidden') * (1 - ph); if (a < .01) return; const q = [iso(31.5, 8.5), iso(36.5, 8.5), iso(36.5, 12.1), iso(31.5, 12.1)];
      ctx.save(); ctx.globalAlpha = a * .7; ctx.setLineDash([2 / zoom, 4 / zoom]); poly(q, null, '#6f6d66'); ctx.restore(); }, bbOf([iso(31.5, 8.5), iso(36.5, 12.1)]));
    // 6 · Rent cloud compute: an ordinary cloud provider, then the same provider renting to the developer's front companies
    const cc = iso(24, -13, 6), CS = 2.2;
    add(-5, () => { const a = hl('cloud'); if (a < .01) return; const rented = ph > .5; ctx.save(); ctx.globalAlpha = a; ctx.setLineDash(rented ? [4 / zoom, 3 / zoom] : []); ctx.strokeStyle = rented ? C.hide : C.ln;
      ctx.fillStyle = rented ? 'rgba(240,153,123,.08)' : 'rgba(207,205,196,.04)'; ctx.beginPath(); ctx.moveTo(cc[0], cc[1]); ctx.arc(cc[0] + 16 * CS, cc[1] - 8 * CS, 13 * CS, Math.PI, 0); ctx.arc(cc[0] + 38 * CS, cc[1] - 2 * CS, 10 * CS, -Math.PI / 2, Math.PI / 2); ctx.lineTo(cc[0], cc[1] + 8 * CS); ctx.arc(cc[0], cc[1], 8 * CS, Math.PI / 2, -Math.PI / 2); ctx.fill(); ctx.stroke(); ctx.restore(); }, [cc[0] - 20 * CS, cc[1] - 22 * CS, cc[0] + 50 * CS, cc[1] + 10 * CS]);
  }

  L.sort((a, b) => a.depth - b.depth);

  // ---------- stops ----------
  /* Camera framing for a rectangle of the ground.
   * @param {number} x0, y0, x1, y1  world rectangle
   * @param {number} [pad=1]  extra margin factor
   * @returns {Object}  {cx, cy, w, h}
   */
  /* The subsea cable's path, in projected (screen-space, before the camera) coordinates.
   * @returns {Object}  {a: shore corner by the devices, b: the data centre's corner, dip: how far the cable sinks, mid: its lowest point}
   */
  function netCable() { const a = iso(NETC[0] + NETH, NETC[1] - NETH), b = iso(-22, 22), dip = (b[0] - a[0]) * .26; return {a, b, dip, mid: [(a[0] + b[0]) / 2, a[1] + dip * .75]}; }
  /* Draw the network scene (briefing only): a shore with a laptop and a phone, the sea, and a cable to the data centre.
   * It fades out as the camera zooms in to the data centre, so the same picture carries on into the next stop.
   * Uses: iso(), poly(), netCable(), zoomFor(), the camera's current zoom.
   *
   * Pseudocode:
   *   alpha = 1 at the network stop's zoom, 0 at the facility stop's zoom; if alpha is 0: return
   *   draw the shore slab, the laptop (base + screen) and the phone
   *   draw the seabed curve, three rows of waves, then the cable as a moving dashed line
   */
  function drawNet() {
    const zn = zoomFor(NETSTOP), zf = zoomFor(BASE[0]), al = Math.max(0, Math.min(1, (zf - zoom) / (zf - zn) * 1.6));
    if (al < .01) return;
    const [cx0, cy0] = NETC, h = NETH, q = pts => pts.map(p => iso(...p)), blue = 'rgba(133,183,235,.16)';
    const slab = (x, y, z, w, d, ht, top) => { const p = boxPts(x, y, z, w, d, ht); poly(p.left, C.f1, C.ln); poly(p.right, C.f2, C.ln); poly(p.top, top || C.f0, C.ln); };
    ctx.save(); ctx.globalAlpha = al; ctx.lineWidth = 1 / zoom;
    const {a, b, dip} = netCable(), drop = 1.4 * S0;
    // seabed, then waves that get shorter with depth
    ctx.strokeStyle = C.dim; ctx.beginPath(); ctx.moveTo(a[0], a[1] + drop); ctx.bezierCurveTo(a[0] + (b[0] - a[0]) * .2, a[1] + dip + drop * 2, b[0] - (b[0] - a[0]) * .2, a[1] + dip + drop * 2, b[0], b[1] + drop); ctx.stroke();
    [[.02, .55], [.1, .35], [.2, .22]].forEach(([inset, o], i) => { const x0 = a[0] + (b[0] - a[0]) * inset, x1 = b[0] - (b[0] - a[0]) * inset, y = a[1] + (2.4 + i * 2.6) * S0;
      ctx.globalAlpha = al * o; ctx.strokeStyle = C.gpu; ctx.beginPath(); for (let x = x0; x <= x1; x += S0 * .5) { const yy = y + Math.sin((x - x0) / (S0 * 1.1)) * S0 * .45; x === x0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); } ctx.stroke(); });
    ctx.globalAlpha = al;
    slab(cx0 - h, cy0 - h, -1.4, h * 2, h * 2, 1.4);                                   // the shore
    slab(cx0 - 9, cy0 - 3, 0, 13, 9, .5);                                              // laptop base
    poly(q([[cx0 - 9, cy0 - 3, .5], [cx0 + 4, cy0 - 3, .5], [cx0 + 4, cy0 - 3, 9.5], [cx0 - 9, cy0 - 3, 9.5]]), C.f2, C.ln);          // laptop lid
    poly(q([[cx0 - 8, cy0 - 3, 1.5], [cx0 + 3, cy0 - 3, 1.5], [cx0 + 3, cy0 - 3, 8.5], [cx0 - 8, cy0 - 3, 8.5]]), blue, C.gpu);       // its screen
    slab(cx0 + 6, cy0 + 4, 0, 4.5, 8, .4);                                             // phone
    poly(q([[cx0 + 6.6, cy0 + 4.8, .4], [cx0 + 9.9, cy0 + 4.8, .4], [cx0 + 9.9, cy0 + 11.2, .4], [cx0 + 6.6, cy0 + 11.2, .4]]), blue, C.gpu);
    // the cable: from the laptop, over the shore's edge, along the seabed and up to the data centre
    const s0 = iso(cx0 + 4, cy0 + 2, .3), path = () => { ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(a[0] - S0, a[1] + .3 * S0);
      ctx.bezierCurveTo(a[0] + (b[0] - a[0]) * .2, a[1] + dip, b[0] - (b[0] - a[0]) * .2, a[1] + dip, b[0], b[1]); ctx.stroke(); };
    ctx.strokeStyle = C.bg; ctx.lineWidth = 5 / zoom; path();
    ctx.strokeStyle = C.gpu; ctx.lineWidth = 1.6 / zoom; ctx.setLineDash([7 / zoom, 6 / zoom]); ctx.lineDashOffset = -performance.now() / 70 / zoom; path();
    ctx.restore();
  }
  if (NET) L.unshift({depth: -1e6, lod: 0, draw: drawNet, bb: bbOf([iso(NETC[0] - NETH, NETC[1] + NETH), iso(-22, 22), iso(NETC[0], NETC[1] - NETH, 12), [0, netCable().mid[1] + 3 * S0]])});
  const fit = (x0, y0, x1, y1, pad = 1) => { const a = iso(x0, y1), b = iso(x1, y0), c = iso(x1, y1), d = iso(x0, y0); const bb = bbOf([a, b, c, d]); return {cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2 - 10, w: (bb[2] - bb[0]) * pad, h: (bb[3] - bb[1]) * pad}; };
  const trayC = iso(TX + TW / 2, TY + TD / 2, TZ);
  const chipBB = bbOf(GPU.flatMap(g => [iso(g.x, g.y, TZ), iso(g.x + g.w, g.y, TZ), iso(g.x, g.y + g.d, TZ), iso(g.x + g.w, g.y + g.d, TZ)]));
  const chipCam = {cx: (chipBB[0] + chipBB[2]) / 2, cy: (chipBB[1] + chipBB[3]) / 2 - (chipBB[3] - chipBB[1]) * .55, w: (chipBB[2] - chipBB[0]) * 2.1, h: (chipBB[3] - chipBB[1]) * 3.1,
    phone: {cx: (chipBB[0] + chipBB[2]) / 2, cy: (chipBB[1] + chipBB[3]) / 2, w: (chipBB[2] - chipBB[0]) * 1.2, h: (chipBB[3] - chipBB[1]) * 1.5}};   // no text boxes to leave room for
  const BASE = [
    {...fit(-22, -13, 30, 22, .98), cy: iso(4, 4.5)[1] - 34},
    (() => { const c = iso(SX, SY, .8); return {cx: c[0], cy: c[1], w: 150, h: 95}; })(),
    (() => { const b = bbOf([iso(TX, TY, TZ), iso(TX + TW, TY, TZ), iso(TX, TY + TD, TZ), iso(TX + TW, TY + TD, TZ), iso(TX, TY, TZ + .06)]); return {cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, w: (b[2] - b[0]) * 1.35, h: (b[3] - b[1]) * 1.6}; })(),
    (() => { const g = GPU[CH], c = iso(g.x + g.w / 2, g.y + g.d / 2, TZ + .05); return {cx: c[0], cy: c[1] + .2, w: 4.4, h: 2.9}; })(),
  ];
  // Developer page: one numbered frame per hiding technique, each with its own camera shot.
  const FRAMES = [
    {id: 'split', ...chipCam},
    {id: 'edit', ...chipCam},
    {id: 'unreg', ...chipCam},
    {id: 'relocate', ...fit(-1, -3, 37, 11, 1.05)},
    {id: 'hidden', ...fit(18, 2, 38, 15, 1.1)},
    {id: 'cloud', ...fit(-16, -20, 34, 14, 1)},
  ];
  const movedC = iso(...rackAt(2, 13), .8);
  const RFRAMES = [                                  // Regulator page: one frame per check, in the game's order
    {id: 'reg', cx: movedC[0] - 6, cy: movedC[1] + 4, w: 96, h: 62},
    {id: 'pow', ...fit(-17, -11, 13, 9, 1)},
    {id: 'logs', ...chipCam},
    {id: 'snap', ...chipCam},
    {id: 'ins', ...fit(-19, -1, -3, 13, 1.1)},
    {id: 'intel', ...fit(12, -6, 38, 15, 1.05)},
  ];
  const FR = DEV ? FRAMES : REG ? RFRAMES : null;
  // Network stop: far enough out to see a laptop and phone on another shore, the sea, and this data centre.
  const NETSTOP = (() => { const l = iso(NETC[0] - NETH, NETC[1] + NETH)[0], rr = iso(30, -13)[0]; return {cx: (l + rr) / 2, cy: 3 * S0, w: (rr - l) * 1.08, h: 62 * S0}; })();
  const STOPS = FR || (NET ? [NETSTOP, ...BASE] : BASE);
  /* What the current stop shows.
   * @returns {string}  a trick/check id, or 'fac' / 'hall' / 'server' / 'run' on the briefing
   */
  const kind = () => FR ? FR[stop].id : (NET ? ['net', 'fac', 'hall', 'server', 'run'] : ['fac', 'hall', 'server', 'run'])[stop];
  /* Zoom that fits a stop into the canvas.
   * @param {Object} s  {w, h}
   * @returns {number}  min(W / s.w, H / s.h)
   */
  const zoomFor = s => Math.min(W / s.w, H / s.h);

  // ---------- camera ----------
  let ph = 0, phT = 0, phAt = 0, focus = null, stop = opts.start || 0, from = null, to = null, t0 = 0, cam = null, zoom = 1, work = 0, workT = 0;
  const DUR = 1300;
  /* Cubic ease-in-out curve.
   * @param {number} k  progress 0-1
   * @returns {number}  eased progress 0-1
   */
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  /* Camera for a stop.
   * @param {Object} s  {cx, cy, w, h}
   * @returns {Object}  {cx, cy, z}
   */
  function camOf(s) { if (PHONE.matches && s.phone) s = s.phone; return {cx: s.cx, cy: s.cy, z: zoomFor(s)}; }
  /* Move the camera to stop n.
   * @param {number} n  stop index (clamped to the stops)
   * Uses: camOf(), performance.now(), opts.onPhase(), opts.onStop().
   *
   * Pseudocode:
   *   from = copy of the current camera; to = camOf(STOPS[n]); t0 = now; stop = n
   *   focus = FR[n].id on the Developer/Regulator pages
   *   workT = 1 for chip-level frames (shows the workload links), else 0
   *   ph = phT = 0 (back to Without); call onPhase(0) and onStop(n)
   */
  function go(n) {
    n = Math.max(0, Math.min(STOPS.length - 1, n)); if (!W) return;
    from = cam ? {...cam} : camOf(STOPS[n]); to = camOf(STOPS[n]); t0 = performance.now(); stop = n; focus = FR ? FR[n].id : null;
    const k = kind(); workT = ['run', 'split', 'edit', 'logs', 'snap'].includes(k) ? 1 : 0; ph = 0; phT = 0; opts.onPhase && opts.onPhase(0);
    opts.onStop && opts.onStop(n);
  }

  // Each label: what it is, then a short plain explanation.
  const hideLabels = [
    [0, () => iso(31.5, 0, 2.4), 'Secret site', () => ph > .5 ? 'registered chips, quietly moved here' : 'a building the regulator doesn\'t know about', 'relocate'],
    [0, () => iso(33, 13.5, -1.2), () => ph > .5 ? 'Hidden data centre' : 'Empty plot', () => ph > .5 ? 'unregistered chips, unknown site' : 'nothing here, as far as anyone knows', 'hidden'],
    [0, () => iso(24.5, -13, 9.6), () => ph > .5 ? 'Rented via shell companies' : 'Cloud provider', () => ph > .5 ? 'used to train the developer\'s models' : 'rents chips to many customers', 'cloud'],
    [0, () => iso(-23, 21, .2), 'Registered site', 'the regulator knows it exists', null],
  ];
  // Briefing labels: [stop, anchor point, title, explanation, colour, dx, dy]. The box sits at anchor + (dx, dy), with a line back to the anchor.
  const labels = [
    [0, () => iso(4.5, 3.5, 1.6), 'Data hall', 'a building filled with racks of chips', null, -330, -80],
    [0, () => iso(-11.4, -8.6, 1.4), 'Power and cooling', 'keep the chips powered and prevent overheating', null, 40, -46],
    [1, () => iso(SX + RW / 2, SY, RH), 'Rack', 'a tall cabinet containing chips, lined up in rows', null, -150, -60],
    [1, () => iso(SX + RW / 2, SY + RD, .12 + 2 * .15 + .06), 'Servers', 'the computers stacked inside each rack', null, 70, 40],
    [2, () => iso(TX + .1, TY + TD, TZ + .01), 'Server', 'one computer, slid out of its rack', null, -150, 40],
    [2, () => iso(GPU[9].x + GPU[9].w / 2, GPU[9].y + GPU[9].d, TZ + .05), 'AI chips (GPUs)', 'do the training of models · e.g. NVIDIA H100, B200, Google TPU', 'gpu', 40, 70],
    [2, () => iso(TX + .13, TY + .09, TZ + .035), 'CPUs', 'run the server · e.g. Intel Xeon, AMD EPYC', 'cpu', -60, -70],
  ].map(l => [l[0] + O, ...l.slice(1)]).concat(NET ? [
    [0, () => iso(NETC[0] - 3, NETC[1] - 4, 9.5), 'Your laptop or phone', 'sends your request', null, 36, -40],
    [0, () => netCable().mid, 'Subsea cable', 'carries data under the sea', null, -70, -92],
    [0, () => iso(4.5, 3.5, 1.6), 'Data centre', 'its chips do the work', null, 70, -76],
  ] : []);

  /* Draw one animation frame (about 60 times a second, via requestAnimationFrame).
   * @param {number} now  timestamp in milliseconds
   * Uses: ease(), ctx.setTransform(), the display list L, card(), devOverlay(), regOverlay().
   *
   * Pseudocode:
   *   if the canvas is no longer on the page: return (stops the loop)
   *   if the camera is moving: k = elapsed / 1300 ms; zoom = log-scale blend of from.z and to.z;
   *       centre moves in step with the zoom so the target stays still
   *   work and ph ease towards their targets (fade in/out of links and Without/With)
   *   clear; apply the camera transform; draw each shape in L that is on screen and allowed at this zoom
   *   draw dashed links between working chips
   *   switch to screen space; draw labels (briefing) or site labels (Developer page)
   *   on the briefing's chip level: draw the Run and Log boxes with 3 example log entries
   *   draw devOverlay() or regOverlay() for the current frame
   */
  function frame(now) {
    if (!cv.isConnected) return;                // the game re-rendered: this instance is done
    requestAnimationFrame(frame);
    if (!W || (!onScreen && (!PHONE.matches || panelKey.length > 2))) return;   // on phones, fill in the text once even before it scrolls into view
    P = PHONE.matches && opts.onPanel ? [] : null;
    if (!cam) { cam = camOf(STOPS[stop]); }
    if (from) {
      const k = Math.min(1, (now - t0) / DUR), e = ease(k);
      const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e);
      // Keep the zoom target steady: move the centre in step with the change in scale.
      const f = Math.abs(to.z - from.z) > 1e-6 ? (1 - from.z / z) / (1 - from.z / to.z) : e;
      cam = {cx: from.cx + (to.cx - from.cx) * f, cy: from.cy + (to.cy - from.cy) * f, z};
      if (k >= 1) from = null;
    } else cam = camOf(STOPS[stop]);
    zoom = cam.z;
    work += (workT - work) * 0.06;
    ph += (phT - ph) * 0.08;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (W / 2 - cam.cx * zoom), dpr * (H / 2 - cam.cy * zoom));
    ctx.lineWidth = 1 / zoom; ctx.lineJoin = 'round';
    const vx0 = cam.cx - W / 2 / zoom, vy0 = cam.cy - H / 2 / zoom, vx1 = cam.cx + W / 2 / zoom, vy1 = cam.cy + H / 2 / zoom;
    for (const it of L) {
      const b = it.bb; if (b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1) continue;
      if (it.lod && zoom < it.lod) continue;
      it.draw();
    }

    // Workload layer: links between the chips and a readout on each, drawn on the chips themselves.
    if (work > .01) {
      ctx.save(); ctx.globalAlpha = work; ctx.strokeStyle = C.chip; ctx.lineWidth = 1.4 / zoom;
      ctx.setLineDash([3 / zoom, 3 / zoom]); ctx.lineDashOffset = -now / 60 / zoom;
      for (let a = 0; a < GPU.length; a++) for (const b of [a + 1, a + 2]) { if (b >= GPU.length || (b === a + 1 && a % 2)) continue;
        const p = iso(GPU[a].x + GPU[a].w / 2, GPU[a].y + GPU[a].d / 2, TZ + .055), q = iso(GPU[b].x + GPU[b].w / 2, GPU[b].y + GPU[b].d / 2, TZ + .055);
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - .6, q[0], q[1]); ctx.stroke(); }
      ctx.restore();
    }

    // Screen-space text (always crisp)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const toScreen = p => [W / 2 + (p[0] - cam.cx) * zoom, H / 2 + (p[1] - cam.cy) * zoom];
    ctx.font = `${FS}px ui-monospace, SFMono-Regular, Menlo, monospace`; ctx.textBaseline = 'middle';
    const showReg = ['relocate', 'hidden', 'cloud'].includes(kind());
    (DEV ? hideLabels.filter(l => l[4] ? l[4] === focus : showReg).map(l => [stop, l[1], l[2], l[3], l[4] ? 'hide' : null, 0, 0, l[4]]) : REG ? [] : labels).forEach(([s, at, text, exp, col, dx, dy, tid]) => {
      if (s !== stop || (from && !P)) return;
      ctx.globalAlpha = tid ? hl(tid) : 1;
      if (typeof text === 'function') text = text(); if (typeof exp === 'function') exp = exp();
      if (P) {                                  // phone: a numbered dot (briefing) or a one-line tag, explained under the picture
        const [px, py] = toScreen(at());
        if (REG || DEV) { if (px > -40 && px < W + 40 && py > 0 && py < H + 20) pill(px, Math.max(16, py - 12), text, col ? C[col] : C.hud); }
        else { P.push({t: 'label', title: text, body: exp, col: col ? C[col] : C.hud}); marker(px, py, P.length, col ? C[col] : C.hud); }
        ctx.globalAlpha = 1; return;
      }
      const [ax, ay] = toScreen(at()), x = ax + (dx || 0), y = ay + (dy || 0); if (x < -80 || x > W + 50 || y < 0 || y > H + 20) return;
      if (dx || dy) { ctx.strokeStyle = '#6f6d66'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(x + (dx < 0 ? 40 : 0), y - (dy < 0 ? 0 : PAD + LH())); ctx.stroke();
        ctx.fillStyle = C.hud; ctx.beginPath(); ctx.arc(ax, ay, 2.2, 0, Math.PI * 2); ctx.fill(); }
      ctx.font = MONO(); const bw = Math.max(ctx.measureText(text).width, ctx.measureText(exp).width) + 20, bh = PAD * 2 + 2 * LH();
      const bx = Math.max(6, Math.min(x - 10, W - bw - 6)), by = Math.max(6, Math.min(y - bh, DEV ? H - bh - 92 : H));   // on the Developer page, stay above the bottom strip
      card(bx, by, bw, [[text, col ? C[col] : C.hud], [exp, C.exp]], 'rgba(207,205,196,.25)');
      ctx.globalAlpha = 1;
    });
    if (work > .01) {
      ctx.globalAlpha = work;

      const [px, py] = toScreen(iso(TX + TW, TY, TZ));
      const step = 41230 + Math.floor(now / 250);
      // Logs: definition first, then an example clearly marked as one
      if (BRIEF && stop === 3 + O && (!from || P)) {
        const g = GPU[CH], [cx, cy] = toScreen(iso(g.x + g.w / 2, g.y + g.d / 2, TZ + .05)), bw = P ? 1e5 : Math.min(330, W * .46);
        const h1 = card(14, 14, bw, [['Run', C.hud], ...wrap('A task the chip is working on. Runs come in a few kinds:', bw - 20).map(l => [l, C.txt]),
          ['  •  training a new model (the focus)', C.hud], ['  •  fine-tuning an existing model', C.txt], ['  •  serving users (answering prompts)', C.txt],
          ...wrap('Training runs are the big tasks and can involve thousands of chips that continue running for weeks.', bw - 20).map(l => [l, C.exp])], C.hud);
        const entries = [0, 1, 2].map(i => { const t = new Date(Date.UTC(2026, 0, 1, 14, 2, 0) + (Math.floor(now / 900) - i) * 900);
          return [`${t.toISOString().slice(11, 19)} · step ${(step - i * 3).toLocaleString()}`, i ? C.txt : C.hud]; });
        const logRows = [['Log', C.hud], ...wrap('The chip\'s record of which run it worked on, and when.', bw - 20).map(l => [l, C.txt]), ['Example entries', '#7d7b74'], ...entries];
        const lhgt = PAD * 2 + logRows.length * LH(), lx = W - bw - 14, ly = H - lhgt - 14;
        card(lx, ly, bw, logRows, C.hud);
        if (!P) { ctx.strokeStyle = '#6f6d66'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(14 + bw * .6, 14 + h1); ctx.lineTo(cx - 6, cy - 6); ctx.moveTo(lx + 30, ly); ctx.lineTo(cx + 6, cy + 4); ctx.stroke(); }
        ctx.fillStyle = C.hud; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (DEV && (!from || P)) devOverlay(now, toScreen);
    if (REG && (!from || P)) regOverlay(now, toScreen);
    if (P) { const k = JSON.stringify(P); if (k !== panelKey) { panelKey = k; opts.onPanel(P); } }   // only when the text changed
  }

  // ---------- Text boxes in the picture: one layout kit, so every box lines up the same way ----------
  // All text is drawn centred on its row (textBaseline 'middle'); row height and padding follow the small text size.
  const LH = () => Math.round(FS * 1.55), PAD = 9, MONO = () => `${FS}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  /* Split text into lines that fit a width.
   * @param {string} text
   * @param {number} maxW  width in pixels
   * @returns {string[]}  lines
   * Uses: ctx.measureText().
   */
  function wrap(text, maxW) { ctx.font = MONO(); const out = []; let cur = '';
    text.split(' ').forEach(w => { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }); if (cur) out.push(cur); return out; }
  /* Draw a text box in the picture.
   * @param {number} x, y, w  position and width
   * @param {Array[]} rows  [[text, colour, rightText?, rightColour?], ...]
   * @param {string} col  outline colour
   * @param {number} [rightAt]  x offset of the right-hand column
   * @returns {number}  the box's height
   *
   * Pseudocode:
   *   h = padding * 2 + rows.length * row height
   *   fill and outline the rectangle
   *   for each row i: draw its text centred on row i (and its right-hand text)
   *   return h
   */
  function card(x, y, w, rows, col, rightAt) {
    if (P) { P.push({t: 'card', rows}); return 0; }
    const h = PAD * 2 + rows.length * LH();
    ctx.fillStyle = 'rgba(13,14,16,.93)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    ctx.font = MONO(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    rows.forEach(([t, c, rt, rc], i) => { const cy = y + PAD + (i + .5) * LH(); ctx.fillStyle = c || C.txt; ctx.fillText(t, x + 10, cy);
      if (rt) { ctx.fillStyle = rc || C.txt; ctx.fillText(rt, x + (rightAt || w * .6), cy); } });
    return h;
  }
  /* Draw a box with a title row and wrapped body text.
   * @param {number} x, y, w
   * @param {string} title, body, col
   * @returns {number}  height (from card())
   */
  const note = (x, y, w, title, body, col) => P ? P.push({t: 'note', body}) : card(x, y, w, [[title, col], ...wrap(body, w - 20).map(l => [l, C.txt])], col);
  /* Draw a one-line tag centred on a point.
   * @param {number} cx, cy
   * @param {string} text, col
   * @param {boolean} [dashed]
   */
  function pill(cx, cy, text, col, dashed) {          // a one-line tag centred on (cx, cy)
    if (P) { if (from) return;                         // phone: wait for the camera, then keep the whole tag inside the picture
      ctx.font = MONO(); const half = ctx.measureText(text).width / 2 + 10; cx = Math.max(half, Math.min(W - half, cx)); cy = Math.max(14, Math.min(H - 14, cy)); }
    ctx.font = MONO(); const tw = ctx.measureText(text).width, h = FS + 8, w = tw + 12, x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
    ctx.fillStyle = 'rgba(13,14,16,.9)'; ctx.fillRect(x, y, w, h); ctx.save(); if (dashed) ctx.setLineDash([3, 2]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1); ctx.restore();
    ctx.fillStyle = col; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, cx, y + h / 2 + .5); ctx.textAlign = 'left';
  }
  /* Draw a numbered dot (phone briefing), matching the numbered list under the picture.
   * @param {number} x, y  @param {number} n  @param {string} col
   */
  function marker(x, y, n, col) {
    if (from) return;
    ctx.fillStyle = 'rgba(13,14,16,.92)'; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.font = `600 ${FS}px ui-monospace, SFMono-Regular, Menlo, monospace`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(n, x, y + .5); ctx.textAlign = 'left';
  }
  /* Draw a one-line tag just above a point.
   * @param {number} x, yBottom
   * @param {string} text, col
   * @param {boolean} [dashed]
   */
  const tag = (x, yBottom, text, col, dashed) => pill(x, yBottom - (FS + 8) / 2, text, col, dashed);   // sits just above a point
  /* Draw a text box in the top-right corner.
   * @param {Array[]} rows
   * @param {string} col
   * @param {number} [w=260]
   */
  const rightCard = (rows, col, w = 260) => card(W - w - 14, 14, w, rows, col);
  /* Outline a group of chips and label it (used to show training runs).
   * @param {Object[]} gs  chips {x, y, w, d}
   * @param {Function} toScreen  world -> screen
   * @param {string} col, label
   * @param {boolean} dash
   */
  function outline(gs, toScreen, col, label, dash) {
    if (P && from) return;
    const x0 = Math.min(...gs.map(g => g.x)) - .012, x1 = Math.max(...gs.map(g => g.x + g.w)) + .012, y0 = Math.min(...gs.map(g => g.y)) - .012, y1 = Math.max(...gs.map(g => g.y + g.d)) + .012, z = TZ + .021;
    const q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toScreen(iso(x, y, z)));
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.setLineDash(dash ? [5, 4] : []); ctx.beginPath(); q.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); ctx.restore();
    const lp = toScreen(iso(x0, y1, z)); ctx.font = MONO(); const tw = ctx.measureText(label).width;
    if (P) { const ys = q.map(p => p[1]); pill(q.reduce((s, p) => s + p[0], 0) / 4, dash && gs[0].j ? Math.max(...ys) + 14 : Math.min(...ys) - 14, label, col); return; }
    pill(lp[0] - tw / 2 - 14, lp[1], label, col);
  }
  /* Draw the bottom strip with WITHOUT or WITH and what that state shows.
   * @param {string} before  text for Without
   * @param {string} after  text for With
   * Uses: wrap(), the eased phase ph (> .5 means With).
   */
  function status(before, after) {                  // bottom strip: which state we are in, and what it means
    const after_ = ph > .5, text = after_ ? after : before; if (P) { P.push({t: 'status', body: text, on: after_}); return; }
    const col = after_ ? C.hide : C.hud, word = (opts.phaseWords || ['WITHOUT', 'WITH'])[after_ ? 1 : 0];
    ctx.font = MONO(); const lab = Math.max(...(opts.phaseWords || ['WITHOUT', 'WITH']).map(x => ctx.measureText(x).width)) + 26;
    const lines = wrap(text, W - 28 - lab - 20), h = PAD * 2 + lines.length * LH(), y = H - h - 14;
    ctx.fillStyle = 'rgba(13,14,16,.93)'; ctx.fillRect(14, y, W - 28, h); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(14.5, y + .5, W - 29, h - 1);
    ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(word, 26, y + PAD + LH() / 2);
    [0, 1].forEach(i => { ctx.fillStyle = (i === 1) === after_ ? col : '#3a3936'; ctx.fillRect(26 + i * 12, y + h - PAD - 2, 8, 3); });
    ctx.fillStyle = C.txt; lines.forEach((l, i) => ctx.fillText(l, 14 + lab, y + PAD + (i + .5) * LH()));
  }
  /* Draw the Regulator frame's extras.
   * @param {number} now
   * @param {Function} toScreen  world point -> screen point
   * Uses: note(), card(), rightCard(), tag(), pill(), outline(), status(), opts.notes.
   *
   * Pseudocode:
   *   draw the check's title and description (note) in the top-left
   *   'reg':   With -> tag the 3 gaps 'missing'; card: registry 600 vs counted 570
   *   'pow':   With -> meter tag; card: declared ~40 MW vs measured 52 MW
   *   'logs':  card listing chips 1-10; With -> seal status, chip 7 broken
   *   'snap':  outline the two declared runs; With -> card showing run 2 starts where run 1 stopped
   *   'intel': satellite; With -> beam and 'suspected site' tag
   *   'ins':   staff figures; With -> one says 'Some of our chips aren't on the registry.'
   *   status(Without text, With text)
   */
  function regOverlay(now, toScreen) {
    const id = focus, txt = (opts.notes || {})[id]; if (!txt) return;
    note(14, 14, Math.min(String(txt[1]).length > 300 ? 540 : 360, W * .56), txt[0], txt[1], C.hud);   // a long note gets a wider box, so it stays clear of the chips
    const on = ph > .5, chipXY = g => toScreen(iso(g.x + g.w / 2, g.y + g.d / 2, TZ + .055));
    if (id === 'reg') {
      if (on) { MOVED.forEach(([rr, c]) => { const [x, y] = rackAt(rr, c); const [sx, sy] = toScreen(iso(x + RW / 2, y + RD / 2, RH)); tag(sx, sy - 6, 'missing', C.hide); });
        rightCard([['Inspection', C.hud], ['Registry lists', C.txt, '600 chips'], ['Counted on site', C.txt, '570 chips'], ['→ 30 chips missing', C.hide]], C.hud, 270); }
      status('Three racks of registered chips were transported to a hidden site. Since nobody checks the registry physically, the gaps go unnoticed.',
        'Inspectors count what is on the floor and compare it with the registry, identifying the missing chips that were registered but are not in the facility they were registered under.');
    }
    if (id === 'pow') {
      if (on) { const [mx, my] = toScreen(iso(-4.4, -5.4, 1)); tag(mx, my - 4, 'meter', C.hud);
        rightCard([['Power meter', C.hud], ['Declared work needs', C.txt, '~40 MW'], ['Meter reads', C.txt, '52 MW'], ['→ 12 MW unexplained', C.hide]], C.hud, 270); }
      status('Since nobody measures how much electricity the site uses, additional chips which might draw more power are unnoticed.',
        'A meter tracks the site\'s power usage. Since extra chips draw extra electricity, hidden runs at this site are exposed.');
    }
    if (id === 'logs') {
      card(W - 284, 14, 270, [[on ? 'Logs, each sealed by its chip' : 'Logs handed to the regulator', C.hud],
        ...GPU.map((g, n) => { const hit = n === HI; return [`chip ${String(n + 1).padEnd(2)} · ${hit ? 'idle' : 'training'}`, hit && on ? C.hide : C.txt, on ? (hit ? '✗ seal broken' : '✓ sealed') : '', hit ? C.hide : C.hud]; })], C.hud, 160);
      if (on) { const [x, y] = chipXY(GPU[HI]); tag(x, y - 8, 'edited log', C.hide); }
      status('Chip 7\'s log has been edited to say "idle". Since the logs look normal, there is no way to tell.',
        'Each chip seals its own log entries with a key only it holds. If an entry is edited, it no longer matches its seal and regulators will know that the log has been changed, without revealing sensitive information about the runs on the chip.');
    }
    if (id === 'snap') {
      [0, 1].forEach(j => outline(GPU.filter(g => g.j === j), toScreen, on ? C.hide : C.hud, `declared run ${j + 1} · 5 chips`, true));
      if (on) rightCard([['Training snapshots', C.hud], ['Run 1 stops at', C.txt, '#417'], ['Run 2 starts from', C.txt, '#417'], ['→ one run, not two', C.hide]], C.hud, 270);
      status('The developer declares two separate runs of 5 chips. Each falls at or below the limit, and no data shows they are one.',
        'Chips record which model they are training. This allows the regulator to reconcile runs that were declared as separate.');
    }
    if (id === 'intel') {
      const [hx, hy] = toScreen(iso(34, 10.3, 2)), sx = Math.min(W - 60, hx + 120), sy = 150;
      if (on) { ctx.save(); ctx.fillStyle = 'rgba(240,153,123,.10)'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx - 50, hy + 30); ctx.lineTo(hx + 50, hy + 30); ctx.closePath(); ctx.fill(); ctx.restore();
        tag(hx, hy - 10, 'suspected site', C.hide); }
      ctx.strokeStyle = on ? C.hud : '#6f6d66'; ctx.lineWidth = 1.2; ctx.strokeRect(sx - 7, sy - 5, 14, 10); ctx.beginPath(); ctx.moveTo(sx - 20, sy); ctx.lineTo(sx - 7, sy); ctx.moveTo(sx + 7, sy); ctx.lineTo(sx + 20, sy); ctx.stroke();
      pill(sx, sy - 20, 'satellite', on ? C.hud : '#6f6d66');
      status('A state might have several data centres that the regulator is never told about. These do not show up on any inspection, meter or log.',
        'Satellites, cyber monitoring and human sources spot a new site with heavy power and cooling. It is grounds for suspicion but not proof, since the evidence cannot be shown without exposing sources.');
    }
    if (id === 'ins') {
      const ppl = [[-13.2, 6.6], [-12.4, 7.1], [-11.6, 6.5], [-10.8, 7.2], [-10, 6.6], [-12.8, 7.8], [-11.2, 7.9]];
      ppl.forEach(([x, y], k) => { const [sx, sy] = toScreen(iso(x, y, 0)), hit = on && k === 3; ctx.fillStyle = hit ? C.hide : C.ln;
        ctx.beginPath(); ctx.arc(sx, sy - 9, 3, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(sx - 2.5, sy - 5, 5, 6); });
      if (on) { const [sx, sy] = toScreen(iso(-10.8, 7.2, 0)); const t = P ? '"Some chips aren\'t registered."' : '"Some of our chips aren\'t on the registry."'; ctx.font = MONO();
        pill(sx + 14 + ctx.measureText(t).width / 2, sy - 30, t, C.hide); }
      status('Staff at the site have first-hand knowledge of what the developer is doing on the ground, but have no safe way to say so, and nobody asks them.',
        'A whistleblower programme and staff interviews are rolled out. Anyone in on the circumvention technique might report it or slip up, and the more people involved, the more likely it is.');
    }
  }

  /* Draw the Developer frame's extras.
   * @param {number} now
   * @param {Function} toScreen
   * Uses: note(), card(), rightCard(), tag(), outline(), status().
   *
   * Pseudocode:
   *   draw the trick's title and description (note) in the top-left
   *   'split':  Without -> one 10-chip run outline; With -> two 5-chip runs; card with the limit
   *   'edit':   card listing chip logs; With -> chip 7 reads idle '<- edited'
   *   'unreg':  registry card with example IDs; With -> chip 7 'not registered', tag 'no ID'
   *   'relocate' / 'hidden' / 'cloud': the scene shapes do the work
   *   status(Without text, With text)
   */
  function devOverlay(now, toScreen) {
    const id = focus, txt = (opts.notes || {})[id]; if (!txt) return;
    note(14, 14, Math.min(360, W * .52), txt[0], txt[1], C.hide);
    const chipXY = g => toScreen(iso(g.x + g.w / 2, g.y + g.d / 2, TZ + .055)), after = ph > .5;
    if (id === 'split') {
      if (!after) outline(GPU, toScreen, C.hud, '1 run · 10 chips', false);
      else [0, 1].forEach(j => outline(GPU.filter(g => g.j === j), toScreen, C.hide, `run ${j + 1} · 5 chips`, true));
      const rows = !after ? [['1 run', 10]] : [['run 1', 5], ['run 2', 5]];
      rightCard([['Limit: up to 5 chips per run', C.exp], ...rows.map(([n, c]) => [`${n}: ${c} chips`, c > 5 ? C.hide : C.hud, c > 5 ? '→ must report' : '→ no report', c > 5 ? C.hide : C.hud])], C.hud, 290);
      status('One training run on 10 chips, which is over the 5-chip limit, so it must be reported to the regulator.',
        'The same run is split and declared as two runs of 5 chips each. Since each run is at the limit, neither attracts the additional obligations, even though in reality they are training one model, which should attract these obligations.');
    }
    if (id === 'edit') {
      card(W - 284, 14, 270, [['Logs handed to the regulator', C.hud],
        ...GPU.map((g, n) => { const hit = n === HI; return [`chip ${String(n + 1).padEnd(2)} · ${hit && after ? 'idle' : 'training'}`, hit ? C.hide : C.txt, hit && after ? '← edited' : '', C.hide]; })], C.hud, 180);
      const [x, y] = chipXY(GPU[HI]); tag(x, y - 8, `chip ${HI + 1}`, C.hide);
      status('The logs show all 10 chips training, including chip 7 (orange).',
        'Chip 7\'s log entry is edited to say "idle". The chip is still training, but the logs no longer show it.');
    }
    if (id === 'relocate') status('Three racks of registered chips sit in the data hall, where the registry says they are.',
      'The racks are transported to a secret site. The hall now has gaps (dashed), and the chips keep training in a site that the regulator is unaware of. The regulator is under the impression that the chips are idle.');
    if (id === 'hidden') status('All chips are registered and run in a registered facility.',
      'A whole data centre is built here and filled with chips that were never registered. The regulator is unaware of both the chips and the facility.');
    if (id === 'cloud') status('All chips are registered and run in a registered facility.',
      'The developer rents chips through unrelated shell companies. The training runs on rented chips which cannot be linked to the developer\'s own chips.');
    if (id === 'unreg') {                              // a registry list (not a tag on every chip, which overlap)
      card(W - 284, 14, 270, [['Registry (example IDs)', C.hud],
        ...GPU.map((g, n) => { const off = n === HI && after; return [`chip ${String(n + 1).padEnd(2)}`, n === HI ? C.hide : C.txt, off ? 'not registered' : 'ID ' + String(310 + n).padStart(4, '0'), n === HI ? C.hide : C.txt]; })], C.hud, 110);
      const [x, y] = chipXY(GPU[HI]); tag(x, y - 8, after ? 'no ID' : `chip ${HI + 1}`, C.hide, after);
      status('Every chip has an ID on the registry, which is the regulator\'s list of chips. The list shows example IDs.',
        'If the developer never registers chip 7, it will have no ID, and the regulator will not know it exists or account for workloads running on it. The developer can continue running training workloads on it if it is not discovered.');
    }
  }
  requestAnimationFrame(frame);
  // first stop once the canvas has a size
  const wait = setInterval(() => { if (W) { clearInterval(wait); cam = null; go(stop); from = null; } }, 30);
  /* Show the frame for an id.
   * @param {string} id  trick or check id (looked up with findIndex, then go())
   */
  function show(id) { const n = (FR || []).findIndex(f => f.id === id); if (n >= 0) go(n); }
  /* Switch between Without and With.
   * @param {number|boolean} v  0/false = Without, 1/true = With
   * Uses: opts.onPhase().
   */
  function setPhase(v) { phT = v ? 1 : 0; opts.onPhase && opts.onPhase(phT); }      // before / after, chosen by the player
  if (DEV || REG) cv.addEventListener('click', () => setPhase(!phT));
  else {                                               // briefing on a phone: swipe the picture for Back / Next
    let x0 = null, y0 = 0;
    cv.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, {passive: true});
    cv.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(stop + (dx < 0 ? 1 : -1)); }, {passive: true});
  }
  return {go, show, setPhase, get stop() { return stop; }, count: STOPS.length};
}

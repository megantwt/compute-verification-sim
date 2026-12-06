// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Isometric line illustrations for the briefing cards and empty states, in the
// same style as the title's wave: thin wire-frames standing on a fading floor grid.
// Drawn with currentColor and CSS classes, so they follow the design tokens
// (line weight, height, colours, animation speed). Classes: a = Developer colour,
// b = Regulator colour, fa = faint, flow/pulse/blink/float/isoscan = animation.

(() => {
  /* Round a number to one decimal place (keeps the SVG short). */
  const r = n => Math.round(n * 10) / 10;
  /* Make an isometric projection.
   * @param {number} cx, cy  screen centre
   * @param {number} [s=1]  scale
   * @returns {Function}  P(x, y, z) -> [screenX, screenY]
   */
  const iso = (cx, cy, s = 1) => (x, y, z = 0) => [r(cx + (x - y) * 0.866 * s), r(cy + (x + y) * 0.5 * s - z * s)];
  /* Turn a list of points into an SVG points string. */
  const pts = a => a.map(p => p.join(',')).join(' ');
  /* SVG polygon through projected 3D points.
   * @param {Function} P  projection from iso()
   * @param {number[][]} a  3D points
   * @param {string} [cls], [extra]  CSS classes and extra attributes
   * @returns {string}  SVG <polygon>
   */
  const poly = (P, a, cls = '', extra = '') => `<polygon class="${cls}" points="${pts(a.map(q => P(...q)))}" ${extra}/>`;
  /* SVG line between two projected 3D points.
   * @param {Function} P
   * @param {number[]} a, b  3D points
   * @returns {string}  SVG <line>
   */
  const line = (P, a, b, cls = '', extra = '') => { const p = P(...a), q = P(...b); return `<line class="${cls}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" ${extra}/>`; };

  /* SVG floor grid that fades towards its edges.
   * @param {Function} P
   * @param {number} [R=60]  radius
   * @param {number} [step=10]  grid spacing
   * @returns {string}  SVG lines (each with an opacity that falls with distance from the centre)
   */
  function floor(P, R = 60, step = 10) {
    let g = '';
    for (let k = -R; k <= R; k += step) {
      for (let j = -R; j < R; j += step) {
        for (const dir of [0, 1]) {
          const [a, b] = dir ? [[k, j], [k, j + step]] : [[j, k], [j + step, k]];
          const d = Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) / R;
          const o = Math.max(0, 1 - d) ** 1.6 * 0.35;
          if (o > 0.02) g += line(P, [...a, 0], [...b, 0], '', `stroke-opacity="${o.toFixed(2)}" stroke-width="0.6"`);
        }
      }
    }
    return `<g class="floor">${g}</g>`;
  }
  /* SVG isometric box.
   * @param {Function} P
   * @param {number} x, y, z, w, d, h
   * @returns {string}  three <polygon>s (left, right, top faces)
   */
  function box(P, x, y, z, w, d, h, cls = '', fill = '', extra = '') {
    let g = poly(P, [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], fill, extra);
    g += poly(P, [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], fill, extra);
    g += poly(P, [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], fill, extra);
    return `<g class="${cls}">${g}</g>`;
  }
  /* SVG chip: a flat box with a smaller die on top. */
  const chip = (P, x, y, cls = '', s = 9) => `<g class="${cls}">${box(P, x, y, 0, s, s, 1.6)}${poly(P, [[x + s * .28, y + s * .28, 1.6], [x + s * .72, y + s * .28, 1.6], [x + s * .72, y + s * .72, 1.6], [x + s * .28, y + s * .72, 1.6]])}</g>`;
  /* Wrap SVG drawing code in the illustration container. */
  const svg = (w, h, body) => `<div class="illus" aria-hidden="true"><svg viewBox="0 0 ${w} ${h}">${body}</svg></div>`;
  /* SVG text label at a point. */
  const text = (p, t, cls = '', anchor = 'start', style = '') => `<text class="${cls}" x="${p[0]}" y="${p[1]}" text-anchor="${anchor}"${style ? ` style="${style}"` : ''}>${t}</text>`;

  /* Illustration for "AI is trained on chips": a model fed by a grid of working chips. */
  function training() {
    const P = iso(110, 52, 1);
    let b = floor(P, 70);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
      const x = -50 + i * 13, y = -8 + j * 13;
      b += chip(P, x, y, j ? 'fa' : '');
      b += line(P, [x + 4.5, y + 4.5, 1.6], [28, 4, 0], 'flow b', 'stroke-opacity="0.45"');
    }
    b += box(P, 22, -2, 0, 12, 12, 26, 'b', 'fill-b');
    b += `<g class="b pulse">${poly(P, [[22, -2, 26], [34, -2, 26], [34, 10, 26], [22, 10, 26]], 'fill-b')}</g>`;
    b += text(P(36, -14, 30), 'model', 'b-t');
    return svg(240, 104, b);
  }

  /* Illustration for "Regulations": 5 allowed chips and the chips over the limit. */
  function rule() {
    const P = iso(118, 44, 1);
    let b = floor(P, 74);
    for (let i = 0; i < 10; i++) b += chip(P, -64 + i * 12.5, -4, i < 5 ? '' : 'a float d' + (i % 4));
    b += `<g class="b">${poly(P, [[-1.5, -20, 0], [-1.5, 14, 0], [-1.5, 14, 26], [-1.5, -20, 26]], 'fill-b', 'stroke-dasharray="3 3" fill-opacity="0.35"')}</g>`;
    b += text(P(-1.5, -20, 30), 'limit', 'b-t', 'middle');
    b += text(P(-44, -26, 0), 'allowed', 'fa-t', 'middle') + text(P(46, -30, 0), 'over the limit', 'a-t', 'middle');
    return svg(240, 104, b);
  }

  /* Illustration for "Verification methods": rings of checks around the chips (on-chip, off-chip, personnel, intelligence). */
  function layers() {
    const P = iso(90, 56, 1);
    let b = floor(P, 62);
    const ring = (k, z, col, d) => `<g style="stroke:${col}" class="pulse ${d}">${poly(P, [[-k, -k, z], [k, -k, z], [k, k, z], [-k, k, z]])}</g>`;
    b += ring(38, 0, 'var(--l-int)', 'd3') + ring(28, 5, 'var(--l-per)', 'd2') + ring(18, 10, 'var(--l-off)', 'd1');
    b += `<g style="stroke:var(--l-on)">${box(P, -6, -6, 12, 12, 12, 3)}</g>`;
    // Leader lines from each layer's right-hand corner to a label column.
    const lab = (pt, col, t, y) => `<path d="M${pt[0]} ${pt[1]}L${pt[0] + 10} ${y}H182" style="stroke:${col};opacity:.55" stroke-width="0.6" fill="none"/>` + text([186, y + 3], t, '', 'start', `fill:${col}`);
    b += lab(P(38, -38, 0), 'var(--l-int)', 'intelligence', 30);
    b += lab(P(28, -28, 5), 'var(--l-per)', 'personnel', 46);
    b += lab(P(18, -18, 10), 'var(--l-off)', 'off-chip', 62);
    b += lab(P(6, -6, 15), 'var(--l-on)', 'on-chip', 78);
    return svg(240, 104, b);
  }

  /* Illustration for the Developer: chips, some outside the declared area. */
  function prover() {
    const P = iso(70, 60, 1);
    let b = floor(P, 58);
    b += box(P, -32, -14, 0, 26, 24, 22);
    for (let z = 6; z <= 18; z += 6) b += line(P, [-6, -10, z], [-6, 6, z], 'fa');
    b += box(P, 2, -14, 0, 20, 20, 16, 'a', '', 'stroke-dasharray="3 3"');
    b += chip(P, 7, -9, 'a float');
    b += line(P, [-6, -4, 4], [6, -4, 1.6], 'flow a');
    b += text(P(26, -22, 20), 'undeclared', 'a-t');
    return svg(160, 104, b);
  }

  /* Illustration for the Regulator: chips being checked. */
  function verifier() {
    const P = iso(66, 48, 1);
    let b = floor(P, 58);
    for (let i = 0; i < 5; i++) b += chip(P, -32 + i * 13, -4, 'fa');
    b += `<g class="b isoscan" style="--sx:${r(56 * 0.866)}px;--sy:${r(56 * 0.5)}px">${poly(P, [[-36, -14, 0], [-36, 12, 0], [-36, 12, 18], [-36, -14, 18]], 'fill-b', 'fill-opacity="0.4"')}${line(P, [-36, -14, 18], [-36, 12, 18], 'blink')}</g>`;
    return svg(160, 104, b);
  }

  /* Illustration for the international briefing: two states and the treaty between them. */
  function treaty() {
    const P = iso(118, 58, 1);
    let b = floor(P, 74);
    b += box(P, -58, -10, 0, 20, 20, 20, 'a') + box(P, 38, -10, 0, 20, 20, 20, 'b');
    b += line(P, [-38, 0, 6], [38, 0, 6], 'flow fa');
    b += box(P, -7, -6, 0, 14, 12, 2, 'fa') + line(P, [-4, -3, 2], [4, -3, 2], 'fa') + line(P, [-4, 0, 2], [2, 0, 2], 'fa');
    b += text(P(-48, -12, 28), 'State A', 'a-t', 'middle') + text(P(48, -12, 28), 'State B', 'b-t', 'middle');
    return svg(240, 104, b);
  }

  /* Illustration shown before the Developer's first inspection. */
  function emptyInspection() {
    const P = iso(66, 50, 1.2);
    let b = floor(P, 40, 8) + chip(P, -5, -5, 'fa', 10);
    b += `<g class="a pulse">${poly(P, [[-12, -12, 0], [12, -12, 0], [12, 12, 0], [-12, 12, 0]], '', 'stroke-dasharray="3 3"')}</g>`;
    b += `<g class="b float">${poly(P, [[-12, -12, 16], [12, -12, 16], [12, 12, 16], [-12, 12, 16]], 'fill-b', 'fill-opacity="0.3"')}</g>`;
    return svg(130, 84, b);
  }
  /* Illustration shown before the Regulator's first audit. */
  function emptyAudit() {
    const P = iso(62, 46, 1.2);
    let b = floor(P, 40, 8) + box(P, -14, -18, 0, 28, 36, 2);
    for (let i = 0; i < 3; i++) {
      const y = -12 + i * 11;
      b += line(P, [-2, y, 2], [10, y, 2], 'fa') + `<g class="b blink d${i + 1}">${line(P, [-10, y - 2, 2], [-7, y + 1, 2])}${line(P, [-7, y + 1, 2], [-4, y - 4, 2])}</g>`;
    }
    return svg(124, 84, b);
  }
  /* Crop each illustration to its drawing plus a margin.
   * @param {Document|HTMLElement} [root=document]
   * Uses: SVGElement.getBBox(), setAttribute('viewBox').
   *
   * Pseudocode:
   *   for each .illus svg not yet fitted:
   *       x0, y0, x1, y1 = union of every child's bounding box, ignoring the floor grid
   *       pad = 14% of the larger side
   *       set viewBox to the box plus padding; mark data-fit
   */
  function fit(root = document) {
    root.querySelectorAll('.illus svg:not([data-fit])').forEach(sv => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      [...sv.children].forEach(el => {
        if (el.classList.contains('floor')) return;
        let b; try { b = el.getBBox(); } catch (e) { return; }
        if (!b.width && !b.height) return;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
      });
      if (!Number.isFinite(x0)) return;
      const pad = Math.max(x1 - x0, y1 - y0) * 0.14;
      sv.setAttribute('viewBox', [x0 - pad, y0 - pad * .8, x1 - x0 + pad * 2, y1 - y0 + pad * 1.6].map(n => n.toFixed(1)).join(' '));
      sv.dataset.fit = '1';
    });
  }

  window.ILL = {training, rule, layers, prover, verifier, treaty, emptyInspection, emptyAudit, fit};
})();

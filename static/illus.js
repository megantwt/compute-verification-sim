// Line illustrations for the briefing cards and empty states.
// Drawn with currentColor and CSS classes, so they follow the design tokens
// (line weight, height, colours, animation speed). Classes: a = Prover colour,
// b = Verifier colour, fa = faint, flow/pulse/blink/scan/float = animation.

(() => {
  const chip = (x, y, s = 18, cls = '', extra = '') => {
    const p = s * 0.22, l = s * 0.18;
    let pins = '';
    [0.33, 0.67].forEach(f => {
      pins += `M${x + s * f} ${y - l}V${y}M${x + s * f} ${y + s}V${y + s + l}M${x - l} ${y + s * f}H${x}M${x + s}  ${y + s * f}H${x + s + l}`;
    });
    return `<g class="${cls}" ${extra}><rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.18}"/><rect x="${x + p * 1.6}" y="${y + p * 1.6}" width="${s - p * 3.2}" height="${s - p * 3.2}" rx="1.5"/><path d="${pins}"/></g>`;
  };
  const svg = (w, h, body, label) => `<div class="illus" aria-hidden="true"><svg viewBox="0 0 ${w} ${h}" role="img"${label ? ` aria-label="${label}"` : ''}>${body}</svg></div>`;

  // Ten chips feeding one model: "AI is trained on chips".
  function training() {
    let b = '';
    for (let i = 0; i < 10; i++) {
      const x = 8 + (i % 5) * 30, y = i < 5 ? 14 : 58;
      b += chip(x, y, 16, i < 5 ? '' : 'fa');
      b += `<path class="flow ${i < 5 ? '' : 'fa'}" d="M${x + 8} ${y + (i < 5 ? 22 : -6)} C ${x + 8} 48, 170 48, 186 48"/>`;
    }
    b += `<circle cx="206" cy="48" r="20" class="b fill-b pulse"/><circle cx="206" cy="48" r="9" class="b"/><path class="b" d="M198 48h16M206 40v16" />`;
    return svg(240, 96, b);
  }

  // Ten chips, a limit line after five: "The rule".
  function rule() {
    let b = '';
    for (let i = 0; i < 10; i++) b += chip(8 + i * 22, 38, 14, i < 5 ? '' : 'a float d' + (i % 4));
    b += `<path class="b" d="M117 18v64" stroke-dasharray="2 4"/><text x="121" y="24" class="b">limit</text>`;
    b += `<text x="8" y="80">allowed</text><text x="126" y="80" class="a" style="fill:var(--amb)">over the limit</text>`;
    return svg(240, 96, b);
  }

  // Nested layers of checks around a chip.
  function layers() {
    const ring = (r, col, d) => `<circle cx="120" cy="48" r="${r}" style="stroke:${col}" class="pulse ${d}"/>`;
    let b = ring(44, 'var(--l-int)', 'd3') + ring(34, 'var(--l-per)', 'd2') + ring(24, 'var(--l-off)', 'd1') + chip(110, 38, 20, '', 'style="stroke:var(--l-on)"');
    const lab = (y, x0, col, t) => `<path d="M${x0} ${y}H172" style="stroke:${col};opacity:.6"/><text x="176" y="${y + 3}" style="fill:${col}">${t}</text>`;
    b += lab(18, 152, 'var(--l-int)', 'intelligence') + lab(36, 152, 'var(--l-per)', 'personnel') + lab(54, 143, 'var(--l-off)', 'off-chip') + lab(72, 128, 'var(--l-on)', 'on-chip');
    return svg(240, 96, b);
  }

  // A data centre with a hidden wing: the Prover.
  function prover() {
    let b = `<path d="M10 82h120M18 82V34l30-14 30 14v48"/><path d="M30 44h36M30 54h36M30 64h36M30 74h36" class="fa"/>`;
    b += `<path class="a" d="M86 82V40h40v42" stroke-dasharray="3 4"/>`;
    b += chip(96, 50, 16, 'a float') + `<path class="a flow" d="M72 58 C 80 58, 84 58, 92 58"/>`;
    b += `<text x="88" y="34" class="a" style="fill:var(--amb)">undeclared</text>`;
    return svg(150, 96, b);
  }

  // A magnifier scanning a row of chips: the Verifier.
  function verifier() {
    let b = '';
    for (let i = 0; i < 5; i++) b += chip(14 + i * 26, 50, 16, 'fa');
    b += `<g class="scan b" style="--scan:100px"><circle cx="26" cy="40" r="15"/><path d="M37 51l10 10"/><path d="M18 40h16" class="blink"/></g>`;
    return svg(150, 96, b);
  }

  // Two states with a treaty line between them: international.
  function treaty() {
    const bldg = (x, cls, t) => `<g class="${cls}"><path d="M${x} 80V36l22-12 22 12v44"/><path d="M${x + 10} 46h24M${x + 10} 56h24M${x + 10} 66h24"/><text x="${x + 18}" y="92" style="fill:currentColor">${t}</text></g>`;
    let b = bldg(14, 'a', 'A') + bldg(182, 'b', 'B');
    b += `<path class="flow fa" d="M66 52 H 176"/><rect x="104" y="40" width="34" height="24" rx="4" class="fa"/><path d="M110 48h22M110 55h16" class="fa"/>`;
    b += `<g class="b" transform="translate(150 22)"><circle cx="4" cy="4" r="4"/><path d="M8 4h10M14 4v4M17 4v3"/></g>`;
    return svg(240, 96, b);
  }

  // The loop: hide, check, adapt.
  function loop() {
    let b = `<g class="a"><circle cx="40" cy="48" r="22" class="fill-a"/><text x="27" y="52" style="fill:var(--amb)">hide</text></g>`;
    b += `<g class="b"><circle cx="200" cy="48" r="22" class="fill-b"/><text x="186" y="52" style="fill:var(--blu)">check</text></g>`;
    b += `<path class="flow" d="M66 40 C 100 14, 140 14, 174 40"/><path d="M168 34l6 6-8 2"/>`;
    b += `<path class="flow a" d="M174 58 C 140 84, 100 84, 66 58"/><path class="a" d="M72 64l-6-6 8-2"/>`;
    b += `<text x="104" y="22">you build</text><text x="100" y="90" style="fill:var(--amb)">it adapts</text>`;
    return svg(240, 96, b);
  }

  // Empty states.
  function emptyInspection() {
    let b = chip(40, 30, 26, 'fa') + `<rect x="34" y="24" width="38" height="38" rx="8" stroke-dasharray="3 4" class="a pulse"/>`;
    b += `<g class="b float"><circle cx="86" cy="36" r="11"/><path d="M94 44l8 8"/></g>`;
    return svg(130, 80, b);
  }
  function emptyAudit() {
    let b = `<rect x="38" y="14" width="44" height="56" rx="6"/><rect x="50" y="9" width="20" height="9" rx="3"/>`;
    b += `<path class="fa" d="M48 32h24M48 44h24M48 56h16"/><path class="b blink" d="M48 32l3 3 6-6" transform="translate(-10 0)"/><path class="b blink d1" d="M48 44l3 3 6-6" transform="translate(-10 0)"/><path class="b blink d2" d="M48 56l3 3 6-6" transform="translate(-10 0)"/>`;
    return svg(120, 80, b);
  }

  window.ILL = {training, rule, layers, prover, verifier, treaty, loop, emptyInspection, emptyAudit};
})();

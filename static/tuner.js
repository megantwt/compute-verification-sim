// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Design panel: live sliders for every visual token, presets, snapshots and notes.
// Only loaded when the app is started with CVS_TUNER=1 (see theme.py).
// "Save to project" writes static/theme.json, which is what ships.
(() => {
  const T = window.TUNER, SAVED = window.THEME, root = document.documentElement;
  const DRAFT_KEY = 'cvs-tuner-draft-v2', OPEN_KEY = 'cvs-tuner-open';

  // [token, label, min, max, step, unit, hint]
  const GROUPS = [
    ['Title', [
      ['opt:hero', 'Title animation'],
      ['opt:herocolour', 'Title colour'],
      ['opt:heroshine', 'Light sweep'],
      ['--t-hero-size', 'Title size', 40, 200, 2, 'px'],
      ['--t-hero-w', 'Title weight', 200, 900, 10, ''],
      ['--t-hero-track', 'Title letter-spacing', -0.1, 0.15, 0.005, 'em'],
      ['--t-hero-speed', 'Title animation speed', 0.3, 3, 0.1, '', '1 = normal.'],
      ['opt:herovis', 'Isometric wave'],
      ['--t-wave-h', 'Wave height', 0, 120, 0.5, ''],
      ['--t-wave-speed', 'Wave speed', 0, 3, 0.05, '', '0 = still until you hover it.'],
      ['--t-wave-len', 'Waves along the sheet', 0.3, 3, 0.05, ''],
      ['--t-wave-grid', 'Grid density', 6, 30, 1, ''],
      ['--t-wave-a', 'Line brightness', 0.1, 1, 0.01, ''],
      ['--t-vis-w', 'Wave panel width', 0.4, 1.6, 0.05, '', 'Relative to the title.'],
    ]],
    ['Colour', [
      ['--t-bg-l', 'Background lightness', 0.08, 0.99, 0.005, '', 'Low = dark mode, high = light mode. Flip the text lightness too.'],
      ['--t-bg-h', 'Background hue', 0, 360, 1, '', 'Only shows if the tint is above zero.'],
      ['--t-bg-c', 'Background tint', 0, 0.06, 0.001, '', '0 = pure neutral grey.'],
      ['--t-lift', 'Card lift', -0.04, 0.1, 0.002, '', 'How much lighter (or darker) cards are than the page.'],
      ['--t-fill', 'Card fill', 0, 1, 0.05, '', '0 = outline-only cards.'],
      ['--t-line-a', 'Border strength', 0, 30, 0.5, ''],
      ['--t-txt-l', 'Text lightness', 0.1, 1, 0.01, ''],
      ['--t-dim-l', 'Secondary text', 0.2, 0.9, 0.01, ''],
      ['--t-p-h', 'Developer hue', 0, 360, 1, '', 'Default is amber.'],
      ['--t-v-h', 'Regulator hue', 0, 360, 1, '', 'Default is blue.'],
      ['--t-acc-c', 'Accent saturation', 0, 0.3, 0.005, ''],
      ['--t-acc-l', 'Accent lightness', 0.35, 0.95, 0.01, ''],
      ['--t-layer-c', 'Check-layer colour saturation', 0, 0.25, 0.005, '', 'On-chip, off-chip, personnel, intelligence labels.'],
    ]],
    ['Shape and depth', [
      ['--t-radius', 'Corner radius', 0, 32, 1, 'px'],
      ['--t-border', 'Border width', 0, 3, 0.5, 'px'],
      ['--t-pad', 'Card padding', 6, 36, 1, 'px'],
      ['--t-gap', 'Space between cards', 2, 32, 1, 'px'],
      ['--t-width', 'Page width', 640, 1400, 10, 'px'],
      ['--t-shadow', 'Shadow', 0, 1.5, 0.05, ''],
      ['--t-sheen', 'Top-edge highlight', 0, 2, 0.05, '', 'The thin light line on the top of cards, as in bento designs.'],
      ['--t-glow', 'Glow on the active player', 0, 1.5, 0.05, ''],
    ]],
    ['Type', [
      ['font:body', 'Body font'], ['font:head', 'Heading font'], ['font:label', 'Label font'],
      ['--t-fs', 'Base size', 12, 19, 0.5, 'px'],
      ['--t-scale', 'Heading scale', 1, 1.6, 0.01, '', 'Ratio between text sizes.'],
      ['--t-hw', 'Heading weight', 300, 800, 10, ''],
      ['--t-lh', 'Line height', 1.2, 2, 0.05, ''],
      ['--t-card-size', 'Card title size', 0.9, 2, 0.05, '', 'Titles inside cards, like "The rule".'],
      ['--t-sec-size', 'Section heading size', 1, 3, 0.05, '', '"How the game works" and "What you will play".'],
      ['--t-sec-w', 'Section heading weight', 300, 900, 10, ''],
      ['--t-label-size', 'Label size', 0.6, 1.1, 0.01, '', 'Small labels like "Briefing" and the stepper.'],
      ['--t-label-track', 'Label letter-spacing', -0.02, 0.2, 0.005, 'em'],
      ['opt:labelcase', 'Label case'],
    ]],
    ['Texture, illustration and motion', [
      ['opt:texture', 'Background texture'],
      ['--t-tex-a', 'Texture strength', 0, 15, 0.25, ''],
      ['--t-tex-size', 'Texture spacing', 8, 64, 1, 'px'],
      ['opt:illus', 'Illustrations'],
      ['--t-illus-h', 'Illustration height', 40, 180, 2, 'px'],
      ['--t-illus-w', 'Illustration line weight', 0.5, 3, 0.1, ''],
      ['opt:motion', 'Animation'],
      ['--t-motion', 'Animation speed', 0.2, 3, 0.1, '', '1 = normal.'],
      ['opt:cursor', 'Mouse glow', 'both = page and card edges'],
      ['--t-cursor-a', 'Glow strength', 0, 40, 0.5, ''],
      ['--t-cursor-size', 'Glow size', 80, 900, 10, 'px'],
      ['--t-cursor-h', 'Glow hue', 0, 360, 1, ''],
      ['--t-cursor-c', 'Glow colour', 0, 0.25, 0.005, '', '0 = white light, higher = more colour.'],
      ['opt:avatar', 'Player badge shape'],
      ['opt:btn', 'Button style'],
    ]],
  ];

  const PRESETS = {
    'Neutral bento': {vars: {}, fonts: {body: 'Inter', head: 'Inter', label: 'Geist Mono'},
      options: {texture: 'none', avatar: 'circle', labelcase: 'none', btn: 'ghost', illus: 'on', motion: 'on', cursor: 'both'}},
    'Editorial': {vars: {'--t-bg-h': '70', '--t-bg-c': '0.008', '--t-bg-l': '0.17', '--t-lift': '0.02', '--t-radius': '6px', '--t-sheen': '0', '--t-shadow': '0',
      '--t-acc-c': '0.1', '--t-hw': '400', '--t-scale': '1.32', '--t-label-track': '0.12em', '--t-line-a': '12', '--t-fs': '15px'},
      fonts: {body: 'Inter', head: 'Instrument Serif', label: 'IBM Plex Mono'},
      options: {texture: 'none', avatar: 'square', labelcase: 'upper', btn: 'ghost', illus: 'on', motion: 'on', cursor: 'off'}},
    'Paper (light)': {vars: {'--t-bg-h': '80', '--t-bg-c': '0.008', '--t-bg-l': '0.975', '--t-lift': '-0.018', '--t-txt-l': '0.22', '--t-dim-l': '0.5',
      '--t-acc-l': '0.58', '--t-acc-c': '0.14', '--t-line-a': '12', '--t-shadow': '0.12', '--t-sheen': '0', '--t-glow': '0.15', '--t-tex-a': '6'},
      fonts: {body: 'DM Sans', head: 'DM Sans', label: 'JetBrains Mono'},
      options: {texture: 'dots', avatar: 'circle', labelcase: 'none', btn: 'solid', illus: 'on', motion: 'on', cursor: 'cards'}},
    'Signal': {vars: {'--t-bg-l': '0.12', '--t-bg-c': '0', '--t-lift': '0.025', '--t-acc-c': '0.19', '--t-acc-l': '0.8', '--t-radius': '22px',
      '--t-glow': '0.6', '--t-tex-a': '9', '--t-hw': '620', '--t-sheen': '0.9', '--t-cursor-a': '16', '--t-cursor-c': '0.12'},
      fonts: {body: 'Geist', head: 'Space Grotesk', label: 'Geist Mono'},
      options: {texture: 'glow', avatar: 'circle', labelcase: 'none', btn: 'pill', illus: 'on', motion: 'on', cursor: 'both', hero: 'scan', herocolour: 'gradient'}},
    'Old war room': {vars: {'--t-bg-h': '255', '--t-bg-c': '0.035', '--t-bg-l': '0.19', '--t-lift': '0.025', '--t-radius': '9px', '--t-acc-c': '0.15',
      '--t-sheen': '0', '--t-shadow': '0', '--t-glow': '0.4', '--t-tex-a': '4.5', '--t-tex-size': '24px', '--t-label-track': '0.1em', '--t-hw': '500'},
      fonts: {body: 'System sans', head: 'System sans', label: 'System mono'},
      options: {texture: 'grid', avatar: 'hex', labelcase: 'none', btn: 'ghost', illus: 'off', motion: 'on', cursor: 'off', hero: 'type'}},
  };

  // Baseline: every token's value from style.css, before theme.json is applied.
  const themeTag = document.getElementById('theme-css');
  themeTag.disabled = true;
  const BASE = {};
  const cs = getComputedStyle(root);
  GROUPS.forEach(([, items]) => items.forEach(([id]) => { if (id.startsWith('--')) BASE[id] = cs.getPropertyValue(id).trim(); }));
  themeTag.disabled = false;

  /* Deep copy of a plain object. */
  const clone = o => JSON.parse(JSON.stringify(o));
  /* The saved look (from static/theme.json) as the panel's working state. */
  const fromSaved = () => ({vars: {...SAVED.vars}, fonts: {...SAVED.fonts}, options: {...SAVED.options}});
  let saved = fromSaved();
  let snapshots = clone(SAVED.snapshots || {});
  let note = SAVED.note || '';
  let cur;
  try { cur = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (e) { cur = null; }
  if (cur && cur.vars) {
    const lim = {}; GROUPS.forEach(([, items]) => items.forEach(([id, , min, max, , unit]) => { if (id.startsWith('--')) lim[id] = [min, max, unit]; }));
    Object.entries(cur.vars).forEach(([id, v]) => { const l = lim[id]; if (l) { const n = parseFloat(v); cur.vars[id] = Number.isFinite(n) ? Math.min(l[1], Math.max(l[0], n)) + (l[2] || '') : undefined; } });
  }
  const hadDraft = !!(cur && cur.vars);
  if (!hadDraft) cur = clone(saved);
  let comparing = false;

  /* Current value of a design variable (the draft's, or the default). */
  const val = id => cur.vars[id] ?? BASE[id];
  /* Parse a number from a CSS value such as "14px". */
  const num = v => parseFloat(v);
  const loaded = new Set();
  /* Load a Google font on demand when it is picked in the panel. */
  function loadFont(name) {
    const f = T.fonts[name]; if (!f || !f[1] || loaded.has(f[1])) return;
    loaded.add(f[1]); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = f[1]; document.head.appendChild(l);
  }

  /* Apply a look to the page.
   * @param {Object} state  {vars: {cssVar: value}, fonts: {slot: name}, options: {name: value}}
   * Uses: root.style.setProperty(), loadFont(), root.dataset.
   *
   * Pseudocode:
   *   for each (name, value) in state.vars: set the CSS variable on <html>
   *   for each font slot: loadFont(name); set its CSS variable to the font stack
   *   for each option: set data-<option> on <html> (e.g. data-hero="scan")
   */
  function apply(state) {
    Object.keys(BASE).forEach(id => {
      root.style.setProperty(id, state.vars[id] ?? BASE[id]);  // unset = the style.css default
    });
    const slots = {body: '--t-font-body', head: '--t-font-head', label: '--t-font-label'};
    Object.entries(slots).forEach(([slot, prop]) => {
      const name = state.fonts[slot]; if (T.fonts[name]) { loadFont(name); root.style.setProperty(prop, T.fonts[name][0]); }
    });
    Object.keys(T.options).forEach(k => { root.dataset[k] = state.options[k] || T.options[k][0]; });
  }

  /* True if the current look differs from the saved one. */
  const dirty = () => JSON.stringify(cur) !== JSON.stringify(saved);
  /* Keep the current draft in the browser's storage, so a reload keeps unsaved changes. */
  function persist() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(cur)); } catch (e) { /* storage unavailable */ }
    const s = panel.querySelector('.tn-status');
    s.textContent = dirty() ? 'Unsaved changes' : 'Matches the saved design';
    s.classList.toggle('dirty', dirty());
  }
  /* After any control changes: apply the look, keep the draft, update the controls. */
  function change() { comparing = false; apply(cur); persist(); syncInputs(); }

  // ---- Build the panel ----
  /* Escape text for safe use in HTML. */
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  /* Build one panel control.
   * @param {Array} spec  [id, label, min, max, step, unit, hint]; ids starting 'opt:' are drop-downs
   * @returns {string}  HTML for a slider with a number box, or a <select>
   */
  function control([id, label, min, max, step, unit, hint]) {
    if (id.startsWith('font:')) {
      const slot = id.slice(5);
      return `<label class="tn-row"><span class="tn-l">${label}</span><select data-font="${slot}">${Object.keys(T.fonts).map(n => `<option>${esc(n)}</option>`).join('')}</select></label>`;
    }
    if (id.startsWith('opt:')) {
      const k = id.slice(4);
      return `<label class="tn-row"><span class="tn-l">${label}</span><select data-opt="${k}">${T.options[k].map(n => `<option>${n}</option>`).join('')}</select></label>`;
    }
    return `<div class="tn-row tn-slider" title="${esc(hint || '')}"><span class="tn-l">${label}${hint ? ' <i>?</i>' : ''}</span>
      <input type="range" min="${min}" max="${max}" step="${step}" data-var="${id}" data-unit="${unit}" aria-label="${esc(label)}">
      <input type="number" min="${min}" max="${max}" step="${step}" data-num="${id}" aria-label="${esc(label)} value"><button class="tn-x" data-reset="${id}" title="Back to default" aria-label="Reset ${esc(label)}">↺</button></div>`;
  }

  const panel = document.createElement('aside');
  panel.className = 'tn';
  panel.innerHTML = `
    <div class="tn-head"><b>Design panel</b><span class="tn-status"></span><button class="tn-close" aria-label="Close design panel">×</button></div>
    <div class="tn-body">
      ${T.screens ? `<div class="tn-sec open"><button class="tn-h">Screen</button><div class="tn-c"><div class="tn-presets">${Object.keys(T.screens).map(n => `<button data-screen="${esc(n)}">${esc(n)}</button>`).join('')}</div></div></div>` : ''}
      <div class="tn-sec open"><button class="tn-h">Starting points</button><div class="tn-c">
        <div class="tn-presets">${Object.keys(PRESETS).map(p => `<button data-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        <p class="tn-hint">A preset replaces every setting. Tweak from there.</p>
        <button class="tn-replay">Replay title animation</button></div></div>
      ${GROUPS.map(([g, items], i) => `<div class="tn-sec${i === 0 ? ' open' : ''}"><button class="tn-h">${g}</button><div class="tn-c">${items.map(control).join('')}</div></div>`).join('')}
      <div class="tn-sec open"><button class="tn-h">Snapshots</button><div class="tn-c">
        <p class="tn-hint">Keep a few versions to compare. They are saved into the project with everything else.</p>
        <div class="tn-row"><input type="text" class="tn-snapname" placeholder="Name, e.g. A or warmer"><button class="tn-snapsave">Keep</button></div>
        <div class="tn-snaps"></div></div></div>
      <div class="tn-sec open"><button class="tn-h">Notes for Claude</button><div class="tn-c">
        <textarea class="tn-note" rows="4" placeholder="What you like, what feels off, what to try next. Saved with the design."></textarea></div></div>
    </div>
    <div class="tn-foot">
      <button class="tn-save tn-primary">${T.saveLabel || 'Save to project'}</button>
      <button class="tn-compare" title="Flip between your changes and the saved design">Before / after</button>
      <button class="tn-copy" title="Copy the settings to paste into chat">Copy</button>
      <button class="tn-revert" title="Throw away unsaved changes">Revert</button>
    </div>`;
  document.body.appendChild(panel);

  const fab = document.createElement('button');
  fab.className = 'tn-fab'; fab.innerHTML = '<span>◐</span> Design';
  fab.setAttribute('aria-label', 'Open design panel');
  document.body.appendChild(fab);

  /* Open or close the panel, and remember the choice. */
  function setOpen(o) { panel.classList.toggle('show', o); root.classList.toggle('tn-open', o); fab.classList.toggle('hide', o); try { localStorage.setItem(OPEN_KEY, o ? '1' : ''); } catch (e) { /* ignore */ } }
  fab.onclick = () => setOpen(true);
  panel.querySelector('.tn-close').onclick = () => setOpen(false);
  document.addEventListener('keydown', e => {
    if (e.key === '.' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen(!panel.classList.contains('show')); }
  });
  panel.querySelectorAll('.tn-h').forEach(h => h.onclick = () => h.parentElement.classList.toggle('open'));

  /* Make every control show the current value. */
  function syncInputs() {
    panel.querySelectorAll('[data-var]').forEach(r => { r.value = num(val(r.dataset.var)); });
    panel.querySelectorAll('[data-num]').forEach(r => { if (document.activeElement !== r) r.value = num(val(r.dataset.num)); });
    panel.querySelectorAll('[data-reset]').forEach(b => b.classList.toggle('on', cur.vars[b.dataset.reset] !== undefined));
    panel.querySelectorAll('[data-font]').forEach(s => { s.value = cur.fonts[s.dataset.font]; });
    panel.querySelectorAll('[data-opt]').forEach(s => { s.value = cur.options[s.dataset.opt] || T.options[s.dataset.opt][0]; });
    panel.querySelector('.tn-snaps').innerHTML = Object.keys(snapshots).length
      ? Object.keys(snapshots).map(n => `<span class="tn-snap"><button data-snap="${esc(n)}">${esc(n)}</button><button class="tn-x" data-snapdel="${esc(n)}" aria-label="Delete snapshot ${esc(n)}">×</button></span>`).join('')
      : '<span class="tn-hint">No snapshots yet.</span>';
    panel.querySelector('.tn-compare').classList.toggle('on', comparing);
  }

  /* Set one design variable from a control. */
  const setVar = (id, v, unit) => { cur.vars[id] = v + (unit || ''); change(); };
  panel.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.var) setVar(t.dataset.var, t.value, t.dataset.unit);
    if (t.dataset.num && t.value !== '' && Number.isFinite(+t.value)) { const r = panel.querySelector(`[data-var="${t.dataset.num}"]`); const v = Math.min(+r.max, Math.max(+r.min, +t.value)); setVar(t.dataset.num, String(v), r.dataset.unit); }
    if (t.classList.contains('tn-note')) note = t.value;
  });
  panel.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.font) { cur.fonts[t.dataset.font] = t.value; change(); }
    if (t.dataset.opt) { cur.options[t.dataset.opt] = t.value; change(); }
  });
  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.screen) { T.screens[b.dataset.screen](); return; }
    if (b.dataset.reset) { delete cur.vars[b.dataset.reset]; change(); }
    if (b.dataset.preset) { cur = clone(PRESETS[b.dataset.preset]); change(); flash(`Loaded "${b.dataset.preset}"`); }
    if (b.dataset.snap) { cur = clone(snapshots[b.dataset.snap]); change(); flash(`Loaded snapshot "${b.dataset.snap}"`); }
    if (b.dataset.snapdel) { delete snapshots[b.dataset.snapdel]; syncInputs(); flash('Snapshot deleted. Save to keep this.'); }
  });
  panel.querySelector('.tn-snapsave').onclick = () => {
    const i = panel.querySelector('.tn-snapname'); const n = i.value.trim() || `Version ${Object.keys(snapshots).length + 1}`;
    snapshots[n] = clone(cur); i.value = ''; syncInputs(); flash(`Kept "${n}". Save to project to store it.`);
  };
  panel.querySelector('.tn-compare').onclick = () => { comparing = !comparing; apply(comparing ? saved : cur); syncInputs(); flash(comparing ? 'Showing the saved design' : 'Showing your changes'); };
  panel.querySelector('.tn-replay').onclick = () => {
    const h = document.querySelector('.hero-title'); if (!h) return;
    const p = h.parentNode, n = h.cloneNode(true); p.replaceChild(n, h);
  };
  panel.querySelector('.tn-revert').onclick = () => { cur = clone(saved); change(); flash('Back to the saved design'); };
  /* Everything the panel saves: the look, snapshots, the note and any extra data. */
  const payload = () => ({...cur, snapshots, note, ...(T.extra ? T.extra() : {})});
  panel.querySelector('.tn-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(payload(), null, 2)); flash('Copied. Paste it into the chat.'); }
    catch (e) { flash('Could not copy. Use Save to project instead.'); }
  };
  panel.querySelector('.tn-save').onclick = async () => {
    try {
      const msg = await (T.save || saveToServer)(payload());
      saved = clone({vars: cur.vars, fonts: cur.fonts, options: cur.options}); persist();
      flash(msg, 6000);
    } catch (e) { flash(e.message || 'Saving failed.'); }
  };

  /* Save the look to static/theme.json through the app.
   * @param {Object} data  the look (from payload())
   * @returns {Promise<string>}  a message saying where it was saved
   * Uses: fetch('POST /__tuner/theme'), res.json().
   *
   * Pseudocode:
   *   res = await fetch(..., JSON.stringify(data)); d = await res.json()
   *   if !d.ok: throw an error
   *   return 'Saved to ' + d.path
   */
  async function saveToServer(data) {
    let d;
    try {
      const r = await fetch('/__tuner/theme', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
      d = await r.json();
    } catch (e) { d = null; }
    if (!d || !d.ok) throw new Error('Saving failed. Is flask still running?');
    return `Saved to ${d.path}.`;
  }

  // Lets the host page hand over a saved design that arrives later (the prototype loads it from storage).
  window.TUNER_ADOPT = theme => {
    saved = {vars: {...(theme.vars || {})}, fonts: {...SAVED.fonts, ...(theme.fonts || {})}, options: {...SAVED.options, ...(theme.options || {})}};
    snapshots = clone(theme.snapshots || {}); note = theme.note || '';
    panel.querySelector('.tn-note').value = note;
    if (!hadDraft) cur = clone(saved);
    apply(cur); syncInputs(); persist();
    if (T.adopt) T.adopt(theme);
  };

  let ft;
  /* Show a short message at the bottom of the screen for a few seconds. */
  function flash(msg, ms = 2600) {
    let f = document.querySelector('.tn-flash');
    if (!f) { f = document.createElement('div'); f.className = 'tn-flash'; document.body.appendChild(f); }
    f.textContent = msg; f.classList.add('show'); clearTimeout(ft); ft = setTimeout(() => f.classList.remove('show'), ms);
  }

  window.TUNER_PANEL = panel; window.TUNER_FLASH = flash;
  panel.querySelector('.tn-note').value = note;
  apply(cur); syncInputs(); persist();
  let open = !!T.openByDefault; try { const v = localStorage.getItem(OPEN_KEY); if (v !== null) open = !!v; } catch (e) { /* ignore */ }
  setOpen(open);
})();

// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Compute Verification Simulator: game front end. Styling comes from design tokens (style.css).
// Detection numbers come from the Flask API (sim/ package).

const ICON_CHIP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>';
/* Colour for a check. Checks are no longer colour-coded, so this always returns the text colour.
 * @param {Object} m  a check object
 * @returns {string}  the CSS colour 'var(--txt)'
 */
const CC = m => 'var(--txt)';   // checks are no longer colour-coded

let C = null;
let st = {sc: 'dom', stage: 'home', intro: 1, lay: {}, red: null, coins: {}, last: null, hist: [], cov: null,
          err: '', busy: false, drag: null, hideMission: {}, per: {}};
// Which scenario each stage plays: the international stage is State B checking State A.
const STAGE_SC = {home: 'dom', brief: 'dom', red: 'dom', res: 'dom', blue: 'dom', intro: 'int', iblue: 'int'};
/* Switch scenario, keeping each scenario's regulator work separate.
 * @param {string} sc  'dom' (local) or 'int' (international)
 * Uses: the global state object st, st.per (object keyed by scenario), Object.assign().
 *
 * Pseudocode:
 *   if sc is empty or already the current scenario: return
 *   st.per[st.sc] = {coins, last, hist, cov}     // save this scenario's work (object)
 *   st.sc = sc
 *   copy st.per[sc] back into st, or empty values {coins: {}, last: null, hist: [], cov: null}
 */
function useSc(sc) {
  if (!sc || st.sc === sc) return;
  st.per[st.sc] = {coins: st.coins, last: st.last, hist: st.hist, cov: st.cov};
  st.sc = sc;
  Object.assign(st, st.per[sc] || {coins: {}, last: null, hist: [], cov: null});
}

/* Shorthand for document.getElementById.
 * @param {string} id
 * @returns {HTMLElement|null}
 */
const $ = id => document.getElementById(id);
// Detection is never shown as a number: five bands, each with a picture (a gauge for the headline, a five-step bar elsewhere).
const BANDS = ['Very unlikely', 'Unlikely', 'Even chance', 'Likely', 'Very likely'];
const BAND_COL = ['#F09595', '#FAC775', '#B4B2A9', '#C0DD97', '#97C459'];
/* Turn a probability into a band number.
 * @param {number} p  probability 0-1
 * @returns {number}  0 Very unlikely (<.15), 1 Unlikely (<.35), 2 Even chance (<.65), 3 Likely (<.85), 4 Very likely
 * Uses: nested ternary (a ? b : c) operators.
 */
const bandOf = p => p < .15 ? 0 : p < .35 ? 1 : p < .65 ? 2 : p < .85 ? 3 : 4;
/* The band name for a probability plus a tail, e.g. 'Likely to catch'.
 * @param {number} p
 * @param {string} [tail='to catch']
 * @returns {string}
 * Uses: bandOf(), the BANDS array (5 strings), a template literal.
 */
const bandWord = (p, tail = 'to catch') => `${BANDS[bandOf(p)]}${tail ? ' ' + tail : ''}`;
/* Draw the five-step bar for a probability.
 * @param {number} p  probability 0-1
 * @param {boolean} [small]  smaller version
 * @returns {string}  HTML
 * Uses: bandOf(), BANDS and BAND_COL arrays, Array.map() and join().
 *
 * Pseudocode:
 *   b = bandOf(p)
 *   for each of the 5 bands i: a block coloured BAND_COL[b] if i <= b, else grey
 *   return the blocks inside a <span> with an aria-label for screen readers
 */
function bar5(p, small) {
  const b = bandOf(p), sz = small ? 'b5 sm' : 'b5';
  return `<span class="${sz}" role="img" aria-label="${BANDS[b]}">${BANDS.map((_, i) => `<i style="background:${i <= b ? BAND_COL[b] : 'var(--line-ui, var(--line))'}"></i>`).join('')}</span>`;
}
/* Draw the semicircle gauge for a probability.
 * @param {number} p  probability 0-1
 * @param {number} [w=170]  width in pixels
 * @returns {string}  SVG markup
 * Uses: bandOf(), Math.cos/Math.sin to place arcs and the needle, BAND_COL.
 *
 * Pseudocode:
 *   b = bandOf(p)
 *   arc(i) = an SVG path for band i's fifth of the semicircle, fully opaque if i == b else faded
 *   needle angle = middle of band b; end point from cos/sin
 *   return <svg> with the 5 arcs, the needle line and a centre dot
 */
function gauge(p, w = 170) {
  const b = bandOf(p), cx = 85, cy = 90, R = 65, seg = Math.PI / 5;
  const arc = i => { const a0 = Math.PI - i * seg - .03, a1 = Math.PI - (i + 1) * seg + .03;
    return `<path d="M${cx + R * Math.cos(a0)} ${cy - R * Math.sin(a0)} A${R} ${R} 0 0 1 ${cx + R * Math.cos(a1)} ${cy - R * Math.sin(a1)}" stroke="${BAND_COL[i]}" stroke-opacity="${i === b ? 1 : .35}"/>`; };
  const a = Math.PI - (b + .5) * seg, nx = cx + 52 * Math.cos(a), ny = cy - 52 * Math.sin(a);
  return `<svg class="gauge" width="${w}" height="${w * 100 / 170}" viewBox="0 0 170 100" role="img" aria-label="${BANDS[b]} to catch"><g fill="none" stroke-width="14">${[0, 1, 2, 3, 4].map(arc).join('')}</g>
    <line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="var(--txt)" stroke-width="2.5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="5" fill="var(--txt)"/></svg>`;
}
// Touch screens can't hover and phones have no room for side panels, so a few words and pieces differ there.
const TOUCH = matchMedia('(hover: none)'), PHONE = matchMedia('(max-width: 760px)');
/* Pick wording for the device.
 * @param {string} mouse  wording for a mouse
 * @param {string} touch  wording for a touch screen
 * @returns {string}
 */
const say = (mouse, touch) => TOUCH.matches ? touch : mouse;
/* On a phone, scroll to the result once it is drawn (it lands far below the button's place on the page). */
function showResult() { const r = $('result'); if (r && PHONE.matches) r.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'}); }
/* The bar fixed to the bottom of a phone screen: what is left to spend, any error, and the main button.
 * Hidden on wider screens by style.css.
 * @param {string} left  HTML for the left side
 * @param {string} button  HTML for the button
 * @returns {string}  HTML
 */
const actionBar = (left, button) => `<div class="abar">${st.err ? `<div class="err" role="alert">${esc(st.err)}</div>` : ''}<div class="abar-r"><div class="abar-l">${left}</div>${button}</div></div>`;
/* Show the data centre picture's text under it (phones only; desktop draws it inside the picture).
 * @param {Object[]} items  from dczoom.js: {t: 'status' | 'card' | 'note' | 'label', ...}
 * Uses: esc(), Array.map(). Order: what this state means, example readings, then the general explanation.
 */
function zoomPanel(items) {
  const el = $('dcz-panel'); if (!el) return;
  const of = t => items.filter(x => x.t === t);
  el.innerHTML = of('status').map(x => `<p class="zp-s ${x.on ? 'on' : ''}">${esc(x.body)}</p>`).join('')
    + of('label').map((x, i) => `<div class="zp-l"><span class="zp-n" style="color:${x.col}">${i + 1}</span><span><b>${esc(x.title)}</b> ${esc(x.body)}</span></div>`).join('')
    + of('card').map(x => `<div class="zp-c">${x.rows.map(([a, c, b, d]) => `<div><span style="color:${c}">${esc(a.trim())}</span>${b ? `<span style="color:${d || c}">${esc(b)}</span>` : ''}</div>`).join('')}</div>`).join('')
    + of('note').map(x => `<p class="dim">${esc(x.body)}</p>`).join('');
}
/* Write a list in words: 'a, b and c'.
 * @param {string[]} a
 * @returns {string}
 */
const joinAnd = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
/* Escape text for safe use inside HTML.
 * @param {*} s
 * @returns {string}  & < > " replaced with HTML entities (String.replace with a regular expression)
 */
const esc = s => String(s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
/* The current scenario's wording and rules in one object.
 * @returns {Object}  {...C.scenarios[st.sc], ...C.rules[st.sc]} (object spread merges the two)
 */
const S = () => ({...C.scenarios[st.sc], ...C.rules[st.sc]});
/* Use a check's international version (wording, steps, key costs) on the international page.
 * @param {Object} m  a check object
 * @returns {Object}  {...m, ...m.intl} internationally if the check has an intl object, else m
 */
const mx = m => (m && st.sc === 'int' && m.intl ? {...m, ...m.intl} : m);
/* The checks available in the current scenario, in their right version.
 * @returns {Object[]}  array of check objects (Array.filter() then Array.map(mx))
 */
const checks = () => C.checks.filter(m => !m.intl_only || S().spies).map(mx);
/* Look up one check by id, in its right version.
 * @param {string} id
 * @returns {Object}  check object (Array.find() then mx())
 */
const M = id => mx(C.checks.find(m => m.id === id));
/* Permission keys one step of a check costs.
 * @param {Object} m  a check object
 * @param {number} step  1-3
 * @returns {number}  m.step_keys[step - 1] if the check has a per-step array, else m.keys
 */
const stepKeys = (m, step) => (m.step_keys ? m.step_keys[step - 1] : m.keys);

/* POST to the Flask API and return its JSON.
 * @param {string} path  e.g. '/api/prover'
 * @param {Object} payload  data to send
 * @returns {Promise<Object>}  the parsed JSON reply
 * Uses: fetch(), JSON.stringify(), res.json(), async/await.
 *
 * Pseudocode:
 *   res = await fetch(path, POST, body = JSON of {scenario: st.sc, ...payload})
 *   data = await res.json()
 *   if !res.ok: throw new Error(data.error)
 *   return data
 */
async function api(path, payload) {
  const res = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'},
                                 body: JSON.stringify({scenario: st.sc, ...payload})});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

/* How many steps a number of coins buys for a check (same rule as sim/estimate.py level_of).
 * @param {string} id  check id
 * @param {number} c  coins on it
 * @returns {number}  step 0-3
 * Uses: M(), Math.min(), Math.floor().
 *
 * Pseudocode:
 *   m = M(id)
 *   return c < m.dev ? 0 : min(3, floor((c - m.dev) / m.coins))
 */
const levelOf = (id, c) => { const m = M(id); return c < m.dev ? 0 : Math.min(3, Math.floor((c - m.dev) / m.coins)); };
/* The most coins a check can take.
 * @param {Object} m
 * @returns {number}  m.dev + 3 * m.coins
 */
const maxCoins = m => m.dev + 3 * m.coins;
/* Total coins the regulator has placed.
 * @returns {number}  sum of Object.values(st.coins) using Array.reduce()
 */
const spent = () => Object.values(st.coins).reduce((a, b) => a + b, 0);
/* Total permission keys a coin allocation uses.
 * @param {Object} co  {check id: coins}
 * @returns {number}
 * Uses: checks(), levelOf(), stepKeys(), Array.reduce() as a running total.
 *
 * Pseudocode:
 *   total = 0
 *   for each check m: for step 1 .. levelOf(m.id, coins): total += stepKeys(m, step)
 *   return total
 */
const keysUsed = co => checks().reduce((s, m) => { let k = 0; for (let i = 1; i <= levelOf(m.id, co[m.id] || 0); i++) k += stepKeys(m, i); return s + k; }, 0);
/* How many of the 5 hidden chips have been placed.
 * @returns {number}  sum of st.lay[trick] over C.tricks (Array.reduce)
 */
const placed = () => C.tricks.reduce((s, t) => s + (st.lay[t.id] || 0), 0);
/* Describe a hiding plan in words.
 * @param {Object} l  {trick id: chips}
 * @returns {string}  e.g. '2 chips via split the run + 3 chips via hidden data centre' (filter, map, join)
 */
const layTxt = l => C.tricks.filter(t => l[t.id]).map(t => `${l[t.id]} chip${l[t.id] > 1 ? 's' : ''} via ${t.name.toLowerCase()}`).join(' + ');

/* Go to a stage of the game.
 * @param {string} s  'home' (front page), 'brief', 'red', 'res', 'blue', 'intro', 'iblue' or 'debrief'
 * Uses: useSc(), render(), STAGE_SC (object: stage -> scenario), document.startViewTransition(), loadCoverage().
 *
 * Pseudocode:
 *   change() = { useSc(STAGE_SC[s]); remember the last regulator scenario; st.stage = s; clear errors;
 *                render(); scroll to the top }
 *   if moving into or out of the front page and animations are on: document.startViewTransition(change)
 *   else: change()
 *   if s == 'debrief': loadCoverage()
 */
function go(s) {
  const change = () => { useSc(STAGE_SC[s]); if (['res', 'blue', 'intro', 'iblue'].includes(s)) st.lastReg = STAGE_SC[s]; st.stage = s; st.err = ''; render(); window.scrollTo(0, 0); };
  const morph = (st.stage === 'home') !== (s === 'home') && document.startViewTransition && document.documentElement.dataset.motion !== 'off';
  if (morph) document.startViewTransition(change); else change();
  if (s === 'debrief') loadCoverage();
}
/* Switch the debrief between Local and International.
 * @param {string} s  'dom' or 'int'
 * Uses: useSc(), render(), loadCoverage().
 */
function setSc(s) { useSc(s); st.err = ''; render(); if (st.stage === 'debrief') loadCoverage(); }
/* Show or hide the mission card on the current stage (flips a boolean in st.hideMission, then render()). */
function toggleMission() { st.hideMission[st.stage] = !st.hideMission[st.stage]; render(); }

/* After the chip plan changes: clear the old inspection result (st.red = null) and render(). */
function changeChips() { st.red = null; st.err = ''; render(); }
/* Put one more chip on a trick.
 * @param {string} id  trick id
 * Uses: placed(), changeChips().
 *
 * Pseudocode:
 *   if placed() >= 5: st.err = 'All 5 chips are placed ...'; render(); return
 *   st.lay[id] = (st.lay[id] || 0) + 1        // st.lay is an object used as a counter per trick
 *   changeChips()
 */
function addChip(id) {
  if (placed() >= C.hidden_chips) { st.err = 'All 5 chips are placed. Tap a placed chip to take it back first.'; render(); return; }
  st.lay[id] = (st.lay[id] || 0) + 1; changeChips();
}
/* Take one chip off a trick, if it has any.
 * @param {string} id  trick id
 * Uses: changeChips().
 */
function remChip(id) { if (st.lay[id]) { st.lay[id]--; changeChips(); } }
/* Start dragging a chip or coin.
 * @param {DragEvent} ev
 * @param {string} kind  'chip' or 'coin'
 * @param {string} from  where it came from ('tray' or a trick id)
 * Uses: st.drag (object), ev.dataTransfer.setData(), classList.add().
 */
function dStart(ev, kind, from) { st.drag = {kind, from}; ev.dataTransfer.setData('text/plain', kind); document.documentElement.classList.add('dragging-' + kind); }
addEventListener('dragend', () => document.documentElement.classList.remove('dragging-chip', 'dragging-coin'));
addEventListener('drop', () => document.documentElement.classList.remove('dragging-chip', 'dragging-coin'));
/* While dragging over a drop zone: allow the drop (ev.preventDefault()) and highlight the zone.
 * @param {DragEvent} ev
 * @param {HTMLElement} el
 */
function dOver(ev, el) { ev.preventDefault(); el.classList.add('over'); }
/* When a drag leaves a drop zone, remove its highlight.
 * @param {HTMLElement} el
 */
function dLeave(el) { el.classList.remove('over'); }
/* Drop a dragged chip onto a trick or back onto the tray.
 * @param {DragEvent} ev
 * @param {string} to  'tray' or a trick id
 * Uses: placed(), changeChips(), render().
 *
 * Pseudocode:
 *   d = st.drag; st.drag = null
 *   if d is missing, not a chip, or dropped where it came from: render(); return
 *   if d.from is a trick: st.lay[d.from] -= 1      // take it off the old trick
 *   else if 5 chips are already placed: render(); return
 *   if to is a trick: st.lay[to] += 1
 *   changeChips()
 */
function dDropChip(ev, to) {
  ev.preventDefault(); const d = st.drag; st.drag = null;
  if (!d || d.kind !== 'chip' || d.from === to) return render();
  if (d.from !== 'tray') { if (!st.lay[d.from]) return render(); st.lay[d.from]--; }
  else if (placed() >= C.hidden_chips) return render();
  if (to !== 'tray') st.lay[to] = (st.lay[to] || 0) + 1;
  changeChips();
}
/* Face the inspection: send the Developer's plan to the server.
 * Uses: placed(), api('/api/prover'), render(), async/await with try/catch.
 *
 * Pseudocode:
 *   if placed() < 5: st.err = 'Place all 5 chips first ...'; render(); return
 *   st.busy = true; render()                       // shows 'Running 300 simulated audits...'
 *   try: st.red = await api('/api/prover', {layout: st.lay})   // result object
 *   catch e: st.err = e.message
 *   st.busy = false; render()
 */
async function runRed() {
  if (placed() < C.hidden_chips) { st.err = `Place all 5 chips first (${placed()} of 5 placed).`; render(); return; }
  st.busy = true; st.err = ''; render();
  try { st.red = await api('/api/prover', {layout: st.lay}); } catch (e) { st.err = e.message; }
  st.busy = false; render(); if (st.red) showResult();
}

/* Drop a dragged coin onto a check.
 * @param {DragEvent} ev
 * @param {string} id  check id
 * Uses: addCoin(), render().
 */
function dDropCoin(ev, id) { ev.preventDefault(); const d = st.drag; st.drag = null; if (d && d.kind === 'coin') addCoin(id); else render(); }
/* Add one coin to a check, if the rules allow.
 * @param {string} id  check id
 * Uses: M(), S(), maxCoins(), spent(), keysUsed(), render().
 *
 * Pseudocode:
 *   c = st.coins[id] || 0                           // st.coins is an object of counters per check
 *   if c >= maxCoins(check): error 'already at its top step'; return
 *   if spent() >= budget: error 'You have no coins left ...'; return
 *   next = {...st.coins, [id]: c + 1}               // a copy with one more coin (object spread)
 *   if keys are limited and keysUsed(next) > keys: explain the treaty limit; return
 *   st.coins = next; render()
 */
function addCoin(id) {
  const m = M(id), s = S(); st.err = ''; const c = st.coins[id] || 0;
  if (c >= maxCoins(m)) { st.err = `${m.name} is already at its top step.`; render(); return; }
  if (spent() >= s.coins) { st.err = 'You have no coins left. Take coins back from another check first.'; render(); return; }
  const next = {...st.coins, [id]: c + 1};
  if (s.keys !== null && keysUsed(next) > s.keys) {
    const nk = keysUsed(next) - keysUsed(st.coins); st.err = `That step would use ${nk} permission key${nk > 1 ? 's' : ''}, and there aren't enough left. The treaty only lets ${s.verifier} do so much inside State A's facilities, and coins can't buy more keys. Free keys by taking coins off another inside check, or use checks that run from ${s.verifier}.`;
    render(); return;
  }
  st.coins = next; render();
}
/* Take one coin back from a check (decrements st.coins[id]), then render().
 * @param {string} id  check id
 */
function remCoin(id) { if (st.coins[id]) { st.coins[id]--; st.err = ''; render(); } }
/* Run the regulator's audit.
 * Uses: checks(), levelOf(), api('/api/verifier'), render(), st.hist (array of rounds).
 *
 * Pseudocode:
 *   if no check has a full step: st.err = 'No check is switched on yet ...'; render(); return
 *   st.busy = true; render()
 *   try:
 *       st.last = await api('/api/verifier', {coins: st.coins})          // result object
 *       st.hist.push({est, layout, why, singles} from st.last)             // keep this round
 *   catch e: st.err = e.message
 *   st.busy = false; render()
 */
async function runBlue() {
  if (!checks().some(m => levelOf(m.id, st.coins[m.id] || 0))) { st.err = 'No check is activated yet. Pay for at least one step in full.'; render(); return; }
  st.busy = true; st.err = ''; render();
  try {
    st.last = await api('/api/verifier', {coins: st.coins});
    st.hist.push({est: st.last.estimate, layout: st.last.layout, why: st.last.why, singles: st.last.singles});
  } catch (e) { st.err = e.message; }
  st.busy = false; render(); if (!st.err) showResult();
}

/* Load the debrief table for the current scenario.
 * Uses: api('/api/coverage'), render().
 *
 * Pseudocode:
 *   try: st.cov = await api('/api/coverage', {levels, works} from st.last, or {} if no audit yet)
 *   catch e: st.err = e.message
 *   render()
 */
async function loadCoverage() {
  try { st.cov = await api('/api/coverage', st.last ? {levels: st.last.levels, works: st.last.works} : {}); render(); }
  catch (e) { st.err = e.message; render(); }
}

// Shared pieces --------------------------------------------------------------
/* The current error message as HTML.
 * @returns {string}  '<div class="err">...</div>', or '' if st.err is empty
 */
const err = () => st.err ? `<div class="err">${esc(st.err)}</div>` : '';
/* Draw one draggable chip.
 * @param {string} f  where the chip sits: 'tray' or a trick id
 * @returns {string}  HTML; chips on a trick can be tapped to remove them (remChip)
 */
const chipI = f => `<span class="chip" draggable="true" ondragstart="dStart(event,'chip','${f}')" ${f !== 'tray' ? `onclick="event.stopPropagation();remChip('${f}')" title="Tap to take back"` : ''}>${ICON_CHIP}</span>`;


/* Draw the mission card.
 * @param {string} colour  CSS colour (kept for older calls)
 * @param {string[]} steps  numbered steps (HTML strings)
 * @param {string} goal  the goal sentence ('' for none)
 * @param {string} short  one-line summary shown when the card is hidden
 * @returns {string}  HTML
 *
 * Pseudocode:
 *   if st.hideMission[st.stage]: return a one-line card with a Show button
 *   return the card: 'Mission' tag, Hide button, <ol> of steps, glowing goal box (first letter capitalised)
 */
function mission(colour, steps, goal, short) {
  if (st.hideMission[st.stage]) return `<div class="pnl mission" ><div class="hd"><span class="m-tag">Your mission</span><span class="dim small">${short}</span><button onclick="toggleMission()">Show</button></div></div>`;
  return `<div class="pnl mission" ><div class="hd"><span class="m-tag">Your mission</span><button onclick="toggleMission()">Hide</button></div>
    <ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol>${goal ? `<div class="goal"><span class="g-lab">Goal</span>${goal.charAt(0).toUpperCase() + goal.slice(1)}</div>` : ''}</div>`;
}

/* Draw a module number badge.
 * @param {number} n
 * @returns {string}  HTML
 */
function num(n) { return `<span class="mod-n">${n}</span>`; }
/* Draw a pre-briefing mission card.
 * @param {string} colour, label, title, text  wording (strings)
 * @param {string[]} mods  modules to read (HTML strings)
 * @param {string} lead  the line that introduces the modules
 * @param {string} [ill]  optional illustration (SVG string)
 * @returns {string}  HTML
 * Uses: num(), Array.map() for the module list.
 */
function brief(colour, label, title, text, mods, lead, ill) {
  const hd = `<div class="hd"><span class="m-tag">${label}</span><button onclick="toggleMission()">${st.hideMission[st.stage] ? 'Show' : 'Hide'}</button></div>`;
  if (st.hideMission[st.stage]) return `<div class="pnl mission">${hd}</div>`;
  const top = `<div class="t-title" style="margin-top:8px">${title}</div><div class="dim small" style="margin-top:6px">${text}</div>`;
  return `<div class="pnl mission">${hd}${ill ? `<div class="row-ill brief-ill">${ill}<div>${top}</div></div>` : top}
    <div class="small" style="margin-top:12px">${lead}</div>
    <ul class="mods">${mods.map((x, i) => `<li>${num(i + 1)}<span>${x}</span></li>`).join('')}</ul></div>`;
}

/* A 'Today' badge for checks usable today (nothing for checks that still need R&D).
 * @param {Object} m  a check object
 * @returns {string}  HTML or ''
 */
function readiness(m) { if (m.ready !== 'today') return ''; const r = C.readiness[m.ready]; return `<span class="rd r-${m.ready}" title="${esc(m.ready_note)}"><i></i>${r.label}</span>`; }

/* Draw an inspection result.
 * @param {Object} res  the API result object (from /api/prover or /api/verifier)
 * @param {string} [who]  'p' for the Developer's view, otherwise the Regulator's
 * @returns {string}  HTML from caughtList() or catchList()
 */
function outcome(res, who) {
  if (who === 'p') return caughtList(res);
  return catchList(res);
}

// Regulator's view, mirroring the Developer's: ways you could catch them, most likely first, then why.
const CAUGHT_V = {reg: 'Registry inspections find missing or silent chips', pow: 'Power meters see extra electricity at a registered site',
  ins: 'An insider reports it or slips up in an interview', logs: 'Attested chip logs show the altered logs', snap: 'Proof of training links the "separate" runs', intel: 'Intelligence services spot the hidden site'};
/* The Regulator's result: gauge, ways the evasion could be caught, and an explanation.
 * @param {Object} res  /api/verifier result: res.estimate {any, proven, parts[], unseen[]}, res.layout
 * @returns {string}  HTML
 * Uses: gauge(), bandWord(), bar5(), bandOf(), esc(), CAUGHT_V and EXPOSES (objects of sentences),
 *       REASON (object of functions), WHO (object of names), joinAnd() to write 'a, b and c'.
 *
 * Pseudocode:
 *   used = array of trick ids in the plan
 *   html = gauge + 'Chance of catching ...' + band word
 *   for each part x in e.parts (already sorted most likely first):
 *       ex = tricks it exposes (all used tricks for insiders), as phrases from EXPOSES
 *       html += <li> CAUGHT_V[x.check] + ': this exposes that ' + joinAnd(ex) + bar5(x.p) </li>
 *   [top, next] = the first two parts (array destructuring)
 *   explanation = 'The developer tried every plan ...'
 *               + 'The chance of catching the evasion is <level> because ' + REASON[top.check](top.p)
 *               + (next ? WHO[next.check] + ' also add(s) a smaller chance ...' : '')
 *               + (unseen ? 'None of the verification methods in place will detect that ...' : '')
 *   internationally, if intelligence raised the chance: add the 'With evidence that can be shown' line
 *   return html + 'Explanation' + explanation
 */
function catchList(res) {
  const e = res.estimate, lay = res.layout || {}, s = S(), intl = st.sc === 'int';
  const used = C.tricks.filter(t => lay[t.id] || (t.id === 'edit' && lay.withhold)).map(t => t.id);
  let h = `<div class="score"><div>${gauge(e.any)}</div><div><div class="mono dim">Chance of catching ${s.prover}</div><div class="score-w" style="color:${BAND_COL[bandOf(e.any)]}">${bandWord(e.any)}</div></div></div>`;
  h += `<div class="cl-h">Ways the evasion could be caught <span class="dim">(most likely first)</span></div><ul class="cl">`;
  if (!e.parts.length) h += `<li><span class="small dim">None. No check can detect this circumvention technique.</span></li>`;
  e.parts.forEach(x => { const ex = (x.check === 'ins' ? used : (x.exposes || [])).map(t => EXPOSES[t]).filter(Boolean);
    h += `<li><span class="small dim">${CAUGHT_V[x.check] || esc(x.label)}${ex.length ? `: this exposes that ${joinAnd(ex)}` : ''}${x.suspicion ? ' (suspicion only, since the evidence cannot be shown)' : ''}.</span><span class="row-b">${bar5(x.p, 1)}<span class="dim small">${BANDS[bandOf(x.p)]}</span></span></li>`; });
  h += `</ul>`;
  const level = ['very low', 'low', 'medium', 'high', 'very high'][bandOf(e.any)];
  const [top, next] = e.parts, unseen = (e.unseen || []).map(t => EXPOSES[t]);
  const REASON = {ins: p => p >= .35 ? 'the plan needs many staff, and any one of them could leak it'
      : next ? 'an insider could leak the evasion' : 'the only real chance is an insider leaking the evasion, and few people know about it',
    pow: () => 'some of the hidden chips run at a registered site, where the power meter shows the extra electricity',
    reg: () => 'inspections against the registry would show that some chips were unrecorded',
    logs: () => 'attested chip logs expose the altered logs',
    snap: () => 'proof of training links the runs declared as separate',
    intel: () => 'intelligence could spot the hidden site, though only as suspicion'};
  const WHO = {ins: 'Insiders who know of the evasion', pow: 'Power meters at the registered site', reg: 'Registry inspections', logs: 'Attested chip logs', snap: 'Proof of training', intel: 'Intelligence services'};
  let ex = `<p>${s.Prover} tried every plan and chose the one the checks are weakest against. `;
  ex += !top ? `The chance of catching the evasion is very low because none of the verification methods in place can detect this plan.`
    : `The chance of catching the evasion is ${level} because ${(REASON[top.check] || (() => esc(top.label).toLowerCase()))(top.p)}.${next ? ` ${WHO[next.check] || 'Other checks'} also ${next.check === 'snap' ? 'reduces' : 'reduce'} the chance that a developer can circumvent regulations.` : ''}`;
  ex += `${unseen.length ? ` None of the verification methods in place will detect that ${joinAnd(unseen)}.` : ''}</p>`;
  if (intl && e.proven < e.any - .01) ex += `<p>With evidence that can be shown: ${bandWord(e.proven, '').toLowerCase()}. Intelligence adds suspicion and can point to more evidence, but what it finds can't be shared without exposing its sources.</p>`;
  h += `<div class="cl-h">Explanation</div><div class="cl-ex small dim">${ex}</div>`;
  return h;
}

// Developer's view: the ways this plan could still get caught, most likely first, then an explanation.
const CAUGHT_BY = {reg: 'Registry inspections find missing or silent chips', pow: 'Power meters see extra electricity at a registered site',
  ins: 'An insider reports it or slips up in an interview', logs: 'Attested chip logs show altered logs', snap: 'Proof of training links the "separate" runs', intel: 'Spies spot the hidden chips'};
const EXPOSES = {split: 'the run was split', edit: 'the logs were tampered with', unreg: 'some chips were never registered',
  relocate: 'registered chips were moved to a secret site', hidden: 'there is a hidden data centre', cloud: 'compute was rented through shell companies'};
/* The Developer's result: gauge, ways the evasion could be caught, and an explanation.
 * @param {Object} res  /api/prover result: res.estimate {any, parts[], unseen[]}, res.layout
 * @returns {string}  HTML
 * Uses: gauge(), bandWord(), bar5(), CAUGHT_BY and EXPOSES (objects), REASON (object of functions), WHO, joinAnd().
 *
 * Pseudocode:
 *   html = gauge + 'Chance of being caught' + band word
 *   for each part x (most likely first):
 *       html += <li> CAUGHT_BY[x.check] + ': this exposes that ' + joinAnd(exposed tricks) + bar5(x.p) </li>
 *   [top, next] = e.parts
 *   explanation = 'The risk of being caught is <level> because ' + REASON[top.check](top.p)
 *               + (next ? WHO[next.check] + ' also add a smaller risk.' : '')
 *               + (unseen ? 'No verification method available today can detect that ...' : '')
 *   if 'split' is in e.unseen: add the Proof of Training paragraph
 *   return html + 'Explanation' + explanation
 */
function caughtList(res) {
  const e = res.estimate, lay = res.layout || {};
  const used = C.tricks.filter(t => lay[t.id] || (t.id === 'edit' && lay.withhold)).map(t => t.id);
  let h = `<div class="score"><div>${gauge(e.any)}</div><div><div class="mono dim">Chance of being caught</div><div class="score-w" style="color:${BAND_COL[bandOf(e.any)]}">${bandWord(e.any, 'to be caught')}</div></div></div>`;
  h += `<div class="cl-h">Ways the evasion could be caught <span class="dim">(most likely first)</span></div><ul class="cl">`;
  if (!e.parts.length) h += `<li><span>None. No compute verification method that is ready today can see this plan.</span></li>`;
  e.parts.forEach(x => { const ex = (x.check === 'ins' ? used : (x.exposes || [])).map(t => EXPOSES[t]).filter(Boolean);
    h += `<li><span class="small dim">${CAUGHT_BY[x.check] || esc(x.label)}${ex.length ? `: this exposes that ${joinAnd(ex)}` : ''}${x.suspicion ? ' <span class="dim">(suspicion only)</span>' : ''}.</span><span class="row-b">${bar5(x.p, 1)}<span class="dim small">${BANDS[bandOf(x.p)]}</span></span></li>`; });
  h += `</ul>`;
  // Why the overall chance lands where it does: the biggest risk, any smaller one, and what nothing can see.
  const level = ['very low', 'low', 'medium', 'high', 'very high'][bandOf(e.any)];
  const [top, next] = e.parts, unseen = (e.unseen || []).map(t => EXPOSES[t]);
  const REASON = {ins: p => p >= .35 ? 'the plan needs many staff, and any one of them could leak it'
      : next ? 'an insider could leak the evasion' : 'the only real risk is an insider leaking the evasion, and few people know about it',
    pow: () => 'some of the hidden chips run at the registered site, where the regulator can check the power meter and see the extra electricity',
    reg: () => 'inspections against the registry would show that some chips were unrecorded'};
  const WHO = {ins: 'Insiders who know of the evasion', pow: 'Power meters at the registered site', reg: 'Registry inspections'};
  let ex = !top ? `<p>The risk of being caught is very low because no check in place today can detect this plan.</p>`
    : `<p>The risk of being caught is ${level} because ${(REASON[top.check] || (() => esc(top.label).toLowerCase()))(top.p)}.${next ? ` ${WHO[next.check] || 'Other checks'} also add a smaller risk.` : ''}${unseen.length ? ` No verification method available today can detect that ${joinAnd(unseen)}.` : ''}</p>`;
  if ((e.unseen || []).includes('split')) ex += `<p>Since the logs of a split run remain genuine, and no current compute verification method can reconcile training runs to show they stem from the same model, this is a genuine gap. Developing the proof of training method will close this gap, since it records snapshots of the model as it trains, allowing inspectors to match runs together.</p>`;
  if (ex) h += `<div class="cl-h">Explanation</div><div class="cl-ex small dim">${ex}</div>`;
  return h;
}


/* Link to the 'See how this was worked out' page.
 * @param {Object} layout  {trick: chips}
 * @param {Object} [coins]  {check: coins}
 * @param {string[]} [works]  checks that survived R&D
 * @returns {string}  HTML <a> whose URL query is built with URLSearchParams and JSON.stringify()
 */
function inspectLink(layout, coins, works) {
  const q = new URLSearchParams({scenario: st.sc, layout: JSON.stringify(layout)});
  if (coins) q.set('coins', JSON.stringify(coins));
  if (works) q.set('works', JSON.stringify(works));
  return `<a href="/inspect?${q}" target="_blank">See how this was worked out</a> <span class="dim small">(the chips, each check, and the logs)</span>`;
}



/* Draw a check's coin slots: R&D slots (if needed), then 3 steps.
 * @param {Object} m  check object
 * @param {number} c  coins on it
 * @returns {string}  HTML
 * Uses: S(), stepKeys(), C.readiness, Array.from({length: n}) to repeat slots.
 *
 * Pseudocode:
 *   used = c                                         // coins still to place into slots (a counter)
 *   if m.dev > 0: fill min(used, m.dev) R&D slots; used -= that
 *   for step = 1..3:
 *       f = min(used, m.coins) slots filled; used -= f
 *       live = (f == m.coins) and development is paid
 *       draw the step's coin slots (and key slots internationally), marked live, with a hover note
 *   return the HTML
 */
function track(m, c) {
  const s = S(); let h = '', used = c;
  const keysTxt = step => { const k = stepKeys(m, step); return k ? (s.keys !== null ? ` + ${k} permission key${k > 1 ? 's' : ''}, used automatically` : '') : (s.keys !== null ? ', no keys needed' : ''); };
  if (m.dev) {
    const f = Math.min(used, m.dev); used -= f;
    const r = C.readiness[m.ready];
    h += `<span class="dev-wrap"><span class="grp dev" tabindex="0" aria-label="R&amp;D: ${r.label}, succeeds ${r.succeeds}">${Array.from({length: m.dev}, (_, i) => `<span class="sock ${i < f ? 'f' : ''}"></span>`).join('')}<span class="n">R&amp;D</span><span class="tip"><b>Chance of success: ${r.succeeds} (${r.pct}%)</b><br>Methods that need R&amp;D fail ${r.fails}. You find out whether it worked when the audit runs, and the coins are spent either way.<span class="c">Cost: ${m.dev} coins</span></span></span><span class="dev-lab">${r.label} · fails ${r.fails.replace(' time', '').replace('in ', 'in ')}</span></span>`;
  }
  for (let step = 1; step <= 3; step++) {
    const f = Math.max(0, Math.min(used, m.coins)); used -= f; const live = f === m.coins && c >= m.dev;
    const extra = '';
    h += `<span class="grp ${live ? 'live' : ''}" tabindex="0">${Array.from({length: m.coins}, (_, i) => `<span class="sock ${i < f ? 'f' : ''}"></span>`).join('')}${s.keys !== null ? Array.from({length: stepKeys(m, step)}, () => `<span class="sock k ${live ? 'f' : ''}"></span>`).join('') : ''}<span class="n">${step}</span><span class="tip"><b>Step ${step}: ${m.steps[step]}</b><br>${m.step_help[step]}${extra}<span class="c">Cost: ${m.coins} coin${m.coins > 1 ? 's' : ''}${keysTxt(step)}</span></span></span>`;
  }
  return h;
}

/* The stages of the game: the briefing, then the four parts you play.
 * @returns {Object[]}  array of {k: stage key, n: number label, t: title, c: colour class, d: description, also: extra stages}
 */
function gameSteps(s) {
  return [
    {k: 'brief', n: '00', t: 'Briefing', s: 'Briefing', c: 'b', d: 'What a data centre is, why training compute is regulated, and who the two actors are. Start here if this is new to you.'},
    {k: 'red', n: '01', t: 'Developer', s: 'Developer', c: 'p', d: 'Hide the 5 additional chips from the regulator. Pick a technique for each, then see whether you are likely to be caught by the regulator.'},
    {k: 'res', also: ['blue'], n: '02a', t: 'Regulator – local', s: 'Local', c: 'v', d: 'Implement compute verification methods to check if local developers have falsely declared runs. Verification is essential for enforceable regulations. If developers know that regulators have no way to check their training runs, they are unlikely to comply with regulations.'},
    {k: 'intro', also: ['iblue'], n: '02b', t: 'Regulator – international', s: 'International', c: 'i', d: 'Implement compute verification methods to check if developers in a foreign country have under-declared runs. Such cross-state verification would be crucial for a pause on AI (e.g. if states agree to pause the training of new frontier models). Cross-state checks are likely to be more restrictive, since states are resistant to giving foreign adversaries direct access to critical infrastructure like data centres.'},
    {k: 'debrief', n: '03', t: 'Debrief', s: 'Debrief', c: '', d: 'Compare your local and international setups: which checks catch which techniques, where the gaps are, and why.'},
  ];
}
/* Go to a stage; a regulator part opens its pre-briefing the first time (st.seenRes / st.seenIntro), then goes straight to the checks.
 * @param {string} k  stage key
 */
function goStep(k) { if (k === 'brief') return startIntro(1); go(k === 'res' && st.seenRes ? 'blue' : k === 'intro' && st.seenIntro ? 'iblue' : k); }
/* Go to the local ('res') or international ('intro') regulator part.
 * @param {string} sc  'dom' or 'int'
 */
function goPart(sc) { goStep(sc === 'int' ? 'intro' : 'res'); }
/* Draw the stage tabs.
 * @param {boolean} bar  true for the compact step bar while playing, false for the list on the front page
 * @returns {string}  HTML buttons from gameSteps().map()
 */
function stepCards(bar) {
  return gameSteps(S()).map((x, i) => {
    const on = st.stage === x.k || (x.also || []).includes(st.stage);
    return `<button class="step pnl ${x.c} ${on ? 'on' : ''}" style="view-transition-name:step-${i + 1}" onclick="goStep('${x.k}')"${on ? ' aria-current="step"' : ''}>
    <span class="n mono">${x.n}</span>${bar ? `<span class="t" aria-label="${x.t}"><span class="t-long">${x.t}</span><span class="t-short">${x.s}</span></span>` : `<span class="t">${x.t}</span>`}${bar ? '' : `<span class="d">${x.d}</span>`}</button>`;
  }).join('');
}



// ---- Key terms: dotted underline, definition on hover or focus ----
const TERMS = [
  [/\btraining runs?\b|\b(?:the|one|a) run\b/i, 'Training run', 'One task that trains an AI model from start to finish, on many chips at once for weeks or months. Here the developer\'s run used 10 chips, and the rule caps an unreported run at 5.'],
  [/\bchip registry\b|\bregistry\b/i, 'Registry', 'The regulator\'s list of every registered data centre and every high-end AI chip, and which facility each chip sits in.'],
  [/\bunregistered\b/i, 'Unregistered chips', 'Chips that are not on the registry, for example smuggled in. The regulator doesn\'t know they exist, so it can\'t ask where they are.'],
  [/\battested (?:chip )?logs?\b|\battestation\b/i, 'Attested chip logs', 'A protected area inside the chip seals its own logs and can give certified claims about the work, like total training compute, without revealing the model, its weights or its data. If a developer changes the log, the seal will be broken.'],
  [/\bshell compan(?:y|ies)\b/i, 'Shell companies', 'Companies that look unrelated to the developer but rent compute on its behalf.'],
  [/\binsider reporting\b|\binsiders?\b/i, 'Insider reporting', 'A whistleblower programme plus staff interviews. The more people in on a secret, the more likely one reports it or slips up.'],
  [/\blogs?\b/i, 'Logs', 'Each chip\'s record of what it ran and when. The developer hands these over as evidence. Without attested logging, the developer can quietly edit them.'],
  [/\bsnapshots?\b/i, 'Snapshot', 'A record of the model at one point in its training. Each snapshot links back to the one before it, so a regulator can see whether one run continues from another.'],
  [/\bunregistered (?:site|data centre|facility)\b|\bhidden (?:facility|data centre)\b|\bsecret site\b/i, 'Unregistered site', 'A data centre the regulator hasn\'t been told about. No inspections or meters reach it.'],
  [/\bregistered site\b/i, 'Registered site', 'A data centre on the registry: the regulator knows it exists, so inspectors and power meters can reach it.'],
  [/\bpower meter(?:s|ing)?\b/i, 'Power metering', 'Meters on a site\'s electricity supply. Training draws a lot of power, so extra chips running show up as extra load.'],
  [/\bproof of training\b/i, 'Proof of training', 'Snapshots of the model and data taken during training, so a verifier can rerun small parts and trace "separate" runs back to one, without seeing the model itself.'],
  [/\bpermission keys?\b/i, 'Permission keys', 'Between countries, inspections inside the other state are limited by treaty. Each key is one inspection right; coins can\'t buy more.'],
];
// The data centre zoom on the briefing: four stops across three levels, each introducing one term.
const ZOOM_TEXT = [
  ['0 · Network', 'How a request reaches a data centre', 'When you use an AI model on your laptop or phone, the work is not done on your device. Your request travels through fibre-optic cables, often along the seabed between continents, to a <b>data centre</b>. The chips there do the work and send the answer back.'],
  ['1 · Facility', 'A data centre', 'A data centre powers thousands of chips. You may think of a chip as a component of a computer. Each chip works on a <b>run</b>, which is a task the chip must complete. There are different kinds of runs, but compute verification is concerned mostly with <b>training runs</b>, the huge runs that create a new AI model. The chip keeps a <b>log</b>, which is a record of which task it has worked on.'],
  ['2 · Racks', 'Inside a data hall', 'Each rack holds a stack of <b>servers</b>, which are individual computers. Each server contains several chips.'],
  ['3 · Server', 'Inside one server', 'There are two kinds of chip. <b>CPUs</b> (orange) power the server generally. <b>AI chips</b>, also called GPUs (blue), do the training of AI models. In this image, there are 10 of them. When this game refers to "chips", it means the AI chips. The AI chips are the main thing regulations target.'],
  ['4 · AI chip', 'What a chip is doing', 'Each AI chip works on a <b>run</b>, which is a task it must complete. There are different kinds of tasks, but in the context of AI compute verification, the key runs are <b>training runs</b>, which are huge runs that create a new AI model. As it works, the chip keeps a <b>log</b> of the work it is doing, which is a record of which task it worked on.'],
];
// Developer zoom: one frame per hiding technique, numbered to match the cards below.
const DEV_LEVEL = {split: 'AI chip (the run)', edit: 'AI chip (the log)', unreg: 'Server (the chips)', relocate: 'Facility', hidden: 'Facility', cloud: 'Facility'};
const DEV_ZOOM_NOTE = {
  split: 'Why split? Since the rule only requires reporting a run on more than 5 chips, declaring one 10-chip run as two 5-chip runs keeps each under the limit.',
  edit: 'Edit a chip\'s log so it is recorded as idle, such that the run looks smaller than it is and does not cross the 5-chip threshold.',
  unreg: 'The <b>registry</b> is the regulator\'s list of every AI chip and where it should be. A chip that was never registered is unknown.',
  cloud: 'Instead of using its own chips, the developer rents a cloud provider\'s chips through companies that look unrelated. Nothing changes at its own sites.',
};
let zoomStop = 0, zoomObj = null;

/* HTML for the zoomable data-centre picture on the Developer or Regulator page.
 * @param {string} mode  'dev' or 'reg'
 * @param {Object[]} items  tricks or checks, one tab each
 * @returns {string}  HTML: canvas, numbered tabs, title, Without/With switch, 'More detail' drop-down
 */
function zoomBox(mode, items) {
  const words = ['Without', 'With'];
  return `<div id="dcz" data-mode="${mode}"><canvas class="dcz"></canvas>
    <div class="dcz-tabs${mode === 'reg' ? ' chk' : ''}" id="dcz-tabs">${items.map((t, i) => `<button class="dcz-tab" onclick="zoomShow('${t.id}', true)"><span class="tnum${mode === 'reg' ? ' chk' : ''}">${i + 1}</span>${t.short}</button>`).join('')}</div>
    <div class="dcz-cap"><div class="dcz-capbar"><div><div class="t-title" id="dcz-tt"></div><div class="mono dim" id="dcz-lv" style="margin-top:2px"></div></div>
      <div class="seg${mode === 'reg' ? ' chk' : ''}" role="group" aria-label="${words.join(' or ')}"><button id="dcz-b0" onclick="zoomObj.setPhase(0)">${words[0]}</button><button id="dcz-b1" onclick="zoomObj.setPhase(1)">${words[1]}</button></div></div>
      <div id="dcz-panel"></div>
      <details class="more"><summary>More detail</summary><div class="dim small" id="dcz-df"></div></details></div></div>`;
}
const REG_LEVEL = {reg: 'Facility and racks', pow: 'Facility', logs: 'AI chip (the log)', snap: 'AI chip (the run)', ins: 'Facility (the staff)', intel: 'Outside the facility'};
/* Show one frame of the zoom picture.
 * @param {string} id  trick or check id
 * @param {boolean} [stay]  if false, scroll the picture into view (scrollIntoView)
 */
function zoomShow(id, stay) { if (!zoomObj) return; zoomObj.show(id); if (!stay) document.getElementById('dcz').scrollIntoView({behavior: 'smooth', block: PHONE.matches ? 'start' : 'center'}); }
/* Start the zoom picture once render() has drawn its box.
 * Uses: window.mountDCZoom() (static/dczoom.js), checks(), C.tricks, ZOOM_TEXT / DEV_LEVEL / DEV_ZOOM_NOTE / REG_LEVEL (lookup objects).
 *
 * Pseudocode:
 *   box = #dcz; if no box, already started (box.dataset.on), or dczoom.js missing: return
 *   if the Regulator page:
 *       zoomObj = mountDCZoom(box, {checks: true, notes: {check: [title, description]},
 *                                   onStop(n): update the title, layer line, detail and active tab})
 *   else:
 *       zoomObj = mountDCZoom(box, {hiding: on the Developer page, notes per trick,
 *                                   onStop(n): Developer page -> update for trick n;
 *                                              briefing -> show ZOOM_TEXT[n], dots and Back/Next})
 *       on the briefing: wire the Back/Next buttons to zoomObj.go(stop - 1 / stop + 1)
 */
function mountZoom() {
  const box = document.getElementById('dcz');
  if (!box || box.dataset.on || !window.mountDCZoom) return;
  box.dataset.on = 1; box.dataset.key = st.stage + st.sc;
  // On a phone the tabs are one swipeable row: keep the chosen one in view.
  const showTab = n => { const row = $('dcz-tabs'), b = row.children[n]; if (row.scrollWidth > row.clientWidth) row.scrollTo({left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: 'smooth'}); };
  const dev = box.dataset.mode === 'dev', reg = box.dataset.mode === 'reg';
  if (reg) {
    const items = checks();
    const z = zoomObj = window.mountDCZoom(box, {checks: true, onPanel: zoomPanel, phaseWords: ['WITHOUT', 'WITH'],
      notes: Object.fromEntries(items.map((m, i) => [m.id, [`${i + 1} · ${m.name}`, m.one]])),
      onPhase: v => { $('dcz-b0').classList.toggle('on', !v); $('dcz-b1').classList.toggle('on', !!v); },
      onStop: n => { const m = items[n];
        $('dcz-tt').innerHTML = `<span class="tnum chk">${n + 1}</span>${m.name}`; $('dcz-lv').textContent = `Layer: ${REG_LEVEL[m.id] || ''} · ${m.ready === 'today' ? 'available today' : 'R&D required'}`;
        $('dcz-df').innerHTML = m.limits || ''; $('dcz-df').parentElement.hidden = !m.limits;
        [...$('dcz-tabs').children].forEach((b, i) => b.classList.toggle('on', i === n)); showTab(n); }});
    return;
  }
  const z = zoomObj = window.mountDCZoom(box, {onPanel: zoomPanel, phaseWords: ['WITHOUT', 'WITH'], hiding: dev, registry: dev, onPhase: v => { if ($('dcz-b0')) { $('dcz-b0').classList.toggle('on', !v); $('dcz-b1').classList.toggle('on', !!v); } }, notes: Object.fromEntries(C.tricks.map((t, i) => [t.id, [`${i + 1} · ${t.name}`, t.one]])), onStop: n => {
    if (dev) {
      const t = C.tricks[n];
      $('dcz-tt').innerHTML = `<span class="tnum">${n + 1}</span>${t.name}`; $('dcz-lv').textContent = `Layer: ${DEV_LEVEL[t.id]}`; $('dcz-df').innerHTML = DEV_ZOOM_NOTE[t.id] || ''; $('dcz-df').parentElement.hidden = !DEV_ZOOM_NOTE[t.id];
      [...$('dcz-tabs').children].forEach((b, i) => b.classList.toggle('on', i === n)); showTab(n);
      return;
    }
    zoomStop = n; const t = ZOOM_TEXT[n];
    $('dcz-tt').textContent = t[1]; $('dcz-df').innerHTML = t[2]; $('dcz-lv').textContent = `Layer ${t[0]}`;
    [...$('dcz-dots').children].forEach((d, i) => d.classList.toggle('on', i === n));
    $('dcz-bk').style.visibility = n ? 'visible' : 'hidden'; $('dcz-nx').style.visibility = n < 3 ? 'visible' : 'hidden';
  }, start: dev ? 0 : zoomStop});
  if (!dev) { $('dcz-nx').onclick = () => z.go(z.stop + 1); $('dcz-bk').onclick = () => z.go(z.stop - 1); }
}

/* Give key terms a dotted underline with their definition (first use per card only).
 * @param {HTMLElement} root  the area to scan
 * Uses: document.createTreeWalker() to visit text nodes, TERMS (array of [regex, title, definition]),
 *       a Set to remember which terms a card already has, String.match().
 *
 * Pseudocode:
 *   for each card:
 *       seen = new Set()
 *       nodes = every text node not inside buttons, titles, labels or existing terms
 *       for each node: for each [regex, title, def] in TERMS:
 *           if title is in seen: continue
 *           m = node text .match(regex); if no match: continue
 *           seen.add(title)
 *           split the text node around the match and put a <span class="term" data-def=...> in between
 */
function annotateTerms(root) {
  root.querySelectorAll('.pnl, .bento > p, #w > p').forEach(card => {
    const seen = new Set();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, {acceptNode: n =>
      n.parentElement.closest('#dcz, button, .tip, .term, .trk, svg, .t-title, .mono, th, .catch-t, script, [contenteditable="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      for (const [re, title, def] of TERMS) {
        if (seen.has(title)) continue;
        const m = node.nodeValue.match(re); if (!m) continue;
        seen.add(title);
        const before = node.nodeValue.slice(0, m.index), after = node.nodeValue.slice(m.index + m[0].length);
        const span = document.createElement('span');
        span.className = 'term'; span.tabIndex = 0; span.textContent = m[0];
        span.dataset.def = `<b>${title}</b><br>${def}`;
        const rest = document.createTextNode(after);
        node.nodeValue = before; node.after(span, rest);
        node = rest;  // keep looking in the rest of this text for other terms
      }
    });
  });
}
// One floating box for every definition and every map dot.
const termTip = document.createElement('div'); termTip.className = 'term-tip'; termTip.setAttribute('role', 'tooltip'); document.body.appendChild(termTip);
/* Show the floating definition box next to a term.
 * @param {HTMLElement} el  an element with a data-def attribute
 * Uses: getBoundingClientRect(), Math.min/Math.max to keep the box inside the window.
 *
 * Pseudocode:
 *   fill the box with el.dataset.def and show it
 *   left = centred on el, clamped to the window
 *   top = above el if there is room, else below
 */
function showTip(el) {
  termTip.innerHTML = el.dataset.def; termTip.style.display = 'block';
  const r = el.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
  termTip.style.width = w + 'px';
  termTip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  const h = termTip.offsetHeight;
  termTip.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px';
}
['mouseover', 'focusin'].forEach(ev => document.addEventListener(ev, e => { const el = e.target.closest && e.target.closest('[data-def]'); if (el) showTip(el); }));
['mouseout', 'focusout'].forEach(ev => document.addEventListener(ev, e => { const el = e.target.closest && e.target.closest('[data-def]'); if (el && !TOUCH.matches) termTip.style.display = 'none'; }));   // touch screens send a stray mouseout after a tap
addEventListener('scroll', () => { termTip.style.display = 'none'; }, {passive: true});
// Touch: tap a term or a check's step to open its note, tap it again or anywhere else to close it.
const closeSteps = keep => document.querySelectorAll('.grp.show').forEach(g => { if (g !== keep) g.classList.remove('show'); });
document.addEventListener('click', e => {
  if (!TOUCH.matches) return;
  const term = e.target.closest('[data-def]'), step = e.target.closest('.grp');
  if (term) showTip(term);
  closeSteps(step); if (step) step.classList.toggle('show');
});
document.addEventListener('touchstart', e => {
  if (!e.target.closest('[data-def]')) termTip.style.display = 'none';
  if (!e.target.closest('.grp')) closeSteps();
}, {passive: true});

/* Draw the step bar at the top while playing (nothing on the front page; the three-part progress line on the introduction).
 * Uses: stepCards(true), classList.toggle('playing').
 */
function nav() {
  const root = document.documentElement;
  root.classList.toggle('playing', st.stage !== 'home'); root.classList.toggle('intro-on', st.stage === 'brief');
  $('w-nav').innerHTML = st.stage === 'home' ? '' : st.stage === 'brief' ? '<div class="itrack" id="itrack"></div>'
    : `<div class="steps bar"><button class="back" onclick="go('home')" aria-label="Back to the front page">← Home</button>${stepCards(true)}</div>`;
}

/* Draw the whole current stage into #w. Every change in the game calls this.
 * Uses: nav(), S(), mission(), brief(), zoomBox(), outcome(), track(), stepCards(), err(), inspectLink(),
 *       window.ILL drawings, annotateTerms(), mountZoom(). Builds one big HTML string h.
 *
 * Pseudocode:
 *   nav(); h = ''
 *   if st.stage == 'home':    nothing (the front page is in templates/game.html)
 *   if 'brief' (introduction): h += an empty stage and the Back/Next bar; introShow() fills it at the end
 *   if 'red' (Developer):     h += mission, zoom picture, chip tray, one card per trick (+/-, drop zone,
 *                                  red warning when C.riskfrom says the trick is overused),
 *                                  Face the inspection, and outcome(st.red, 'p') once run
 *   if 'res' (local pre-briefing):         h += mission card, budget module, R&D risk module
 *   if 'intro' (international pre-briefing): h += mission card, treaty keys module, difficulties table
 *   if 'blue' or 'iblue' (build checks):   h += mission, zoom picture, coins (and keys), one card per check
 *                                             with track(), Run the audit, Developer's move, outcome(), rounds, Next
 *   if 'debrief':             h += best result per scenario, Local/International toggle, takeaways,
 *                                  the table (bar5 per cell), plans used each round
 *   #w.innerHTML = h; fit the drawings; annotateTerms(#w); mountZoom(); on the introduction: introShow()
 */
function render() {
  nav();
  const s = S(); let h = '';

  // The front page itself is in templates/game.html. The introduction is one frame (stage + Back/Next) that introShow() fills.
  if (st.stage === 'brief') h += `<div class="intro"><div id="stage"></div>
    <div class="ifoot"><button class="go quiet" onclick="introGo(st.intro - 1)">← Back</button><div class="idots" id="idots"></div><button class="go acc" id="inext" onclick="introGo(st.intro + 1)">Next →</button></div></div>`;

  if (st.stage === 'red') {
    const base = C.baseline[st.sc];
    h += mission('var(--amb)', [
        'Run through the explainer for each technique. Understand what is required to employ the technique and why it circumvents regulations.',
        say('Allocate the 5 chips above the threshold to different techniques you may use to circumvent regulations. Each chip you place represents how much you rely on that technique.', 'Using the circumvention techniques, hide your 5 additional chips. When you are satisfied with your allocation, face the inspection to run the simulation.') + '<span class="li-note">In reality, a developer would rarely use one technique per chip, and would likely use several techniques at once.</span>',
        `<b>Face the inspection</b>. Using a simulator, this runs a probabilistic test on whether you are likely to successfully circumvent the regulations, based on compute verification methods available as of today. This includes ${joinAnd(Object.keys(base).map(id => M(id).name.toLowerCase()))}. You will learn more about these methods in the next stage of the simulator.`],
      'hide the workloads you do not want the regulator to know about and avoid detection.', 'Allocate 5 chips, then face the inspection.');
    const left = C.hidden_chips - placed();
    h += `<div class="pnl dcz-wrap"><div class="t-title">Techniques</div><div class="dim small" style="margin:2px 0 10px">There are six techniques to circumvent regulations. Run through them one at a time and switch between <b style="font-weight:500">Without</b> and <b style="font-weight:500">With</b> to understand how each technique could circumvent regulations.</div>
        ${zoomBox('dev', C.tricks)}</div>`;
    h += `<div class="bgrid"><aside class="side side-dev"><div class="pnl tray side-tray"><div class="tray-row"><div><div class="mono" style="color:var(--amb)">Your chips to hide · ${left} of 5 left</div>
        <div class="small dim">${left ? say('Drag each chip onto a technique on the right, or press + on it.', 'Tap + on a technique to put a chip on it.') : say('All 5 placed. Drag a chip back here, or press − on a technique, to change your plan.', 'All 5 placed. Tap − on a technique to change your plan.')}</div></div>
        <div class="bin tray-bin" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropChip(event,'tray')">${Array.from({length: left}, () => chipI('tray')).join('') || '<span class="dim small" style="padding:6px">All placed</span>'}</div></div></div></aside><div class="bmain">
      <div class="tlist">${C.tricks.map(t => { const n = st.lay[t.id] || 0; return `<div class="pnl trick" style="margin:0">
        <div class="trick-hd"><div><div class="c-title"><span class="tnum">${C.tricks.indexOf(t) + 1}</span>${t.name}</div><button class="showme" onclick="zoomShow('${t.id}')">Show me ↑</button></div>
          <div class="pm"><button onclick="remChip('${t.id}')" ${n ? '' : 'disabled'} aria-label="Take a chip off ${t.name}">−</button><span class="pm-n">${n}</span><button onclick="addChip('${t.id}')" ${left ? '' : 'disabled'} aria-label="Put a chip on ${t.name}">+</button></div></div>
        <div class="bin drop ${n ? 'has' : ''}" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropChip(event,'${t.id}')"${left ? ` onclick="addChip('${t.id}')"` : ''}>${Array.from({length: n}, () => chipI(t.id)).join('')}${left ? `<span class="slot" title="Add a chip">+</span>${n ? '' : `<span class="hint">${say('Drag a chip here', 'Tap to add a chip')}</span>`}` : ''}</div>
        ${C.riskfrom.dom[t.id] && n >= C.riskfrom.dom[t.id] ? `<div class="gr r crowd" role="status"><b>Riskier the more you do this</b>${C.risk[t.id]}</div>` : ''}</div>`; }).join('')}</div>`
      + err() + `<button class="go amb run" onclick="runRed()" style="margin-top:12px">${st.busy ? `Running ${C.runs} simulated audits…` : `Face the inspection (${placed()}/5 placed)`}</button>`;
    if (!st.red && !st.busy) h += `<div class="empty">${window.ILL.emptyInspection()}<div class="t-title">No inspection yet</div><div class="small">Allocate all 5 chips to different techniques, then face the inspection to see whether compute verification methods that are available today will likely catch these extra chips.</div></div>`;
    if (st.red) {
      h += `<div class="pnl amb" id="result" style="margin-top:12px"><div class="mono" style="color:var(--amb)">Inspection result</div>${outcome(st.red, 'p')}<div class="small" style="margin-top:10px">${inspectLink(st.red.layout)}</div></div>
        <button class="go" onclick="go('res')">Now switch sides to regulator</button>`;
    }
    h += `</div></div>`;
    if (!st.red) h += actionBar(`<span class="abar-chips" aria-hidden="true">${Array.from({length: C.hidden_chips}, (_, i) => `<i class="${i < left ? 'f' : ''}"></i>`).join('')}</span><span>${left ? `${left} of ${C.hidden_chips} chips left` : 'All chips placed'}</span>`,
      `<button class="go amb${left ? ' wait' : ''}" onclick="runRed()">${st.busy ? 'Running audits…' : 'Face the inspection'}</button>`);   // end .bmain / .bgrid
  }

  if (st.stage === 'res') {
    const ex = M('reg');
    st.seenRes = true;
    h += `<div class="sec-h"><span class="mono" style="color:var(--blu)">Local · pre-briefing</span></div>`;
    h += brief('var(--blu)', 'Your mission · at home', 'Stop the Developer slipping past the rule.',
      `A developer in your country is training an AI model on 10 chips and is reporting the run as only using 5 chips. Your goal is to uncover the hidden chips. This is your jurisdiction. You can walk into any data centre, read any log and question any employee without requiring another state to agree with you. Your only job is to <b>catch the evasion.</b>`,
      ['<b>Your budget</b>', '<b>R&amp;D risk</b>'], 'You have 2 limitations:');
    h += `<div class="pnl"><div class="t-title">${num(1)}Your budget: ${s.coins} coins</div><div class="dim small" style="margin-top:4px">Coins are a proxy for a regulator's resources (including equipment, staff and development). ${say('Spend them by pressing + on a check, or dragging a coin onto it.', 'Spend them by tapping + on a check.')}</div><div style="margin-top:6px">${Array.from({length: s.coins}, () => '<span class="coin"></span>').join('')}</div>
        <div class="dim small" style="margin-top:12px">Each check has 3 steps, and each step can be activated if given a sufficient amount of resources. ${say('You may hover over or tap', 'You may tap')} any step to understand what activating it will do and how much it costs. For example, spending one coin on the chip registry only requires chips to be registered, while spending an additional coin allows for spot checks to be run on the registry. The more coins spent, the more rigorous the checks become.</div><div>${track(ex, 2)}</div></div>
      <div class="pnl"><div class="t-title">${num(2)}R&amp;D risk: some methods need more development</div><div class="dim small" style="margin-top:4px">Some verification methods have not been fully developed and require more R&amp;D before they can be deployed effectively. However, investment in these methods may not always be successful.</div><div class="rd-odds">${[['rd', 3]].map(([k, n]) => { const ok = Math.round(100 * (n - 1) / n); return `<div class="rd-row"><div style="font-weight:500">Needs R&amp;D</div>
          <div><div class="rd-bar"><div class="ok" style="width:${ok}%">Works ${ok}%</div><div class="x">Fails ${100 - ok}%</div></div></div></div>`; }).join('')}
          <div class="rd-row"><div></div><div class="rd-scale"><span>0%</span><span>50%</span><span>100%</span></div></div>
          <div class="dim small">Development succeeds or fails once, when the audit runs. The coins are spent either way.</div></div></div>
      <button class="go" onclick="go('blue')" style="margin-top:6px">Build my checks</button>`;
  }

  if (st.stage === 'intro') {
    st.seenIntro = true;
    h += `<div class="sec-h"></div>`;
    h += brief('var(--vio)', 'Your mission · between countries', 'Verify a rival without asking it to give away its secrets.',
      `${s.rule.replace(' State B checks State A.', '')} You play State B and your goal is to catch a developer in State A that evades this. However, the extent to which State A can be checked is limited by how much State A agrees to. States are unlikely to agree to verification that could expose local developers' model weights, training data or chip design.<br><br>There is also an additional method: <b>national intelligence</b> (in other words, deploying spies).`,
      ['<b>Access is limited by the treaty.</b> You can only do what the other state agrees to.', '<b>Additional difficulties of international verification.</b> Why a developer backed by its state is harder to catch.'],
      'International verification exposes two other limitations:', window.ILL.treaty());
    h += `<div class="pnl"><div class="t-title">${num(1)}Access is limited by the treaty</div>
        <div class="dim small" style="margin-top:4px">A local regulator can walk into any data centre in its own jurisdiction. Between countries, State B can only do what the treaty allows inside State A's territory. The game illustrates that constraint as <b>${s.keys} permission keys</b>. Every check that deploys inspectors or equipment requires bargaining power, which is represented by the permission keys.</div>
        <div style="margin-top:8px">${Array.from({length: s.keys}, () => '<span class="key"></span>').join('')}</div>
        <div class="dim small" style="margin-top:8px">The more a check reveals about State A's models, data or chips, the more keys it costs. Inspections and staff interviews cost the most. Attested chip logs and proof of training maintain the confidentiality of model weights and sensitive data, so they cost less, which is a big part of why R&amp;D to develop them matters. National intelligence needs no permission at all, but its findings count as suspicion, not proof.</div></div>
      <div class="pnl"><div class="t-title">${num(2)}Additional difficulties of international verification</div>
        <div class="dim small" style="margin-top:4px">When the developer is in another state, that state may have an incentive to help it hide training runs, to protect its national interest. The state controls the hardware, the infrastructure and its own people, so it can help the developer get around checks in ways a company could not manage alone.</div>
        <table class="cm rev-t diff-t" style="margin-top:8px"><tr class="cov-h"><th></th><th class="mono">At home</th><th class="mono" style="color:var(--vio)">Between countries</th></tr>
          <tr><td class="r"><b style="font-weight:500">Tampering</b></td><td data-l="At home">A company can't break a chip's security or fake a power meter.</td><td data-l="Between countries">The state can help the developer tamper with chips and power meters. Some forged seals and meter readings may go unnoticed.</td></tr>
          <tr><td class="r"><b style="font-weight:500">Keeping quiet</b></td><td data-l="At home">Staff can report safely, and interviews catch slips.</td><td data-l="Between countries">Reporting on a developer that your own government is protecting is far riskier, so staff rarely talk.</td></tr>
          <tr><td class="r"><b style="font-weight:500">The registry</b></td><td data-l="At home">Filled from chip sellers' sales records.</td><td data-l="Between countries">The state is the custodian of the registry, so it can leave the developer's chips off it.</td></tr></table></div>
      <div class="pnl"><div style="font-weight:500">Same budget</div><div class="dim small">You still have ${s.coins} coins, and methods that need R&amp;D still fail 1 time in 3.</div></div>
      <button class="go" style="margin-top:6px;border-color:var(--vio);color:var(--vio)" onclick="go('iblue')">Build ${s.verifier}'s checks</button>`;
  }

  if (st.stage === 'blue' || st.stage === 'iblue') {
    h += (st.stage === 'iblue'
      ? `<div class="sec-h"><button class="back" onclick="go('intro')">Review the pre-briefing</button></div>`
      : `<div class="sec-h"><button class="back" onclick="go('res')">Review the pre-briefing</button></div>`);
    const left = s.coins - spent(), ku = keysUsed(st.coins);
    h += mission('var(--blu)', [
        `Allocate your <b style="font-weight:500">${s.coins} coins</b> to different checks. ${say('Press + or drag a coin onto a check.', 'Tap + on a check to add a coin.')}`,
        `Each check has 3 steps. A step is activated once it is fully paid. <b style="font-weight:500">${say('Hover over a step', 'Tap a step')}</b> to understand the rigour of the step.`,
        `Press <b style="font-weight:500">Run the audit</b>. ${st.sc === 'int' ? "The developer, with State A's help," : 'The developer'} sees your setup, tries every way of hiding its 5 chips, and picks the one you're least likely to catch.`],
      st.sc === 'int' ? `raise the chance that ${s.prover} gets caught. Move coins around and try again as often as you like.` : '', 'Spend coins on checks, then run the audit.');
    h += `<div class="pnl dcz-wrap"><div class="t-title">The checks</div><div class="dim small" style="margin:2px 0 10px">There are ${['zero', 'one', 'two', 'three', 'four', 'five', 'six'][checks().length]} checks you may run. Run through them one at a time and switch between <b style="font-weight:500">Without</b> and <b style="font-weight:500">With</b> to understand how each check could catch circumvention of the regulations.</div>${zoomBox('reg', checks())}</div>`;
    h += `<div class="bgrid"><aside class="side"><div class="pnl">
      <div><div class="mono">Coins ${left} of ${s.coins} left</div><div>${Array.from({length: s.coins}, (_, i) => i < left ? `<span class="coin" draggable="true" ondragstart="dStart(event,'coin','wallet')" title="Drag onto a check"></span>` : '<span class="coin used"></span>').join('')}</div></div>
      ${s.keys !== null ? `<div style="flex:1;min-width:220px"><div class="mono">Permission keys ${s.keys - ku} of ${s.keys} left</div><div>${Array.from({length: s.keys}, (_, i) => `<span class="key ${i < ku ? 'used' : ''}"></span>`).join('')}</div><div class="dim" style="font-size:11.5px;margin-top:3px">You don't place keys. They are used up automatically when a step inside State A is activated.</div></div>` : ''}
    <div class="side-trk dim small">How well your setup does is only revealed when you run the audit. Think about which techniques each check can see, then test it.</div></div></aside><div class="bmain">` + err();
    let layer = '';
    checks().forEach(m => {
      const c = st.coins[m.id] || 0, L = levelOf(m.id, c);
      h += `<div class="pnl chk ${L ? 'live' : ''}" style="--cc:${CC(m)}" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropCoin(event,'${m.id}')">
        <div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><div class="c-title"><span class="tnum chk">${checks().findIndex(x => x.id === m.id) + 1}</span>${m.name}${readiness(m)}</div><button class="showme" onclick="zoomShow('${m.id}')">Show me ↑</button><details class="more" data-k="${m.id}"><summary>Explanation</summary><div class="dim small">${m.one}</div></details></div>
        <button class="cbtn" onclick="remCoin('${m.id}')" aria-label="Take a coin back from ${m.name}">−</button><button class="cbtn" onclick="addCoin('${m.id}')" style="color:var(--blu)" aria-label="Add a coin to ${m.name}">+</button></div>
        <div>${track(m, c)}</div></div>`;
    });
    h += `<button class="go run" onclick="runBlue()" style="margin-top:8px">${st.busy ? `Trying all ${C.layouts} hiding plans…` : 'Run the audit'}</button>`;
    if (!st.last && !st.busy) h += `<div class="empty">${window.ILL.emptyAudit()}<div class="t-title">No audit yet</div><div class="small">Spend your coins, then run the audit. ${st.sc === 'int' ? "The developer, with State A's help," : 'The developer'} will pick the plan you are least likely to catch.</div></div>`;
    if (st.last) {
      const X = st.last;
      h += `<div class="pnl amb" id="result" style="margin-top:12px">
        ${X.development.length ? `<div class="small" style="margin-bottom:8px">Development results: ${X.development.map(x => `${x.name} ${x.ok ? '<span style="color:var(--grn)">worked</span>' : '<span style="color:var(--red)">failed, so it was not deployed</span>'}`).join(' · ')}</div>` : ''}
        <div class="mono" style="color:var(--amb)">Developer's move</div>
        <div style="margin:2px 0 10px">${s.Prover} tried all ${C.layouts} hiding plans and chose <span style="color:var(--amb)">${layTxt(X.layout)}</span>.</div>
        ${outcome(X)}
        <div class="small" style="margin-top:8px">${inspectLink(X.layout, X.coins, X.works)}</div></div>
`;
      
      if (st.hist.length > 1) h += `<div class="mono" style="margin:14px 0 4px">Rounds</div>` + st.hist.map((x, i) => `<div class="dim small round">Round ${i + 1}: ${bar5(x.est.any, 1)} ${bandWord(x.est.any)} · the developer used ${layTxt(x.layout)}</div>`).join('');
    }
    h += `</div></div>`;   // end .bmain / .bgrid
    // Footer: the next step in the flow, always shown (at home -> between countries -> debrief).
    h += st.stage === 'blue'
      ? `<div class="next"><div><div class="mono">Next</div><div class="small dim">Do it again as State B, checking a developer in State A under a treaty.</div></div><button class="go" style="border-color:var(--vio);color:var(--vio)" onclick="goPart('int')">02b Regulator – international →</button></div>`
      : `<div class="next"><div><div class="mono">Next</div><div class="small dim">Compare your two setups and see which checks catch which techniques.</div></div><button class="go" style="border-color:var(--grn);color:var(--grn)" onclick="go('debrief')">Debrief →</button></div>`;
    h += actionBar(`<span><b>${left}</b> of ${s.coins} coins left</span>${s.keys !== null ? `<span class="abar-k"><b>${s.keys - ku}</b> of ${s.keys} keys left</span>` : ''}`,
      `<button class="go" onclick="runBlue()">${st.busy ? 'Trying all plans…' : 'Run the audit'}</button>`);
  }

  if (st.stage === 'debrief') {
    const best = sc => { const p = sc === st.sc ? st : (st.per[sc] || {}); const hs = p.hist || []; return hs.length ? Math.max(...hs.map(x => x.est.any)) : null; };  // best round: highest chance of catching
    const bd = best('dom'), bi = best('int');
    const cell = (v, label) => `<div class="pnl" style="margin:0"><div class="mono">${label}</div>${v === null ? '<div class="t-title">–</div><div class="dim small">Not played yet</div>' : `<div class="score">${gauge(v, 130)}<div><div class="score-w" style="color:${BAND_COL[bandOf(v)]}">${bandWord(v)}</div><div class="dim small">best setup</div></div></div>`}</div>`;
    h += `<div class="sec-h"><span class="mono" style="color:var(--grn)">Debrief</span></div>
      <div class="grid2" style="margin-bottom:var(--t-gap)">${cell(bd, 'Local · regulator vs company')}${cell(bi, 'International · State B vs developer in State A')}</div>
      ${bd !== null && bi !== null ? `<p class="small dim" style="margin:0 0 var(--t-gap)">${bandOf(bi) < bandOf(bd) ? `The same budget catches less internationally (${BANDS[bandOf(bd)].toLowerCase()} locally, ${BANDS[bandOf(bi)].toLowerCase()} between countries). Treaty limits, tampering and quieter staff reduce detection, and intelligence only partly makes up for it.` : (bi < bd ? 'The international setup caught slightly less, but stayed in the same band.' : 'The international setup did as well or better: intelligence made up for the treaty limits.')}</p>` : ''}
      <div class="seg" style="margin-bottom:12px">${['dom', 'int'].map(k => `<button class="dsc dsc-${k} ${st.sc === k ? 'on' : ''}" onclick="setSc('${k}')">${k === 'dom' ? 'Local' : 'International'}</button>`).join('')}</div>`;
    h += `<div style="font-size:17px;margin:4px 0 10px">How likely each check, working alone, is to catch each technique</div>`;
    if (!st.cov) h += '<p class="dim">Loading…</p>';
    else {
      const cv = st.cov, word = p => p >= .65 ? ['y'] : p >= .15 ? ['s'] : ['n'];
      h += `<div class="pnl"><div class="mono" style="margin-bottom:6px">What this shows</div><ul class="cl">${cv.takeaways.map(x => `<li><span class="small">${esc(x)}</span></li>`).join('')}</ul></div>
        <table class="cm cov"><colgroup><col style="width:20%">${cv.checks.map(() => '<col>').join('')}<col style="width:10%"></colgroup>
        <tr class="cov-h"><th style="text-align:left;padding-left:4px">Technique (all 5 chips)</th>${cv.checks.map(id => `<th title="${M(id).name}" style="color:${CC(M(id))}">${M(id).short}</th>`).join('')}<th style="color:var(--blu)">Your ${st.sc === 'int' ? 'international' : 'local'} setup</th></tr>
        ${cv.rows.map(r => `<tr><td class="r">${r.name}</td>${cv.checks.map(id => { const [w] = word(r.cells[id]); return `<td class="${w}" data-l="${M(id).short}">${bar5(r.cells[id], 1)}<div class="cm-w">${BANDS[bandOf(r.cells[id])]}</div></td>`; }).join('')}${r.yours !== undefined ? (() => { const [w] = word(r.yours); return `<td class="${w} yours" data-l="Your ${st.sc === 'int' ? 'international' : 'local'} setup" style="border-left:1px solid var(--blu)">${bar5(r.yours, 1)}<div class="cm-w">${BANDS[bandOf(r.yours)]}</div></td>`; })() : `<td class="n yours" data-l="Your ${st.sc === 'int' ? 'international' : 'local'} setup" style="border-left:1px solid var(--blu)">–</td>`}</tr>`).join('')}</table>
        <div class="dim small" style="margin-top:8px">Each check works alone at step 2. For tampered or withheld logs, each check is shown against the form it can see: attested logs catch edited logs, registry inspections catch withheld ones. The last column is your setup from the latest ${st.sc === 'int' ? 'international' : 'local'} regulator round, with all its checks working together.</div>`;
      if (st.hist.length) h += `<div class="mono" style="margin:18px 0 6px">Plans the developer used in each round</div>` + st.hist.map((x, i) => `<div class="pnl"><div>Round ${i + 1}: <span style="color:var(--amb)">${layTxt(x.layout)}</span></div><div class="dim small">${bandWord(x.est.any)}.</div></div>`).join('');
      h += `<p class="small" style="margin-top:14px">More: <a href="/about">About the game, its sources and assumptions</a></p>`;
    }
  }
  const w = $('w'), z = $('dcz'), key = st.stage + st.sc;
  // Same screen as before: keep the running picture (and its chosen tab) and any open explanations, instead of restarting them on every tap.
  const same = w.dataset.key === key, open = same ? [...w.querySelectorAll('details[data-k][open]')].map(d => d.dataset.k) : [];
  w.innerHTML = h; w.dataset.key = key;
  if (same && z && z.dataset.on && z.dataset.key === key && $('dcz')) $('dcz').replaceWith(z);
  open.forEach(k => { const d = w.querySelector(`details[data-k="${k}"]`); if (d) d.open = true; });
  w.classList.toggle('busy', st.busy); w.classList.toggle('sc-int', st.stage === 'intro' || st.stage === 'iblue');
  if (window.ILL && window.ILL.fit) window.ILL.fit(w);  // crop each drawing to its content
  annotateTerms(w);  // dotted terms with definitions
  mountZoom();
  if (st.stage === 'brief') { introZoom = null; introShow(); }
}


// The introduction ------------------------------------------------------------
// Start on the front page leads through three parts, one idea per screen:
//   Basics  (screens 1-5): the data centre picture, zooming from the network down to one chip
//   Context (6-8): three cards on one page; Next moves the highlight from card to card
//   Game    (9-11): the scenario, the actors, the stages; then Play opens the Developer stage
const INTRO_PARTS = [['Basics', 1, 5], ['Context', 6, 8], ['Game', 9, 11]], INTRO_END = 11;
// Context cards: [drawing in window.ILL, title, text]
const INTRO_CONTEXT = [
  ['training', 'Frontier AI is trained on chips', 'Frontier AI models are trained by model developers such as OpenAI, Anthropic, Google DeepMind, Meta and xAI. There have been many calls to regulate the development of these models.<br><br>A training run, the job that builds a frontier AI model, uses a huge number of AI chips for weeks or months. The size of a run is directly correlated with the number of AI chips it is running on. The more chips, the larger the run.'],
  ['rule', 'Regulations', 'Regulations, such as the EU AI Act and the former US AI Executive Order, attach additional disclosure and notification obligations to developing models trained above a compute threshold.<br><br>Compute verification is also crucial in orchestrating international coordination such as a pause on AI.'],
  ['layers', 'Compute verification methods', "However, verifying the developers' disclosures is challenging. Looking inside data centres and just counting the number of chips is not enough, since it does not tell the regulator the size of the run, the type of run and whether the chip is running.<br><br>Verification methods are hence required for a regulator to check the developer's claims."],
];
let introZoom = null;       // the running data centre picture while on screens 1-5 (from window.mountDCZoom)

/* Draw chips feeding a model, in the same line style as the game's own drawings (static/illus.js).
 * @param {number} n  chips used to train the model (5 or 10); chips past the fifth are drawn in the Developer's amber
 * @returns {string}  HTML: an .illus wrapper around an SVG
 */
function sceneModel(n) {
  const rd = v => Math.round(v * 10) / 10, P = (x, y, z = 0) => [rd(96 + (x - y) * .866), rd(52 + (x + y) * .5 - z)];
  const poly = (a, cls = '', ex = '') => `<polygon class="${cls}" points="${a.map(q => P(...q).join(',')).join(' ')}" ${ex}/>`;
  const line = (a, b, cls = '', ex = '') => { const p = P(...a), q = P(...b); return `<line class="${cls}" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" ${ex}/>`; };
  const box = (x, y, z, w, d, h, cls = '', fill = '') => `<g class="${cls}">${poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], fill)}${poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], fill)}${poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], fill)}</g>`;
  const chip = (x, y, cls) => `<g class="${cls}">${box(x, y, 0, 9, 9, 1.6)}${poly([[x + 2.5, y + 2.5, 1.6], [x + 6.5, y + 2.5, 1.6], [x + 6.5, y + 6.5, 1.6], [x + 2.5, y + 6.5, 1.6]])}</g>`;
  let g = '<g class="floor">';
  for (let k = -60; k <= 60; k += 10) for (let j = -60; j < 60; j += 10) for (const dir of [0, 1]) { const [a, b] = dir ? [[k, j], [k, j + 10]] : [[j, k], [j + 10, k]];
    const o = Math.max(0, 1 - Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) / 66) ** 1.6 * .35; if (o > .02) g += line([...a, 0], [...b, 0], '', `stroke-opacity="${o.toFixed(2)}" stroke-width="0.6"`); }
  g += '</g>';
  const over = n > 5, c = over ? 'hit' : 'ok', h = over ? 30 : 15;   // red = caught by the rule, green = not caught
  for (let i = 0; i < n; i++) { const x = -52 + (i % 5) * 12.5, y = (over ? -11 : -4) + Math.floor(i / 5) * 13;
    g += chip(x, y, i < 5 ? '' : 'hit') + line([x + 4.5, y + 4.5, 1.6], [28, 4, 0], `flow ${c}`, 'stroke-opacity="0.45"'); }
  g += box(22, -2, 0, 12, 12, h, c, 'fill-' + c);
  const t = (p, s, cls, anchor = 'start') => `<text class="${cls}" x="${p[0]}" y="${p[1]}" text-anchor="${anchor}">${s}</text>`;
  // labels sit in clear space: chip counts to the left of each row, 'model' to the right of the model
  g += t([133, over ? 40 : 54], 'model', c + '-t') + t([over ? 53 : 47, over ? 20 : 24], '5 chips', 'fa-t', 'end');
  if (over) g += t([39, 37], '+ 5 over the limit', 'hit-t', 'end');
  return `<div class="illus" aria-hidden="true"><svg viewBox="-40 2 206 92">${g}</svg></div>`;
}

/* Open the introduction at screen k (Start, Skip to the game, or the Briefing tab).
 * @param {number} k  1 to 11
 */
function startIntro(k) { st.intro = k; go('brief'); }
/* Move to screen k of the introduction. Back from the first screen returns to the front page; Play on the last opens the Developer stage.
 * @param {number} k
 */
function introGo(k) {
  if (st.stage !== 'brief') return;
  if (k < 1) return go('home');
  if (k > INTRO_END) return go('red');
  const was = st.intro; st.intro = k; introShow(was);
}
/* Put a new screen on the introduction's stage: the old one slides out as the new one slides in.
 * @param {string} html  the new screen
 * @param {number} dir  1 when moving forward, -1 when moving back, 0 for no movement
 * @returns {HTMLElement}  the new screen's wrapper
 * Uses: the Web Animations API (element.animate); no movement when the visitor asked for reduced motion.
 *
 * Pseudocode:
 *   old = the screen now showing (the stage's last child); remove any earlier screen that is still sliding out
 *   next = a new wrapper holding html
 *   if no movement is wanted, or there is no old screen: replace the stage's content with next; return
 *   take old out of the page flow, add next, slide old out and next in, then remove old
 */
function introSwap(html, dir) {
  const stage = $('stage'), kids = [...stage.children], old = kids.pop(), next = document.createElement('div');
  kids.forEach(k => k.remove());      // a screen still sliding out from an earlier tap goes at once, so two quick taps never leave two screens showing
  next.className = 'iscreen'; next.innerHTML = html;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
  if (still || !old || !dir) { stage.replaceChildren(next); return next; }
  old.style.cssText = `position:absolute;left:0;right:0;top:${old.offsetTop}px;pointer-events:none`;
  stage.appendChild(next);
  const gone = () => old.remove();
  old.animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: `translateX(${-48 * dir}px)`}], {duration: 240, easing: 'ease-in', fill: 'forwards'}).finished.then(gone, gone);
  setTimeout(gone, 400);              // in case the browser never reports the animation as finished
  next.animate([{opacity: 0, transform: `translateX(${48 * dir}px)`}, {opacity: 1, transform: 'none'}], {duration: 420, delay: 120, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards'});
  return next;
}
/* Draw the introduction's current screen (st.intro) and its progress markers.
 * @param {number} [was]  the screen we came from (undefined when the whole page was just drawn)
 * Uses: INTRO_PARTS, INTRO_CONTEXT, ZOOM_TEXT, gameSteps(), sceneModel(), introSwap(), window.ILL, window.mountDCZoom, zoomPanel().
 *
 * Pseudocode:
 *   part = the part this screen belongs to
 *   progress line: one dot per part; the line after a dot fills as you move through that part
 *   dots between Back and Next: one per screen in this part; the Next button reads Play on the last screen
 *   screens 1-5:  if the picture is not running: put the card on the stage and start it at stop n - 1
 *                 else: move its camera to stop n - 1 (the picture zooms); then set the caption
 *   screens 6-8:  on a laptop: put the three cards on the stage once and highlight card n - 6
 *                 on a phone: show card n - 6 alone, sliding in like the other screens
 *   screen 9:     the scenario: the rule, a model it does not catch, a model it does
 *   screen 10:    the two actors
 *   screen 11:    the four stages
 */
function introShow(was) {
  const n = st.intro, stage = $('stage'), I = window.ILL; if (!stage) return;
  const inScreen = sel => stage.lastElementChild && stage.lastElementChild.querySelector(sel);   // look only in the current screen: one that is sliding out may still be in the page
  const cur = INTRO_PARTS.findIndex(([, a, b]) => n >= a && n <= b), [, first, last] = INTRO_PARTS[cur], dir = was === undefined ? 0 : n > was ? 1 : -1;
  $('itrack').innerHTML = INTRO_PARTS.map(([t, a, b], i) => `<button onclick="introGo(${a})" class="${n > b ? 'done' : i === cur ? 'on' : ''}" ${i === cur ? 'aria-current="step"' : ''} style="--f:${n > b ? 1 : i === cur ? (n - a) / (b - a + 1) : 0}"><i></i>${t}</button>`).join('');
  $('idots').innerHTML = Array.from({length: last - first + 1}, (_, i) => `<i class="${i === n - first ? 'on' : ''}"></i>`).join('');
  $('idots').setAttribute('aria-label', `Step ${n - first + 1} of ${last - first + 1}`);
  $('inext').textContent = n === INTRO_END ? 'Play' : 'Next →';
  const head = t => `<div class="sec-h sub"><h3>${t}</h3></div>`;
  if (n > 5) introZoom = null;
  if (n <= 5) {
    if (!introZoom) {
      introSwap(`<div class="pnl zoomcard"><div class="t-title">What is a data centre</div><div class="dim small" style="margin:2px 0 10px">An introduction to compute, chips and workloads.</div>
        <div id="dcz" data-mode="brief"><canvas class="dcz" role="img" aria-label="Drawing of a data centre"></canvas><div class="cap"><div class="sec-h sub"><h3 id="zt"></h3></div><div class="dim small" id="zd"></div></div><div id="dcz-panel"></div></div></div>`, dir);
      introZoom = window.mountDCZoom(inScreen('#dcz'), {network: true, onPanel: zoomPanel, notes: {}, onStop() {}, start: n - 1});
    } else if (was !== n) introZoom.go(n - 1);
    inScreen('#zt').textContent = 'Layer ' + ZOOM_TEXT[n - 1][0]; inScreen('#zd').innerHTML = ZOOM_TEXT[n - 1][2];
  } else if (n <= 8) {
    // each card: its title on top as a heading (like The Scenario), then the drawing and the text
    const cardHtml = ([ill, t, d]) => `<div class="ccol">${head(t)}<div class="pnl">${I[ill]()}<div class="dim small">${d}</div></div></div>`;
    if (PHONE.matches) introSwap(`<div class="ictx solo">${cardHtml(INTRO_CONTEXT[n - 6])}</div>`, dir);   // a phone shows one card per screen, so the progress line stays in view
    else {
      if (!inScreen('#ictx')) introSwap(`<div class="ictx" id="ictx">${INTRO_CONTEXT.map(cardHtml).join('')}</div>`, dir);
      [...inScreen('#ictx').children].forEach((c, i) => c.classList.toggle('on', i === n - 6));
    }
  } else if (n === 9) introSwap(`${head('The Scenario')}
    <p style="margin:0 0 16px">In this simulation, imagine that the law requires models trained on more than 5 chips (illustrative of a compute threshold) to comply with additional notification and disclosure obligations.</p>
    <div class="duo scene">
      <div class="pnl">${sceneModel(5)}<div class="mono tag ok">Not caught by the rule</div><div class="t-title">A model trained on 5 chips</div><p class="small dim">It is within the threshold, so no additional obligations apply.</p></div>
      <div class="pnl">${sceneModel(10)}<div class="mono tag hit">Caught by the rule</div><div class="t-title">A model trained on 10 chips</div><p class="small dim">It is over the threshold, so its developer must notify the regulator and make additional disclosures.</p></div>
    </div>
    <p style="margin:16px 0 0">The AI developer in this simulation has trained a model on <b>10 chips</b>.</p>`, dir);
  else if (n === 10) introSwap(`${head('The Actors')}<p class="dim" style="margin:0 0 16px">This simulation involves two actors:</p>
    <div class="duo">
      <div class="pnl amb">${I.prover()}<div class="t-title">AI developer</div><p class="small dim" style="margin:6px 0 0">Has developed a model with 10 chips (exceeding the 5-chip threshold). It must comply with the rules but has an incentive to under-declare the size of the run, if that is worth the cost and risk, because it would then escape the additional notification and disclosure obligations.</p></div>
      <div class="pnl blu">${I.verifier()}<div class="t-title">Regulator</div><p class="small dim" style="margin:6px 0 0">Must ensure the developers are in compliance with the regulations and tighten verification methods to do so.</p></div>
    </div>`, dir);
  else introSwap(`${head('The Stages')}<p class="dim" style="margin:0 0 18px">You will first play the developer, which has an incentive to under-report compute and circumvent regulations. Then, you step into the shoes of the regulator, which has to enforce the rules. You first try to enforce a compute threshold locally, then you verify compute internationally.</p>
    <div class="steps four">${gameSteps().filter(s => s.k !== 'brief').map(s => `<div class="step pnl ${s.c}"><span class="n mono">${s.n}</span><span class="t">${s.t}</span><span class="d">${s.d}</span></div>`).join('')}</div>`, dir);
  if (was !== undefined) window.scrollTo(0, 0);
}
// Left and right arrow keys move through the introduction.
addEventListener('keydown', e => { if (st.stage !== 'brief' || !C) return;
  if (e.key === 'ArrowRight' && st.intro < INTRO_END) introGo(st.intro + 1); else if (e.key === 'ArrowLeft') introGo(st.intro - 1); });

fetch('/api/content').then(r => r.json()).then(data => { C = data; render(); document.querySelector('.front .acts').hidden = false; })
  .catch(() => { $('w').innerHTML = '<p class="err">Could not load the game. Refresh to try again.</p>'; });

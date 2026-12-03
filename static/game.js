// Compute Verification Simulator: game front end. Styling comes from design tokens (style.css).
// Detection numbers come from the Flask API (sim/ package).

const ICON_CHIP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>';
const LAYER_COLOUR = {'Baseline': 'var(--l-base)', 'On-chip': 'var(--l-on)', 'Off-chip': 'var(--l-off)', 'Personnel': 'var(--l-per)', 'Intelligence': 'var(--l-int)'};

let C = null;
let st = {sc: 'dom', stage: 'brief', lay: {}, red: null, coins: {}, last: null, hist: [], cov: null,
          err: '', busy: false, drag: null, hideMission: {}};

const $ = id => document.getElementById(id);
const pc = v => Math.round(v * 100) + '%';
const esc = s => String(s).replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
const S = () => ({...C.scenarios[st.sc], ...C.rules[st.sc]});
const checks = () => C.checks.filter(m => !m.intl_only || S().spies);
const M = id => C.checks.find(m => m.id === id);

async function api(path, payload) {
  const res = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'},
                                 body: JSON.stringify({scenario: st.sc, ...payload})});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

// Coins, steps and keys (mirrors sim/estimate.py)
const levelOf = (id, c) => { const m = M(id); return c < m.dev ? 0 : Math.min(3, Math.floor((c - m.dev) / m.coins)); };
const maxCoins = m => m.dev + 3 * m.coins;
const spent = () => Object.values(st.coins).reduce((a, b) => a + b, 0);
const keysUsed = co => C.checks.reduce((s, m) => s + m.keys * levelOf(m.id, co[m.id] || 0), 0);
const placed = () => C.tricks.reduce((s, t) => s + (st.lay[t.id] || 0), 0);
const layTxt = l => C.tricks.filter(t => l[t.id]).map(t => `${l[t.id]} chip${l[t.id] > 1 ? 's' : ''} via ${t.name.toLowerCase()}`).join(' + ');
const failTxt = m => m.ready === 'near' ? '1 in 6' : '1 in 3';

// Navigation
function go(s) { st.stage = s; st.err = ''; render(); window.scrollTo(0, 0); if (s === 'debrief') loadCoverage(); }
function setSc(s) { st = {...st, sc: s, lay: {}, red: null, coins: {}, last: null, hist: [], cov: null, err: ''}; render(); if (st.stage === 'debrief') loadCoverage(); }
function toggleMission() { st.hideMission[st.stage] = !st.hideMission[st.stage]; render(); }

// Prover's turn
function changeChips() { st.red = null; st.err = ''; render(); }
function addChip(id) {
  if (placed() >= C.hidden_chips) { st.err = 'All 5 chips are placed. Tap a placed chip to take it back first.'; render(); return; }
  st.lay[id] = (st.lay[id] || 0) + 1; changeChips();
}
function remChip(id) { if (st.lay[id]) { st.lay[id]--; changeChips(); } }
function dStart(ev, kind, from) { st.drag = {kind, from}; ev.dataTransfer.setData('text/plain', kind); }
function dOver(ev, el) { ev.preventDefault(); el.classList.add('over'); }
function dLeave(el) { el.classList.remove('over'); }
function dDropChip(ev, to) {
  ev.preventDefault(); const d = st.drag; st.drag = null;
  if (!d || d.kind !== 'chip' || d.from === to) return render();
  if (d.from !== 'tray') { if (!st.lay[d.from]) return render(); st.lay[d.from]--; }
  else if (placed() >= C.hidden_chips) return render();
  if (to !== 'tray') st.lay[to] = (st.lay[to] || 0) + 1;
  changeChips();
}
async function runRed() {
  if (placed() < C.hidden_chips) { st.err = `Place all 5 chips first (${placed()} of 5 placed).`; render(); return; }
  st.busy = true; st.err = ''; render();
  try { st.red = await api('/api/prover', {layout: st.lay}); } catch (e) { st.err = e.message; }
  st.busy = false; render();
}

// Verifier's turn
function dDropCoin(ev, id) { ev.preventDefault(); const d = st.drag; st.drag = null; if (d && d.kind === 'coin') addCoin(id); else render(); }
function addCoin(id) {
  const m = M(id), s = S(); st.err = ''; const c = st.coins[id] || 0;
  if (c >= maxCoins(m)) { st.err = `${m.name} is already at its top step.`; render(); return; }
  if (spent() >= s.coins) { st.err = 'You have no coins left. Take coins back from another check first.'; render(); return; }
  const next = {...st.coins, [id]: c + 1};
  if (s.keys !== null && keysUsed(next) > s.keys) {
    st.err = `That step would use ${m.keys} permission key${m.keys > 1 ? 's' : ''}, and there aren't enough left. The treaty only lets ${s.verifier} do so much inside ${s.prover}'s facilities, and coins can't buy more keys. Free keys by taking coins off another inside check, or use checks that run from ${s.verifier}.`;
    render(); return;
  }
  st.coins = next; render();
}
function remCoin(id) { if (st.coins[id]) { st.coins[id]--; st.err = ''; render(); } }
async function runBlue() {
  if (!checks().some(m => levelOf(m.id, st.coins[m.id] || 0))) { st.err = 'No check is switched on yet. Fill at least one step completely.'; render(); return; }
  st.busy = true; st.err = ''; render();
  try {
    st.last = await api('/api/verifier', {coins: st.coins});
    st.hist.push({est: st.last.estimate, layout: st.last.layout, why: st.last.why});
  } catch (e) { st.err = e.message; }
  st.busy = false; render();
}

// Debrief
async function loadCoverage() {
  try { st.cov = await api('/api/coverage', st.last ? {levels: st.last.levels, works: st.last.works} : {}); render(); }
  catch (e) { st.err = e.message; render(); }
}

// Shared pieces --------------------------------------------------------------
const err = () => st.err ? `<div class="err">${esc(st.err)}</div>` : '';
const chipI = f => `<span class="chip" draggable="true" ondragstart="dStart(event,'chip','${f}')" ${f !== 'tray' ? `onclick="event.stopPropagation();remChip('${f}')" title="Tap to take back"` : ''}>${ICON_CHIP}</span>`;

function avatars(me) {
  const s = S();
  return `<div class="vs">
    <div class="av p ${me === 'p' ? 'me' : ''}"><div class="hex p">${st.sc === 'int' ? 'A' : 'Co'}</div><div><div class="mono" style="color:var(--amb)">Prover${me === 'p' ? ' · you' : ''}</div><div>${s.prover_tag}</div></div></div>
    <div class="mono" style="color:var(--txt)">vs</div>
    <div class="av v ${me === 'v' ? 'me' : ''}"><div class="hex v">${st.sc === 'int' ? 'B' : 'Rg'}</div><div><div class="mono" style="color:var(--blu)">Verifier${me === 'v' ? ' · you' : ''}</div><div>${s.verifier_tag}</div></div></div>
  </div>`;
}

function mission(colour, steps, goal, short) {
  if (st.hideMission[st.stage]) return `<div class="pnl mission" style="border-color:color-mix(in oklab, ${colour} 35%, transparent)"><div class="hd"><span class="mono" style="color:${colour}">Your mission</span><span class="dim small">${short}</span><button onclick="toggleMission()">Show</button></div></div>`;
  return `<div class="pnl mission" style="border-color:color-mix(in oklab, ${colour} 35%, transparent)"><div class="hd"><span class="mono" style="color:${colour}">Your mission</span><button onclick="toggleMission()">Hide</button></div>
    <ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol><div class="goal"><span style="color:var(--grn)">Goal:</span> ${goal}</div></div>`;
}

function readiness(m) { const r = C.readiness[m.ready]; return `<span class="rd r-${m.ready}" title="${esc(m.ready_note)}"><i></i>${r.label}</span>`; }

// The step-by-step probability, from the closed-form calculation, checked against the simulation.
function outcome(res) {
  const s = S(), e = res.estimate, intl = st.sc === 'int';
  const miss = e.parts.map(x => 1 - x.p);
  let h = `<div class="mono" style="margin-bottom:4px">How we get the final chance, step by step</div>`;
  if (!e.parts.length) h += `<div class="row"><span>None of the checks in place can see this plan at all.</span><span class="v">0%</span></div>`;
  e.parts.forEach((x, i) => { h += `<div class="row"><span>${i + 1}. Chance that ${esc(x.label.charAt(0).toLowerCase() + x.label.slice(1))}${x.suspicion ? ' <span class="dim">(suspicion only)</span>' : ''}</span><span class="v" style="color:var(--blu)">${pc(x.p)}</span></div>`; });
  if (e.parts.length) {
    h += `<div class="row"><span>${e.parts.length + 1}. Chance every check misses: ${miss.map(pc).join(' × ')}</span><span class="v">${pc(e.miss)}</span></div>`;
    h += `<div class="row"><span>${e.parts.length + 2}. Chance ${s.prover} is caught: 100% − ${pc(e.miss)}</span><span class="v" style="color:var(--grn);font-size:15px">${pc(e.any)}</span></div>`;
  }
  const a = Math.round(e.any * 100), p = Math.round(e.proven * 100), sus = a - p, n = 100 - a;
  if (intl && sus >= 1) {
    h += `<div class="sbar">${p ? `<div style="width:${p}%;background:color-mix(in oklab, var(--grn) 35%, transparent)">${p >= 8 ? p + '%' : ''}</div>` : ''}<div style="width:${sus}%;background:color-mix(in oklab, var(--amb) 35%, transparent)">${sus >= 8 ? sus + '%' : ''}</div>${n ? `<div style="width:${n}%;background:color-mix(in oklab, var(--dim) 15%, transparent);color:var(--dim)">${n >= 16 ? 'Not detected ' + n + '%' : ''}</div>` : ''}</div>
      <div class="mono" style="font-size:10px">Green: proven, evidence ${s.verifier} can show · Amber: suspected only, from spies whose evidence can't be shown · Grey: not detected</div>`;
  } else {
    h += `<div class="sbar">${a ? `<div style="width:${a}%;background:color-mix(in oklab, var(--grn) 35%, transparent)">${a >= 8 ? 'Caught ' + a + '%' : ''}</div>` : ''}${n ? `<div style="width:${n}%;background:color-mix(in oklab, var(--dim) 15%, transparent);color:var(--dim)">${n >= 16 ? 'Not detected ' + n + '%' : ''}</div>` : ''}</div>`;
  }
  h += `<div class="dim small" style="margin-top:6px">Checked against ${res.runs} simulated audits, which caught it ${pc(res.any)} of the time.</div>`;
  return h;
}

function proverExplanation(res) {
  const lay = res.layout, e = res.estimate, used = C.tricks.filter(t => lay[t.id]);
  let h = '';
  if (e.any < 0.05 && lay.split) {
    h += `<p>Today, nothing can see the split. Every record is genuine, and no check in place asks whether two declared models are secretly one training run. This is exactly the gap weight snapshots are meant to close: once chips fingerprint the model as it trains, inspectors could see the second model pick up where the first stopped.</p>`;
  } else if (e.any < 0.05) {
    h += `<p>Today's checks can barely see this plan. The tricks you chose sit outside what the registry and whistleblowers can reach.</p>`;
  }
  h += used.map(t => `<div class="small" style="margin-top:4px"><b style="font-weight:500">${t.name}:</b> <span class="dim">${t.why}</span></div>`).join('');
  return h;
}

function inspectLink(layout, coins, works) {
  const q = new URLSearchParams({scenario: st.sc, layout: JSON.stringify(layout)});
  if (coins) q.set('coins', JSON.stringify(coins));
  if (works) q.set('works', JSON.stringify(works));
  return `<a href="/inspect?${q}" target="_blank">See how this was worked out</a> <span class="dim small">(the chips, each check, and the records)</span>`;
}

function track(m, c) {
  const s = S(); let h = '', used = c;
  const keysTxt = m.keys ? (s.keys !== null ? ` + ${m.keys} permission key${m.keys > 1 ? 's' : ''}, used automatically` : '') : (s.keys !== null ? ', no keys needed' : '');
  if (m.dev) {
    const f = Math.min(used, m.dev); used -= f;
    h += `<span class="grp dev" tabindex="0">${Array.from({length: m.dev}, (_, i) => `<span class="sock ${i < f ? 'f' : ''}"></span>`).join('')}<span class="n">R&amp;D</span><span class="tip"><b>Develop the technology first</b><br>${m.dev_help}<span class="c">Cost: ${m.dev} coins</span></span></span>`;
  }
  for (let step = 1; step <= 3; step++) {
    const f = Math.max(0, Math.min(used, m.coins)); used -= f; const live = f === m.coins && c >= m.dev;
    let extra = '';
    if (m.size && C.strips[st.sc][m.id]) {
      const v = C.strips[st.sc][m.id][step];
      extra = `<span class="c">At this step: ${m.id === 'pow' ? 'extra chips at a declared site' : 'chips in an undeclared data centre'}: 1 chip caught ${pc(v[0])}, 3 chips ${pc(v[1])}, 5 chips ${pc(v[2])}.</span>`;
    }
    h += `<span class="grp ${live ? 'live' : ''}" tabindex="0">${Array.from({length: m.coins}, (_, i) => `<span class="sock ${i < f ? 'f' : ''}"></span>`).join('')}${s.keys !== null ? Array.from({length: m.keys}, () => `<span class="sock k ${live ? 'f' : ''}"></span>`).join('') : ''}<span class="n">${step}</span><span class="tip"><b>Step ${step}: ${m.steps[step]}</b><br>${m.step_help[step]}${extra}<span class="c">Cost: ${m.coins} coin${m.coins > 1 ? 's' : ''}${keysTxt}</span></span></span>`;
  }
  return h;
}

function nav() {
  const steps = [['brief', '01 Briefing', ''], ['red', '02 Prover', 'p'], ['res', '03 Resources', 'v'], ['blue', '04 Verifier', 'v'], ['debrief', '05 Debrief', '']];
  $('w-nav').innerHTML = `<div class="stepper">${steps.map(([k, l, c], i) => `${i ? '<span class="ln"></span>' : ''}<button class="${c} ${st.stage === k ? 'on' : ''}" onclick="go('${k}')">${l}</button>`).join('')}</div>
    <span class="seg">${['dom', 'int'].map(k => `<button class="${st.sc === k ? 'on' : ''}" onclick="setSc('${k}')">${C.scenarios[k].name}</button>`).join('')}</span>`;
}

function render() {
  nav();
  const s = S(); let h = '';

  if (st.stage === 'brief') {
    const I = window.ILL;
    h += `<div class="mono" style="margin-bottom:10px">Briefing · ${s.name}</div>
      <div class="bento">
        <div class="pnl amb span3">${I.prover()}<div class="mono" style="color:var(--amb)">The Prover</div><div class="t-title">${s.prover_tag}</div>
          <p class="small dim grow" style="margin:6px 0 0">Must prove it is following the rules, and has every reason to cheat if it thinks it can get away with it.</p></div>
        <div class="pnl blu span3">${I.verifier()}<div class="mono" style="color:var(--blu)">The Verifier</div><div class="t-title">${s.verifier_tag}</div>
          <p class="small dim grow" style="margin:6px 0 0">Checks the Prover's claims without simply taking its word for it.</p></div>
        <p class="dim small span6" style="margin:0">Prover and Verifier are the terms researchers working on AI verification use. You will play both sides.</p>
        <div class="pnl span2">${I.training()}<div class="t-title">AI is trained on chips</div><div class="dim small">Training a frontier AI model takes huge numbers of specialised chips running for months. In this game, each chip stands for thousands of real ones.</div></div>
        <div class="pnl span2">${I.rule()}<div class="t-title">The rule</div><div class="dim small">${s.rule}</div></div>
        <div class="pnl span2">${I.layers()}<div class="t-title">Verification</div><div class="dim small">Nobody can simply look inside a data centre and count. Verification means checks that let the Verifier test the claim without trusting the Prover. Checks come in groups: <span style="color:var(--l-on)">on-chip</span> (built into the chips), <span style="color:var(--l-off)">off-chip</span> (devices around the chips), <span style="color:var(--l-per)">personnel</span> (the people involved), plus the chip registry${s.spies ? ' and <span style="color:var(--l-int)">intelligence</span>' : ''}.</div></div>`;
    if (st.sc === 'int') h += `<div class="pnl span3" style="border-color:color-mix(in oklab, var(--vio) 45%, transparent)">${I.treaty()}<div class="t-title">Why international is harder</div><div class="dim small">A regulator can legally walk into a company's data centre. State B can't walk into State A's: its inspectors can only do what the treaty allows, like the 18 on-site inspections a year the US and Russia allowed each other under the New START nuclear treaty. State A can also tamper with its own chips and keep its staff quiet.</div></div>`;
    h += `<div class="pnl ${st.sc === 'int' ? 'span3' : 'span6'}">${I.loop()}<div class="t-title">How this works</div><div class="dim small grow">${s.Prover} trained a model on 10 chips. The rule allows 5. First you play the Prover and hide the other 5. Then you play the Verifier and spend a limited budget on checks, while the Prover adapts to whatever you build.</div></div>
      </div>
      <button class="go amb" onclick="go('red')" style="margin-top:6px">Start as the Prover</button>`;
  }

  if (st.stage === 'red') {
    const base = C.baseline[st.sc];
    h += avatars('p') + mission('var(--amb)', [
        'Drag your 5 extra chips onto tricks, or tap a trick to add a chip. Tap a placed chip to take it back.',
        'Read the boxes on each trick. <span style="color:var(--grn)">Green</span> says why it is hard to catch. <span style="color:var(--red)">Red</span> says what could catch it, and why putting more chips there is riskier.',
        `Press <b style="font-weight:500">Face the inspection</b>. Today ${s.verifier} only has: ${Object.keys(base).map(id => M(id).name.toLowerCase()).join(', ')}.`],
      'get through today\'s checks without being caught.', 'Hide 5 chips, then face the inspection.');
    h += `<div class="pnl sticky"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="mono" style="color:var(--amb)">Chips to hide ${C.hidden_chips - placed()} / 5</span><div class="bin" style="margin:0;flex:1;min-width:200px" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropChip(event,'tray')">${Array.from({length: C.hidden_chips - placed()}, () => chipI('tray')).join('') || '<span class="dim small" style="padding:6px">All placed.</span>'}</div></div></div>
      <div class="grid2">${C.tricks.map(t => `<div class="pnl" style="margin:0;cursor:pointer" onclick="addChip('${t.id}')"><div style="font-weight:500"><i class="ti ${t.icon}" style="color:var(--amb)" aria-hidden="true"></i> ${t.name}</div><div class="dim small">${t.one}</div>
        <div class="bin" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropChip(event,'${t.id}')">${Array.from({length: st.lay[t.id] || 0}, () => chipI(t.id)).join('') || '<span class="dim small" style="padding:6px">Drop chips here</span>'}</div>
        <div class="gr g"><b>Why it is hard to catch</b>${t.green}</div><div class="gr r"><b>What could catch it</b>${t.red}</div></div>`).join('')}</div>`
      + err() + `<button class="go amb" onclick="runRed()" style="margin-top:12px">${st.busy ? `Running ${C.runs} simulated audits…` : `Face the inspection (${placed()}/5 placed)`}</button>`;
    if (!st.red && !st.busy) h += `<div class="empty">${window.ILL.emptyInspection()}<div class="t-title">No inspection yet</div><div class="small">Place all 5 chips, then face the inspection to see whether today's checks catch you.</div></div>`;
    if (st.red) {
      h += `<div class="pnl amb" style="margin-top:12px"><div class="mono" style="color:var(--amb)">Inspection result</div>${outcome(st.red)}<div style="margin-top:10px">${proverExplanation(st.red)}</div><div class="small" style="margin-top:10px">${inspectLink(st.red.layout)}</div></div>
        <button class="go" onclick="go('res')">Now switch sides</button>`;
    }
  }

  if (st.stage === 'res') {
    const ex = M('taps');
    h += avatars('v') + mission('var(--blu)', ['Read how your resources work.', 'Then build your checks on the next screen.'], 'understand what you can spend before you spend it.', 'Read, then build your checks.');
    h += `<div class="pnl"><div style="font-weight:500">Coins: you have ${s.coins}</div><div class="dim small">Coins are your budget: money for equipment, staff and development. Spend them by pressing + on a check, or dragging a coin onto it.</div><div style="margin-top:6px">${Array.from({length: s.coins}, () => '<span class="coin"></span>').join('')}</div></div>
      <div class="pnl"><div style="font-weight:500">Steps: more coins, stronger checks</div><div class="dim small">Each check has 3 steps. A step switches on, and turns green, once all its coins are in. Hover over or tap any step to see exactly what it does and costs. Example: network taps with 6 coins in, so the technology is developed and steps 1 and 2 are on.</div><div>${track(ex, 6)}</div></div>
      <div class="pnl"><div style="font-weight:500">Checks that are not built yet</div><div class="dim small">Some checks rely on technology that doesn't exist yet. You first pay development coins (the dashed slots), then pay for steps. <span class="rd r-near" style="margin:0"><i></i>Near-term</span> development fails 1 time in 6. <span class="rd r-rd" style="margin:0"><i></i>Needs R&amp;D</span> development fails 1 time in 3. You find out when the audit runs, and the coins are spent either way. Readiness follows Ansari (2026) and Baker et al. (2025).</div></div>`;
    if (s.keys !== null) h += `<div class="pnl" style="border-color:color-mix(in oklab, var(--vio) 45%, transparent)"><div style="font-weight:500">Permission keys: ${s.keys}, used automatically</div><div class="dim small">You don't place keys. They stand for what the treaty lets your inspectors do inside ${s.prover}'s facilities. When a step of an inside check switches on, its keys (the violet slots) are used up automatically. Coins can't buy more. Checks that run from ${s.verifier}, like spies and the tip line, need none, but spy findings can't be shown without exposing sources, so they count as suspicion, not proof.</div><div style="margin-top:6px">${Array.from({length: s.keys}, () => '<span class="key"></span>').join('')}</div></div>`;
    h += `<div class="pnl"><div style="font-weight:500">How you score</div><div class="dim small">The Prover sees your setup, tries all ${C.layouts} ways of hiding its 5 chips, and picks the one you're least likely to catch. Your score is the chance you catch that plan.</div></div>
      <button class="go" onclick="go('blue')" style="margin-top:6px">Build my checks</button>`;
  }

  if (st.stage === 'blue') {
    const left = s.coins - spent(), ku = keysUsed(st.coins);
    h += avatars('v') + mission('var(--blu)', [
        `Spend your <b style="font-weight:500">${s.coins} coins</b> on checks. Press + or drag a coin onto a check.`,
        'Each check has 3 steps. A step switches on once it is fully paid. <b style="font-weight:500">Hover over a step</b> to see what it does.',
        `Press <b style="font-weight:500">Run the audit</b>. ${s.Prover} sees your setup, tries every way of hiding its 5 chips, and picks the one you're least likely to catch.`],
      `raise the chance that ${s.prover} gets caught. Move coins around and try again as often as you like.`, 'Spend coins on checks, then run the audit.');
    h += `<div class="pnl sticky" style="display:flex;gap:22px;flex-wrap:wrap;align-items:flex-start">
      <div><div class="mono">Coins ${left} of ${s.coins} left</div><div>${Array.from({length: s.coins}, (_, i) => i < left ? `<span class="coin" draggable="true" ondragstart="dStart(event,'coin','wallet')" title="Drag onto a check"></span>` : '<span class="coin used"></span>').join('')}</div></div>
      ${s.keys !== null ? `<div style="flex:1;min-width:220px"><div class="mono">Permission keys ${s.keys - ku} of ${s.keys} left</div><div>${Array.from({length: s.keys}, (_, i) => `<span class="key ${i < ku ? 'used' : ''}"></span>`).join('')}</div><div class="dim" style="font-size:11.5px;margin-top:3px">You don't place keys. They are used up automatically when a step inside ${s.prover} switches on.</div></div>` : ''}
    </div>` + err();
    let layer = '';
    checks().forEach(m => {
      if (m.layer !== layer) { layer = m.layer; h += `<div class="ghd" style="color:${LAYER_COLOUR[layer]}">${layer}</div>`; }
      const c = st.coins[m.id] || 0, L = levelOf(m.id, c);
      h += `<div class="pnl ${L ? 'live' : ''}" ondragover="dOver(event,this)" ondragleave="dLeave(this)" ondrop="dDropCoin(event,'${m.id}')">
        <div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><div><i class="ti ${m.icon} dim" aria-hidden="true"></i> ${m.name}${readiness(m)}</div><div class="dim small">${m.one}</div></div>
        <button onclick="remCoin('${m.id}')" aria-label="Take a coin back from ${m.name}">−</button><button onclick="addCoin('${m.id}')" style="border-color:var(--blu);color:var(--blu)" aria-label="Add a coin to ${m.name}">+</button></div>
        <div>${track(m, c)}</div></div>`;
    });
    h += `<button class="go" onclick="runBlue()" style="margin-top:8px">${st.busy ? `Trying all ${C.layouts} hiding plans…` : 'Run the audit'}</button>`;
    if (!st.last && !st.busy) h += `<div class="empty">${window.ILL.emptyAudit()}<div class="t-title">No audit yet</div><div class="small">Spend your coins, then run the audit. ${s.Prover} will pick the plan you are least likely to catch.</div></div>`;
    if (st.last) {
      const X = st.last;
      h += `<div class="pnl amb" style="margin-top:12px">
        ${X.development.length ? `<div class="small" style="margin-bottom:8px">Development results: ${X.development.map(x => `${x.name} ${x.ok ? '<span style="color:var(--grn)">worked</span>' : '<span style="color:var(--red)">failed, so it was not deployed</span>'}`).join(' · ')}</div>` : ''}
        <div class="mono" style="color:var(--amb)">Prover's move</div>
        <div style="margin:2px 0 10px">${s.Prover} tried all ${C.layouts} hiding plans and chose <span style="color:var(--amb)">${layTxt(X.layout)}</span>.</div>
        ${outcome(X)}
        <div class="small" style="margin-top:10px"><b style="font-weight:500">Why this plan:</b> <span class="dim">${esc(X.why)}</span></div>
        <div class="small" style="margin-top:8px">${inspectLink(X.layout, X.coins, X.works)}</div></div>
        <div class="mono" style="margin:14px 0 6px">If all 5 chips went into one trick</div>`;
      X.singles.forEach(r => h += `<div class="hbar"><span style="width:200px" class="dim">${r.name}</span><div class="t"><div style="width:${Math.round(r.p * 100)}%;background:${r.p < .3 ? 'var(--red)' : 'var(--blu)'}"></div></div><span class="mono" style="width:40px;text-align:right">${pc(r.p)}</span></div>`);
      if (st.hist.length > 1) h += `<div class="mono" style="margin:14px 0 4px">Rounds</div>` + st.hist.map((x, i) => `<div class="dim small">Round ${i + 1}: caught ${pc(x.est.any)}${st.sc === 'int' ? ` (proven ${pc(x.est.proven)})` : ''} · ${s.prover} used ${layTxt(x.layout)}</div>`).join('');
      h += `<div style="margin-top:12px"><button onclick="go('debrief')">Open the debrief</button></div>`;
    }
  }

  if (st.stage === 'debrief') {
    h += mission('var(--grn)', ['Read the table: each row is a trick, each column a check working on its own.', 'Then look at the plans the Prover actually used against you.'], 'see where the gaps are, and why layering checks matters.', 'Which check catches which trick.');
    h += `<div style="font-size:17px;margin:4px 0 10px">If the Prover hides all 5 chips with this trick, will this check catch it?</div>`;
    if (!st.cov) h += '<p class="dim">Loading…</p>';
    else {
      const cv = st.cov, word = p => p >= .7 ? ['y', 'Usually'] : p >= .2 ? ['s', 'Sometimes'] : ['n', 'No'];
      h += `<div class="pnl"><div class="mono" style="margin-bottom:4px">What this shows</div>${cv.takeaways.map(x => `<div class="small">· ${esc(x)}</div>`).join('')}</div>
        <table class="cm"><colgroup><col style="width:20%">${cv.checks.map(() => '<col>').join('')}<col style="width:10%"></colgroup>
        <tr><th style="text-align:left;padding-left:4px">If ${s.prover} hides all 5 chips by…</th>${cv.checks.map(id => `<th title="${M(id).name}" style="color:${LAYER_COLOUR[M(id).layer]}">${M(id).short}</th>`).join('')}<th style="color:var(--blu)">Your setup</th></tr>
        ${cv.rows.map(r => `<tr><td class="r">${r.name}</td>${cv.checks.map(id => { const [w, l] = word(r.cells[id]); return `<td class="${w}" title="${pc(r.cells[id])}">${l}</td>`; }).join('')}${r.yours !== undefined ? (() => { const [w] = word(r.yours); return `<td class="${w}" title="${pc(r.yours)}" style="border-left:1px solid var(--blu)">${pc(r.yours)}</td>`; })() : '<td class="n" style="border-left:1px solid var(--blu)">–</td>'}</tr>`).join('')}</table>
        <div class="dim small" style="margin-top:8px">Column colours show the layer: <span style="color:var(--l-base)">baseline</span>, <span style="color:var(--l-on)">on-chip</span>, <span style="color:var(--l-off)">off-chip</span>, <span style="color:var(--l-per)">personnel</span>${s.spies ? ', <span style="color:var(--l-int)">intelligence</span>' : ''}. Usually = caught 70% of the time or more, Sometimes = 20 to 69%, No = under 20%. Each check works alone at step 2. Hover a cell for the exact figure.</div>`;
      if (st.hist.length) h += `<div class="mono" style="margin:18px 0 6px">Plans the Prover used against you</div>` + st.hist.map((x, i) => `<div class="pnl"><div>Round ${i + 1}: <span style="color:var(--amb)">${layTxt(x.layout)}</span></div><div class="dim small">Caught ${pc(x.est.any)}${st.sc === 'int' ? `, proven ${pc(x.est.proven)}` : ''}. ${esc(x.why)}</div></div>`).join('');
      h += `<p class="small" style="margin-top:14px">More: <a href="/methods">Checks explained</a> · <a href="/limits">Limits and assumptions</a></p>`;
    }
  }
  const w = $('w'); w.innerHTML = h; w.classList.toggle('busy', st.busy);
}

fetch('/api/content').then(r => r.json()).then(data => { C = data; render(); })
  .catch(() => { $('w').innerHTML = '<p class="err">Could not load the game. Refresh to try again.</p>'; });

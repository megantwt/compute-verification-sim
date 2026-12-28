// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// The "How this result was worked out" page (templates/inspect.html): shows its four sections one
// screen at a time, with Back / Next, the dots and the track at the top, like the game's introduction.
// Without this script the page still works: every section is simply shown one under the other.

(() => {
  const root = document.querySelector('.worked'); if (!root) return;
  const stage = document.getElementById('wk-stage');
  const screens = [...stage.querySelectorAll('.wk-s')];          // the four <section> elements
  const steps = [...document.querySelectorAll('#wk-track button')];
  const dots = document.getElementById('wk-dots'), back = document.getElementById('wk-back'), next = document.getElementById('wk-next');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
  let at = 0;                                                    // index of the screen on show

  /* Show screen n and update the track, the dots and the two buttons.
   * @param {number} n  index of the screen to show (0 to screens.length - 1)
   *
   * Pseudocode:
   *   if n is outside the list: stop
   *   dir = +1 when moving forwards, -1 when moving back
   *   for each screen: add class 'on' to screen n only (CSS hides the others)
   *   slide the new screen in from the side it came from (not when motion is turned off)
   *   track: steps before n are 'done' with a full line, step n is 'on'
   *   dots: one per screen, the n-th lit
   *   Back is hidden on the first screen; Next reads 'Back to game' on the last
   *   scroll to the top of the page
   */
  function show(n) {
    if (n < 0 || n >= screens.length) return;
    const dir = n >= at ? 1 : -1; at = n;
    root.dataset.at = n;                                         // style.css shows the opening line on screen 0 only
    screens.forEach((s, i) => s.classList.toggle('on', i === n));
    if (!still && screens[n].animate) screens[n].animate([{transform: `translateX(${dir * 60}px)`}, {transform: 'none'}], {duration: 320, easing: 'cubic-bezier(.2, .7, .2, 1)'});
    steps.forEach((b, i) => { b.classList.toggle('done', i < n); b.classList.toggle('on', i === n); b.style.setProperty('--f', i < n ? 1 : 0); });
    dots.innerHTML = screens.map((_, i) => `<i class="${i === n ? 'on' : ''}"></i>`).join('');
    dots.setAttribute('aria-label', `Step ${n + 1} of ${screens.length}`);
    back.style.visibility = n ? 'visible' : 'hidden';
    next.textContent = n === screens.length - 1 ? 'Back to game' : 'Next →';
    window.scrollTo(0, 0);
  }

  /* Next on the last screen leaves the page for the game; otherwise it moves one screen on. */
  function forward() { if (at === screens.length - 1) location.href = root.dataset.home; else show(at + 1); }

  document.documentElement.classList.add('worked-on');           // switches on the one-screen-at-a-time layout in style.css
  back.addEventListener('click', () => show(at - 1));
  next.addEventListener('click', forward);
  steps.forEach((b, i) => b.addEventListener('click', () => show(i)));
  // Arrow keys move between screens, as in the introduction (not while a drop-down or link has the focus).
  document.addEventListener('keydown', e => {
    if (e.target.closest('summary, a, input')) return;
    if (e.key === 'ArrowRight') show(at + 1);
    if (e.key === 'ArrowLeft') show(at - 1);
  });
  show(0);
})();

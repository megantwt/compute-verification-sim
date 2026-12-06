// AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.
// Cursor glow. Sets --mx/--my on the page and --cx/--cy on each card so the
// CSS can draw a soft light that follows the mouse (see "cursor glow" in style.css).
// Off when <html data-cursor="off">, on touch screens, and with reduced motion.
(() => {
  if (matchMedia('(hover: none)').matches) return;
  const root = document.documentElement;
  let x = -1000, y = -1000, queued = false;
  /* Move the cursor glow to the pointer.
   *
   * Pseudocode:
   *   if the cursor setting is off: stop
   *   set --mx/--my on the page to the pointer position (the page-wide glow)
   *   if cards should glow too: set --cx/--cy on each card to the pointer position inside it
   */
  function paint() {
    queued = false;
    const mode = root.dataset.cursor || 'off';
    if (mode === 'off') return;
    root.style.setProperty('--mx', x + 'px');
    root.style.setProperty('--my', y + 'px');
    if (mode === 'cards' || mode === 'both') {
      document.querySelectorAll('.pnl, .av, .bucket, .empty').forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--cx', (x - r.left) + 'px');
        el.style.setProperty('--cy', (y - r.top) + 'px');
      });
    }
  }
  addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; if (!queued) { queued = true; requestAnimationFrame(paint); } }, {passive: true});
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, {passive: true});
  document.addEventListener('pointerleave', () => { x = y = -1000; paint(); });
  const layer = document.createElement('div');
  layer.className = 'cursor-glow'; layer.setAttribute('aria-hidden', 'true');
  document.body.prepend(layer);
})();

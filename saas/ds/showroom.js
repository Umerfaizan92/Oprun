/* WEB-03 Interactive Product Showroom.
   - Rotating previews: one pass through the visible features, then they stop (no endless loop). Visitors can pause,
     resume, step back and forward, choose a preview time and jump to any feature. Hover or keyboard focus inside the
     previews pauses them; they never start under reduced motion unless the visitor presses Play.
   - Full demonstrations open in a dialog. While one is open the previews stay paused, so rotation never changes or
     interrupts it.
   - Everything is synthetic text already in the page: this script makes no network requests and stores nothing. */
(() => {
  const root = document.querySelector('[data-showroom]');
  if (!root) return;
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const stage = $('[data-show-stage]'), dialog = $('[data-show-dialog]'), live = $('[data-show-live]'), bar = $('[data-show-bar]');
  const toggle = $('[data-show-toggle]'), counter = $('[data-show-counter]'), select = $('[data-show-seconds]');
  const slides = $$('[data-show-slide]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let manual = false;
  let seconds = Number(root.dataset.seconds) || 10;
  let visible = slides.slice(), index = 0, advanced = 0;
  let userPaused = reduce.matches, holds = new Set(), finished = false;
  let timer = null, startedAt = 0, remaining = seconds * 1000, opener = null;

  stage.hidden = false;
  $$('[data-show-open][hidden]').forEach((b) => { b.hidden = false; });

  const running = () => !manual && !userPaused && !finished && holds.size === 0 && visible.length > 1;
  function stopTimer() { if (timer) { clearTimeout(timer); timer = null; remaining = Math.max(0, remaining - (performance.now() - startedAt)); } }
  function startTimer() {
    if (timer || !running()) return;
    startedAt = performance.now();
    timer = setTimeout(() => { timer = null; advance(); }, remaining);
  }
  function renderBar() {
    bar.style.animation = 'none'; void bar.offsetWidth;
    if (manual || reduce.matches) { bar.style.animation = 'none'; bar.style.transform = 'scaleX(0)'; return; }
    bar.style.transform = '';
    bar.style.animation = `sp-show-progress ${seconds * 1000}ms linear forwards`;
    bar.style.animationDelay = `-${seconds * 1000 - remaining}ms`;
    bar.style.animationPlayState = running() ? 'running' : 'paused';
  }
  function sync() {
    const on = running(), wantPlay = !userPaused && !finished;
    // The button shows the visitor's choice; hover, focus or an open demonstration only hold the previews.
    toggle.disabled = manual;
    toggle.textContent = manual ? 'Automatic previews off' : wantPlay ? 'Pause' : (finished ? 'Replay' : 'Play');
    toggle.setAttribute('aria-label', manual ? 'Automatic previews off' : wantPlay ? 'Pause previews' : (finished ? 'Replay previews' : 'Play previews'));
    root.dataset.state = manual ? 'manual' : finished ? 'finished' : userPaused ? 'paused' : on ? 'playing' : 'held';
    bar.style.animationPlayState = on ? 'running' : 'paused';
    stage.setAttribute('aria-live', on ? 'off' : 'polite');
    if (on) startTimer(); else stopTimer();
  }
  function show(i, { announce = true, resetTimer = true } = {}) {
    if (!visible.length) return;
    index = (i + visible.length) % visible.length;
    const cur = visible[index];
    slides.forEach((s) => { s.hidden = s !== cur; });
    $$('[data-show-dot]').forEach((d) => { if (d.dataset.showDot === cur.dataset.showSlide) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    counter.textContent = `${index + 1} of ${visible.length}`;
    if (announce) live.textContent = `${cur.getAttribute('aria-label')}, ${index + 1} of ${visible.length}`;
    if (resetTimer) { if (timer) { clearTimeout(timer); timer = null; } remaining = seconds * 1000; renderBar(); }
    sync();
  }
  function advance() {
    advanced += 1;
    if (advanced >= visible.length) { finished = true; show(0, { announce: false }); return; } // one full pass, then stop
    show(index + 1, { announce: false });
  }
  const restartPass = () => { advanced = 0; finished = false; };

  // Controls
  $('[data-show-prev]').addEventListener('click', () => { restartPass(); show(index - 1); });
  $('[data-show-next]').addEventListener('click', () => { restartPass(); show(index + 1); });
  // An explicit Play (or Replay) overrides the hover and focus holds until the pointer or focus leaves and returns.
  let ignoreHolds = false;
  const clearHolds = () => { ignoreHolds = true; holds.delete('hover'); holds.delete('focus'); };
  toggle.addEventListener('click', () => {
    if (finished) { restartPass(); userPaused = false; clearHolds(); show(0); return; }
    if (!userPaused) { userPaused = true; sync(); return; }
    userPaused = false; clearHolds(); sync();
  });
  select.addEventListener('change', () => {
    stopTimer();
    manual = select.value === 'manual';
    if (!manual) seconds = Number(select.value) || 10;
    root.dataset.seconds = manual ? 'manual' : String(seconds);
    remaining = seconds * 1000;
    renderBar();
    sync();
  });
  $$('[data-show-dot]').forEach((d) => d.addEventListener('click', () => { const i = visible.findIndex((s) => s.dataset.showSlide === d.dataset.showDot); if (i >= 0) { restartPass(); show(i); } }));
  stage.addEventListener('keydown', (e) => {
    if (e.target.matches('select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); restartPass(); show(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); restartPass(); show(index - 1); }
  });
  // Pause while the visitor is pointing at or working inside the previews (WCAG 2.2.2).
  stage.addEventListener('pointerenter', () => { ignoreHolds = false; holds.add('hover'); sync(); });
  stage.addEventListener('pointerleave', () => { holds.delete('hover'); sync(); });
  stage.addEventListener('focusin', (e) => { if (ignoreHolds && stage.contains(e.relatedTarget)) return; ignoreHolds = false; holds.add('focus'); sync(); });
  stage.addEventListener('focusout', (e) => { if (!stage.contains(e.relatedTarget)) { ignoreHolds = false; holds.delete('focus'); sync(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) holds.add('hidden'); else holds.delete('hidden'); sync(); });
  reduce.addEventListener?.('change', () => { if (reduce.matches) userPaused = true; renderBar(); sync(); });

  // Categories filter both the previews and the index.
  $$('[data-show-cat]').forEach((b) => b.addEventListener('click', () => {
    const cat = b.dataset.showCat;
    $$('[data-show-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    visible = slides.filter((s) => cat === 'all' || s.dataset.cat === cat);
    $$('[data-show-dot-item]').forEach((li) => { li.hidden = !visible.some((s) => s.dataset.showSlide === li.dataset.showDotItem); });
    $$('[data-show-card]').forEach((c) => { c.hidden = !(cat === 'all' || c.dataset.cat === cat); });
    restartPass(); show(0);
  }));

  // Full demonstrations: a modal dialog with its own step-by-step workflow. Rotation is held while it is open.
  function resetSteps(demo) {
    const steps = $$('[data-show-step]', demo); steps.forEach((s, i) => { s.hidden = i !== 0; });
    demo.dataset.step = '0'; stepUi(demo);
  }
  function stepUi(demo) {
    const steps = $$('[data-show-step]', demo), i = Number(demo.dataset.step) || 0;
    $('[data-step-prev]', demo).disabled = i === 0;
    const next = $('[data-step-next]', demo); next.disabled = i === steps.length - 1;
    $('[data-step-count]', demo).textContent = `Step ${i + 1} of ${steps.length}`;
  }
  $$('[data-show-demo]', dialog).forEach((demo) => {
    const go = (d) => { const steps = $$('[data-show-step]', demo); const i = Math.min(steps.length - 1, Math.max(0, (Number(demo.dataset.step) || 0) + d)); steps.forEach((s, k) => { s.hidden = k > i; s.classList.toggle('is-current', k === i); }); demo.dataset.step = String(i); stepUi(demo); };
    $('[data-step-next]', demo).addEventListener('click', () => go(1));
    $('[data-step-prev]', demo).addEventListener('click', () => go(-1));
  });
  function openDemo(id, from) {
    const demo = $(`[data-show-demo="${CSS.escape(id)}"]`, dialog);
    if (!demo) return;
    opener = from || null;
    $$('[data-show-demo]', dialog).forEach((d) => { d.hidden = d !== demo; });
    resetSteps(demo);
    holds.add('demo'); sync();
    dialog.setAttribute('aria-labelledby', `demo-${id}-title`);
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    $(`#demo-${CSS.escape(id)}-title`, dialog).focus();
  }
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-show-open]'); if (b) openDemo(b.dataset.showOpen, b); });
  $('[data-show-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    $$('video', dialog).forEach((v) => v.pause());
    holds.delete('demo');
    if (opener && document.contains(opener)) opener.focus();
    if (!stage.contains(document.activeElement)) holds.delete('focus');
    sync();
  });

  show(0, { announce: false });
})();

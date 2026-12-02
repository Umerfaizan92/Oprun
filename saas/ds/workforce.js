/* WEB-02 AI workforce: department tabs (click, arrow keys, Home, End) and one introduction video at a time.
   Loaded only when approved profiles span more than one department. No autoplay; videos use native controls. */
(() => {
  const init = () => {
    document.querySelectorAll('[data-workforce]').forEach((root) => {
      const tabs = [...root.querySelectorAll('[data-dept-tab]')];
      const select = (tab, focus) => {
        tabs.forEach((t) => {
          const on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
          const panel = document.getElementById(t.getAttribute('aria-controls')); if (panel) panel.hidden = !on;
          if (!on && panel) panel.querySelectorAll('video').forEach((v) => v.pause());
        });
        if (focus) tab.focus();
      };
      tabs.forEach((t, i) => {
        t.addEventListener('click', () => select(t, false));
        t.addEventListener('keydown', (e) => {
          const n = tabs.length, k = e.key;
          const j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
          if (j >= 0) { e.preventDefault(); select(tabs[j], true); }
        });
      });
    });
    document.addEventListener('play', (e) => {
      if (!e.target.closest?.('[data-intro-video]')) return;
      document.querySelectorAll('[data-intro-video] video').forEach((v) => { if (v !== e.target) v.pause(); });
    }, true);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();

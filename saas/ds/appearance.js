/* WEB-01 public appearance: System (default), Light or Dark. Runs in <head> before paint so there is no theme flash.
   Stores only the visitor's choice in localStorage; System follows prefers-color-scheme live. */
(() => {
  const KEY = 'oprun-appearance', root = document.documentElement, media = matchMedia('(prefers-color-scheme: light)');
  let mem = 'system'; // used when storage is blocked, so the control still works for this page view
  const read = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : (v === null ? (mem === 'system' ? 'system' : mem) : 'system'); } catch { return mem; } };
  const apply = (choice) => {
    root.dataset.appearance = choice;
    root.dataset.theme = choice === 'system' ? (media.matches ? 'light' : 'dark') : choice;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = root.dataset.theme === 'light' ? '#F7F6F2' : '#070B14';
  };
  apply(read());
  media.addEventListener?.('change', () => { if (read() === 'system') apply('system'); });
  const order = ['system', 'light', 'dark'], label = { system: 'System', light: 'Light', dark: 'Dark' };
  const sync = (btn) => { const c = read(); btn.dataset.choice = c; btn.querySelector('[data-appearance-label]').textContent = label[c]; btn.setAttribute('aria-label', `Appearance: ${label[c]}. Change appearance`); };
  const bind = () => document.querySelectorAll('[data-appearance-toggle]').forEach((btn) => {
    sync(btn);
    btn.addEventListener('click', () => {
      const next = order[(order.indexOf(read()) + 1) % order.length];
      mem = next; try { next === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, next); } catch { /* storage blocked: keep mem */ }
      apply(next); document.querySelectorAll('[data-appearance-toggle]').forEach(sync);
    });
  });
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', bind) : bind();
})();

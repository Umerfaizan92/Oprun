/* OPRUN NEW-01: Public website defaults to Dark.
   Other pages retain their System default.
   Explicit visitor preferences are preserved. */
(() => {
  const KEY = 'oprun-appearance';
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: light)');
  const order = ['system', 'light', 'dark'];

  const defaultChoice =
    root.dataset.appearanceDefault === 'dark'
      ? 'dark'
      : 'system';

  let mem = defaultChoice;
  let memoryOnly = false;

  const read = () => {
    if (memoryOnly) return mem;

    try {
      const value = localStorage.getItem(KEY);
      return order.includes(value) ? value : mem;
    } catch {
      return mem;
    }
  };

  const apply = (choice) => {
    root.dataset.appearance = choice;

    root.dataset.theme =
      choice === 'system'
        ? (media.matches ? 'light' : 'dark')
        : choice;

    const meta = document.querySelector(
      'meta[name="theme-color"]'
    );

    if (meta) {
      meta.content =
        root.dataset.theme === 'light'
          ? '#F7F6F2'
          : '#070B14';
    }
  };

  apply(read());

  media.addEventListener?.('change', () => {
    if (read() === 'system') apply('system');
  });

  const label = {
    system: 'System',
    light: 'Light',
    dark: 'Dark'
  };

  const sync = (btn) => {
    const choice = read();

    btn.dataset.choice = choice;

    const text = btn.querySelector(
      '[data-appearance-label]'
    );

    if (text) text.textContent = label[choice];

    btn.setAttribute(
      'aria-label',
      `Appearance: ${label[choice]}. Change appearance`
    );
  };

  const bind = () => {
    document.querySelectorAll(
      '[data-appearance-toggle]'
    ).forEach((btn) => {
      sync(btn);

      btn.addEventListener('click', () => {
        const next =
          order[(order.indexOf(read()) + 1) % order.length];

        mem = next;

        try {
          localStorage.setItem(KEY, next);
          memoryOnly = false;
        } catch {
          memoryOnly = true;
        }

        apply(next);

        document.querySelectorAll(
          '[data-appearance-toggle]'
        ).forEach(sync);
      });
    });
  };

  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', bind)
    : bind();
})();

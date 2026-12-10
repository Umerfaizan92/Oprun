(() => {
  const modes = ['system', 'light', 'dark'];
  const query = matchMedia('(prefers-color-scheme: dark)');
  let selected = 'system';
  try {
    const saved = localStorage.getItem('foai-theme');
    if (modes.includes(saved)) selected = saved;
  } catch { /* Local preferences are optional. */ }
  const paint = () => {
    document.documentElement.dataset.theme = selected === 'system' ? (query.matches ? 'dark' : 'light') : selected;
  };
  paint();
  query.addEventListener('change', () => { if (selected === 'system') paint(); });
  // CENTRAL-303: the console page carries its own button and dialog. The standalone OPRUN CENTRAL pages (Security and access,
  // AI and messaging usage, staff invitation) have none, so the same control, with the same classes and wording, is added to
  // their header here and nothing is duplicated in each page.
  const addControl = () => {
    const head = document.querySelector('.central-admin-head');
    if (!head) return;
    if (!document.getElementById('console-theme')) {
      const button = document.createElement('button');
      button.className = 'portal-button'; button.id = 'console-theme'; button.type = 'button';
      button.setAttribute('aria-label', 'Appearance'); button.setAttribute('aria-haspopup', 'dialog');
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="18" height="18"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/></svg>';
      head.append(button);
    }
    if (!document.getElementById('central-appearance')) {
      const dialog = document.createElement('dialog');
      dialog.id = 'central-appearance'; dialog.className = 'portal-modal'; dialog.setAttribute('aria-labelledby', 'central-appearance-title');
      dialog.innerHTML = '<h2 id="central-appearance-title">Appearance</h2><form method="dialog"><fieldset><legend>Colour scheme</legend>' +
        modes.map((m) => `<label><input type="radio" name="appearance" value="${m}" /> ${m[0].toUpperCase() + m.slice(1)}</label>`).join('') +
        '</fieldset><button class="portal-button" type="submit">Done</button></form>';
      document.body.append(dialog);
    }
  };
  document.addEventListener('DOMContentLoaded', () => {
    addControl();
    const trigger = document.getElementById('console-theme');
    const dialog = document.getElementById('central-appearance');
    const form = dialog?.querySelector('form');
    if (!trigger || !dialog || !form) return; // a page without the control must never raise an error
    const choices = [...form.querySelectorAll('input')];
    trigger.addEventListener('click', () => {
      choices.forEach(choice => { choice.checked = choice.value === selected; });
      dialog.showModal();
    });
    form.addEventListener('change', event => {
      if (!modes.includes(event.target.value)) return;
      selected = event.target.value;
      paint();
      try { localStorage.setItem('foai-theme', selected); } catch { /* Setting still applies for this page. */ }
    });
  });
})();

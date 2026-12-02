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
  document.addEventListener('DOMContentLoaded', () => {
    const trigger = document.getElementById('console-theme');
    const dialog = document.getElementById('central-appearance');
    const form = dialog.querySelector('form');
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

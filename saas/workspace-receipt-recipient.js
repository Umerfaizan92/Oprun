(() => {
  const panel = document.querySelector('#receipt-recipient-panel');
  if (!panel) return;
  const status = panel.querySelector('[data-recipient-status]');
  const actions = panel.querySelector('[data-recipient-actions]');
  const url = '/api/saas/billing/receipt-recipient';
  let generation = 0;
  let busy = false;

  function button(action, label, command) {
    const element = document.createElement('button');
    element.type = 'button';
    element.dataset.recipientAction = action;
    element.className = 'secondary-button';
    element.textContent = label;
    element.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      element.disabled = true;
      const expected = generation;
      try {
        if (command === null) {
          await load();
          return;
        }
        const response = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify(typeof command === 'function' ? command() : command) });
        if (expected !== generation) return;
        if (!response.ok) {
          status.textContent = 'Recipient change refused. Check the current authorisation and verified address.';
          return;
        }
        await load();
      } catch {
        if (expected === generation) status.textContent = 'Recipient change could not be saved.';
      } finally {
        busy = false;
        element.disabled = false;
      }
    });
    actions.append(element);
  }

  async function load() {
    const expected = ++generation;
    try {
      const response = await fetch(url, { cache:'no-store' });
      if (expected !== generation) return;
      if (!response.ok) {
        panel.hidden = true;
        return;
      }
      const data = await response.json();
      if (expected !== generation) return;
      actions.replaceChildren();
      panel.hidden = !data.can_manage && !data.pending.length;
      status.textContent = data.authorised ? 'An authorised billing recipient is active.' : 'No billing receipt recipient is authorised.';
      if (data.can_manage && data.has_active_record) button('revoke', 'Revoke billing recipient', {action:'revoke'});
      const canStart = data.can_manage && !data.has_active_record && !data.owner_pending.length;
      if (canStart && data.can_request_verification) {
        status.textContent = 'An independent Oprun verification officer must approve your request before you confirm your verified address.';
        button('request-verification', 'Request independent verification', {action:'request_verification'});
      } else if (canStart && !data.candidates.length) {
        status.textContent = 'An independent person is required. Another active owner can propose your verified address.';
      }
      if (data.can_manage && !data.has_active_record && !data.owner_pending.length && data.candidates.length) {
        const label = document.createElement('label');
        label.textContent = 'Verified recipient';
        const select = document.createElement('select');
        for (const candidate of data.candidates) select.add(new Option(candidate.email, candidate.user_id));
        label.append(select);
        actions.append(label);
        button('propose', 'Authorise selected address', () => ({action:'propose',recipient_id:select.value}));
      }
      for (const pending of data.pending) {
        if (pending.verification_approved === false) {
          const reference = document.createElement('p');
          reference.textContent = 'Awaiting independent approval. Give this reference to your Oprun verification officer: ' + pending.id;
          actions.append(reference);
          button('refresh-verification', 'Refresh verification status', null);
          continue;
        }
        button('confirm', 'Confirm billing receipts at ' + pending.address, {action:'confirm',id:pending.id,confirm:true});
      }
      for (const pending of data.owner_pending) {
        button('cancel', 'Cancel proposed recipient at ' + pending.address, {action:'revoke',id:pending.id});
      }
    } catch {
      if (expected === generation && !panel.hidden) status.textContent = 'Billing recipient status is unavailable.';
    }
  }

  window.addEventListener('superpro:context-invalidated', () => {
    generation++;
    panel.hidden = true;
    actions.replaceChildren();
  });
  window.addEventListener('hashchange', () => { if (location.hash === '#billing') void load(); });
  window.addEventListener('gds:viewchange', event => { if (event.detail?.view === 'billing') void load(); });
  if (location.hash === '#billing') void load();
})();

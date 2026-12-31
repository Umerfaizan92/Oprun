// CENTRAL-269: passkey sign-in for individual OPRUN CENTRAL accounts. The admin-key form is unchanged.
(() => {
  'use strict';
  const button = document.getElementById('operator-passkey-button');
  if (!button || !window.PublicKeyCredential || !navigator.credentials) return;
  const message = document.getElementById('operator-message');
  const dec = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer;
  const enc = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const post = async (path, body) => { const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Passkey sign-in could not be completed.'); return j; };
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true; if (message) message.textContent = '';
    try {
      const o = (await post('/api/operator/passkeys/login/options', {})).publicKey;
      const a = await navigator.credentials.get({ publicKey: { ...o, challenge: dec(o.challenge) } });
      await post('/api/operator/passkeys/login', { credential: { id: a.id, response: { clientDataJSON: enc(a.response.clientDataJSON), authenticatorData: enc(a.response.authenticatorData), signature: enc(a.response.signature), userHandle: a.response.userHandle ? enc(a.response.userHandle) : null } } });
      sessionStorage.removeItem('fp-admin-key');
      location.replace('/office/');
    } catch (e) { if (message) message.textContent = e.name === 'NotAllowedError' ? 'Passkey sign-in was cancelled.' : e.message; }
    finally { button.disabled = false; }
  });
})();

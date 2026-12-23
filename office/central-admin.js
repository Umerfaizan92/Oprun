// CENTRAL-269 OPRUN CENTRAL administration pages: security and access, AI and messaging usage, staff invitation.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const page = document.body.dataset.centralPage;
  const msg = (t, tone) => { const m = $('#central-message'); if (m) { m.textContent = t || ''; m.dataset.tone = tone || ''; } };
  async function api(path, body, method) {
    const headers = { accept: 'application/json' }, key = sessionStorage.getItem('fp-admin-key');
    if (key) headers['x-admin-key'] = key;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const r = await fetch(path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(j.error || 'The request could not be completed.'), { status: r.status });
    return j;
  }
  const li = (text, extra) => { const el = document.createElement('li'); el.textContent = text; if (extra) el.append(extra); return el; };
  const cell = (tr, v) => { const td = document.createElement('td'); td.textContent = v == null ? '—' : String(v); tr.append(td); };
  const fill = (sel, rows, map) => { const tb = $(sel + ' tbody'); tb.replaceChildren(); if (!rows.length) { const tr = document.createElement('tr'); cell(tr, 'Nothing recorded yet'); tr.firstChild.colSpan = 9; tb.append(tr); return; } for (const r of rows) { const tr = document.createElement('tr'); map(r).forEach((v) => cell(tr, v)); tb.append(tr); } };
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const form = (id, fn) => { const f = $(id); if (f) f.addEventListener('submit', async (e) => { e.preventDefault(); const b = f.querySelector('button[type=submit]'); b.disabled = true; try { await fn(Object.fromEntries(new FormData(f)), f); } catch (err) { msg(err.message, 'error'); } finally { b.disabled = false; } }); };
  const b64u = { dec: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer, enc: (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };

  async function security() {
    try {
      const f = await api('/api/operator/founder-identity');
      const s = $('#founder-status');
      if (f.individual_founder?.status === 'active') s.textContent = `Enrolled: ${f.individual_founder.name} (${f.individual_founder.email}). Recovery codes left: ${f.recovery_codes_remaining}. Shared-key sign-in for people: ${f.shared_key_human_login || 'unavailable'}.`;
      else { s.textContent = f.individual_founder ? 'Enrolment started but not confirmed. Start again to get a new authenticator code.' : 'No individual Founder sign-in yet.'; $('#founder-enrol-form').hidden = false; }
    } catch (e) { $('#founder-status').textContent = e.status === 403 || e.status === 401 ? 'Founder sign-in is needed to manage Founder identity.' : e.message; }
    form('#founder-enrol-form', async (d) => {
      const r = await api('/api/operator/founder-identity/enrol', d);
      const q = $('#founder-qr'); q.innerHTML = r.qr_svg || ''; const p = document.createElement('p'); p.className = 'central-note'; p.textContent = 'Or enter this key: ' + r.secret; q.append(p); q.hidden = false;
      $('#founder-confirm-form').hidden = false; msg('Scan the code, then enter a code from your authenticator.');
    });
    form('#founder-confirm-form', async (d) => {
      const r = await api('/api/operator/founder-identity/confirm', d);
      const c = $('#founder-codes'); c.textContent = (r.recovery_codes || []).join('\n'); c.hidden = false; $('#founder-qr').hidden = true; msg('Founder sign-in confirmed. Store the recovery codes offline; they are shown once.', 'success');
    });
    const loadPasskeys = async () => { const r = await api('/api/operator/passkeys'); const l = $('#passkey-list'); l.replaceChildren(...(r.passkeys.length ? r.passkeys.map((p) => li(`${p.name} — added ${when(p.created_at)}, last used ${when(p.last_used_at)}`)) : [li('No passkeys yet.')])); };
    loadPasskeys().catch(() => {});
    form('#passkey-add-form', async (d, f) => {
      if (!window.PublicKeyCredential) throw new Error('This browser does not support passkeys.');
      const o = (await api('/api/operator/passkeys/register/options', {})).publicKey;
      const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: b64u.dec(o.challenge), user: { ...o.user, id: b64u.dec(o.user.id) }, excludeCredentials: o.excludeCredentials.map((c) => ({ ...c, id: b64u.dec(c.id) })) } });
      await api('/api/operator/passkeys/register', { name: d.name, code: d.code, credential: { id: cred.id, response: { clientDataJSON: b64u.enc(cred.response.clientDataJSON), attestationObject: b64u.enc(cred.response.attestationObject) } } });
      f.reset(); msg('Passkey added.', 'success'); loadPasskeys();
    });
    const loadSessions = async () => { const r = await api('/api/operator/me/sessions'); $('#session-list').replaceChildren(...r.sessions.map((s) => li(`${s.current ? 'This session' : 'Session ' + s.id} — started ${when(s.created_at)}, ends ${when(s.expires_at)}`))); };
    loadSessions().catch(() => { $('#session-list').replaceChildren(li('Sign in with your individual account to see sessions.')); });
    $('#revoke-other-sessions').addEventListener('click', async () => { try { const r = await api('/api/operator/me/sessions/revoke-others', {}); msg(`Signed out ${r.ended} other session(s).`, 'success'); loadSessions(); } catch (e) { msg(e.message, 'error'); } });
    const loadInvites = async () => { const r = await api('/api/operator/staff/invitations'); $('#staff-invite-list').replaceChildren(...r.invitations.map((i) => { const state = i.accepted_at ? 'enrolled' : i.revoked_at ? 'revoked' : new Date(i.expires_at) < new Date() ? 'expired' : 'open'; const el = li(`${i.name} (${i.email}), ${i.role} — ${state}`); if (state === 'open') { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost-button'; b.textContent = 'Revoke'; b.addEventListener('click', async () => { try { await api(`/api/operator/staff/invitations/${encodeURIComponent(i.id)}/revoke`, {}); loadInvites(); } catch (e) { msg(e.message, 'error'); } }); el.append(' ', b); } return el; })); };
    loadInvites().catch(() => { $('#staff-invitations').hidden = true; });
    form('#staff-invite-form', async (d, f) => {
      const r = await api('/api/operator/staff/invitations', { name: d.name, email: d.email, role: d.role, grants: String(d.grants || '').split(/\s+/).filter(Boolean) });
      const p = $('#staff-invite-link'); p.textContent = r.invite_url + ' — ' + r.note; p.hidden = false; f.reset(); loadInvites();
    });
  }


  // CENTRAL-305 Founder controls: settle held reservations and grant/withdraw commercial approval. Nothing is sent until the Founder
  // chooses an outcome, writes the evidence and ticks the confirmation; the server independently enforces Founder-only access.
  const RESTRICTED = [['voice', 'OPRUN-funded voice']];
  function openDialog(dlg, formSel, setup, send, done) {
    const f = $(formSel), status = dlg.querySelector('.central-message'), submit = f.querySelector('button[type=submit]'), text = f.querySelector('textarea');
    f.reset(); status.textContent = ''; status.dataset.tone = ''; setup(f);
    const valid = () => { const out = f.querySelector('input[name=outcome]') ? f.querySelector('input[name=outcome]:checked') : true; submit.disabled = !(out && text.value.trim().length >= 10 && f.confirm.checked); };
    f.oninput = f.onchange = valid; valid();
    f.onsubmit = async (e) => {
      e.preventDefault(); if (submit.disabled) return; submit.disabled = true; status.textContent = 'Working…'; status.dataset.tone = '';
      try { await send(Object.fromEntries(new FormData(f))); dlg.close(); await done(); }
      catch (err) { status.textContent = err.status === 403 ? 'Refused: only the Founder, signed in individually, can do this. Nothing was changed.' : (err.message || 'The request could not be completed. Nothing was changed.'); status.dataset.tone = 'error'; valid(); }
    };
    dlg.querySelector('[data-close]').onclick = () => dlg.close();
    dlg.showModal();
  }
  function founderControls(r, reload) {
    const tb = $('#ai-held tbody'); tb.replaceChildren();
    const held = r.pending_reconciliation || [];
    if (!held.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 6; td.textContent = 'No held reservations. Nothing needs settling.'; tr.append(td); tb.append(tr); }
    for (const h of held) {
      const tr = document.createElement('tr'); for (const v of [when(h.created_at), h.operation, h.provider, h.hold_reason, h.provider_request_id]) cell(tr, v);
      const td = document.createElement('td'), b = document.createElement('button'); b.type = 'button'; b.className = 'portal-button'; b.textContent = 'Settle…'; b.setAttribute('aria-label', `Settle held ${h.operation} reservation from ${when(h.created_at)}`);
      b.onclick = () => openDialog($('#held-dialog'), '#held-form', () => { $('#held-dialog-summary').textContent = `${h.operation} via ${h.provider || 'unnamed provider'}, held ${when(h.created_at)}${h.hold_reason ? ': ' + h.hold_reason : ''}.`; },
        (d) => api('/api/operator/ai-usage/reconcile/' + encodeURIComponent(h.id), { outcome: d.outcome, provider_evidence: d.evidence.trim() }),
        async () => { msg('Reservation settled and recorded in the audit history.', 'ok'); await reload(); });
      td.append(b); tr.append(td); tb.append(tr);
    }
    const ul = $('#ai-approvals'); ul.replaceChildren();
    for (const [op, label] of RESTRICTED) {
      const a = (r.commercial_approvals || []).find((x) => x.operation === op), rate = (r.rates || []).some((x) => x.operation === op && x.status === 'active');
      const li2 = document.createElement('li'), t = document.createElement('p'), b = document.createElement('button'); b.type = 'button'; b.className = 'portal-button';
      t.textContent = `${label}: ${a ? `approved by ${a.approved_by} on ${when(a.approved_at)}. Basis: ${a.note || '—'}` : 'not approved (off)'}. Verified active rate: ${rate ? 'yes' : 'no'}.`;
      const approving = !a; b.textContent = approving ? 'Approve…' : 'Withdraw…'; b.disabled = approving && !rate; if (b.disabled) t.textContent += ' An approval needs an active verified rate first.';
      b.setAttribute('aria-label', `${approving ? 'Approve' : 'Withdraw approval for'} ${label}`);
      b.onclick = () => openDialog($('#approval-dialog'), '#approval-form', () => {
        $('#approval-dialog-title').textContent = approving ? `Approve ${label}` : `Withdraw approval for ${label}`;
        $('#approval-dialog-summary').textContent = approving ? 'This allows OPRUN to spend provider money on this service at the active verified rate.' : 'This switches the service off at once. Nothing already settled is changed.';
        $('#approval-note-label').textContent = approving ? 'Written basis for the approval' : 'Written reason for withdrawing';
        $('#approval-confirm-text').textContent = approving ? 'I am the Founder and I approve OPRUN spending on this service.' : 'I confirm this service should be switched off.';
        $('#approval-form button[type=submit]').textContent = approving ? 'Approve' : 'Withdraw';
      }, (d) => api('/api/operator/ai-usage/commercial-approval/' + op, { approved: approving, note: d.note.trim() }, 'PUT'),
      async () => { msg(approving ? 'Approval recorded.' : 'Approval withdrawn.', 'ok'); await reload(); });
      li2.append(t, b); ul.append(li2);
    }
  }

  async function usage() {
    try {
      const r = await api('/api/operator/ai-usage');
      const m = r.margin || {}; $('#ai-margin').textContent = `Status: ${m.status || 'unverified'}. Minimum operating margin: ${Number.isFinite(m.minimum_operating_margin) ? Math.round(m.minimum_operating_margin * 100) + '%' : 'Not recorded'}. ${m.reason || ''} ${r.cost_basis || ''}`;
      const paid = (f) => f === 'subscriber' ? 'Subscriber' : f === 'oprun' ? 'OPRUN' : 'Unknown funding';
      const costLabel = (r) => {
        if (r.funding === 'subscriber') return 'Subscriber-funded';
        if (r.funding && r.funding !== 'oprun') return 'Unknown funding';
        if (!Number.isFinite(r.cost_microcents)) return r.calls > 0 && r.calls === r.failed ? 'Released' : 'Unverified';
        const amount = 'A$' + (r.cost_microcents / 1e8).toFixed(2);
        if (!Number.isInteger(r.unknown_cost_calls)) return amount + ' (coverage unknown)';
        return r.unknown_cost_calls > 0
          ? amount + ' (partial; ' + r.unknown_cost_calls + ' unknown)'
          : amount + ' (estimated)';
      };
      fill('#ai-operations', r.by_operation || [], (o) => [o.operation, paid(o.funding), o.calls, o.failed, o.counted_units, costLabel(o)]);
      fill('#ai-organisations', r.by_organisation || [], (o) => [o.business || o.organisation_id, o.week_units, o.month_units]);
      fill('#ai-budgets', r.budgets || [], (b) => [`${b.scope} ${b.scope_id}`, b.operation, b.weekly_units, b.monthly_units, b.status]);
      const dash = (v) => (v == null ? '—' : v);
      const biz = Object.fromEntries((r.by_organisation || []).map((o) => [o.organisation_id, o.business || o.organisation_id]));
      fill('#ai-remaining', r.remaining || [], (o) => [biz[o.organisation_id] || o.organisation_id, dash(o.month_used), dash(o.month_limit), dash(o.month_remaining)]);
      fill('#ai-members', r.by_member || [], (m) => [m.name || 'Former member', m.business || m.organisation_id, m.week_units, m.month_units, costLabel(m)]);
      fill('#ai-rates', r.rates || [], (x) => [x.operation, x.provider, (x.microcents_per_unit / 1e6).toFixed(4) + ' cents per ' + x.unit, x.status, x.source]);
      fill('#ai-actors', r.by_actor || [], (a) => [a.actor_kind, a.source, a.calls, a.units]);
      $('#ai-anomalies').replaceChildren(...((r.anomalies || []).length ? r.anomalies.map((a) => li(a.kind === 'weekly_spike' ? `${a.organisation_id}: ${a.week_units} this week against a recent average of ${a.prior_weekly_average}` : `${a.organisation_id}: ${a.failed} of ${a.calls} calls failed this week`)) : [li('No anomalies this week.')]));
      founderControls(r, usage);
      $('#ai-failure-summary').textContent = `${r.released_failures} released this month; ${r.open_reservations} still open.`;
      $('#ai-failures').replaceChildren(...((r.recent_failures || []).length ? r.recent_failures.map((f) => li(`${when(f.created_at)} — ${f.business || 'OPRUN'} — ${f.operation} — ${f.source}${f.error ? ': ' + f.error : ''}`)) : [li('No failed reservations.')]));
    } catch (e) { msg(e.status === 401 || e.status === 403 ? 'Sign in to OPRUN CENTRAL with billing access to see usage.' : e.message, 'error'); }
  }

  function invite() {
    const token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
    history.replaceState(null, '', location.pathname);
    if (!token) { msg('This invitation link is incomplete. Ask the Founder for a new one.', 'error'); $('#invite-accept-form').hidden = true; return; }
    form('#invite-accept-form', async (d, f) => {
      const r = await api('/api/operator/staff/invitations/accept', { token, password: d.password });
      const q = $('#invite-qr'); q.innerHTML = r.qr_svg || ''; const p = document.createElement('p'); p.className = 'central-note'; p.textContent = 'Or enter this key: ' + r.secret; q.append(p); q.hidden = false; f.hidden = true; $('#invite-confirm-form').hidden = false; msg(r.note);
    });
    form('#invite-confirm-form', async (d, f) => {
      const r = await api('/api/operator/staff/invitations/confirm', { token, code: d.code });
      const c = $('#invite-codes'); c.textContent = r.recovery_codes.join('\n'); c.hidden = false; f.hidden = true; $('#invite-qr').hidden = true; $('#invite-done').hidden = false; msg(r.note, 'success');
    });
  }

  if (page === 'security') security(); else if (page === 'ai-usage') usage(); else if (page === 'staff-invite') invite();
})();

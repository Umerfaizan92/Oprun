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
      if (f.individual_founder?.status === 'active') s.textContent = `Enrolled: ${f.individual_founder.name} (${f.individual_founder.email}). Recovery codes left: ${f.recovery_codes_remaining}. Shared-key sign-in for people: ${f.shared_key_human_login || 'enabled'}.`;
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

  async function usage() {
    try {
      const r = await api('/api/operator/ai-usage');
      const m = r.margin || {}; $('#ai-margin').textContent = `Status: ${m.status || 'unverified'}. Minimum operating margin: ${Math.round((m.minimum_operating_margin || 0.9) * 100)}%. ${m.reason || ''} ${r.cost_basis || ''}`;
      const paid = (f) => (f === 'subscriber' ? 'Subscriber' : 'OPRUN');
      fill('#ai-operations', r.by_operation || [], (o) => [o.operation, paid(o.funding), o.calls, o.failed, o.counted_units, o.cost_microcents ? 'A$' + (o.cost_microcents / 1e8).toFixed(2) : 'Unverified']);
      fill('#ai-organisations', r.by_organisation || [], (o) => [o.business || o.organisation_id, o.week_units, o.month_units]);
      fill('#ai-budgets', r.budgets || [], (b) => [`${b.scope} ${b.scope_id}`, b.operation, b.weekly_units, b.monthly_units, b.status]);
      const money = (m) => (m ? 'A$' + (m / 1e8).toFixed(2) : '—'), dash = (v) => (v == null ? '—' : v);
      const biz = Object.fromEntries((r.by_organisation || []).map((o) => [o.organisation_id, o.business || o.organisation_id]));
      fill('#ai-remaining', r.remaining || [], (o) => [biz[o.organisation_id] || o.organisation_id, dash(o.month_used), dash(o.month_limit), dash(o.month_remaining)]);
      fill('#ai-members', r.by_member || [], (m) => [m.name || 'Former member', m.business || m.organisation_id, m.week_units, m.month_units, money(m.cost_microcents)]);
      fill('#ai-rates', r.rates || [], (x) => [x.operation, x.provider, (x.microcents_per_unit / 1e6).toFixed(4) + ' cents per ' + x.unit, x.status, x.source]);
      fill('#ai-actors', r.by_actor || [], (a) => [a.actor_kind, a.source, a.calls, a.units]);
      $('#ai-anomalies').replaceChildren(...((r.anomalies || []).length ? r.anomalies.map((a) => li(a.kind === 'weekly_spike' ? `${a.organisation_id}: ${a.week_units} this week against a recent average of ${a.prior_weekly_average}` : `${a.organisation_id}: ${a.failed} of ${a.calls} calls failed this week`)) : [li('No anomalies this week.')]));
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

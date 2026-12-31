import { applicationIsolation, isolationBlocked } from '../application-isolation.js';
// Calls route by the tenant's inbound number. STRICT permits ordinary transfer
// and a non-recording fallback while reviewed caller-language consent is unavailable.
import crypto from 'node:crypto';
import { summarise } from './ai.js';

const iso = () => new Date().toISOString();
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// "Mon-Fri 8:00-17:00, Sat 9-12" → is the business open now in its time zone? Unknown formats count as open.
export function openNow(hoursText, timezone = 'Australia/Perth', at = Date.now()) {
  const text = String(hoursText || '').toLowerCase();
  if (!text.trim() || /24\s*\/\s*7|24 hours|always/.test(text)) return { open: true, parsed: Boolean(text.trim()) };
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  const day = DAYS.indexOf(parts.weekday.slice(0, 3).toLowerCase()), mins = Number(parts.hour) * 60 + Number(parts.minute);
  const rules = [...text.matchAll(/(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*(?:(?:-|–|to)\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*)?\s*:?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/g)];
  if (!rules.length) return { open: true, parsed: false };
  const toMin = (h, m, ap, isEnd) => { let x = Number(h) % 24; if (ap === 'pm' && x < 12) x += 12; if (ap === 'am' && x === 12) x = 0; if (!ap && isEnd && x < 8) x += 12; return x * 60 + Number(m || 0); };
  for (const r of rules) {
    const a = DAYS.indexOf(r[1]), b = r[2] ? DAYS.indexOf(r[2]) : a;
    const inDays = a <= b ? day >= a && day <= b : day >= a || day <= b;
    if (inDays && mins >= toMin(r[3], r[4], r[5], false) && mins < toMin(r[6], r[7], r[8], true)) return { open: true, parsed: true };
  }
  return { open: false, parsed: true };
}

export function createVoice({ db, env, fetchImpl = globalThis.fetch, recordInbound, notify = () => {}, orgForNumber, profileFor, onCallEnded = () => {}, repairOutbound = async () => false, credentialsFor = () => null, subscriberOwned = org => Boolean(credentialsFor(org)), log = console }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voice_calls (call_control_id TEXT PRIMARY KEY, call_session_id TEXT, organisation_id TEXT, scope TEXT NOT NULL, from_number TEXT, to_number TEXT, stage TEXT NOT NULL, route TEXT, transcript TEXT NOT NULL DEFAULT '', recording_url TEXT, voicemail INTEGER NOT NULL DEFAULT 0, transferred_to_human INTEGER NOT NULL DEFAULT 0, failures_json TEXT NOT NULL DEFAULT '[]', started_at TEXT NOT NULL, answered_at TEXT, ended_at TEXT, hangup_cause TEXT, duration_seconds INTEGER, inbox_message_id TEXT, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS voice_calls_org ON voice_calls(organisation_id, started_at);
    CREATE TABLE IF NOT EXISTS voice_events (event_id TEXT PRIMARY KEY, received_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS voice_consent_refusals (
      call_control_id TEXT PRIMARY KEY, organisation_id TEXT, account TEXT NOT NULL,
      policy TEXT NOT NULL CHECK(policy='OD-CONSENT-01'), reason TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS voice_settings (owner_key TEXT PRIMARY KEY, mode TEXT NOT NULL DEFAULT 'assistant', transfer_number TEXT, recording_notice INTEGER NOT NULL DEFAULT 1, voicemail_greeting TEXT, transfer_when TEXT NOT NULL DEFAULT 'on_request', updated_by TEXT, updated_at TEXT);
  `);
  // D-R12: a call that arrived on a business's own Telnyx account (account='tenant') is controlled only with that
  // business's key and assistant. It never falls back to Oprun's platform key.
  if (!new Set(db.prepare('PRAGMA table_info(voice_calls)').all().map((c) => c.name)).has('account')) db.exec("ALTER TABLE voice_calls ADD COLUMN account TEXT NOT NULL DEFAULT 'platform'");
  const base = () => String(env.TELNYX_API_BASE_URL || 'https://api.telnyx.com/v2').replace(/\/$/, '');
  function apiKeyFor(path) {
    const m = String(path).match(/^\/calls\/([^/]+)\//);
    const c = m ? db.prepare('SELECT organisation_id,account FROM voice_calls WHERE call_control_id=?').get(decodeURIComponent(m[1])) : null;
    if (m && !c) throw new Error('Unknown call account.');
    if (c?.account !== 'tenant') {
      if (c?.organisation_id && subscriberOwned(c.organisation_id)) throw new Error('Subscriber credentials required.');
      return env.TELNYX_API_KEY;
    }
    const k = credentialsFor(c.organisation_id)?.api_key;
    if (!k) throw Object.assign(new Error('This business\'s Telnyx account is not connected.'), { permanent: true });
    return k;
  }
  const cmdId = (callId, action) => crypto.createHash('sha256').update(`${callId}:${action}`).digest('hex').slice(0, 32);
  async function telnyx(path, body, { retries = 1 } = {}) {
    if (applicationIsolation()) throw isolationBlocked();
    const apiKey = apiKeyFor(path);
    if (!apiKey) throw Object.assign(new Error('TELNYX_API_KEY is not configured.'), { permanent: true });
    for (let attempt = 0; ; attempt++) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
      try {
        const r = await fetchImpl(base() + path, { method: 'POST', signal: ctl.signal, headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body || {}) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) return j;
        const err = Object.assign(new Error(j?.errors?.[0]?.detail || `Telnyx answered ${r.status}`), { status: r.status });
        if (r.status < 500 || attempt >= retries) throw err;
      } catch (e) { if (e.status && e.status < 500) throw e; if (attempt >= retries) throw e; }
      finally { clearTimeout(t); }
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  const call = (id) => db.prepare('SELECT * FROM voice_calls WHERE call_control_id=?').get(id);
  const update = (id, fields) => { const k = Object.keys(fields); db.prepare(`UPDATE voice_calls SET ${k.map((x) => `${x}=@${x}`).join(',')},updated_at=@u WHERE call_control_id=@id`).run({ ...fields, u: iso(), id }); };
  const fail = (id, step, e) => { const c = call(id); if (!c) return; const f = JSON.parse(c.failures_json); f.push({ step, error: String(e.message || e).slice(0, 200), at: iso() }); update(id, { failures_json: JSON.stringify(f.slice(-20)) }); log.warn('[VOICE]', step, e.message); };
  const settings = (ownerKey) => db.prepare('SELECT * FROM voice_settings WHERE owner_key=?').get(ownerKey) || { mode: 'assistant', recording_notice: 1, voicemail_greeting: null, transfer_when: 'on_request' };
  const ownerKey = (c) => c.organisation_id || 'platform';

  async function apologise(id) {
    update(id, { stage: 'apology' });
    try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/speak`, { payload: 'Sorry, we cannot take your call right now. Please try again later or contact us through our website.', voice: env.TELNYX_TTS_VOICE || 'Telnyx.KokoroTTS.af_heart', language: 'en', command_id: cmdId(id, 'apology'), client_state: state({ stage: 'apology' }) }); }
    catch (e) { fail(id, 'apology', e); try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/hangup`, { command_id: cmdId(id, 'hangup-after-failure') }); } catch (e2) { fail(id, 'hangup', e2); } }
  }
  async function transfer(id, by = 'fallback') {
    if (applicationIsolation()) throw isolationBlocked();
    const c = call(id), p = profileFor(c?.organisation_id);
    const to = (c && settings(ownerKey(c)).transfer_number) || p?.transfer_destination;
    if (!c || !to) return false;
    const open = openNow(p?.hours, p?.timezone);
    if (!open.open && by !== 'staff') return false;
    update(id, { stage: 'transferring', route: 'transfer' });
    try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/transfer`, { to, from: c.to_number, timeout_secs: 25, command_id: cmdId(id, 'transfer-' + by), client_state: state({ stage: 'transferring' }) }); update(id, { transferred_to_human: 1 }); return true; }
    catch (e) { fail(id, 'transfer', e); return false; }
  }
  const state = (o) => Buffer.from(JSON.stringify({ v: 'sp-voice', ...o })).toString('base64');
  const readState = (s) => { try { const o = JSON.parse(Buffer.from(String(s || ''), 'base64').toString()); return o?.v === 'sp-voice' ? o : null; } catch { return null; } };

  // R-12 (T-132): warm transfer. Team numbers stay on the server: they are stored only on the transfer leg's row.
  const legMeta = (leg) => { try { return JSON.parse(leg?.summary_json || '{}'); } catch { return {}; } };
  function setTransfer(parentId, t) {
    const c = call(parentId); if (!c) return;
    let sj = {}; try { sj = JSON.parse(c.summary_json || '{}'); } catch { sj = {}; }
    db.prepare('UPDATE voice_calls SET summary_json=?,updated_at=? WHERE call_control_id=?').run(JSON.stringify({ ...sj, transfer: { ...(sj.transfer || {}), ...t, at: iso() } }), iso(), parentId);
  }
  async function hangupLeg(id) { try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/hangup`, { command_id: cmdId(id, 'hangup-leg') }); } catch (e) { fail(id, 'hangup', e); } }
  async function dialTarget(parentId, targets, index, whisper) {
    const parent = call(parentId);
    if (!parent || parent.ended_at) return setTransfer(parentId, { status: 'failed', reason: 'caller left' });
    if (index >= targets.length) return setTransfer(parentId, { status: 'failed', reason: 'nobody answered' });
    setTransfer(parentId, { status: 'ringing', attempt: index + 1, of: targets.length });
    try {
      const r = await fetchImpl(base() + '/calls', { method: 'POST', headers: { authorization: `Bearer ${env.TELNYX_API_KEY}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ connection_id: env.TELNYX_CONNECTION_ID, to: targets[index], from: parent.to_number, timeout_secs: 25, client_state: state({ stage: 'rx_whisper', parent: parentId }) }) });
      const j = await r.json().catch(() => ({})), id = j?.data?.call_control_id;
      if (!r.ok || !id) throw new Error(j?.errors?.[0]?.detail || 'Telnyx did not start the call.');
      db.prepare("INSERT OR IGNORE INTO voice_calls(call_control_id,call_session_id,organisation_id,scope,from_number,to_number,stage,route,account,started_at,updated_at,summary_json) VALUES (?,?,?,?,?,?,'rx_whisper','transfer_leg',?,?,?,?)")
        .run(id, j.data.call_session_id || null, parent.organisation_id, 'transfer_leg', parent.to_number, targets[index], parent.account || 'platform', iso(), iso(), JSON.stringify({ parent: parentId, targets, index, whisper }));
    } catch (e) { fail(parentId, 'transfer_dial', e); return dialTarget(parentId, targets, index + 1, whisper); }
  }
  async function advanceTransfer(legId) {
    const leg = call(legId), meta = legMeta(leg);
    if (!meta.parent || meta.advanced) return;
    db.prepare('UPDATE voice_calls SET summary_json=? WHERE call_control_id=?').run(JSON.stringify({ ...meta, advanced: true }), legId);
    const parent = call(meta.parent); let pt = {}; try { pt = JSON.parse(parent?.summary_json || '{}').transfer || {}; } catch { pt = {}; }
    if (pt.status === 'connected') return;
    await dialTarget(meta.parent, meta.targets || [], (meta.index || 0) + 1, meta.whisper);
  }
  // Starts the transfer and returns at once; the worker asks for the status while it keeps the caller company.
  function warmTransfer(parentId, { targets = [], whisper = '' } = {}) {
    if (applicationIsolation()) throw isolationBlocked();
    const c = call(parentId);
    if (!c || c.ended_at) return { ok: false, reason: 'call ended' };
    if (c.account === 'tenant' || !env.TELNYX_CONNECTION_ID || !env.TELNYX_API_KEY) return { ok: false, reason: 'transfer not available on this line' };
    if (!targets.length) return { ok: false, reason: 'no transfer targets' };
    void dialTarget(parentId, targets, 0, String(whisper).slice(0, 300));
    return { ok: true };
  }
  const transferStatus = (parentId) => { try { return JSON.parse(call(parentId)?.summary_json || '{}').transfer || { status: 'none' }; } catch { return { status: 'none' }; } };

  const refuseCapture = db.prepare(`INSERT INTO voice_consent_refusals
    VALUES (?,?,?,'OD-CONSENT-01','reviewed_selected_language_consent_unavailable',?)
    ON CONFLICT(call_control_id) DO NOTHING`);
  async function continueWithoutCapture(id) {
    const c = call(id);
    if (!c || c.ended_at) return;
    refuseCapture.run(id, c.organisation_id, c.account, iso());
    if (settings(ownerKey(c)).mode === 'voicemail' || !(await transfer(id, 'fallback'))) await apologise(id);
  }

  async function onAnswered(id) {
    if (call(id)?.stage !== 'ringing') return;
    update(id, { stage: 'answered', answered_at: iso() });
    await continueWithoutCapture(id);
  }

  async function onHangup(id, payload) {
    const c = call(id); if (!c || c.stage === 'ended') return;
    // An outgoing click-to-call is not a missed incoming call: record its end only.
    if (String(c.stage).startsWith('c2c')) { update(id, { stage: 'ended', ended_at: iso(), hangup_cause: payload.hangup_cause || null }); return; }
    if (String(c.stage).startsWith('rx_')) { const was = c.stage; update(id, { stage: 'ended', ended_at: iso(), hangup_cause: payload.hangup_cause || null }); if (was !== 'rx_bridged') await advanceTransfer(id); return; }
    const start = Date.parse(payload.start_time || c.answered_at || c.started_at), end = Date.parse(payload.end_time || iso());
    const duration = Number.isFinite(start) && Number.isFinite(end) && end >= start ? Math.round((end - start) / 1000) : null;
    update(id, { stage: 'ended', ended_at: iso(), hangup_cause: payload.hangup_cause || null, duration_seconds: duration });
    const fresh = call(id);
    const missed = !fresh.answered_at || (!fresh.transcript.trim() && !fresh.voicemail && (duration ?? 0) < 8);
    const kind = fresh.voicemail ? 'Voicemail' : missed ? 'Missed call' : fresh.transferred_to_human ? 'Call (transferred to a person)' : 'Call';
    const body = [kind + (duration ? ` · ${duration} s` : ''), fresh.transcript.trim() ? `Transcript:\n${fresh.transcript.trim()}` : ''].filter(Boolean).join('\n');
    if (fresh.organisation_id && fresh.from_number) {
      try {
        const r = recordInbound(db, { organisation_id: fresh.organisation_id, channel: 'voice', contact_address: fresh.from_number, kind: 'call_log', body, summary: fresh.transcript.trim() ? summarise(fresh.transcript.replace(/^\w+:\s*/gm, '')).summary : kind, provider: 'telnyx', external_message_id: fresh.call_session_id || id, duration_seconds: duration });
        update(id, { inbox_message_id: r?.id || null });
        if (fresh.voicemail || missed) notify(fresh.organisation_id, { kind: fresh.voicemail ? 'voicemail' : 'missed_call', title: fresh.voicemail ? 'New voicemail' : 'Missed call', body: `From ${fresh.from_number}`, link: '#communications/inbox', urgent: Boolean(fresh.voicemail) });
      } catch (e) { fail(id, 'inbox', e); }
    }
    onCallEnded(call(id));
  }

  // One Telnyx webhook event. Returns what was done (used by tests and logs).
  // tenantOrg is set only by the business's own signed webhook address; its events can touch only that business's calls.
  async function handle(event, { tenantOrg = null } = {}) {
    if (applicationIsolation()) throw isolationBlocked();
    const type = event?.event_type, p = event?.payload || {}, id = p.call_control_id;
    if (!type || !id) return { ignored: 'not a call event' };
    const existing = call(id);
    if (existing && (tenantOrg ? existing.account !== 'tenant' || existing.organisation_id !== tenantOrg : existing.account !== 'platform'))
      return { ignored: 'call belongs to another account' };
    if (existing && type === 'call.initiated') return { ignored: 'duplicate call' };
    if (!existing && type !== 'call.initiated') return { ignored: 'unknown call' };
    if (event.id) {
      const key = tenantOrg ? JSON.stringify([tenantOrg, event.id]) : String(event.id);
      if (!db.prepare('INSERT OR IGNORE INTO voice_events(event_id,received_at) VALUES (?,?)').run(key, iso()).changes)
        return { ignored: 'duplicate event' };
    }
    if (type === 'call.initiated') {
      if (p.direction && p.direction !== 'incoming') return { ignored: 'outbound call' };
      const to = typeof p.to === 'string' ? p.to : p.to?.phone_number, from = typeof p.from === 'string' ? p.from : p.from?.phone_number;
      const matched = orgForNumber(to);
      // On a business's own account the number must route to that same business; anything else is rejected.
      const org = tenantOrg ? (matched === tenantOrg ? matched : null) : matched;
      if (!tenantOrg && org && subscriberOwned(org)) return { ignored: 'subscriber webhook required' };
      const platform = !tenantOrg && !org && to && env.TELNYX_PHONE_NUMBER && to.replace(/\D/g, '') === String(env.TELNYX_PHONE_NUMBER).replace(/\D/g, '');
      db.prepare('INSERT OR IGNORE INTO voice_calls(call_control_id,call_session_id,organisation_id,scope,from_number,to_number,stage,account,started_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, p.call_session_id || null, org || (tenantOrg || null), org ? 'business' : platform ? 'platform' : 'unknown', from || null, to || null, 'ringing', tenantOrg ? 'tenant' : 'platform', iso(), iso());
      if (!org && !platform) { try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/reject`, { cause: 'CALL_REJECTED', command_id: cmdId(id, 'reject') }); } catch (e) { fail(id, 'reject', e); } update(id, { stage: 'ended', route: 'rejected' }); return { rejected: true }; }
      try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/answer`, { command_id: cmdId(id, 'answer'), client_state: state({ stage: 'answer' }) }, { retries: 2 }); return { answered: true, organisation_id: org || null }; }
      catch (e) { fail(id, 'answer', e); return { answered: false }; }
    }
    if (!call(id)) return { ignored: 'unknown call' };
    const cs = readState(p.client_state);
    // T-180 click to call: the member answered on their own mobile; connect them to the number they dialled.
    if (type === 'call.answered' && cs?.stage === 'c2c') {
      const c = call(id);
      if (c.stage !== 'c2c' || c.route !== 'outgoing' || c.from_number !== cs.to) return { ignored: 'invalid call destination' };
      update(id, { stage: 'c2c_connecting', answered_at: iso() });
      try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/transfer`, { to: cs.to, from: c.to_number, timeout_secs: 30, command_id: cmdId(id, 'c2c') }); } catch (e) { fail(id, 'c2c', e); }
      return { stage: 'c2c_connecting' };
    }
    if (cs?.stage === 'rx_whisper' && call(id).route !== 'transfer_leg') return { ignored: 'invalid transfer leg' };
    // R-12: the team member's phone leg of a warm transfer.
    if (cs?.stage === 'rx_whisper' && type === 'call.answered') {
      const leg = call(id), meta = legMeta(leg); update(id, { stage: 'rx_whisper', answered_at: iso() });
      try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/gather_using_speak`, { payload: meta.whisper, voice: env.TELNYX_TTS_VOICE || 'Telnyx.KokoroTTS.af_heart', language: 'en', valid_digits: '1', minimum_digits: 1, maximum_digits: 1, timeout_millis: 8000, command_id: cmdId(id, 'whisper'), client_state: state({ stage: 'rx_whisper', parent: meta.parent }) }); }
      catch (e) { fail(id, 'whisper', e); await hangupLeg(id); }
      return { whisper: true };
    }
    if (cs?.stage === 'rx_whisper' && type === 'call.gather.ended') {
      const leg = call(id), meta = legMeta(leg);
      if (String(p.digits || '') !== '1') { await hangupLeg(id); return { declined: true }; }
      const parent = call(meta.parent);
      if (!parent || parent.ended_at) { await hangupLeg(id); setTransfer(meta.parent, { status: 'failed', reason: 'caller left' }); return { caller_gone: true }; }
      try {
        if (['streaming', 'streaming_live'].includes(parent.stage)) await telnyx(`/calls/${encodeURIComponent(parent.call_control_id)}/actions/streaming_stop`, { command_id: cmdId(parent.call_control_id, 'stream-stop-transfer') }).catch((e) => fail(parent.call_control_id, 'streaming_stop', e));
        await telnyx(`/calls/${encodeURIComponent(parent.call_control_id)}/actions/bridge`, { call_control_id: id, command_id: cmdId(parent.call_control_id, 'bridge-' + id) });
        update(id, { stage: 'rx_bridged' }); update(parent.call_control_id, { stage: 'transferring', route: 'warm_transfer', transferred_to_human: 1 });
        setTransfer(parent.call_control_id, { status: 'connected' });
        return { bridged: true };
      } catch (e) { fail(parent.call_control_id, 'bridge', e); await hangupLeg(id); return { bridged: false }; }
    }
    if (type === 'call.answered') { await onAnswered(id); return { stage: call(id).stage }; }
    // Provider media events never confer consent. A stale voicemail greeting is
    // allowed to finish, but it cannot start recording under STRICT.
    if (type === 'call.speak.ended' && cs?.stage === 'voicemail_greeting' && call(id)?.stage === 'voicemail_greeting') {
      await continueWithoutCapture(id);
      return { recording: false };
    }
    if (['call.transcription', 'call.recording.saved', 'call.ai_gather.ended', 'call.conversation.ended'].includes(type)) {
      return { ignored: 'reviewed selected-language consent unavailable' };
    }
    if (type === 'call.speak.ended' && cs?.stage === 'apology') { try { await telnyx(`/calls/${encodeURIComponent(id)}/actions/hangup`, { command_id: cmdId(id, 'hangup-apology') }); } catch (e) { fail(id, 'hangup', e); } return { hungup: true }; }
    if (['streaming.stopped', 'streaming.failed', 'call.streaming.stopped', 'call.streaming.failed'].includes(type)
        && ['streaming', 'streaming_live'].includes(call(id)?.stage)) {
      await continueWithoutCapture(id);
      return { stage: call(id).stage };
    }
    if (type === 'call.hangup') { await onHangup(id, p); return { ended: true }; }
    return { ignored: type };
  }

  // T-180: ring the member's own mobile from the business number; when answered, connect to the number dialled.
  function businessNumber(org) { return credentialsFor(org)?.number || null; }
  async function clickToCall(org, { staff, customer }) {
    if (applicationIsolation()) throw isolationBlocked();
    const cr = credentialsFor(org);
    if (!cr?.api_key || !cr.application_id || !cr.number) throw Object.assign(new Error('Connect your business number in AI Receptionist first, or use "Call from this phone".'), { status: 409 });
    const dial = async () => { const r = await fetchImpl(base() + '/calls', { method: 'POST', headers: { authorization: `Bearer ${cr.api_key}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ connection_id: cr.application_id, to: staff, from: cr.number, timeout_secs: 30, client_state: state({ stage: 'c2c', to: customer }) }) }); return { r, j: await r.json().catch(() => ({})) }; };
    let { r, j } = await dial();
    // T-187: "Connection has no Outbound Profile assigned" (D38): attach one in the business's own account, then try once more.
    if (!r.ok && /D38|outbound profile/i.test(JSON.stringify(j?.errors || ''))) {
      let fixed = false; try { fixed = await repairOutbound(org); } catch (e) { throw Object.assign(new Error(`Outgoing calls are not enabled on your Telnyx number and Oprun could not enable them: ${e.message}`), { status: 502 }); }
      if (fixed) ({ r, j } = await dial());
    }
    const id = j?.data?.call_control_id;
    if (!r.ok || !id) throw Object.assign(new Error(j?.errors?.[0]?.detail ? `Telnyx refused the call: ${j.errors[0].detail}` : 'Telnyx did not start the call.'), { status: 502 });
    db.prepare('INSERT OR IGNORE INTO voice_calls(call_control_id,call_session_id,organisation_id,scope,from_number,to_number,stage,route,account,started_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id, j.data.call_session_id || null, org, 'business', customer, cr.number, 'c2c', 'outgoing', 'tenant', iso(), iso());
    return { call_id: id };
  }

  // AUD-07: expose recognised review metadata without leaking internal summaries.
  function calls(org, limit = 50) {
    const hasSummary = db.prepare('PRAGMA table_info(voice_calls)')
      .all().some(c => c.name === 'summary_json');

    const summaryColumn = hasSummary
      ? 'summary_json'
      : 'NULL AS summary_json';

    return db.prepare(`
      SELECT call_control_id, from_number, to_number,
        stage, route, voicemail, transferred_to_human,
        failures_json,
        started_at, answered_at, ended_at,
        duration_seconds, hangup_cause, ${summaryColumn}
      FROM voice_calls
      WHERE organisation_id IS ? AND scope = ? AND COALESCE(route,'') <> 'transfer_leg'
      ORDER BY started_at DESC
      LIMIT ?
    `).all(org, org === null ? 'platform' : 'business', limit).map(row => {
      const { summary_json, failures_json, ...call } = row;

      let summary = null;
      try {
        summary = JSON.parse(summary_json || 'null');
      } catch {
        // Historical malformed summaries must not break call history.
      }

      const reviewRequired =
        summary?.method === 'owner_review' &&
        summary?.review_required === true &&
        summary?.review_reason === 'ambiguous_speaker_attribution';

      return {
        ...call,
        failures: JSON.parse(failures_json),
        review_required: reviewRequired,
        review_reason: reviewRequired
          ? 'ambiguous_speaker_attribution'
          : null
      };
    });
  }

  return { handle, transfer, warmTransfer, transferStatus, settings, businessNumber, clickToCall, setSettings: (k, s, by) => db.prepare('INSERT INTO voice_settings(owner_key,mode,transfer_number,recording_notice,voicemail_greeting,transfer_when,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(owner_key) DO UPDATE SET mode=excluded.mode,transfer_number=COALESCE(excluded.transfer_number,voice_settings.transfer_number),recording_notice=excluded.recording_notice,voicemail_greeting=excluded.voicemail_greeting,transfer_when=excluded.transfer_when,updated_by=excluded.updated_by,updated_at=excluded.updated_at').run(k, s.mode, s.transfer_number || null, s.recording_notice ? 1 : 0, s.voicemail_greeting || null, s.transfer_when || 'on_request', by, iso()),
    publicSettings: (k) => { const s = settings(k); return { mode: s.mode, recording_notice: Boolean(s.recording_notice), voicemail_greeting: s.voicemail_greeting || '', transfer_when: s.transfer_when, transfer_number: s.transfer_number ? '••• ' + String(s.transfer_number).slice(-3) : null }; }, calls, call };
}

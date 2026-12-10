// CENTRAL-269/271: the outbound provider boundary.
import crypto from 'node:crypto';
//
// Every outbound provider call goes through fetch (there is no SMTP transport in this code), so one wrapper covers
// requests, queued jobs and background sweeps without changing each caller:
// 1. Accounting: email, SMS, WhatsApp and voice-call sends, and any other call made with an OPRUN platform key, are
//    recorded in the usage ledger. Funding follows the credential used: OPRUN keys mean OPRUN pays; a subscriber's own
//    connected provider never touches OPRUN allowances. OPRUN-funded spending that cannot be recorded is refused.
// 2. Synthetic recipients: a send addressed only to reserved test destinations (example.com/.net/.org, .test, .invalid,
//    .example; +1 NANP 555-0100..0199) is answered locally and clearly marked simulated. It never reaches a provider.
// 3. Test workspaces: while the current request or job belongs to a classified test workspace, nothing leaves the
//    server except simulated sends to synthetic recipients.
import { aiUsageContext, getAiMeter } from './ai-usage.js';
import { isSyntheticEmail, isSyntheticPhone } from './test-mode.js';
import { classifyWorkspace } from './workspace-class.js';
import { smsParts, MAX_SMS_PARTS } from './sms-parts.js';

const RULES = [
  { re: /^https:\/\/api\.resend\.com\/emails(\/batch)?\/?$/, operation: 'email', provider: 'resend' },
  { re: /^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/[^/]+\/messages\/send$/, operation: 'email', provider: 'gmail' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/messages\/?$/, operation: 'sms', provider: 'telnyx' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/verifications\/sms\/?$/, operation: 'sms', provider: 'telnyx-verify' },
  // CENTRAL-316: checking a texted code is its own rated service, so approving it never opens other Telnyx operations.
  { re: /^https:\/\/api\.telnyx\.com\/v2\/verifications\/by_phone_number\/(\+|%2B)?\d{6,15}\/actions\/verify\/?$/i, operation: 'sms', provider: 'telnyx-verify-check' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/verifications\/call\/?$/, operation: 'call', provider: 'telnyx-verify' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/calls\/?$/, operation: 'call', provider: 'telnyx' },
  { re: /^https:\/\/graph\.facebook\.com\/v[\d.]+\/[^/]+\/messages\/?$/, operation: 'whatsapp', provider: 'whatsapp' },
  // CENTRAL-298: platform speech is voice, billed per 1,000 characters, under its real host (not 'unclassified').
  { re: /^https:\/\/[^/?#]+(\/[^?#]*)?\/audio\/speech\/?$/, operation: 'voice', provider: 'host', units: 'speech' },
  { re: /^https:\/\/generativelanguage\.googleapis\.com\/[^?#]*models\/[^/:?#]*tts[^/:?#]*:(stream)?[gG]enerateContent$/, operation: 'voice', provider: 'host', units: 'speech' },
];
const PLATFORM_KEY_NAMES = ['RESEND_API_KEY', 'RESEND_OUTBOUND_API_KEY', 'TELNYX_API_KEY', 'WHATSAPP_ACCESS_TOKEN', 'META_ACCESS_TOKEN',
  'AI_PROVIDER_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'AI_TTS_API_KEY', 'AI_CHECKER_API_KEY'];
// Payments are accounted by the payment ledger; chat completions are metered by the AI shim.
const NOT_CATCH_ALL = [/^https:\/\/api\.stripe\.com\//, /^https:\/\/api-m\.(sandbox\.)?paypal\.com\//, /\/chat\/completions\/?$/];
// CENTRAL-318: reading the Telnyx Verify profile is a free lookup made before each texted code. Only this exact GET is exempt.
const isFreeRead = (url, method) => String(method).toUpperCase() === 'GET' && /^https:\/\/api\.telnyx\.com\/v2\/verify_profiles\/[A-Za-z0-9-]+$/.test(String(url));

export function classifyMessagingRequest(url, method = 'GET') {
  if (String(method).toUpperCase() !== 'POST') return null;
  const u = String(url || '').split('?')[0];
  const rule = RULES.find((r) => r.re.test(u));
  if (!rule) return null;
  if (rule.provider === 'host') { let h = 'unknown'; try { h = new URL(u).hostname.toLowerCase(); } catch {} return { ...rule, provider: h }; }
  return rule;
}

// Billing units for one request: SMS by message part (encoding aware), speech by 1,000 characters, everything else one.
export function unitsOf(rule, bodyText) {
  if (!rule) return 1;
  let b; try { b = JSON.parse(String(bodyText || '')); } catch { return 1; }
  if (rule.units === 'speech') {
    const text = typeof b?.input === 'string' ? b.input : (b?.contents || []).flatMap((c) => c?.parts || []).map((p) => String(p?.text || '')).join('');
    return Math.max(1, Math.ceil(text.length / 1000));
  }
  if (rule.operation === 'sms' && rule.provider === 'telnyx' && typeof b?.text === 'string') return Math.max(1, smsParts(b.text).parts);
  return 1;
}

function credentialOf(url, headers) {
  const out = [];
  try {
    const h = headers instanceof Headers ? headers : new Headers(headers || {});
    for (const n of ['authorization', 'x-api-key', 'x-goog-api-key', 'xi-api-key', 'api-key']) { const v = h.get(n); if (v) out.push(v.replace(/^Bearer\s+/i, '').trim()); }
  } catch {}
  try { const k = new URL(url).searchParams.get('key') || new URL(url).searchParams.get('access_token'); if (k) out.push(k); } catch {}
  return out;
}

// Recipients of a send, from the provider's request body.
export function recipientsOf(rule, bodyText) {
  if (!rule) return [];
  let b; try { b = JSON.parse(String(bodyText || '')); } catch { return null; }
  const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).flatMap((x) => String(x).split(',')).map((x) => x.replace(/^.*<([^>]+)>.*$/, '$1').trim()).filter(Boolean);
  if (rule.provider === 'gmail') {
    let raw = ''; try { raw = Buffer.from(String(b.raw || ''), 'base64url').toString('utf8'); } catch {}
    const head = raw.split(/\r?\n\r?\n/)[0] || '';
    return ['to', 'cc', 'bcc'].flatMap((n) => (head.match(new RegExp(`^${n}:\\s*(.+)$`, 'gim')) || []).flatMap((l) => list(l.replace(/^[a-z]+:\s*/i, ''))));
  }
  if (Array.isArray(b)) return b.flatMap((m) => [...list(m.to), ...list(m.cc), ...list(m.bcc)]);
  return [...list(b.to), ...list(b.cc), ...list(b.bcc), ...list(b.phone_number)];
}
const synthetic = (r) => (r.includes('@') ? isSyntheticEmail(r) : isSyntheticPhone(r));
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-oprun-simulated': '1' } });

export function installMessagingMeter({ env = process.env, db = null, log = () => {} } = {}) {
  if (globalThis.fetch?.__oprunMessagingMeter) return;
  const original = globalThis.fetch;
  const platformKeys = () => new Set(PLATFORM_KEY_NAMES.map((n) => String(env[n] || '').trim()).filter((v) => v.length >= 8));
  const metered = async function meteredFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const method = init?.method || input?.method || 'GET';
    const store = aiUsageContext.getStore() || {};
    const org = store.organisation_id !== undefined ? store.organisation_id : store.req?.saas?.organisation_id || null;
    const rule = classifyMessagingRequest(url, method);
    // CENTRAL-273: classification is fail-closed. A bound workspace carries its class; otherwise it is read here.
    let testOrg = false;
    if (org) {
      if (store.workspace_bound && store.organisation_id === org && store.workspace_class) testOrg = store.workspace_class === 'test';
      else if (db) { try { testOrg = classifyWorkspace(db, org) === 'test'; } catch { return json(503, { error: 'Workspace classification could not be read, so nothing was sent.' }); } }
    }
    if (rule) {
      const recips = recipientsOf(rule, typeof init?.body === 'string' ? init.body : null);
      if (recips && recips.length && recips.every(synthetic)) return json(200, { id: 'simulated-' + crypto.randomUUID(), simulated: true, note: 'Synthetic test recipient: nothing was sent.' });
      if (testOrg) return json(403, { simulated: true, error: 'Test workspaces can only message synthetic test recipients.' });
    } else if (testOrg) {
      return json(403, { simulated: true, error: 'Test workspaces do not call external providers.' });
    }
    const keys = platformKeys(), used = credentialOf(url, init?.headers || input?.headers);
    const oprunKey = used.some((k) => keys.has(k));
    const catchAll = !rule && oprunKey && !store.metered_dispatch && !isFreeRead(url, method) && !NOT_CATCH_ALL.some((re) => re.test(String(url).split('?')[0]));
    const meter = getAiMeter();
    if (!rule && !catchAll) return original(input, init);
    // OPRUN-funded spending needs the meter; without it nothing is sent. Subscriber-owned providers are not blocked.
    if (!meter) return oprunKey ? json(503, { error: 'OPRUN-funded spending cannot be recorded right now, so the request was not sent.' }) : original(input, init);
    const funding = oprunKey ? 'oprun' : 'subscriber';
    // CENTRAL-298: an OPRUN-funded text message is limited to three parts before anything is reserved or sent.
    const units = unitsOf(rule, typeof init?.body === 'string' ? init.body : null);
    if (rule && funding === 'oprun' && rule.operation === 'sms' && rule.provider === 'telnyx' && units > MAX_SMS_PARTS) return json(422, { error: `That text message would be ${units} message parts. OPRUN-funded messages are limited to ${MAX_SMS_PARTS}, so nothing was sent.` });
    let handle = null, provider = rule ? rule.provider : (() => { try { return new URL(url).hostname; } catch { return 'unknown'; } })();
    // CENTRAL-277: durable request identity. An identical request whose earlier delivery outcome is still unconfirmed is not
    // dispatched again automatically; it waits for reconciliation. Distinct or earlier-settled requests are unaffected.
    const fingerprint = crypto.createHash('sha256').update([org || '', provider, method, String(url).split('?')[0], typeof init?.body === 'string' ? init.body : ''].join('\n')).digest('hex');
    if (meter.hasHeld?.(fingerprint)) return json(409, { needs_reconciliation: true, error: 'An identical earlier request has an unconfirmed delivery outcome and needs reconciliation before it can be sent again, so nothing was sent.' });
    try {
      handle = meter.reserve({ req: store.req, organisation_id: org, actor: store.actor, source: (store.source ? store.source + ':' : '') + provider }, { operation: rule ? rule.operation : 'unclassified', funding, provider, units });
    } catch (e) {
      if (e?.code === 'ai_usage_limit') return json(429, { error: e.message });
      log('outbound usage not recorded', e?.message);
      if (funding === 'oprun') return json(503, { error: 'OPRUN-funded spending could not be recorded, so the request was not sent.' });
    }
    // Settlement never hides a failure: a definite refusal releases, an outcome that may have been delivered is held for
    // reconciliation, and if settlement itself fails the reservation is held and the failure is logged.
    const settle = (fn) => { if (!handle) return; try { fn(); } catch (e) { log('usage settlement failed; held for reconciliation', e?.message); try { meter.hold(handle, { reason: 'settlement failed: ' + String(e?.message || e), fingerprint }); } catch (h) { log('usage settlement failure could not be recorded', h?.message); } } };
    let res;
    try { res = await original(input, init); }
    catch (e) { settle(() => meter.settleFailure(handle, e, { fingerprint })); throw e; }
    settle(() => { if (res.ok) meter.commit(handle, { provider }); else meter.settleFailure(handle, res.status, { fingerprint }); });
    return res;
  };
  metered.__oprunMessagingMeter = true;
  globalThis.fetch = metered;
}

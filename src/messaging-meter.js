// CENTRAL-269: email and SMS sends pass through the server-side usage ledger.
//
// Every outbound provider call goes through fetch, so one wrapper meters all senders (requests, scheduled jobs and
// background sweeps alike) without changing each caller. Funding is decided by the credential actually used: OPRUN's own
// keys mean OPRUN pays; any other key belongs to a subscriber's connected provider and never touches OPRUN allowances.
// Only an explicitly activated messaging budget can stop a send (none is configured). A metering fault never blocks a send.
import { aiUsageContext, getAiMeter } from './ai-usage.js';

const RULES = [
  { re: /^https:\/\/api\.resend\.com\/emails(\/batch)?\/?$/, operation: 'email', provider: 'resend' },
  { re: /^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/[^/]+\/messages\/send$/, operation: 'email', provider: 'gmail' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/messages\/?$/, operation: 'sms', provider: 'telnyx' },
  { re: /^https:\/\/api\.telnyx\.com\/v2\/verifications\/(sms|call)\/?$/, operation: 'sms', provider: 'telnyx-verify' },
];

export function classifyMessagingRequest(url, method = 'GET') {
  if (String(method).toUpperCase() !== 'POST') return null;
  const u = String(url || '').split('?')[0];
  return RULES.find((r) => r.re.test(u)) || null;
}

function bearer(headers) {
  try {
    const h = headers instanceof Headers ? headers : new Headers(headers || {});
    return (h.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  } catch { return ''; }
}

export function installMessagingMeter({ env = process.env, log = () => {} } = {}) {
  if (globalThis.fetch?.__oprunMessagingMeter) return;
  const original = globalThis.fetch;
  const platformKeys = () => new Set([env.RESEND_API_KEY, env.RESEND_OUTBOUND_API_KEY, env.TELNYX_API_KEY].map((v) => String(v || '').trim()).filter(Boolean));
  const metered = async function meteredFetch(input, init = {}) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const rule = classifyMessagingRequest(url, init?.method || input?.method || 'GET');
    const meter = getAiMeter();
    if (!rule || !meter) return original(input, init);
    const key = bearer(init?.headers || input?.headers);
    const funding = key && platformKeys().has(key) ? 'oprun' : 'subscriber';
    const store = aiUsageContext.getStore() || {};
    let handle = null;
    try {
      handle = meter.reserve({ req: store.req, organisation_id: store.organisation_id, actor: store.actor, source: (store.source ? store.source + ':' : '') + rule.provider }, { operation: rule.operation, funding });
    } catch (e) {
      if (e?.code === 'ai_usage_limit') return new Response(JSON.stringify({ error: e.message }), { status: 429, headers: { 'content-type': 'application/json' } });
      log('messaging-meter: reservation not recorded', e?.message);
    }
    try {
      const res = await original(input, init);
      try { if (handle) (res.ok ? meter.commit(handle, { provider: rule.provider }) : meter.release(handle, 'HTTP ' + res.status)); } catch {}
      return res;
    } catch (e) {
      try { if (handle) meter.release(handle, e); } catch {}
      throw e;
    }
  };
  metered.__oprunMessagingMeter = true;
  globalThis.fetch = metered;
}

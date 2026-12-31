// Shared server-side AI usage accounting and enforcement (CENTRAL-263/264).
//
// Every OPRUN-funded chargeable AI operation passes through one meter: generateAiText and the legacy
// /chat/completions adapter both call reserve() before the provider and commit() or release() after it.
// - Organisation allowance: the plan's approved monthly AI requests (plus purchased extras), counted in usage_events
//   exactly as the Plans & Billing page already shows them. A request a route gate has already counted is linked to
//   that count instead of being counted twice.
// - Weekly budgets, member caps, OPRUN staff caps and monthly cost ceilings: configurable rows in ai_usage_budgets.
//   Plan-level weekly quantities are seeded as PROPOSED (historical one-fifth rule) and are not enforced until the
//   Founder approves exact quantities. Caps a business owner sets for its own staff apply at once (they only lower
//   spending).
// - Subscriber-owned provider costs are recorded with funding='subscriber' and never use OPRUN allowance.
// - Reservations are idempotent (optional key), made inside an IMMEDIATE transaction (safe across processes sharing
//   the database), and released with the usage count refunded when the provider call fails.
// - Exhausted allowances only stop new AI work: records, exports and every non-AI feature keep working.
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { WEEKLY_SHARE_OF_MONTHLY, MINIMUM_OPERATING_MARGIN } from './commercial-config.js';
import { classifyWorkspace, ensureTestModeTable, PLATFORM_OWNERS, WorkspaceClassificationError } from './workspace-class.js';

export const aiUsageContext = new AsyncLocalStorage();
let meter = null;
// CENTRAL-273: once a meter has been installed (the server does so at start), OPRUN-funded provider calls are refused
// whenever it is unavailable. OPRUN_REQUIRE_AI_METER=1 requires it from the first call.
let meterRequired = false;
export const setAiMeter = (m) => { meter = m; if (m) meterRequired = true; };
// CENTRAL-275: the server requires the meter from the first line of startup, before the meter object exists, so no
// OPRUN-funded provider call can run in the window before installation.
export const requireAiMeter = () => { meterRequired = true; };
export const aiMeterRequired = () => meterRequired || process.env.OPRUN_REQUIRE_AI_METER === '1';
export const getAiMeter = () => meter;
export function withAiUsage(ctx, fn) { return aiUsageContext.run({ ...(aiUsageContext.getStore() || {}), ...ctx }, fn); }
// A route that has already counted this request against the organisation allowance links later provider calls to it.
// A call site that has already reserved its provider call marks the dispatch so the outbound boundary does not record it twice.
export function withMeteredDispatch(fn) { return aiUsageContext.run({ ...(aiUsageContext.getStore() || {}), metered_dispatch: true }, fn); }
// CENTRAL-273: tenant-specific work runs inside an explicit workspace binding. The workspace is classified first
// (unreadable classification refuses the work), and a binding that disagrees with an enclosing one is refused.
export function bindWorkspace(db, org, ctx, fn) {
  const store = aiUsageContext.getStore() || {};
  const o = org === null || org === undefined || org === '' || PLATFORM_OWNERS.has(String(org)) ? null : String(org);
  const enclosing = store.workspace_bound ? (store.organisation_id ?? null) : store.req?.saas?.organisation_id ? String(store.req.saas.organisation_id) : undefined;
  if (enclosing !== undefined && enclosing !== o) throw new WorkspaceClassificationError('This work belongs to a different workspace than the one it is running for, so it was refused.', { bound: enclosing, requested: o });
  const workspace_class = classifyWorkspace(db, o);
  return aiUsageContext.run({ ...store, ...ctx, organisation_id: o, workspace_bound: true, workspace_class }, fn);
}
export function markAiRequestCounted(eventId) { const s = aiUsageContext.getStore(); if (s) s.counted_event_id = eventId; }

// CENTRAL-277: whether a failed provider call may still have been delivered or charged. Only a definite refusal
// (a provider 4xx other than 408, or a failure before anything was sent) is safe to release; everything else is held.
const NOT_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ERR_INVALID_URL', 'ERR_INVALID_PROTOCOL', 'CANCELLED_BEFORE_SUBMISSION', 'ai_usage_limit']);
export function isAmbiguousOutcome(errorOrStatus) {
  const status = typeof errorOrStatus === 'number' ? errorOrStatus : Number(errorOrStatus?.status ?? errorOrStatus?.statusCode);
  if (Number.isInteger(status) && status > 0) return status === 408 || status >= 500 || status < 400;
  const code = errorOrStatus?.code, cause = errorOrStatus?.cause?.code;
  return !(NOT_SENT.has(code) || NOT_SENT.has(cause));
}
export class AiUsageLimitError extends Error {
  constructor(message, detail = {}) { super(message); this.code = 'ai_usage_limit'; this.status = 429; this.detail = detail; }
}

export const ACTORS = ['member', 'ai_agent', 'automation', 'scheduled_job', 'platform_staff', 'founder', 'platform', 'public', 'system'];
export const OPERATIONS = ['text', 'image', 'video', 'voice', 'sms', 'email', 'whatsapp', 'call', 'unclassified', 'other'];
// Sends, calls and unclassified OPRUN-keyed provider calls are accounted separately and never use the AI allowance.
// CENTRAL-301: the server's hard bounds for one OPRUN-funded text call. The input figure is an upper bound on billable tokens
// (UTF-8 bytes plus provider framing; no tokenizer produces more tokens than bytes), enforced before dispatch by the shim.
export const TEXT_BOUNDS = Object.freeze({ max_input_tokens: 48000, max_output_tokens: 3500 });
// Services that OPRUN-funded dispatch may never use without an explicit, recorded commercial approval (in addition to a rate).
export const COMMERCIALLY_RESTRICTED = new Set(['voice']);
// Services a budget can limit: one service, or 'all' for every OPRUN-funded provider cost together.
export const BUDGET_OPERATIONS = ['text', 'email', 'sms', 'all'];
export const MESSAGING = new Set(['sms', 'email', 'whatsapp', 'call', 'voice', 'unclassified']);
const NON_AI_SQL = "('sms','email','whatsapp','call','unclassified')";
const AI_ONLY = `operation NOT IN ${NON_AI_SQL}`;

// Weeks start Monday 00:00 UTC; months are calendar months in UTC (the existing monthly allowance rule).
export function periodKeys(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const monday = new Date(d); monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return { week: monday.toISOString().slice(0, 10), month: d.toISOString().slice(0, 7), monthStart: d.toISOString().slice(0, 7) + '-01T00:00:00.000Z', weekStart: monday.toISOString() };
}

export function createAiUsage({ db, entitlements = null, rules = {}, log = () => {}, requireApprovedRates = false }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ai_usage_ledger(
      id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE, organisation_id TEXT, subject_organisation_id TEXT, user_id TEXT,
      platform_user_id TEXT, actor_kind TEXT NOT NULL, source TEXT NOT NULL, operation TEXT NOT NULL DEFAULT 'text',
      funding TEXT NOT NULL CHECK(funding IN ('oprun','subscriber')), units INTEGER NOT NULL DEFAULT 1,
      counted INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL CHECK(status IN ('reserved','committed','released')),
      usage_event_id TEXT, owns_usage_event INTEGER NOT NULL DEFAULT 0, provider TEXT, model TEXT,
      cost_estimate_microcents INTEGER, error TEXT, period_week TEXT NOT NULL, period_month TEXT NOT NULL,
      created_at TEXT NOT NULL, settled_at TEXT);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_org ON ai_usage_ledger(organisation_id, period_month, status);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_week ON ai_usage_ledger(organisation_id, period_week, status);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_user ON ai_usage_ledger(user_id, period_week);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_platform ON ai_usage_ledger(platform_user_id, period_month);
    CREATE TABLE IF NOT EXISTS ai_usage_budgets(
      id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('plan','organisation','member','platform_staff','platform')),
      scope_id TEXT NOT NULL, operation TEXT NOT NULL DEFAULT 'text', weekly_units INTEGER, monthly_units INTEGER,
      monthly_cost_ceiling_cents INTEGER, status TEXT NOT NULL CHECK(status IN ('active','proposed','disabled')),
      set_by TEXT, approved_by TEXT, approved_at TEXT, note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE(scope, scope_id, operation));`);

  // Proposed plan weekly budgets from the historical one-fifth rule. Never enforced while 'proposed'.
  const at0 = new Date().toISOString();
  for (const [plan, r] of Object.entries(rules)) {
    if (!(r?.ai > 0)) continue;
    db.prepare(`INSERT OR IGNORE INTO ai_usage_budgets(id,scope,scope_id,operation,weekly_units,monthly_units,status,set_by,note,created_at,updated_at)
      VALUES (?,?,?,?,?,?,'proposed','system',?,?,?)`).run(crypto.randomUUID(), 'plan', plan, 'text', Math.floor(r.ai * WEEKLY_SHARE_OF_MONTHLY), r.ai,
      'Historical rule: weekly = one fifth of the monthly allowance. Quantities await Founder approval and are not enforced.', at0, at0);
  }

  // CENTRAL-271/273: cost rates (microcents per unit) per service and exact provider. Values come only from approved
  // commercial evidence; none is seeded. Proposals live in their own table and never change an active rate. Only the
  // Founder, signed in individually, activates or disables a rate. There is no wildcard and no implicit zero: a call
  // with no active rate for its exact provider is recorded as 'unrated' (cost unknown), refused wherever a cost ceiling
  // applies, and refused outright when approved rates are required. A zero rate needs an explicit zero-cost approval.
  db.exec(`CREATE TABLE IF NOT EXISTS ai_usage_rates(id TEXT PRIMARY KEY,operation TEXT NOT NULL,provider TEXT NOT NULL,unit TEXT NOT NULL DEFAULT 'call',microcents_per_unit INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('proposed','active','disabled')),source TEXT NOT NULL,set_by TEXT,approved_by TEXT,approved_at TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(operation,provider));
    CREATE TABLE IF NOT EXISTS ai_usage_rate_proposals(id TEXT PRIMARY KEY,operation TEXT NOT NULL,provider TEXT NOT NULL,unit TEXT NOT NULL DEFAULT 'call',microcents_per_unit INTEGER NOT NULL,zero_cost_policy INTEGER NOT NULL DEFAULT 0,source TEXT NOT NULL,proposed_by TEXT,status TEXT NOT NULL CHECK(status IN ('proposed','activated','withdrawn')),decided_by TEXT,decided_at TEXT,created_at TEXT NOT NULL);`);
  for (const col of ['rate_basis TEXT', 'rate_id TEXT']) { try { db.exec(`ALTER TABLE ai_usage_ledger ADD COLUMN ${col}`); } catch { /* already present */ } }
  db.exec(`CREATE TABLE IF NOT EXISTS ai_usage_commercial_approvals(operation TEXT PRIMARY KEY,approved_by TEXT NOT NULL,approved_at TEXT NOT NULL,note TEXT NOT NULL)`);
  for (const t of ['ai_usage_rates', 'ai_usage_rate_proposals'])
    for (const c of ['max_input_tokens', 'max_output_tokens', 'input_mc_per_mtok', 'output_mc_per_mtok'])
      if (!db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} INTEGER`);
  let pendingEstimate = 0, pendingUnrated = false;
  const rateFor = (op, provider) => (provider ? db.prepare(`SELECT id,microcents_per_unit r FROM ai_usage_rates WHERE operation=? AND provider=? AND status='active'`).get(op, String(provider)) : null) || null;
  // CENTRAL-277: a reservation whose provider outcome is ambiguous is held for reconciliation instead of being released.
  // It stays 'reserved' (spent, counted, never auto-released) so the status constraint is unchanged.
  for (const [c, t] of [['needs_reconciliation', 'INTEGER NOT NULL DEFAULT 0'], ['hold_reason', 'TEXT'], ['request_fp', 'TEXT'], ['provider_request_id', 'TEXT'], ['input_tokens', 'INTEGER'], ['output_tokens', 'INTEGER']])
    if (!db.prepare('PRAGMA table_info(ai_usage_ledger)').all().some((x) => x.name === c)) db.exec(`ALTER TABLE ai_usage_ledger ADD COLUMN ${c} ${t}`);
  ensureTestModeTable(db);
  const isTestOrg = (org) => { try { return classifyWorkspace(db, org) === 'test'; } catch { throw new AiUsageLimitError('Workspace classification is unavailable, so no provider is called.', { classification: 'unreadable' }); } };
  const individualFounder = (a) => a?.role === 'founder' && a?.id && a.id !== 'founder' && a.individual_founder !== false;
  const commercialApproved = (op) => !COMMERCIALLY_RESTRICTED.has(op) || Boolean(db.prepare('SELECT 1 FROM ai_usage_commercial_approvals WHERE operation=?').get(op));
  // CENTRAL-304: a restricted OPRUN-funded service is dispatchable only with BOTH the Founder's commercial approval and at
  // least one Founder-activated verified rate. Readiness flags use this, so they can never claim more than reserve() allows.
  const dispatchAuthorised = (op) => !COMMERCIALLY_RESTRICTED.has(op) || (commercialApproved(op) && Boolean(db.prepare(`SELECT 1 FROM ai_usage_rates WHERE operation=? AND status='active' LIMIT 1`).get(op)));
  // CENTRAL-301: explicit Founder commercial approval of a restricted service. An API key or an approved rate alone is not authorisation.
  function setCommercialApproval(operation, approved, actor, note) {
    if (!COMMERCIALLY_RESTRICTED.has(operation)) return { ok: false, status: 400, error: 'That service does not need a commercial approval.' };
    if (!individualFounder(actor)) return { ok: false, status: 403, error: 'Only the Founder, signed in individually, can approve or withdraw a commercial approval.' };
    if (approved === true) {
      if (String(note || '').trim().length < 10) return { ok: false, status: 400, error: 'Record the basis of the approval (at least a sentence).' };
      if (!db.prepare(`SELECT 1 FROM ai_usage_rates WHERE operation=? AND status='active'`).get(operation)) return { ok: false, status: 409, error: 'A verified, active rate must exist before this service can be approved.' };
      db.prepare(`INSERT INTO ai_usage_commercial_approvals(operation,approved_by,approved_at,note) VALUES (?,?,?,?) ON CONFLICT(operation) DO UPDATE SET approved_by=excluded.approved_by,approved_at=excluded.approved_at,note=excluded.note`).run(operation, actor.id, new Date().toISOString(), String(note).trim().slice(0, 500));
      log(actor.id, 'ai_usage.commercial_approval.granted', operation, operation);
    } else {
      if (note != null && String(note).trim().length < 10) return { ok: false, status: 400, error: 'Record why the approval is withdrawn (at least a sentence).' };
      db.prepare('DELETE FROM ai_usage_commercial_approvals WHERE operation=?').run(operation);
      log(actor.id, 'ai_usage.commercial_approval.withdrawn', operation + (note ? ' | reason: ' + String(note).replace(/[\r\n]+/g, ' ').slice(0, 200) : ''), operation);
    }
    return { ok: true };
  }
  function setRate(body = {}, actor) {
    const { operation, provider, unit = 'call', microcents_per_unit, status = 'proposed', source, proposal_id, zero_cost_policy = false } = body || {};
    if (status === 'proposed') {
      if (!OPERATIONS.includes(operation)) return { ok: false, status: 400, error: 'Unknown service.' };
      if (!String(provider || '').trim() || String(provider).trim() === '*') return { ok: false, status: 400, error: 'Name the exact provider. Wildcard rates are not used.' };
      const r = Number(microcents_per_unit);
      if (!Number.isInteger(r) || r < 0) return { ok: false, status: 400, error: 'The rate must be a whole number of microcents.' };
      if (!String(source || '').trim()) return { ok: false, status: 400, error: 'Name the approved evidence for this rate.' };
      // CENTRAL-301: a text rate is the MAXIMUM charge reserved before dispatch for one call, so it must cover the server's token
      // bounds at the provider's own per-million-token prices. Anything lower is refused, never silently under-reserved.
      let tb = [null, null, null, null];
      if (operation === 'text') {
        const t = ['max_input_tokens', 'max_output_tokens', 'input_microcents_per_million', 'output_microcents_per_million'].map((k) => Number(body[k]));
        if (!t.every((n, i) => Number.isInteger(n) && (i < 2 ? n > 0 : n >= 0))) return { ok: false, status: 400, error: 'A text rate must state max_input_tokens, max_output_tokens and the provider\'s input and output prices in microcents per million tokens.' };
        if (t[0] > TEXT_BOUNDS.max_input_tokens || t[1] > TEXT_BOUNDS.max_output_tokens) return { ok: false, status: 400, error: `A text rate must certify at least the server bounds (${TEXT_BOUNDS.max_input_tokens} input, ${TEXT_BOUNDS.max_output_tokens} output tokens).` };
        if (t[0] < TEXT_BOUNDS.max_input_tokens || t[1] < TEXT_BOUNDS.max_output_tokens) return { ok: false, status: 400, error: 'The certified token limits must equal the server bounds so the reserved maximum covers every permitted call.' };
        const worst = Math.ceil((t[0] * t[2] + t[1] * t[3]) / 1e6);
        if (String(unit) !== 'call') return { ok: false, status: 400, error: 'A text rate is a maximum per call.' };
        if (r < worst) return { ok: false, status: 400, error: `The per-call maximum (${r} microcents) is below the worst case at the stated prices (${worst}).` };
        tb = t;
      }
      const id = crypto.randomUUID();
      db.prepare(`INSERT INTO ai_usage_rate_proposals(id,operation,provider,unit,microcents_per_unit,zero_cost_policy,source,proposed_by,status,created_at,max_input_tokens,max_output_tokens,input_mc_per_mtok,output_mc_per_mtok) VALUES (?,?,?,?,?,?,?,?,'proposed',?,?,?,?,?)`)
        .run(id, operation, String(provider).trim(), String(unit).slice(0, 40), r, zero_cost_policy === true ? 1 : 0, String(source).slice(0, 200), actor?.id || null, new Date().toISOString(), ...tb);
      log(actor?.id || 'unknown', 'ai_usage.rate.proposed', operation, String(provider).trim());
      return { ok: true, proposal_id: id };
    }
    if (!individualFounder(actor)) return { ok: false, status: 403, error: 'Only the Founder, signed in individually, can activate or disable a rate.' };
    const now = new Date().toISOString();
    if (status === 'active') {
      const pr = db.prepare(`SELECT * FROM ai_usage_rate_proposals WHERE id=? AND status='proposed'`).get(String(proposal_id || ''));
      if (!pr) return { ok: false, status: 404, error: 'Choose a pending proposal to activate.' };
      if (pr.operation === 'text' && !(pr.max_input_tokens === TEXT_BOUNDS.max_input_tokens && pr.max_output_tokens === TEXT_BOUNDS.max_output_tokens && pr.microcents_per_unit >= Math.ceil((pr.max_input_tokens * pr.input_mc_per_mtok + pr.max_output_tokens * pr.output_mc_per_mtok) / 1e6))) return { ok: false, status: 400, error: 'This text proposal does not certify the server token bounds, so it cannot be activated.' };
      if (pr.microcents_per_unit === 0 && !(pr.zero_cost_policy && zero_cost_policy === true)) return { ok: false, status: 400, error: 'A zero rate needs an explicitly approved zero-cost policy.' };
      db.transaction(() => {
        db.prepare(`INSERT INTO ai_usage_rates(id,operation,provider,unit,microcents_per_unit,status,source,set_by,approved_by,approved_at,created_at,updated_at,max_input_tokens,max_output_tokens,input_mc_per_mtok,output_mc_per_mtok) VALUES (?,?,?,?,?,'active',?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(operation,provider) DO UPDATE SET unit=excluded.unit,microcents_per_unit=excluded.microcents_per_unit,status='active',source=excluded.source,set_by=excluded.set_by,approved_by=excluded.approved_by,approved_at=excluded.approved_at,updated_at=excluded.updated_at,max_input_tokens=excluded.max_input_tokens,max_output_tokens=excluded.max_output_tokens,input_mc_per_mtok=excluded.input_mc_per_mtok,output_mc_per_mtok=excluded.output_mc_per_mtok`)
          .run(crypto.randomUUID(), pr.operation, pr.provider, pr.unit, pr.microcents_per_unit, pr.source, pr.proposed_by, actor.id, now, now, now, pr.max_input_tokens, pr.max_output_tokens, pr.input_mc_per_mtok, pr.output_mc_per_mtok);
        db.prepare(`UPDATE ai_usage_rate_proposals SET status='activated',decided_by=?,decided_at=? WHERE id=?`).run(actor.id, now, pr.id);
      }).immediate();
      log(actor.id, 'ai_usage.rate.active', pr.operation, pr.provider);
      return { ok: true };
    }
    if (status === 'disabled') {
      const n = db.prepare(`UPDATE ai_usage_rates SET status='disabled',approved_by=?,approved_at=?,updated_at=? WHERE operation=? AND provider=?`).run(actor.id, now, now, String(operation || ''), String(provider || '')).changes;
      if (!n) return { ok: false, status: 404, error: 'No such rate.' };
      log(actor.id, 'ai_usage.rate.disabled', operation, provider);
      return { ok: true };
    }
    return { ok: false, status: 400, error: 'Unknown rate status.' };
  }
  const budget = (scope, id, operation = 'text') => db.prepare(`SELECT * FROM ai_usage_budgets WHERE scope=? AND scope_id=? AND operation=? AND status='active'`).get(scope, id, operation);
  const count = (where, ...args) => db.prepare(`SELECT COALESCE(SUM(units),0) n FROM ai_usage_ledger WHERE counted=1 AND funding='oprun' AND status IN ('reserved','committed') AND ${where}`).get(...args).n;
  const costSum = (where, ...args) => db.prepare(`SELECT COALESCE(SUM(cost_estimate_microcents),0) n FROM ai_usage_ledger WHERE funding='oprun' AND status IN ('reserved','committed') AND ${where}`).get(...args).n;

  // CENTRAL-316: cost ceilings for one service, or 'all' for every OPRUN-funded provider cost together. share < 1 keeps the
  // rest of a platform messaging ceiling back for registration and account recovery (see essentialShare).
  function enforce(b, label, weekUsed, monthUsed, units, monthCost, share = 1) {
    if (!b) return;
    if (b.operation !== 'text') {
      const name = b.operation === 'all' ? 'combined provider' : b.operation, limit = b.monthly_cost_ceiling_cents == null ? null : Math.floor(b.monthly_cost_ceiling_cents * 1e6 * share);
      if (b.weekly_units != null && weekUsed + units > b.weekly_units) throw new AiUsageLimitError(`${label} weekly ${name} allowance has been used. It resets on Monday.`, { scope: b.scope, period: 'week', operation: b.operation });
      if (b.monthly_units != null && monthUsed + units > b.monthly_units) throw new AiUsageLimitError(`${label} monthly ${name} allowance has been used.`, { scope: b.scope, period: 'month', operation: b.operation });
      if (limit != null && pendingUnrated) throw new AiUsageLimitError(`${label} monthly ${name} cost ceiling applies, and this provider has no approved rate, so the cost cannot be bounded. Nothing was sent.`, { scope: b.scope, period: 'month', cost: true, rate_required: true, operation: b.operation });
      if (limit != null && (monthCost >= limit || monthCost + pendingEstimate > limit)) throw new AiUsageLimitError(`${label} monthly ${name} cost ceiling has been reached. Nothing was sent.`, { scope: b.scope, period: 'month', cost: true, operation: b.operation });
      return;
    }
    if (b.weekly_units != null && weekUsed + units > b.weekly_units) throw new AiUsageLimitError(`${label} weekly AI allowance (${b.weekly_units.toLocaleString('en-AU')}) has been used. It resets on Monday.`, { scope: b.scope, period: 'week' });
    if (b.monthly_units != null && monthUsed + units > b.monthly_units) throw new AiUsageLimitError(`${label} monthly AI allowance (${b.monthly_units.toLocaleString('en-AU')}) has been used.`, { scope: b.scope, period: 'month' });
    if (b.monthly_cost_ceiling_cents != null && pendingUnrated) throw new AiUsageLimitError(`${label} monthly cost ceiling applies, and this provider has no approved rate, so the cost cannot be bounded. Nothing was sent.`, { scope: b.scope, period: 'month', cost: true, rate_required: true });
    if (b.monthly_cost_ceiling_cents != null && (monthCost >= b.monthly_cost_ceiling_cents * 1e6 || monthCost + pendingEstimate > b.monthly_cost_ceiling_cents * 1e6)) throw new AiUsageLimitError(`${label} monthly AI cost ceiling has been reached.`, { scope: b.scope, period: 'month', cost: true });
  }

  function resolve(ctx = {}) {
    const req = ctx.req;
    const org = ctx.organisation_id !== undefined ? ctx.organisation_id : req?.saas?.organisation_id || null;
    const platformUser = ctx.platform_user_id || (req?.platform?.id && req.platform.id !== 'founder' ? req.platform.id : null);
    const actor = ctx.actor || (org && req?.saas ? 'member' : req?.platform ? (req.platform.role === 'founder' ? 'founder' : 'platform_staff') : org ? 'automation' : req ? 'public' : 'system');
    return { org, user: ctx.user_id || req?.saas?.user_id || null, platformUser, actor: ACTORS.includes(actor) ? actor : 'system', source: String(ctx.source || req?.path || 'unattributed').slice(0, 120), subject: ctx.subject_organisation_id || null, counted_event_id: ctx.counted_event_id || null };
  }

  // CENTRAL-316: how much of a platform ceiling this request may use. Recovery, and checking a code already sent, may use all
  // of it; new registrations stop at 90% and everything else at 80%, so neither can lock people out of their accounts.
  function essentialShare(ctx) {
    const path = String(ctx.req?.originalUrl || ctx.req?.path || '').split('?')[0];
    if (/^\/api\/saas\/(recovery\/(start|verify)|registration\/verify)\/?$/.test(path)) return 1;
    return /^\/api\/saas\/registration\/(start|resend)\/?$/.test(path) ? 0.9 : 0.8;
  }

  // Returns a reservation handle; throws AiUsageLimitError when an enforced allowance would be exceeded.
  function reserve(ctx = {}, { operation = 'text', units = 1, funding = 'oprun', idempotencyKey = null, provider = null, attempt = false, costed = true } = {}) {
    const c = resolve(ctx), p = periodKeys(), now = new Date().toISOString(), op = OPERATIONS.includes(operation) ? operation : 'other';
    // Messaging (email, SMS) is accounted separately: it never consumes the AI allowance, and only an explicit messaging budget can limit it.
    const msg = MESSAGING.has(op), OF = msg ? `operation='${op}'` : AI_ONLY;
    const cnt = (w, ...a) => count(OF + ' AND ' + w, ...a), cst = (w, ...a) => costSum(OF + ' AND ' + w, ...a);
    // Synthetic test workspaces never reach a paid provider.
    if (isTestOrg(c.org) || isTestOrg(c.subject)) throw new AiUsageLimitError('Test workspace: this service is simulated and no provider is called.', { test_mode: true });
    // CENTRAL-301: restricted services are refused for OPRUN funding unless commercially approved AND rated, whatever the rate mode.
    if (funding === 'oprun' && COMMERCIALLY_RESTRICTED.has(op)) {
      if (!commercialApproved(op)) throw new AiUsageLimitError(`OPRUN-funded ${op} is not commercially approved, so nothing was sent.`, { commercial_approval_required: true });
      if (!rateFor(op, provider)) throw new AiUsageLimitError(`No approved rate is active for ${op} through ${provider || 'an unnamed provider'}, so nothing was sent.`, { rate_required: true });
    }
    // Cost weighting: an active, Founder-approved rate prices the reservation so cost ceilings apply before spending.
    // attempt: one billable provider call (cost only, no allowance unit). costed=false: the allowance unit of a logical
    // request whose provider calls are reserved separately as attempts.
    const rate = funding === 'oprun' && costed ? rateFor(op, provider) : null;
    const basis = funding !== 'oprun' ? 'subscriber' : !costed ? 'allowance' : rate ? (rate.r === 0 ? 'zero_policy' : 'approved') : 'unrated';
    if (basis === 'unrated' && requireApprovedRates) throw new AiUsageLimitError(`No approved rate is active for ${op} through ${provider || 'an unnamed provider'}, so nothing was sent.`, { rate_required: true });
    const estimate = rate ? units * rate.r : null;
    pendingEstimate = estimate || 0; pendingUnrated = basis === 'unrated';
    const u = attempt ? 0 : units;
    const run = db.transaction(() => {
      if (idempotencyKey) {
        const prior = db.prepare(`SELECT id,status FROM ai_usage_ledger WHERE idempotency_key=?`).get(String(idempotencyKey));
        if (prior && prior.status !== 'released') return { id: prior.id, duplicate: true };
        if (prior) db.prepare(`UPDATE ai_usage_ledger SET idempotency_key=NULL WHERE id=?`).run(prior.id); // a failed attempt may be retried
      }
      const id = crypto.randomUUID();
      let counted = attempt ? 0 : 1, usageEvent = null, owns = 0;
      if (funding === 'subscriber') counted = 0; // the subscriber's own provider account pays; OPRUN allowance untouched
      else if (c.org) {
        const linked = msg ? null : (c.counted_event_id || ctx.counted_event_id);
        if (linked) {
          usageEvent = linked;
          counted = db.prepare(`SELECT 1 FROM ai_usage_ledger WHERE usage_event_id=? AND counted=1 AND status!='released'`).get(linked) ? 0 : 1;
        }
        if (!attempt && !msg && !linked && entitlements) {
          const r = entitlements.check(c.org, 'ai', { add: units });
          if (!r.ok) throw new AiUsageLimitError(r.error, { scope: 'organisation', period: 'month', locked: Boolean(r.locked) });
        }
        if (counted || (attempt && funding === 'oprun')) {
          const plan = entitlements?.planOf?.(c.org)?.plan_id;
          const wk = cnt('organisation_id=? AND period_week=?', c.org, p.week), mo = cnt('organisation_id=? AND period_month=?', c.org, p.month), cost = cst('organisation_id=? AND period_month=?', c.org, p.month);
          if (plan) enforce(budget('plan', plan, op), 'Your plan\'s', wk, mo, u, cost);
          enforce(budget('organisation', c.org, op), 'Your business\'s', wk, mo, u, cost);
          if (funding === 'oprun') {
            const all = costSum('organisation_id=? AND period_month=?', c.org, p.month);
            if (plan) enforce(budget('plan', plan, 'all'), 'Your plan\'s', 0, 0, 0, all);
            enforce(budget('organisation', c.org, 'all'), 'Your business\'s', 0, 0, 0, all);
          }
          if (c.user) enforce(budget('member', c.org + ':' + c.user, op), 'Your', cnt('organisation_id=? AND user_id=? AND period_week=?', c.org, c.user, p.week), cnt('organisation_id=? AND user_id=? AND period_month=?', c.org, c.user, p.month), u, 0);
        }
        if (!attempt && !msg && !linked) {
          usageEvent = crypto.randomUUID(); owns = 1;
          for (let i = 0; i < units; i++) db.prepare(`INSERT INTO usage_events (id,organisation_id,kind,created_at) VALUES (?,?,?,?)`).run(i ? crypto.randomUUID() : usageEvent, c.org, 'ai', now);
        }
      } else {
        // OPRUN's own operations (platform services, staff tools, public guide): OPRUN budgets, never a subscriber's.
        if (c.platformUser) enforce(budget('platform_staff', c.platformUser, op), 'Your OPRUN staff', cnt('platform_user_id=? AND period_week=?', c.platformUser, p.week), cnt('platform_user_id=? AND period_month=?', c.platformUser, p.month), u, 0);
        enforce(budget('platform', 'oprun', op), 'The OPRUN platform', cnt('organisation_id IS NULL AND period_week=?', p.week), cnt('organisation_id IS NULL AND period_month=?', p.month), u, cst('organisation_id IS NULL AND period_month=?', p.month), essentialShare(ctx));
        if (funding === 'oprun') enforce(budget('platform', 'oprun', 'all'), 'The OPRUN platform', 0, 0, 0, costSum('organisation_id IS NULL AND period_month=?', p.month), essentialShare(ctx));
      }
      db.prepare(`INSERT INTO ai_usage_ledger(id,idempotency_key,organisation_id,subject_organisation_id,user_id,platform_user_id,actor_kind,source,operation,funding,units,counted,status,usage_event_id,owns_usage_event,period_week,period_month,created_at,provider,cost_estimate_microcents,rate_basis,rate_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'reserved',?,?,?,?,?,?,?,?,?)`).run(id, idempotencyKey ? String(idempotencyKey) : null, c.org, c.subject, c.user, c.platformUser, c.actor, c.source, op, funding, attempt ? 0 : units, counted, usageEvent, owns, p.week, p.month, now, provider ? String(provider).slice(0, 120) : null, estimate, basis, rate?.id || null);
      return { id, duplicate: false };
    });
    try { return run.immediate(); }
    catch (e) {
      // A request a route gate already counted, then refused here, gives the count back: no AI was used.
      const linked = c.counted_event_id || ctx.counted_event_id;
      if (e?.code === 'ai_usage_limit' && linked) db.prepare(`DELETE FROM usage_events WHERE id=? AND NOT EXISTS (SELECT 1 FROM ai_usage_ledger WHERE usage_event_id=?)`).run(linked, linked);
      throw e;
    }
  }

  // CENTRAL-298: the provider's own request id and the usage it reported are stored with the settlement, so an operator can
  // match a ledger row to the provider's log and billing follows reported tokens rather than an estimate.
  const idText = (v) => (v == null || v === '' ? null : String(v).slice(0, 200));
  const countOrNull = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 && v !== null && v !== '' ? Math.round(Number(v)) : null);
  function commit(handle, { provider = null, model = null, costMicrocents = null, providerRequestId = null, inputTokens = null, outputTokens = null } = {}) {
    if (!handle || handle.duplicate) return;
    // CENTRAL-316: a text call reserves the worst case. Once the provider reports both token counts, the cost becomes those
    // tokens at the prices in the approved rate it was reserved under. Without both counts, or if that rate has changed since, the
    // worst case stands.
    const tin = countOrNull(inputTokens), tout = countOrNull(outputTokens);
    if (costMicrocents == null && tin > 0 && tout > 0) {
      const r = db.prepare(`SELECT r.input_mc_per_mtok i,r.output_mc_per_mtok o FROM ai_usage_ledger l JOIN ai_usage_rates r ON r.id=l.rate_id WHERE l.id=? AND r.microcents_per_unit=l.cost_estimate_microcents AND r.updated_at<=l.created_at AND l.operation='text' AND l.funding='oprun' AND l.rate_basis='approved'`).get(handle.id);
      if (r && r.i != null && r.o != null) costMicrocents = Math.ceil((tin * r.i + tout * r.o) / 1e6);
    }
    db.prepare(`UPDATE ai_usage_ledger SET status='committed',provider=COALESCE(provider,?),model=?,cost_estimate_microcents=COALESCE(?,cost_estimate_microcents),provider_request_id=COALESCE(?,provider_request_id),input_tokens=COALESCE(?,input_tokens),output_tokens=COALESCE(?,output_tokens),settled_at=? WHERE id=? AND status='reserved'`).run(provider, model, costMicrocents, idText(providerRequestId), countOrNull(inputTokens), countOrNull(outputTokens), new Date().toISOString(), handle.id);
  }

  // A failed provider call releases the reservation and refunds the allowance it took.
  function release(handle, error = null, { resolving = false } = {}) {
    if (!handle || handle.duplicate) return;
    db.transaction(() => {
      const row = db.prepare(`SELECT usage_event_id,owns_usage_event FROM ai_usage_ledger WHERE id=? AND status='reserved' AND (needs_reconciliation=0 OR ?=1)`).get(handle.id, resolving ? 1 : 0);
      if (!row) return;
      db.prepare(`UPDATE ai_usage_ledger SET status='released',counted=0,error=?,settled_at=? WHERE id=?`).run(String(error?.message || error || '').slice(0, 200) || null, new Date().toISOString(), handle.id);
      if (row.owns_usage_event && row.usage_event_id) db.prepare(`DELETE FROM usage_events WHERE id=?`).run(row.usage_event_id);
      // CENTRAL-275: a request a route gate counted, then stopped before dispatch by a usage or rate refusal, gives the count back.
      else if (row.usage_event_id && error?.code === 'ai_usage_limit') db.prepare(`DELETE FROM usage_events WHERE id=? AND NOT EXISTS (SELECT 1 FROM ai_usage_ledger WHERE usage_event_id=? AND status!='released')`).run(row.usage_event_id, row.usage_event_id);
    }).immediate();
  }

  // An ambiguous provider outcome (the request may have been delivered or charged) is held, never released or retried
  // automatically. A held reservation keeps blocking its durable request identity until an operator resolves it.
  function hold(handle, { reason = 'ambiguous provider outcome', fingerprint = null, providerRequestId = null } = {}) {
    if (!handle || handle.duplicate) return false;
    return db.prepare(`UPDATE ai_usage_ledger SET needs_reconciliation=1,hold_reason=?,request_fp=COALESCE(?,request_fp),provider_request_id=COALESCE(?,provider_request_id) WHERE id=? AND status='reserved'`).run(String(reason).slice(0, 200), fingerprint, idText(providerRequestId), handle.id).changes === 1;
  }
  const hasHeld = (fingerprint) => Boolean(fingerprint && db.prepare(`SELECT 1 FROM ai_usage_ledger WHERE request_fp=? AND status='reserved' AND needs_reconciliation=1`).get(String(fingerprint)));
  function settleFailure(handle, error, { fingerprint = null, providerRequestId = null } = {}) {
    if (isAmbiguousOutcome(error)) { hold(handle, { reason: String(error?.message || error?.status || error).slice(0, 200), fingerprint, providerRequestId }); return 'held'; }
    release(handle, error); return 'released';
  }
  // The whole transition is one immediate transaction: the held state is re-validated under the write lock, the settlement
  // and the audit record happen together, and any failure rolls everything back so the reservation stays held (and keeps
  // blocking duplicate dispatch). A second or competing attempt finds no held row and settles nothing.
  function resolveHeld(id, outcome, actor = null, evidence = null) {
    // CENTRAL-301: reconciling money state is Founder-only (individually signed in); delegated billing-edit and machine actors are refused.
    if (!individualFounder(actor) || actor.individual_founder !== true) return { ok: false, status: 403, error: 'Only the Founder, signed in individually, can reconcile a held reservation.' };
    if (outcome !== 'delivered' && outcome !== 'not_delivered') return { ok: false, status: 400, error: 'Say whether the provider delivered it or not.' };
    try {
      return db.transaction(() => {
        const row = db.prepare(`SELECT id FROM ai_usage_ledger WHERE id=? AND status='reserved' AND needs_reconciliation=1`).get(String(id));
        if (!row) return { ok: false, status: 404, error: 'No reservation is waiting for reconciliation under that reference.' };
        if (outcome === 'delivered') {
          const r = db.prepare(`UPDATE ai_usage_ledger SET needs_reconciliation=0,status='committed',settled_at=? WHERE id=? AND status='reserved' AND needs_reconciliation=1`).run(new Date().toISOString(), row.id);
          if (r.changes !== 1) throw new Error('reservation changed during reconciliation');
        } else {
          release({ id: row.id }, 'Confirmed not delivered by ' + (actor?.id || 'operator'), { resolving: true });
          if (db.prepare(`SELECT status FROM ai_usage_ledger WHERE id=?`).get(row.id)?.status !== 'released') throw new Error('release did not complete');
          db.prepare(`UPDATE ai_usage_ledger SET needs_reconciliation=0 WHERE id=?`).run(row.id);
        }
        log(actor?.id || 'unknown', 'ai_usage.reconciled', outcome + (evidence ? ' | provider evidence: ' + String(evidence).replace(/[\r\n]+/g, ' ').slice(0, 200) : ''), row.id);
        return { ok: true };
      }).immediate();
    } catch (e) { return { ok: false, status: 500, error: 'Reconciliation could not be completed and nothing was changed: ' + e.message }; }
  }

  // Reservations left open by a crash are released after an hour (the provider call cannot still be running).
  function reconcile(maxAgeMs = 3600000) {
    const stale = db.prepare(`SELECT id FROM ai_usage_ledger WHERE status='reserved' AND needs_reconciliation=0 AND created_at<?`).all(new Date(Date.now() - maxAgeMs).toISOString());
    for (const r of stale) release({ id: r.id }, 'Released by reconciliation: no outcome was recorded.');
    return stale.length;
  }

  function summary(org) {
    const p = periodKeys();
    const plan = entitlements?.planOf?.(org);
    const monthLimit = entitlements ? entitlements.check(org, 'ai', { add: 0 }) : null;
    const weekly = (plan && db.prepare(`SELECT weekly_units,status FROM ai_usage_budgets WHERE scope='plan' AND scope_id=? AND operation='text'`).get(plan.plan_id)) || null;
    const orgBudget = budget('organisation', org);
    const bySource = db.prepare(`SELECT source,actor_kind,COUNT(*) calls,SUM(CASE WHEN counted=1 THEN units ELSE 0 END) units FROM ai_usage_ledger WHERE organisation_id=? AND period_month=? AND status!='released' GROUP BY source,actor_kind ORDER BY units DESC LIMIT 30`).all(org, p.month);
    const byMember = db.prepare(`SELECT l.user_id,COALESCE(u.full_name,u.email) name,SUM(CASE WHEN l.period_week=? THEN l.units ELSE 0 END) week_units,SUM(l.units) month_units FROM ai_usage_ledger l LEFT JOIN users u ON u.id=l.user_id WHERE l.organisation_id=? AND l.period_month=? AND l.counted=1 AND l.status!='released' AND l.user_id IS NOT NULL GROUP BY l.user_id ORDER BY month_units DESC`).all(p.week, org, p.month);
    const caps = db.prepare(`SELECT scope_id,weekly_units,monthly_units,status FROM ai_usage_budgets WHERE scope='member' AND scope_id LIKE ? AND operation='text'`).all(org + ':%');
    return {
      period: { week_starting: p.week, month: p.month, week_resets: 'Monday 00:00 UTC', month_resets: '1st of the month 00:00 UTC' },
      month: { used: monthLimit?.used ?? entitlements?.used?.(org, 'ai') ?? null, limit: monthLimit?.limit ?? null, remaining: monthLimit && monthLimit.limit >= 0 ? Math.max(0, monthLimit.limit - (monthLimit.used ?? 0)) : null },
      week: { used: count(AI_ONLY + ' AND organisation_id=? AND period_week=?', org, p.week), budget: weekly?.weekly_units ?? null, budget_status: weekly?.status || 'none', enforced: weekly?.status === 'active' || Boolean(orgBudget?.weekly_units != null) },
      by_source: bySource,
      by_member: byMember.map((m) => ({ ...m, cap: caps.find((c) => c.scope_id === org + ':' + m.user_id) || null })),
      member_caps: caps.map((c) => ({ user_id: c.scope_id.split(':')[1], weekly_units: c.weekly_units, monthly_units: c.monthly_units, status: c.status })),
      subscriber_funded_calls: db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE organisation_id=? AND period_month=? AND funding='subscriber'`).get(org, p.month).n,
      messaging: db.prepare(`SELECT operation,funding,COUNT(*) sends,SUM(CASE WHEN status='released' THEN 1 ELSE 0 END) failed FROM ai_usage_ledger WHERE organisation_id=? AND period_month=? AND operation IN ${NON_AI_SQL} GROUP BY operation,funding`).all(org, p.month),
      additional_paid_usage: 'disabled',
    };
  }

  // Unusual usage for OPRUN CENTRAL review: this week far above the organisation's recent weekly average, or a high failure rate.
  function anomalies(p) {
    const weeks = db.prepare(`SELECT organisation_id,period_week,SUM(CASE WHEN counted=1 THEN units ELSE 0 END) u,COUNT(*) calls,SUM(CASE WHEN status='released' THEN 1 ELSE 0 END) failed FROM ai_usage_ledger WHERE organisation_id IS NOT NULL AND ${AI_ONLY} AND created_at>=? GROUP BY organisation_id,period_week`).all(new Date(Date.now() - 35 * 86400000).toISOString());
    const out = [], byOrg = new Map();
    for (const w of weeks) (byOrg.get(w.organisation_id) || byOrg.set(w.organisation_id, []).get(w.organisation_id)).push(w);
    for (const [org, list] of byOrg) {
      const cur = list.find((w) => w.period_week === p.week), prior = list.filter((w) => w.period_week !== p.week);
      const avg = prior.length ? prior.reduce((a, w) => a + w.u, 0) / prior.length : 0;
      if (cur && cur.u >= Math.max(50, avg * 3)) out.push({ organisation_id: org, kind: 'weekly_spike', week_units: cur.u, prior_weekly_average: Math.round(avg) });
      if (cur && cur.calls >= 20 && cur.failed / cur.calls > 0.25) out.push({ organisation_id: org, kind: 'high_failure_rate', calls: cur.calls, failed: cur.failed });
    }
    return out;
  }

  function platformSummary() {
    const p = periodKeys();
    return {
      period: p,
      by_organisation: db.prepare(`SELECT l.organisation_id,COALESCE(o.display_name,o.name) business,SUM(CASE WHEN l.period_week=? AND l.counted=1 THEN l.units ELSE 0 END) week_units,SUM(CASE WHEN l.counted=1 THEN l.units ELSE 0 END) month_units,COUNT(*) calls,SUM(l.cost_estimate_microcents) cost_microcents,
       COUNT(l.cost_estimate_microcents) priced_calls,
       SUM(CASE WHEN l.cost_estimate_microcents IS NULL THEN 1 ELSE 0 END) unknown_cost_calls FROM ai_usage_ledger l LEFT JOIN organisations o ON o.id=l.organisation_id WHERE l.period_month=? AND l.status!='released' AND l.funding='oprun' GROUP BY l.organisation_id ORDER BY month_units DESC LIMIT 200`).all(p.week, p.month),
      by_actor: db.prepare(`SELECT actor_kind,source,COUNT(*) calls,SUM(units) units FROM ai_usage_ledger WHERE period_month=? AND status!='released' GROUP BY actor_kind,source ORDER BY units DESC LIMIT 100`).all(p.month),
      released_failures: db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE period_month=? AND status='released'`).get(p.month).n,
      open_reservations: db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE status='reserved' AND needs_reconciliation=0`).get().n,
      commercial_approvals: db.prepare(`SELECT operation,approved_by,approved_at,note FROM ai_usage_commercial_approvals ORDER BY operation`).all(),
      pending_reconciliation: db.prepare(`SELECT id,source,operation,provider,hold_reason,provider_request_id,created_at FROM ai_usage_ledger WHERE status='reserved' AND needs_reconciliation=1 ORDER BY created_at LIMIT 50`).all(),
      budgets: db.prepare(`SELECT scope,scope_id,operation,weekly_units,monthly_units,monthly_cost_ceiling_cents,status,set_by,approved_by,approved_at,note FROM ai_usage_budgets ORDER BY scope,scope_id`).all(),
      cost_basis: 'OPRUN cost estimates use Founder-activated provider rates or explicit zero-cost policies. Unknown costs remain unknown. Released reservations are excluded from estimated expenditure. Subscriber-funded charges are separate. Estimates are not reconciled provider invoices.',
      unrated_calls: db.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE period_month=? AND funding='oprun' AND rate_basis='unrated' AND status!='released'`).get(p.month).n,
      rate_proposals: db.prepare(`SELECT id,operation,provider,unit,microcents_per_unit,zero_cost_policy,source,proposed_by,created_at FROM ai_usage_rate_proposals WHERE status='proposed' ORDER BY created_at DESC LIMIT 100`).all(),
      by_operation: db.prepare(`SELECT operation,funding,COUNT(*) calls,SUM(CASE WHEN status='released' THEN 1 ELSE 0 END) failed,SUM(CASE WHEN counted=1 THEN units ELSE 0 END) counted_units,SUM(CASE WHEN status!='released' AND funding='oprun' THEN cost_estimate_microcents END) cost_microcents,
       COUNT(CASE WHEN status!='released' AND funding='oprun' THEN cost_estimate_microcents END) priced_calls,
       SUM(CASE WHEN status!='released' AND funding='oprun' AND cost_estimate_microcents IS NULL THEN 1 ELSE 0 END) unknown_cost_calls FROM ai_usage_ledger WHERE period_month=? GROUP BY operation,funding ORDER BY operation`).all(p.month),
      recent_failures: db.prepare(`SELECT l.created_at,l.organisation_id,COALESCE(o.display_name,o.name) business,l.operation,l.source,l.error FROM ai_usage_ledger l LEFT JOIN organisations o ON o.id=l.organisation_id WHERE l.status='released' ORDER BY l.created_at DESC LIMIT 25`).all(),
      anomalies: anomalies(p),
      remaining: db.prepare(`SELECT DISTINCT organisation_id FROM ai_usage_ledger WHERE organisation_id IS NOT NULL AND period_month=?`).all(p.month).map(({ organisation_id }) => {
        const r = entitlements ? entitlements.check(organisation_id, 'ai', { add: 0 }) : null;
        return { organisation_id, month_limit: r?.limit ?? null, month_used: r?.used ?? null, month_remaining: r && r.limit >= 0 ? Math.max(0, r.limit - (r.used ?? 0)) : null };
      }),
      by_member: db.prepare(`SELECT l.organisation_id,COALESCE(o.display_name,o.name) business,l.user_id,COALESCE(u.full_name,u.email) name,SUM(CASE WHEN l.period_week=? AND l.counted=1 THEN l.units ELSE 0 END) week_units,SUM(CASE WHEN l.counted=1 THEN l.units ELSE 0 END) month_units,SUM(l.cost_estimate_microcents) cost_microcents,
       COUNT(l.cost_estimate_microcents) priced_calls,
       SUM(CASE WHEN l.cost_estimate_microcents IS NULL THEN 1 ELSE 0 END) unknown_cost_calls FROM ai_usage_ledger l LEFT JOIN organisations o ON o.id=l.organisation_id LEFT JOIN users u ON u.id=l.user_id WHERE l.period_month=? AND l.user_id IS NOT NULL AND l.status!='released' AND l.funding='oprun' AND ${AI_ONLY} GROUP BY l.organisation_id,l.user_id ORDER BY month_units DESC LIMIT 50`).all(p.week, p.month),
      rates: db.prepare(`SELECT operation,provider,unit,microcents_per_unit,status,source,approved_by,approved_at FROM ai_usage_rates ORDER BY operation,provider`).all(),
      margin: { status: 'unverified', minimum_operating_margin: MINIMUM_OPERATING_MARGIN, reason: 'Recorded provider cost estimates alone do not establish total operating costs or verified operating margin.' },
    };
  }

  // Business owners and admins may cap their own staff (this only lowers spending, so it applies at once).
  function setMemberCap(org, userId, { weekly_units = null, monthly_units = null }, actorId) {
    const member = db.prepare(`SELECT 1 FROM memberships WHERE organisation_id=? AND user_id=?`).get(org, userId);
    if (!member) return { ok: false, status: 404, error: 'That person is not in this business.' };
    const clean = (v) => (v === null || v === undefined || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1000000 ? Number(v) : NaN);
    const w = clean(weekly_units), m = clean(monthly_units);
    if (Number.isNaN(w) || Number.isNaN(m)) return { ok: false, status: 400, error: 'Limits must be whole numbers or empty.' };
    const now = new Date().toISOString();
    if (w === null && m === null) { db.prepare(`DELETE FROM ai_usage_budgets WHERE scope='member' AND scope_id=? AND operation='text'`).run(org + ':' + userId); log(actorId, 'ai_usage.member_cap.removed', org, userId); return { ok: true, removed: true }; }
    db.prepare(`INSERT INTO ai_usage_budgets(id,scope,scope_id,operation,weekly_units,monthly_units,status,set_by,created_at,updated_at) VALUES (?,?,?,'text',?,?,'active',?,?,?)
      ON CONFLICT(scope,scope_id,operation) DO UPDATE SET weekly_units=excluded.weekly_units,monthly_units=excluded.monthly_units,status='active',set_by=excluded.set_by,updated_at=excluded.updated_at`)
      .run(crypto.randomUUID(), 'member', org + ':' + userId, w, m, actorId, now, now);
    log(actorId, 'ai_usage.member_cap.set', org, userId);
    return { ok: true };
  }

  // OPRUN CENTRAL: only the Founder may activate commercial quantities (plan budgets, platform, staff, cost ceilings).
  function setPlatformBudget({ scope, scope_id, operation = 'text', weekly_units = null, monthly_units = null, monthly_cost_ceiling_cents = null, status = 'proposed', note = null }, actor) {
    if (!['plan', 'platform', 'platform_staff', 'organisation'].includes(scope)) return { ok: false, status: 400, error: 'Unknown budget scope.' };
    if (!['active', 'proposed', 'disabled'].includes(status)) return { ok: false, status: 400, error: 'Unknown budget status.' };
    if (!BUDGET_OPERATIONS.includes(operation)) return { ok: false, status: 400, error: 'Unknown budget service.' };
    if (scope === 'platform' && String(scope_id) !== 'oprun') return { ok: false, status: 400, error: 'The platform budget is named oprun.' };
    const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : NaN);
    const w = num(weekly_units), m = num(monthly_units), c = num(monthly_cost_ceiling_cents);
    if ([w, m, c].some(Number.isNaN)) return { ok: false, status: 400, error: 'Quantities must be whole numbers or empty.' };
    if (operation === 'all' && (w != null || m != null)) return { ok: false, status: 400, error: 'A combined budget is a monthly cost ceiling only.' };
    if (status === 'active' && actor?.role !== 'founder') return { ok: false, status: 403, error: 'Only the Founder can activate an allowance.' };
    // Nobody else may switch off or replace a limit the Founder has put in force.
    if (actor?.role !== 'founder' && budget(scope, String(scope_id), operation)) return { ok: false, status: 403, error: 'Only the Founder can change an active allowance.' };
    // A plan's provider ceiling can never take more than a tenth of its price (the 90% operating margin rule).
    if (status === 'active' && scope === 'plan' && c != null) {
      let fee = null; try { fee = db.prepare('SELECT monthly_fee_cents f FROM subscription_plans WHERE id=?').get(String(scope_id))?.f; } catch { /* no plan table */ }
      if (fee > 0 && c > Math.floor(fee / 10)) return { ok: false, status: 400, error: `That ceiling is above 10% of the plan price (${Math.floor(fee / 10)} cents), which breaks the 90% margin rule.` };
    }
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO ai_usage_budgets(id,scope,scope_id,operation,weekly_units,monthly_units,monthly_cost_ceiling_cents,status,set_by,approved_by,approved_at,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(scope,scope_id,operation) DO UPDATE SET weekly_units=excluded.weekly_units,monthly_units=excluded.monthly_units,monthly_cost_ceiling_cents=excluded.monthly_cost_ceiling_cents,status=excluded.status,set_by=excluded.set_by,approved_by=excluded.approved_by,approved_at=excluded.approved_at,note=excluded.note,updated_at=excluded.updated_at`)
      .run(crypto.randomUUID(), scope, String(scope_id), operation, w, m, c, status, actor?.id || null, status === 'active' ? actor.id : null, status === 'active' ? now : null, note, now, now);
    log(actor?.id || 'unknown', 'ai_usage.budget.' + status + (operation === 'text' ? '' : '.' + operation), scope, String(scope_id));
    return { ok: true };
  }

  return { reserve, commit, release, hold, hasHeld, settleFailure, resolveHeld, reconcile, summary, platformSummary, setMemberCap, setPlatformBudget, setRate, setCommercialApproval, commercialApproved, dispatchAuthorised, periodKeys };
}

// Current qualification successor: historical acceptance preserved.
// Synthetic loopback text pricing only; no commercial approval.
import { seedSyntheticZeroRates } from '../../scripts/synthetic-rates.mjs';
// Claude independent PRG-05A acceptance (Checkpoint 039). Mandatory, bounded tests that add coverage the
// implementer's suite does not have: the optional AI ranking path on a real production-mode server against a
// loopback stand-in (gating, transmitted identifiers, malformed and failing output, owner revalidation, staleness,
// no side effects); interview state rules, legacy sessions, concurrency, correction history, tenant and role
// authority, and raw-answer exclusion; deterministic composition, malformed activities and jurisdictions; and proof
// that adaptive approval, AI ranking and rollback change no live tenant setting. No real AI provider is contacted.
// Run with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { MODULES } from '../../src/module-rules.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const IV = '/api/saas/onboarding/interview';
const WS = '/api/saas/workspace-configuration';
const AP = WS + '/adaptive-proposal';
const MODULE_KEYS = MODULES.map((m) => m.key);
// Markers placed in free-text answers; none may leave the interview store except where noted.
const MARK = { funding: 'MarkFundingQx7', reporting: 'MarkReportingQx7', structure: 'MarkStructureQx7', comms: 'MarkCommsQx7', help: 'MarkHelpQx7' };

function seedMember(dbPath, org, role, email) {
  const db = new Database(dbPath), now = new Date().toISOString(), uid = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role + ' member', 'x', 'x', now, now);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token };
}

// Every tenant-scoped row outside the workspace plan, the interview store and the audit log.
function liveState(dbPath, org) {
  const db = new Database(dbPath, { readonly: true });
  try {
    const skip = new Set(['workspace_configuration_revisions', 'onboarding_sessions', 'audit_logs', 'governance_ledger', 'user_sessions', 'rate_limits']);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all();
    const out = { organisation: db.prepare('SELECT * FROM organisations WHERE id=?').get(org) };
    for (const t of tables) {
      if (skip.has(t)) continue;
      const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
      if (!cols.includes('organisation_id')) continue;
      out[t] = db.prepare(`SELECT * FROM ${t} WHERE organisation_id=? ORDER BY rowid`).all(org);
    }
    // Lifecycle bookkeeping touches timestamps on any authenticated request; compare every other column.
    const quiet = (row) => row && Object.fromEntries(Object.entries(row).filter(([k]) => !/^(updated_at|last_seen_at|last_checked_at)$/.test(k)));
    for (const [k, v] of Object.entries(out)) out[k] = Array.isArray(v) ? v.map(quiet) : quiet(v);
    return out;
  } finally { db.close(); }
}

function client(server, owner) {
  const call = (method, url, body, actor = owner) => server.call(method, url, { body, cookie: actor.cookie });
  let session;
  const refresh = async () => { session = (await call('GET', IV)).json.session; return session; };
  const save = async (key, value, state = 'answered', actor = owner) => {
    if (!session) await refresh();
    const r = await call('PUT', `${IV}/answers/${key}`, { value, state, revision: session.revision }, actor);
    if (r.status === 200) session = r.json.session;
    return r;
  };
  const plan = async (actor = owner) => (await call('GET', AP, undefined, actor)).json;
  const approval = (p) => ({ expected_revision: p.current.revision, expected_context: p.current.context, proposal_token: p.proposal.proposal_token, consent: true });
  return { call, save, plan, approval, refresh, get session() { return session; } };
}

function aiStandIn() {
  const bodies = [];
  let mode = 'valid', release = null, gate = null;
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw || '{}');
    bodies.push(body);
    if (gate) await gate;
    const user = JSON.parse(body.messages.at(-1).content);
    const reply = (content, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content } }] })); };
    const reversed = [...user.modules].reverse();
    switch (mode) {
      case 'valid': return reply(JSON.stringify({ priorities: reversed }));
      case 'malformed': return reply('Here are my priorities: stock first');
      case 'extra': return reply(JSON.stringify({ priorities: reversed, grants: ['payments.approve'], approve_revision: true }));
      case 'unknown': return reply(JSON.stringify({ priorities: [...reversed, 'admin_console'] }));
      case 'unlisted': { const outside = MODULE_KEYS.filter((k) => !user.modules.includes(k)); return reply(JSON.stringify({ priorities: [outside[0] ?? 'not_a_module', ...user.modules.slice(1)] })); }
      case 'duplicate': return reply(JSON.stringify({ priorities: [reversed[0], reversed[0]] }));
      case 'empty': return reply('');
      case 'http500': res.writeHead(500); return res.end('{}');
      default: return reply('{}');
    }
  });
  return {
    server, bodies,
    set mode(m) { mode = m; },
    hold() { gate = new Promise((r) => { release = r; }); },
    release() { const r = release; gate = null; release = null; r?.(); },
  };
}

async function answerAll(c, { activities = 'services: Plumbing repairs\nproducts: Bathroom fittings\nhybrid: Hot water systems' } = {}) {
  for (const [k, v, st] of [
    ['funding', MARK.funding], ['reporting_needs', MARK.reporting], ['business_structure', MARK.structure],
    ['preferred_communication', MARK.comms], ['operating_jurisdictions', 'AU-WA, AU-NSW'],
    ['sensitive_requirements', 'personal-data, financial-data'], ['business_activities', activities],
  ]) {
    const r = await c.save(k, v, st);
    assert.equal(r.status, 200, `${k}: ${r.text}`);
  }
}

test('PRG-05A AI ranking: gated to production with the flag and a provider; sends only predefined identifiers; malformed or failing output falls back; owner and staleness rechecked; no side effects', { timeout: 240000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const ai = aiStandIn();
  await new Promise((r) => ai.server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => ai.server.close(r)));
  const provider = { AI_PROVIDER_BASE_URL: `http://127.0.0.1:${ai.server.address().port}/v1`, AI_PROVIDER_API_KEY: 'synthetic-local-key', AI_PROVIDER_MODEL: 'local-stand-in', FREE_AI_MODE: '0' };

  // Gating matrix: only production + flag + provider offers AI.
  for (const [label, env, expected] of [
    ['test mode with flag and provider', { NODE_ENV: 'test', OPRUN_ADAPTIVE_WORKSPACE_AI: '1', ...provider }, false],
    ['production without flag', { NODE_ENV: 'production', ...provider }, false],
    ['production with flag set to true', { NODE_ENV: 'production', OPRUN_ADAPTIVE_WORKSPACE_AI: 'true', ...provider }, false],
    ['production with flag and no provider', { NODE_ENV: 'production', OPRUN_ADAPTIVE_WORKSPACE_AI: '1', FREE_AI_MODE: '0' }, false],
  ]) {
    const s = await startServer(env);
    try {
      const o = await seedOwner(s, { email: 'gate@prg05a.example.test' });
      const c = client(s, o);
      await answerAll(c);
      const p = await c.plan();
      assert.equal(p.ai_available, expected, label);
      const r = await c.call('POST', AP + '/rank', { consent: true, proposal_token: p.proposal.proposal_token });
      assert.equal(r.status, 409, label + ': ranking refused when unavailable');
    } finally { await s.stop(); }
  }
  assert.equal(ai.bodies.length, 0, 'no provider request while AI is unavailable');

  const s = await startServer({ NODE_ENV: 'production', OPRUN_ADAPTIVE_WORKSPACE_AI: '1', ...provider });
  seedSyntheticZeroRates(s.dbPath, { operations: ['text'], providers: ['127.0.0.1'] });
  t.after(() => s.stop());
  const owner = await seedOwner(s, { email: 'ai-owner@prg05a.example.test' });
  const other = await seedOwner(s, { email: 'ai-other@prg05a.example.test' });
  const manager = seedMember(s.dbPath, owner.org, 'manager', 'ai-manager@prg05a.example.test');
  const staff = seedMember(s.dbPath, owner.org, 'staff', 'ai-staff@prg05a.example.test');
  const c = client(s, owner);
  await answerAll(c);
  let p = await c.plan();
  assert.equal(p.ai_available, true);
  const allowed = p.proposal.composition.modules.map((m) => m.key);
  assert.ok(allowed.length >= 2, 'several modules to rank');
  const before = liveState(s.dbPath, owner.org);
  const revisionsBefore = (await c.call('GET', WS + '/revisions')).json.revisions.length;
  const token = p.proposal.proposal_token;

  // Authority and consent.
  assert.equal((await c.call('POST', AP + '/rank', { proposal_token: token })).status, 400, 'consent required');
  assert.equal((await c.call('POST', AP + '/rank', { consent: true, proposal_token: token }, staff)).status, 403, 'staff refused');
  assert.equal((await c.call('POST', AP + '/rank', { consent: true, proposal_token: token }, manager)).status, 403, 'manager refused');
  assert.equal((await c.call('POST', AP + '/rank', { consent: true, proposal_token: token }, other)).status, 409, 'another tenant cannot use this token');
  assert.equal((await c.call('POST', AP + '/rank', { consent: true, proposal_token: token, modules: ['admin'] })).status, 400, 'extra request fields refused');
  assert.equal(ai.bodies.length, 0, 'refused requests reach no provider');

  // Valid ranking: the AI order is returned and labelled, and only predefined identifiers were sent.
  ai.mode = 'valid';
  let r = await c.call('POST', AP + '/rank', { consent: true, proposal_token: token });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.source, r.json.priorities], ['ai_review', [...allowed].reverse()]);
  assert.equal(ai.bodies.length, 1);
  const sent = ai.bodies[0];
  assert.equal(sent.messages.length, 2, 'system and one user message; no remembered history');
  const payload = JSON.parse(sent.messages[1].content);
  assert.deepEqual(Object.keys(payload).sort(), ['models', 'modules']);
  assert.deepEqual(payload.modules, allowed);
  assert.ok(payload.modules.every((k) => MODULE_KEYS.includes(k)));
  assert.ok(payload.models.every((k) => ['services', 'products', 'hybrid'].includes(k)));
  const wire = JSON.stringify(sent);
  for (const v of [...Object.values(MARK), 'Plumbing repairs', 'Bathroom fittings', 'Hot water systems', 'AU-WA', 'personal-data', owner.org, owner.uid]) {
    assert.ok(!wire.includes(v), `provider request carries no interview, tenant or user data (${v})`);
  }

  // Unusable output always falls back to the deterministic order.
  for (const mode of ['malformed', 'extra', 'unknown', 'unlisted', 'duplicate', 'empty', 'http500']) {
    ai.mode = mode;
    r = await c.call('POST', AP + '/rank', { consent: true, proposal_token: token });
    assert.equal(r.status, 200, `${mode}: ${r.text}`);
    assert.deepEqual([r.json.source, r.json.priorities], ['workspace_rules', allowed], `${mode} falls back`);
  }

  // Ownership is rechecked after the provider answers.
  ai.mode = 'valid';
  const expected_demotion = ai.bodies.length + 1;
  ai.hold();
  let pending = c.call('POST', AP + '/rank', { consent: true, proposal_token: token });
  for (let i = 0; i < 50 && ai.bodies.length < expected_demotion; i++) await new Promise((x) => setTimeout(x, 50));
  assert.equal(ai.bodies.length, expected_demotion, 'provider received the held demotion request');
  { const db = new Database(s.dbPath); db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid); db.close(); }
  ai.release();
  assert.equal((await pending).status, 403, 'demoted during the provider call');
  { const db = new Database(s.dbPath); db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid); db.close(); }

  // An interview change during the provider call makes the ranking stale.
  const expected_staleness = ai.bodies.length + 1;
  ai.hold();
  pending = c.call('POST', AP + '/rank', { consent: true, proposal_token: token });
  for (let i = 0; i < 50 && ai.bodies.length < expected_staleness; i++) await new Promise((x) => setTimeout(x, 50));
  assert.equal(ai.bodies.length, expected_staleness, 'provider received the held staleness request');
  const managerClient = client(s, owner);
  await managerClient.refresh();
  assert.equal((await managerClient.save('help_wanted', MARK.help, 'answered', manager)).status, 200, 'manager may edit the interview');
  ai.release();
  assert.equal((await pending).status, 409, 'stale after an interview change');
  assert.equal((await c.call('POST', AP + '/rank', { consent: true, proposal_token: token })).status, 409, 'old token refused');

  // Ranking changed nothing: no revision, no live setting, no AI text in audit logs.
  assert.equal((await c.call('GET', WS + '/revisions')).json.revisions.length, revisionsBefore, 'ranking creates no revision');
  const after = liveState(s.dbPath, owner.org);
  delete before.organisation.updated_at; delete after.organisation.updated_at;
  // Financial accounting is permitted; business-state mutations are not.
  const accounting = after.ai_usage_ledger;
  const events = after.usage_events;

  assert.deepEqual(before.ai_usage_ledger, []);
  assert.deepEqual(before.usage_events, []);

  assert.equal(events.length, 8, 'exact committed allowance events');

  const logical = accounting.filter(
    r => r.rate_basis === 'allowance'
  );

  const attempts = accounting.filter(
    r => r.rate_basis === 'zero_policy'
  );

  assert.equal(
    logical.length + attempts.length,
    accounting.length,
    'no unexpected accounting categories'
  );

  for (const row of accounting) {
    assert.equal(row.organisation_id, owner.org);
    assert.equal(row.user_id, owner.uid);
    assert.equal(row.operation, 'text');
    assert.equal(row.funding, 'oprun');
    assert.equal(row.provider, '127.0.0.1');
    assert.equal(row.actor_kind, 'member');
  }

  const committed = logical.filter(
    r => r.status === 'committed'
  );

  assert.equal(committed.length, events.length);

  assert.deepEqual(
    committed.map(r => r.usage_event_id).sort(),
    events.map(r => r.id).sort(),
    'exact one-to-one allowance attribution'
  );

  for (const row of committed) {
    assert.equal(row.counted, 1);
    assert.equal(row.units, 1);
    assert.equal(row.owns_usage_event, 1);
    assert.equal(row.needs_reconciliation, 0);
    assert.ok(row.settled_at);
  }

  for (const row of logical.filter(
    r => r.status !== 'committed'
  )) {
    assert.equal(row.status, 'released');
    assert.equal(row.counted, 0);
    assert.ok(row.settled_at);
  }

  for (const row of attempts) {
    assert.equal(row.counted, 0);
    assert.equal(row.units, 0);
    assert.equal(row.owns_usage_event, 0);
    assert.equal(row.cost_estimate_microcents, 0);
    assert.equal(row.rate_id, 'synthetic-text-127.0.0.1');

    if (row.status === 'reserved') {
      assert.equal(row.needs_reconciliation, 1);
      assert.ok(row.hold_reason);
    } else {
      assert.ok(['committed', 'released'].includes(row.status));
      assert.ok(row.settled_at);
    }
  }

  for (const event of events) {
    assert.equal(event.organisation_id, owner.org);
    assert.equal(event.kind, 'ai');
  }

  console.log('AI ACCOUNTING:', JSON.stringify({
    allowanceEvents: events.length,
    logicalRequests: logical.length,
    providerAttempts: attempts.length,
    committed: accounting.filter(r => r.status === 'committed').length,
    released: accounting.filter(r => r.status === 'released').length,
    held: accounting.filter(r => r.status === 'reserved').length
  }));

  delete before.ai_usage_ledger;
  delete after.ai_usage_ledger;
  delete before.usage_events;
  delete after.usage_events;

  assert.deepEqual(after, before,
    'ranking changes no business-state tenant row');
  const db = new Database(s.dbPath, { readonly: true });
  try {
    const audit = JSON.stringify(db.prepare('SELECT action,metadata_json FROM audit_logs WHERE organisation_id=?').all(owner.org));
    for (const v of Object.values(MARK)) assert.ok(!audit.includes(v), 'no raw answer in audit logs');
    assert.ok(!audit.includes('ai_review'), 'AI suggestions are not persisted');
    const ledger = db.prepare('SELECT event_type FROM governance_ledger WHERE organisation_id=?').pluck().all(owner.org);
    assert.ok(ledger.every((e) => !/rank|ai_|workspace/i.test(e)), 'ranking writes no ledger event: ' + ledger.join(','));
    assert.equal(verifyAuditChain(db).ok, true);
  } finally { db.close(); }

  // AI output cannot approve: approval still needs the owner, consent and a current token.
  p = await c.plan();
  const ap = await c.call('POST', AP + '/approve', c.approval(p));
  assert.equal(ap.status, 201, ap.text);
  assert.equal(ap.json.metadata.composition.modules.map((m) => m.key).join(), allowed.join(), 'approved plan keeps the deterministic order');
});

test('PRG-05A interview, composition and approval integrity: state rules, legacy sessions, concurrency, correction history, authority, raw-answer exclusion, determinism, malformed input, no live changes, audited rollback', { timeout: 240000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const s = await startServer();
  t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'a@prg05a.example.test', business: 'Tenant A' });
  const B = await seedOwner(s, { email: 'b@prg05a.example.test', business: 'Tenant B' });
  const legacy = await seedOwner(s, { email: 'legacy@prg05a.example.test', business: 'Legacy' });
  const staff = seedMember(s.dbPath, A.org, 'staff', 'staff@prg05a.example.test');
  const admin = seedMember(s.dbPath, A.org, 'admin', 'admin@prg05a.example.test');
  const a = client(s, A), b = client(s, B);
  {
    const db = new Database(s.dbPath);
    db.prepare("UPDATE organisations SET country='AU',address_state='WA',modules_json=? WHERE id=?").run('{"modules":{"stock":false,"hiring":true},"custom_marker":"keep"}', A.org);
    // A custom staff policy with every grant revoked must survive approvals and rollback unchanged.
    const member = db.prepare('SELECT created_at FROM memberships WHERE organisation_id=? AND user_id=?').get(A.org, staff.uid);
    db.prepare("INSERT INTO staff_access_policies(organisation_id,user_id,membership_created_at,mode,grants_json,revision,updated_by,updated_at) VALUES (?,?,?,'custom','[]',2,?,?)")
      .run(A.org, staff.uid, member.created_at, A.uid, new Date().toISOString());
    db.close();
  }

  // ---- state rules ----
  assert.equal((await a.save('funding', '', 'answered')).status, 400, 'answered needs text');
  assert.equal((await a.save('funding', 'some text', 'unknown')).status, 400, 'unknown carries no text');
  assert.equal((await a.save('funding', 'some text', 'conflicting')).status, 400, 'conflicting carries no text');
  assert.equal((await a.save('business', '', 'skipped')).status, 400, 'a required question cannot be skipped');
  assert.equal((await a.save('funding', '', 'maybe')).status, 400, 'unknown state refused');
  assert.equal((await a.save('business', '', 'unknown')).status, 200, 'a required question may be unknown');
  await a.refresh();
  assert.ok(a.session.missing_required.includes('business'), 'unknown required answer stays missing');
  assert.equal(a.session.answers.business.state, 'unknown');

  // ---- correction history: state transitions recorded, capped at five ----
  for (const v of ['Harbour One', 'Harbour Two', 'Harbour Three', 'Harbour Four', 'Harbour Five', 'Harbour Six']) assert.equal((await a.save('business', v)).status, 200);
  await a.refresh();
  assert.equal(a.session.answers.business.corrections, 5, 'history keeps the last five');
  assert.equal(a.session.answers.business.state, 'answered');
  assert.ok(!a.session.missing_required.includes('business'));

  // ---- concurrency: one of two writes on the same revision wins ----
  const rev = a.session.revision;
  const [x, y] = await Promise.all([
    a.call('PUT', IV + '/answers/funding', { value: 'Grant A', state: 'answered', revision: rev }),
    a.call('PUT', IV + '/answers/funding', { value: 'Grant B', state: 'answered', revision: rev }),
  ]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  await a.refresh();

  // ---- credentials and sensitive categories ----
  const fake = (...parts) => parts.join('');
  for (const secret of [fake('sk', '_live_', 'a1B2c3D4e5F6g7H8'), fake('rk', '_test_', 'a1B2c3D4e5F6g7H8'), fake('wh', 'sec_', 'a1B2c3D4e5F6g7H8'), fake('AK', 'IA', 'ABCDEFGHIJKLMNOP'), fake('-----BEGIN ', 'RSA PRIVATE KEY-----')]) {
    assert.equal((await a.save('tools', `We use ${secret} for billing`)).status, 400, 'credential refused');
  }
  assert.equal((await a.save('sensitive_requirements', 'health-data, Jane Citizen file 123')).status, 400, 'case detail refused');
  assert.equal((await a.save('sensitive_requirements', 'none')).status, 200);

  // ---- authority: staff cannot read or answer; admin may answer but not see or approve plans; other tenants isolated ----
  assert.equal((await a.call('PUT', IV + '/answers/funding', { value: 'x', state: 'answered', revision: a.session.revision }, staff)).status, 403);
  assert.equal((await a.call('GET', AP, undefined, staff)).status, 403);
  assert.equal((await a.call('GET', AP, undefined, admin)).status, 403);
  assert.equal((await a.call('GET', WS + '/revisions', undefined, admin)).status, 403);

  // ---- full answers, determinism across reads and tenants ----
  await answerAll(a);
  await answerAll(b);
  const p1 = await a.plan(), p2 = await a.plan(), pb = await b.plan();
  assert.equal(p1.proposal.proposal_token, p2.proposal.proposal_token, 'same answers give the same token');
  assert.deepEqual(p1.proposal.composition, p2.proposal.composition, 'composition is deterministic');
  assert.notEqual(p1.proposal.proposal_token, pb.proposal.proposal_token, 'tokens are tenant-bound');
  assert.deepEqual(pb.proposal.composition.models, p1.proposal.composition.models, 'same activities compose identically for another tenant');
  assert.deepEqual(pb.proposal.composition.modules.map((m) => [m.key, m.recommended_for.length, m.mixed]), p1.proposal.composition.modules.map((m) => [m.key, m.recommended_for.length, m.mixed]));
  const comp = p1.proposal.composition;
  assert.equal(new Set(comp.modules.map((m) => m.key)).size, comp.modules.length, 'shared modules appear once');
  assert.ok(comp.modules.every((m) => m.recommended_for.length >= 1 && m.recommended_for.every((k) => comp.models.some((x) => x.pack_key === k))), 'each recommendation names supporting activities');
  assert.equal(comp.regulated_capabilities, 'restricted');
  assert.ok(comp.integrations.every((i) => i.eligibility === 'requires_verification'));
  assert.ok(comp.unresolved.some((u) => u.key === 'workflow_composition'), 'mixed models are flagged, not merged into the live pipeline');
  for (const region of ['WA', 'NSW']) assert.ok(comp.jurisdictions.some((j) => j.country === 'AU' && j.region === region), `AU-${region} listed`);

  // ---- tokens are tenant-bound and cannot be replayed across tenants ----
  assert.equal((await b.call('POST', AP + '/approve', { ...a.approval(p1), expected_revision: pb.current.revision, expected_context: pb.current.context })).status, 409, 'A token refused for B');
  assert.equal((await a.call('POST', AP + '/approve', { ...a.approval(p1), configuration: { packs: [], activities: [] } })).status, 400, 'client configuration refused with a proposal');
  assert.equal((await a.call('POST', AP + '/approve', { ...a.approval(p1), proposal_token: 'f'.repeat(64) })).status, 409, 'forged token refused');
  assert.equal((await a.call('POST', AP + '/approve', a.approval(p1), admin)).status, 403, 'admin cannot approve');

  // ---- approval changes no live setting ----
  const live0 = liveState(s.dbPath, A.org);
  assert.deepEqual(live0.staff_access_policies.map((r) => [r.user_id, r.mode, r.grants_json]), [[staff.uid, 'custom', '[]']], 'revoked policy present before approval');
  const approved = await a.call('POST', AP + '/approve', a.approval(p1));
  assert.equal(approved.status, 201, approved.text);
  assert.equal((await a.call('POST', AP + '/approve', a.approval(p1))).status, 409, 'the same proposal cannot be approved twice');
  const strip = (st) => { const c2 = structuredClone(st); delete c2.organisation.updated_at; return c2; };
  assert.deepEqual(strip(liveState(s.dbPath, A.org)), strip(live0), 'approval changes no module, pipeline, permission, policy or provider row');

  // ---- raw answers stay out of revision metadata, audit logs and exports; activity labels are the only plan text ----
  {
    const db = new Database(s.dbPath, { readonly: true });
    try {
      const revs = db.prepare('SELECT metadata_json, configuration_json FROM workspace_configuration_revisions WHERE organisation_id=?').all(A.org);
      const audit = JSON.stringify(db.prepare('SELECT metadata_json FROM audit_logs WHERE organisation_id=?').all(A.org));
      for (const v of Object.values(MARK)) {
        assert.ok(!revs.some((r) => r.metadata_json.includes(v) || r.configuration_json.includes(v)), `revision excludes ${v}`);
        assert.ok(!audit.includes(v), `audit excludes ${v}`);
      }
      assert.ok(!revs.some((r) => r.metadata_json.includes('Plumbing repairs')), 'activity labels are not in metadata');
      assert.ok(revs.some((r) => r.configuration_json.includes('Plumbing repairs')), 'activity labels form the approved plan');
      assert.ok(!audit.includes('personal-data') && !audit.includes('AU-NSW'), 'sensitive codes and jurisdictions are not audited');
      assert.equal(verifyAuditChain(db).ok, true);
    } finally { db.close(); }
    const ex = await a.call('GET', '/api/saas/data-export');
    assert.equal(ex.status, 200, ex.text);
    const text = JSON.stringify(ex.json);
    for (const v of Object.values(MARK)) assert.ok(!text.includes(v), `export excludes interview free text ${v}`);
    assert.ok(!text.includes(B.org), 'export is tenant-pure');
  }

  // ---- malformed activities and jurisdictions ----
  for (const [label, value] of [
    ['missing prefix', 'Plumbing repairs'], ['email address', 'services: contact me at a@b.example'], ['long number', 'services: Account 1234567'],
    ['markup', 'services: <b>Plumbing</b>'], ['duplicate', 'services: Plumbing repairs\nproducts: plumbing repairs'],
    ['NFKC duplicate', 'services: Café catering\nservices: Café catering'], ['thirteen lines', Array.from({ length: 13 }, (_, i) => `services: Line ${i}`).join('\n')],
  ]) {
    assert.equal((await a.save('business_activities', value)).status, 200, label);
    const p = await a.plan();
    assert.ok(p.proposal.composition.unresolved.some((u) => u.key === 'business_activities'), `${label} needs review`);
    assert.equal((await a.call('POST', AP + '/approve', a.approval(p))).status, 400, `${label} cannot be approved`);
  }
  assert.equal((await a.save('business_activities', 'services: Plumbing repairs')).status, 200);
  assert.equal((await a.save('operating_jurisdictions', 'ZZ, AU-XX, Australia, au-wa')).status, 200);
  const pj = await a.plan();
  const j = pj.proposal.composition.jurisdictions;
  assert.ok(j.some((x) => x.status === 'unknown'), 'free text is unknown');
  assert.ok(j.some((x) => x.country === 'ZZ' && x.status !== 'reference_available'), 'an unknown country has no reference');
  assert.ok(j.some((x) => x.country === 'AU' && x.region === 'XX' && x.status !== 'reference_available'), 'an unknown region has no reference');
  assert.ok(!JSON.stringify(pj.proposal.composition).match(/licen[cs]e(d|_required)|approved_regulator|eligible\b/i), 'no invented regulatory or licensing decision');

  // ---- legacy session written before state existed ----
  {
    const db = new Database(s.dbPath), now = new Date().toISOString();
    db.prepare("INSERT INTO onboarding_sessions(organisation_id,answers_json,step,status,revision,started_at,updated_at) VALUES (?,?,?,?,?,?,?)")
      .run(legacy.org, JSON.stringify({ business: { value: 'Legacy Plumbing', source: 'text', updated_at: now, history: [] }, business_activities: { value: 'services: Legacy repairs', source: 'text', updated_at: now } }), 2, 'in_progress', 4, now, now);
    db.close();
  }
  const l = client(s, legacy);
  await l.refresh();
  assert.equal(l.session.answers.business.state, 'answered', 'legacy answers read as answered');
  assert.equal(l.session.revision, 4);
  assert.equal(l.session.step, 2, 'legacy cursor resumes');
  const lp = await l.plan();
  assert.deepEqual(lp.proposal.composition.models.map((m) => m.model), ['services']);

  // ---- rollback is audited, appends history and still changes no live setting ----
  const p3 = await a.plan();
  assert.equal((await a.call('POST', AP + '/approve', a.approval(p3))).status, 201);
  const head = (await a.call('GET', WS)).json;
  const live1 = liveState(s.dbPath, A.org);
  const rb = await a.call('POST', WS + '/rollback', { expected_revision: head.revision, expected_context: head.context, target_revision: 1 });
  assert.equal(rb.status, 201, rb.text);
  assert.equal(rb.json.restored_from, 1);
  assert.deepEqual(strip(liveState(s.dbPath, A.org)), strip(live1), 'rollback changes no live row');
  const revs = (await a.call('GET', WS + '/revisions')).json.revisions;
  assert.deepEqual(revs.map((r) => [r.revision, r.restored_from]), [[3, 1], [2, null], [1, null]]);
  {
    const db = new Database(s.dbPath, { readonly: true });
    try {
      const actions = db.prepare("SELECT action FROM audit_logs WHERE organisation_id=? AND action LIKE 'workspace.%' ORDER BY rowid").pluck().all(A.org);
      assert.deepEqual(actions, ['workspace.configuration_approved', 'workspace.configuration_approved', 'workspace.configuration_rolled_back']);
    } finally { db.close(); }
    const w = new Database(s.dbPath);
    try {
      assert.throws(() => w.prepare('UPDATE workspace_configuration_revisions SET approved_by=? WHERE organisation_id=?').run('x', A.org), 'history cannot be edited');
      assert.throws(() => w.prepare('DELETE FROM workspace_configuration_revisions WHERE organisation_id=?').run(A.org), 'history cannot be deleted');
    } finally { w.close(); }
  }
});

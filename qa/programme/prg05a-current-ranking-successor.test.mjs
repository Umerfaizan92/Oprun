// Current qualification successor: historical acceptance preserved.
// Synthetic loopback text pricing only; no commercial approval.
import { seedSyntheticZeroRates } from '../../scripts/synthetic-rates.mjs';
// Claude independent PRG-05A reacceptance (Checkpoint 041). Mandatory positive tests for the Checkpoint 040
// corrections: D1-A/D1-B consent integrity (including an upgrade from the original 2c206a3 server's revisions),
// L2 multilingual separators, SEC-01 credential handling without echo, AI-01 empty-ranking fallback, AI-02 quotas,
// lease and deadline on real production-mode servers sharing SQLite (loopback AI stand-ins only), and LOC-01
// catalogue coverage. Run with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; set OPRUN_PRG05A_ORIGINAL_TREE to a
// detached checkout of 2c206a39fff174d59c8db74280201cf2f9794aa4 sharing the installed dependencies.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { createWorkspaceRankingLimit } from '../../src/workspace-ranking-limit.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const IV = '/api/saas/onboarding/interview';
const WS = '/api/saas/workspace-configuration';
const AP = WS + '/adaptive-proposal';
const ORIGINAL = '2c206a39fff174d59c8db74280201cf2f9794aa4';

function client(server, o) {
  const call = (m, u, b, actor = o) => server.call(m, u, { body: b, cookie: actor.cookie });
  let session;
  const refresh = async () => { session = (await call('GET', IV)).json.session; return session; };
  const save = async (k, v, state = 'answered') => {
    if (!session) await refresh();
    const r = await call('PUT', `${IV}/answers/${k}`, { value: v, state, revision: session.revision });
    if (r.status === 200) session = r.json.session;
    else if (r.status === 409) await refresh();
    return r;
  };
  const plan = async () => { const r = await call('GET', AP); assert.equal(r.status, 200, r.text); return r.json; };
  const approval = (p) => ({ expected_revision: p.current.revision, expected_context: p.current.context, proposal_token: p.proposal.proposal_token, consent: true });
  const approve = async (p) => call('POST', AP + '/approve', approval(p));
  const head = async () => (await call('GET', WS)).json;
  return { call, save, plan, approval, approve, head, refresh };
}
const labels = (cfg) => cfg.activities.map((a) => a.label).sort();
const statuses = (p) => Object.fromEntries(p.proposal.changes.map((c) => [c.label, c.status]));

function seedMember(dbPath, org, role, email) {
  const db = new Database(dbPath), now = new Date().toISOString(), uid = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role, 'x', 'x', now, now);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token };
}

function liveRows(dbPath, org) {
  const db = new Database(dbPath, { readonly: true });
  try {
    const skip = new Set(['workspace_configuration_revisions', 'onboarding_sessions', 'audit_logs', 'governance_ledger', 'user_sessions', 'rate_limits', 'workspace_ranking_limits']);
    const quiet = (r) => r && Object.fromEntries(Object.entries(r).filter(([k]) => !/^(updated_at|last_seen_at|last_checked_at)$/.test(k)));
    const out = { organisation: quiet(db.prepare('SELECT * FROM organisations WHERE id=?').get(org)) };
    for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all()) {
      if (skip.has(t) || !db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === 'organisation_id')) continue;
      out[t] = db.prepare(`SELECT * FROM ${t} WHERE organisation_id=? ORDER BY rowid`).all(org).map(quiet);
    }
    return out;
  } finally { db.close(); }
}

// ---------------------------------------------------------------- D1-A / D1-B
test('D1: displayed proposal, token and saved revision are one plan; removal, correction, manual retention, skipped/unknown/conflicting, capacity recovery, rollback, stale and cross-tenant tokens; live and operational rows preserved', { timeout: 240000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const s = await startServer();
  t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'd1-a@reaccept.example.test' });
  const B = await seedOwner(s, { email: 'd1-b@reaccept.example.test' });
  const a = client(s, A), b = client(s, B);
  // Operational records that must survive activity removal.
  { const db = new Database(s.dbPath), now = new Date().toISOString();
    db.prepare("INSERT INTO work_orders(id,organisation_id,title,start_at,required_skills,status,price_cents,paid_cents,created_at,updated_at) VALUES (?,?,?,?,'[]','completed',5000,5000,?,?)").run(crypto.randomUUID(), A.org, 'Retail supplies delivery', now, now, now);
    db.close(); }

  // Plan identity: what is shown, hashed and saved is the same object.
  const assertSaved = async (p, response) => {
    assert.equal(response.status, 201, response.text);
    assert.deepEqual(response.json.configuration, p.proposal.configuration, 'saved configuration equals the displayed proposal configuration');
    assert.deepEqual(response.json.metadata.composition, p.proposal.composition, 'saved composition equals the displayed composition');
    const shown = new Set(p.proposal.changes.filter((c) => c.status !== 'removed').map((c) => c.label));
    assert.deepEqual([...shown].sort(), labels(response.json.configuration), 'every saved activity was shown as kept or added');
    for (const c of p.proposal.changes.filter((x) => x.status === 'removed')) assert.ok(!labels(response.json.configuration).includes(c.label), 'removed activities are not saved');
  };

  assert.equal((await a.save('business_activities', 'services: Plumbing repairs\nproducts: Retail supplies')).status, 200);
  let p = await a.plan();
  assert.equal(p.proposal.proposal_token, (await a.plan()).proposal.proposal_token, 'stable token');
  assert.deepEqual(statuses(p), { 'Plumbing repairs': 'added', 'Retail supplies': 'added' });
  const live0 = liveRows(s.dbPath, A.org);
  await assertSaved(p, await a.approve(p));

  // Removal (the original D1-A case) and correction.
  assert.equal((await a.save('business_activities', 'services: Plumbing repairs')).status, 200);
  p = await a.plan();
  assert.deepEqual(statuses(p), { 'Plumbing repairs': 'retained', 'Retail supplies': 'removed' });
  await assertSaved(p, await a.approve(p));
  assert.equal((await a.save('business_activities', 'hybrid: Plumbing repairs\nservices: Gas fitting')).status, 200);
  p = await a.plan();
  assert.deepEqual(statuses(p), { 'Plumbing repairs': 'changed', 'Gas fitting': 'added' });
  await assertSaved(p, await a.approve(p));
  assert.deepEqual(liveRows(s.dbPath, A.org), live0, 'no live setting or operational record changed by additions or removals');

  // Stale and cross-tenant tokens; concurrent approval.
  assert.equal((await a.save('help_wanted', 'Quotes and scheduling')).status, 200);
  const stale = p;
  assert.equal((await a.approve(stale)).status, 409, 'stale token refused');
  p = await a.plan();
  assert.equal((await b.call('POST', AP + '/approve', a.approval(p))).status, 409, 'cross-tenant token refused');
  assert.equal((await b.call('GET', WS + '/revisions/1')).status, 404, 'another tenant cannot read revisions');
  const [r1, r2] = await Promise.all([a.approve(p), a.approve(p)]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);

  // Manual approval: a manually authored activity is never removed by the interview.
  let h = await a.head();
  const manual = structuredClone(h.configuration);
  manual.packs.push({ key: 'showroom', label: 'Showroom', industry: 'custom', provider_references: [] });
  manual.activities.push({ key: 'showroom', label: 'Showroom', pack_key: 'showroom' });
  const m = await a.call('POST', WS + '/approve', { expected_revision: h.revision, expected_context: h.context, configuration: manual });
  assert.equal(m.status, 201, m.text);
  // After a manual approval, attribution resets: nothing is interview-managed until the interview adds it again.
  assert.equal((await a.save('business_activities', 'services: Plumbing repairs\nservices: Mobile repairs')).status, 200);
  p = await a.plan();
  const st = statuses(p);
  assert.equal(st.Showroom, 'retained', 'manual activity retained');
  assert.equal(st['Gas fitting'], 'retained', 'attribution reset by manual approval: not removed, but shown');
  assert.equal(st['Mobile repairs'], 'added');
  await assertSaved(p, await a.approve(p));
  // Mixed: removing an interview-managed activity keeps the manual one.
  assert.equal((await a.save('business_activities', 'services: Plumbing repairs')).status, 200);
  p = await a.plan();
  assert.equal(statuses(p)['Mobile repairs'], 'removed');
  assert.equal(statuses(p).Showroom, 'retained');
  await assertSaved(p, await a.approve(p));

  // Unknown and conflicting require review and remove nothing; skipped removes only interview-managed activities.
  for (const state of ['unknown', 'conflicting']) {
    assert.equal((await a.save('business_activities', '', state)).status, 200);
    p = await a.plan();
    assert.ok(!p.proposal.changes.some((c) => c.status === 'removed'), `${state} removes nothing`);
    assert.equal((await a.approve(p)).status, 400, `${state} cannot be approved`);
  }
  assert.equal((await a.save('business_activities', 'services: Mobile repairs')).status, 200);
  assert.equal((await a.approve(await a.plan())).status, 201);
  assert.equal((await a.save('business_activities', '', 'skipped')).status, 200);
  p = await a.plan();
  assert.equal(statuses(p)['Mobile repairs'], 'removed', 'skipped clears interview-managed activities');
  assert.equal(statuses(p).Showroom, 'retained', 'skipped keeps manual activities');
  await assertSaved(p, await a.approve(p));

  // Rollback inherits the target's attribution; a later correction removes only what that revision attributed.
  h = await a.head();
  const rb = await a.call('POST', WS + '/rollback', { expected_revision: h.revision, expected_context: h.context, target_revision: 1 });
  assert.equal(rb.status, 201, rb.text);
  assert.deepEqual(labels(rb.json.configuration), ['Plumbing repairs', 'Retail supplies']);
  assert.equal((await a.save('business_activities', 'services: Plumbing repairs')).status, 200);
  p = await a.plan();
  assert.equal(statuses(p)['Retail supplies'], 'removed');
  await assertSaved(p, await a.approve(p));

  // Capacity recovery: 24 interview-managed activities can be replaced.
  for (const round of [0, 1]) {
    assert.equal((await a.save('business_activities', Array.from({ length: 12 }, (_, i) => `services: Cap ${round}-${i}`).join('\n'))).status, 200);
    p = await a.plan();
    if (round === 1) assert.ok(p.proposal.changes.filter((c) => c.status === 'removed').length >= 12, 'earlier set removed');
    await assertSaved(p, await a.approve(p));
  }
  const many = Array.from({ length: 12 }, (_, i) => `services: Fresh ${i}`).join('\n');
  assert.equal((await a.save('business_activities', many)).status, 200);
  p = await a.plan();
  assert.ok(p.proposal.can_approve !== false, 'replacement is approvable');
  await assertSaved(p, await a.approve(p));

  assert.deepEqual(liveRows(s.dbPath, A.org), live0, 'live settings and operational records unchanged throughout');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

test('D1 upgrade: revisions written by the original 2c206a3 server (no provenance) are attributed from lineage; a manual activity later typed into the interview is never removed', { timeout: 240000 }, async (t) => {
  const original = process.env.OPRUN_PRG05A_ORIGINAL_TREE;
  assert.ok(original && fs.existsSync(path.join(original, 'src', 'workspace-composition.js')), 'OPRUN_PRG05A_ORIGINAL_TREE is required');
  assert.equal(spawnSync('git', ['-C', original, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim(), ORIGINAL);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prg05a-upgrade-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'db.sqlite');
  const old = await import(path.join(original, 'scripts', 'test-server.mjs'));
  const oldSession = await import(path.join(original, 'scripts', 'visual', 'session.mjs'));
  const o1 = await old.startServer({ DATABASE_PATH: dbPath });
  let A;
  try {
    A = await oldSession.seedOwner({ ...o1, dbPath }, { email: 'upgrade@reaccept.example.test' });
    const c = client(o1, A);
    // rev1 manual: Showroom; rev2 adaptive: Plumbing + Retail (+ Showroom typed in the interview);
    // rev3 adaptive after removing Retail (the original server keeps it: D1-A).
    let h = (await c.call('GET', WS)).json;
    const m = await c.call('POST', WS + '/approve', { expected_revision: h.revision, expected_context: h.context, configuration: { packs: [{ key: 'showroom', label: 'Showroom', industry: 'custom', provider_references: [] }], activities: [{ key: 'showroom', label: 'Showroom', pack_key: 'showroom' }] } });
    assert.equal(m.status, 201, m.text);
    assert.equal((await c.save('business_activities', 'services: Plumbing repairs\nproducts: Retail supplies\nservices: Showroom')).status, 200);
    assert.equal((await c.approve(await c.plan())).status, 201);
    assert.equal((await c.save('business_activities', 'services: Plumbing repairs\nservices: Showroom')).status, 200);
    const r3 = await c.approve(await c.plan());
    assert.equal(r3.status, 201);
    assert.deepEqual(labels(r3.json.configuration), ['Plumbing repairs', 'Retail supplies', 'Showroom'], 'original server retained Retail (D1-A)');
    assert.equal(r3.json.metadata.composition.managed_activities, undefined, 'no provenance on original revisions');
  } finally { await o1.stop(); }

  const n = await startServer({ DATABASE_PATH: dbPath });
  try {
    const c = client(n, A);
    assert.equal((await c.save('business_activities', 'services: Plumbing repairs')).status, 200, 'owner now removes Showroom from the interview');
    const p = await c.plan();
    const st = statuses(p);
    assert.equal(st['Retail supplies'], 'removed', 'activity introduced by an original adaptive revision is attributed and removable');
    assert.equal(st.Showroom, 'retained', 'manual activity typed into the interview later is never removed by inferred provenance');
    assert.equal(st['Plumbing repairs'], 'retained');
    const r = await c.approve(p);
    assert.equal(r.status, 201, r.text);
    assert.deepEqual(labels(r.json.configuration), ['Plumbing repairs', 'Showroom']);
    assert.deepEqual(r.json.configuration, p.proposal.configuration);
    assert.deepEqual(r.json.metadata.composition.managed_activities, p.proposal.composition.managed_activities, 'provenance is now explicit');
    assert.ok(!r.json.metadata.composition.managed_activities.includes('showroom'));
  } finally { await n.stop(); }
});

// ---------------------------------------------------------------- L2
test('L2: Arabic and ASCII commas, mixed separators and Unicode whitespace; internal punctuation kept; malformed input still refused; unsupported jurisdictions restricted', { timeout: 120000 }, async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const c = client(s, await seedOwner(s, { email: 'l2@reaccept.example.test' }));
  for (const v of ['personal-data، health-data', 'personal-data,،health-data'.replace(',،', '،'), 'personal-data , financial-data،　minors', 'NONE', 'none']) {
    assert.equal((await c.save('sensitive_requirements', v)).status, 200, JSON.stringify(v));
  }
  for (const v of ['personal-data؛ health-data', 'personal-data, unknown-code', 'none, personal-data', 'personal-data,,health-data', 'health data']) {
    const r = await c.save('sensitive_requirements', v);
    assert.equal(r.status, 400, JSON.stringify(v));
    assert.equal(r.json.code, 'interview_categories');
  }
  assert.equal((await c.save('operating_jurisdictions', 'AU-WA، NZ, GB AU-NSW\r\nZZ، not sure')).status, 200);
  assert.equal((await c.save('business_activities', 'services:، Plumbing, gas & hot-water repairs\nproducts : Bathroom fittings، taps hybrid:　Kitchen installs (design + build)')).status, 200);
  const p = await c.plan();
  const j = p.proposal.composition.jurisdictions;
  for (const [country, region] of [['AU', 'WA'], ['NZ', null], ['GB', null], ['AU', 'NSW']]) assert.ok(j.some((x) => x.country === country && x.region === region), `${country}-${region} parsed`);
  assert.ok(j.some((x) => x.status === 'unknown'), 'free text is unknown');
  assert.ok(j.filter((x) => x.country === 'GB' || x.country === 'ZZ').every((x) => x.status !== 'reference_available'), 'unsupported jurisdictions stay restricted');
  assert.deepEqual(p.proposal.configuration.activities.map((a) => a.label), ['Plumbing, gas & hot-water repairs', 'Bathroom fittings، taps', 'Kitchen installs (design + build)'], 'leading separators stripped; internal punctuation kept');
  assert.deepEqual(p.proposal.composition.models.map((m) => m.model), ['services', 'products', 'hybrid']);
  assert.equal(p.proposal.composition.regulated_capabilities, 'restricted');
  for (const bad of ['servicez: Plumbing', 'services:،', 'services: ،،', 'Plumbing، services']) {
    assert.equal((await c.save('business_activities', bad)).status, 200);
    const q = await c.plan();
    assert.ok(q.proposal.composition.unresolved.some((u) => u.key === 'business_activities'), `${JSON.stringify(bad)} needs review`);
    assert.equal((await c.approve(q)).status, 400);
  }
});

// ---------------------------------------------------------------- SEC-01
test('SEC-01: common credential formats and explicit assignments are refused without echo in the response, audit log or server log', { timeout: 120000 }, async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'sec@reaccept.example.test' });
  const c = client(s, o);
  const j = (...p) => p.join('');
  const secrets = [j('gh', 'p_', 'A1b2C3d4E5f6G7h8I9j0K1l2'), j('github', '_pat_', '11ABCDEFG0123456789abcd'), j('AI', 'za', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6'),
    j('ya', '29.', 'a0AfH6SMBxyz1234567890'), j('xo', 'xb-', '1234567890-abcdefghij'), j('sk', '_live_', 'a1B2c3D4'), j('rk', '_test_', 'a1B2c3'), j('wh', 'sec_', 'a1B2c3D4e5'),
    j('AK', 'IA', 'ABCDEFGHIJKLMNOP'), j('-----BEGIN ', 'RSA PRIVATE KEY-----'), j('key', 'sk', '_live_', 'a1B2c3D4'),
    'password: Hunter2Hunter2', 'admin password is Hunter22', 'api key = abcd1234efgh', 'client secret: "s3cr3t"', 'access token=abcdef123456'];
  for (const secret of secrets) {
    for (const key of ['tools', 'funding', 'help_wanted']) {
      const r = await c.save(key, `Our setup notes: ${secret} end`);
      assert.equal(r.status, 400, `${key}: ${secret}`);
      assert.equal(r.json.code, 'interview_credential');
      assert.ok(!r.text.includes(secret) && !r.text.includes('setup notes'), 'response does not echo the submitted text');
    }
  }
  for (const ok of ['Password reset support for clients', 'API key management consulting', 'We never store passwords in email', 'The password is changed monthly', 'Aizawa trading partners']) {
    assert.equal((await c.save('help_wanted', ok)).status, 200, `legitimate text accepted: ${ok}`);
  }
  const db = new Database(s.dbPath, { readonly: true });
  try {
    const audit = JSON.stringify(db.prepare('SELECT metadata_json FROM audit_logs').all()) + JSON.stringify(db.prepare('SELECT * FROM governance_ledger').all());
    const session = db.prepare('SELECT answers_json FROM onboarding_sessions WHERE organisation_id=?').pluck().get(o.org) || '';
    for (const secret of secrets) {
      assert.ok(!audit.includes(secret), 'not in audit or ledger');
      assert.ok(!session.includes(secret), 'not stored in the interview');
      assert.ok(!s.log().includes(secret), 'not in server output');
    }
  } finally { db.close(); }
});

// ---------------------------------------------------------------- AI-02 unit: lease and quota mechanics
test('AI-02 lease and quota mechanics: 10 s lease, stale release cannot free a newer reservation, hashed scope keys, bounded pruning', () => {
  const db = new Database(':memory:');
  const realNow = Date.now;
  let now = 1_800_000_000_000;
  Date.now = () => now;
  try {
    const acquire = createWorkspaceRankingLimit(db);
    const a = acquire('org-1', 'user-1');
    assert.ok(a.release, 'first admitted');
    const busy = acquire('org-1', 'user-2');
    assert.deepEqual([busy.code, busy.retry], ['ranking_busy', 10], 'one in flight per tenant; Retry-After is the lease remainder');
    assert.ok(acquire('org-2', 'user-3').release, 'another tenant is independent');
    now += 10_001;
    const b = acquire('org-1', 'user-2');
    assert.ok(b.release, 'expired lease is recoverable');
    a.release();
    assert.equal(acquire('org-1', 'user-1').code, 'ranking_busy', 'stale release did not free the newer reservation');
    b.release();
    const rows = db.prepare('SELECT * FROM workspace_ranking_limits').all();
    assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.scope_key)), 'scope keys are hashes');
    assert.ok(!JSON.stringify(rows).match(/org-|user-/), 'no identifiers stored');
    const c = acquire('org-1', 'user-1'); c.release();
    assert.equal(db.prepare('SELECT attempts FROM workspace_ranking_limits WHERE scope_key=?').pluck().get(crypto.createHash('sha256').update('tenant:org-1').digest('hex')), 3);
    // user-1 has two admitted attempts (busy refusals do not count); ten more reach the user quota of 12.
    for (let i = 0; i < 10; i++) { const g = acquire('org-9', 'user-1'); assert.ok(g.release, `user attempt ${i + 3}`); g.release(); }
    const limited = acquire('org-9', 'user-1');
    assert.equal(limited.code, 'ranking_limit');
    assert.ok(limited.retry > 3500 && limited.retry <= 3600, 'Retry-After is the remaining window');
    now += 3_600_001;
    assert.ok(acquire('org-9', 'user-1').release, 'quota resets after the window');
    assert.ok(db.prepare('SELECT COUNT(*) FROM workspace_ranking_limits').pluck().get() <= 4, 'expired rows are pruned on admission');
  } finally { Date.now = realNow; db.close(); }
});

// ---------------------------------------------------------------- AI-01 / AI-02 on production-mode servers
function aiStandIn() {
  const bodies = [];
  let mode = 'valid', delay = 0, gate = null, release = null;
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const ch of req) raw += ch;
    const body = JSON.parse(raw || '{}');
    bodies.push(body);
    if (gate) await gate;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    if (res.destroyed) return;
    const user = JSON.parse(body.messages.at(-1).content);
    const send = (content, code = 200) => { if (res.writableEnded || res.destroyed) return; res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content } }] })); };
    if (mode === 'empty') return send('{"priorities":[]}');
    if (mode === 'http500') return send('{}', 500);
    return send(JSON.stringify({ priorities: [...user.modules].reverse() }));
  });
  return { server, bodies, set mode(m) { mode = m; }, set delay(d) { delay = d; }, hold() { gate = new Promise((r) => { release = r; }); }, open() { const r = release; gate = null; release = null; r?.(); } };
}

test('AI-01/AI-02 on production servers sharing SQLite: empty ranking falls back; 12 per user, 20 per tenant, one in flight across processes; failed attempts count; 429 with Retry-After; 8 s deadline; no secondary fallback; nothing sensitive in counters, logs or responses', { timeout: 300000 }, async (t) => {
  assert.equal(process.env.NODE_ENV, undefined, 'parent NODE_ENV must be unset');
  const primary = aiStandIn(), secondary = aiStandIn();
  for (const x of [primary, secondary]) { await new Promise((r) => x.server.listen(0, '127.0.0.1', r)); t.after(() => new Promise((r) => x.server.close(r))); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prg05a-ai-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const DATABASE_PATH = path.join(dir, 'db.sqlite'), INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  const env = { NODE_ENV: 'production', OPRUN_ADAPTIVE_WORKSPACE_AI: '1', FREE_AI_MODE: '0', DATABASE_PATH, INTEGRATION_ENCRYPTION_KEY,
    AI_PROVIDER_BASE_URL: `http://127.0.0.1:${primary.server.address().port}/v1`, AI_PROVIDER_API_KEY: 'synthetic-primary', AI_PROVIDER_MODEL: 'primary-stand-in',
    AI_CHECKER_PROVIDER_BASE_URL: `http://127.0.0.1:${secondary.server.address().port}/v1`, AI_CHECKER_API_KEY: 'synthetic-secondary', AI_CHECKER_MODEL: 'secondary-stand-in' };
  const s1 = await startServer(env); t.after(() => s1.stop());
  const s2 = await startServer(env); t.after(() => s2.stop());
  seedSyntheticZeroRates(DATABASE_PATH, { operations: ['text'], providers: ['127.0.0.1'] });
  const seed = async (email) => seedOwner({ ...s1, dbPath: DATABASE_PATH }, { email });
  const A = await seed('ai-a@reaccept.example.test'), B = await seed('ai-b@reaccept.example.test');
  const A2 = seedMember(DATABASE_PATH, A.org, 'owner', 'ai-a2@reaccept.example.test');
  const ca = client(s1, A), cb = client(s1, B);
  for (const c of [ca, cb]) assert.equal((await c.save('business_activities', 'services: Plumbing repairs\nproducts: Retail supplies')).status, 200);
  const token = async (c) => (await c.plan()).proposal.proposal_token;
  const rank = async (server, actor, tok) => {
    const res = await fetch(server.base + AP + '/rank', { method: 'POST', headers: { origin: server.base, cookie: actor.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ consent: true, proposal_token: tok }) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    const retryAfter = res.headers.get('retry-after');
    if (res.status === 429) assert.equal(Number(retryAfter), json.retry_after, 'Retry-After header matches the body');
    else assert.equal(retryAfter, null, 'no Retry-After on success');
    return { status: res.status, json, text, retryAfter };
  };
  let tokA = await token(ca);
  const tokB = await token(cb);
  assert.equal((await ca.plan()).ai_available, true);

  // AI-01: empty ranking falls back.
  primary.mode = 'empty';
  let r = await rank(s1, A, tokA);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.source, 'workspace_rules');
  assert.ok(r.json.priorities.length > 0, 'deterministic modules returned');

  // Failed attempts consume quota and never reach the secondary provider.
  primary.mode = 'http500';
  for (let i = 0; i < 3; i++) { r = await rank(s1, A, tokA); assert.equal(r.json.source, 'workspace_rules'); }
  assert.equal(secondary.bodies.length, 0, 'no secondary-provider fallback');
  primary.mode = 'valid';

  // One in flight per tenant across processes; another tenant is independent.
  primary.hold();
  const inflight = rank(s1, A, tokA);
  for (let i = 0; i < 100 && primary.bodies.length < 5; i++) await new Promise((x) => setTimeout(x, 20));
  const busy = await rank(s2, A2, tokA);
  assert.equal(busy.status, 429, busy.text);
  assert.equal(busy.json.code, 'ranking_busy');
  assert.ok(Number(busy.retryAfter) >= 1 && Number(busy.retryAfter) <= 10, 'busy Retry-After within the lease');
  const other = rank(s2, B, tokB);
  for (let i = 0; i < 100 && primary.bodies.length < 6; i++) await new Promise((x) => setTimeout(x, 20));
  assert.equal(primary.bodies.length, 6, 'other tenant admitted while A is in flight; no duplicate dispatch for A');
  primary.open();
  assert.equal((await inflight).json.source, 'ai_review');
  assert.equal((await other).json.source, 'ai_review');

  // User quota 12: A has used 5 (1 empty + 3 failed + 1 valid); 7 more are admitted, the 13th is refused.
  for (let i = 0; i < 7; i++) { r = await rank(i % 2 ? s2 : s1, A, tokA); assert.equal(r.status, 200, `A attempt ${i + 6}: ${r.text}`); }
  r = await rank(s1, A, tokA);
  assert.equal(r.status, 429);
  assert.equal(r.json.code, 'ranking_limit');
  assert.ok(r.json.retry_after > 3000 && r.json.retry_after <= 3600, 'Retry-After is the window remainder');
  // Tenant quota 20: the second owner has 8 left for the tenant (12 used by A).
  for (let i = 0; i < 8; i++) { r = await rank(s2, A2, tokA); assert.equal(r.status, 200, `A2 attempt ${i + 1}: ${r.text}`); }
  r = await rank(s2, A2, tokA);
  assert.equal(r.status, 429);
  assert.equal(r.json.code, 'ranking_limit', 'tenant quota of 20 reached');
  assert.equal((await rank(s1, B, tokB)).status, 200, 'other tenant unaffected');
  const admittedA = primary.bodies.length - 2; // minus B's two
  assert.equal(admittedA, 20, 'exactly 20 tenant attempts dispatched');

  // Deadline: a hanging provider is abandoned within the 8 s deadline and the lease is released.
  primary.delay = 15000;
  const t0 = Date.now();
  r = await rank(s1, B, tokB);
  const took = Date.now() - t0;
  assert.equal(r.json.source, 'workspace_rules');
  assert.ok(took >= 7500 && took < 10500, `deadline respected (${took} ms)`);
  primary.delay = 0;
  assert.equal((await rank(s2, B, tokB)).status, 200, 'lease released after the deadline');
  assert.equal(secondary.bodies.length, 0, 'still no secondary-provider call');

  // Nothing sensitive in counters, logs or responses.
  const db = new Database(DATABASE_PATH, { readonly: true });
  try {
    const rows = JSON.stringify(db.prepare('SELECT * FROM workspace_ranking_limits').all());
    for (const v of [A.org, B.org, A.uid, A2.uid, 'Plumbing', 'Retail']) assert.ok(!rows.includes(v), 'counters hold no identifiers or answers');
  } finally { db.close(); }
  for (const v of ['Plumbing repairs', 'Retail supplies', 'synthetic-primary', 'synthetic-secondary']) assert.ok(!(s1.log() + s2.log()).includes(v), `server output excludes ${v}`);
  assert.ok(!JSON.stringify(busy.json).match(/org|user|Plumbing/i), '429 response carries no identifiers');
  tokA = null;
});

// ---------------------------------------------------------------- LOC-01
test('LOC-01: the interview copy catalogue has identical keys and placeholders in en, hi, ur and ar; other languages fall back to English', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(new URL('../../saas/workspace-interview-copy.js', import.meta.url), 'utf8'), sandbox);
  const copy = sandbox.window.OprunInterviewCopy;
  assert.ok(copy && copy.en, 'catalogue loaded');
  const keys = Object.keys(copy.en).sort();
  for (const lang of ['hi', 'ur', 'ar']) {
    assert.deepEqual(Object.keys(copy[lang]).sort(), keys, `${lang} has every key`);
    for (const k of keys) {
      assert.ok(String(copy[lang][k]).trim(), `${lang}.${k} not empty`);
      const ph = (v) => (String(v).match(/\{[a-z]+\}/gi) || []).sort().join();
      assert.equal(ph(copy[lang][k]), ph(copy.en[k]), `${lang}.${k} keeps placeholders`);
      if (k !== 'primary' && copy.en[k].length > 12) assert.notEqual(copy[lang][k], copy.en[k], `${lang}.${k} translated`);
    }
  }
  for (const required of ['markUnknown', 'markConflicting', 'approve', 'confirm', 'history', 'rollback', 'confirmRollback', 'panel']) assert.ok(keys.includes(required), `catalogue has ${required}`);
  assert.ok(keys.some((k) => /retained|removed|added|changed/i.test(k + copy.en[k])), 'activity change labels present');
  assert.ok(keys.some((k) => /limit|wait|try again/i.test(copy.en[k])), 'rate-limit feedback present');
  assert.ok(keys.some((k) => /restricted|regulated/i.test(copy.en[k])), 'restricted capability explanation present');
  assert.equal(copy.ja, undefined, 'other languages use the English fallback');
});

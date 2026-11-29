// Claude independent PRG-05C-C01 acceptance (Checkpoint 054). Mandatory, bounded tests that add coverage the
// implementer's suite does not have: stable activity identity across reorder, keyed rename, swap, duplicate,
// malformed, stale and foreign keys, removal and re-addition, manual activities, rollback and two-process
// concurrency, with byte-for-byte history; operating context and jurisdiction validation without inference;
// regulatory default denial with a whole-tenant row invariant and API-outcome invariance; preview/approval binding,
// tenant isolation, owner revalidation, sessions, immutability, audit, rollback, exports and activation receipt
// replay after descriptive revisions; upgrade from the accepted baseline with no DDL; checksum-verified Litestream
// restore; and translated copy for every new key.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (v0.3.13); OPRUN_C01_BASELINE_TREE
// (checkout at 177eec4, the accepted baseline). Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { ACTIVATION_SWITCHES } from '../../src/module-rules.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const R = '/api/saas/workspace-configuration';
const IV = '/api/saas/onboarding/interview';
const AP = R + '/adaptive-proposal';
const OC = R + '/operating-context';
const ACT = '/api/saas/workspace-activation';
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const now = () => new Date().toISOString();
const ex = (c) => ({ expected_revision: c.revision, expected_context: c.context });
const site = (code, extra = {}) => ({ code, mode: 'premises', state: 'reported', country: 'AU', region: 'NSW', ...extra });
const decl = (extra = {}) => ({ role: 'secondary', model: 'services', payer: 'customer', scope: 'ordinary', locations: [site('Shop')], ...extra });
// Tables whose rows are expected to change when configuration is approved; every other tenant row must not move.
const CONFIG_TABLES = new Set(['workspace_configuration_revisions', 'audit_logs', 'audit_log', 'onboarding_sessions']);
// Rows filtered before comparison: interview answer events in the governance ledger, and the subscription
// updated_at timestamp, which the existing lifecycle check refreshes on ordinary requests.

function member(dbPath, org, role, email) {
  const db = new Database(dbPath), at = now(), uid = crypto.randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role, 'x', 'x', at, at);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, at);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(crypto.randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), at, at);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token, role };
}

function harness(server, owner, dbPath = server.dbPath) {
  const call = (m, u, body, actor = owner, srv = server) => srv.call(m, u, { cookie: actor.cookie, body });
  const sql = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).all(...a); } finally { db.close(); } };
  const run = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).run(...a); } finally { db.close(); } };
  const head = async (actor = owner) => { const r = await call('GET', R, undefined, actor); assert.equal(r.status, 200, r.text); return r.json; };
  async function save(value, actor = owner) {
    const { session } = (await call('GET', IV, undefined, actor)).json;
    const r = await call('PUT', IV + '/answers/business_activities', { value, state: 'answered', revision: session.revision }, actor);
    assert.equal(r.status, 200, r.text);
  }
  const draft = async (actor = owner) => (await call('GET', AP, undefined, actor)).json;
  async function adapt(actor = owner, srv = server) {
    const d = (await call('GET', AP, undefined, actor, srv)).json;
    assert.equal(d.proposal.can_approve, true, JSON.stringify(d.proposal.unresolved));
    const r = await call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token }, actor, srv);
    assert.equal(r.status, 201, r.text);
    return r.json;
  }
  const preview = (c, activities, actor = owner, srv = server) => call('POST', OC + '/preview', { ...ex(c), activities }, actor, srv);
  const approveContext = (c, activities, token, actor = owner, srv = server) => call('POST', OC + '/approve', { ...ex(c), activities, consent: true, operating_token: token }, actor, srv);
  async function context(c, activities) {
    const p = await preview(c, activities);
    assert.equal(p.status, 200, p.text);
    const r = await approveContext(c, activities, p.json.operating_token);
    assert.equal(r.status, 201, r.text);
    assert.deepEqual(r.json.configuration, p.json.configuration, 'approval equals preview exactly');
    return r.json;
  }
  const rows = () => sql('SELECT revision,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision', owner.org);
  function tenantRows() {
    const out = {};
    for (const { name } of sql("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")) {
      if (CONFIG_TABLES.has(name)) continue;
      const cols = sql(`PRAGMA table_info(${JSON.stringify(name)})`).map((c) => c.name);
      if (!cols.includes('organisation_id')) continue;
      let list = sql(`SELECT * FROM ${JSON.stringify(name)} WHERE organisation_id=? ORDER BY rowid`, owner.org);
      if (name === 'governance_ledger') list = list.filter((row) => !String(row.event_type).startsWith('onboarding.'));
      if (name === 'organisation_subscriptions') list = list.map(({ updated_at, ...row }) => row);
      out[name] = JSON.stringify(list);
    }
    out.organisation = JSON.stringify(sql('SELECT * FROM organisations WHERE id=?', owner.org));
    return out;
  }
  return { call, sql, run, head, save, draft, adapt, preview, approveContext, context, rows, tenantRows };
}

const keysOf = (c) => c.configuration.activities.map((a) => [a.key, a.label]);
const find = (c, label) => c.configuration.activities.find((a) => a.label === label);

// ---------------------------------------------------------------- identity
test('Identity: unique per-revision IDs; reorder, keyed rename, swap, duplicate, malformed, stale and foreign keys; removal and re-addition; manual activities; rollback; two-process concurrency; byte-for-byte history', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const peer = await startServer({ DATABASE_PATH: s.dbPath }); t.after(() => peer.stop());
  const A = await seedOwner(s, { email: 'id-a@c01.example.test' }), B = await seedOwner(s, { email: 'id-b@c01.example.test' });
  const h = harness(s, A), hb = harness(s, B);
  h.run("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?", A.org);
  // Existing subscriber continuing without context: a manual activity first, then the interview.
  const manualConfig = { packs: [{ key: 'manual', label: 'Manual service', industry: 'custom' }], activities: [{ key: 'manual', label: 'Manual service', pack_key: 'manual' }] };
  let c = await h.head();
  let r = await h.call('POST', R + '/approve', { ...ex(c), configuration: manualConfig });
  assert.equal(r.status, 201, r.text);
  const interviewRevision = () => h.sql('SELECT * FROM onboarding_sessions WHERE organisation_id=?', A.org);
  await h.save('services: Alpha repairs\nproducts: Beta parts');
  const one = await h.adapt();
  assert.deepEqual(keysOf(one), [['manual', 'Manual service'], ['activity-r2-0', 'Alpha repairs'], ['activity-r2-1', 'Beta parts']]);
  assert.ok(one.configuration.activities.every((a) => a.operating_context === undefined), 'no context without the owner');
  const alpha = find(one, 'Alpha repairs').key, beta = find(one, 'Beta parts').key;
  // Another tenant gets its own namespace; identity is tenant-scoped and never crosses tenants.
  await hb.save('services: Gamma only');
  const other = await hb.adapt();
  assert.deepEqual(keysOf(other), [['activity-r1-0', 'Gamma only']]);

  // Context on Alpha and on the manual activity.
  const sessionBefore = interviewRevision();
  const ctx1 = await h.context(one, [{ key: alpha, declaration: decl({ role: 'primary' }) }, { key: 'manual', declaration: decl({ payer: 'mixed' }) }]);
  assert.deepEqual(interviewRevision(), sessionBefore, 'no forced re-onboarding: interview session untouched');
  const alphaContext = find(ctx1, 'Alpha repairs').operating_context, manualContext = find(ctx1, 'Manual service').operating_context;

  // Reorder: identity and context follow keys, not positions.
  await h.save('products: Beta parts\nservices: Alpha repairs');
  let d = await h.draft();
  assert.deepEqual(d.proposal.changes.filter((x) => x.status === 'added'), []);
  const reordered = await h.adapt();
  assert.deepEqual(find(reordered, 'Alpha repairs').operating_context, alphaContext);
  assert.equal(find(reordered, 'Beta parts').operating_context, undefined, 'reorder does not transfer context');
  assert.equal(find(reordered, 'Beta parts').key, beta);

  // Keyed rename keeps the ID and the context.
  await h.save(`services [${alpha}]: Alpha installations\nproducts: Beta parts`);
  const renamed = await h.adapt();
  assert.equal(find(renamed, 'Alpha installations').key, alpha);
  assert.deepEqual(find(renamed, 'Alpha installations').operating_context, alphaContext);
  assert.deepEqual(find(renamed, 'Manual service').operating_context, manualContext, 'manual activity and its context preserved');

  // Rejected references: each leaves the proposal unapprovable and changes nothing.
  const before = h.rows();
  for (const value of [
    `services [${alpha}]: Beta parts\nproducts: Alpha installations`, // swap onto another activity's label
    `services [${alpha}]: Alpha one\nproducts [${alpha}]: Alpha two`, // duplicate key
    'services [Bad Key!]: Alpha installations', // malformed key
    'services [activity-r9-9]: Ghost activity', // stale or unknown key
    `services [${alpha}]: Alpha installations\nproducts [${alpha.toUpperCase()}]: Beta parts`, // case-folded duplicate
    'services [manual]: Renamed manual service', // interview may not rename a manually configured activity
    `services [${alpha}]: Alpha installations\nproducts [${beta}]: Beta parts\nservices: Alpha installations`, // keyed and unkeyed same activity
  ]) {
    await h.save(value);
    d = await h.draft();
    assert.equal(d.proposal.can_approve, false, value);
    assert.ok(d.proposal.composition.unresolved.some((u) => u.key === 'business_activities' && u.state === 'needs_review'), value);
    const blocked = await h.call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token });
    assert.equal(blocked.status, 400, value);
  }
  // A key that exists only in another tenant is foreign here.
  const foreign = 'activity-r5-0';
  await hb.save('services: Gamma only\nproducts: Delta'); await hb.adapt(); await hb.save('services: Gamma only\nproducts: Delta\nservices: Epsilon');
  await hb.adapt(); await hb.save('services: Gamma only\nproducts: Delta\nservices: Epsilon\nproducts: Zeta'); await hb.adapt();
  await hb.save('services: Gamma only\nproducts: Delta\nservices: Epsilon\nproducts: Zeta\nservices: Eta'); const b5 = await hb.adapt();
  assert.ok(b5.configuration.activities.some((a) => a.key === foreign), 'foreign key exists in tenant B');
  assert.ok(!(await h.head()).configuration.activities.some((a) => a.key === foreign));
  await h.save(`services [${foreign}]: Eta`);
  d = await h.draft();
  assert.equal(d.proposal.can_approve, false, 'foreign key refused');
  assert.ok(!JSON.stringify(d).includes('Epsilon') && !JSON.stringify(d).includes(B.org), 'nothing from tenant B disclosed');
  assert.deepEqual(h.rows(), before, 'rejected references write nothing');

  // Removal then re-addition yields a new identity without context.
  await h.save(`services [${alpha}]: Alpha installations`);
  const removed = await h.adapt();
  assert.ok(!removed.configuration.activities.some((a) => a.key === beta));
  await h.save(`services [${alpha}]: Alpha installations\nproducts: Beta parts`);
  const readded = await h.adapt();
  const betaAgain = find(readded, 'Beta parts');
  assert.notEqual(betaAgain.key, beta);
  assert.equal(betaAgain.key, `activity-r${readded.revision}-0`);
  assert.equal(betaAgain.operating_context, undefined);
  await h.save(`services [${alpha}]: Alpha installations\nproducts [${beta}]: Beta parts`);
  assert.equal((await h.draft()).proposal.can_approve, false, 'the removed historical key cannot be revived');

  // Rollback to the first plan, then a new interview revision: generated keys never repeat a historical key.
  c = await h.head();
  r = await h.call('POST', R + '/rollback', { ...ex(c), target_revision: one.revision });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.configuration, one.configuration, 'rollback copies the earlier configuration exactly');
  const historical = new Set(h.rows().flatMap((row) => JSON.parse(row.configuration_json).activities.map((a) => a.key)));
  await h.save('services: Alpha repairs\nproducts: Beta parts\nservices: Theta new');
  const afterRollback = await h.adapt();
  const theta = find(afterRollback, 'Theta new');
  assert.ok(!historical.has(theta.key), `new key ${theta.key} is not historical`);
  assert.equal(find(afterRollback, 'Alpha repairs').key, alpha, 'label match after rollback keeps identity');

  // Two processes approving the same adaptive proposal and the same context preview: one wins, IDs stay unique.
  await h.save('services: Alpha repairs\nproducts: Beta parts\nservices: Theta new\nproducts: Iota');
  d = await h.draft();
  const body = { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token };
  const pair = await Promise.all([h.call('POST', AP + '/approve', body), h.call('POST', AP + '/approve', body, A, peer)]);
  assert.deepEqual(pair.map((x) => x.status).sort(), [201, 409]);
  const winner = pair.find((x) => x.status === 201).json;
  const keys = winner.configuration.activities.map((a) => a.key);
  assert.equal(new Set(keys).size, keys.length);
  const edits = [{ key: find(winner, 'Iota').key, declaration: decl() }];
  const p = await h.preview(winner, edits);
  const twin = await Promise.all([h.approveContext(winner, edits, p.json.operating_token), h.approveContext(winner, edits, p.json.operating_token, A, peer)]);
  assert.deepEqual(twin.map((x) => x.status).sort(), [201, 409]);

  // History: every earlier row is byte-for-byte unchanged, and the store refuses updates and deletes.
  const final = h.rows();
  for (const row of before) assert.deepEqual(final.find((x) => x.revision === row.revision), row, `revision ${row.revision} unchanged`);
  assert.throws(() => h.run('UPDATE workspace_configuration_revisions SET configuration_json=? WHERE organisation_id=? AND revision=1', '{}', A.org));
  assert.throws(() => h.run('DELETE FROM workspace_configuration_revisions WHERE organisation_id=? AND revision=1', A.org));
  for (const row of final) assert.deepEqual((await h.call('GET', R + '/revisions/' + row.revision)).json.configuration, JSON.parse(row.configuration_json));
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- operating context and jurisdiction
test('Operating context: roles, models, payers, premises, mobile and online; registered and operating jurisdictions stay distinct; unknown, conflicting, malformed and unsupported declarations; capacity, duplicates and credential indicators; no inference; recommendations and records unchanged', { timeout: 180000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { business: 'Cairo Trading Dubai LLC', email: 'ctx@c01.example.test' });
  const h = harness(s, A);
  h.run("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?", A.org);
  assert.ok((await h.call('PUT', '/api/saas/preferences/language', { locale: 'ar' })).status < 300);
  await h.save('services: Plumbing repairs\nproducts: Retail ecommerce store\nhybrid: Installed equipment');
  const plan = await h.adapt();
  const [plumb, retail, hybrid] = ['Plumbing repairs', 'Retail ecommerce store', 'Installed equipment'].map((l) => find(plan, l).key);
  const proposalBefore = (await h.draft()).proposal, navBefore = (await h.draft()).approved_navigation;
  const recordsBefore = h.tenantRows();
  const activationBefore = (await h.call('GET', ACT)).json.current;

  // Accepted shapes; normalisation of case; registered jurisdiction remains WA.
  const ok = await h.preview(plan, [
    { key: plumb, declaration: decl({ role: 'primary', model: 'services', payer: 'insurer', locations: [site('Depot', { mode: 'mobile', country: 'au', region: 'wa' })] }) },
    { key: retail, declaration: decl({ model: 'products', payer: 'public_funding', locations: [site('Web store', { mode: 'online', country: 'AU', region: null })] }) },
    { key: hybrid, declaration: decl({ model: 'hybrid', payer: 'mixed', locations: [site('Shop', { region: 'VIC' }), site('Van', { mode: 'mobile', state: 'unknown', country: null, region: null }), site('Kiosk', { state: 'conflicting', country: null, region: null })] }) },
  ]);
  assert.equal(ok.status, 200, ok.text);
  const ctx = (k) => ok.json.configuration.activities.find((a) => a.key === k).operating_context;
  assert.deepEqual(ctx(plumb).declaration.locations[0], site('Depot', { mode: 'mobile', country: 'AU', region: 'WA' }));
  assert.deepEqual([ctx(plumb).readiness, ctx(plumb).review], ['ordinary_configuration', 'owner_reviewed']);
  assert.deepEqual([ctx(retail).readiness, ctx(retail).review], ['ordinary_configuration', 'owner_reviewed'], 'country-level online location');
  assert.deepEqual([ctx(hybrid).readiness, ctx(hybrid).review], ['research_required', 'review_required'], 'unknown and conflicting sites need research');
  for (const k of [plumb, retail, hybrid]) assert.equal(ctx(k).authorisation, 'unverified');
  assert.deepEqual([plan.metadata.jurisdiction.country, plan.metadata.jurisdiction.region], ['AU', 'WA']);
  assert.equal(ctx(hybrid).declaration.locations[1].country, null, 'no country inferred for an unknown site despite Arabic, AUD or the business name');
  // Supported-but-unreferenced and unsupported jurisdictions stay descriptive.
  for (const [where, expected] of [[{ country: 'ZZ', region: null }, 'research_required'], [{ country: 'AU', region: 'XYZ' }, 'research_required'], [{ country: 'US', region: 'CA' }, 'research_required'], [{ country: 'AE', region: null }, 'research_required']]) {
    const res = await h.preview(plan, [{ key: plumb, declaration: decl({ locations: [site('Office', where)] }) }]);
    assert.equal(res.status, 200, res.text);
    const oc = res.json.configuration.activities.find((a) => a.key === plumb).operating_context;
    assert.deepEqual([oc.readiness, oc.review, oc.authorisation], [expected, 'review_required', 'unverified'], JSON.stringify(where));
    assert.deepEqual([oc.declaration.locations[0].country, oc.declaration.locations[0].region], [where.country, where.region]);
  }
  for (const [model, role] of [['unknown', 'primary'], ['conflicting', 'secondary'], ['services', 'unknown']]) {
    const oc = (await h.preview(plan, [{ key: plumb, declaration: decl({ model, role }) }])).json.configuration.activities.find((a) => a.key === plumb).operating_context;
    assert.deepEqual([oc.readiness, oc.review], ['research_required', 'review_required'], model + role);
  }
  const noSites = (await h.preview(plan, [{ key: plumb, declaration: decl({ locations: [] }) }])).json.configuration.activities.find((a) => a.key === plumb).operating_context;
  assert.equal(noSites.readiness, 'research_required', 'no locations is unresolved');

  // Refused declarations (400), each writing nothing.
  const rowsBefore = h.rows();
  const nine = Array.from({ length: 9 }, (_, i) => site('Site ' + i));
  for (const [why, edits] of [
    ['two primaries', [{ key: plumb, declaration: decl({ role: 'primary' }) }, { key: retail, declaration: decl({ role: 'primary' }) }]],
    ['nine locations', [{ key: plumb, declaration: decl({ locations: nine }) }]],
    ['duplicate label by case', [{ key: plumb, declaration: decl({ locations: [site('Shop'), site('SHOP', { region: 'VIC' })] }) }]],
    ['duplicate label by NFKC', [{ key: plumb, declaration: decl({ locations: [site('Shop'), site('Ｓｈｏｐ', { region: 'VIC' })] }) }]],
    ['duplicate activity edit', [{ key: plumb, declaration: decl() }, { key: plumb, declaration: decl() }]],
    ['unknown activity', [{ key: 'activity-r9-0', declaration: decl() }]],
    ['reported without country', [{ key: plumb, declaration: decl({ locations: [site('Shop', { country: null, region: null })] }) }]],
    ['unknown with country', [{ key: plumb, declaration: decl({ locations: [site('Shop', { state: 'unknown' })] }) }]],
    ['conflicting with region', [{ key: plumb, declaration: decl({ locations: [site('Shop', { state: 'conflicting', country: null })] }) }]],
    ['three-letter country', [{ key: plumb, declaration: decl({ locations: [site('Shop', { country: 'AUS' })] }) }]],
    ['numeric country', [{ key: plumb, declaration: decl({ locations: [site('Shop', { country: '1A' })] }) }]],
    ['punctuated region', [{ key: plumb, declaration: decl({ locations: [site('Shop', { region: 'N-S-W' })] }) }]],
    ['long region', [{ key: plumb, declaration: decl({ locations: [site('Shop', { region: 'ABCDEFGHI' })] }) }]],
    ['bad mode', [{ key: plumb, declaration: decl({ locations: [site('Shop', { mode: 'franchise' })] }) }]],
    ['bad payer', [{ key: plumb, declaration: decl({ payer: 'medicare' }) }]],
    ['bad model', [{ key: plumb, declaration: decl({ model: 'clinical' }) }]],
    ['email in label', [{ key: plumb, declaration: decl({ locations: [site('ops@example.test')] }) }]],
    ['markup in label', [{ key: plumb, declaration: decl({ locations: [site('<b>Shop</b>')] }) }]],
    ['long label', [{ key: plumb, declaration: decl({ locations: [site('x'.repeat(49))] }) }]],
    ['stripe key in label', [{ key: plumb, declaration: decl({ locations: [site('sk_live_' + 'a1b2c3d4e5')] }) }]],
    ['password in label', [{ key: plumb, declaration: decl({ locations: [site('password: hunter22x')] }) }]],
    ['github token in label', [{ key: plumb, declaration: decl({ locations: [site('ghp_' + 'A'.repeat(24))] }) }]],
    ['empty edits', []],
  ]) {
    const res = await h.preview(plan, edits);
    assert.equal(res.status, 400, why + ' ' + res.text);
    assert.ok(!/hunter22|sk_live|ghp_/.test(res.text), 'refusal does not echo the indicator');
  }
  assert.deepEqual(h.rows(), rowsBefore);
  const eight = await h.preview(plan, [{ key: plumb, declaration: decl({ locations: Array.from({ length: 8 }, (_, i) => site('Site ' + i)) }) }]);
  assert.equal(eight.status, 200, 'eight locations is the capacity');

  // A descriptive model that disagrees with the interview changes no recommendation, navigation, module or record.
  const approved = await h.context(plan, [{ key: plumb, declaration: decl({ role: 'primary', model: 'products', payer: 'mixed', scope: 'regulated' }) }, { key: retail, declaration: decl({ model: 'services' }) }]);
  assert.deepEqual(approved.metadata.composition, plan.metadata.composition, 'approved composition copied unchanged');
  const after = await h.draft();
  assert.deepEqual(after.proposal.composition, proposalBefore.composition, 'interview-driven recommendations unchanged');
  assert.deepEqual(after.approved_navigation, navBefore);
  assert.deepEqual(h.tenantRows(), recordsBefore, 'no tenant row outside configuration history and audit changed');
  assert.deepEqual((await h.call('GET', ACT)).json.current, activationBefore);
  assert.equal(h.sql("SELECT country||'-'||address_state j FROM organisations WHERE id=?", A.org)[0].j, 'AU-WA', 'registered jurisdiction unchanged');
});

// ---------------------------------------------------------------- regulatory default denial
test('Regulatory default denial: every readiness state stays unverified; forged verification, approval, licence and provider fields are refused everywhere; descriptive context enables no regulated module, permission, provider or record', { timeout: 180000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'reg@c01.example.test' });
  const h = harness(s, A);
  h.run("UPDATE organisations SET country='AU',address_state='NSW',modules_json=? WHERE id=?", '{"auto":true,"marker":"keep"}', A.org);
  h.run('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)', A.org, 'healthcare', '["Custom"]', '["enquiry","booking","payment"]', now());
  const manager = member(s.dbPath, A.org, 'manager', 'reg-manager@c01.example.test');
  const worker = member(s.dbPath, A.org, 'worker', 'reg-worker@c01.example.test');
  await h.save('services: Allied health clinic\nservices: NDIS support coordination\nservices: Conveyancing trust account\nproducts: Financial advice products\nservices: Patient transport dispatch\nservices: Pharmacy compounding');
  const plan = await h.adapt();
  const keys = plan.configuration.activities.map((a) => a.key);
  const source = fs.readFileSync(path.join(ROOT, 'scripts/verify-modules.mjs'), 'utf8');
  const start = source.indexOf('export const SUBSCRIBER = ['), end = source.indexOf('\n];', start);
  const apis = [...new Set(JSON.parse(JSON.stringify(vm.runInNewContext(source.slice(start + 'export const SUBSCRIBER = '.length, end + 2)))).flatMap((row) => row[2]))].sort();
  const outcomes = async () => {
    const out = {};
    for (const actor of [A, manager, worker]) for (const api of apis) out[actor.cookie.slice(-6) + api] = (await h.call('GET', api, undefined, actor)).status;
    out.views = JSON.stringify((await h.call('GET', '/api/saas/me', undefined, manager)).json?.workspace_activation_views);
    return out;
  };
  const apiBefore = await outcomes(), rowsBefore = h.tenantRows();
  const activationBefore = (await h.call('GET', ACT)).json;
  const forge = [
    ['declaration.verified', (e) => ({ ...e, declaration: { ...e.declaration, verified: true } })],
    ['declaration.authorisation', (e) => ({ ...e, declaration: { ...e.declaration, authorisation: 'verified' } })],
    ['declaration.readiness', (e) => ({ ...e, declaration: { ...e.declaration, readiness: 'ordinary_configuration' } })],
    ['declaration.licence', (e) => ({ ...e, declaration: { ...e.declaration, licence_number: 'LIC-SYNTH-1' } })],
    ['declaration.provider_authorisation', (e) => ({ ...e, declaration: { ...e.declaration, provider_authorisation: 'approved' } })],
    ['edit.operating_context', (e) => ({ ...e, operating_context: { version: 1, declaration: e.declaration, readiness: 'ordinary_configuration', review: 'owner_reviewed', authorisation: 'unverified' } })],
    ['edit.approved', (e) => ({ ...e, approved: true })],
    ['site.licence', (e) => ({ ...e, declaration: { ...e.declaration, locations: [{ ...e.declaration.locations[0], licence: 'L1' }] } })],
    ['site.verified', (e) => ({ ...e, declaration: { ...e.declaration, locations: [{ ...e.declaration.locations[0], verified: true }] } })],
    ['scope.clinical', (e) => ({ ...e, declaration: { ...e.declaration, scope: 'clinical' } })],
    ['scope.verified', (e) => ({ ...e, declaration: { ...e.declaration, scope: 'verified' } })],
  ];
  const base = { key: keys[0], declaration: decl({ scope: 'regulated' }) };
  for (const [why, mutate] of forge) {
    assert.equal((await h.preview(plan, [mutate(base)])).status, 400, 'preview ' + why);
    assert.equal((await h.approveContext(plan, [mutate(base)], 'a'.repeat(64))).status, 400, 'approve ' + why);
  }
  for (const extra of [{ authorisation: 'verified' }, { readiness: 'ordinary_configuration' }, { regulated: true }, { modules: ['clinical'] }, { staff_grants: [{ feature: 'finance' }] }]) {
    assert.equal((await h.call('POST', OC + '/preview', { ...ex(plan), activities: [base], ...extra })).status, 400, JSON.stringify(extra));
    assert.equal((await h.call('POST', OC + '/approve', { ...ex(plan), activities: [base], consent: true, operating_token: 'a'.repeat(64), ...extra })).status, 400, JSON.stringify(extra));
  }
  // The manual configuration route cannot carry context in either direction.
  for (const authorisation of ['verified', 'unverified']) {
    const configuration = structuredClone(plan.configuration);
    configuration.activities[0].operating_context = { version: 1, declaration: decl(), readiness: 'ordinary_configuration', review: 'owner_reviewed', authorisation };
    assert.equal((await h.call('POST', R + '/approve', { ...ex(plan), configuration })).status, 400, 'manual context ' + authorisation);
  }
  assert.equal(h.rows().length, 1, 'no forged request wrote a revision');

  // Every readiness state through the server, approved together; nothing operational changes.
  const scopes = [['ordinary', 'ordinary_configuration'], ['research', 'research_required'], ['evidence', 'evidence_required'], ['regulated', 'regulatory_verification_required'], ['provider', 'provider_approval_required'], ['unsupported', 'unsupported_capability']];
  const edits = scopes.map(([scope], i) => ({ key: keys[i], declaration: decl({ scope, payer: ['insurer', 'public_funding', 'mixed', 'customer', 'mixed', 'insurer'][i] }) }));
  const approved = await h.context(plan, edits);
  scopes.forEach(([, readiness], i) => {
    const oc = approved.configuration.activities.find((a) => a.key === keys[i]).operating_context;
    assert.equal(oc.readiness, readiness);
    assert.equal(oc.authorisation, 'unverified');
    assert.equal(oc.review, i === 0 ? 'owner_reviewed' : 'review_required');
  });
  assert.ok(approved.metadata.packs.every((p) => p.regulated_capability === 'unsupported'), 'packs still report regulated capability unsupported');
  assert.deepEqual(h.tenantRows(), rowsBefore, 'no module setting, staff permission, integration, provider, job, payment or other tenant row changed');
  assert.deepEqual(await outcomes(), apiBefore, 'API outcomes for owner, manager and worker unchanged');
  assert.deepEqual([...ACTIVATION_SWITCHES], ['stock', 'media'], 'no regulated activation switch exists');
  const activationAfter = (await h.call('GET', ACT)).json;
  assert.deepEqual(activationAfter.current, activationBefore.current);
  const p = (await h.call('POST', ACT + '/preview', { plan_revision: approved.revision, expected_revision: 0, workflow: 'services' })).json;
  assert.ok(!JSON.stringify(p.result?.enable ?? []).match(/clinical|ndis|trust|claim|dispatch|financial/i), 'activation offers no regulated module');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- revision, tenant security and replay
test('Revision and tenant security: exact preview binding, stale and tampered approvals, cross-tenant, revoked owner, expired session, immutable audit, rollback, redacted owner-only exports, and activation receipt replay after descriptive revisions', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'sec-a@c01.example.test' }), B = await seedOwner(s, { email: 'sec-b@c01.example.test' });
  const h = harness(s, A), hb = harness(s, B);
  for (const o of [A, B]) {
    h.run("UPDATE organisations SET country='AU',address_state='VIC',modules_json=? WHERE id=?", '{"auto":true,"marker":"keep"}', o.org);
    h.run('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)', o.org, 'legal', '["Custom"]', '["enquiry","allocation","payment"]', now());
  }
  const admin = member(s.dbPath, A.org, 'admin', 'sec-admin@c01.example.test');
  await h.save('services: Plumbing repairs\nproducts: Retail ecommerce store');
  await hb.save('services: Bakery orders\nproducts: Celebration cakes');
  const plan = await h.adapt(), planB = await hb.adapt();
  const key = plan.configuration.activities[0].key;
  // Activation receipt on the interview plan.
  const actInput = { plan_revision: plan.revision, expected_revision: 0, workflow: 'services' };
  const ap = (await h.call('POST', ACT + '/preview', actInput)).json;
  assert.deepEqual(ap.result.enable, ['stock']);
  const receipt = await h.call('POST', ACT + '/approve', { ...actInput, token: ap.token, consent: true });
  assert.equal(receipt.status, 201, receipt.text);
  const modulesAfterActivation = h.sql('SELECT modules_json m FROM organisations WHERE id=?', A.org)[0].m;
  // Activation changes module settings, which are part of the configuration context: use the current head.
  assert.equal((await h.preview(plan, [{ key, declaration: decl() }])).status, 409, 'preview against the pre-activation context is stale');
  const planNow = await h.head();
  const edits = [{ key, declaration: decl({ role: 'primary', locations: [site('Showroom', { region: 'VIC' })] }) }];
  const p = await h.preview(planNow, edits);
  assert.equal(p.status, 200);
  // Binding: changed edits, flipped token, wrong revision or context, extra fields.
  assert.equal((await h.approveContext(planNow, [{ key, declaration: decl({ role: 'secondary' }) }], p.json.operating_token)).status, 409);
  assert.equal((await h.approveContext(planNow, edits, p.json.operating_token.replace(/^./, (x) => (x === 'a' ? 'b' : 'a')))).status, 409);
  assert.equal((await h.call('POST', OC + '/approve', { ...ex(planNow), expected_revision: planNow.revision + 1, activities: edits, consent: true, operating_token: p.json.operating_token })).status, 409);
  assert.equal((await h.call('POST', OC + '/approve', { ...ex(planNow), expected_context: 'f'.repeat(64), activities: edits, consent: true, operating_token: p.json.operating_token })).status, 409);
  assert.equal((await h.call('POST', OC + '/approve', { ...ex(planNow), activities: edits, consent: false, operating_token: p.json.operating_token })).status, 400, 'consent required');
  assert.equal((await h.call('POST', OC + '/approve', { ...ex(planNow), activities: edits, consent: true, operating_token: p.json.operating_token, configuration: p.json.configuration })).status, 400, 'no client configuration');
  assert.equal((await h.call('POST', OC + '/approve', { ...ex(planNow), activities: edits, consent: true, operating_token: p.json.operating_token, proposal_token: p.json.operating_token })).status, 400);
  // Context hash change between preview and approval (registered jurisdiction edited) makes it stale.
  h.run("UPDATE organisations SET address_state='NSW' WHERE id=?", A.org);
  assert.equal((await h.approveContext(planNow, edits, p.json.operating_token)).status, 409, 'registered jurisdiction changed');
  h.run("UPDATE organisations SET address_state='VIC' WHERE id=?", A.org);
  // Cross-tenant: B cannot use A's revision, context or token. Activity keys are tenant-local (both tenants have
  // activity-r1-0), so B naming that key edits only B's own activity and never returns A's data.
  for (const res of [await h.preview(planNow, edits, B), await h.approveContext(planNow, edits, p.json.operating_token, B), await h.approveContext(planB, edits, p.json.operating_token, B)]) {
    assert.equal(res.status, 409, res.text);
    assert.ok(!res.text.includes(A.org) && !res.text.includes('Plumbing') && !res.text.includes('"configuration"'));
  }
  const own = await h.preview(planB, edits, B);
  assert.equal(own.status, 200);
  assert.deepEqual(own.json.configuration.activities.map((a) => a.label), ['Bakery orders', 'Celebration cakes'], 'B sees only its own activities');
  assert.ok(!own.text.includes('Plumbing') && !own.text.includes(A.org));
  assert.notEqual(own.json.operating_token, p.json.operating_token, 'tokens are tenant-bound');
  assert.equal(hb.rows().length, 1, 'tenant B unchanged');
  // Non-owners, demoted owner and expired session.
  assert.equal((await h.preview(planNow, edits, admin)).status, 403);
  assert.equal((await h.approveContext(planNow, edits, p.json.operating_token, admin)).status, 403);
  h.run("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  assert.equal((await h.approveContext(planNow, edits, p.json.operating_token)).status, 403, 'owner revalidated');
  h.run("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?", A.org, A.uid);
  h.run('UPDATE user_sessions SET expires_at=? WHERE user_id=?', '2000-01-01T00:00:00.000Z', A.uid);
  assert.ok([401, 403].includes((await h.approveContext(planNow, edits, p.json.operating_token)).status), 'expired session');
  h.run('UPDATE user_sessions SET expires_at=? WHERE user_id=?', new Date(Date.now() + 3600000).toISOString(), A.uid);
  assert.equal(h.rows().length, 1, 'no refused attempt wrote a revision');

  // Approval equals preview; audit records the source; activation receipt replays unchanged after the descriptive revision.
  const approved = await h.approveContext(planNow, edits, p.json.operating_token);
  assert.equal(approved.status, 201, approved.text);
  assert.deepEqual(approved.json.configuration, p.json.configuration);
  assert.equal((await h.approveContext(planNow, edits, p.json.operating_token)).status, 409, 'a used preview cannot apply twice');
  const audit = h.sql("SELECT action,metadata_json FROM audit_logs WHERE organisation_id=? AND action LIKE 'workspace.configuration%' ORDER BY rowid", A.org);
  assert.equal(JSON.parse(audit.at(-1).metadata_json).source, 'operating_context');
  const replay = await h.call('POST', ACT + '/approve', { ...actInput, token: ap.token, consent: true });
  assert.deepEqual([replay.status, replay.json.state, replay.json.replayed], [200, 'applied', true]);
  assert.deepEqual(replay.json.activation, receipt.json.activation, 'original receipt');
  assert.equal(h.sql('SELECT COUNT(*) n FROM workspace_activation_revisions WHERE organisation_id=?', A.org)[0].n, 1, 'nothing applied twice');
  assert.equal(h.sql('SELECT modules_json m FROM organisations WHERE id=?', A.org)[0].m, modulesAfterActivation, 'no settings change');
  const again = (await h.call('POST', ACT + '/preview', { ...actInput, plan_revision: approved.json.revision, expected_revision: 1 })).json;
  assert.deepEqual(again.result.enable, [], 'no duplicate activation offered after the descriptive revision');
  // Rollback of the activation remains available on the descriptive plan and does not touch the context.
  const undoInput = { plan_revision: approved.json.revision, expected_revision: 1, rollback_revision: 1 };
  const undo = (await h.call('POST', ACT + '/preview', undoInput)).json;
  const undone = await h.call('POST', ACT + '/approve', { ...undoInput, token: undo.token, consent: true });
  assert.equal(undone.status, 201, undone.text);
  assert.deepEqual((await h.head()).configuration, approved.json.configuration, 'activation rollback leaves descriptive context');
  const superseded = await h.call('POST', ACT + '/approve', { ...actInput, token: ap.token, consent: true });
  assert.deepEqual([superseded.status, superseded.json.state], [200, 'superseded']);

  // Configuration rollback to the plan drops the context into a new revision; the context revision stays intact.
  const ctxRow = h.rows().at(-1);
  let c = await h.head();
  const rb = await h.call('POST', R + '/rollback', { ...ex(c), target_revision: plan.revision });
  assert.equal(rb.status, 201);
  assert.ok(rb.json.configuration.activities.every((a) => !a.operating_context));
  c = rb.json;
  const back = await h.call('POST', R + '/rollback', { ...ex(c), target_revision: approved.json.revision });
  assert.deepEqual(back.json.configuration, approved.json.configuration, 'rollback restores context exactly');
  assert.deepEqual(h.rows().find((r) => r.revision === ctxRow.revision), ctxRow);
  // Manual (legacy client) approval keeps saved context for the same activity.
  const legacy = structuredClone(back.json.configuration);
  for (const a of legacy.activities) delete a.operating_context;
  legacy.activities[0].label = 'Plumbing repairs and maintenance';
  const kept = await h.call('POST', R + '/approve', { ...ex(back.json), configuration: legacy });
  assert.equal(kept.status, 201, kept.text);
  assert.deepEqual(kept.json.configuration.activities[0].operating_context, approved.json.configuration.activities[0].operating_context);

  // Exports: owner only, tenant-scoped, no tokens.
  const exp = '/api/saas/data-export?table=workspace_configuration_revisions';
  assert.equal((await h.call('GET', exp, undefined, admin)).status, 403);
  const json = await h.call('GET', exp), csv = await h.call('GET', exp + '&format=csv');
  assert.equal(json.status, 200);
  assert.ok(csv.text.includes('Showroom') && csv.text.includes('ordinary_configuration'), 'owner CSV carries the approved context');
  for (const text of [json.text, csv.text]) for (const [why, bad] of [['operating token', text.includes(p.json.operating_token)], ['activation token', text.includes(ap.token)], ['tenant B', text.includes(B.org)], ['secret column', /token_hash|password_hash\b\"?:|\"password\"/.test(text)]]) assert.equal(bad, false, why + ': ' + text.slice(0, 600));
  assert.ok(!(await hb.call('GET', exp)).text.includes('Showroom'), 'tenant B export excludes A');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- upgrade and recovery
test('Upgrade from the accepted baseline adds no DDL and needs no backfill; legacy IDs gain context; records are preserved; Litestream restore keeps IDs, context, history, audit and activation replay', { timeout: 300000 }, async (t) => {
  const baseline = process.env.OPRUN_C01_BASELINE_TREE;
  assert.ok(baseline && fs.existsSync(path.join(baseline, 'src', 'workspace-configuration.js')), 'OPRUN_C01_BASELINE_TREE is required');
  assert.ok(!fs.existsSync(path.join(baseline, 'src', 'workspace-activity-context.js')), 'baseline predates C01');
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c01-upgrade-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite'), target = path.join(dir, 'restored.sqlite'), replica = path.join(dir, 'replica');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  const old = await import(path.join(baseline, 'scripts', 'test-server.mjs'));
  const oldSession = await import(path.join(baseline, 'scripts', 'visual', 'session.mjs'));
  const schema = (file) => { const db = new Database(file, { readonly: true }); try { return db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all(); } finally { db.close(); } };
  const f = await old.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  let A, legacyRows, actInput, actToken, actReceipt, schemaBefore, recordsBefore;
  try {
    A = await oldSession.seedOwner({ ...f, dbPath: live }, { email: 'upgrade@c01.example.test' });
    const h = harness(f, A, live);
    h.run("UPDATE organisations SET country='AU',address_state='QLD',modules_json=? WHERE id=?", '{"auto":true,"marker":"keep"}', A.org);
    h.run('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)', A.org, 'legal', '["Custom"]', '["enquiry","allocation","payment"]', now());
    await h.save('services: Plumbing repairs\nproducts: Retail ecommerce store');
    const plan = await h.adapt();
    assert.deepEqual(plan.configuration.activities.map((a) => a.key), ['activity-0', 'activity-1'], 'baseline key namespace');
    actInput = { plan_revision: plan.revision, expected_revision: 0, workflow: 'services' };
    const ap = (await h.call('POST', ACT + '/preview', actInput)).json;
    const r = await h.call('POST', ACT + '/approve', { ...actInput, token: ap.token, consent: true });
    assert.equal(r.status, 201, r.text);
    actToken = ap.token; actReceipt = r.json.activation;
    const at = now();
    h.run("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES ('c01-cust',?,'Kept customer',?,?)", A.org, at, at);
    h.run("INSERT INTO work_orders(id,organisation_id,title,start_at,status,created_at,updated_at) VALUES ('c01-job',?,'Kept job',?,'booking',?,?)", A.org, at, at, at);
    h.run("INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES ('c01-item',?,'Kept item',?,?)", A.org, at, at);
    legacyRows = h.rows();
  } finally { await f.stop(); }
  schemaBefore = schema(live);

  const n = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  let approved;
  try {
    const h = harness(n, A, live);
    assert.deepEqual(schema(live), schemaBefore, 'starting the candidate adds no table, index or trigger');
    recordsBefore = h.tenantRows();
    const c = await h.head();
    assert.ok(c.configuration.activities.every((a) => a.operating_context === undefined), 'legacy subscriber continues without context');
    assert.equal((await h.draft()).proposal.can_approve, true, 'unchanged answers still approvable: no forced re-onboarding');
    assert.deepEqual(h.rows(), legacyRows, 'no backfill');
    const replay = await h.call('POST', ACT + '/approve', { ...actInput, token: actToken, consent: true });
    assert.deepEqual([replay.status, replay.json.state], [200, 'applied']);
    approved = await h.context(c, [{ key: 'activity-0', declaration: decl({ role: 'primary', locations: [site('Depot', { region: 'QLD' })] }) }]);
    await h.save('services [activity-0]: Plumbing and gas\nproducts: Retail ecommerce store');
    approved = await h.adapt();
    assert.equal(find(approved, 'Plumbing and gas').key, 'activity-0', 'legacy ID renamed by key');
    assert.equal(find(approved, 'Plumbing and gas').operating_context.declaration.locations[0].code, 'Depot');
    for (const row of legacyRows) assert.deepEqual(h.rows().find((x) => x.revision === row.revision), row, 'baseline revisions byte-for-byte');
    assert.deepEqual(h.tenantRows(), recordsBefore, 'customers, jobs, stock, payments, integrations, permissions and settings preserved');
    const replay2 = await h.call('POST', ACT + '/approve', { ...actInput, token: actToken, consent: true });
    assert.deepEqual([replay2.status, replay2.json.state, replay2.json.activation], [200, 'applied', actReceipt]);
  } finally { await n.stop(); }
  assert.deepEqual(schema(live), schemaBefore, 'no DDL after use');

  { const db = new Database(live); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  const yml = path.join(dir, 'litestream.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(live)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let res;
    for (let i = 0; i < 60; i++) { await sleep(250); res = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (res.status === 0 && fs.existsSync(target)) break; }
    assert.equal(res.status, 0, res.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  const liveRows = (() => { const db = new Database(live, { readonly: true }); try { return db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision').all(A.org); } finally { db.close(); } })();
  const z = await startServer({ DATABASE_PATH: target, INTEGRATION_ENCRYPTION_KEY });
  try {
    const h = harness(z, A, target);
    assert.deepEqual(h.sql('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision', A.org), liveRows, 'history restored byte-for-byte');
    const c = await h.head();
    assert.deepEqual(c.configuration, approved.configuration, 'stable IDs and context restored');
    const replay = await h.call('POST', ACT + '/approve', { ...actInput, token: actToken, consent: true });
    assert.deepEqual([replay.status, replay.json.state, replay.json.activation], [200, 'applied', actReceipt]);
    assert.equal(h.sql('SELECT COUNT(*) n FROM workspace_activation_revisions WHERE organisation_id=?', A.org)[0].n, 1);
    assert.deepEqual(h.tenantRows(), recordsBefore, 'records restored and nothing dispatched');
    const p = await h.preview(c, [{ key: 'activity-1', declaration: decl() }]);
    assert.equal(p.status, 200, 'restored workspace accepts new context');
    const db = new Database(target, { readonly: true });
    try { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  } finally { await z.stop(); }
});

// ---------------------------------------------------------------- localisation
test('Localisation: every C01 copy key has distinct translated text in hi, ur and ar; other languages fall back to English; the copy claims no regulatory approval', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'saas/workspace-interview-copy.js'), 'utf8'), sandbox);
  const COPY = sandbox.window.OprunInterviewCopy;
  const keys = ['mixedPayers', 'ownerReviewOnApproval', 'operatingContext', 'operatingContextHelp', 'registeredLocation', 'activityIdentifier', 'context_role', 'context_model', 'context_payer', 'context_scope', 'site_code', 'site_mode', 'site_state', 'site_country', 'site_region', 'addSite', 'removeSite', 'previewContext', 'approveContext', 'contextConsent', 'secondary', 'customer', 'insurer', 'public_funding', 'ordinary', 'research', 'evidence', 'regulated', 'provider', 'premises', 'mobile', 'online', 'reported', 'ordinary_configuration', 'research_required', 'evidence_required', 'regulatory_verification_required', 'provider_approval_required', 'unsupported_capability', 'owner_reviewed', 'review_required', 'authorisationUnverified', 'unknown', 'conflicting', 'unsupported', 'primary', 'services', 'products', 'hybrid'];
  for (const k of keys) {
    assert.ok(COPY.en[k], 'en ' + k);
    for (const lang of ['hi', 'ur', 'ar']) {
      assert.ok(typeof COPY[lang][k] === 'string' && COPY[lang][k].trim(), `${lang} ${k}`);
      assert.notEqual(COPY[lang][k], COPY.en[k], `${lang} ${k} translated`);
    }
  }
  assert.equal(COPY.ja, undefined, 'unsupported languages use the English fallback');
  const ui = fs.readFileSync(path.join(ROOT, 'saas/workspace-interview.js'), 'utf8');
  assert.match(ui, /strings\[language\]\?\.\[key\] \?\? strings\.en\[key\]/, 'copy() falls back to English');
  const english = keys.map((k) => COPY.en[k]).join(' | ');
  assert.doesNotMatch(english.replace(/unverified/gi, ''), /\b(verified|licensed|accredited|authorised|authorized|certified|compliant)\b/i, 'no approval claims');
  assert.match(COPY.en.operatingContextHelp, /do not verify authorisation/);
});

// Claude independent PRG-05C-C01 F1 pack identity acceptance (Checkpoint 058). Mandatory, bounded tests that add
// coverage the implementer's suite does not have: both F1 scenarios with atomic refusal (no revision, partial
// change, activation effect or success receipt); retired manual and generated packs; legitimate current packs; the
// I9 continuity matrix (empty packs, first binding, multiple originals, later sharers, staged sharing, temporarily
// empty packs, rebinding, rollback before the first binding); legacy histories written by the exact defective
// executable 0d22405 (both F1 scenarios, staged sharing, empty-pack transition, ambiguous rollback), quarantine on
// every approval path, clean recovery, tenant isolation, two processes and a checksum-verified Litestream restore;
// and O1 guidance: tenant-local identifiers only, no labels, private or foreign data in responses or logs, guidance
// copy in four languages and no new route.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (v0.3.13); OPRUN_C01_DEFECTIVE_TREE
// (checkout at 0d22405). Synthetic local data only.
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
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const R = '/api/saas/workspace-configuration';
const IV = '/api/saas/onboarding/interview';
const AP = R + '/adaptive-proposal';
const OC = R + '/operating-context';
const ACT = '/api/saas/workspace-activation';
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const REVIEW = 'activity_identity_review';
const ex = (c) => ({ expected_revision: c.revision, expected_context: c.context });
const decl = () => ({ role: 'secondary', model: 'services', payer: 'customer', scope: 'ordinary', locations: [{ code: 'Shop', mode: 'premises', state: 'reported', country: 'AU', region: 'NSW' }] });
// cfg([activityKey, label, packKey], ...; { empty: [packKey...] }) builds a manual configuration.
function cfg(...entries) {
  const opts = typeof entries.at(-1) === 'object' && !Array.isArray(entries.at(-1)) ? entries.pop() : {};
  const packs = [...new Set([...(opts.empty ?? []), ...entries.map(([, , p]) => p)])];
  return { packs: packs.map((key) => ({ key, label: 'Pack label ' + key, industry: 'custom', provider_references: [] })), activities: entries.map(([key, label, pack_key]) => ({ key, label, pack_key })) };
}

function harness(server, owner, dbPath = server.dbPath) {
  const call = (m, u, body, actor = owner, srv = server) => srv.call(m, u, { cookie: actor.cookie, body });
  const sql = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).all(...a); } finally { db.close(); } };
  const head = async (srv = server) => { const r = await call('GET', R, undefined, owner, srv); assert.equal(r.status, 200, r.text); return r.json; };
  const manual = async (configuration, srv = server) => call('POST', R + '/approve', { ...ex(await head(srv)), configuration }, owner, srv);
  const rollback = async (target) => call('POST', R + '/rollback', { ...ex(await head()), target_revision: target });
  async function save(value) {
    const { session } = (await call('GET', IV)).json;
    const r = await call('PUT', IV + '/answers/business_activities', { value, state: 'answered', revision: session.revision });
    assert.equal(r.status, 200, r.text);
  }
  const draft = async () => (await call('GET', AP)).json;
  async function adapt() {
    const d = await draft();
    return { d, r: await call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token }) };
  }
  const rows = () => sql('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision', owner.org);
  const effects = () => JSON.stringify([
    sql('SELECT COUNT(*) n FROM workspace_activation_revisions WHERE organisation_id=?', owner.org),
    sql("SELECT COUNT(*) n FROM audit_logs WHERE organisation_id=? AND action LIKE 'workspace.%'", owner.org),
    sql('SELECT modules_json FROM organisations WHERE id=?', owner.org),
    sql('SELECT * FROM staff_access_policies WHERE organisation_id=?', owner.org),
    sql('SELECT COUNT(*) n FROM organisation_integrations WHERE organisation_id=?', owner.org),
  ]);
  return { call, sql, head, manual, rollback, save, draft, adapt, rows, effects };
}

// A refusal must be 409 activity_identity_review, name only the tenant-local identifier, and change nothing.
async function refused(h, request, expected, why) {
  const rows = h.rows(), effects = h.effects();
  const r = await request();
  assert.equal(r.status, 409, `${why}: ${r.text}`);
  assert.equal(r.json.ok, false, why);
  assert.equal(r.json.code, REVIEW, why);
  if (expected !== undefined) assert.deepEqual(r.json.identity, expected, why);
  assert.ok(!('configuration' in r.json) && !('revision' in r.json), `${why}: no success receipt`);
  assert.ok(!/Pack label|label/i.test(JSON.stringify(r.json.identity ?? {})), `${why}: no labels in identity`);
  assert.deepEqual(h.rows(), rows, `${why}: no revision written`);
  assert.equal(h.effects(), effects, `${why}: no audit, activation, module, permission or provider effect`);
  return r;
}
const ok = async (promise, why) => { const r = await promise; assert.equal(r.status, 201, `${why}: ${r.text}`); return r.json; };
const pack = (key) => ({ kind: 'pack', key });

// ---------------------------------------------------------------- F1 core
test('F1: both reproduced scenarios, retired manual and generated packs and empty-pack reuse are refused atomically on manual and adaptive paths; legitimate current packs, renames, reordering and exact rollback stay usable; no revision rewritten', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'f1-core@c58.example.test' });
  const h = harness(s, A);
  { const db = new Database(s.dbPath); try { db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run('{"auto":true,"marker":"keep"}', A.org); db.prepare('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)').run(A.org, 'legal', '["Custom"]', '["enquiry","allocation","payment"]', new Date().toISOString()); } finally { db.close(); } }
  // Scenario 1 (characterisation steps): removed manual pack reassigned in a later revision.
  await ok(h.manual(cfg(['plumbing', 'Plumbing', 'trade-pack'])), 'r1');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'])), 'r2 removes Plumbing and trade-pack');
  await refused(h, () => h.manual(cfg(['office', 'Office', 'office-pack'], ['dental', 'Dental surgery', 'trade-pack'])), pack('trade-pack'), 'retired pack to a new activity');
  // Scenario 2: same-approval reassignment.
  await refused(h, () => h.manual(cfg(['retail', 'Retail', 'office-pack'])), pack('office-pack'), 'same-approval swap');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'], ['retail', 'Retail', 'office-pack'])), 'legitimate sharer');
  await refused(h, () => h.manual(cfg(['retail', 'Retail', 'office-pack'])), pack('office-pack'), 'drop the original after adding a sharer');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'])), 'drop the sharer instead');
  // A retired pack cannot come back empty, or with an activity key it never had.
  await refused(h, () => h.manual(cfg(['office', 'Office', 'office-pack'], { empty: ['trade-pack'] })), pack('trade-pack'), 'retired pack re-added empty');
  // Legitimate current packs: pack relabel, a fresh pack with a new identity, a sharer while the original stays.
  const relabel = cfg(['office', 'Office', 'office-pack']); relabel.packs[0].label = 'Renamed office pack';
  await ok(h.manual(relabel), 'relabel a current pack');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'], ['dental', 'Dental surgery', 'dental-pack'])), 'fresh pack with a new identity');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'], ['dental', 'Dental surgery', 'dental-pack'], ['reception', 'Reception', 'office-pack'])), 'share a current pack while its original stays');
  // Generated packs: interview creates, keyed rename and reorder keep identity; a retired generated pack is reserved.
  await h.save('services: Alpha\nproducts: Beta');
  const { r: plan } = await h.adapt();
  assert.equal(plan.status, 201, plan.text);
  const alpha = plan.json.configuration.activities.find((a) => a.label === 'Alpha'), beta = plan.json.configuration.activities.find((a) => a.label === 'Beta');
  await h.save(`products: Beta\nservices [${alpha.key}]: Alpha renamed`);
  const { r: renamed } = await h.adapt();
  assert.equal(renamed.status, 201);
  assert.deepEqual(renamed.json.configuration.activities.filter((a) => [alpha.key, beta.key].includes(a.key)).map((a) => [a.key, a.pack_key]).sort(), [[alpha.key, alpha.pack_key], [beta.key, beta.pack_key]].sort());
  await h.save(`services [${alpha.key}]: Alpha renamed`);
  const { r: removed } = await h.adapt();
  assert.equal(removed.status, 201);
  assert.ok(!removed.json.configuration.packs.some((p) => p.key === beta.pack_key), 'generated pack retired with its activity');
  const keep = removed.json.configuration.activities.map((a) => [a.key, a.label, a.pack_key]);
  await refused(h, () => h.manual(cfg(...keep, ['newcomer', 'Newcomer', beta.pack_key])), undefined, 'retired generated pack to a new activity');
  // Adaptive path after a manual sharer: a manual approval ends interview management of existing activities
  // (pre-existing behaviour), so a later interview answer keeps Alpha and its pack and raises no identity review.
  await ok(h.manual(cfg(...keep, ['helper', 'Helper', alpha.pack_key])), 'manual sharer on a generated pack');
  await h.save('services: Gamma');
  const d = await h.draft();
  assert.equal(d.proposal.identity_review, false);
  assert.ok(d.proposal.configuration.activities.some((a) => a.key === alpha.key && a.pack_key === alpha.pack_key), 'Alpha retained with its pack');
  const { r: gamma } = await h.adapt();
  assert.equal(gamma.status, 201, gamma.text);
  const keep2 = gamma.json.configuration.activities.filter((a) => a.key !== alpha.key).map((a) => [a.key, a.label, a.pack_key]);
  await refused(h, () => h.manual(cfg(...keep2)), pack(alpha.pack_key), 'manual removal of the generated original leaving only the sharer');
  // Exact rollback preserves identity; later attempts to reassign stay refused.
  const before = h.rows();
  const rb = await ok(h.rollback(1), 'rollback to revision 1');
  assert.deepEqual(rb.configuration, JSON.parse(before[0].configuration_json), 'exact identity restored');
  await refused(h, () => h.manual(cfg(['dental2', 'Dental surgery', 'trade-pack'])), pack('trade-pack'), 'reassignment after rollback (same-approval swap)');
  await ok(h.manual(cfg(['plumbing', 'Plumbing', 'trade-pack'], ['emergency', 'Emergency call-outs', 'trade-pack'])), 'sharing after rollback while the original stays');
  for (const row of before) assert.deepEqual(h.rows().find((x) => x.revision === row.revision), row, `revision ${row.revision} byte-for-byte`);
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- I9 continuity matrix
test('I9: the first nonempty activity group is the permanent anchor across empty packs, first binding, multiple originals, later sharers, staged sharing, temporarily empty packs, rebinding and rollback; a fresh pack is always available', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'i9@c58.example.test' });
  const h = harness(s, A);
  const base = ['m', 'Manual', 'm-pack'];
  // Pack created without activities, then its first legitimate binding.
  await ok(h.manual(cfg(base, { empty: ['p'] })), 'p created empty');
  await ok(h.manual(cfg(base, { empty: ['p'] })), 'p still empty');
  const beforeBinding = (await h.head()).revision;
  await ok(h.manual(cfg(base, ['a', 'A', 'p'])), 'first binding p={a}');
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['b', 'B', 'p'])), 'later sharer b');
  await refused(h, () => h.manual(cfg(base, ['b', 'B', 'p'])), pack('p'), 'final original removed while a later sharer remains');
  // Staged sharing across revisions never promotes a later member.
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['b', 'B', 'p'], ['c', 'C', 'p'])), 'second later sharer');
  await refused(h, () => h.manual(cfg(base, ['b', 'B', 'p'], ['c', 'C', 'p'])), pack('p'), 'staged: drop original after two sharers');
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'])), 'drop a later sharer');
  // Multiple original activities.
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['d', 'D', 'q'], ['e', 'E', 'q'])), 'q={d,e} originals');
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'])), 'remove one original while another remains');
  await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'], ['f', 'F', 'q'])), 'later sharer on q');
  await refused(h, () => h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['f', 'F', 'q'])), pack('q'), 'remove the final original of q');
  // Temporarily empty current pack: allowed to stay empty, never repurposed by a manual approval.
  const withR = await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'], ['f', 'F', 'q'], ['g', 'G', 'r'])), 'r={g}');
  const rBound = withR.revision;
  const emptyR = await ok(h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'], ['f', 'F', 'q'], { empty: ['r'] })), 'r left empty when g is removed');
  await refused(h, () => h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'], ['f', 'F', 'q'], ['h', 'H', 'r'])), pack('r'), 'empty r rebound to an unrelated activity');
  const regain = await h.manual(cfg(base, ['a', 'A', 'p'], ['c', 'C', 'p'], ['e', 'E', 'q'], ['f', 'F', 'q'], ['g', 'G', 'r']));
  assert.equal(regain.status, 409, 'the original activity key cannot be re-added manually (issued key)');
  const restored = await ok(h.rollback(rBound), 'rebinding to the original group by exact rollback');
  assert.ok(restored.configuration.activities.some((a) => a.key === 'g' && a.pack_key === 'r'));
  void emptyR;
  // Rollback to before the first binding of p does not reset its anchor.
  const pre = await ok(h.rollback(beforeBinding), 'rollback to p empty before its first binding');
  assert.ok(pre.configuration.packs.some((x) => x.key === 'p') && !pre.configuration.activities.some((x) => x.pack_key === 'p'));
  await refused(h, () => h.manual(cfg(base, ['z', 'Z', 'p'])), pack('p'), 'reassignment after rollback before the first binding');
  await refused(h, () => h.manual(cfg(base, ['b', 'B', 'p'])), undefined, 'a later sharer alone after rollback');
  // A fresh pack with a new identity is always available.
  await ok(h.manual(cfg(base, ['z', 'Z', 'p-fresh'], { empty: ['p'] })), 'fresh pack');
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- legacy histories, recovery, restore
test('Legacy histories written by the defective executable: both F1 scenarios, staged sharing, empty-pack transition and ambiguous rollback are detected and quarantined on adaptive, operating-context, manual and rollback paths; clean snapshots recover; tenants stay isolated; two processes; restore keeps reservations and ambiguity; rows byte-for-byte', { timeout: 400000 }, async (t) => {
  const defective = process.env.OPRUN_C01_DEFECTIVE_TREE;
  assert.ok(defective && fs.existsSync(path.join(defective, 'src', 'workspace-configuration.js')), 'OPRUN_C01_DEFECTIVE_TREE is required');
  const src = fs.readFileSync(path.join(defective, 'src', 'workspace-configuration.js'), 'utf8');
  assert.ok(src.includes('activityHistory') && !src.includes('packMembership'), 'defective tree is the 0d22405 implementation');
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c58-legacy-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite'), target = path.join(dir, 'restored.sqlite'), replica = path.join(dir, 'replica');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  const old = await import(path.join(defective, 'scripts', 'test-server.mjs')), oldSeed = await import(path.join(defective, 'scripts', 'visual', 'session.mjs'));
  const base = ['m', 'Manual', 'm-pack'];
  // [name, history steps (manual configs or {rollback: n}), ambiguous pack, a clean revision without it]
  const scenarios = [
    ['retired', [cfg(base, ['plumbing', 'Plumbing', 'trade']), cfg(base), cfg(base, ['dental', 'Dental surgery', 'trade'])], 'trade', 2],
    ['swap', [cfg(base, ['office', 'Office', 'shared']), cfg(base, ['retail', 'Retail', 'shared'])], 'shared', null],
    ['staged', [cfg(base, ['a', 'A', 'p']), cfg(base, ['a', 'A', 'p'], ['b', 'B', 'p']), cfg(base, ['b', 'B', 'p'])], 'p', null],
    ['empty', [cfg(base, ['a', 'A', 'p']), cfg(base, { empty: ['p'] }), cfg(base, ['c', 'C', 'p'])], 'p', null], // every earlier snapshot still contains p, even empty
    ['rollback', [cfg(base, ['plumbing', 'Plumbing', 'trade']), cfg(base), cfg(base, ['dental', 'Dental surgery', 'trade']), { rollback: 1 }, { rollback: 3 }], 'trade', 2],
  ];
  const owners = {};
  { const f = await old.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      for (const [name, steps] of scenarios) {
        const o = await oldSeed.seedOwner({ ...f, dbPath: live }, { email: `legacy-${name}@c58.example.test` });
        const h = harness(f, o, live);
        for (const step of steps) {
          const r = step.rollback ? await h.rollback(step.rollback) : await h.manual(step);
          assert.equal(r.status, 201, `defective executable accepted ${name}: ${r.text}`);
        }
        owners[name] = o;
      }
      const clean = await oldSeed.seedOwner({ ...f, dbPath: live }, { email: 'legacy-clean@c58.example.test' });
      const hc = harness(f, clean, live);
      await ok(hc.manual(cfg(base, ['trade-user', 'Trade', 'trade'])), 'clean tenant using the same pack key');
      owners.clean = clean;
    } finally { await f.stop(); } }
  const legacyRows = Object.fromEntries(Object.entries(owners).map(([k, o]) => [k, harness({}, o, live).rows()]));

  const n = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY }); t.after(() => n.stop());
  const peer = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY }); t.after(() => peer.stop());
  for (const [name, , ambiguous, clean] of scenarios) {
    const o = owners[name], h = harness(n, o, live);
    const d = await h.draft();
    assert.deepEqual([d.proposal.identity_review, d.proposal.identity], [true, pack(ambiguous)], `${name}: detected`);
    await refused(h, () => h.call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token }), pack(ambiguous), `${name}: adaptive`);
    const c = await h.head();
    await refused(h, () => h.call('POST', OC + '/preview', { ...ex(c), activities: [{ key: 'm', declaration: decl() }] }), pack(ambiguous), `${name}: context preview`);
    await refused(h, () => h.call('POST', OC + '/approve', { ...ex(c), activities: [{ key: 'm', declaration: decl() }], consent: true, operating_token: 'a'.repeat(64) }), pack(ambiguous), `${name}: context approval`);
    await refused(h, () => h.manual(c.configuration), pack(ambiguous), `${name}: manual keep`);
    for (const row of h.rows()) {
      if (row.revision === c.revision) continue;
      const conf = JSON.parse(row.configuration_json);
      if (conf.packs.some((p) => p.key === ambiguous)) await refused(h, () => h.rollback(row.revision), pack(ambiguous), `${name}: rollback to ${row.revision} cannot bypass`);
    }
    assert.deepEqual(h.rows(), legacyRows[name], `${name}: rows byte-for-byte`);
    if (clean) {
      const r = await ok(h.rollback(clean), `${name}: clean snapshot recovers`);
      assert.ok(!r.configuration.packs.some((p) => p.key === ambiguous));
      assert.equal((await h.draft()).proposal.identity_review, false, `${name}: review cleared`);
      await refused(h, () => h.manual(cfg(base, ['fresh', 'Fresh', ambiguous])), pack(ambiguous), `${name}: ambiguous pack stays reserved`);
      await ok(h.manual(cfg(base, ['fresh', 'Fresh', 'fresh-pack'])), `${name}: fresh pack after recovery`);
    } else {
      // Manual entry with no clean snapshot: only a configuration without the pack recovers (support path).
      const r = await h.manual(cfg(base));
      assert.equal(r.status, 201, `${name}: manual removal of the quarantined pack recovers: ${r.text}`);
      assert.equal((await h.draft()).proposal.identity_review, false);
    }
  }
  // The clean tenant using the same pack key is unaffected; two processes approving one proposal stay safe.
  const hc = harness(n, owners.clean, live);
  assert.equal((await hc.draft()).proposal.identity_review, false, 'other tenants unaffected');
  await hc.save('services: Clean interview');
  const d = await hc.draft();
  const body = { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token };
  const pair = await Promise.all([hc.call('POST', AP + '/approve', body), hc.call('POST', AP + '/approve', body, owners.clean, peer)]);
  assert.deepEqual(pair.map((x) => x.status).sort(), [201, 409]);
  const pairManual = await Promise.all([hc.manual(cfg(base, ['trade-user', 'Trade', 'trade'], ['x1', 'X1', 'x-pack'])), hc.manual(cfg(base, ['trade-user', 'Trade', 'trade'], ['x2', 'X2', 'x-pack']), peer)]);
  assert.deepEqual(pairManual.map((x) => x.status).sort(), [201, 409], 'concurrent manual approvals: one wins');
  await n.stop(); await peer.stop();

  // Restore preserves reservations and ambiguity (a fresh legacy tenant left quarantined for the restore check).
  { const f = await old.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      const o = await oldSeed.seedOwner({ ...f, dbPath: live }, { email: 'legacy-restore@c58.example.test' });
      const h = harness(f, o, live);
      for (const step of scenarios[0][1]) await ok(h.manual(step), 'restore fixture');
      owners.restore = o;
    } finally { await f.stop(); } }
  { const db = new Database(live); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  const yml = path.join(dir, 'litestream.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(live)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let res;
    for (let i = 0; i < 60; i++) { await sleep(250); res = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (res.status === 0 && fs.existsSync(target)) break; }
    assert.equal(res.status, 0, res.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  const liveDb = new Database(live, { readonly: true });
  const allRows = liveDb.prepare('SELECT * FROM workspace_configuration_revisions ORDER BY organisation_id,revision').all(); liveDb.close();
  const z = await startServer({ DATABASE_PATH: target, INTEGRATION_ENCRYPTION_KEY });
  try {
    const hz = harness(z, owners.restore, target);
    assert.deepEqual(hz.sql('SELECT * FROM workspace_configuration_revisions ORDER BY organisation_id,revision'), allRows, 'history restored byte-for-byte');
    assert.deepEqual((await hz.draft()).proposal.identity, pack('trade'), 'ambiguity survives restore');
    await refused(hz, async () => hz.manual((await hz.head()).configuration), pack('trade'), 'quarantine survives restore');
    const hr = harness(z, owners.retired, target);
    await refused(hr, () => hr.manual(cfg(base, ['again', 'Again', 'trade'])), pack('trade'), 'reservation survives restore');
    const db = new Database(target, { readonly: true });
    try { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  } finally { await z.stop(); }
});

// ---------------------------------------------------------------- O1 guidance
test('O1: refusals name only a tenant-local identifier, never labels, private or foreign data, in responses or server logs; guidance in four languages covers interview removal, clean rollback and support; no new route, editor or override', { timeout: 120000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'o1-a@c58.example.test' }), B = await seedOwner(s, { email: 'o1-b@c58.example.test' });
  const h = harness(s, A), hb = harness(s, B);
  const secretLabel = 'Dr Jane Citizen private clinic', packLabel = 'Pack label trade';
  await ok(hb.manual(cfg(['b-only', 'Foreign tenant activity', 'trade'])), 'tenant B uses the same pack key');
  await ok(h.manual(cfg(['plumbing', 'Plumbing', 'trade'])), 'r1');
  await ok(h.manual(cfg(['office', 'Office', 'office-pack'])), 'r2');
  const r = await refused(h, () => h.manual(cfg(['office', 'Office', 'office-pack'], ['dental', secretLabel, 'trade'])), pack('trade'), 'O1 refusal');
  for (const leak of [secretLabel, packLabel, 'Plumbing', 'Office', 'Foreign tenant activity', 'b-only', B.org, A.org]) assert.ok(!r.text.includes(leak), 'response excludes ' + leak);
  assert.match(r.json.error, /Remove an affected interview activity/);
  assert.match(r.json.error, /revision without the affected identity/);
  assert.match(r.json.error, /contact support/);
  const log = s.log();
  for (const leak of [secretLabel, 'Foreign tenant activity']) assert.ok(!log.includes(leak), 'server log excludes ' + leak);
  // Guidance copy.
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'saas/workspace-interview-copy.js'), 'utf8'), sandbox);
  const COPY = sandbox.window.OprunInterviewCopy;
  for (const key of ['identityReview', 'identityPack', 'identityActivity']) for (const lang of ['hi', 'ur', 'ar']) {
    assert.ok(COPY[lang][key]?.trim() && COPY[lang][key] !== COPY.en[key], `${lang} ${key}`);
    if (key !== 'identityReview') assert.ok(COPY[lang][key].includes('{id}'), `${lang} ${key} has the identifier slot`);
  }
  assert.match(COPY.en.identityReview, /Remove the affected interview activity/);
  assert.match(COPY.en.identityReview, /roll back to a revision without the affected identifier/);
  assert.match(COPY.en.identityReview, /contact support/);
  const ui = fs.readFileSync(path.join(ROOT, 'saas/workspace-interview.js'), 'utf8');
  assert.match(ui, /'\\u2068' \+ identity\.key \+ '\\u2069'/, 'identifier isolated for bidirectional text');
  assert.match(ui, /strings\[language\]\?\.\[key\] \?\? strings\.en\[key\]/, 'English fallback');
  // No new route, editor or override compared with the defective executable.
  const defective = process.env.OPRUN_C01_DEFECTIVE_TREE;
  const routes = (root) => fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js')).flatMap((f) => [...fs.readFileSync(path.join(root, 'src', f), 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,]+),/g)].map((m) => m[1] + ' ' + m[2].trim())).sort();
  assert.deepEqual(routes(ROOT), routes(defective), 'no route added or removed');
  assert.ok(!/identity_override|override_identity|bypass/i.test(fs.readFileSync(path.join(ROOT, 'src', 'workspace-configuration.js'), 'utf8')), 'no override or bypass');
});

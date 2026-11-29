// Claude independent PRG-05C-C01 N1–N5 correction acceptance (Checkpoint 056). Mandatory, bounded tests that add
// coverage the implementer's suite does not have: N1 on real legacy histories written by the independent baseline
// (b16ddc3, a manual claim of the generated namespace) and by the pre-C01 baseline (177eec4, interview key reuse),
// every approval and rollback path, legitimate manual keys, removal and revival, rollback and later approvals,
// tenant isolation, two-process concurrency, byte-for-byte history and a checksum-verified Litestream restore;
// N2 rejection and acceptance sets, no echo into responses, server logs or audit records, and legacy labels;
// and the N3–N5 server contracts the interface depends on. The one N1 requirement this review found unmet (F1,
// reassignment of a removed non-generated pack identifier) is reproduced separately in
// qa/programme/prg05c-c01-final-characterisation.test.mjs and is not asserted here.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (v0.3.13);
// OPRUN_C01_INDEPENDENT_BASELINE_TREE (checkout at b16ddc3); OPRUN_C01_BASELINE_TREE (checkout at 177eec4).
// Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const R = '/api/saas/workspace-configuration';
const IV = '/api/saas/onboarding/interview';
const AP = R + '/adaptive-proposal';
const OC = R + '/operating-context';
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const REVIEW = 'activity_identity_review';
const PRIVATE = 'location_label_private';
const ex = (c) => ({ expected_revision: c.revision, expected_context: c.context });
const site = (code, extra = {}) => ({ code, mode: 'premises', state: 'reported', country: 'AU', region: 'NSW', ...extra });
const decl = (extra = {}) => ({ role: 'secondary', model: 'services', payer: 'customer', scope: 'ordinary', locations: [site('Shop')], ...extra });
// cfg(['key', 'Label', 'pack'], ...) builds a manual configuration; packs are deduplicated.
const cfg = (...acts) => ({
  packs: [...new Map(acts.map(([, , p]) => [p, { key: p, label: p, industry: 'custom', provider_references: [] }])).values()],
  activities: acts.map(([key, label, pack_key]) => ({ key, label, pack_key })),
});

function tree(variable, probe) {
  const dir = process.env[variable];
  assert.ok(dir && fs.existsSync(path.join(dir, 'src', 'workspace-configuration.js')), `${variable} is required`);
  probe?.(dir);
  return dir;
}

function harness(server, owner, dbPath = server.dbPath) {
  const call = (m, u, body, actor = owner, srv = server) => srv.call(m, u, { cookie: actor.cookie, body });
  const sql = (q, ...a) => { const db = new Database(dbPath); try { return db.prepare(q).all(...a); } finally { db.close(); } };
  const head = async () => { const r = await call('GET', R); assert.equal(r.status, 200, r.text); return r.json; };
  const manual = async (configuration, actor = owner, srv = server) => {
    const c = (await call('GET', R, undefined, actor, srv)).json;
    return call('POST', R + '/approve', { ...ex(c), configuration }, actor, srv);
  };
  async function save(value) {
    const { session } = (await call('GET', IV)).json;
    const r = await call('PUT', IV + '/answers/business_activities', { value, state: 'answered', revision: session.revision });
    assert.equal(r.status, 200, r.text);
  }
  const draft = async () => (await call('GET', AP)).json;
  async function adapt(expectStatus = 201, srv = server) {
    const d = (await call('GET', AP, undefined, owner, srv)).json;
    const r = await call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token }, owner, srv);
    assert.equal(r.status, expectStatus, r.text);
    return { d, r };
  }
  const rollback = async (target) => { const c = await head(); return call('POST', R + '/rollback', { ...ex(c), target_revision: target }); };
  async function context(edits, expectStatus = 201) {
    const c = await head();
    const p = await call('POST', OC + '/preview', { ...ex(c), activities: edits });
    if (p.status !== 200) return p;
    const r = await call('POST', OC + '/approve', { ...ex(c), activities: edits, consent: true, operating_token: p.json.operating_token });
    assert.equal(r.status, expectStatus, r.text);
    return r;
  }
  const rows = () => sql('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision', owner.org);
  return { call, sql, head, manual, save, draft, adapt, rollback, context, rows };
}
const keysOf = (c) => c.configuration.activities.map((a) => [a.key, a.label]);
const keyOf = (c, label) => c.configuration.activities.find((a) => a.label === label)?.key;

// ---------------------------------------------------------------- N1 on the candidate
test('N1: generated keys exclude every historical key; manual approval cannot claim the generated namespace or revive removed keys; legitimate manual keys, renames, reordering, rollback and later approvals stay safe; two processes; tenant-local; no history rewritten', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const peer = await startServer({ DATABASE_PATH: s.dbPath }); t.after(() => peer.stop());
  const A = await seedOwner(s, { email: 'n1-a@c56.example.test' }), B = await seedOwner(s, { email: 'n1-b@c56.example.test' });
  const h = harness(s, A), hb = harness(s, B);
  const code = async (p) => { const r = await p; return [r.status, r.json?.code ?? null]; };

  // Manual approval cannot claim the generated namespace, for an activity or for a pack, at any revision number.
  for (const key of ['activity-r1-0', 'activity-r2-0', 'activity-r99999-0']) {
    assert.deepEqual(await code(h.manual(cfg([key, 'Claimed', key]))), [409, REVIEW], key);
    assert.deepEqual(await code(h.manual(cfg(['m', 'Manual', key]))), [409, REVIEW], 'pack ' + key);
  }
  assert.equal(h.rows().length, 0, 'refused claims write nothing');
  // Legitimate manual identifiers, including the pre-C01 activity-N pattern, remain usable.
  let r = await h.manual(cfg(['manual', 'Manual service', 'manual'], ['branch-2', 'Branch two', 'branch'], ['activity-7', 'Legacy seven', 'legacy']));
  assert.equal(r.status, 201, r.text);
  r = await h.manual(cfg(['manual', 'Manual service renamed', 'manual'], ['branch-2', 'Branch two', 'branch'], ['activity-7', 'Legacy seven', 'legacy']));
  assert.equal(r.status, 201, 'an existing manual key may be renamed');
  assert.deepEqual(await code(h.manual(cfg(['manual', 'Manual service', 'other-pack']))), [409, REVIEW], 'an existing key cannot move to another pack');

  // Interview: rename and reorder keep identity.
  await h.save('services: Alpha\nproducts: Beta');
  const { r: one } = await h.adapt();
  const alpha = keyOf(one.json, 'Alpha'), beta = keyOf(one.json, 'Beta');
  const early = h.rows();
  assert.match(alpha, /^activity-r3-\d+$/);
  await h.save(`products: Beta\nservices [${alpha}]: Alpha renamed`);
  const { r: two } = await h.adapt();
  assert.deepEqual([keyOf(two.json, 'Alpha renamed'), keyOf(two.json, 'Beta')], [alpha, beta]);

  // Removal: neither the interview nor manual approval can reassign the removed keys.
  await h.save(`services [${alpha}]: Alpha renamed`);
  const { r: removed } = await h.adapt();
  assert.equal(keyOf(removed.json, 'Beta'), undefined);
  const current = removed.json.configuration;
  const keep = current.activities.map((a) => [a.key, a.label, a.pack_key]);
  assert.deepEqual(await code(h.manual(cfg(...keep, [beta, 'Beta', 'beta-pack']))), [409, REVIEW], 'removed key cannot be revived manually');
  assert.deepEqual(await code(h.manual(cfg(...keep, [beta, 'Something else', beta]))), [409, REVIEW], 'removed key and its pack cannot be reassigned');
  assert.deepEqual(await code(h.manual(cfg(...keep, ['new-key', 'Something else', beta]))), [409, REVIEW], 'removed generated pack cannot be reassigned');
  await h.save(`services [${alpha}]: Alpha renamed\nproducts [${beta}]: Beta`);
  assert.equal((await h.draft()).proposal.can_approve, false, 'interview cannot revive a removed key');
  await h.save(`services [${alpha}]: Alpha renamed\nproducts: Beta`);
  const { r: readded } = await h.adapt();
  const beta2 = keyOf(readded.json, 'Beta');
  const historicalKeys = new Set(h.rows().slice(0, -1).flatMap((row) => { const c = JSON.parse(row.configuration_json); return [...c.activities.map((a) => a.key), ...c.packs.map((p) => p.key)]; }));
  assert.ok(!historicalKeys.has(beta2), `re-added activity gets an unused key (${beta2})`);

  // Authorised rollback restores the exact historical identity, and later approvals stay safe.
  const rb = await h.rollback(one.json.revision);
  assert.equal(rb.status, 201, rb.text);
  assert.deepEqual(rb.json.configuration, one.json.configuration, 'exact identity restored');
  const d = await h.draft();
  assert.equal(d.proposal.identity_review, false, 'a recorded exact rollback is not ambiguous');
  await h.save('services: Alpha\nproducts: Beta\nservices: Gamma');
  const { r: after } = await h.adapt();
  assert.deepEqual([keyOf(after.json, 'Alpha'), keyOf(after.json, 'Beta')], [alpha, beta], 'restored keys keep identity');
  const gamma = keyOf(after.json, 'Gamma');
  assert.ok(![...historicalKeys, beta2].includes(gamma), 'new key after rollback is unused');
  assert.equal((await h.context([{ key: alpha, declaration: decl({ role: 'primary' }) }])).status, 201, 'context approval after rollback');
  const keepAfter = (await h.head()).configuration.activities.map((a) => [a.key, a.label, a.pack_key]);
  assert.equal((await h.manual(cfg(...keepAfter))).status, 201, 'manual approval of the current keys after rollback');
  assert.deepEqual(await code(h.manual(cfg(...keepAfter, [beta2, 'Beta', beta2]))), [409, REVIEW], 'key removed by the rollback stays reserved');

  // Tenant-local: tenant B's history neither reserves nor reveals A's keys.
  await hb.save('services: Bakery');
  const { r: b1 } = await hb.adapt();
  assert.deepEqual(keysOf(b1.json), [['activity-r1-0', 'Bakery']], 'B allocates from its own history');
  assert.ok(!JSON.stringify(b1.json).includes('Alpha'));
  assert.deepEqual(await code(hb.manual(cfg(['activity-r1-0', 'Bakery', 'activity-r1-0'], ['manual', 'B manual', 'manual']))), [201, null], 'A\'s manual key is not reserved in B');

  // Two processes approving one proposal: one wins, keys unique, nothing duplicated.
  await h.save('services: Alpha\nproducts: Beta\nservices: Gamma\nproducts: Delta');
  const dd = await h.draft();
  const body = { ...ex(dd.current), consent: true, proposal_token: dd.proposal.proposal_token };
  const pair = await Promise.all([h.call('POST', AP + '/approve', body), h.call('POST', AP + '/approve', body, A, peer)]);
  assert.deepEqual(pair.map((x) => x.status).sort(), [201, 409]);
  const won = pair.find((x) => x.status === 201).json.configuration.activities.map((a) => a.key);
  assert.equal(new Set(won).size, won.length);

  // No historical revision rewritten; database refuses updates; audit chain verifies.
  const all = h.rows();
  for (const row of early) assert.deepEqual(all.find((x) => x.revision === row.revision), row, `revision ${row.revision} byte-for-byte`);
  for (const row of all) assert.deepEqual((await h.call('GET', R + '/revisions/' + row.revision)).json.configuration, JSON.parse(row.configuration_json));
  assert.throws(() => { const w = new Database(s.dbPath); try { w.prepare('UPDATE workspace_configuration_revisions SET configuration_json=? WHERE organisation_id=?').run('{}', A.org); } finally { w.close(); } });
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
});

// ---------------------------------------------------------------- N1 on real legacy histories
test('N1 on legacy histories: the independent-baseline manual claim and pre-C01 interview reuse are quarantined for review on every path; clean snapshots stay recoverable; interview removal recovers; revisions stay byte-for-byte; Litestream restore keeps the reservations', { timeout: 360000 }, async (t) => {
  const indep = tree('OPRUN_C01_INDEPENDENT_BASELINE_TREE', (d) => assert.ok(fs.existsSync(path.join(d, 'src', 'workspace-activity-context.js')) && !fs.readFileSync(path.join(d, 'src', 'workspace-configuration.js'), 'utf8').includes('activityHistory')));
  const pre = tree('OPRUN_C01_BASELINE_TREE', (d) => assert.ok(!fs.existsSync(path.join(d, 'src', 'workspace-activity-context.js'))));
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c56-legacy-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite'), target = path.join(dir, 'restored.sqlite'), replica = path.join(dir, 'replica');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');

  // Tenant P: pre-C01 interview reuse (activity-1 is Beta, removed, then reissued to Gamma).
  const oldPre = await import(path.join(pre, 'scripts', 'test-server.mjs')), seedPre = await import(path.join(pre, 'scripts', 'visual', 'session.mjs'));
  let P;
  { const f = await oldPre.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      P = await seedPre.seedOwner({ ...f, dbPath: live }, { email: 'legacy-pre@c56.example.test' });
      const h = harness(f, P, live);
      for (const v of ['services: Alpha\nproducts: Beta', 'services: Alpha', 'services: Alpha\nproducts: Gamma']) { await h.save(v); await h.adapt(); }
      assert.deepEqual(keysOf(await h.head()), [['activity-0', 'Alpha'], ['activity-1', 'Gamma']], 'pre-C01 code reissued activity-1');
    } finally { await f.stop(); } }
  // Tenant M: independent-baseline manual claim (activity-r3-0 claimed, removed, reissued by the interview).
  const oldInd = await import(path.join(indep, 'scripts', 'test-server.mjs')), seedInd = await import(path.join(indep, 'scripts', 'visual', 'session.mjs'));
  let M;
  { const f = await oldInd.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      M = await seedInd.seedOwner({ ...f, dbPath: live }, { email: 'legacy-manual@c56.example.test' });
      const h = harness(f, M, live);
      assert.equal((await h.manual(cfg(['m', 'Manual', 'm'], ['activity-r3-0', 'Claimed manually', 'activity-r3-0']))).status, 201);
      assert.equal((await h.manual(cfg(['m', 'Manual', 'm']))).status, 201);
      await h.save('services: Brand new');
      await h.adapt();
      assert.equal(keyOf(await h.head(), 'Brand new'), 'activity-r3-0', 'baseline reproduces N1');
    } finally { await f.stop(); } }
  const legacyRows = { P: harness({ call() {} }, P, live).rows(), M: harness({ call() {} }, M, live).rows() };

  const n = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
  try {
    for (const [owner, ambiguousKey, clean, dirty, remaining] of [[P, 'activity-1', 2, 1, 'services: Alpha'], [M, 'activity-r3-0', 2, 1, 'services: Manual']]) {
      const h = harness(n, owner, live);
      const d = await h.draft();
      assert.deepEqual([d.proposal.identity_review, d.proposal.can_approve], [true, false], 'ambiguous history flagged');
      let r = await h.call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token });
      assert.deepEqual([r.status, r.json.code], [409, REVIEW], 'adaptive approval');
      const c = await h.head();
      r = await h.call('POST', OC + '/preview', { ...ex(c), activities: [{ key: c.configuration.activities[0].key, declaration: decl() }] });
      assert.deepEqual([r.status, r.json.code], [409, REVIEW], 'context preview');
      const keepAll = c.configuration.activities.map((a) => [a.key, a.label, a.pack_key]);
      r = await h.manual(cfg(...keepAll));
      assert.deepEqual([r.status, r.json.code], [409, REVIEW], 'manual approval keeping the ambiguous key');
      r = await h.rollback(dirty);
      assert.deepEqual([r.status, r.json.code], [409, REVIEW], 'rollback to a revision containing the ambiguous key (no inference from history)');
      assert.deepEqual(h.rows(), legacyRows[owner === P ? 'P' : 'M'], 'refusals write nothing');
      // Removing an interview-managed ambiguous activity in the interview clears the review (not approved here).
      await h.save(remaining);
      assert.equal((await h.draft()).proposal.identity_review, false, 'interview removal path');
      // A clean earlier snapshot remains recoverable.
      r = await h.rollback(clean);
      assert.equal(r.status, 201, r.text);
      assert.ok(!r.json.configuration.activities.some((a) => a.key === ambiguousKey));
      assert.equal((await h.draft()).proposal.identity_review, false, 'quarantined key excluded');
      // The quarantined key stays reserved: neither re-added manually nor reissued.
      const keep = r.json.configuration.activities.map((a) => [a.key, a.label, a.pack_key]);
      assert.deepEqual([(await h.manual(cfg(...keep, [ambiguousKey, 'Back again', 'x-pack']))).status], [409]);
      await h.save(remaining + '\nproducts: Gamma');
      const { r: rec } = await h.adapt();
      assert.notEqual(keyOf(rec.json, 'Gamma'), ambiguousKey, 'recovered activity gets a new key');
      for (const row of legacyRows[owner === P ? 'P' : 'M']) assert.deepEqual(h.rows().find((x) => x.revision === row.revision), row, 'legacy revision byte-for-byte');
    }
  } finally { await n.stop(); }

  // Synthetic ambiguous histories inserted as immutable rows: unexplained pack change, and a gap.
  { const s = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      for (const [email, history, ambiguousKey] of [
        ['pack-change@c56.example.test', [cfg(['k', 'Kiosk', 'p1']), cfg(['k', 'Kiosk', 'p2'])], 'k'],
        ['gap@c56.example.test', [cfg(['g', 'Garden', 'g']), cfg(['h', 'Hire', 'h']), cfg(['h', 'Hire', 'h'], ['g', 'Garden', 'g'])], 'g'],
      ]) {
        const o = await seedOwner({ ...s, dbPath: live }, { email }); const h = harness(s, o, live);
        const base = await h.head();
        const db = new Database(live);
        try {
          history.forEach((configuration, i) => db.prepare(`INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from) VALUES (?,?,1,?,?,?,?,?,NULL)`)
            .run(o.org, i + 1, JSON.stringify(configuration), JSON.stringify(base.metadata), base.context, o.uid, new Date().toISOString()));
        } finally { db.close(); }
        assert.equal((await h.draft()).proposal.identity_review, true, email);
        await h.save('services: Fresh activity');
        assert.equal((await h.draft()).proposal.identity_review, true, 'the interview does not remove a manual activity, so review remains: ' + email);
        const keep = (await h.head()).configuration.activities.filter((a) => a.key !== ambiguousKey).map((a) => [a.key, a.label, a.pack_key]);
        const m = await h.manual(cfg(...keep));
        assert.equal(m.status, 201, 'manual approval without the ambiguous key recovers: ' + email + ' ' + m.text);
        assert.equal((await h.draft()).proposal.identity_review, false);
        const { r } = await h.adapt();
        assert.ok(!r.json.configuration.activities.some((a) => a.key === ambiguousKey));
      }
    } finally { await s.stop(); } }

  // Litestream restore preserves the reservations.
  { const db = new Database(live); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  const yml = path.join(dir, 'litestream.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(live)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let res;
    for (let i = 0; i < 60; i++) { await sleep(250); res = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (res.status === 0 && fs.existsSync(target)) break; }
    assert.equal(res.status, 0, res.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  const liveRows = new Database(live, { readonly: true });
  const before = liveRows.prepare('SELECT * FROM workspace_configuration_revisions ORDER BY organisation_id,revision').all(); liveRows.close();
  const z = await startServer({ DATABASE_PATH: target, INTEGRATION_ENCRYPTION_KEY });
  try {
    const h = harness(z, M, target);
    assert.deepEqual(h.sql('SELECT * FROM workspace_configuration_revisions ORDER BY organisation_id,revision'), before, 'history restored byte-for-byte');
    const keep = (await h.head()).configuration.activities.map((a) => [a.key, a.label, a.pack_key]);
    assert.deepEqual([(await h.manual(cfg(...keep, ['activity-r3-0', 'Again', 'again']))).status], [409], 'reservation survives restore');
    await h.save('services: Manual\nproducts: Gamma\nservices: After restore');
    const { r } = await h.adapt();
    const issued = new Set(before.filter((x) => x.organisation_id === M.org).flatMap((x) => { const c = JSON.parse(x.configuration_json); return [...c.activities.map((a) => a.key), ...c.packs.map((p) => p.key)]; }));
    assert.ok(!issued.has(keyOf(r.json, 'After restore')), 'restored history still excludes issued keys');
    const db = new Database(target, { readonly: true });
    try { assert.equal(db.pragma('integrity_check', { simple: true }), 'ok'); assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  } finally { await z.stop(); }
});

// ---------------------------------------------------------------- N2
test('N2: obvious phone numbers, contact details, numbered street and post-office addresses and credential indicators are refused with a code and no echo in responses, server logs or audit; branch, warehouse and multilingual labels stay usable; legacy labels stay readable and editable; capacity is server-enforced', { timeout: 240000 }, async (t) => {
  const indep = tree('OPRUN_C01_INDEPENDENT_BASELINE_TREE');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c56-n2-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = path.join(dir, 'live.sqlite');
  const INTEGRATION_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  // Legacy labels written by the independent baseline, which accepted them.
  const old = await import(path.join(indep, 'scripts', 'test-server.mjs')), seed = await import(path.join(indep, 'scripts', 'visual', 'session.mjs'));
  let A, legacyRow;
  { const f = await old.startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY });
    try {
      A = await seed.seedOwner({ ...f, dbPath: live }, { email: 'n2@c56.example.test' });
      const h = harness(f, A, live);
      await h.save('services: Plumbing repairs\nproducts: Retail equipment');
      await h.adapt();
      const c = await h.head();
      const [plumb] = c.configuration.activities.map((a) => a.key);
      await h.context([{ key: plumb, declaration: decl({ role: 'primary', locations: [site('0412 345 678'), site('12 Smith Street Perth', { region: 'WA' })] }) }]);
      legacyRow = h.rows().at(-1);
    } finally { await f.stop(); } }

  const s = await startServer({ DATABASE_PATH: live, INTEGRATION_ENCRYPTION_KEY }); t.after(() => s.stop());
  const h = harness(s, A, live);
  const c = await h.head();
  const [plumb, retail] = c.configuration.activities.map((a) => a.key);
  assert.deepEqual(c.configuration.activities[0].operating_context.declaration.locations.map((x) => x.code), ['0412 345 678', '12 Smith Street Perth'], 'legacy labels readable');
  const refused = ['0412 345 678', '0412345678', '08 9123 4567', '(08) 9123 4567', '+61 412 345 678', '1800-123-456', 'ops@example.test', 'mailto ops@x.test', 'Call: 0412 345 678',
    '12 Smith Street', '5A Hay St', '221B Baker St', '7 Ocean Road', '10 Downing Lane', '1 Beach Rd Perth', '250 Collins Ave', '3/15 Market Way', 'PO Box 123', 'P.O. Box 45', 'P O Box 9', 'Post Office Box 77',
    'شارع 12', '12 شارع', 'मार्ग 5', 'گلی 7', 'سڑک 9', 'sk_live_a1b2c3d4e5', 'password: hunter22x', 'ghp_' + 'A'.repeat(24), 'AKIA' + 'B'.repeat(16)];
  const marker = (v) => v.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 9);
  const auditBefore = h.sql('SELECT COUNT(*) n FROM audit_logs WHERE organisation_id=?', A.org)[0].n;
  for (const label of refused) {
    for (const p of [h.call('POST', OC + '/preview', { ...ex(c), activities: [{ key: retail, declaration: decl({ locations: [site(label)] }) }] }),
      h.call('POST', OC + '/approve', { ...ex(c), activities: [{ key: retail, declaration: decl({ locations: [site(label)] }) }], consent: true, operating_token: 'a'.repeat(64) })]) {
      const r = await p;
      assert.equal(r.status, 400, label);
      assert.equal(r.json.code, PRIVATE, label);
      assert.ok(!r.text.includes(label) && !r.text.includes(marker(label)), 'not echoed: ' + label);
    }
  }
  const log = s.log();
  for (const label of refused) assert.ok(!log.includes(label), 'not in server log: ' + label);
  assert.equal(h.sql('SELECT COUNT(*) n FROM audit_logs WHERE organisation_id=?', A.org)[0].n, auditBefore, 'no audit record for refusals');
  const auditText = JSON.stringify(h.sql('SELECT * FROM audit_logs WHERE organisation_id=?', A.org)) + JSON.stringify(h.sql('SELECT * FROM governance_ledger WHERE organisation_id=?', A.org));
  for (const label of refused.slice(1)) assert.ok(!auditText.includes(label), 'not in audit: ' + label);
  const accepted = ['Shop', 'Branch 12', 'Store 0042', 'Warehouse 7', 'Dock 3', 'Bay 123456', 'Unit 4B', 'Perth CBD', 'North depot', 'Site_09-A', 'مستودع ٣', 'فرع القاهرة', 'शाखा 2', 'गोदाम 14', 'گودام 4', 'لاہور برانچ', 'Ｓｈｏｐ 2'];
  for (const label of accepted) {
    const r = await h.call('POST', OC + '/preview', { ...ex(c), activities: [{ key: retail, declaration: decl({ locations: [site(label)] }) }] });
    assert.equal(r.status, 200, label + ' ' + r.text);
  }
  // Capacity is enforced by the server regardless of the interface.
  const nine = await h.call('POST', OC + '/preview', { ...ex(c), activities: [{ key: retail, declaration: decl({ locations: Array.from({ length: 9 }, (_, i) => site('Site ' + i)) }) }] });
  assert.equal(nine.status, 400);
  // Editing another activity keeps the untouched legacy labels; resubmitting a legacy label needs a replacement.
  let r = await h.context([{ key: retail, declaration: decl({ locations: [site('Warehouse 7')] }) }]);
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.configuration.activities.find((a) => a.key === plumb).operating_context.declaration.locations.map((x) => x.code), ['0412 345 678', '12 Smith Street Perth'], 'legacy context carried forward unchanged');
  const legacyDeclaration = r.json.configuration.activities.find((a) => a.key === plumb).operating_context.declaration;
  r = await h.call('POST', OC + '/preview', { ...ex(await h.head()), activities: [{ key: plumb, declaration: legacyDeclaration }] });
  assert.deepEqual([r.status, r.json.code], [400, PRIVATE], 'a resubmitted legacy label must be replaced');
  r = await h.context([{ key: plumb, declaration: { ...legacyDeclaration, locations: [site('Head office'), site('Perth branch', { region: 'WA' })] } }]);
  assert.equal(r.status, 201, 'legacy label replaced');
  // Adaptive and manual approvals of configurations carrying legacy context still work.
  await h.save('services: Plumbing repairs\nproducts: Retail equipment\nservices: Gas fitting');
  assert.equal((await h.adapt()).r.status, 201);
  assert.deepEqual(h.rows().find((x) => x.revision === legacyRow.revision), legacyRow, 'legacy revision byte-for-byte');
  assert.ok(JSON.stringify((await h.call('GET', R + '/revisions/' + legacyRow.revision)).json.configuration).includes('0412 345 678'), 'historical label readable');
});

// ---------------------------------------------------------------- N3–N5 server contracts
test('N3–N5 server contracts: the proposal carries the registered jurisdiction and its reference status before the first plan, separate from operating jurisdictions; declared role and model never change recommendations; readiness never establishes authorisation', { timeout: 120000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await seedOwner(s, { email: 'n3@c56.example.test' });
  const h = harness(s, A);
  const db = new Database(s.dbPath);
  try { db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(A.org); } finally { db.close(); }
  await h.save('services: Plumbing repairs\nproducts: Retail equipment');
  const { session } = (await h.call('GET', IV)).json;
  await h.call('PUT', IV + '/answers/operating_jurisdictions', { value: 'NZ', state: 'answered', revision: session.revision });
  const d = await h.draft();
  assert.equal(d.current.revision, 0, 'before the first plan');
  const [registered, ...operating] = d.proposal.composition.jurisdictions;
  assert.deepEqual([registered.country, registered.region, registered.status], ['AU', 'WA', 'reference_available']);
  assert.ok(operating.every((j) => j.country !== 'AU' || j.region !== 'WA'), 'operating list separate');
  const { r: plan } = await h.adapt();
  const recommended = (await h.draft()).proposal.composition;
  const [plumb, retail] = plan.json.configuration.activities.map((a) => a.key);
  const primaryBefore = recommended.models[0].activity_key; // the interface marks the first model as primary
  assert.equal(primaryBefore, plumb);
  const r = await h.context([{ key: retail, declaration: decl({ role: 'primary', model: 'services', scope: 'regulated' }) }, { key: plumb, declaration: decl({ role: 'secondary', model: 'products' }) }]);
  const after = (await h.draft()).proposal.composition;
  assert.deepEqual(after.models, recommended.models, 'declared role and model leave interview recommendations unchanged');
  assert.equal(after.models[0].activity_key, primaryBefore, 'declared primary does not move the recommendation');
  assert.deepEqual(after.modules, recommended.modules);
  const oc = r.json.configuration.activities.find((a) => a.key === retail).operating_context;
  assert.deepEqual([oc.readiness, oc.authorisation], ['regulatory_verification_required', 'unverified']);
});

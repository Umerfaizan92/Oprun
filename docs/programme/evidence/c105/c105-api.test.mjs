// CP105 independent API acceptance of the CP104 C03 Slice C1 owner evidence register (Claude-owned).
// Actual server process (scripts/test-server.mjs, real src/server.js) on a disposable SQLite database; the C03 schema
// is installed after normal startup exactly as the accepted Slice A and CP104 fixtures do. Synthetic data only.
// Observations are written to C105_RESULTS when set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner } from '../../../../scripts/visual/session.mjs';
import { installC03Schema, validateC03Startup } from '../../../../src/c03-schema.js';
import { createC03EvidenceService } from '../../../../src/c03-evidence.js';

const ROOT = new URL('../../../../', import.meta.url).pathname;
const R = {};
const note = (k, v) => { R[k] = v; };
const route = '/api/saas/c03/evidence';
const blank = { status: 'not_supplied', method: 'none' };
const declared = { status: 'declared', method: 'owner_attestation', issuer: 'Synthetic Licensing Board', maskedReference: '****Q7', issuedOn: '2024-02-29', effectiveOn: '2024-03-01', expiresOn: '2028-02-28', conditionCodes: ['scope_limited'] };
const submitted = { ...declared, status: 'submitted', sourceRef: 'subscriber_statement' };
const PRIVATE = ['Synthetic Licensing Board', '****Q7', '2024-02-29', '2028-02-28', 'scope_limited', 'Main depot'];
const site = { code: 'Main depot', mode: 'premises', state: 'reported', country: 'AU', region: 'WA' };
const activity = { key: 'repairs', label: 'Repairs', pack_key: 'repair-pack', operating_context: { version: 1, declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'evidence', locations: [site] }, readiness: 'evidence_required', review: 'owner_reviewed', authorisation: 'unverified' } };

async function fixture(t, env = {}) {
  const server = await startServer({ OPRUN_TEST_C03_REGISTER: '1', ...env });
  t.after(() => server.stop());
  const db = new Database(server.dbPath); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
  const owner = await seedOwner(server, { email: 'owner@c105.example.test' });
  const other = await seedOwner(server, { email: 'other@c105.example.test', business: 'Foreign Tenant Pty Ltd' });
  installC03Schema(db);
  const config = (org, actor, revision, activities = [activity]) => db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at) VALUES (?,?,1,?,?,'synthetic',?,?)`)
    .run(org, revision, JSON.stringify({ packs: [], activities }), JSON.stringify({ jurisdiction: { country: 'AU', region: 'WA' }, packs: [] }), actor, new Date().toISOString());
  config(owner.org, owner.uid, 1); config(other.org, other.uid, 1);
  const worker = (org, status = 'active') => { const id = randomUUID(), now = new Date().toISOString(); db.prepare("INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at) VALUES (?,?,'Synthetic Worker','contractor',?,?,?)").run(id, org, status, now, now); return id; };
  // Additional members with their own sessions (legal terms accepted through the API like seedOwner).
  const member = async (org, role, { status = 'active', createdAt = new Date().toISOString(), expires = new Date(Date.now() + 3600000).toISOString(), uid = randomUUID() } = {}) => {
    const now = new Date().toISOString(), token = randomBytes(24).toString('hex');
    if (!db.prepare('SELECT 1 FROM users WHERE id=?').get(uid)) {
      db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, uid.slice(0, 8) + '@c105.example.test', 'Member ' + role, 'x', 'x', now, now);
      db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid);
    }
    db.prepare('INSERT OR REPLACE INTO memberships (organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)').run(org, uid, role, now, 'active');
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, createHash('sha256').update(token).digest('hex'), expires, createdAt, now);
    const cookie = 'fp_session=' + token;
    const legal = await server.call('GET', '/api/saas/legal', { cookie });
    const version = legal.json?.version || legal.json?.data?.version;
    if (version) await server.call('POST', '/api/saas/legal/accept', { cookie, body: { version, agree: true } });
    if (status !== 'active') db.prepare('UPDATE memberships SET status=? WHERE organisation_id=? AND user_id=?').run(status, org, uid);
    return { org, uid, cookie };
  };
  const request = async (url = route, { actor = owner, body, key = randomUUID(), method = body ? 'POST' : 'GET', headers = {} } = {}) => {
    const r = await fetch(server.base + url, { method, headers: { origin: server.base, ...(actor ? { cookie: actor.cookie } : {}), 'content-type': 'application/json', 'idempotency-key': key, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, cache: r.headers.get('cache-control'), json, text };
  };
  const create = (extra = {}) => ({ action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision: 1, metadata: blank, ...extra });
  return { server, db, owner, other, worker, member, request, create, config };
}
const ids = items => items.map(i => i.evidence_id);

test('B authorisation matrix: only an active owner with a live, young, unlocked session lists; refusals disclose nothing', async t => {
  const f = await fixture(t, { SESSION_MAX_AGE_DAYS: '7' });
  const { request, owner, other, member, db } = f;
  const made = [];
  for (let i = 0; i < 3; i++) made.push((await request(route, { body: f.create({ category: ['licence', 'insurance', 'training'][i], metadata: i ? declared : blank }) })).json.evidence_id);
  const ghost = randomUUID();
  const locked = await seedOwner(f.server, { email: 'locked@c105.example.test', business: 'Locked Tenant' });
  f.config(locked.org, locked.uid, 1);
  await request(route, { actor: locked, body: f.create() });
  db.prepare("UPDATE organisation_subscriptions SET trial_ends_at='2000-01-01T00:00:00.000Z',status='trialing',payment_status='unpaid' WHERE organisation_id=?").run(locked.org);
  const actors = {
    activeOwner: owner,
    admin: await member(owner.org, 'admin'),
    superAdmin: await member(owner.org, 'super_admin'),
    director: await member(owner.org, 'director'),
    manager: await member(owner.org, 'manager'),
    employee: await member(owner.org, 'employee'),
    worker: await member(owner.org, 'worker'),
    contractor: await member(owner.org, 'contractor'),
    formerOwnerDemoted: await (async () => { const m = await member(owner.org, 'owner'); db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(owner.org, m.uid); return m; })(),
    formerOwnerRevoked: await member(owner.org, 'owner', { status: 'revoked' }),
    inactiveOwnerSuspended: await member(owner.org, 'owner', { status: 'suspended' }),
    invitedOwner: await member(owner.org, 'owner', { status: 'invited' }),
    expiredSession: await member(owner.org, 'owner', { expires: '2000-01-01T00:00:00.000Z' }),
    tooOldSession: await member(owner.org, 'owner', { createdAt: new Date(Date.now() - 30 * 86400000).toISOString() }),
    lockedPlanOwner: locked,
    foreignTenantOwner: other,
    unauthenticated: null,
  };
  // An owner of the foreign tenant who is only a manager in this tenant, selecting this tenant by header.
  const dual = await member(other.org, 'owner');
  await member(owner.org, 'manager', { uid: dual.uid });
  const out = {};
  for (const [name, actor] of Object.entries(actors)) {
    const list = await request(route, { actor });
    const known = await request(route + '/' + made[1], { actor });
    const unknown = await request(route + '/' + ghost, { actor });
    const histKnown = await request(route + '/' + made[1] + '?revision=1', { actor });
    const histUnknown = await request(route + '/' + ghost + '?revision=1', { actor });
    const post = await request(route, { actor, body: f.create() });
    out[name] = { list: [list.status, list.json?.code ?? list.json?.error ?? null], listCache: list.cache, listItems: list.json?.items ? ids(list.json.items).length : null,
      detailKnownEqualsUnknown: known.status === unknown.status && JSON.stringify(known.json) === JSON.stringify(unknown.json), detail: [known.status, known.json?.code ?? known.json?.error ?? null],
      historyKnownEqualsUnknown: histKnown.status === histUnknown.status && JSON.stringify(histKnown.json) === JSON.stringify(histUnknown.json),
      post: [post.status, post.json?.code ?? post.json?.error ?? null],
      leaks: [list, known, histKnown, post].some(r => made.some(id => r.text.includes(id)) || PRIVATE.some(p => r.text.includes(p))) };
  }
  const dualList = await request(route, { actor: dual, headers: { 'X-Organisation-Id': owner.org } });
  const dualDetail = await request(route + '/' + made[1], { actor: dual, headers: { 'X-Organisation-Id': owner.org } });
  out.foreignOwnerManagerHereViaHeader = { list: [dualList.status, dualList.json?.error ?? dualList.json?.code], detail: [dualDetail.status, dualDetail.json?.code ?? dualDetail.json?.error], leaks: [dualList, dualDetail].some(r => made.some(id => r.text.includes(id))) };
  const strangerHeader = await request(route, { actor: other, headers: { 'X-Organisation-Id': owner.org } });
  out.foreignOwnerHeaderForNonMemberTenant = [strangerHeader.status, strangerHeader.json?.error];
  note('B.matrix', out);
  assert.equal(out.activeOwner.list[0], 200); assert.equal(out.activeOwner.listItems, 3); assert.equal(out.activeOwner.listCache, 'no-store');
  for (const [name, o] of Object.entries(out)) {
    if (name === 'activeOwner' || name.startsWith('foreign')) continue;
    assert.ok(o.list[0] >= 400, name + ' list'); assert.equal(o.leaks, false, name + ' leak'); assert.equal(o.listCache, 'no-store', name + ' cache');
    assert.equal(o.detailKnownEqualsUnknown, true, name + ' detail disclosure'); assert.equal(o.historyKnownEqualsUnknown, true, name + ' history disclosure');
    assert.ok(o.post[0] >= 400, name + ' post');
  }
  assert.deepEqual(out.foreignTenantOwner.list, [200, null]); assert.equal(out.foreignTenantOwner.listItems, 0);
  assert.equal(out.foreignTenantOwner.detailKnownEqualsUnknown, true); assert.equal(out.foreignTenantOwner.leaks, false);
  assert.ok(out.foreignOwnerManagerHereViaHeader.list[0] >= 400); assert.equal(out.foreignOwnerManagerHereViaHeader.leaks, false);
  assert.ok(out.foreignOwnerHeaderForNonMemberTenant[0] >= 400);
  // Exact schema readiness: an altered C03 schema makes the owner list unavailable (checked last; it breaks the fixture).
  const trig = db.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name GLOB 'c03_*' LIMIT 1").pluck().get();
  db.exec('DROP TRIGGER ' + trig);
  const drift = await request(route);
  const driftDetail = await request(route + '/' + made[1]);
  note('B.schemaDrift', { droppedTrigger: trig, list: [drift.status, drift.json?.code], detail: [driftDetail.status, driftDetail.json?.code], leaks: [drift, driftDetail].some(r => made.some(id => r.text.includes(id))) });
  // Fails closed; the observed code (C03_UNAVAILABLE 404 or C03_RETRY 500 when verification throws) is recorded.
  assert.ok(drift.status >= 400 && !drift.json?.items); assert.ok(driftDetail.status >= 400);
  assert.equal(R['B.schemaDrift'].leaks, false);
});

test('C pagination and cursor integrity: limits, ordering, boundaries, tampering, foreign, replay, live inserts, process binding', async t => {
  const f = await fixture(t);
  const { request, other } = f;
  const out = {};
  const empty = await request(); out.empty = empty.json; assert.deepEqual([empty.json.items, empty.json.nextCursor], [[], null]);
  // The platform-wide responseEnvelope (src/saas-platform.js) mirrors successful fields under 'data'.
  assert.deepEqual(Object.keys(empty.json).sort(), ['data', 'items', 'nextCursor', 'ok']);
  assert.deepEqual(empty.json.data, { items: [], nextCursor: null });
  const mk = async n => { for (let i = 0; i < n; i++) await request(route, { body: f.create({ category: ['licence', 'insurance', 'training', 'competency'][i % 4] }) }); };
  await mk(1);
  const single = await request(); out.singlePage = [single.json.items.length, single.json.nextCursor]; assert.deepEqual(out.singlePage, [1, null]);
  await mk(19);
  const twenty = await request(); out.exactDefaultBoundary20 = [twenty.json.items.length, twenty.json.nextCursor]; assert.deepEqual(out.exactDefaultBoundary20, [20, null]);
  await mk(3);
  const p1 = await request(); out.default = [p1.json.items.length, typeof p1.json.nextCursor];
  assert.equal(p1.json.items.length, 20); assert.match(p1.json.nextCursor, /^[0-9a-f-]{36}\.[0-9a-f]{64}$/);
  const p2 = await request(route + '?cursor=' + encodeURIComponent(p1.json.nextCursor)); assert.deepEqual([p2.json.items.length, p2.json.nextCursor], [3, null]);
  const all = [...ids(p1.json.items), ...ids(p2.json.items)];
  assert.deepEqual(all, [...all].sort()); assert.equal(new Set(all).size, 23);
  assert.ok(p1.json.items.every(i => Object.keys(i).sort().join() === 'category,evidence_id,kind,revision,status'));
  // Walk every permitted limit and check exact page boundaries and completeness.
  const walk = async limit => { const seen = []; let c = null, pages = 0; do { const r = await request(route + '?limit=' + limit + (c ? '&cursor=' + encodeURIComponent(c) : '')); assert.equal(r.status, 200); assert.ok(r.json.items.length <= limit); if (r.json.nextCursor) assert.equal(r.json.items.length, limit); seen.push(...ids(r.json.items)); c = r.json.nextCursor; pages++; } while (c); return { seen, pages }; };
  const boundaries = {};
  for (const limit of [1, 2, 7, 10, 22, 23, 24, 49, 50]) { const w = await walk(limit); assert.deepEqual(w.seen, all, 'limit ' + limit); boundaries[limit] = w.pages; }
  out.pagesPerLimit = boundaries; assert.equal(boundaries[23], 1); assert.equal(boundaries[22], 2); assert.equal(boundaries[1], 23);
  // Invalid limits and unsupported parameters.
  const bad = {};
  for (const q of ['limit=0', 'limit=51', 'limit=01', 'limit=1.5', 'limit=-1', 'limit=', 'limit=abc', 'limit=1&limit=2', 'limit[]=1', 'limit[a]=1', 'cursor=', 'offset=1', 'q=licence', 'search=x', 'total=1', 'export=1', 'subject=worker', 'category=licence', 'revision=1', 'workerId=' + randomUUID()]) {
    const r = await request(route + '?' + q); bad[q] = [r.status, r.json?.code]; assert.deepEqual(bad[q], [400, 'C03_INVALID_PAGE'], q);
  }
  out.invalidQueries = bad;
  // Malformed and tampered cursors receive the same response.
  const [cid, sig] = p1.json.nextCursor.split('.');
  const flip = s => s.slice(0, -1) + (s.at(-1) === '0' ? '1' : '0');
  const variants = { random: randomUUID() + '.' + randomBytes(32).toString('hex'), flippedSignature: cid + '.' + flip(sig), swappedId: all[0] + '.' + sig, upperCase: p1.json.nextCursor.toUpperCase(), truncated: p1.json.nextCursor.slice(0, -2), extraSegment: p1.json.nextCursor + '.x', idOnly: cid, notUuid: 'z'.repeat(36) + '.' + sig, shortSig: cid + '.' + sig.slice(0, 32) };
  const tampered = {};
  for (const [k, c] of Object.entries(variants)) { const r = await request(route + '?cursor=' + encodeURIComponent(c)); tampered[k] = [r.status, r.json?.code]; assert.deepEqual(tampered[k], [400, 'C03_INVALID_PAGE'], k); }
  out.tamperedCursors = tampered;
  // Foreign-tenant cursor: the other owner presents this tenant's cursor.
  const foreign = await request(route + '?cursor=' + encodeURIComponent(p1.json.nextCursor), { actor: other }); out.foreignCursor = [foreign.status, foreign.json?.code];
  assert.deepEqual(out.foreignCursor, [400, 'C03_INVALID_PAGE']);
  // Replay of the same cursor returns the same page.
  const replay = await request(route + '?cursor=' + encodeURIComponent(p1.json.nextCursor)); out.replayIdentical = JSON.stringify(replay.json) === JSON.stringify(p2.json); assert.equal(out.replayIdentical, true);
  // Records created between page requests (live traversal): a new record after the cursor appears; one before does not.
  const mid = await request(route + '?limit=10'); const cursor = mid.json.nextCursor, boundary = ids(mid.json.items).at(-1);
  const created = [];
  for (let i = 0; i < 12; i++) created.push((await request(route, { body: f.create() })).json.evidence_id);
  const rest = []; let c = cursor; do { const r = await request(route + '?limit=10&cursor=' + encodeURIComponent(c)); rest.push(...ids(r.json.items)); c = r.json.nextCursor; } while (c);
  const after = created.filter(id => id > boundary), before = created.filter(id => id < boundary);
  out.liveInserts = { createdAfterCursor: after.length, appearedAfterCursor: after.filter(id => rest.includes(id)).length, createdBeforeCursor: before.length, appearedBeforeCursor: before.filter(id => rest.includes(id)).length, duplicatesAcrossPages: ids(mid.json.items).filter(id => rest.includes(id)).length };
  assert.equal(out.liveInserts.appearedAfterCursor, after.length); assert.equal(out.liveInserts.appearedBeforeCursor, 0); assert.equal(out.liveInserts.duplicatesAcrossPages, 0);
  // Revised record shows the latest revision in the summary.
  const rid = created[0];
  await request(route, { body: { action: 'revise', evidenceId: rid, expectedRevision: 1, metadata: declared } });
  const full = await walk(50); const listed = await (async () => { let items = [], c2 = null; do { const r = await request(route + '?limit=50' + (c2 ? '&cursor=' + encodeURIComponent(c2) : '')); items.push(...r.json.items); c2 = r.json.nextCursor; } while (c2); return items; })();
  out.revisedSummary = listed.find(i => i.evidence_id === rid); assert.deepEqual([out.revisedSummary.revision, out.revisedSummary.status], [2, 'declared']);
  assert.equal(full.seen.length, 35);
  // Process binding: a cursor issued by this server process is refused by a separate OS process's service instance
  // on the same database, and that process's own cursors are refused by the server.
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import Database from 'better-sqlite3'; import { createC03EvidenceService } from '${ROOT}src/c03-evidence.js';
    const db=new Database(process.argv[1],{timeout:2000}); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
    const s=createC03EvidenceService(db); const id={organisationId:process.argv[2],actorId:process.argv[3],role:'owner'};
    const foreign=s.list(id,{cursor:process.argv[4]},()=>true); const own=s.list(id,{limit:'5'},()=>true);
    console.log(JSON.stringify({foreign,ownCursor:own.body.nextCursor}));`, f.server.dbPath, f.owner.org, f.owner.uid, p1.json.nextCursor], { encoding: 'utf8' });
  out.crossProcessStderr = child.stderr.slice(-800);
  assert.ok(child.stdout.trim(), 'cross-process child failed: ' + child.stderr.slice(0,700));
  const cross = JSON.parse(child.stdout.trim().split('\n').at(-1));
  const back = await request(route + '?cursor=' + encodeURIComponent(cross.ownCursor));
  out.processBinding = { serverCursorInOtherProcess: [cross.foreign.status, cross.foreign.body.code], otherProcessCursorOnServer: [back.status, back.json?.code] };
  assert.deepEqual(out.processBinding.serverCursorInOtherProcess, [400, 'C03_INVALID_PAGE']);
  assert.deepEqual(out.processBinding.otherProcessCursorOnServer, [400, 'C03_INVALID_PAGE']);
  // Restart recovery: after the invalid page, a fresh first page works without any cursor.
  const fresh = await request(route + '?limit=5'); out.restartRecoveryFirstPage = [fresh.status, fresh.json.items.length]; assert.deepEqual(out.restartRecoveryFirstPage, [200, 5]);
  note('C', out);
});

test('C2 restart: the populated-schema startup fence prevents restarting the real server, so restart invalidation is shown across processes', async t => {
  const f = await fixture(t);
  await f.request(route, { body: f.create() });
  const copyDir = mkdtempSync(join(os.tmpdir(), 'c105-restart-')); t.after(() => rmSync(copyDir, { recursive: true, force: true }));
  f.db.pragma('wal_checkpoint(TRUNCATE)');
  copyFileSync(f.server.dbPath, join(copyDir, 'db.sqlite'));
  let refused = null;
  try { const s2 = await startServer({ OPRUN_TEST_C03_REGISTER: '1', DATABASE_PATH: join(copyDir, 'db.sqlite') }); await s2.stop(); refused = 'STARTED'; } catch (e) { refused = (String(e.message).match(/approved writer cutover|C03[^\n]*/) || [String(e.message).slice(0, 200)])[0]; }
  note('C2.restartOnPopulatedDb', refused);
  assert.notEqual(refused, 'STARTED');
  assert.throws(() => validateC03Startup(f.db), /approved writer cutover/);
});

test('E creation, scope, validation, revision, history, idempotency and lost acknowledgement through the actual routes', async t => {
  const f = await fixture(t);
  const { request, db, owner, other, worker } = f;
  const out = {};
  const active = worker(owner.org), archived = worker(owner.org, 'archived'), inactive = worker(owner.org, 'inactive'), foreign = worker(other.org);
  const r = async (body, opts) => { const x = await request(route, { body, ...opts }); return [x.status, x.json?.code ?? (x.json?.evidence_id ? 'created' : null)]; };
  out.orgCreate = await r(f.create());
  out.activeWorker = await r(f.create({ subject: { kind: 'worker', workerId: active } }));
  out.foreignWorker = await r(f.create({ subject: { kind: 'worker', workerId: foreign } }));
  out.nonexistentWorker = await r(f.create({ subject: { kind: 'worker', workerId: randomUUID() } }));
  out.archivedWorker = await r(f.create({ subject: { kind: 'worker', workerId: archived } }));
  out.inactiveWorker = await r(f.create({ subject: { kind: 'worker', workerId: inactive } }));
  out.scoped = await request(route, { body: f.create({ activityKey: 'repairs', locationCode: 'Main depot' }) }).then(x => [x.status, x.json.jurisdiction_status, x.json.country_code, x.json.subdivision_code, x.json.config_revision]);
  out.unknownActivity = await r(f.create({ activityKey: 'plumbing' }));
  out.locationWithoutActivity = await r(f.create({ locationCode: 'Main depot' }));
  out.unknownLocation = await r(f.create({ activityKey: 'repairs', locationCode: 'Annex' }));
  out.futureConfigRevision = await r(f.create({ configRevision: 2 }));
  f.config(owner.org, owner.uid, 2);
  out.staleConfigRevision = await r(f.create({ configRevision: 1 }));
  out.currentConfigRevision = await r(f.create({ configRevision: 2 }));
  out.categories = {};
  for (const c of ['business_identity', 'licence', 'professional_registration', 'insurance', 'training', 'competency', 'work_eligibility', 'operating_condition', 'medical_clearance', 'verified_licence'])
    out.categories[c] = (await r(f.create({ configRevision: 2, category: c })))[0];
  const v = (m, extra = {}) => r(f.create({ configRevision: 2, metadata: { ...declared, ...m }, ...extra }));
  out.validation = {
    declaredValid: await v({}), submittedValid: await v({ status: 'submitted', sourceRef: 'subscriber_statement' }),
    submittedWithoutSource: await v({ status: 'submitted' }), urlIssuer: await v({ issuer: 'www.example.com' }), htmlIssuer: await v({ issuer: '<img src=x onerror=alert(1)>' }),
    badMask: await v({ maskedReference: 'AB12345' }), fullReference: await v({ maskedReference: '****ABCDE' }), impossibleDate: await v({ issuedOn: '2025-02-30' }),
    issuedAfterEffective: await v({ issuedOn: '2025-01-02', effectiveOn: '2025-01-01' }), expiresBeforeEffective: await v({ expiresOn: '2024-01-01' }),
    unknownCondition: await v({ conditionCodes: ['verified'] }), extraField: await v({ verified: true }), workerStatementOnOrganisation: await v({ status: 'submitted', sourceRef: 'worker_statement_reported' }),
    notSuppliedWithIssuer: await v({ status: 'not_supplied', method: 'none' }), extraTopLevel: await r({ ...f.create({ configRevision: 2 }), approved: true }),
  };
  // Revisions and history.
  const first = await request(route, { body: f.create({ configRevision: 2 }) }); const id = first.json.evidence_id;
  out.revise1to2 = await r({ action: 'revise', evidenceId: id, expectedRevision: 1, metadata: declared });
  out.staleExpectedRevision = await r({ action: 'revise', evidenceId: id, expectedRevision: 1, metadata: { ...declared, issuer: 'Other Board' } });
  const reloaded = await request(route + '/' + id); out.reloadShowsRevision = reloaded.json.revision;
  out.retryAfterReload = await r({ action: 'revise', evidenceId: id, expectedRevision: reloaded.json.revision, metadata: { ...declared, issuer: 'Other Board' } });
  out.toSubmitted = await r({ action: 'revise', evidenceId: id, expectedRevision: 3, metadata: submitted });
  out.submittedBackToDeclared = await r({ action: 'revise', evidenceId: id, expectedRevision: 4, metadata: declared });
  out.reviseToNotSupplied = await r({ action: 'revise', evidenceId: id, expectedRevision: 4, metadata: blank });
  out.reviseForeignRecord = await r({ action: 'revise', evidenceId: id, expectedRevision: 4, metadata: submitted }, { actor: other });
  out.history = {};
  for (const n of [1, 2, 3, 4]) { const h = await request(route + '/' + id + '?revision=' + n); out.history[n] = [h.status, h.json.revision, h.json.status, h.json.issuer]; }
  out.currentIs = (await request(route + '/' + id)).json.revision;
  out.invalidRevisions = {};
  for (const q of ['0', '5', '-1', 'abc', '01', '1.0', '1e1', '99999999999999999']) { const h = await request(route + '/' + id + '?revision=' + q); out.invalidRevisions[q] = [h.status, h.json?.code]; }
  out.revisionRows = db.prepare('SELECT revision,status,issuer FROM c03_evidence_revisions WHERE evidence_id=? ORDER BY revision').all(id);
  out.historicalUpdateRefused = (() => { try { db.prepare("UPDATE c03_evidence_revisions SET issuer='Tampered' WHERE evidence_id=? AND revision=1").run(id); return 'ACCEPTED'; } catch (e) { return e.message; } })();
  out.historicalDeleteRefused = (() => { try { db.prepare('DELETE FROM c03_evidence_revisions WHERE evidence_id=?').run(id); return 'ACCEPTED'; } catch (e) { return e.message; } })();
  // Idempotency.
  const count = () => db.prepare('SELECT (SELECT count(*) FROM c03_evidence)+(SELECT count(*) FROM c03_evidence_revisions) n').get().n;
  const key = randomUUID(), body = f.create({ configRevision: 2, category: 'insurance', metadata: declared });
  const a = await request(route, { body, key }); const n1 = count();
  const b = await request(route, { body, key }); out.sameKeySamePayload = { identical: a.text === b.text, status: [a.status, b.status], rowsUnchanged: count() === n1 };
  out.sameKeyDifferentPayload = await r({ ...body, category: 'training' }, { key });
  const second = await f.member(owner.org, 'owner');
  out.sameKeyOtherOwner = await r(body, { key, actor: second });
  const rk = randomUUID(), rb = { action: 'revise', evidenceId: a.json.evidence_id, expectedRevision: 1, metadata: submitted };
  const ra = await request(route, { body: rb, key: rk }); const rb2 = await request(route, { body: rb, key: rk });
  out.reviseReplay = { identical: ra.text === rb2.text, revisions: db.prepare('SELECT count(*) n FROM c03_evidence_revisions WHERE evidence_id=?').get(a.json.evidence_id).n };
  // Lost acknowledgement: the client abandons the response; an identical retry returns the committed result once.
  const lk = randomUUID(), lb = f.create({ configRevision: 2, category: 'competency' }), before = count();
  const ac = new AbortController();
  const lost = fetch(f.server.base + route, { method: 'POST', signal: ac.signal, headers: { origin: f.server.base, cookie: owner.cookie, 'content-type': 'application/json', 'idempotency-key': lk }, body: JSON.stringify(lb) }).then(() => 'responded', e => 'aborted: ' + e.name);
  await new Promise(res => setTimeout(res, 25)); ac.abort();
  const lostOutcome = await lost; await new Promise(res => setTimeout(res, 300));
  const committed = count() - before;
  const retry = await request(route, { body: lb, key: lk }); const retry2 = await request(route, { body: lb, key: lk });
  out.lostAcknowledgement = { firstAttempt: lostOutcome, rowsAfterLostAttempt: committed, retryStatus: retry.status, retryRepeatIdentical: retry.text === retry2.text, rowsAfterRetries: count() - before };
  note('E', out);
  assert.deepEqual(out.orgCreate, [201, 'created']); assert.deepEqual(out.activeWorker, [201, 'created']);
  for (const k of ['foreignWorker', 'nonexistentWorker', 'archivedWorker', 'inactiveWorker']) assert.deepEqual(out[k], [404, 'C03_UNAVAILABLE'], k);
  assert.deepEqual(out.scoped, [201, 'declared', 'AU', 'WA', 1]);
  for (const k of ['unknownActivity', 'locationWithoutActivity', 'unknownLocation', 'futureConfigRevision', 'staleConfigRevision']) assert.equal(out[k][0], 409, k);
  assert.deepEqual(out.currentConfigRevision, [201, 'created']);
  for (const c of ['business_identity', 'licence', 'professional_registration', 'insurance', 'training', 'competency', 'work_eligibility', 'operating_condition']) assert.equal(out.categories[c], 201, c);
  assert.equal(out.categories.medical_clearance, 400); assert.equal(out.categories.verified_licence, 400);
  assert.equal(out.validation.declaredValid[0], 201); assert.equal(out.validation.submittedValid[0], 201);
  for (const [k, x] of Object.entries(out.validation)) if (!['declaredValid', 'submittedValid'].includes(k)) assert.deepEqual(x, [400, 'C03_INVALID_METADATA'], k);
  assert.equal(out.revise1to2[0], 200); assert.deepEqual(out.staleExpectedRevision, [409, 'C03_REVISION_CONFLICT']); assert.equal(out.reloadShowsRevision, 2);
  assert.equal(out.retryAfterReload[0], 200); assert.equal(out.toSubmitted[0], 200);
  assert.deepEqual(out.submittedBackToDeclared, [409, 'C03_REVISION_CONFLICT']); assert.deepEqual(out.reviseToNotSupplied, [409, 'C03_REVISION_CONFLICT']);
  assert.deepEqual(out.reviseForeignRecord, [404, 'C03_UNAVAILABLE']);
  assert.deepEqual(out.history[1].slice(0, 3), [200, 1, 'not_supplied']); assert.deepEqual(out.history[2].slice(0, 4), [200, 2, 'declared', 'Synthetic Licensing Board']);
  assert.deepEqual(out.history[3].slice(0, 4), [200, 3, 'declared', 'Other Board']); assert.deepEqual(out.history[4].slice(0, 3), [200, 4, 'submitted']); assert.equal(out.currentIs, 4);
  for (const [q, x] of Object.entries(out.invalidRevisions)) assert.ok(x[0] === 400 || x[0] === 404, q);
  assert.equal(out.revisionRows.length, 4); assert.notEqual(out.historicalUpdateRefused, 'ACCEPTED'); assert.notEqual(out.historicalDeleteRefused, 'ACCEPTED');
  assert.equal(out.sameKeySamePayload.identical, true); assert.equal(out.sameKeySamePayload.rowsUnchanged, true);
  assert.deepEqual(out.sameKeyDifferentPayload, [409, 'C03_COMMAND_CONFLICT']); assert.deepEqual(out.sameKeyOtherOwner, [409, 'C03_COMMAND_CONFLICT']);
  assert.equal(out.reviseReplay.identical, true); assert.equal(out.reviseReplay.revisions, 2);
  assert.ok([0, 2].includes(out.lostAcknowledgement.rowsAfterLostAttempt)); assert.equal(out.lostAcknowledgement.rowsAfterRetries, 2);
  assert.ok([200, 201].includes(out.lostAcknowledgement.retryStatus)); assert.equal(out.lostAcknowledgement.retryRepeatIdentical, true);
});

test('F privacy: summaries, audit payloads, server log, ordinary export, live activity and unrelated tenants exclude private evidence', async t => {
  const f = await fixture(t);
  const { request, db, owner, worker } = f;
  const w = worker(owner.org);
  const e1 = (await request(route, { body: f.create({ subject: { kind: 'worker', workerId: w }, activityKey: 'repairs', locationCode: 'Main depot', metadata: submitted }) })).json;
  const out = {};
  const list = await request(); const s = list.json.items[0];
  out.summaryKeys = Object.keys(s).sort(); out.summaryText = list.text;
  out.summaryLeaks = [...PRIVATE, w, 'repairs', 'AU', 'WA', 'subscriber_statement', 'owner_attestation'].filter(p => list.text.includes(p));
  out.auditRows = db.prepare("SELECT action,metadata_json FROM audit_logs WHERE module='c03'").all().map(r => ({ action: r.action, keys: Object.keys(JSON.parse(r.metadata_json || '{}')).sort() }));
  out.auditLeaks = db.prepare("SELECT metadata_json FROM audit_logs").pluck().all().filter(m => PRIVATE.some(p => String(m).includes(p))).length;
  const exp = await request('/api/saas/data-export'); out.dataExport = { status: exp.status, leaks: [...PRIVATE, e1.evidence_id].filter(p => exp.text.includes(p)) };
  const live = await request('/api/saas/live-activity'); out.liveActivity = { status: live.status, mentionsC03: /c03/i.test(live.text) };
  out.serverLogLeaks = [...PRIVATE, e1.evidence_id].filter(p => f.server.log().includes(p));
  note('F', out);
  assert.deepEqual(out.summaryKeys, ['category', 'evidence_id', 'kind', 'revision', 'status']);
  assert.deepEqual(out.summaryLeaks, []);
  for (const a of out.auditRows) assert.deepEqual(a.keys, ['reason_code', 'revision', 'status']);
  assert.equal(out.auditLeaks, 0); assert.deepEqual(out.dataExport.leaks, []); assert.equal(out.liveActivity.mentionsC03, false); assert.deepEqual(out.serverLogLeaks, []);
});

test.after(() => { if (process.env.C105_RESULTS) writeFileSync(process.env.C105_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

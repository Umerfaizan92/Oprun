// CENTRAL-264: individual referral identities, three-level attribution, fraud controls, settlement and reversal.
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { createReferrals } from '../src/referrals.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

function fixture() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT);
    CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,email_verified INTEGER DEFAULT 1);
    CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE referral_codes(id TEXT PRIMARY KEY,organisation_id TEXT UNIQUE,owner_user_id TEXT,code TEXT UNIQUE,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT,status TEXT,paid_at TEXT,payment_ref TEXT);
    CREATE TABLE platform_payment_intake(id TEXT PRIMARY KEY,invoice_id TEXT);
    CREATE TABLE platform_payment_refund_reviews(intake_id TEXT PRIMARY KEY,original_payment_ref TEXT,attempt_id TEXT,created_at TEXT);`);
  const r = createReferrals({ db, secret: 'test-secret-value', baseUrl: () => 'https://oprun.example' });
  const biz = (name, email) => { const o = randomUUID(), u = randomUUID(); db.prepare('INSERT INTO organisations VALUES (?,?,NULL)').run(o, name); db.prepare('INSERT INTO users VALUES (?,?,1)').run(u, email); db.prepare(`INSERT INTO memberships VALUES (?,?,'owner','active')`).run(o, u); return { o, u, email }; };
  return { db, r, biz };
}

test('personal codes are unique, signed links verify and tampering is rejected', () => {
  const { r, biz } = fixture();
  const a = biz('Alpha', 'a@x.test');
  const p = r.personalIdentity(a.o, a.u);
  assert.equal(p.ok, true); assert.match(p.identity.code, /^OP-[A-Z2-9]{8}$/);
  assert.equal(r.personalIdentity(a.o, a.u).identity.code, p.identity.code, 'stable per person');
  const link = r.linkFor(p.identity.code);
  const token = link.split('/r/')[1];
  assert.equal(r.verifyToken(token), p.identity.code);
  assert.equal(r.verifyToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')), null);
  assert.equal(r.verifyToken('OP-AAAAAAAA.' + 'x'.repeat(16)), null);
});

test('historical organisation codes keep working, and a colliding code is never silently dropped', () => {
  const { db, r, biz } = fixture();
  const a = biz('Alpha', 'a@x.test');
  const code = `SP-${a.o.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const b = biz('Beta', 'b@x.test');
  db.prepare(`INSERT INTO referral_codes VALUES (?,?,?,?, 'active','t','t')`).run(randomUUID(), b.o, b.u, code); // B already holds A's derived code
  const issued = r.ensureOrganisationCode(a.o, a.u);
  assert.notEqual(issued.code, code); assert.equal(issued.organisation_id, a.o);
  assert.equal(r.validCode(code), true, 'the historical code still resolves to its holder');
  assert.equal(r.identityByCode(code).organisation_id, b.o);
});

test('three levels are attributed, deeper levels are not, and missing levels stay empty', () => {
  const { db, r, biz } = fixture();
  const [a, b, c, d] = [biz('A', 'a@x.test'), biz('B', 'b@x.test'), biz('C', 'c@x.test'), biz('D', 'd@x.test')];
  const code = (x) => r.personalIdentity(x.o, x.u).identity.code;
  assert.equal(r.attribute({ code: code(a), organisationId: b.o, userId: b.u, email: b.email }).levels, 1);
  assert.equal(r.attribute({ code: code(b), organisationId: c.o, userId: c.u, email: c.email }).levels, 2);
  assert.equal(r.attribute({ code: code(c), organisationId: d.o, userId: d.u, email: d.email }).levels, 3);
  const e = biz('E', 'e@x.test');
  r.attribute({ code: code(d), organisationId: e.o, userId: e.u, email: e.email });
  const row = db.prepare('SELECT * FROM referral_attributions WHERE referred_organisation_id=?').get(e.o);
  const owner = (id) => db.prepare('SELECT organisation_id FROM referral_identities WHERE id=?').get(id).organisation_id;
  assert.deepEqual([owner(row.level1_identity), owner(row.level2_identity), owner(row.level3_identity)], [d.o, c.o, b.o], 'A (level 4) is not attributed');
  assert.deepEqual(r.proposedAllocation(1000, [1]), { 1: 561, 2: 0, 3: 0, retained_by_oprun: 439, payable: false });
});

test('self, same-business, duplicate and inactive referrals are refused', () => {
  const { db, r, biz } = fixture();
  const a = biz('A', 'a@x.test'), code = r.personalIdentity(a.o, a.u).identity.code;
  const n = biz('New', 'n@x.test');
  assert.equal(r.attribute({ code, organisationId: n.o, userId: a.u, email: 'other@x.test' }).reason, 'self_referral');
  const m = biz('M', 'm@x.test');
  assert.equal(r.attribute({ code, organisationId: m.o, userId: m.u, email: 'A@X.TEST' }).reason, 'self_referral', 'same email, any case');
  const k = biz('K', 'k@x.test'); db.prepare(`INSERT INTO memberships VALUES (?,?,'staff','active')`).run(a.o, k.u);
  assert.equal(r.attribute({ code, organisationId: k.o, userId: k.u, email: k.email }).reason, 'same_business');
  const z = biz('Z', 'z@x.test');
  assert.equal(r.attribute({ code, organisationId: z.o, userId: z.u, email: z.email }).ok, true);
  assert.equal(r.attribute({ code, organisationId: z.o, userId: z.u, email: z.email }).reason, 'already_attributed');
  r.revokeIdentity(r.identityByCode(code).id, 'staff');
  const y = biz('Y', 'y@x.test');
  assert.equal(r.attribute({ code, organisationId: y.o, userId: y.u, email: y.email }).reason, 'inactive_code');
});

test('circular chains are cut and high velocity is held for review', () => {
  const { db, r, biz } = fixture();
  const a = biz('A', 'a@x.test'), b = biz('B', 'b@x.test');
  r.attribute({ code: r.personalIdentity(a.o, a.u).identity.code, organisationId: b.o, userId: b.u, email: b.email });
  // A tries to be attributed to B after the fact (A -> B -> A): A's business already referred B.
  db.prepare(`DELETE FROM referral_attributions WHERE referred_organisation_id=?`).run(a.o);
  const res = r.attribute({ code: r.personalIdentity(b.o, b.u).identity.code, organisationId: a.o, userId: a.u, email: a.email });
  const row = db.prepare('SELECT level2_identity FROM referral_attributions WHERE referred_organisation_id=?').get(a.o);
  assert.equal(res.ok, true); assert.equal(row.level2_identity, null, 'the loop back to A is not a level');
  const v = createReferrals({ db, secret: 's2', velocityPerDay: 1 });
  const c = biz('C', 'c@x.test'), d = biz('D', 'd@x.test'), e = biz('E', 'e@x.test');
  const vc = v.personalIdentity(c.o, c.u).identity.code;
  assert.equal(v.attribute({ code: vc, organisationId: d.o, userId: d.u, email: d.email }).status, 'registered');
  assert.equal(v.attribute({ code: vc, organisationId: e.o, userId: e.u, email: e.email }).status, 'review');
});

test('qualification needs a settled invoice; a refund review or void reverses it; the audit chain verifies', () => {
  const { db, r, biz } = fixture();
  const a = biz('A', 'a@x.test'), b = biz('B', 'b@x.test');
  r.attribute({ code: r.personalIdentity(a.o, a.u).identity.code, organisationId: b.o, userId: b.u, email: b.email });
  assert.deepEqual(r.reconcile(), { qualified: 0, reversed: 0 }, 'no settled payment yet');
  db.prepare(`INSERT INTO platform_invoices VALUES ('inv1',?,'sent',NULL,NULL)`).run(b.o);
  assert.equal(r.reconcile().qualified, 0, 'an unpaid invoice does not qualify');
  db.prepare(`UPDATE platform_invoices SET status='paid',paid_at='2026-12-09',payment_ref='pi_1' WHERE id='inv1'`).run();
  assert.equal(r.reconcile().qualified, 1);
  db.prepare(`INSERT INTO platform_payment_intake VALUES ('in1','inv1')`).run();
  db.prepare(`INSERT INTO platform_payment_refund_reviews VALUES ('in1','pi_1',NULL,'t')`).run();
  assert.equal(r.reconcile().reversed, 1);
  assert.equal(db.prepare('SELECT status,reason FROM referral_attributions').get().reason, 'refund');
  assert.equal(r.verifyAudit().ok, true);
  assert.throws(() => db.prepare('UPDATE referral_audit SET actor=?').run('x'), /Append-only/);
  assert.equal(r.reverse('nope', 'chargeback', 'staff').status, 404);
});

test('dashboard shows a referrer only initials and counts, and never offers rewards', () => {
  const { r, biz } = fixture();
  const a = biz('Alpha', 'a@x.test'), b = biz('Bravo Plumbing', 'b@x.test');
  r.attribute({ code: r.personalIdentity(a.o, a.u).identity.code, organisationId: b.o, userId: b.u, email: b.email });
  const d = r.dashboard(a.o, a.u);
  assert.equal(d.direct[0].business, 'B…');
  assert.equal(JSON.stringify(d).includes('b@x.test'), false);
  assert.equal(d.rewards.enabled, false); assert.equal(d.rewards.payouts_enabled, false);
});

test('end to end: routes, signed link, QR, employee access and OPRUN CENTRAL separation', async () => {
  const s = await startServer();
  try {
    const owner = await seedOwner(s);
    const me = await s.call('GET', '/api/saas/referrals/me', { cookie: owner.cookie });
    assert.equal(me.status, 200);
    const d = me.json.data || me.json;
    assert.match(d.code, /^OP-/);
    const qr = await fetch(s.base + '/api/saas/referrals/me/qr.svg', { headers: { cookie: owner.cookie } });
    assert.equal(qr.status, 200); assert.match(await qr.text(), /^<svg/);
    const token = d.link.split('/r/')[1];
    const land = await fetch(s.base + '/r/' + token, { redirect: 'manual' });
    assert.equal(land.status, 302); assert.match(land.headers.get('location'), new RegExp('ref=' + d.code));
    assert.match(land.headers.get('set-cookie') || '', /oprun_ref=.*HttpOnly/i);
    const forged = await fetch(s.base + '/r/' + d.code + '.AAAAAAAAAAAAAAAA', { redirect: 'manual' });
    assert.equal(forged.status, 302); assert.equal(forged.headers.get('set-cookie'), null);
    // An employee (worker) has a personal identity but still cannot read the business referral ledger.
    const Database = (await import('better-sqlite3')).default; const db = new Database(s.dbPath);
    const uid = randomUUID(), token2 = randomBytes(24).toString('hex'), now = new Date().toISOString();
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, 'w@harbour.example.test', 'Worker', 'x', 'x', now, now);
    try { db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(owner.org, uid, 'worker', now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, createHash('sha256').update(token2).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
    db.close();
    const worker = 'fp_session=' + token2;
    assert.equal((await s.call('GET', '/api/saas/referrals', { cookie: worker })).status, 403);
    const wm = await s.call('GET', '/api/saas/referrals/me', { cookie: worker });
    assert.equal(wm.status, 200); assert.notEqual((wm.json.data || wm.json).code, d.code);
    const org = await s.call('GET', '/api/saas/referrals', { cookie: owner.cookie });
    assert.equal(org.status, 200);
    assert.equal((await s.call('GET', '/api/operator/referrals', { cookie: owner.cookie })).status, 401);
    const central = await s.call('GET', '/api/operator/referrals', { headers: { 'x-admin-key': s.adminKey } });
    assert.equal(central.status, 200); assert.equal(central.json.model.payouts_enabled, false); assert.equal(central.json.audit_chain.ok, true);
  } finally { await s.stop(); }
});

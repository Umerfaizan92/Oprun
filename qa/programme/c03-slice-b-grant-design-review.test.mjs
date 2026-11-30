// Claude Slice B reviewer-grant design review (Checkpoint 078). Disposable in-memory SQLite probes only: the exact
// installed C03 v1 DDL plus Claude's corrected DRAFT (docs/programme/evidence/c78/c03-slice-b-grant-draft.sql) on
// minimal synthetic parent tables. Nothing here is installed in the application or implements Slice B.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';

const ROOT = new URL('../../', import.meta.url).pathname;
const now = (ms = 0) => new Date(Date.now() + ms).toISOString();
function probe() {
  const db = new Database(':memory:'); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  db.exec(`CREATE TABLE organisations (id TEXT PRIMARY KEY);
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE memberships (organisation_id TEXT NOT NULL REFERENCES organisations(id), user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(organisation_id,user_id));
    CREATE TABLE workers (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, user_id TEXT, status TEXT NOT NULL DEFAULT 'active');
    CREATE TABLE audit_logs (id TEXT PRIMARY KEY, organisation_id TEXT, user_id TEXT, user_role TEXT, action TEXT, module TEXT, entity_type TEXT, entity_id TEXT, metadata_json TEXT, event_hash TEXT);
    CREATE TABLE workspace_configuration_revisions (organisation_id TEXT NOT NULL, revision INTEGER NOT NULL, configuration_json TEXT NOT NULL, PRIMARY KEY(organisation_id,revision));`);
  db.exec(fs.readFileSync(path.join(ROOT, 'src/c03-schema-v1.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(ROOT, 'docs/programme/evidence/c78/c03-slice-b-grant-draft.sql'), 'utf8'));
  const org = randomUUID(), other = randomUUID();
  db.prepare('INSERT INTO organisations VALUES (?),(?)').run(org, other);
  for (const o of [org, other]) db.prepare("INSERT INTO workspace_configuration_revisions VALUES (?,1,'{}')").run(o);
  const user = (role, status = 'active', o = org) => { const id = randomUUID(); db.prepare('INSERT INTO users VALUES (?)').run(id); db.prepare('INSERT INTO memberships VALUES (?,?,?,?)').run(o, id, role, status); return id; };
  const audit = (o) => { const id = randomUUID(); db.prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?,?,?,?,?)').run(id, o.org ?? org, o.user, o.role ?? 'owner', o.action, 'c03', o.type, o.entity, JSON.stringify(o.meta ?? {}), randomBytes(32).toString('hex')); return id; };
  return { db, org, other, user, audit };
}
// Evidence for a worker subject, authored by `owner`, submitted, declared jurisdiction AU/WA.
function evidence(P, owner, workerUser = null, status = 'submitted', jurisdiction = ['declared', 'AU', 'WA']) {
  const { db, org, audit } = P, wid = randomUUID(), eid = randomUUID();
  db.prepare('INSERT INTO workers (id,organisation_id,user_id) VALUES (?,?,?)').run(wid, org, workerUser);
  db.prepare("INSERT INTO c03_subjects VALUES (?,?,'worker',?)").run(org, 'worker:' + wid, wid);
  db.prepare("INSERT INTO c03_evidence VALUES (?,?,?,'licence',1,NULL,NULL,?,?,?)").run(org, eid, 'worker:' + wid, ...jurisdiction);
  const rev = (r, st, actor = owner) => db.prepare('INSERT INTO c03_evidence_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(org, eid, r, r === 1 ? null : r - 1, st, 'Synthetic Board', null, null, null, null, '[]',
    'owner_attestation', st === 'submitted' ? 'subscriber_statement' : null, actor, now(), r === 1 ? 'initial' : 'metadata_corrected', audit({ user: actor, action: 'c03.evidence_revised', type: 'c03_evidence', entity: eid, meta: { revision: r } }));
  rev(1, status);
  return { wid, eid, subject: 'worker:' + wid, rev };
}
function grant(P, { by, reviewer, subject, category = 'licence', country = 'AU', region = 'WA', method = 'manual_official', effective = now(-1000), expires = now(86400000 * 30), auditOver = {} }) {
  const { db, org, audit } = P, gid = randomUUID();
  const created = audit({ user: by, action: 'c03.review_grant_created', type: 'c03_review_grant', entity: gid, ...auditOver });
  db.prepare('INSERT INTO c03_review_grants VALUES (?,?,?,?,?,?,?,?,?,?)').run(org, gid, reviewer, by, subject, category, country, region, method, created);
  revise(P, gid, 1, { by, effective, expires, disposition: 'active', reason: 'granted' });
  return gid;
}
function revise(P, gid, revision, { by, effective, expires, disposition = 'active', reason = 'shortened', recordedAt = now(), auditOver = {} }) {
  const { db, org, audit } = P;
  db.prepare('INSERT INTO c03_review_grant_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(org, gid, revision, revision === 1 ? null : revision - 1, disposition, effective, expires, reason, by, recordedAt,
    audit({ user: by, action: 'c03.review_grant_revised', type: 'c03_review_grant', entity: gid, meta: { revision }, ...auditOver }));
}
function review(P, { eid, evRev = 1, gid, gRev = 1, reviewer, outcome = 'verified_in_scope', recordedAt = now() }) {
  const { db, org, audit } = P;
  db.prepare('INSERT INTO c03_evidence_reviews VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(org, randomUUID(), eid, evRev, gid, gRev, reviewer, outcome, 'public_official_register', now(), 1, recordedAt,
    audit({ user: reviewer, role: 'admin', action: 'c03.evidence_reviewed', type: 'c03_evidence', entity: eid, meta: { evidence_revision: evRev } }));
}
const refused = (label, fn, pattern = /refused|requires review|CHECK|FOREIGN KEY|immutable/) => assert.throws(fn, pattern, label);

test('Slice B draft: grants are tenant-qualified, owner-granted to an active non-owner member for one exact worker subject, category, jurisdiction and method; self-grant, owner reviewers, organisation subjects, the subject\'s own user, unsupported categories and methods, wrong audit and overlapping grants are refused; revisions are adjacent, owner-recorded and may only shorten or revoke; revocation is terminal; history is immutable', () => {
  const P = probe(), owner = P.user('owner'), owner2 = P.user('owner'), admin = P.user('admin'), manager = P.user('manager');
  const suspended = P.user('admin', 'suspended'), staff = P.user('staff'), foreignAdmin = P.user('admin', 'active', P.other), linked = P.user('staff');
  const E = evidence(P, owner, linked);
  const g = grant(P, { by: owner, reviewer: admin, subject: E.subject });
  assert.ok(g);
  refused('self-grant', () => grant(P, { by: owner, reviewer: owner, subject: E.subject }));
  refused('owner as reviewer', () => grant(P, { by: owner, reviewer: owner2, subject: E.subject }));
  refused('reciprocal owner grant', () => grant(P, { by: owner2, reviewer: owner, subject: E.subject }));
  refused('granted by a non-owner', () => grant(P, { by: admin, reviewer: manager, subject: E.subject }));
  refused('suspended reviewer', () => grant(P, { by: owner, reviewer: suspended, subject: E.subject }));
  refused('staff reviewer', () => grant(P, { by: owner, reviewer: staff, subject: E.subject }));
  refused('foreign-tenant reviewer', () => grant(P, { by: owner, reviewer: foreignAdmin, subject: E.subject }));
  refused('subject\'s own linked user as reviewer', () => { P.db.prepare("UPDATE memberships SET role='admin' WHERE user_id=?").run(linked); try { grant(P, { by: owner, reviewer: linked, subject: E.subject }); } finally { P.db.prepare("UPDATE memberships SET role='staff' WHERE user_id=?").run(linked); } });
  P.db.prepare("INSERT INTO c03_subjects VALUES (?,?,'organisation',NULL)").run(P.org, P.org);
  refused('organisation subject (internal review would be self-review)', () => grant(P, { by: owner, reviewer: manager, subject: P.org }));
  for (const category of ['insurance', 'training', 'competency', 'work_eligibility', 'operating_condition']) refused('category ' + category, () => grant(P, { by: owner, reviewer: manager, subject: E.subject, category }));
  for (const method of ['manual_insurer', 'provider', 'owner_attestation']) refused('method ' + method, () => grant(P, { by: owner, reviewer: manager, subject: E.subject, method }));
  refused('audit by another actor', () => grant(P, { by: owner, reviewer: manager, subject: E.subject, auditOver: { user: owner2 } }));
  refused('audit with a non-owner role', () => grant(P, { by: owner, reviewer: manager, subject: E.subject, auditOver: { role: 'admin' } }));
  refused('overlapping active grant', () => grant(P, { by: owner2, reviewer: admin, subject: E.subject }), /overlapping review grant/);
  const g2 = grant(P, { by: owner, reviewer: manager, subject: E.subject, region: null }); // a different exact scope tuple
  assert.ok(g2);
  // Revisions.
  const base = P.db.prepare('SELECT * FROM c03_review_grant_revisions WHERE grant_id=?').get(g);
  refused('extension', () => revise(P, g, 2, { by: owner, effective: base.effective_at, expires: now(86400000 * 60) }));
  refused('changed effective time', () => revise(P, g, 2, { by: owner, effective: now(-5000), expires: now(86400000 * 10) }));
  refused('same expiry as a "shortening"', () => revise(P, g, 2, { by: owner, effective: base.effective_at, expires: base.expires_at }));
  refused('reviewer revises own grant', () => revise(P, g, 2, { by: admin, effective: base.effective_at, expires: now(86400000 * 10) }));
  refused('non-owner records', () => revise(P, g, 2, { by: manager, effective: base.effective_at, expires: now(86400000 * 10) }));
  refused('revision gap', () => revise(P, g, 3, { by: owner, effective: base.effective_at, expires: now(86400000 * 10) }));
  refused('backdated record', () => revise(P, g, 2, { by: owner, effective: base.effective_at, expires: now(86400000 * 10), recordedAt: now(-3600000) }));
  refused('audit for another revision', () => revise(P, g, 2, { by: owner, effective: base.effective_at, expires: now(86400000 * 10), auditOver: { meta: { revision: 3 } } }));
  refused('expiry not after effective', () => grant(P, { by: owner, reviewer: manager, subject: E.subject, country: 'NZ', region: null, expires: now(-2000) }));
  refused('longer than a year', () => grant(P, { by: owner, reviewer: manager, subject: E.subject, country: 'NZ', region: null, expires: now(86400000 * 400) }));
  const shorter = now(86400000 * 10);
  revise(P, g, 2, { by: owner2, effective: base.effective_at, expires: shorter });
  refused('revocation that also extends', () => revise(P, g, 3, { by: owner, effective: base.effective_at, expires: now(86400000 * 11), disposition: 'revoked', reason: 'revoked_by_owner' }));
  revise(P, g, 3, { by: owner, effective: base.effective_at, expires: shorter, disposition: 'revoked', reason: 'revoked_by_owner' });
  refused('reactivation after revocation', () => revise(P, g, 4, { by: owner, effective: base.effective_at, expires: now(86400000 * 5) }));
  refused('second revocation', () => revise(P, g, 4, { by: owner, effective: base.effective_at, expires: now(86400000 * 5), disposition: 'revoked', reason: 'revoked_by_owner' }));
  assert.ok(grant(P, { by: owner2, reviewer: admin, subject: E.subject }), 'a fresh grant after revocation is a new identity');
  for (const sql of ["UPDATE c03_review_grants SET category='insurance'", 'DELETE FROM c03_review_grants', "UPDATE c03_review_grant_revisions SET disposition='active'", 'DELETE FROM c03_review_grant_revisions'])
    refused(sql, () => P.db.prepare(sql).run(), /immutable/);
});

test('Slice B draft: a review records one exact submitted evidence revision under the cited latest active, unexpired, in-scope grant revision; self-review, review of one\'s own declaration or submission, the subject\'s linked user, the granting owner, a reviewer who became an owner or was suspended, stale evidence or grant revisions, revoked or expired grants, unresolved jurisdiction, other scopes and backdated records are refused; verification revocation needs a prior verification; nothing in a review is an owner override', async () => {
  const P = probe(), owner = P.user('owner'), owner2 = P.user('owner'), admin = P.user('admin'), manager = P.user('manager'), linked = P.user('staff');
  const E = evidence(P, owner, linked);
  const g = grant(P, { by: owner, reviewer: admin, subject: E.subject });
  review(P, { eid: E.eid, gid: g, reviewer: admin });
  review(P, { eid: E.eid, gid: g, reviewer: admin, outcome: 'verification_revoked' });
  // Declared (not submitted) evidence and unresolved jurisdiction.
  const D = evidence(P, owner, null, 'declared');
  refused('declared, not submitted', () => review(P, { eid: D.eid, gid: grant(P, { by: owner, reviewer: admin, subject: D.subject }), reviewer: admin }));
  const U = evidence(P, owner, null, 'submitted', ['unresolved', null, null]);
  refused('unresolved jurisdiction', () => review(P, { eid: U.eid, gid: grant(P, { by: owner, reviewer: admin, subject: U.subject }), reviewer: admin }));
  // A reviewer who authored an earlier revision (e.g. an owner later demoted to admin).
  const former = P.user('owner');
  const F = evidence(P, former);
  P.db.prepare("UPDATE memberships SET role='admin' WHERE user_id=?").run(former);
  const gf = grant(P, { by: owner, reviewer: former, subject: F.subject });
  refused('review of one\'s own submission', () => review(P, { eid: F.eid, gid: gf, reviewer: former }));
  // The subject's linked user cannot even be granted; a reviewer promoted to owner or suspended is refused at decision.
  const E2 = evidence(P, owner, linked);
  const g2 = grant(P, { by: owner, reviewer: manager, subject: E2.subject });
  P.db.prepare("UPDATE memberships SET role='owner' WHERE user_id=?").run(manager);
  refused('reviewer became an owner', () => review(P, { eid: E2.eid, gid: g2, reviewer: manager }));
  P.db.prepare("UPDATE memberships SET role='manager',status='suspended' WHERE user_id=?").run(manager);
  refused('suspended reviewer', () => review(P, { eid: E2.eid, gid: g2, reviewer: manager }));
  P.db.prepare("UPDATE memberships SET status='active' WHERE user_id=?").run(manager);
  refused('another reviewer citing the grant', () => review(P, { eid: E2.eid, gid: g2, reviewer: admin }));
  refused('the granting owner', () => review(P, { eid: E2.eid, gid: g2, reviewer: owner }));
  refused('grant for another subject', () => review(P, { eid: E2.eid, gid: g, reviewer: admin }));
  refused('backdated review', () => review(P, { eid: E2.eid, gid: g2, reviewer: manager, recordedAt: now(-3600000) }));
  refused('revocation without a prior verification', () => review(P, { eid: E2.eid, gid: g2, reviewer: manager, outcome: 'verification_revoked' }));
  // Evidence revised after review: the old revision can no longer be cited.
  review(P, { eid: E2.eid, gid: g2, reviewer: manager });
  E2.rev(2, 'submitted');
  refused('stale evidence revision', () => review(P, { eid: E2.eid, evRev: 1, gid: g2, reviewer: manager }));
  // Grant shortened: the earlier grant revision is stale; revoked: no review.
  const base = P.db.prepare('SELECT * FROM c03_review_grant_revisions WHERE grant_id=?').get(g2);
  const day = now(86400000);
  revise(P, g2, 2, { by: owner2, effective: base.effective_at, expires: day });
  refused('stale grant revision', () => review(P, { eid: E2.eid, evRev: 2, gid: g2, gRev: 1, reviewer: manager }));
  review(P, { eid: E2.eid, evRev: 2, gid: g2, gRev: 2, reviewer: manager });
  revise(P, g2, 3, { by: owner, effective: base.effective_at, expires: day, disposition: 'revoked', reason: 'revoked_conflict' });
  refused('revoked grant', () => review(P, { eid: E2.eid, evRev: 2, gid: g2, gRev: 3, reviewer: manager }));
  // Expired grant: effective in the past, expiring in two seconds.
  const E3 = evidence(P, owner);
  const g3 = grant(P, { by: owner, reviewer: admin, subject: E3.subject, expires: now(2000) });
  await new Promise((r) => setTimeout(r, 2300));
  refused('expired grant', () => review(P, { eid: E3.eid, gid: g3, reviewer: admin }));
  for (const sql of ["UPDATE c03_evidence_reviews SET outcome='rejected'", 'DELETE FROM c03_evidence_reviews']) refused(sql, () => P.db.prepare(sql).run(), /immutable/);
  // The schema has no owner override outcome and no path that changes c03_evidence_revisions.status.
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'docs/programme/evidence/c78/c03-slice-b-grant-draft.sql'), 'utf8'), /override|legal|eligible|work_rights|licence_to_operate/i);
});

// CP100 independent acceptance tests for CP099 corrections A2 (roster integrity), A3 (successor integrity) and
// A4 (outcome intent bound to candidate evidence). Claude-owned. Actual service and actual SQL guards, synthetic
// in-memory fixtures. Service-level refusals and deterministic SQL guards are exercised separately: the SQL probes
// use the test-only trusted writer directly and isolate one invalid condition per probe against a positive control.
// Nothing here measures human review quality (V-10). Observations are written to C100_RESULTS when set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createDb, verifyAuditChain, appendAuditLog } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema, workerIdentityTestWriter } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';

const R = {};
const note = (k, v) => { R[k] = v; };
const refused = (f, re, key) => {
  let msg = null;
  try { f(); } catch (e) { msg = e.message; }
  if (key) note(key, msg === null ? 'ACCEPTED' : 'refused: ' + msg);
  assert.ok(msg !== null, `${key ?? 'operation'} was accepted`);
  if (re) assert.match(msg, re);
  return msg;
};
const ROLLBACK = 'c100 positive control rollback';
// Run f inside a trusted-writer transaction and roll it back; returns 'accepted' or the refusal message.
const control = (write, f) => { try { write(() => { f(); throw new Error(ROLLBACK); }); } catch (e) { return e.message === ROLLBACK ? 'accepted' : e.message; } };

const SQL = s => s.replace(/\s+/g, ' ');
function user(db, id, org, role) {
  db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,'x','x','now','now') ON CONFLICT DO NOTHING").run(id, id + '@example.test', id);
  db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES(?,?,?,'now')").run(org, id, role);
  db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now') ON CONFLICT DO NOTHING").run(id, id, id);
}
const worker = (db, id, org, u) => db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at) VALUES(?,?,?,'synthetic','now','now')").run(id, org, u ?? null);

// World: tenant t with owner, three manager reviewers and one requester per worker.
// Workers S (subject under test), P1, P2, P3, P4, Q. After build(): P1 confirmed X (distinct), P2 confirmed X
// (continuity via P1), P3 confirmed Y (distinct), P4 confirmed W (distinct). S has an admitted open case 'cS'.
function world({ extraWorkers = 0 } = {}) {
  const db = createDb(':memory:');
  installWorkerIdentityTestSchema(db, { isolatedTest: true });
  db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now'),('other','o','o','now','now')`);
  user(db, 'owner', 't', 'owner');
  for (const r of ['rv1', 'rv2', 'rv3']) user(db, r, 't', 'manager');
  const W = ['S', 'P1', 'P2', 'P3', 'P4', 'Q'];
  for (const w of W) { user(db, 'u' + w, 't', 'member'); worker(db, w, 't', 'u' + w); }
  for (let i = 0; i < extraWorkers; i++) worker(db, 'x' + String(i).padStart(3, '0'), 't');
  user(db, 'oowner', 'other', 'owner'); user(db, 'orv', 'other', 'manager'); user(db, 'uF', 'other', 'member'); worker(db, 'F', 'other', 'uF');
  let actor = 'owner', tenant = 't';
  const s = createWorkerIdentityService(db, { enabled: true, authenticatedContext: () => ({ session_id: actor, user_id: actor, organisation_id: tenant }),
    readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
  const as = (a, f, t = 't') => { const pa = actor, pt = tenant; actor = a; tenant = t; try { return f(); } finally { actor = pa; tenant = pt; } };
  const members = () => db.prepare("SELECT id FROM workers WHERE organisation_id='t' ORDER BY id").pluck().all();
  let seq = 0;
  const publish = (id = 'cap' + (seq + 1)) => as('owner', () => { const rev = s.closeRoster(); s.stage({ id, revision: rev, workers: members() }); s.publish({ id, expectedSequence: seq }); seq++; return rev; });
  const exp = Date.now() + 3_600_000;
  const head = w => db.prepare("SELECT * FROM wi_head WHERE tenant='t' AND subject=?").get(w);
  const caseRev = c => db.prepare("SELECT max(revision) n FROM wi_case_event WHERE tenant='t' AND case_id=?").get(c).n;
  // Review helper: open (case-bound when caseId given), record every roster member, optionally finalise.
  const review = ({ id, subject, rv = 'rv1', appt = 'g1', caseId = null, prior = null, support = [], unresolved = [], disposition = 'supported', outcome, finalise = true }) => as(rv, () => {
    s.openReview({ id, subject, appointment: appt, caseId, prior });
    for (const w of members()) s.recordDisposition({ review: id, worker: w, result: unresolved.includes(w) ? 'unresolved' : support.includes(w) ? 'supported' : 'refused' });
    if (finalise) return s.finalise({ review: id, disposition, outcome });
  });
  const open = (caseId, subject, rv = 'rv1', appt = 'g1') => { as('u' + subject, () => s.receive({ id: caseId, subject })); as(rv, () => s.transition({ caseId, expected: 1, expectedHead: null, action: 'admit', appointment: appt })); };
  const establish = (subject, caseId, action, target, support = [], rv = 'rv1', appt = 'g1') => {
    open(caseId, subject, rv, appt);
    review({ id: 'r-' + caseId, subject, rv, appt, caseId, support, outcome: { action, target } });
    return as(rv, () => s.transition({ caseId, expected: 2, expectedHead: null, action, target, appointment: appt, review: 'r-' + caseId }));
  };
  // Dispute subject's current identity through a new case (reviewer rv1 adjudicates the dispute).
  const dispute = (subject, caseId, rv = 'rv1', appt = 'g1') => {
    const h = head(subject);
    as('u' + subject, () => s.receive({ id: caseId, subject }));
    return as(rv, () => s.transition({ caseId, expected: 1, expectedHead: h.revision, action: 'dispute', target: h.identity, appointment: appt }));
  };
  const build = () => {
    publish();
    as('owner', () => { for (const [g, r] of [['g1', 'rv1'], ['g2', 'rv2'], ['g3', 'rv3']]) s.issueAppointment({ id: g, reviewer: r, expires: exp, reviewDue: exp }); });
    establish('P1', 'c1', 'distinct', 'X');
    establish('P2', 'c2', 'continuity', 'X', ['P1']);
    establish('P3', 'c3', 'distinct', 'Y');
    establish('P4', 'c4', 'distinct', 'W');
    open('cS', 'S');
    return api;
  };
  const api = { db, s, as, members, publish, head, caseRev, review, open, establish, dispute, build, write: workerIdentityTestWriter(db), exp };
  return api;
}

// ───────────────────────────── A4: outcome intent and candidate evidence ─────────────────────────────

test('A4-1 CP098 contradictions reproduced with the corrected (explicit-intent) contract are refused at finalisation', () => {
  const w = world().build();
  // CP098 contradiction 1: distinct establishment after a review supporting every candidate.
  w.review({ id: 'k1', subject: 'S', caseId: 'cS', support: w.members(), finalise: false });
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'k1', disposition: 'supported', outcome: { action: 'distinct', target: 'Z' } })), /conflicts with supported peers/, 'A4.cp098.distinctAllSupported');
  // CP098 contradiction 2: continuity to X after a review refusing every candidate, including X's anchors.
  w.review({ id: 'k2', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: [], finalise: false });
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'k2', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /supported target anchor required/, 'A4.cp098.continuityAllRefused');
  // Neither review produced an intent, a decision or a case outcome; the case is still open at revision 2.
  assert.equal(w.db.prepare("SELECT count(*) n FROM wi_final WHERE review IN ('k1','k2')").get().n, 0);
  assert.equal(w.db.prepare('SELECT count(*) n FROM wi_intent').get().n, 4);
  assert.equal(w.caseRev('cS'), 2);
  // The original CP098 call shape (no outcome) on a case-bound supported review is refused for the omitted field;
  // recorded separately because that refusal alone would not prove the contradiction is resolved.
  w.review({ id: 'k3', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: w.members(), finalise: false });
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'k3', disposition: 'supported' })), null, 'A4.cp098.omittedIntent');
});

test('A4-2 valid distinct establishment; distinct to an existing identity refused; subject self-support is not peer evidence', () => {
  const w = world().build();
  refused(() => w.review({ id: 'd0', subject: 'S', caseId: 'cS', support: ['S'], outcome: { action: 'distinct', target: 'X' } }), /identity already exists/, 'A4.distinct.existingTarget');
  w.review({ id: 'd1', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['S'], outcome: { action: 'distinct', target: 'Z' } });
  assert.deepEqual({ ...w.db.prepare("SELECT action,target,anchor,anchor_revision FROM wi_intent WHERE review='d1'").get() }, { action: 'distinct', target: 'Z', anchor: null, anchor_revision: null });
  // Intent binds exact action and target: a different action or target with the same review is refused.
  refused(() => w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'distinct', target: 'Z2', appointment: 'g2', review: 'd1' })), /exact review outcome/, 'A4.distinct.wrongTargetAtLifecycle');
  refused(() => w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'Z', appointment: 'g2', review: 'd1' })), /exact review outcome/, 'A4.distinct.wrongActionAtLifecycle');
  assert.equal(w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'distinct', target: 'Z', appointment: 'g2', review: 'd1' })), 3);
  assert.equal(w.head('S').identity, 'Z');
  note('A4.distinct.valid', 'accepted');
});

test('A4-3 valid continuity pins the exact supported anchor and its relationship revision', () => {
  const w = world().build();
  w.review({ id: 'n1', subject: 'S', caseId: 'cS', support: ['S', 'P2'], outcome: { action: 'continuity', target: 'X' } });
  const i = w.db.prepare("SELECT * FROM wi_intent WHERE review='n1'").get();
  assert.equal(i.anchor, 'P2'); assert.equal(i.anchor_revision, w.head('P2').revision);
  const b = w.db.prepare("SELECT * FROM wi_case_review WHERE review='n1'").get();
  const r = w.db.prepare("SELECT * FROM wi_review WHERE id='n1'").get();
  note('A4.intent.binding', { case: b.case_id, caseRevision: b.case_revision, subject: r.subject, publication: r.publication, action: i.action, target: i.target, anchor: i.anchor, anchorRevision: i.anchor_revision });
  assert.equal(w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'n1' })), 3);
  assert.equal(w.head('S').identity, 'X');
  assert.deepEqual({ ...w.db.prepare("SELECT case_id,revision,review FROM wi_case_outcome WHERE review='n1'").get() }, { case_id: 'cS', revision: 3, review: 'n1' });
  note('A4.continuity.valid', 'accepted');
});

test('A4-4 wrong-target support, contradictory supported targets and unresolved evidence are refused', () => {
  const w = world().build();
  w.review({ id: 'w1', subject: 'S', caseId: 'cS', support: ['P3'], finalise: false });
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'w1', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /not a usable target/, 'A4.wrongTargetSupport');
  w.review({ id: 'w2', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['P1', 'P3'], finalise: false });
  for (const [k, o] of [['X', { action: 'continuity', target: 'X' }], ['Y', { action: 'continuity', target: 'Y' }], ['distinct', { action: 'distinct', target: 'Z' }]])
    refused(() => w.as('rv2', () => w.s.finalise({ review: 'w2', disposition: 'supported', outcome: o })), null, 'A4.contradictory.' + k);
  w.review({ id: 'w3', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: ['P1'], unresolved: ['Q'], finalise: false });
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'w3', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), null, 'A4.unresolved');
  // A supported peer that has no relationship at all (Q) blocks both continuity and distinct.
  w.as('rv3', () => w.s.recordDisposition({ review: 'w3', worker: 'Q', result: 'supported' }));
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'w3', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /not a usable target/, 'A4.supportedPeerWithoutIdentity.continuity');
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'w3', disposition: 'supported', outcome: { action: 'distinct', target: 'Z' } })), /conflicts/, 'A4.supportedPeerWithoutIdentity.distinct');
  assert.equal(w.db.prepare('SELECT count(*) n FROM wi_final WHERE review GLOB \'w*\'').get().n, 0);
});

test('A4-5 held, disputed, retired and privacy-restricted anchors are refused; anchor change after finalisation is refused', () => {
  // Held and disputed: P2 disputes X, so X is held and P2 is disputed.
  let w = world().build();
  w.dispute('P2', 'dP2');
  w.review({ id: 'h1', subject: 'S', caseId: 'cS', rv: 'rv2', appt: 'g2', support: ['P1'], finalise: false });
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'h1', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /supported target anchor required/, 'A4.anchor.held');
  w.as('rv2', () => w.s.recordDisposition({ review: 'h1', worker: 'P2', result: 'supported' }));
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'h1', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /not a usable target/, 'A4.anchor.disputed');

  // Retired: P4 (W) corrected to new identity V, W retired by the correction's reviewer; support P4? P4 now V.
  // Use a fresh world: P4's W is retired after its only member moves to V; then nobody anchors W.
  w = world().build();
  w.dispute('P4', 'dP4');
  w.review({ id: 'cv', subject: 'P4', rv: 'rv2', appt: 'g2', caseId: 'dP4', support: [], outcome: { action: 'correct_distinct', target: 'V' } });
  w.as('rv2', () => w.s.transition({ caseId: 'dP4', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'V', appointment: 'g2', review: 'cv' }));
  w.as('rv2', () => w.s.supersede({ caseId: 'dP4', revision: 3, identity: 'W', appointment: 'g2' }));
  w.review({ id: 'rt', subject: 'S', caseId: 'cS', support: ['P4'], finalise: false });
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'rt', disposition: 'supported', outcome: { action: 'continuity', target: 'W' } })), /not a usable target/, 'A4.anchor.retiredTarget');
  // Pinned anchor changes after finalisation: finalise continuity X pinned to P1, then P1 is disputed.
  w.review({ id: 'pc', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  w.dispute('P1', 'dP1');
  refused(() => w.as('rv3', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g3', review: 'pc' })), null, 'A4.anchor.changedAfterFinalisation.lifecycle');
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'pc', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), null, 'A4.anchor.changedAfterFinalisation.replay');

  // Privacy-restricted anchor after finalisation (tenant-wide privacy blocks new reviews, so restrict after finalise).
  w = world().build();
  w.review({ id: 'pv', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  w.as('owner', () => w.s.restrictPrivacy({ subject: 'P1', status: 'unknown' }));
  // restrictPrivacy advances the identity clock, so the pinned publication is no longer current: refused before evidence.
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'pv' })), null, 'A4.anchor.privacyRestricted');
  assert.equal(w.caseRev('cS'), 2);
});

test('A4-6 reaffirmation: exact disputed predecessor required; zero supported peers valid; conflicting support refused', () => {
  const w = world().build();
  w.dispute('P2', 'dP2'); // P2 disputed X, hold on X
  w.review({ id: 'ra', subject: 'P2', rv: 'rv2', appt: 'g2', caseId: 'dP2', support: ['P3'], finalise: false });
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ra', disposition: 'supported', outcome: { action: 'reaffirm', target: 'X' } })), /not a usable target/, 'A4.reaffirm.conflictingPeer');
  w.as('rv2', () => w.s.recordDisposition({ review: 'ra', worker: 'P3', result: 'refused' }));
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ra', disposition: 'supported', outcome: { action: 'reaffirm', target: 'Y' } })), /invalid outcome target/, 'A4.reaffirm.wrongTarget');
  w.as('rv2', () => w.s.finalise({ review: 'ra', disposition: 'supported', outcome: { action: 'reaffirm', target: 'X' } }));
  note('A4.reaffirm.zeroPeersFinalise', 'accepted');
  // Previous adjudicator conflict is preserved (rv1 disputed it); rv2 performs the reaffirmation.
  assert.equal(w.as('rv2', () => w.s.transition({ caseId: 'dP2', expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', appointment: 'g2', review: 'ra' })), 3);
  assert.equal(w.head('P2').status, 'confirmed');
  assert.equal(w.db.prepare("SELECT count(*) n FROM wi_outstanding").get().n, 0);
  note('A4.reaffirm.valid', 'accepted');
});

test('A4-7 both correction variants: correct-to-existing needs agreeing supported anchor; correct-to-new needs no supported peer', () => {
  const w = world().build();
  w.dispute('P2', 'dP2');
  w.review({ id: 'ce0', subject: 'P2', rv: 'rv2', appt: 'g2', caseId: 'dP2', support: [], finalise: false });
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct', target: 'Y' } })), /supported target anchor required/, 'A4.correct.noSupport');
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct', target: 'X' } })), /invalid outcome target/, 'A4.correct.sameIdentity');
  for (const p of ['P3', 'P4']) w.as('rv2', () => w.s.recordDisposition({ review: 'ce0', worker: p, result: 'supported' }));
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct', target: 'Y' } })), /not a usable target/, 'A4.correct.contradictorySupport');
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct_distinct', target: 'N' } })), /conflicts/, 'A4.correctDistinct.withSupport');
  w.as('rv2', () => w.s.recordDisposition({ review: 'ce0', worker: 'P4', result: 'refused' }));
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct', target: 'W' } })), /not a usable target/, 'A4.correct.wrongTarget');
  w.as('rv2', () => w.s.finalise({ review: 'ce0', disposition: 'supported', outcome: { action: 'correct', target: 'Y' } }));
  assert.equal(w.as('rv2', () => w.s.transition({ caseId: 'dP2', expected: 2, expectedHead: 2, action: 'correct', target: 'Y', appointment: 'g2', review: 'ce0' })), 3);
  assert.equal(w.head('P2').identity, 'Y');
  note('A4.correct.valid', 'accepted');
  // correct_distinct on another disputed subject
  w.dispute('P3', 'dP3');
  w.review({ id: 'cn', subject: 'P3', rv: 'rv3', appt: 'g3', caseId: 'dP3', support: ['P3'], finalise: false });
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'cn', disposition: 'supported', outcome: { action: 'correct_distinct', target: 'X' } })), /identity already exists/, 'A4.correctDistinct.existingTarget');
  w.as('rv3', () => w.s.finalise({ review: 'cn', disposition: 'supported', outcome: { action: 'correct_distinct', target: 'N' } }));
  assert.equal(w.as('rv3', () => w.s.transition({ caseId: 'dP3', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'N', appointment: 'g3', review: 'cn' })), 3);
  note('A4.correctDistinct.valid', 'accepted');
});

test('A4-8 stale case revision, stale publication and authority loss refuse finalisation and lifecycle', () => {
  // Stale case revision at lifecycle and at finalisation (join changes a disputed case's revision).
  let w = world().build();
  w.review({ id: 's1', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 1, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 's1' })), /stale case/, 'A4.staleCase.lifecycle');
  w.dispute('P2', 'dP2');
  w.review({ id: 's2', subject: 'P2', rv: 'rv2', appt: 'g2', caseId: 'dP2', support: [], finalise: false });
  w.as('uP2', () => w.s.transition({ caseId: 'dP2', expected: 2, expectedHead: 2, action: 'join' }));
  refused(() => w.as('rv2', () => w.s.finalise({ review: 's2', disposition: 'supported', outcome: { action: 'reaffirm', target: 'X' } })), /predecessor changed/, 'A4.staleCase.finalise');
  // Stale publication after finalisation: a republished snapshot makes the decision unusable for lifecycle.
  w = world().build();
  w.review({ id: 'p1', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  w.db.prepare("UPDATE workers SET status='inactive' WHERE id='Q'").run();
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'p1' })), /exact supported review/, 'A4.stalePublication.materialChange');
  w.publish();
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'p1' })), /exact supported review/, 'A4.stalePublication.republished');
  // Authority loss after finalisation: reviewer membership removed.
  w = world().build();
  w.review({ id: 'a1', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  w.db.prepare("DELETE FROM memberships WHERE user_id='rv1' AND organisation_id='t'").run();
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'a1' })), null, 'A4.authorityLoss.reviewer');
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'a1', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), null, 'A4.authorityLoss.replay');
  // Requester authority loss.
  w = world().build();
  w.review({ id: 'a2', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  w.db.prepare("UPDATE users SET status='suspended' WHERE id='uS'").run();
  w.db.prepare("UPDATE users SET status='active' WHERE id='uS'").run();
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'a2' })), null, 'A4.authorityLoss.requesterIncarnation');
  assert.equal(w.caseRev('cS'), 2);
});

test('A4-9 replay and successor associations; accounting-only and refused decisions never acquire lifecycle authority (service)', () => {
  const w = world().build();
  w.review({ id: 'rp', subject: 'S', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  const g = w.db.prepare("SELECT generation FROM wi_decision WHERE review='rp'").get().generation;
  assert.equal(w.as('rv1', () => w.s.finalise({ review: 'rp', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), g);
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'rp', disposition: 'supported', outcome: { action: 'distinct', target: 'Z' } })), /conflicting outcome replay/, 'A4.replay.differentOutcome');
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'rp', disposition: 'supported' })), /conflicting outcome replay/, 'A4.replay.omittedOutcome');
  refused(() => w.as('rv1', () => w.s.finalise({ review: 'rp', disposition: 'refused', outcome: { action: 'continuity', target: 'X' } })), /conflicting decision replay/, 'A4.replay.differentDisposition');
  // Accounting-only review (no case): supported decision, no intent; cannot be finalised with an outcome and cannot drive lifecycle.
  w.review({ id: 'acc', subject: 'S', rv: 'rv2', appt: 'g2', support: ['P1'], finalise: false });
  refused(() => w.as('rv2', () => w.s.finalise({ review: 'acc', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })), /outcome requires a supported case review/, 'A4.accountingOnly.withOutcome');
  w.as('rv2', () => w.s.finalise({ review: 'acc', disposition: 'supported' }));
  assert.equal(w.db.prepare("SELECT count(*) n FROM wi_intent WHERE review='acc'").get().n, 0);
  refused(() => w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g2', review: 'acc' })), /exact supported review/, 'A4.accountingOnly.lifecycle');
  // Refused case-bound decision: outcome refused at finalisation; lifecycle refused.
  w.review({ id: 'rf', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: ['P1'], finalise: false });
  refused(() => w.as('rv3', () => w.s.finalise({ review: 'rf', disposition: 'refused', outcome: { action: 'continuity', target: 'X' } })), /outcome requires a supported case review/, 'A4.refusedDecision.withOutcome');
  w.as('rv3', () => w.s.finalise({ review: 'rf', disposition: 'refused' }));
  refused(() => w.as('rv3', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g3', review: 'rf' })), /exact supported review/, 'A4.refusedDecision.lifecycle');
  // Successor of the refused case review, by a different reviewer, carries its own intent and drives the lifecycle.
  w.review({ id: 'sc', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', prior: 'rf', support: ['P2'], outcome: { action: 'continuity', target: 'X' } });
  assert.equal(w.db.prepare("SELECT prior FROM wi_review WHERE id='sc'").get().prior, 'rf');
  // The predecessor's refused decision remains unusable; the successor is used.
  refused(() => w.as('rv3', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g3', review: 'rf' })), /exact supported review/);
  assert.equal(w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g2', review: 'sc' })), 3);
  // A consumed decision cannot be consumed again.
  refused(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 3, expectedHead: 1, action: 'continuity', target: 'X', appointment: 'g1', review: 'rp' })), null, 'A4.consumedReuse');
  note('A4.successor.valid', 'accepted');
  assert.ok(verifyAuditChain(w.db, 't').ok);
});

test('A4-10 deterministic SQL guards on intent, decision and outcome, isolated from service checks', () => {
  const w = world().build();
  const { db, write } = w;
  // Prepare a finalised-but-undecided review in a trusted transaction context: the service is bypassed entirely.
  const rid = 'sq';
  w.review({ id: rid, subject: 'S', caseId: 'cS', support: ['P1'], finalise: false });
  const insFinal = () => db.prepare("INSERT INTO wi_final VALUES('t',?)").run(rid);
  const insIntent = (a, t, an = null, ar = null) => db.prepare('INSERT INTO wi_intent VALUES(?,?,?,?,?,?)').run('t', rid, a, t, an, ar);
  const p1rev = w.head('P1').revision;
  const out = {};
  out.continuityValidControl = control(write, () => { insFinal(); insIntent('continuity', 'X', 'P1', p1rev); });
  out.distinctWithSupportedPeer = control(write, () => { insFinal(); insIntent('distinct', 'Z'); });
  out.continuityAnchorNotSupported = control(write, () => { insFinal(); insIntent('continuity', 'X', 'P2', w.head('P2').revision); });
  out.continuityAnchorOtherIdentity = control(write, () => { insFinal(); insIntent('continuity', 'Y', 'P1', p1rev); });
  out.continuityAnchorWrongRevision = control(write, () => { insFinal(); insIntent('continuity', 'X', 'P1', p1rev + 1); });
  out.continuityMissingAnchor = control(write, () => { insFinal(); insIntent('continuity', 'X'); });
  out.intentWithoutFinal = control(write, () => { insIntent('continuity', 'X', 'P1', p1rev); });
  w.review({ id: 'acc0', subject: 'S', rv: 'rv2', appt: 'g2', support: ['P1'], finalise: false });
  w.as('rv2', () => w.s.finalise({ review: 'acc0', disposition: 'supported' }));
  out.intentForAccountingOnlyReview = control(write, () => db.prepare("INSERT INTO wi_intent VALUES('t','acc0','continuity','X','P1',?)").run(p1rev));
  // Every supported peer must agree with the target: P1 (X) and P3 (Y) supported; intent continuity→X anchored on P1.
  w.as('rv1', () => w.s.recordDisposition({ review: rid, worker: 'P3', result: 'supported' }));
  out.continuityWithDisagreeingSupportedPeer = control(write, () => { insFinal(); insIntent('continuity', 'X', 'P1', p1rev); });
  w.as('rv1', () => w.s.recordDisposition({ review: rid, worker: 'P3', result: 'refused' }));
  // Decision without intent for a case-bound supported review.
  const insDecision = () => {
    const r = db.prepare("SELECT * FROM wi_review WHERE id=?").get(rid);
    const ap = db.prepare("SELECT * FROM wi_appointment WHERE id=?").get(r.appointment);
    const ev = db.prepare("SELECT id FROM audit_logs ORDER BY rowid DESC LIMIT 1").get().id;
    db.prepare('INSERT INTO wi_decision VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('t', r.subject, 99, rid, r.publication, r.capture, r.requester, r.requester_generation, r.appointment, r.reviewer, r.reviewer_generation, ap.issuer, ap.issuer_generation, 'supported', ev);
  };
  out.caseDecisionWithoutIntent = control(write, () => { insFinal(); insDecision(); });
  // Immutability of intent.
  w.as('rv1', () => w.s.finalise({ review: rid, disposition: 'supported', outcome: { action: 'continuity', target: 'X' } }));
  out.intentUpdate = control(write, () => db.prepare("UPDATE wi_intent SET target='Y' WHERE review=?").run(rid));
  out.intentDelete = control(write, () => db.prepare("DELETE FROM wi_intent WHERE review=?").run(rid));
  out.intentUpdateOutsideWriter = (() => { try { db.prepare("UPDATE wi_intent SET target='Y' WHERE review=?").run(rid); return 'accepted'; } catch (e) { return e.message; } })();
  note('A4.sql', out);
  assert.equal(out.continuityValidControl, 'accepted');
  for (const k of ['distinctWithSupportedPeer', 'continuityAnchorNotSupported', 'continuityAnchorOtherIdentity', 'continuityAnchorWrongRevision', 'continuityMissingAnchor', 'intentWithoutFinal', 'intentForAccountingOnlyReview', 'caseDecisionWithoutIntent', 'intentUpdate', 'intentDelete', 'intentUpdateOutsideWriter'])
    assert.notEqual(out[k], 'accepted', k);
});

test('A4-11 SQL boundary: can an accounting-only decision acquire lifecycle authority by late binding? (trusted writer only)', () => {
  const w = world().build();
  const { db, write } = w;
  // Accounting-only supported decision, legitimately produced by the service (no case binding, no intent).
  w.review({ id: 'acc', subject: 'S', support: ['P1'], finalise: false });
  w.as('rv1', () => w.s.finalise({ review: 'acc', disposition: 'supported' }));
  const p1rev = w.head('P1').revision;
  const late = {};
  late.lateCaseReview = control(write, () => db.prepare("INSERT INTO wi_case_review VALUES('t','acc','cS',2)").run());
  late.lateCaseReviewPlusIntent = control(write, () => { db.prepare("INSERT INTO wi_case_review VALUES('t','acc','cS',2)").run(); db.prepare("INSERT INTO wi_intent VALUES('t','acc','continuity','X','P1',?)").run(p1rev); });
  // If both raw rows are accepted, does the actual service lifecycle then consume the accounting-only decision?
  let serviceConsumes = 'not attempted';
  if (late.lateCaseReviewPlusIntent === 'accepted') {
    write(() => { db.prepare("INSERT INTO wi_case_review VALUES('t','acc','cS',2)").run(); db.prepare("INSERT INTO wi_intent VALUES('t','acc','continuity','X','P1',?)").run(p1rev); });
    try { serviceConsumes = 'accepted: revision ' + w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'acc' })); }
    catch (e) { serviceConsumes = 'refused: ' + e.message; }
  }
  late.serviceConsumesLateBoundAccountingDecision = serviceConsumes;
  late.headAfter = w.head('S') ? { identity: w.head('S').identity, status: w.head('S').status } : null;
  late.caseOutcome = db.prepare("SELECT review FROM wi_case_outcome WHERE case_id='cS'").pluck().all();
  note('A4.sql.lateBinding', late);
});

test('A4-12 SQL boundary: supported-peer agreement for continuity and reaffirmation is enforced only in the service', () => {
  const w = world().build();
  const { db, write } = w;
  w.review({ id: 'ag', subject: 'S', caseId: 'cS', support: ['P1', 'P3'], finalise: false });
  const p1rev = w.head('P1').revision;
  const r = {};
  r.sqlAcceptsIntentWithDisagreeingPeer = control(write, () => { db.prepare("INSERT INTO wi_final VALUES('t','ag')").run(); db.prepare("INSERT INTO wi_intent VALUES('t','ag','continuity','X','P1',?)").run(p1rev); });
  if (r.sqlAcceptsIntentWithDisagreeingPeer === 'accepted') {
    // Persist raw final, intent and a raw supported decision, then let the actual service try to consume it.
    const rawDecision = () => {
      const rv = db.prepare("SELECT * FROM wi_review WHERE id='ag'").get(), ap = db.prepare('SELECT * FROM wi_appointment WHERE id=?').get(rv.appointment);
      const ev = appendAuditLog(db, { organisation_id: 't', user_id: rv.reviewer, user_role: 'manager', module: 'worker_identity', action: 'worker_identity.decision', entity_type: 'worker_identity', entity_id: 'ag', metadata: {} }).id;
      const gen = db.prepare("SELECT coalesce(max(generation),0)+1 n FROM wi_decision WHERE tenant='t' AND subject=?").get(rv.subject).n;
      db.prepare('INSERT INTO wi_decision VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('t', rv.subject, gen, 'ag', rv.publication, rv.capture, rv.requester, rv.requester_generation, rv.appointment, rv.reviewer, rv.reviewer_generation, ap.issuer, ap.issuer_generation, 'supported', ev);
    };
    r.rawDecisionWithServiceAuditEvent = control(write, () => { db.prepare("INSERT INTO wi_final VALUES('t','ag')").run(); db.prepare("INSERT INTO wi_intent VALUES('t','ag','continuity','X','P1',?)").run(p1rev); rawDecision(); });
    r.sqlAcceptsSupportedDecisionAfterRawIntent = r.rawDecisionWithServiceAuditEvent;
    if (r.rawDecisionWithServiceAuditEvent === 'accepted') write(() => { db.prepare("INSERT INTO wi_final VALUES('t','ag')").run(); db.prepare("INSERT INTO wi_intent VALUES('t','ag','continuity','X','P1',?)").run(p1rev); rawDecision(); });
    try { r.serviceLifecycle = 'accepted: revision ' + w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'ag' })); } catch (e) { r.serviceLifecycle = 'refused: ' + e.message; }
    try { w.as('rv1', () => w.s.finalise({ review: 'ag', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })); r.serviceReplay = 'accepted'; } catch (e) { r.serviceReplay = 'refused: ' + e.message; }
    // Can a raw writer complete the lifecycle rows directly? (outcome trigger checks intent and pinned anchor only)
    r.rawLifecycle = control(write, () => {
      const c = db.prepare("SELECT * FROM wi_case WHERE id='cS'").get(), p = db.prepare("SELECT * FROM wi_period WHERE actor='rv1'").get();
      db.prepare("INSERT INTO wi_case_event VALUES('t','cS',3,2,'rv1',?,'continuity','resolved')").run(p.generation);
      db.prepare("INSERT INTO wi_link VALUES('t','S',1,NULL,'cS',3,'X','confirmed')").run();
      db.prepare("INSERT INTO wi_case_outcome VALUES('t','cS',3,'ag')").run();
    });
  }
  note('A4.sql.peerAgreement', r);
});

// ───────────────────────────── A2: roster integrity ─────────────────────────────

test('A2-1 database roster guards: fabricated, foreign, missing, duplicate, wrong count, stale revision (isolated)', () => {
  const w = world();
  const { db, write } = w;
  db.exec("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at,status) VALUES('arch','t','s','now','now','archived'),('inact','t','s','now','now','inactive')");
  const all = w.members();
  write(() => db.exec("INSERT INTO wi_clock VALUES('t',1)"));
  const ins = (wk, rev = 1, t = 't') => db.prepare('INSERT INTO wi_roster VALUES(?,?,?)').run(t, rev, wk);
  const close = (n, rev = 1) => db.prepare('INSERT INTO wi_roster_closed VALUES(?,?,?,?)').run('t', rev, n, 'a'.repeat(64));
  const out = {};
  out.validControl = control(write, () => { for (const x of all) ins(x); close(all.length); });
  out.fabricated = control(write, () => ins('ghost'));
  out.foreignTenantWorker = control(write, () => ins('F'));
  out.staleRevisionInsert = control(write, () => ins('S', 2));
  out.missingMember = control(write, () => { for (const x of all.slice(1)) ins(x); close(all.length - 1); });
  out.missingMemberCountClaimsAll = control(write, () => { for (const x of all.slice(1)) ins(x); close(all.length); });
  out.duplicateMember = control(write, () => { for (const x of all) ins(x); ins(all[0]); });
  out.countPlusOne = control(write, () => { for (const x of all) ins(x); close(all.length + 1); });
  out.countMinusOne = control(write, () => { for (const x of all) ins(x); close(all.length - 1); });
  out.memberDeletedBeforeClosure = control(write, () => { for (const x of all) ins(x); db.prepare("DELETE FROM workers WHERE id='Q'").run(); close(all.length - 1); });
  out.closeAtStaleRevision = control(write, () => { for (const x of all) ins(x); db.prepare("UPDATE wi_clock SET revision=2 WHERE tenant='t'").run(); close(all.length); });
  out.appendAfterClosure = control(write, () => { for (const x of all) ins(x); close(all.length); db.prepare("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('late','t','s','now','now')").run(); ins('late'); });
  note('A2.sql', out);
  assert.equal(out.validControl, 'accepted');
  for (const [k, v] of Object.entries(out)) if (k !== 'validControl') assert.notEqual(v, 'accepted', k);
});

test('A2-2 service roster: archived and inactive included; material change during preparation fences; history survives ordinary deletion', () => {
  const w = world();
  const { db, s, as } = w;
  db.exec("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at,status) VALUES('arch','t','s','now','now','archived'),('inact','t','s','now','now','inactive')");
  const rev = as('owner', () => s.closeRoster());
  const rows = db.prepare("SELECT worker FROM wi_roster WHERE tenant='t' AND revision=? ORDER BY worker").pluck().all(rev);
  assert.deepEqual(rows, w.members()); assert.ok(rows.includes('arch') && rows.includes('inact'));
  assert.ok(!rows.includes('F'));
  // Material worker change during preparation (after closure, before stage/publish) fences the stage.
  const clock0 = db.prepare("SELECT revision FROM wi_clock WHERE tenant='t'").pluck().get();
  db.prepare("UPDATE workers SET status='inactive' WHERE id='Q'").run();
  note('A2.service.materialChangeAdvancesClock', [clock0, db.prepare("SELECT revision FROM wi_clock WHERE tenant='t'").pluck().get()]);
  // Staging at the superseded revision is not itself refused; the publication is fenced.
  as('owner', () => s.stage({ id: 'c', revision: rev, workers: w.members() }));
  refused(() => as('owner', () => s.publish({ id: 'c', expectedSequence: 0 })), null, 'A2.service.materialChangeBeforeStage.publish');
  const rev2 = as('owner', () => s.closeRoster());
  as('owner', () => s.stage({ id: 'c2', revision: rev2, workers: w.members() }));
  db.prepare("UPDATE workers SET status='active' WHERE id='Q'").run();
  refused(() => as('owner', () => s.publish({ id: 'c2', expectedSequence: 0 })), null, 'A2.service.materialChangeBeforePublish');
  // Partial, duplicate and foreign staging.
  const rev3 = as('owner', () => s.closeRoster());
  refused(() => as('owner', () => s.stage({ id: 'dup', revision: rev3, workers: [...w.members(), 'S'] })), null, 'A2.service.duplicateStage');
  refused(() => as('owner', () => s.stage({ id: 'frn', revision: rev3, workers: [...w.members().slice(1), 'F'] })), null, 'A2.service.foreignStage');
  as('owner', () => s.stage({ id: 'part', revision: rev3, workers: w.members().slice(1) }));
  refused(() => as('owner', () => s.publish({ id: 'part', expectedSequence: 0 })), null, 'A2.service.partialPublish');
  as('owner', () => s.stage({ id: 'ok', revision: rev3, workers: w.members() }));
  as('owner', () => s.publish({ id: 'ok', expectedSequence: 0 }));
  // Ordinary deletion of a worker remains available; historical roster rows survive; current publication is fenced.
  const before = db.prepare("SELECT count(*) n FROM wi_roster WHERE worker='arch'").get().n;
  db.prepare("DELETE FROM workers WHERE id='arch'").run();
  assert.equal(db.prepare("SELECT count(*) n FROM wi_roster WHERE worker='arch'").get().n, before);
  assert.equal(as('owner', () => s.current()), null);
  // Deleting a worker that already holds an established identity relationship is also unobstructed.
  note('A2.service.ordinaryDeletion', 'accepted; history rows ' + before + ' retained; current fenced');
  assert.equal(db.pragma('foreign_key_check').length, 0);
});

test('A2-3 deletion of a worker with an established relationship and case history is not obstructed', () => {
  const w = world().build();
  const { db } = w;
  const n = db.prepare("SELECT (SELECT count(*) FROM wi_link WHERE subject='P3')+(SELECT count(*) FROM wi_case WHERE subject='P3') n").get().n;
  db.prepare("DELETE FROM workers WHERE id='P3'").run();
  assert.equal(db.prepare("SELECT (SELECT count(*) FROM wi_link WHERE subject='P3')+(SELECT count(*) FROM wi_case WHERE subject='P3') n").get().n, n);
  assert.equal(db.pragma('foreign_key_check').length, 0);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  note('A2.deleteEstablishedWorker', 'accepted; ' + n + ' history rows retained');
});

test('A2-4 complete 199/200/201 boundary with no truncation; ordinary operations continue above 200', () => {
  for (const [extra, expect] of [[193, 199], [194, 200], [195, 201]]) {
    const w = world({ extraWorkers: extra });
    assert.equal(w.members().length, expect);
    if (expect <= 200) {
      const rev = w.as('owner', () => w.s.closeRoster());
      assert.equal(w.db.prepare("SELECT count FROM wi_roster_closed WHERE tenant='t' AND revision=?").get(rev).count, expect);
      w.as('owner', () => w.s.stage({ id: 'b', revision: rev, workers: w.members() }));
      w.as('owner', () => w.s.publish({ id: 'b', expectedSequence: 0 }));
      refused(() => w.as('owner', () => w.s.stage({ id: 'short', revision: rev, workers: w.members().slice(0, expect - 1) }) || w.as('owner', () => w.s.publish({ id: 'short', expectedSequence: 1 }))), null, 'A2.boundary.' + expect + '.truncated');
      note('A2.boundary.' + expect, 'closed and published, count ' + expect);
    } else {
      refused(() => w.as('owner', () => w.s.closeRoster()), /exceeds 200/, 'A2.boundary.201');
      w.db.prepare("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('above','t','s','now','now')").run();
      w.db.prepare("UPDATE workers SET status='inactive' WHERE id='above'").run();
      w.db.prepare("DELETE FROM workers WHERE id='above'").run();
      note('A2.boundary.ordinaryAbove200', 'insert/update/delete accepted at 202 workers');
    }
  }
});

// ───────────────────────────── A3: successor integrity ─────────────────────────────

test('A3-1 successor SQL guard: each invalid condition isolated against a valid positive control', () => {
  const w = world().build();
  const { db, write, as, s } = w;
  // Other tenant fully provisioned so cross-tenant rows satisfy every FK except the predecessor association.
  as('oowner', () => { const rev = s.closeRoster(); s.stage({ id: 'oc', revision: rev, workers: ['F'] }); s.publish({ id: 'oc', expectedSequence: 0 }); s.issueAppointment({ id: 'og', reviewer: 'orv', expires: w.exp, reviewDue: w.exp }); }, 'other');
  as('orv', () => s.openReview({ id: 'otpl', subject: 'F', appointment: 'og' }), 'other');
  // Finalised predecessor on publication 1 by rv1; open (unfinalised) review by rv1.
  w.review({ id: 'pre', subject: 'S', support: [], disposition: 'refused' });
  w.review({ id: 'open', subject: 'S', support: [], finalise: false });
  const tpl = id => ({ ...db.prepare('SELECT * FROM wi_review WHERE id=?').get(id) });
  const row2 = as('rv2', () => { s.openReview({ id: 'tpl2', subject: 'S', appointment: 'g2' }); return tpl('tpl2'); });
  const ins = r => db.prepare('INSERT INTO wi_review VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(r.tenant, r.id, r.subject, r.publication, r.capture, r.revision, r.requester, r.requester_generation, r.appointment, r.reviewer, r.reviewer_generation, r.prior);
  const base = { ...row2, id: 'succ', prior: 'pre' };
  const out = {};
  out.validControl = control(write, () => ins(base));
  out.unfinalisedPredecessor = control(write, () => ins({ ...base, prior: 'open' }));
  const r1 = as('rv1', () => { s.openReview({ id: 'tpl1', subject: 'S', appointment: 'g1' }); return tpl('tpl1'); });
  out.sameReviewer = control(write, () => ins({ ...r1, id: 'succ1', prior: 'pre' }));
  out.differentSubject = control(write, () => ins({ ...base, subject: 'Q', requester: 'uQ', requester_generation: tpl('pre').requester_generation }));
  out.missingPredecessor = control(write, () => ins({ ...base, prior: 'nope' }));
  const ot = tpl('otpl');
  out.foreignTenantPredecessor = control(write, () => ins({ ...ot, id: 'osucc', prior: 'pre' }));
  out.foreignTenantControlNoPrior = control(write, () => ins({ ...ot, id: 'osucc0', prior: null }));
  // Publication conditions: republish so current = 2. A successor pinned to the old (non-current) publication 1,
  // which is >= the predecessor's publication, isolates the "current" requirement.
  note('A3.sql.preRepublish', { ...out });
  w.publish();
  const row3 = as('rv2', () => { s.openReview({ id: 'tpl3', subject: 'S', appointment: 'g2' }); return tpl('tpl3'); });
  out.validControlCurrentPublication = control(write, () => ins({ ...row3, id: 'succ3', prior: 'pre' }));
  out.nonCurrentPublicationNotOlderThanPredecessor = control(write, () => ins({ ...base, id: 'succ4' }));
  note('A3.sql', out);
  assert.equal(out.validControl, 'accepted'); assert.equal(out.validControlCurrentPublication, 'accepted'); assert.equal(out.foreignTenantControlNoPrior, 'accepted');
  for (const k of ['unfinalisedPredecessor', 'sameReviewer', 'differentSubject', 'missingPredecessor', 'foreignTenantPredecessor', 'nonCurrentPublicationNotOlderThanPredecessor'])
    assert.match(out[k], /invalid review successor/, k);
});

test('A3-2 successor older than its predecessor (predecessor on a newer publication) is refused', () => {
  const w = world().build();
  const { db, write, as, s } = w;
  const old = as('rv2', () => { s.openReview({ id: 'tplOld', subject: 'S', appointment: 'g2' }); return { ...db.prepare("SELECT * FROM wi_review WHERE id='tplOld'").get() }; });
  w.publish();
  w.review({ id: 'newpre', subject: 'S', support: [], disposition: 'refused' }); // on publication 2
  const ins = r => db.prepare('INSERT INTO wi_review VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(...Object.values(r));
  const msg = control(write, () => ins({ ...old, id: 'older', prior: 'newpre' }));
  note('A3.sql.olderThanPredecessor', msg + ' (also non-current: the two conditions cannot be separated because a predecessor can never pin a publication newer than current)');
  assert.match(msg, /invalid review successor/);
});

test('A3-3 service successor rules, valid successor, live authority loss and historical immutability', () => {
  const w = world().build();
  const { db, write, as, s } = w;
  w.review({ id: 'p', subject: 'S', support: [], disposition: 'refused' });
  w.review({ id: 'o', subject: 'S', rv: 'rv3', appt: 'g3', support: [], finalise: false });
  refused(() => as('rv2', () => s.openReview({ id: 'x1', subject: 'S', appointment: 'g2', prior: 'o' })), /invalid review successor/, 'A3.service.unfinalised');
  refused(() => as('rv1', () => s.openReview({ id: 'x2', subject: 'S', appointment: 'g1', prior: 'p' })), /invalid review successor/, 'A3.service.sameReviewer');
  refused(() => as('rv2', () => s.openReview({ id: 'x3', subject: 'Q', appointment: 'g2', prior: 'p' })), /invalid review successor/, 'A3.service.differentSubject');
  refused(() => as('rv2', () => s.openReview({ id: 'x4', subject: 'S', appointment: 'g2', prior: 'nope' })), /invalid review successor/, 'A3.service.missing');
  as('rv2', () => s.openReview({ id: 'ok', subject: 'S', appointment: 'g2', prior: 'p' }));
  note('A3.service.valid', 'accepted');
  // Live authority loss: rv2 membership removed after opening; recording and finalising are refused.
  db.prepare("DELETE FROM memberships WHERE user_id='rv2' AND organisation_id='t'").run();
  refused(() => as('rv2', () => s.recordDisposition({ review: 'ok', worker: 'S', result: 'refused' })), null, 'A3.service.authorityLoss.record');
  refused(() => as('rv2', () => s.finalise({ review: 'ok', disposition: 'refused' })), null, 'A3.service.authorityLoss.finalise');
  // Issuer loss: owner demoted; rv3's appointment no longer usable for a successor.
  db.prepare("UPDATE memberships SET role='manager' WHERE user_id='owner' AND organisation_id='t'").run();
  refused(() => as('rv3', () => s.openReview({ id: 'x5', subject: 'S', appointment: 'g3', prior: 'p' })), null, 'A3.service.issuerLoss');
  // Historical immutability of predecessor, finalisation and decision.
  const imm = {};
  for (const [k, sql] of [['reviewUpdate', "UPDATE wi_review SET prior=NULL WHERE id='ok'"], ['reviewDelete', "DELETE FROM wi_review WHERE id='p'"], ['finalDelete', "DELETE FROM wi_final WHERE review='p'"], ['decisionUpdate', "UPDATE wi_decision SET disposition='supported' WHERE review='p'"]])
    imm[k] = control(write, () => db.prepare(sql).run());
  note('A3.immutability', imm);
  for (const v of Object.values(imm)) assert.match(v, /immutable/);
});

test.after(() => { if (process.env.C100_RESULTS) writeFileSync(process.env.C100_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

// CP102 independent acceptance of the three CP101 SQL corrections (Claude-owned). These are CORRECTION-VERIFICATION
// tests: every refusal is asserted, every refusal is isolated against an accepted positive control (accepted inside a
// trusted-writer transaction, then rolled back), and the actual engineered service is invoked where the assignment
// requires it. Synthetic in-memory fixture (CP100 world builder, fixture-c102.mjs). Observations go to C102_RESULTS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createDb, verifyAuditChain, appendAuditLog } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema, verifyWorkerIdentitySchema, workerIdentityTestWriter } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';
import { world } from './fixture-c102.mjs';

const R = {};
const note = (k, v) => { R[k] = v; };
const ROLLBACK = 'c102 positive control rollback';
const control = (write, f) => { try { write(() => { f(); throw new Error(ROLLBACK); }); } catch (e) { return e.message === ROLLBACK ? 'accepted' : e.message; } };
const outside = f => { try { f(); return 'accepted'; } catch (e) { return e.message; } };
const TABLES = ['wi_review', 'wi_case_review', 'wi_final', 'wi_intent', 'wi_decision', 'wi_case', 'wi_case_event', 'wi_link', 'wi_hold', 'wi_release', 'wi_case_outcome', 'wi_identity', 'audit_logs'];
const snapshot = db => JSON.stringify(Object.fromEntries(TABLES.map(t => [t, db.prepare(`SELECT * FROM ${t}`).all()])));

// Other tenant with its own published roster, appointment, open case and the given review ids (open, case-bound).
function provisionOther(w, reviewIds) {
  const { db, s, as } = w;
  for (const [id, role] of [['oowner2', 'owner'], ['orv2', 'manager']]) {
    db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,'x','x','now','now')").run(id, id + '@e', id);
    db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('other',?,?,'now')").run(id, role);
    db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now')").run(id, id, id);
  }
  as('oowner', () => { const rev = s.closeRoster(); s.stage({ id: 'oc', revision: rev, workers: ['F'] }); s.publish({ id: 'oc', expectedSequence: 0 }); s.issueAppointment({ id: 'og', reviewer: 'orv', expires: w.exp, reviewDue: w.exp }); }, 'other');
  as('uF', () => s.receive({ id: 'ocase', subject: 'F' }), 'other');
  as('orv', () => s.transition({ caseId: 'ocase', expected: 1, expectedHead: null, action: 'admit', appointment: 'og' }), 'other');
  for (const id of reviewIds) as('orv', () => { s.openReview({ id, subject: 'F', appointment: 'og', caseId: 'ocase' }); s.recordDisposition({ review: id, worker: 'F', result: 'refused' }); }, 'other');
}

// ───────────────────────────── A4-SQL-01 case-binding order ─────────────────────────────

test('SQL-01 wi_case_review_before_final: binding before finalisation only, all insert paths, tenant-qualified, history preserved', () => {
  const w = world().build(); const { db, write } = w;
  const out = {};
  // Open (unfinalised) accounting review: raw binding is accepted (positive control) and the service path binds normally.
  w.review({ id: 'open', subject: 'S', support: [], finalise: false });
  out.openReviewBindingControl = control(write, () => db.exec("INSERT INTO wi_case_review VALUES('t','open','cS',2)"));
  w.review({ id: 'svc', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: [], finalise: false });
  out.serviceBindingBeforeFinal = db.prepare("SELECT case_id,case_revision FROM wi_case_review WHERE review='svc'").get();
  // Finalised accounting review with a REFUSED decision, and with a SUPPORTED accounting-only decision.
  w.review({ id: 'fin', subject: 'S', rv: 'rv3', appt: 'g3', support: [], disposition: 'refused' });
  w.review({ id: 'acc', subject: 'S', rv: 'rv1', appt: 'g1', support: ['P1'] });
  // Only wi_final, no decision: isolates "after finalisation" from "after decision".
  write(() => db.exec("INSERT INTO wi_final VALUES('t','open')"));
  const paths = {
    INSERT: id => `INSERT INTO wi_case_review VALUES('t','${id}','cS',2)`,
    INSERT_OR_REPLACE: id => `INSERT OR REPLACE INTO wi_case_review VALUES('t','${id}','cS',2)`,
    REPLACE: id => `REPLACE INTO wi_case_review VALUES('t','${id}','cS',2)`,
    INSERT_OR_IGNORE: id => `INSERT OR IGNORE INTO wi_case_review VALUES('t','${id}','cS',2)`,
    UPSERT_DO_NOTHING: id => `INSERT INTO wi_case_review VALUES('t','${id}','cS',2) ON CONFLICT DO NOTHING`,
    UPSERT_DO_UPDATE: id => `INSERT INTO wi_case_review VALUES('t','${id}','cS',2) ON CONFLICT DO UPDATE SET case_revision=2`,
    INSERT_SELECT: id => `INSERT INTO wi_case_review SELECT tenant,'${id}','cS',2 FROM wi_review WHERE id='${id}'`,
  };
  for (const [state, id] of [['afterFinalOnly', 'open'], ['afterRefusedDecision', 'fin'], ['afterAccountingOnlySupportedDecision', 'acc']])
    out[state] = Object.fromEntries(Object.entries(paths).map(([k, sql]) => [k, control(write, () => db.exec(sql(id)))]));
  // Tenant qualification (same review ids in both tenants):
  //  (i) t/'fin' and t/'acc' are finalised; the service still binds OPEN reviews with the same ids in 'other'.
  provisionOther(w, ['fin', 'acc', 'tw']);
  out.otherTenantBindingsCreatedByService = db.prepare("SELECT tenant,review FROM wi_case_review WHERE tenant='other' ORDER BY review").all();
  //  (ii) other/'tw' is finalised; an OPEN t review with the same id 'tw' can still be bound (raw positive control).
  w.as('orv', () => w.s.finalise({ review: 'tw', disposition: 'refused' }), 'other');
  w.review({ id: 'tw', subject: 'S', rv: 'rv2', appt: 'g2', support: [], finalise: false });
  out.tOpenBindingWhileSameIdFinalisedInOther = control(write, () => db.exec("INSERT INTO wi_case_review VALUES('t','tw','cS',2)"));
  //  (iii) and the finalised other/'tw' itself cannot be re-bound.
  out.otherFinalisedRebind = control(write, () => db.exec("INSERT INTO wi_case_review VALUES('other','tw','ocase',2)"));
  // Historical bindings are immutable.
  out.bindingUpdate = control(write, () => db.exec("UPDATE wi_case_review SET case_revision=1 WHERE review='svc'"));
  out.bindingDelete = control(write, () => db.exec("DELETE FROM wi_case_review WHERE review='svc'"));
  out.bindingReplaceExisting = control(write, () => db.exec("REPLACE INTO wi_case_review VALUES('t','svc','cS',2)"));
  note('SQL-01', out);
  assert.equal(out.openReviewBindingControl, 'accepted');
  assert.deepEqual({ ...out.serviceBindingBeforeFinal }, { case_id: 'cS', case_revision: 2 });
  for (const state of ['afterFinalOnly', 'afterRefusedDecision', 'afterAccountingOnlySupportedDecision'])
    for (const [k, v] of Object.entries(out[state])) assert.match(v, /identity case binding requires open review/, state + '.' + k);
  assert.deepEqual(out.otherTenantBindingsCreatedByService.map(r => r.review), ['acc', 'fin', 'tw']);
  assert.equal(out.tOpenBindingWhileSameIdFinalisedInOther, 'accepted');
  assert.match(out.otherFinalisedRebind, /requires open review|UNIQUE|PRIMARY/);
  for (const k of ['bindingUpdate', 'bindingDelete', 'bindingReplaceExisting']) assert.match(out[k], /immutable|requires open review/, k);
});

// ───────────────────────────── A4-SQL-02 outcome-intent order ─────────────────────────────

test('SQL-02 wi_intent_before_decision: intent after finalisation and before decision only; isolated; tenant-qualified; immutable', () => {
  const w = world().build(); const { db, write } = w;
  const out = {};
  const p1 = () => w.head('P1').revision;
  // Case-bound review, finalised (raw wi_final) but undecided: valid intent accepted (positive control).
  w.review({ id: 'kb', subject: 'S', caseId: 'cS', support: ['P1'], finalise: false });
  out.validIntentAfterFinalBeforeDecision = control(write, () => { db.exec("INSERT INTO wi_final VALUES('t','kb')"); db.prepare("INSERT INTO wi_intent VALUES('t','kb','continuity','X','P1',?)").run(p1()); });
  // Before finalisation: refused by the foreign key to wi_final (pre-existing guard).
  out.intentBeforeFinal = control(write, () => db.prepare("INSERT INTO wi_intent VALUES('t','kb','continuity','X','P1',?)").run(p1()));
  // Case-bound review with a REFUSED decision: binding, final and anchor evidence are all valid, only the order is wrong.
  w.review({ id: 'kr', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['P1'], disposition: 'refused' });
  const ins = (t, id, a = 'continuity', tg = 'X', an = 'P1', ar = p1()) => db.prepare('INSERT INTO wi_intent VALUES(?,?,?,?,?,?)').run(t, id, a, tg, an, ar);
  out.afterDecision = {
    INSERT: control(write, () => ins('t', 'kr')),
    INSERT_OR_REPLACE: control(write, () => db.prepare("INSERT OR REPLACE INTO wi_intent VALUES('t','kr','continuity','X','P1',?)").run(p1())),
    INSERT_OR_IGNORE: control(write, () => db.prepare("INSERT OR IGNORE INTO wi_intent VALUES('t','kr','continuity','X','P1',?)").run(p1())),
    UPSERT_DO_NOTHING: control(write, () => db.prepare("INSERT INTO wi_intent VALUES('t','kr','continuity','X','P1',?) ON CONFLICT DO NOTHING").run(p1())),
    anchorFreeDistinctShape: control(write, () => db.exec("INSERT INTO wi_intent VALUES('t','kr','reaffirm','X',NULL,NULL)")),
  };
  out.afterDecisionRowsUnchanged = db.prepare("SELECT count(*) n FROM wi_intent WHERE review='kr'").get().n;
  // Isolation proof: the same row shape on an identical undecided review is accepted, so only decision order differs.
  w.review({ id: 'kr2', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: ['P1'], finalise: false });
  out.isolationControlUndecidedTwin = control(write, () => { db.exec("INSERT INTO wi_final VALUES('t','kr2')"); ins('t', 'kr2'); });
  // Tenant qualification: a decided review id 'kr' in tenant t must not block an intent for undecided 'kr' in 'other'.
  provisionOther(w, ['kr']);
  out.otherTenantSameIdUndecided = control(write, () => { db.exec("INSERT INTO wi_final VALUES('other','kr')"); db.exec("INSERT INTO wi_intent VALUES('other','kr','distinct','NEWO',NULL,NULL)"); });
  out.crossTenantIntentForTenantTReview = control(write, () => db.exec("INSERT INTO wi_intent VALUES('other','kb','distinct','N',NULL,NULL)"));
  // Immutability of a historical intent written by the service.
  w.review({ id: 'ok', subject: 'S', rv: 'rv1', appt: 'g1', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  out.intentUpdate = control(write, () => db.exec("UPDATE wi_intent SET target='Y' WHERE review='ok'"));
  out.intentDelete = control(write, () => db.exec("DELETE FROM wi_intent WHERE review='ok'"));
  out.intentReplace = control(write, () => db.prepare("REPLACE INTO wi_intent VALUES('t','ok','continuity','X','P1',?)").run(p1()));
  out.intentUpdateOutsideWriter = outside(() => db.exec("UPDATE wi_intent SET target='Y' WHERE review='ok'"));
  note('SQL-02', out);
  assert.equal(out.validIntentAfterFinalBeforeDecision, 'accepted');
  assert.match(out.intentBeforeFinal, /FOREIGN KEY/);
  for (const [k, v] of Object.entries(out.afterDecision)) assert.match(v, /identity outcome intent requires undecided review/, k);
  assert.equal(out.afterDecisionRowsUnchanged, 0);
  assert.equal(out.isolationControlUndecidedTwin, 'accepted');
  assert.equal(out.otherTenantSameIdUndecided, 'accepted');
  assert.match(out.crossTenantIntentForTenantTReview, /FOREIGN KEY/);
  for (const k of ['intentUpdate', 'intentDelete', 'intentReplace', 'intentUpdateOutsideWriter']) assert.match(out[k], /immutable|requires undecided review/, k);
});

// ───────────────────── Actual-service refusal of an accounting-only decision (A4-11 repaired) ─────────────────────

test('F accounting-only decision cannot retrospectively acquire lifecycle authority; actual service refuses; state unchanged', () => {
  const w = world().build(); const { db, write } = w;
  const out = {};
  w.review({ id: 'acc', subject: 'S', support: ['P1'] }); // legitimate accounting-only supported decision (service)
  const p1 = w.head('P1').revision;
  const before = snapshot(db);
  out.lateBinding = outside(() => write(() => db.exec("INSERT INTO wi_case_review VALUES('t','acc','cS',2)")));
  out.lateIntentAlone = outside(() => write(() => db.prepare("INSERT INTO wi_intent VALUES('t','acc','continuity','X','P1',?)").run(p1)));
  out.lateIntentThenBinding = outside(() => write(() => { db.prepare("INSERT INTO wi_intent VALUES('t','acc','continuity','X','P1',?)").run(p1); db.exec("INSERT INTO wi_case_review VALUES('t','acc','cS',2)"); }));
  out.lateBindingThenIntent = outside(() => write(() => { db.exec("INSERT INTO wi_case_review VALUES('t','acc','cS',2)"); db.prepare("INSERT INTO wi_intent VALUES('t','acc','continuity','X','P1',?)").run(p1); }));
  out.rawCaseOutcome = outside(() => write(() => db.exec("INSERT INTO wi_case_outcome VALUES('t','cS',3,'acc')")));
  // Actual engineered service, after the attempted late inserts.
  out.serviceLifecycle = outside(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'acc' })));
  out.serviceReplayWithOutcome = outside(() => w.as('rv1', () => w.s.finalise({ review: 'acc', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })));
  out.stateUnchanged = snapshot(db) === before;
  out.auditChain = verifyAuditChain(db, 't').ok;
  out.headS = w.head('S') ?? null;
  out.integrity = db.pragma('integrity_check', { simple: true }); out.fk = db.pragma('foreign_key_check').length;
  // The case is still usable by a legitimate case-bound decision afterwards (no collateral damage).
  w.review({ id: 'legit', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['P1'], outcome: { action: 'continuity', target: 'X' } });
  out.legitimateAfterwards = outside(() => w.as('rv2', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g2', review: 'legit' })));
  note('F', out);
  assert.match(out.lateBinding, /case binding requires open review/);
  for (const k of ['lateIntentAlone', 'lateIntentThenBinding', 'lateBindingThenIntent']) assert.match(out[k], /requires undecided review|requires open review/, k);
  assert.notEqual(out.rawCaseOutcome, 'accepted');
  assert.match(out.serviceLifecycle, /exact supported review required/);
  assert.notEqual(out.serviceReplayWithOutcome, 'accepted');
  assert.equal(out.stateUnchanged, true); assert.equal(out.auditChain, true); assert.equal(out.headS, null);
  assert.equal(out.integrity, 'ok'); assert.equal(out.fk, 0);
  assert.equal(out.legitimateAfterwards, 'accepted');
});

// ───────────────────────────── A4-SQL-03 supported-peer agreement ─────────────────────────────

test('SQL-03 wi_intent_anchor: valid chosen anchor cannot hide a disagreeing, unlinked, disputed, restricted or retired-identity peer', () => {
  const out = {};
  const attempt = (w, id, action, target, anchor) => control(w.write, () => {
    w.db.prepare("INSERT INTO wi_final VALUES('t',?)").run(id);
    w.db.prepare('INSERT INTO wi_intent VALUES(?,?,?,?,?,?)').run('t', id, action, target, anchor ?? null, anchor ? w.head(anchor).revision : null);
  });
  // Fresh world per scenario so each refusal is isolated; each scenario has a same-world positive control with the
  // offending peer refused instead of supported.
  const scenario = (name, prep, offending, after = () => {}) => {
    const w = world().build();
    prep(w);
    w.review({ id: 'ctl', subject: 'S', caseId: 'cS', support: ['P1'], finalise: false });
    w.review({ id: 'bad', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['P1', offending], finalise: false });
    after(w); // state changes that would block further review recording (tenant-wide privacy) are applied last
    const r = { control: {}, refused: {} };
    for (const [a, an] of [['continuity', 'P1'], ['correct', 'P1'], ['reaffirm', null]]) {
      r.control[a] = attempt(w, 'ctl', a, 'X', an);
      r.refused[a] = attempt(w, 'bad', a, 'X', an);
    }
    out[name] = r;
  };
  scenario('peerOfAnotherIdentity', () => {}, 'P3');
  scenario('unlinkedPeer', () => {}, 'Q');
  scenario('disputedPeer', w => w.dispute('P2', 'dP2'), 'P2');
  scenario('privacyRestrictedPeer', () => {}, 'P2', w => w.as('owner', () => w.s.restrictPrivacy({ subject: 'P2', status: 'unknown' })));
  // Retired identity: P4 (W) corrected to V, W retired. P4 now confirms V; a confirmed head on a retired identity
  // cannot exist (wi_retire_scope), so the constructible case is a supported peer whose retired identity is history.
  scenario('peerWithRetiredFormerIdentity', w => {
    w.dispute('P4', 'dP4');
    w.review({ id: 'cv', subject: 'P4', rv: 'rv2', appt: 'g2', caseId: 'dP4', support: [], outcome: { action: 'correct_distinct', target: 'V' } });
    w.as('rv2', () => w.s.transition({ caseId: 'dP4', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'V', appointment: 'g2', review: 'cv' }));
    w.as('rv2', () => w.s.supersede({ caseId: 'dP4', revision: 3, identity: 'W', appointment: 'g2' }));
  }, 'P4');
  // Retired TARGET: the peer clause also excludes a retired target. Retire W (after moving P4 to V) and ask for W.
  {
    const w = world().build();
    w.dispute('P4', 'dP4');
    w.review({ id: 'cv', subject: 'P4', rv: 'rv2', appt: 'g2', caseId: 'dP4', support: [], outcome: { action: 'correct_distinct', target: 'V' } });
    w.as('rv2', () => w.s.transition({ caseId: 'dP4', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'V', appointment: 'g2', review: 'cv' }));
    w.as('rv2', () => w.s.supersede({ caseId: 'dP4', revision: 3, identity: 'W', appointment: 'g2' }));
    out.retiredIdentityCannotHaveConfirmedHead = control(w.write, () => w.db.exec("INSERT INTO wi_retirement VALUES('t','X','c2',3)"));
    w.review({ id: 'rt', subject: 'S', caseId: 'cS', support: ['P4'], finalise: false });
    out.reaffirmRetiredTargetWithPeerOnOtherIdentity = attempt(w, 'rt', 'reaffirm', 'W', null);
  }
  // Positive controls for every action (SQL), each in its own fresh world.
  {
    const w = world().build();
    w.review({ id: 'd0', subject: 'S', caseId: 'cS', support: [], finalise: false });
    w.review({ id: 'dS', subject: 'S', rv: 'rv2', appt: 'g2', caseId: 'cS', support: ['S'], finalise: false });
    w.review({ id: 'ag', subject: 'S', rv: 'rv3', appt: 'g3', caseId: 'cS', support: ['P1', 'P2'], finalise: false });
    out.positive = {
      distinctNoPeer: attempt(w, 'd0', 'distinct', 'NEW'),
      distinctSelfSupportOnly: attempt(w, 'dS', 'distinct', 'NEW'),
      continuityAgreeing: attempt(w, 'ag', 'continuity', 'X', 'P1'),
      reaffirmAgreeing: attempt(w, 'ag', 'reaffirm', 'X'),
      reaffirmNoPeer: attempt(w, 'd0', 'reaffirm', 'X'),
      correctToExisting: attempt(w, 'ag', 'correct', 'X', 'P2'),
      correctToNew: attempt(w, 'd0', 'correct_distinct', 'NEW'),
      distinctWithPeerRefused: attempt(w, 'ag', 'distinct', 'NEW'),
    };
  }
  // CP100 A4-12 reproduction: chosen anchor P1 (X) plus supported P3 (Y); raw final+intent, then decision and raw lifecycle.
  {
    const w = world().build(); const { db, write } = w;
    w.review({ id: 'ag', subject: 'S', caseId: 'cS', support: ['P1', 'P3'], finalise: false });
    const before = snapshot(db);
    out.cp100A4_12 = outside(() => write(() => { db.exec("INSERT INTO wi_final VALUES('t','ag')"); db.prepare("INSERT INTO wi_intent VALUES('t','ag','continuity','X','P1',?)").run(w.head('P1').revision); }));
    out.cp100A4_12_stateUnchanged = snapshot(db) === before;
    out.cp100A4_12_serviceFinalise = outside(() => w.as('rv1', () => w.s.finalise({ review: 'ag', disposition: 'supported', outcome: { action: 'continuity', target: 'X' } })));
  }
  note('SQL-03', out);
  for (const k of ['peerOfAnotherIdentity', 'unlinkedPeer', 'disputedPeer', 'privacyRestrictedPeer', 'peerWithRetiredFormerIdentity'])
    for (const a of ['continuity', 'correct', 'reaffirm']) {
      assert.equal(out[k].control[a], 'accepted', k + ' control ' + a);
      assert.match(out[k].refused[a], /identity candidate evidence mismatch/, k + ' ' + a);
    }
  assert.match(out.retiredIdentityCannotHaveConfirmedHead, /retirement scope/);
  assert.match(out.reaffirmRetiredTargetWithPeerOnOtherIdentity, /candidate evidence mismatch/);
  for (const k of ['distinctNoPeer', 'distinctSelfSupportOnly', 'continuityAgreeing', 'reaffirmAgreeing', 'reaffirmNoPeer', 'correctToExisting', 'correctToNew']) assert.equal(out.positive[k], 'accepted', k);
  assert.match(out.positive.distinctWithPeerRefused, /candidate evidence mismatch/);
  assert.match(out.cp100A4_12, /candidate evidence mismatch/); assert.equal(out.cp100A4_12_stateUnchanged, true);
  assert.match(out.cp100A4_12_serviceFinalise, /not a usable target/);
});

test('SQL-03b actual-service positive lifecycle for every action still succeeds under the strengthened guard', () => {
  const w = world().build(); const out = {};
  w.review({ id: 'n1', subject: 'S', caseId: 'cS', support: ['P1', 'P2'], outcome: { action: 'continuity', target: 'X' } });
  out.continuity = outside(() => w.as('rv1', () => w.s.transition({ caseId: 'cS', expected: 2, expectedHead: null, action: 'continuity', target: 'X', appointment: 'g1', review: 'n1' })));
  w.dispute('P2', 'dP2');
  w.review({ id: 'ra', subject: 'P2', rv: 'rv2', appt: 'g2', caseId: 'dP2', support: ['P1'], outcome: { action: 'reaffirm', target: 'X' } });
  out.reaffirmAgreeing = outside(() => w.as('rv2', () => w.s.transition({ caseId: 'dP2', expected: 2, expectedHead: 2, action: 'reaffirm', target: 'X', appointment: 'g2', review: 'ra' })));
  w.dispute('P3', 'dP3');
  w.review({ id: 'rn', subject: 'P3', rv: 'rv2', appt: 'g2', caseId: 'dP3', support: [], outcome: { action: 'reaffirm', target: 'Y' } });
  out.reaffirmNoPeer = outside(() => w.as('rv2', () => w.s.transition({ caseId: 'dP3', expected: 2, expectedHead: 2, action: 'reaffirm', target: 'Y', appointment: 'g2', review: 'rn' })));
  w.dispute('P4', 'dP4');
  w.review({ id: 'ce', subject: 'P4', rv: 'rv2', appt: 'g2', caseId: 'dP4', support: ['P3'], outcome: { action: 'correct', target: 'Y' } });
  out.correctToExisting = outside(() => w.as('rv2', () => w.s.transition({ caseId: 'dP4', expected: 2, expectedHead: 2, action: 'correct', target: 'Y', appointment: 'g2', review: 'ce' })));
  w.dispute('P1', 'dP1');
  w.review({ id: 'cn', subject: 'P1', rv: 'rv2', appt: 'g2', caseId: 'dP1', support: [], outcome: { action: 'correct_distinct', target: 'N' } });
  out.correctToNew = outside(() => w.as('rv2', () => w.s.transition({ caseId: 'dP1', expected: 2, expectedHead: 2, action: 'correct_distinct', target: 'N', appointment: 'g2', review: 'cn' })));
  w.open('cQ', 'Q');
  w.review({ id: 'dq', subject: 'Q', rv: 'rv3', appt: 'g3', caseId: 'cQ', support: ['Q'], outcome: { action: 'distinct', target: 'D' } });
  out.distinct = outside(() => w.as('rv3', () => w.s.transition({ caseId: 'cQ', expected: 2, expectedHead: null, action: 'distinct', target: 'D', appointment: 'g3', review: 'dq' })));
  out.auditChain = verifyAuditChain(w.db, 't').ok; out.integrity = w.db.pragma('integrity_check', { simple: true }); out.fk = w.db.pragma('foreign_key_check').length;
  note('SQL-03b', out);
  for (const k of ['continuity', 'reaffirmAgreeing', 'reaffirmNoPeer', 'correctToExisting', 'correctToNew', 'distinct']) assert.equal(out[k], 'accepted', k);
  assert.equal(out.auditChain, true); assert.equal(out.integrity, 'ok'); assert.equal(out.fk, 0);
});

// ───────────────────────────── Schema integrity ─────────────────────────────

test('G schema integrity: fresh install, exact definitions, missing or altered trigger refusal, transactional install, default-disabled', () => {
  const out = {};
  const sqlFile = readFileSync(new URL('../../../../src/worker-identity-schema.sql', import.meta.url), 'utf8');
  const def = name => { const m = sqlFile.match(new RegExp(`CREATE TRIGGER ${name} [\\s\\S]*?END;`)); return m && m[0].replace(/;$/, ''); };
  const db = createDb(':memory:'); installWorkerIdentityTestSchema(db, { isolatedTest: true });
  out.freshVerify = outside(() => verifyWorkerIdentitySchema(db));
  for (const n of ['wi_case_review_before_final', 'wi_intent_before_decision', 'wi_intent_anchor']) {
    const live = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").pluck().get(n);
    out['definitionMatchesSource.' + n] = live === def(n);
  }
  out.integrity = db.pragma('integrity_check', { simple: true }); out.fk = db.pragma('foreign_key_check').length;
  out.defaultDisabled = outside(() => createWorkerIdentityService(db).current());
  db.close();
  for (const n of ['wi_case_review_before_final', 'wi_intent_before_decision', 'wi_intent_anchor']) {
    for (const mode of ['missing', 'altered']) {
      const w = world();
      if (mode === 'missing') w.db.exec('DROP TRIGGER ' + n);
      else { const src = def(n); w.db.exec('DROP TRIGGER ' + n); w.db.exec(src.replace(/WHEN [\s\S]*?BEGIN/, 'WHEN 0 BEGIN')); }
      out[`${mode}.${n}.verify`] = outside(() => verifyWorkerIdentitySchema(w.db));
      out[`${mode}.${n}.service`] = outside(() => w.as('owner', () => w.s.closeRoster()));
      out[`${mode}.${n}.ordinaryWrite`] = outside(() => w.db.exec("UPDATE organisations SET timezone='UTC' WHERE id='t'"));
      w.db.close();
    }
  }
  // Transactional and isolation boundaries of the unchanged installer.
  const t = createDb(':memory:'); t.exec('BEGIN');
  out.installInsideTransaction = outside(() => installWorkerIdentityTestSchema(t, { isolatedTest: true })); t.exec('ROLLBACK');
  out.installWithoutIsolatedFlag = outside(() => installWorkerIdentityTestSchema(t));
  out.noPartialSchemaAfterRefusal = t.prepare("SELECT count(*) n FROM sqlite_schema WHERE name GLOB 'wi_*'").get().n;
  t.close();
  note('G', out);
  assert.equal(out.freshVerify, 'accepted');
  for (const n of ['wi_case_review_before_final', 'wi_intent_before_decision', 'wi_intent_anchor']) {
    assert.equal(out['definitionMatchesSource.' + n], true, n);
    for (const mode of ['missing', 'altered']) {
      assert.match(out[`${mode}.${n}.verify`], /schema drift/); assert.match(out[`${mode}.${n}.service`], /schema drift/);
      assert.equal(out[`${mode}.${n}.ordinaryWrite`], 'accepted');
    }
  }
  assert.equal(out.integrity, 'ok'); assert.equal(out.fk, 0); assert.match(out.defaultDisabled, /disabled/);
  assert.match(out.installInsideTransaction, /isolated installation required/); assert.match(out.installWithoutIsolatedFlag, /isolated installation required/);
  assert.equal(out.noPartialSchemaAfterRefusal, 0);
});

test.after(() => { if (process.env.C102_RESULTS) writeFileSync(process.env.C102_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

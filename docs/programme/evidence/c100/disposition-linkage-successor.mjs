// CP100 SUCCESSOR of docs/programme/evidence/c98/disposition-linkage.mjs (original preserved unchanged; on the CP099
// runtime it exits 1 at the omitted outcome intent, which alone does not prove the contradiction is resolved).
// Same fixture and the same two contradictions, re-expressed with the corrected contract: every finalisation passes an
// explicit outcome intent. Differences: D1 finalise() receives {action,target}; D2 X is first established validly by
// w0 (distinct, no supported peer) so that the continuity contradiction targets an identity that really exists;
// D3 the all-supported distinct contradiction is reproduced on w2; D4 each attempt is reported at finalisation and,
// if a decision were produced, at lifecycle.
import { createDb } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';
const db = createDb(':memory:'); installWorkerIdentityTestSchema(db, { isolatedTest: true });
db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now');`);
const users = ['owner', 'rev1', 'req0', 'req1', 'req2'];
for (const u of users) db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,'x','x','now','now')").run(u, u + '@e', u);
for (const [u, r] of [['owner', 'owner'], ['rev1', 'manager'], ['req0', 'member'], ['req1', 'member'], ['req2', 'member']]) db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t',?,?,'now')").run(u, r);
for (const u of users) db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now')").run(u, u, u);
for (const [w, u] of [['w0', 'req0'], ['w1', 'req1'], ['w2', 'req2']]) db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at) VALUES(?,'t',?,'s','now','now')").run(w, u);
let actor = 'owner';
const s = createWorkerIdentityService(db, { enabled: true, authenticatedContext: () => ({ session_id: actor, user_id: actor, organisation_id: 't' }), readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
const as = (a, f) => { const p = actor; actor = a; try { return f(); } finally { actor = p; } };
const attempt = f => { try { return 'accepted: ' + JSON.stringify(f() ?? null); } catch (e) { return 'refused: ' + e.message; } };
const rev = s.closeRoster(); s.stage({ id: 'c', revision: rev, workers: ['w0', 'w1', 'w2'] }); s.publish({ id: 'c', expectedSequence: 0 });
s.issueAppointment({ id: 'g', reviewer: 'rev1', expires: Date.now() + 3.6e6, reviewDue: Date.now() + 3.6e6 });
const establish = (req, subject, caseId, action, target, map) => {
  as(req, () => s.receive({ id: caseId, subject }));
  as('rev1', () => s.transition({ caseId, expected: 1, expectedHead: null, action: 'admit', appointment: 'g' }));
  const review = 'rv-' + caseId;
  as('rev1', () => { s.openReview({ id: review, subject, appointment: 'g', caseId }); for (const [w, r] of Object.entries(map)) s.recordDisposition({ review, worker: w, result: r }); });
  const finalise = attempt(() => as('rev1', () => s.finalise({ review, disposition: 'supported', outcome: { action, target } })));
  const lifecycle = finalise.startsWith('accepted') ? attempt(() => as('rev1', () => s.transition({ caseId, expected: 2, expectedHead: null, action, target, appointment: 'g', review }))) : 'not reached (no decision)';
  return { finalise, lifecycle };
};
const out = { node: process.version };
out.baselineDistinctX_noSupportedPeer = establish('req0', 'w0', 'e0', 'distinct', 'X', { w0: 'refused', w1: 'refused', w2: 'refused' });
out.distinctWithEveryCandidateSupported = establish('req2', 'w2', 'e2', 'distinct', 'Z', { w0: 'supported', w1: 'supported', w2: 'supported' });
out.continuityToXWithAnchorWorkerRefused = establish('req1', 'w1', 'e1', 'continuity', 'X', { w0: 'refused', w1: 'refused', w2: 'refused' });
out.dispositionsOnRecord = db.prepare("SELECT review,worker,result FROM wi_disposition WHERE review IN ('rv-e1','rv-e2') ORDER BY review,worker").all();
out.decisionsAndOutcomes = { decisions: db.prepare('SELECT review FROM wi_decision ORDER BY review').pluck().all(), outcomes: db.prepare('SELECT review FROM wi_case_outcome ORDER BY review').pluck().all() };
console.log(JSON.stringify(out));
const ok = out.baselineDistinctX_noSupportedPeer.lifecycle.startsWith('accepted') && out.distinctWithEveryCandidateSupported.finalise.startsWith('refused') && out.continuityToXWithAnchorWorkerRefused.finalise.startsWith('refused');
process.exitCode = ok ? 0 : 1;

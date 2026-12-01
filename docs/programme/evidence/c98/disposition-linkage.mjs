// CP098 supplement: is the lifecycle outcome bound to the per-candidate dispositions of its review?
// Actual service; synthetic fixture. Prints observed results for both runtimes.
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
const decide = (review, subject, caseId, map) => as('rev1', () => { s.openReview({ id: review, subject, appointment: 'g', caseId }); for (const [w, r] of Object.entries(map)) s.recordDisposition({ review, worker: w, result: r }); return s.finalise({ review, disposition: 'supported' }); });
const establish = (req, subject, caseId, action, target, map) => {
  as(req, () => s.receive({ id: caseId, subject }));
  as('rev1', () => s.transition({ caseId, expected: 1, expectedHead: null, action: 'admit', appointment: 'g' }));
  decide('rv-' + caseId, subject, caseId, map);
  return attempt(() => as('rev1', () => s.transition({ caseId, expected: 2, expectedHead: null, action, target, appointment: 'g', review: 'rv-' + caseId })));
};
const out = { node: process.version };
out.distinctWithEveryCandidateSupported = establish('req0', 'w0', 'e0', 'distinct', 'X', { w0: 'supported', w1: 'supported', w2: 'supported' });
out.continuityToXWithAnchorWorkerRefused = establish('req1', 'w1', 'e1', 'continuity', 'X', { w0: 'refused', w1: 'refused', w2: 'refused' });
out.dispositionsOnRecord = db.prepare("SELECT review,worker,result FROM wi_disposition WHERE review='rv-e1' ORDER BY worker").all();
console.log(JSON.stringify(out));

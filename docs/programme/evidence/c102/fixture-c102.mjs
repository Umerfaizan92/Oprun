// CP102 fixture (Claude-owned): verbatim copy of the CP100 world() builder from evidence/c100/a2-a3-a4.test.mjs,
// exported for the CP102 SQL acceptance tests. Synthetic in-memory data only.
import { createDb } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema, workerIdentityTestWriter } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';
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
export function world({ extraWorkers = 0 } = {}) {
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


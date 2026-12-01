// CP096A adversarial probes against CP095A's unchanged fixtures.
// Modules are imported from ../c95a; inline schemas are sliced verbatim from the CP095A test sources.
// Results are recorded as observed; a test that records "accepted" documents a gap, not a guarantee.
// Each probe is labelled SERVICE (path through the trusted fixture service) or DB (raw SQL on the
// fixture schema, i.e. what the database itself guarantees without the trusted service; D1 scope).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { open, install, publish, digest } from '../c95a/publication.mjs';
import { schema, transition } from '../c95a/lifecycle.mjs';

const src = f => readFileSync(new URL('../c95a/' + f, import.meta.url), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); return s.slice(i + a.length, s.indexOf(b, i + a.length)); };
const R = {};
const tryRun = f => { try { const v = f(); return v === undefined ? 'accepted' : 'accepted: ' + JSON.stringify(v); } catch (e) { return 'refused: ' + e.message.split('\n')[0].slice(0, 70); } };

function pubDb() {
  const db = open(':memory:'); install(db);
  db.exec("INSERT INTO clock VALUES('t',1); INSERT INTO roster VALUES('t',1,'a','x'),('t',1,'b','y')");
  return db;
}
const stage = (db, id, rows, rev = 1) => {
  db.prepare("INSERT INTO capture VALUES('t',?,?,?,?)").run(id, rev, rows.length, digest(rows));
  for (const r of rows) db.prepare("INSERT INTO staged VALUES('t',?,?,?)").run(id, r.worker, r.data);
};
const good = [{ worker: 'a', data: 'x' }, { worker: 'b', data: 'y' }];
const currentRows = db => db.prepare("SELECT s.worker,s.data FROM current c JOIN staged s USING(tenant,id) WHERE c.tenant='t' ORDER BY worker").all();
const rosterAt = (db, rev) => db.prepare("SELECT worker,data FROM roster WHERE tenant='t' AND rev=? ORDER BY worker").all(rev);

test('PB1 DB: appending a row to an already-published roster revision leaves stale content as current', () => {
  const db = pubDb(); stage(db, 'g', good); publish(db, 't', 'g', 0);
  const append = tryRun(() => { db.exec("INSERT INTO roster VALUES('t',1,'c','z')"); });
  const cur = currentRows(db);
  R.PB1 = { appendToPublishedRevision: append, currentStillServed: cur.length > 0, currentMatchesRosterAtRevision: digest(cur) === digest(rosterAt(db, 1)), clockUnchanged: db.prepare("SELECT rev FROM clock WHERE tenant='t'").get().rev === 1 };
  db.close();
});

test('PB2 DB: tenant clock has no monotonic guard; regressing it re-admits an older revision for publication', () => {
  const db = pubDb(); stage(db, 'g1', good); publish(db, 't', 'g1', 0);
  db.exec("INSERT INTO roster VALUES('t',2,'a','x2'),('t',2,'b','y'); UPDATE clock SET rev=2 WHERE tenant='t'");
  stage(db, 'g2', [{ worker: 'a', data: 'x2' }, { worker: 'b', data: 'y' }], 2); publish(db, 't', 'g2', 1);
  const regress = tryRun(() => { db.exec("UPDATE clock SET rev=1 WHERE tenant='t'"); });
  stage(db, 'old', good, 1);
  const republishOld = tryRun(() => publish(db, 't', 'old', 2));
  R.PB2 = { clockRegression: regress, publishOldRevisionAfterRegression: republishOld, currentRevisionNow: db.prepare("SELECT c.rev FROM current p JOIN capture c USING(tenant,id)").get()?.rev ?? null };
  db.close();
});

test('PB3 DB: raw publication insert bypasses digest/roster checks (SQL guard checks sequence and revision only)', () => {
  const db = pubDb(); stage(db, 'sub', [{ worker: 'a', data: 'x' }, { worker: 'b', data: 'SUBSTITUTED' }]);
  const viaService = tryRun(() => publish(db, 't', 'sub', 0));
  const raw = tryRun(() => { db.exec("INSERT INTO publication VALUES('t',1,'sub')"); });
  R.PB3 = { viaService, rawInsert: raw, currentServesSubstituted: currentRows(db).some(r => r.data === 'SUBSTITUTED') };
  assert.match(viaService, /refused: invalid roster/);
  db.close();
});

test('PB4 SERVICE: regression of CP094A P1–P6 against the corrected publisher', () => {
  const db = pubDb(); const out = {};
  stage(db, 'partial', [good[0]]);
  out.P1_partialPublish = tryRun(() => publish(db, 't', 'partial', 0));
  out.P1_viewRows = db.prepare('SELECT count(*) n FROM published').get().n;
  out.P2_duplicateRow = tryRun(() => { db.exec("INSERT INTO staged VALUES('t','partial','a','x')"); });
  stage(db, 'g', good);
  out.P4_editStagedBeforePublish = tryRun(() => { db.exec("UPDATE staged SET data='z' WHERE id='g' AND worker='a'"); });
  out.P6_interruptedPublish = tryRun(() => publish(db, 't', 'g', 0, true));
  out.P6_viewRowsAfterInterrupt = db.prepare('SELECT count(*) n FROM published').get().n;
  out.publishGood = tryRun(() => publish(db, 't', 'g', 0));
  out.P5_stalePublisher = (() => { stage(db, 'h', good); return tryRun(() => publish(db, 't', 'h', 0)); })();
  db.exec("INSERT INTO roster VALUES('t',2,'a','x'),('t',2,'b','y2'); UPDATE clock SET rev=2 WHERE tenant='t'");
  out.P3_currentAfterRosterChange = db.prepare("SELECT count(*) n FROM current").get().n;
  stage(db, 'stale', good, 1);
  out.P3_publishStaleCapture = tryRun(() => publish(db, 't', 'stale', 1));
  out.crossTenant = tryRun(() => publish(db, 'other', 'g', 0));
  R.PB4 = out;
  assert.match(out.P1_partialPublish, /refused/); assert.match(out.P6_interruptedPublish, /refused/); assert.equal(out.P6_viewRowsAfterInterrupt, 0);
  assert.match(out.P5_stalePublisher, /refused: stale/); assert.equal(out.P3_currentAfterRosterChange, 0); assert.match(out.P3_publishStaleCapture, /refused/);
  db.close();
});

// ---- authority: schema sliced verbatim from authority.test.mjs ----
const authSrc = src('authority.test.mjs');
const AUTH = between(authSrc, 'db.exec(`CREATE TABLE period', '`);');
function authDb() {
  const db = open(':memory:'); install(db);
  db.exec("INSERT INTO clock VALUES('tenant',1); INSERT INTO roster VALUES('tenant',1,'x','y');");
  db.exec('CREATE TABLE period' + AUTH);
  for (const t of ['period', 'ended', 'audit', 'issuance', 'decision']) for (const a of ['UPDATE', 'DELETE'])
    db.exec(`CREATE TRIGGER protect_${t}_${a} BEFORE ${a} ON ${t} BEGIN SELECT raise(ABORT,'immutable'); END;`);
  return db;
}
test('AU DB: authority, issuance and clock are enforced by the trusted service, not by the database', () => {
  const db = authDb(); const out = {};
  out.decisionWithoutAnyAuthority = tryRun(() => { db.exec("INSERT INTO audit VALUES('tenant','d:x','nobody',1,'decision','[]','h'); INSERT INTO decision VALUES('tenant','x',1,'[]','d:x')"); });
  const f = ['tenant', 'forged', 'requester', 1, 'reviewer', 1, 'identity', 100, 999, 999, 'i:forged'];
  out.issuanceByNonOwnerWithMatchingAudit = tryRun(() => {
    db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?,?)').run('tenant', 'i:forged', 'requester', 100, 'issue', JSON.stringify(f), 'h');
    db.prepare('INSERT INTO issuance VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...f);
  });
  out.backdatedAuditTimestamp = tryRun(() => { db.exec("INSERT INTO audit VALUES('tenant','old',  'owner',1,'issue','[]','h')"); });
  out.secondDecisionSameGenerationOtherSubject = tryRun(() => { db.exec("INSERT INTO audit VALUES('tenant','d:y','nobody',1,'decision','[]','h'); INSERT INTO decision VALUES('tenant','y',1,'[]','d:y')"); });
  out.decisionColumns = db.prepare("SELECT name FROM pragma_table_info('decision')").all().map(r => r.name);
  R.AU = out; db.close();
});

test('LC SERVICE+DB: privacy gating at establishment, supersession scope, raw link insertion', () => {
  const db = open(':memory:'); schema(db); let n = 0; const out = {};
  const apply = (action, c, worker, actor, target) => transition(db, { event: 'e' + (++n), action, c, worker, actor, target,
    caseBefore: db.prepare('SELECT id FROM cs WHERE c=?').get(c)?.id ?? null, headBefore: db.prepare('SELECT id FROM head WHERE worker=?').get(worker)?.id ?? null });
  apply('receive', 'cx', 'x', 'r'); apply('admit', 'cx', 'x', 'a');
  // isolate the service's known() check: set privacy directly so the head stays U (a privacy transition would move it to E)
  db.exec("UPDATE worker SET privacy='unknown' WHERE id='x'");
  out.distinctUnderUnknownPrivacy = tryRun(() => apply('distinct', 'cx', 'x', 'a', 'i'));
  db.exec("UPDATE worker SET privacy='suppressed' WHERE id='x'");
  out.continuityUnderSuppressedPrivacy = tryRun(() => apply('continuity', 'cx', 'x', 'a', 'j'));
  out.directPrivacyRestore = tryRun(() => { db.exec("UPDATE worker SET privacy='known' WHERE id='x'"); });
  apply('receive', 'cy', 'y', 'r'); apply('admit', 'cy', 'y', 'a'); apply('distinct', 'cy', 'y', 'a', 'j');
  apply('receive', 'cz', 'z', 'r'); apply('admit', 'cz', 'z', 'a'); apply('distinct', 'cz', 'z', 'a', 'k');
  db.exec("INSERT INTO identity VALUES('orphan')");
  out.supersedeUnrelatedIdentityViaAnyResolvedCase = tryRun(() => apply('supersede', 'cy', 'y', 'a', 'orphan'));
  out.rawLinkEventInsert = tryRun(() => { db.exec("INSERT INTO link_event VALUES('raw','z',2,'C','j','nobody')"); });
  out.headOfZAfterRawInsert = db.prepare("SELECT i FROM head WHERE worker='z'").get().i;
  out.staleHeadPredecessor = tryRun(() => transition(db, { event: 'e' + (++n), action: 'receive', c: 'c9', worker: 'y', actor: 'r', caseBefore: null, headBefore: 'stale' }));
  R.LC = out; assert.match(out.distinctUnderUnknownPrivacy, /refused/); db.close();
});

test('OV DB: coordinator restriction is service-only (no role trigger on resolved/release)', () => {
  const tsrc = src('overlap.test.mjs');
  const OV = between(tsrc, 'db.exec(`PRAGMA journal_mode=WAL;', '`);');
  const db = new DatabaseSync(':memory:'); db.exec(OV);
  R.OV = { coordinatorRawResolve: tryRun(() => { db.exec("INSERT INTO resolved VALUES('1','o',1); INSERT INTO release VALUES('1','x','o')"); }) };
  db.close();
});

test('IN DB: inventory scope misses TEMP triggers and clock writers on other tables', () => {
  const isrc = src('instrumentation.test.mjs');
  const IN = between(isrc, 'db.exec(`CREATE TABLE worker', '`);');
  const mk = () => { const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE worker' + IN); return db; };
  const inv = db => digest(db.prepare("SELECT name,tbl_name,sql FROM sqlite_schema WHERE type='trigger' AND tbl_name IN ('worker','account') ORDER BY name").all());
  const clock = db => db.prepare('SELECT n FROM clock').get().n;
  const out = {};
  { const db = mk(); const approved = inv(db);
    db.exec("CREATE TEMP TRIGGER cancel AFTER UPDATE ON worker WHEN NEW.relevant IS NOT OLD.relevant BEGIN UPDATE clock SET n=n-1; END");
    const before = clock(db); db.exec('UPDATE worker SET relevant=9');
    out.tempTrigger = { inventoryReady: approved === inv(db), materialChangeAdvancedClock: clock(db) !== before }; db.close(); }
  { const db = mk(); const approved = inv(db);
    db.exec("CREATE TABLE other(n); INSERT INTO other VALUES(0); CREATE TRIGGER rewind AFTER UPDATE ON other BEGIN UPDATE clock SET n=0; END");
    db.exec('UPDATE worker SET relevant=9'); const advanced = clock(db); db.exec('UPDATE other SET n=1');
    out.clockWriterOnOtherTable = { inventoryReady: approved === inv(db), clockAfterMaterialChange: advanced, clockAfterUnrelatedWrite: clock(db) }; db.close(); }
  R.IN = out;
});

test.after(() => console.log('# CP096A-RESULTS ' + JSON.stringify(R)));

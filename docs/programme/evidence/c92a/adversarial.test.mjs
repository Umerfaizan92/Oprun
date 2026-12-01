// CP092A adversarial probes against the unchanged CP091A functional fixtures.
// The fixture function and lifecycle edges are loaded verbatim from ../c91a sources
// and evaluated in memory. Each test records whether a property is enforced
// relationally (constraint/trigger) or only by a supplied query predicate.
// Assertions describe the *observed* behaviour; a passing test that says
// "accepted" documents a gap, not a guarantee.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const here = new URL('../c91a/', import.meta.url);
const authoritySrc = readFileSync(new URL('authority.test.mjs', here), 'utf8');
const fixtureSrc = authoritySrc.slice(authoritySrc.indexOf('function fixture()'), authoritySrc.indexOf('const eligible='));
const eligibleSrc = authoritySrc.slice(authoritySrc.indexOf('const eligible='), authoritySrc.indexOf('const insert='));
const { fixture, eligible } = new Function('DatabaseSync', `${fixtureSrc}\n${eligibleSrc}\nreturn {fixture, eligible};`)(DatabaseSync);
const digest = v => createHash('sha256').update(v).digest('hex');
const results = {};
const record = (k, v) => { results[k] = v; };

function seedAudit(db, values) {
  const m = JSON.stringify(values);
  db.prepare("INSERT INTO audit VALUES(?, ?, ?, ?)").run(values[0], 'ev-' + values[2], m, digest(m));
}

test('A1 decision write after account authority loss (period ended)', () => {
  const db = fixture();
  db.exec('UPDATE account SET active=0');
  assert.equal(eligible(db, 'a', 20), false);
  seedAudit(db, ['a', 'w', 'd', 1, 'distinct', 'grant', 'snap']);
  let accepted = true;
  try { db.prepare("INSERT INTO decision VALUES('a','d','w',1,'distinct','req','arb',1,'grant','snap','ev-d')").run(); }
  catch { accepted = false; }
  record('decisionAfterAuthorityLossAccepted', accepted);
  assert.equal(accepted, true, 'observed: no relational guard on ended periods');
  db.close();
});

test('A2 appointment row mutable: expiry extension revives eligibility', () => {
  const db = fixture();
  assert.equal(eligible(db, 'a', 40), false);
  let updated = true;
  try { db.exec("UPDATE appointment SET expires=999, review_due=999 WHERE tenant='a' AND id='grant'"); }
  catch { updated = false; }
  record('appointmentUpdateAccepted', updated);
  record('eligibleAfterExtension', eligible(db, 'a', 40));
  assert.equal(updated, true);
  db.close();
});

test('A3 requester is not bound by canonical audit metadata', () => {
  const db = fixture();
  seedAudit(db, ['a', 'w', 'd', 1, 'distinct', 'grant', 'snap']);
  let accepted = true;
  try { db.prepare("INSERT INTO decision VALUES('a','d','w',1,'distinct','substituted-requester','arb',1,'grant','snap','ev-d')").run(); }
  catch { accepted = false; }
  record('requesterSubstitutionAccepted', accepted);
  assert.equal(accepted, true);
  db.close();
});

test('A4 INSERT OR REPLACE and UPSERT on decision history', () => {
  const db = fixture();
  seedAudit(db, ['a', 'w', 'd', 1, 'distinct', 'grant', 'snap']);
  db.prepare("INSERT INTO decision VALUES('a','d','w',1,'distinct','req','arb',1,'grant','snap','ev-d')").run();
  const out = {};
  for (const [k, sql] of [
    ['replace', "INSERT OR REPLACE INTO decision VALUES('a','d','w',1,'distinct','req2','arb',1,'grant','snap','ev-d')"],
    ['upsert', "INSERT INTO decision VALUES('a','d','w',1,'distinct','req','arb',1,'grant','snap','ev-d') ON CONFLICT DO UPDATE SET requester='x'"],
    ['auditReplace', "INSERT OR REPLACE INTO audit VALUES('a','ev-d','[]','x')"],
  ]) { try { db.exec(sql); out[k] = 'accepted'; } catch (e) { out[k] = 'refused: ' + e.message; } }
  record('historyReplace', out);
  assert.equal(db.prepare('SELECT requester FROM decision').get().requester, 'req');
  db.close();
});

const lifecycleSrc = readFileSync(new URL('lifecycle.test.mjs', here), 'utf8');
const edgesSrc = lifecycleSrc.slice(lifecycleSrc.indexOf('const edges='), lifecycleSrc.indexOf("test('CP087A"));
const edges = new Function(`${edgesSrc}\nreturn edges;`)();
const gateSrc = lifecycleSrc.slice(lifecycleSrc.indexOf('db.exec(`CREATE TABLE rule') + 'db.exec('.length, lifecycleSrc.indexOf("const seed="));
const gateSql = gateSrc.trim().replace(/^`|`\);\s*$/g, '');

function lifecycleDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(gateSql);
  const seed = db.prepare('INSERT INTO rule VALUES(?,?,?,?,?,?,?)');
  for (const e of edges) seed.run(...e);
  return db;
}

test('L1 admitted key with wrong successor state is refused (full-tuple whitelist)', () => {
  const db = lifecycleDb();
  const ins = db.prepare('INSERT INTO event VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const heads = ['U', 'C', 'D', 'E', 'I', 'S'], states = ['none', 'intake', 'open', 'resolved', 'withdrawn', 'inadmissible'];
  let refused = 0, accepted = 0;
  for (const e of edges) for (const nh of heads) for (const nc of states) {
    if (nh === e[5] && nc === e[6]) continue;
    try { ins.run(...e.slice(0, 5), nh, nc, 'r', 'a', 'previous', 0, 0, 1); accepted++; } catch { refused++; }
  }
  record('wrongSuccessor', { refused, accepted });
  assert.equal(accepted, 0);
  db.close();
});

test('L2 transitions are not tied to a stored current state', () => {
  const db = lifecycleDb();
  const ins = db.prepare('INSERT INTO event VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const reaffirm = edges.find(e => e[2] === 'reaffirm');
  const admit = edges.find(e => e[2] === 'admit');
  // Empty event history: a reaffirm "from D/open" and an admit "from U/intake" are both accepted,
  // and so is the same admit twice; the head/state columns are caller-supplied, not derived.
  let n = 0;
  for (const e of [reaffirm, admit, admit]) { ins.run(...e, 'r', 'a', 'previous', 0, 0, 1); n++; }
  record('unanchoredTransitionsAccepted', n);
  assert.equal(n, 3);
  db.close();
});

test.after(() => { console.log('# CP092A-RESULTS ' + JSON.stringify(results)); });

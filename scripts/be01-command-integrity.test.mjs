import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';
import { installC03Schema } from '../src/c03-schema.js';

test('keyed quotation and legacy stock commands are replay-safe and tenant-scoped', async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const owner = await seedOwner(s);
  const other = await seedOwner(s, {email: 'be01-other@example.test'});
  const post = (url, body, key, who = owner) => s.call('POST', url, {
    body, cookie: who.cookie, headers: key ? {'Idempotency-Key': key} : {}
  });
  const enq = await post('/api/saas/pipeline/enquiries', {title: 'Fixture enquiry', customer: {name: 'Fixture customer'}});
  assert.equal(enq.status, 201, enq.text);
  const quote = '/api/saas/pipeline/enquiries/' + enq.json.id + '/quote';
  const stock = await post('/api/saas/stock/items', {name: 'Fixture bolts', unit: 'each'});
  assert.equal(stock.status, 201, stock.text);
  const move = '/api/saas/stock/items/' + stock.json.id + '/move';
  for (const [url, body, changed] of [
    [quote, {amount: 123.45}, {amount: 123.46}],
    [move, {kind: 'in', qty: 3}, {kind: 'in', qty: 4}]
  ]) {
    const key = randomUUID();
    const [a,b] = await Promise.all([post(url, body, key), post(url, body, key)]);
    assert.equal(a.status, 201, a.text);
    assert.equal(b.status, 201, b.text);
    assert.deepEqual(a.json, b.json);
    const retry = await post(url, body, key);
    assert.equal(retry.status, 201, retry.text);
    assert.deepEqual(retry.json, a.json);
    assert.equal((await post(url, changed, key)).status, 409);
    assert.equal((await post(url, body, key, other)).status, 404);
    assert.equal((await post(url, body, 'invalid')).status, 400);
    if (url === quote) assert.deepEqual([a.json.amount_cents, a.json.gst_cents, a.json.total_cents], [12345, 1235, 13580]);
    else assert.equal(a.json.on_hand, 3);
  }
  const db = new Database(s.dbPath, {readonly: true});
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT COUNT(*) n FROM tenant_documents WHERE source_id=? AND kind='quote'").get(enq.json.id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM stock_moves WHERE item_id=?').get(stock.json.id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM legacy_command_receipts WHERE organisation_id=?').get(owner.org).n, 2);
});

test('populated private C03 fixture does not break ordinary tenant export', async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const owner = await seedOwner(s);
  const other = await seedOwner(s, {email: 'be01-export-other@example.test'});
  const db = new Database(s.dbPath);
  t.after(() => db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  installC03Schema(db);
  const privateValue = 'excluded-fixture-revision-value';
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,1,1,?,?,'synthetic',?,?)`).run(owner.org, JSON.stringify({packs: [], activities: [], privateValue}),
    JSON.stringify({jurisdiction: {country: 'AU', region: 'WA'}, packs: []}), owner.uid, new Date().toISOString());
  const evidence = await s.call('POST', '/api/saas/c03/evidence', {
    cookie: owner.cookie, headers: {'idempotency-key': randomUUID()},
    body: {action: 'create', subject: {kind: 'organisation'}, category: 'licence', configRevision: 1, metadata: {status: 'not_supplied', method: 'none'}}
  });
  assert.equal(evidence.status, 201, evidence.text);
  assert.ok(evidence.json.evidence_id);
  for (const suffix of ['', '?format=csv&table=workspace_configuration_revisions']) {
    const result = await s.call('GET', '/api/saas/data-export' + suffix, {cookie: owner.cookie});
    assert.equal(result.status, 200, result.text);
    assert.ok(result.text.includes('unsupported_revision_payload'));
    assert.ok(!result.text.includes(privateValue));
    assert.ok(!result.text.includes(evidence.json.evidence_id));
  }
  const foreign = await s.call('GET', '/api/saas/data-export', {cookie: other.cookie});
  assert.equal(foreign.status, 200, foreign.text);
  assert.deepEqual(foreign.json.tables.workspace_configuration_revisions, []);
});

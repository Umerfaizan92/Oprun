import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { installPlatformReceiptSchema } from '../../src/platform-receipts-schema.js';
import { bindings, command, open, paidAt, seed, service, unseal } from './fixtures/platform-receipts.mjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'oprun-receipt-intent-'));
  const filename = join(directory, 'receipts.sqlite');
  const db = open(filename);
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  seed(db);
  return { filename, db };
}

const tables = ['platform_invoices', 'organisation_subscriptions', 'platform_receipt_intents',
  'platform_receipt_events', 'synthetic_jobs', 'synthetic_payment_discrepancies', 'synthetic_credential_custody'];
const snapshot = db => Object.fromEntries(tables.map(table =>
  [table, db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all()]));
const all = (db, table) => db.prepare('SELECT * FROM ' + table).all();

test('settlement pins the exact financial, recipient and sender bindings and only enqueues opaque identifiers', t => {
  const { db, filename } = fixture(t);
  // Installing again must neither mutate existing billing state nor backfill paid invoices.
  const before = snapshot(db);
  installPlatformReceiptSchema(db);
  assert.deepEqual(snapshot(db), before);
  const selected = bindings();
  const result = service(db, { resolveBindings: () => selected }).settle(command);
  assert.equal(result.outcome, 'settled');
  assert.equal(result.state, 'queued');
  selected.recipient.address = 'rotated@example.test';
  selected.sender.credentialVersion = 'rotated-version';

  const reader = open(filename);
  try {
    const persisted = snapshot(reader);
    const [intent] = persisted.platform_receipt_intents;
    assert.equal(persisted.platform_receipt_intents.length, 1);
    assert.equal(intent.id, result.intentId);
    assert.equal(intent.payment_ref, command.paymentReference);
    assert.equal(intent.amount_cents, 1100);
    assert.equal(intent.organisation_id, 'tenant-a');
    const aad = { id: result.intentId, organisationId: command.organisationId, invoiceId: command.invoiceId,
      kind: 'subscription_settlement', generation: 1, invoiceNumber: 'A1', amountCents: 1100,
      currency: 'AUD', paidAt, paymentReference: command.paymentReference };
    const envelope = unseal(intent.sealed_inputs, JSON.stringify(aad));
    const original = bindings();
    const { organisationId, billingAuthorized, ...recipient } = original.recipient;
    const { scope, active, ignoredSecret, ...sender } = original.sender;
    assert.deepEqual(envelope, { channel: 'email', recipient, sender, render: original.render });
    assert.throws(() => unseal(intent.sealed_inputs, JSON.stringify({ ...aad, organisationId: 'tenant-b' })));
    assert.deepEqual(persisted.synthetic_jobs, [{
      id: intent.queue_job_id, organisation_id: 'tenant-a', kind: 'platform.receipt_deliver',
      job_key: `platform.receipt_deliver:${intent.id}:1`, payload: JSON.stringify({ intentId: intent.id, generation: 1 }),
    }]);
    assert.deepEqual(persisted.platform_receipt_events, [
      { intent_id: intent.id, revision: 1, from_state: null, to_state: 'queued', recorded_at: paidAt },
    ]);
    assert.deepEqual(persisted.platform_invoices.find(row => row.id === 'invoice-a'), {
      ...before.platform_invoices[0], status: 'paid', paid_at: paidAt, payment_ref: command.paymentReference,
    });
    assert.deepEqual(persisted.organisation_subscriptions[0],
      { organisation_id: 'tenant-a', payment_status: 'paid', status: 'active', trial_ends_at: null });
    for (const table of ['synthetic_payment_discrepancies', 'synthetic_credential_custody']) {
      assert.deepEqual(persisted[table], before[table]);
    }
  } finally {
    reader.close();
  }
});

for (const [name, expected, mutate] of [
  ['absent recipient', 'recipient_unavailable', input => delete input.recipient],
  ['unauthorised recipient', 'recipient_unavailable', input => { input.recipient.billingAuthorized = false; }],
  ['foreign recipient', 'recipient_unavailable', input => { input.recipient.userId = 'user-b'; }],
  ['recreated membership', 'recipient_unavailable', input => { input.recipient.membershipCreatedAt = paidAt; }],
  ['wrong address', 'recipient_unavailable', input => { input.recipient.address = 'wrong@example.test'; }],
  ['missing address version', 'recipient_unavailable', input => delete input.recipient.addressVersion],
  ['tenant sender', 'sender_unavailable', input => { input.sender.scope = 'tenant'; }],
  ['missing provider account', 'sender_unavailable', input => delete input.sender.accountId],
  ['missing credential version', 'sender_unavailable', input => delete input.sender.credentialVersion],
  ['disabled sender', 'sender_unavailable', input => { input.sender.active = false; }],
  ['missing render version', 'render_unavailable', input => delete input.render.templateVersion],
]) {
  test(`${name} blocks receipt delivery without reversing valid settlement`, t => {
    const { db } = fixture(t);
    const input = bindings();
    mutate(input);
    const sink = service(db, { resolveBindings: () => input });
    const result = sink.settle(command);
    assert.equal(result.state, 'blocked');
    const [intent] = all(db, 'platform_receipt_intents');
    assert.equal(intent.blocked_reason, expected);
    assert.equal(intent.sealed_inputs, null);
    assert.equal(intent.queue_job_id, null);
    assert.deepEqual(all(db, 'synthetic_jobs'), []);
    assert.equal(all(db, 'platform_receipt_events')[0].to_state, 'blocked');
    assert.equal(all(db, 'platform_invoices')[0].status, 'paid');
    assert.equal(all(db, 'organisation_subscriptions')[0].status, 'active');
    assert.deepEqual(sink.settle(command), { ...result, outcome: 'replay' });
  });
}

for (const table of ['platform_receipt_intents', 'platform_receipt_events', 'synthetic_jobs']) {
  test(`failure writing ${table} rolls back settlement, intent, event and job`, t => {
    const { db, filename } = fixture(t);
    const before = snapshot(db);
    const seen = [];
    db.function('observe_receipt_fault', (paid, jobCount, intentCount) => {
      seen.push({ paid, jobCount, intentCount });
      return 1;
    });
    db.exec(`CREATE TEMP TRIGGER fault BEFORE INSERT ON ${table}
      BEGIN
        SELECT observe_receipt_fault((SELECT status FROM platform_invoices WHERE id='invoice-a'),
          (SELECT count(*) FROM synthetic_jobs), (SELECT count(*) FROM platform_receipt_intents));
        SELECT RAISE(ABORT, 'synthetic receipt storage failure');
      END;`);
    try {
      assert.throws(() => service(db).settle(command), /synthetic receipt storage failure/);
      assert.deepEqual(seen, [{
        paid: 'paid', jobCount: table === 'synthetic_jobs' ? 0 : 1,
        intentCount: table === 'platform_receipt_events' ? 1 : 0,
      }]);
      const reader = open(filename);
      try { assert.deepEqual(snapshot(reader), before); }
      finally { reader.close(); }
    } finally {
      db.exec('DROP TRIGGER temp.fault');
    }
    assert.equal(service(db).settle(command).outcome, 'settled');
  });
}

test('an enqueue error after its provisional write rolls back completely', t => {
  const { db } = fixture(t);
  const before = snapshot(db);
  assert.throws(() => service(db, { afterEnqueue() { throw Error('synthetic enqueue fault'); } }).settle(command),
    /synthetic enqueue fault/);
  assert.deepEqual(snapshot(db), before);
});

test('historical payments are never backfilled and foreign or changed replays are refused', t => {
  const { db } = fixture(t);
  const before = snapshot(db);
  const sink = service(db, { resolveBindings() { throw Error('must not resolve bindings on refusal or historical replay'); } });
  assert.deepEqual(sink.settle({ ...command, invoiceId: 'historic', paymentReference: 'historic-payment' }), { outcome: 'historical-paid' });
  assert.deepEqual(sink.settle({ ...command, organisationId: 'tenant-b' }), { outcome: 'refused' });
  assert.deepEqual(snapshot(db), before);
  const result = service(db).settle(command);
  const after = snapshot(db);
  assert.deepEqual(sink.settle(command), { ...result, outcome: 'replay' });
  assert.deepEqual(sink.settle({ ...command, paymentReference: 'different' }), { outcome: 'refused' });
  assert.deepEqual(sink.settle({ ...command, organisationId: 'tenant-b' }), { outcome: 'refused' });
  assert.deepEqual(snapshot(db), after);
});

test('intent and event immutability is enforced by SQLite, including INSERT OR REPLACE', t => {
  const { db } = fixture(t);
  const { intentId } = service(db).settle(command);
  const before = snapshot(db);
  for (const sql of [
    "UPDATE platform_receipt_intents SET payment_ref='different' WHERE id=?",
    "UPDATE platform_receipt_intents SET state='blocked' WHERE id=?",
    'DELETE FROM platform_receipt_intents WHERE id=?',
    "UPDATE platform_receipt_events SET to_state='blocked' WHERE intent_id=?",
    'DELETE FROM platform_receipt_events WHERE intent_id=?',
  ]) assert.throws(() => db.prepare(sql).run(intentId), /immutable/);
  assert.throws(() => db.prepare('INSERT OR REPLACE INTO platform_receipt_intents SELECT * FROM platform_receipt_intents WHERE id=?')
    .run(intentId), /duplicate/);
  assert.throws(() => db.prepare('INSERT OR REPLACE INTO platform_receipt_events SELECT * FROM platform_receipt_events WHERE intent_id=?')
    .run(intentId), /duplicate/);
  assert.deepEqual(snapshot(db), before);
});

for (const contenderReference of [command.paymentReference, 'different']) {
  test(`independent concurrent intents preserve the winner when contender reference is ${contenderReference === 'different' ? 'different' : 'identical'}`,
    { timeout: 10000 }, async t => {
      const { db, filename } = fixture(t);
      const gate = new Int32Array(new SharedArrayBuffer(4));
      const source = new URL('./fixtures/platform-receipts.mjs', import.meta.url);
      const first = new Worker(source, { workerData: { filename, gate: gate.buffer } });
      const second = new Worker(source, { workerData: { filename, gate: gate.buffer,
        command: { paymentReference: contenderReference } } });
      t.after(async () => {
        Atomics.store(gate, 0, 1);
        Atomics.notify(gate, 0);
        await Promise.all([first.terminate(), second.terminate()]);
      });
      assert.deepEqual(await Promise.all([once(first, 'message'), once(second, 'message')]), [['ready'], ['ready']]);
      const holding = once(first, 'message');
      first.postMessage('settle');
      assert.deepEqual(await holding, ['holding-write-lock']);
      const otherConnection = open(filename);
      try {
        assert.equal(otherConnection.prepare("SELECT status FROM platform_invoices WHERE id='invoice-a'").pluck().get(), 'approved');
        otherConnection.pragma('busy_timeout = 0');
        assert.throws(() => service(otherConnection).settle(command), { code: 'SQLITE_BUSY' });
      } finally {
        otherConnection.close();
      }
      const firstDone = once(first, 'message');
      const secondDone = once(second, 'message');
      second.postMessage('settle');
      Atomics.store(gate, 0, 1);
      Atomics.notify(gate, 0);
      const [[winner], [contender]] = await Promise.all([firstDone, secondDone]);
      assert.equal(winner.result.outcome, 'settled');
      assert.deepEqual(contender.result, contenderReference === 'different'
        ? { outcome: 'refused' } : { ...winner.result, outcome: 'replay' });
      assert.equal(all(db, 'platform_invoices')[0].payment_ref, command.paymentReference);
      for (const table of ['platform_receipt_intents', 'platform_receipt_events', 'synthetic_jobs']) {
        assert.equal(all(db, table).length, 1);
      }
    });
}

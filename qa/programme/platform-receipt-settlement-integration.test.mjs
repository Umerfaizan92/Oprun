import assert from 'node:assert/strict';
import test from 'node:test';
import { createBillingOps } from '../../src/billing-ops.js';
import { startServer } from '../../scripts/test-server.mjs';
import { amount, fixture, invoice, open, organisation } from './fixtures/platform-receipt-settlement.mjs';

const rows = (db, table) => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all();
const snapshot = db => Object.fromEntries([
  'platform_invoices', 'organisation_subscriptions', 'platform_pay_attempts', 'platform_pay_attempt_bindings',
  'platform_receipt_settlement_writers', 'platform_receipt_intents', 'platform_receipt_events',
  'platform_receipt_pending_work',
].map(table => [table, rows(db, table)]));
const noReceipt = db => {
  for (const table of ['platform_receipt_settlement_writers','platform_receipt_intents',
    'platform_receipt_events','platform_receipt_pending_work']) assert.deepEqual(rows(db, table), []);
};
const paid = db => db.prepare("SELECT status,payment_ref,total_cents FROM platform_invoices WHERE id='invoice-a'").get();

for (const provider of ['stripe', 'square']) {
  test(`${provider} admission and actual billing settlement commit a receipt event and pending work once`, async t => {
    const f = fixture(t);
    await f.bind(provider, 'one');
    assert.equal((await f.send(provider, 'one')).status, 200);
    const reader = open(f.filename);
    try {
      const [intent] = rows(reader, 'platform_receipt_intents');
      const [event] = rows(reader, 'platform_receipt_events');
      const [work] = rows(reader, 'platform_receipt_pending_work');
      const [writer] = rows(reader, 'platform_receipt_settlement_writers');
      const reference = provider === 'stripe' ? 'Stripe payment-one' : 'Square payment-one';
      assert.deepEqual(paid(reader), { status: 'paid', payment_ref: reference, total_cents: amount });
      assert.equal(intent.state, 'queued');
      assert.equal(intent.payment_ref, reference);
      assert.equal(intent.amount_cents, amount);
      assert.equal(intent.organisation_id, 'tenant-a');
      assert.equal(writer.intent_id, intent.id);
      assert.equal(event.intent_id, intent.id);
      assert.equal(event.to_state, 'queued');
      assert.equal(work.id, intent.queue_job_id);
      assert.equal(work.organisation_id, intent.organisation_id);
      assert.deepEqual(JSON.parse(work.payload_json), { intentId: intent.id, generation: 1 });
      assert.ok(!intent.sealed_inputs.includes('example.test'));
      assert.equal(rows(reader, 'organisation_subscriptions')[0].payment_status, 'paid');
      assert.deepEqual(rows(reader, 'lifecycle_emails'), []);
      const settled = snapshot(reader);
      assert.equal((await f.send(provider, 'one')).status, 200);
      assert.equal(await f.billing.settle('invoice-a', { organisationId: 'tenant-a', reference }), null);
      assert.equal(await f.billing.settle('invoice-a', { organisationId: 'tenant-a', reference: 'changed' }), null);
      assert.deepEqual(snapshot(reader), settled);
    } finally { reader.close(); }
    assert.equal(f.effects.audit.length, 1);
    assert.deepEqual(f.effects.inline, []);
    assert.equal(f.effects.provider.length, 1, 'only synthetic checkout ran');
  });
}

for (const [label, options, reason] of [
  ['no billing owner', { owner: false }, 'recipient_unavailable'],
  ['ambiguous billing owner', { ambiguous: true }, 'recipient_unavailable'],
  ['missing transport authority', { syntheticTransport: false }, 'sender_unavailable'],
  ['invalid endpoint authority', { invalidTransport: true }, 'sender_unavailable'],
]) {
  test(`${label} records blocked receipt without undoing settlement or falling back`, async t => {
    const f = fixture(t, options);
    await f.bind('stripe', 'blocked');
    assert.equal((await f.send('stripe', 'blocked')).status, 200);
    assert.equal(paid(f.db).status, 'paid');
    const [intent] = rows(f.db, 'platform_receipt_intents');
    assert.equal(intent.state, 'blocked');
    assert.equal(intent.blocked_reason, reason);
    assert.equal(intent.sealed_inputs, null);
    assert.equal(rows(f.db, 'platform_receipt_events')[0].to_state, 'blocked');
    assert.deepEqual(rows(f.db, 'platform_receipt_pending_work'), []);
    assert.deepEqual(f.effects.inline, []);
  });
}

for (const table of ['platform_receipt_intents', 'platform_receipt_events', 'platform_receipt_pending_work']) {
  test(`real callback failure at ${table} rolls back paid state and permits exact redelivery`, async t => {
    const f = fixture(t);
    await f.bind('stripe', 'rollback');
    const before = snapshot(f.db);
    const seen = [];
    f.db.function('fixture_receipt_boundary', (status, commits, items) => {
      seen.push({ status, commits, items });
      return 1;
    });
    f.db.exec(`CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON ${table}
      BEGIN SELECT fixture_receipt_boundary((SELECT status FROM platform_invoices WHERE id='invoice-a'),
        (SELECT count(*) FROM platform_receipt_settlement_writers), (SELECT count(*) FROM platform_receipt_intents));
      SELECT RAISE(ABORT,'synthetic storage failure'); END`);
    try {
      assert.deepEqual(await f.send('stripe', 'rollback'), { status: 503, body: { ok: false } });
      assert.deepEqual(seen, [{ status: 'paid', commits: 1, items: table === 'platform_receipt_events' ? 1 : 0 }]);
      const fresh = open(f.filename);
      try { assert.deepEqual(snapshot(fresh), before); }
      finally { fresh.close(); }
      assert.deepEqual(f.effects.audit, []);
      assert.deepEqual(f.effects.inline, []);
    } finally { f.db.exec('DROP TRIGGER temp.fail_receipt'); }
    assert.equal((await f.send('stripe', 'rollback')).status, 200);
    assert.equal(paid(f.db).payment_ref, 'Stripe payment-rollback');
    assert.equal(rows(f.db, 'platform_receipt_events').length, 1);
    assert.equal(rows(f.db, 'platform_receipt_pending_work').length, 1);
  });
}

function barrier() {
  const entered = Promise.withResolvers();
  const released = Promise.withResolvers();
  return {
    entered: entered.promise, release: released.resolve, async wait() {
      entered.resolve();
      await released.promise;
    },
  };
}

for (const winner of ['stripe', 'square']) {
  test(`competing Stripe and Square callbacks keep one intent when ${winner} wins`, { timeout: 10000 }, async t => {
    const f = fixture(t);
    await f.bind('stripe', 'stripe-order');
    await f.bind('square', 'square-order');
    await f.bind('stripe', 'different-amount');
    const gates = { stripe: barrier(), square: barrier() };
    const stripeWriter = f.connect(gates.stripe.wait);
    const squareWriter = f.connect(gates.square.wait);
    const pending = {
      stripe: stripeWriter.send('stripe', 'stripe-order'),
      square: squareWriter.send('square', 'square-order'),
    };
    const loser = winner === 'stripe' ? 'square' : 'stripe';
    try {
      await Promise.all(Object.values(gates).map(gate => gate.entered));
      gates[winner].release();
      assert.equal((await pending[winner]).status, 200);
      gates[loser].release();
      assert.equal((await pending[loser]).status, 200);
    } finally {
      for (const gate of Object.values(gates)) gate.release();
      await Promise.allSettled(Object.values(pending));
    }
    const recorded = paid(f.db);
    assert.match(recorded.payment_ref, new RegExp('payment-' + winner + '-order$'));
    assert.equal(rows(f.db, 'platform_receipt_intents').length, 1);
    assert.equal(rows(f.db, 'platform_receipt_events').length, 1);
    assert.equal(rows(f.db, 'platform_receipt_pending_work').length, 1);
    assert.equal(rows(f.db, 'platform_pay_attempts').find(row => row.provider === loser).status, 'review');
    assert.equal((await f.send('stripe', 'different-amount', { received: amount - 1 })).status, 200);
    const [review] = rows(f.db, 'platform_payment_review_cases');
    assert.equal(review.original_payment_ref, recorded.payment_ref);
    assert.equal(review.received_cents, amount - 1);
    assert.deepEqual(paid(f.db), recorded);
    assert.equal(f.effects.audit.length, 1);
    assert.deepEqual(f.effects.inline, []);
  });
}

test('foreign, invalid or stale callback bindings and historical paid invoices create no intent', async t => {
  const f = fixture(t);
  await f.bind('stripe', 'bound');
  const before = snapshot(f.db);
  assert.equal((await f.send('stripe', 'bound', { badSignature: true })).status, 400);
  assert.equal((await f.send('stripe', 'bound', { foreignInvoice: true })).status, 200);
  assert.equal(await f.billing.settle('invoice-a', { organisationId: 'tenant-b', reference: 'foreign payment' }), null);
  assert.equal(await f.billing.settle('historic', { organisationId: 'tenant-a', reference: 'historical exact payment' }), null);
  assert.deepEqual(snapshot(f.db), before);
  const setVersion = f.db.prepare("UPDATE platform_pay_attempt_bindings SET credential_version=?");
  setVersion.run('stale-fixture-version');
  assert.equal((await f.send('stripe', 'bound')).status, 200);
  noReceipt(f.db);
  assert.equal(paid(f.db).status, 'approved');
  assert.deepEqual(f.effects.inline, []);
});

test('capture defaults off, dispatch cannot be enabled, and an activated database refuses legacy writers', async t => {
  const legacy = fixture(t, { capture: false });
  await legacy.bind('stripe', 'legacy');
  assert.equal((await legacy.send('stripe', 'legacy')).status, 200);
  assert.equal(legacy.effects.inline.length, 1);
  assert.equal(legacy.db.prepare("SELECT name FROM sqlite_schema WHERE name='platform_receipt_intents'").get(), undefined);
  assert.throws(() => createBillingOps({ db: legacy.db, env: {}, timers: false, receiptDispatch: true }), /dispatch is not available/);

  const enabled = fixture(t);
  assert.throws(() => createBillingOps({ db: enabled.db, env: {}, timers: false }), /capture is required/);
  await assert.rejects(enabled.old.settle('invoice-a', { reference: 'legacy writer' }), /capture writer required/);
  const other = open(enabled.filename);
  try {
    assert.throws(() => other.prepare("UPDATE platform_invoices SET status='paid',payment_ref='raw' WHERE id='invoice-a'").run(),
      /capture writer required/);
  } finally { other.close(); }
  noReceipt(enabled.db);
  assert.equal(paid(enabled.db).status, 'approved');
  assert.deepEqual(enabled.effects.inline, []);
});

test('real application operator settlement route applies existing authority and capture defaults to dormant work', async t => {
  const server = await startServer({ PLATFORM_RECEIPT_CAPTURE: '1', JOBS_DISABLED: '1' });
  t.after(() => server.stop());
  const db = open(server.dbPath);
  try {
    organisation(db, 'tenant-a');
    invoice(db);
    const path = '/api/admin/invoices/invoice-a/paid';
    const body = { reference: 'operator settlement reference' };
    assert.equal((await server.call('POST', path, { body })).status, 401);
    assert.equal(paid(db).status, 'approved');
    const headers = { 'x-admin-key': server.adminKey };
    const accepted = await server.call('POST', path, { body, headers });
    assert.equal(accepted.status, 200, accepted.text);
    assert.deepEqual(accepted.json, { ok: true, email: 'receipt_blocked' });
    assert.deepEqual(paid(db), { status: 'paid', payment_ref: body.reference, total_cents: amount });
    assert.equal(rows(db, 'platform_receipt_intents')[0].blocked_reason, 'sender_unavailable');
    assert.equal(rows(db, 'platform_receipt_events').length, 1);
    assert.deepEqual(rows(db, 'platform_receipt_pending_work'), []);
    assert.deepEqual(rows(db, 'lifecycle_emails'), []);
    assert.equal(db.prepare("SELECT count(*) FROM background_jobs WHERE type='platform.receipt_deliver'").pluck().get(), 0);
    assert.equal((await server.call('POST', path, { body, headers })).status, 400);
    assert.equal((await server.call('POST', path, { body: { reference: 'changed reference' }, headers })).status, 400);
    assert.equal(rows(db, 'platform_receipt_intents').length, 1);
    await assert.rejects(startServer({ DATABASE_PATH: server.dbPath, JOBS_DISABLED: '1' }), /capture is required/);
  } finally { db.close(); }
});

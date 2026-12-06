import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createIntegrationRuntime } from '../../src/integration-runtime.js';
import { operatorFixture } from './fixtures/platform-receipt-operator-integration.mjs';

test('real signed HTTP callbacks preserve legacy bindings through an authorised unchanged save and create one receipt', async t => {
  const f = await operatorFixture(t);
  const runtime = createIntegrationRuntime({ env: f.env });
  for (const [provider, invoiceId, organisation] of [
    ['stripe', 'invoice-a', 'tenant-a'], ['square', 'invoice-b', 'tenant-b'],
  ]) {
    const stripe = provider === 'stripe';
    const config = stripe ? {
      secret_key: 'sk_test_SyntheticReceiptFixture', webhook_secret: 'whsec_SyntheticReceiptFixture',
    } : { access_token: 'synthetic-square-only', location_id: 'FIXTURE', signature_key: 'synthetic-square-signature' };
    const route = '/api/admin/platform-pay/' + provider;
    const save = () => f.call('PUT', route, { headers: f.admin(), body: { enabled: true, values: config } });
    assert.equal((await save()).status, 200);
    const stored = () => f.db.prepare('SELECT config_enc FROM platform_pay_providers WHERE provider=?').pluck().get(provider);
    const initial = stored();
    assert.deepEqual(runtime.decryptBundle(initial).v, config);
    f.recipient(organisation);
    const id = 'existing-' + provider;
    f.db.prepare(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at)
      VALUES (?,?,?,?,'created',?)`).run(id, invoiceId, provider, id, new Date().toISOString());
    f.db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)')
      .run(id, organisation, createHash('sha256').update(initial).digest('hex'));
    assert.equal((await save()).status, 200);
    assert.notEqual(stored(), initial);
    const callbackRoute = '/api/webhooks/payments/platform-' + provider;
    async function callback(paymentId) {
      const body = stripe ? { livemode: false, type: 'checkout.session.completed', data: { object: {
        id, client_reference_id: invoiceId, payment_status: 'paid',
        currency: 'aud', amount_total: 1100, payment_intent: paymentId,
      } } } : { data: { object: { payment: {
        id: paymentId, order_id: id, status: 'COMPLETED', location_id: config.location_id,
        amount_money: { currency: 'AUD', amount: 1100 },
      } } } };
      const raw = JSON.stringify(body);
      const time = Math.floor(Date.now() / 1000);
      const headers = stripe
        ? { 'stripe-signature': `t=${time},v1=${createHmac('sha256', config.webhook_secret).update(time + '.' + raw).digest('hex')}` }
        : { 'x-square-hmacsha256-signature': createHmac('sha256', config.signature_key).update(f.base + callbackRoute + raw).digest('base64') };
      const response = await f.call('POST', callbackRoute, { body, headers });
      assert.equal(response.status, 200, provider + ': ' + response.text);
    }
    await callback('first-' + provider);
    await Promise.all([callback('second-' + provider), callback('second-' + provider)]);
    const reopened = new Database(f.dbPath, { readonly: true, fileMustExist: true });
    try {
      assert.equal(reopened.prepare('SELECT count(*) FROM platform_receipt_intents WHERE invoice_id=?').pluck().get(invoiceId), 1);
      assert.equal(reopened.prepare('SELECT payment_ref FROM platform_invoices WHERE id=?').pluck().get(invoiceId),
        (stripe ? 'Stripe' : 'Square') + ' first-' + provider);
      assert.deepEqual(reopened.prepare(`SELECT payment_id,organisation_id FROM platform_payment_intake
        WHERE invoice_id=? AND reason='additional_payment'`).all(invoiceId),
      [{ payment_id: 'second-' + provider, organisation_id: organisation }]);
    } finally {
      reopened.close();
    }
  }
});

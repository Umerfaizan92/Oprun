import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createBillingOps } from '../src/billing-ops.js';
import { createPlatformPay } from '../src/platform-pay.js';
import { createPlatformPaymentIntake } from '../src/platform-payment-intake.js';
import { createIntegrationRuntime } from '../src/integration-runtime.js';

test('additional payment opens one immutable scoped refund review per payment identity', () => {
  const db = new Database(':memory:');
  try {
    const service = createPlatformPaymentIntake(db);
    const invoice = { id:'invoice',organisation_id:'tenant' };
    for (const paymentId of ['distinct-first','distinct-second']) {
      const event = { provider:'square', scope:'synthetic', raw:paymentId, checkoutId:'same-checkout', paymentId,
        received:1000, currency:'AUD', reason:'additional_payment', invoice };
      const id = service.record(event);
      service.openRefundReview(id,'Square winning-payment');
      assert.equal(service.record({ ...event, raw:paymentId+'-replayed' }),id);
      service.openRefundReview(id,'Square winning-payment');
    }
    assert.deepEqual(service.refundReviews().map(({organisation_id,amount_cents,original_payment_ref}) =>
      [organisation_id,amount_cents,original_payment_ref]),Array.from({length:2},() => ['tenant',1000,'Square winning-payment']));
    assert.throws(() => db.exec('DELETE FROM platform_payment_refund_reviews'),/immutable/);
  } finally {
    db.close();
  }
});

test('credential readiness distinguishes an authorised re-save without disclosing material', () => {
  const db = new Database(':memory:');
  try {
    createBillingOps({ db,env:{},timers:false });
    const runtime = createIntegrationRuntime({ env:{ INTEGRATION_ENCRYPTION_KEY:'synthetic-current-key' } });
    const obsolete = createIntegrationRuntime({ env:{ INTEGRATION_ENCRYPTION_KEY:'synthetic-obsolete-key' } });
    const pay = createPlatformPay({db,env:{},runtime});
    const configure = db.prepare(`INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at)
      VALUES ('stripe',1,?,'synthetic') ON CONFLICT(provider) DO UPDATE SET config_enc=excluded.config_enc`);
    const config = { v:{ secret_key:'sk_test_synthetic',webhook_secret:'whsec_synthetic' } };
    configure.run(JSON.stringify(obsolete.encryptBundle(config)));
    assert.deepEqual(pay.credentialReadiness(),[{provider:'stripe',status:'authorised_resave_required'},{provider:'square',status:'disabled'},{provider:'paypal',status:'disabled'}]);
    configure.run(JSON.stringify(runtime.encryptBundle(config)));
    assert.deepEqual(pay.credentialReadiness(),[{provider:'stripe',status:'ready'},{provider:'square',status:'disabled'},{provider:'paypal',status:'disabled'}]);
  } finally {
    db.close();
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, createHmac } from 'node:crypto';
import { createJobQueue } from '../../src/job-queue.js';
import { registerPlatformReceiptWorker } from '../../src/platform-receipt-queue.js';
import { createManagedPlatformReceiptRuntime } from '../../src/platform-receipt-transport.js';
import { createIntegrationRuntime } from '../../src/integration-runtime.js';
import { configs } from './fixtures/platform-receipt-settlement.mjs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { operatorFixture } from './fixtures/platform-receipt-operator-integration.mjs';

test('explicit recipient authority reaches sender validation without changing financial settlement', async t => {
  const f = await operatorFixture(t);
  assert.equal((await f.settle()).blocked_reason, 'recipient_unavailable');
  f.recipient('tenant-a');
  const sender = f.env.PLATFORM_RECEIPT_FROM;
  assert.ok(sender);
  delete f.env.PLATFORM_RECEIPT_FROM;
  await f.restart();
  assert.equal((await f.settle('second-a')).blocked_reason, 'sender_unavailable');
  f.env.PLATFORM_RECEIPT_FROM = sender;
  f.recipient('tenant-b');
  await f.restart();
  const ready = await f.settle('invoice-b');
  assert.equal(ready.state, 'queued');
  assert.equal(f.rows('platform_receipt_pending_work').length, 1);
  assert.deepEqual(f.rows('platform_receipt_dispatches'), []);
  for (const invoice of f.rows('platform_invoices')) {
    assert.equal(invoice.status, 'paid');
    assert.equal(invoice.payment_ref, 'operator synthetic ' + invoice.id);
  }
  assert.equal(f.receipt('invoice-a').blocked_reason, 'recipient_unavailable');
});

test('actual receipt console supports restricted investigation, acknowledgement and independent closure at both widths', async t => {
  const f = await operatorFixture(t, { syntheticTransport: true });
  f.recipient('tenant-a');
  const intent = await f.settle();
  await f.seedOutcome(intent, { verdict: 'uncertain' });
  const proposer = await f.login('receipt-proposer');
  const reviewer = await f.login('receipt-reviewer');
  const denied = await f.login('receipt-denied');
  f.entitlement(proposer.actor, { rights: ['investigate','propose'] });
  f.entitlement(reviewer.actor, { rights: ['investigate','approve','execute'] });
  f.entitlement(reviewer.actor, { org: 'tenant-b', rights: ['investigate'] });
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  t.after(() => browser.close());
  async function open(actor, { width = 1280, dark = false } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 },
      colorScheme: dark ? 'dark' : 'light', locale: dark ? 'ar' : 'en-GB' });
    const token = actor.cookie.slice('sp_operator='.length);
    await context.addCookies([{ name: 'sp_operator', value: token, url: f.base }]);
    if (dark) await context.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.lang = 'ar';
      document.documentElement.dir = 'rtl';
    }));
    const page = await context.newPage();
    await page.goto(f.base + '/office/#f03/platform/finance');
    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Receipt recovery', exact: true }) });
    await section.waitFor({ timeout: 10000 });
    return { page, section };
  }
  async function capture(page, name) {
    const dir = process.env.OPRUN_RR_CLOSE_SCREENSHOTS;
    if (dir) await page.screenshot({ path: join(dir, process.version + '-' + name + '.png') });
  }

  const desktop = await open(proposer);
  await desktop.section.getByText('Reconciliation hold', { exact: true }).waitFor();
  assert.equal(await desktop.page.locator('html').getAttribute('data-theme'), 'light');
  assert.doesNotMatch(await desktop.section.innerText(), /owner-tenant-a@example\.test/);
  await desktop.section.getByText('Provider acceptance does not confirm recipient delivery.').waitFor();
  await desktop.section.getByText('Response target: one business day.').waitFor();
  await capture(desktop.page, 'desktop-light');
  const details = scope => scope.getByRole('button', { name: 'View receipt actions' });
  await details(desktop.section).click();
  assert.equal(await desktop.section.getByRole('button', { name: /retry/i }).count(), 0);
  await desktop.section.getByRole('button', { name: 'Propose: Close without sending' }).click();
  await desktop.section.getByText('Receipt action recorded.').waitFor();
  await details(desktop.section).click();
  await desktop.section.getByText(/Awaiting independent approval/).waitFor();
  assert.equal(await desktop.section.getByRole('button', { name: /^Approve:/ }).count(), 0);

  const mobile = await open(reviewer, { width: 390, dark: true });
  await mobile.section.getByText('Reconciliation hold', { exact: true }).waitFor();
  assert.equal(await mobile.page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await mobile.page.locator('html').getAttribute('dir'), 'rtl');
  assert.equal(await mobile.section.locator('bdi').count(), 1);
  await details(mobile.section).focus();
  await mobile.page.keyboard.press('Enter');
  await mobile.section.getByRole('button', { name: 'Acknowledge' }).click();
  await mobile.section.getByText('Receipt action recorded.').waitFor();
  await details(mobile.section).click();
  await mobile.section.getByRole('button', { name: 'Approve: Close without sending' }).click();
  await mobile.section.getByText('Receipt action recorded.').waitFor();
  await details(mobile.section).click();
  await mobile.section.getByRole('button', { name: 'Execute: Close without sending' }).waitFor();
  await capture(mobile.page, 'mobile-dark-rtl');
  await mobile.section.getByRole('button', { name: 'Execute: Close without sending' }).click();
  await mobile.section.getByText('Closed without sending', { exact: true }).waitFor();
  await mobile.section.getByLabel('Receipt business').selectOption('tenant-b');
  await mobile.section.getByText('No receipts need attention.').waitFor();
  await capture(mobile.page, 'mobile-empty-rtl');
  const unauthorised = await open(denied);
  await unauthorised.section.getByText('Receipt recovery is unavailable for this account.').waitFor();
  assert.equal(await unauthorised.section.getByRole('button').count(), 0);
  await capture(unauthorised.page, 'desktop-refused');

  const foreign = await f.call('GET', f.receiptBase + 'tenant-b/' + intent.id, reviewer);
  assert.equal(foreign.status, 403);
  assert.equal(f.rows('platform_receipt_operator_executions').length, 1);
  assert.equal(f.rows('platform_receipt_intents').length, 1);
  assert.equal(f.rows('lifecycle_emails').length, 0);
  assert.equal(f.db.prepare("SELECT payment_ref FROM platform_invoices WHERE id='invoice-a'").pluck().get(),
    'operator synthetic invoice-a');
});

test('signed Stripe and Square callbacks create one receipt each and explicit authority drift blocks the shared worker', async t => {
  const f = await operatorFixture(t);
  f.recipient('tenant-a');
  f.recipient('tenant-b');
  const runtime = createIntegrationRuntime({ env: f.env });
  for (const [provider, invoiceId, org] of [
    ['stripe', 'invoice-a', 'tenant-a'],
    ['square', 'invoice-b', 'tenant-b'],
  ]) {
    const stripe = provider === 'stripe';
    const config = JSON.parse(configs[provider]);
    const encrypted = JSON.stringify(runtime.encryptBundle(config));
    const now = new Date().toISOString();
    const externalId = 'receipt-checkout-' + provider;
    const providerReference = 'receipt-payment-' + provider;
    f.db.prepare('INSERT INTO platform_pay_providers(provider,enabled,config_enc,updated_at) VALUES (?,1,?,?)')
      .run(provider, encrypted, now);
    f.db.prepare(`INSERT INTO platform_pay_attempts(id,invoice_id,provider,external_id,status,created_at)
      VALUES (?,?,?,?,'created',?)`).run(externalId, invoiceId, provider, externalId, now);
    f.db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)')
      .run(externalId, org, createHash('sha256').update(encrypted).digest('hex'));
    const route = '/api/webhooks/payments/platform-' + provider;
    const body = stripe ? {
      livemode: false, type: 'checkout.session.completed', data: { object: {
        id: externalId, client_reference_id: invoiceId, payment_status: 'paid',
        currency: 'aud', amount_total: 1100, payment_intent: providerReference,
      } },
    } : { data: { object: { payment: {
      id: providerReference, order_id: externalId, status: 'COMPLETED',
      location_id: config.v.location_id, amount_money: { currency: 'AUD', amount: 1100 },
    } } } };
    const raw = JSON.stringify(body);
    const ts = Math.floor(Date.now() / 1000);
    const signature = stripe
      ? { 'stripe-signature': `t=${ts},v1=${createHmac('sha256', config.v.webhook_secret).update(ts + '.' + raw).digest('hex')}` }
      : { 'x-square-hmacsha256-signature': createHmac('sha256', config.v.signature_key)
        .update(f.base + route + raw).digest('base64') };
    for (let i = 0; i < 2; i++) {
      const response = await f.call('POST', route, { body, headers: signature });
      assert.equal(response.status, 200, provider + ": " + response.text);
    }
    const intent = f.receipt(invoiceId);
    assert.equal(intent.state, 'queued');
    assert.equal(intent.organisation_id, org);
    assert.equal(intent.amount_cents, 1100);
    assert.equal(intent.payment_ref, (stripe ? 'Stripe ' : 'Square ') + providerReference);
  }
  assert.equal(f.rows('platform_receipt_intents').length, 2);
  assert.equal(f.rows('platform_receipt_events').length, 2);
  assert.equal(f.rows('platform_receipt_pending_work').length, 2);
  const before = f.rows('platform_invoices');
  f.db.prepare("UPDATE platform_receipt_recipient_authorisations SET status='revoked',revision=revision+1 WHERE organisation_id='tenant-a'").run();
  f.db.prepare("UPDATE platform_receipt_recipient_authorisations SET revision=revision+1 WHERE organisation_id='tenant-b'").run();
  const queue = createJobQueue({ db: f.db, workerId: 'rr-close-binding-worker' });
  const { transportFactory } = createManagedPlatformReceiptRuntime({ db: f.db, env: f.env });
  registerPlatformReceiptWorker({ db: f.db, jobQueue: queue, transportFactory, dispatchEnabled: true });
  for (let i = 0; i < 2; i++) assert.equal((await queue.runOnce()).status, 'managed');
  const outcomes = f.db.prepare(`SELECT e.state,e.submissions FROM platform_receipt_queue_events e
    WHERE e.revision=(SELECT max(latest.revision) FROM platform_receipt_queue_events latest WHERE latest.intent_id=e.intent_id)`).all();
  assert.deepEqual(outcomes, Array.from({ length: 2 }, () => ({ state: 'blocked', submissions: 0 })));
  assert.deepEqual(f.rows('platform_receipt_dispatches'), []);
  assert.deepEqual(f.rows('lifecycle_emails'), []);
  assert.deepEqual(f.rows('platform_invoices'), before);
});

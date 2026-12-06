import assert from 'node:assert/strict';
import test from 'node:test';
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
  await desktop.section.getByRole('button', { name: 'Acknowledge' }).click();
  await desktop.section.getByText('Receipt action recorded.').waitFor();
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

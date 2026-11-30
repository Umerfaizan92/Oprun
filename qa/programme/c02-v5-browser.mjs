// Claude independent PRG-05C-C02 version 5 browser reacceptance (Checkpoint 070). Run with PLAYWRIGHT_BROWSERS_PATH
// (or UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Every owner step uses the Finance quotation
// screen: record acceptance of an issued quote, create the order, attribute a product and a service line, confirm,
// link the service booking, record partial delivery, re-reserve after a stock discrepancy, record the service after
// real completion, cancel the remainder, prepare the consolidated invoice, then approve and issue it locally. The
// remedy steps are create, review, escalate and resolve, with the private history shown. Languages and widths:
// English 1280, Hindi 768, Urdu 390 (RTL), Arabic 390 and 1280 (RTL), and Japanese 1280 (English fallback). API
// calls are used only for steps outside this screen: issuing the quote, the pipeline booking and completion, and
// the physical stock count.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { installC02Schema } from '../../src/c02-schema.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const source = (lang) => fs.readFileSync(path.join(ROOT, 'saas', ['en', 'ja'].includes(lang) ? 'locale-core.js' : `locale/${lang}.js`), 'utf8');
const key = (lang, k) => { const m = source(lang).match(new RegExp(`"${k.replace(/\./g, '\\.')}":\\s*"([^"]*)"`)); return m?.[1]; };
// A fresh server per language and width: the shared local address would otherwise reach the request rate limit.
let s, db;
async function fresh() {
  if (s) { db.close(); await s.stop(); }
  s = await startServer({});
  db = new Database(s.dbPath); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  installC02Schema(db);
}
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };

// Every C02 operations key used by the screen has a non-empty translation in hi, ur and ar.
const used = [...fs.readFileSync(path.join(ROOT, 'saas/workspace-finance-platform.js'), 'utf8').matchAll(/tr\('([A-Za-z.]+)'/g)].map((m) => m[1]);
const keys = [...new Set(used)].filter((k) => !k.startsWith('state.'));
await check('translations: every commercial and remedy control has hi, ur and ar text', async () => {
  for (const lang of ['hi', 'ur', 'ar']) for (const k of keys) {
    const en = key('en', 'c02.operations.' + k), other = key(lang, 'c02.operations.' + k);
    if (en === undefined) continue; // fallback text only
    assert.ok(other && other !== en, `${lang} c02.operations.${k}`);
  }
});

let n = 0;
// Synthetic, checksum-valid and distinct ABNs (weights 10,1,3,...,19; first digit minus one; sum divisible by 89).
function abn(i) {
  const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  for (let x = 70000000000 + i * 1000003; ; x++) {
    const d = String(x).split('').map(Number); d[0] -= 1;
    if (d.reduce((a, v, k) => a + v * w[k], 0) % 89 === 0) return String(x);
  }
}
async function fixture(locale) {
  n += 1;
  const o = await seedOwner(s, { email: `c70-ui-${n}@c70.example.test`, business: `Synthetic Browser Supplies ${n}` });
  const call = (m, u, body, h = {}) => s.call(m, u, { cookie: o.cookie, body, headers: h });
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(abn(n), o.org); // synthetic checksum-valid ABN
  assert.ok((await call('PUT', '/api/saas/preferences/language', { locale })).status < 300);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts\nservices: Installation', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  const customer = (await call('POST', '/api/saas/customers', { name: 'Browser Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 5, unit_cost: 2 });
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Supply and install valves', customer_id: customer, lines: [
    { description: 'Brass valve', quantity: 3, unit_price: 20, tax_code: 'GST' }, { description: 'Valve installation', quantity: 1, unit_price: 80, tax_code: 'GST' }] })).json.document.id;
  assert.equal((await call('POST', `/api/saas/finance/documents/${q}/approve`, { revision: 1 })).status, 200);
  assert.equal((await call('POST', `/api/saas/finance/documents/${q}/issue`, {})).status, 200);
  return { o, call, item, q, plan };
}
async function open(o, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
  return { ctx, page, errors };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

try {
  for (const [lang, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true], ['ar', 1280, true], ['ja', 1280, false]].filter(([l]) => !process.env.C70_LANGS || process.env.C70_LANGS.split(',').includes(l))) {
    await check(`${lang} ${width}px: acceptance, hybrid order, booking link, partial delivery, re-reservation after discrepancy, service evidence, cancellation, consolidated invoice and remedy lifecycle`, async () => {
      await fresh();
      const f = await fixture(lang);
      const { ctx, page, errors } = await open(f.o, width);
      const tr = (k) => key(lang === 'ja' ? 'en' : lang, 'c02.operations.' + k);
      const button = (k) => page.getByRole('button', { name: tr(k), exact: true });
      const orderBox = () => page.locator('[data-c02-order]:not([data-c70-stale])');
      const post = (suffix) => page.waitForResponse((r) => r.url().includes(suffix) && r.request().method() === 'POST');
      const openQuote = async () => { await page.getByRole('row').filter({ hasText: 'Supply and install valves' }).filter({ hasText: /QUO/ }).getByRole('button', { name: 'Open', exact: true }).click(); };
      // Mark the current panel stale, then wait for the freshly rendered one, so no input goes to a replaced panel.
      const reopen = async () => {
        await page.evaluate(() => document.querySelectorAll('[data-c02-order]').forEach((e) => e.setAttribute('data-c70-stale', '')));
        await button('open').click();
        await orderBox().waitFor({ timeout: 15000 }).catch(async (e) => { throw new Error(e.message + ' status: ' + await page.locator('[data-fx-status]').innerText().catch(() => '')); });
      };
      const status = () => db.prepare('SELECT o.state,o.revision,o.billing_job_id FROM c02_orders o WHERE o.quote_id=?').get(f.q);
      try {
        await page.waitForFunction((l) => String(window.OprunLocale?.locale || '').startsWith(l === 'ja' ? '' : l), lang);
        if (lang !== 'ja') assert.equal(await page.evaluate(() => window.OprunLocale.locale.slice(0, 2)), lang);
        await openQuote();
        // Record acceptance of the issued quote with evidence.
        await page.getByLabel(tr('acceptance'), { exact: true }).fill('Customer accepted by phone after reviewing the issued quote.');
        const accepted = post('/accept');
        await button('accept').click();
        assert.equal((await accepted).status(), 200);
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(f.q), 'accepted');
        const created = post('/commercial-operations');
        await button('create').click();
        assert.equal((await created).status(), 201);
        await reopen();
        const sets = orderBox().locator('fieldset');
        await sets.nth(0).getByLabel(tr('type')).selectOption('product');
        await sets.nth(0).getByLabel(tr('activity')).selectOption({ label: 'Retail parts' });
        await sets.nth(0).getByLabel(tr('stock')).selectOption(f.item);
        await sets.nth(1).getByLabel(tr('type')).selectOption('service');
        await sets.nth(1).getByLabel(tr('activity')).selectOption({ label: 'Installation' });
        const confirmed = post('/commercial-operations');
        await button('confirm').click();
        assert.equal((await confirmed).status(), 200);
        assert.equal(status().state, 'reserved');
        // The booking itself is created in Pipeline; the order screen takes its identifier (finding E10).
        const booking = await f.call('POST', `/api/saas/pipeline/quotes/${f.q}/book`, { start_at: new Date(Date.now() + 2 * 86400000).toISOString(), revision: 1 });
        assert.equal(booking.status, 201, booking.text);
        await reopen();
        await orderBox().getByLabel(tr('booking'), { exact: true }).fill(booking.json.id);
        const bound = post('/commercial-operations');
        await button('bind').click();
        assert.equal((await bound).status(), 200);
        assert.ok(status().billing_job_id);
        // Partial delivery of 1 of 3.
        await reopen();
        await orderBox().locator('fieldset').nth(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
        const delivered = post('/commercial-operations');
        await orderBox().locator('fieldset').nth(0).getByRole('button', { name: tr('deliver'), exact: true }).click();
        assert.equal((await delivered).status(), 200);
        assert.equal(status().state, 'partially_fulfilled');
        // Release 1 through the stock dialog route, record a physical count below commitments, then recount and re-reserve.
        const line = db.prepare("SELECT id FROM c02_lines WHERE order_id=(SELECT id FROM c02_orders WHERE quote_id=?) AND kind='product'").pluck().get(f.q);
        const so = (body) => f.call('POST', `/api/saas/stock/items/${f.item}/operations`, body, { 'Idempotency-Key': randomUUID() });
        assert.equal((await so({ action: 'release', lineId: line, expectedRevision: status().revision, quantity: '1' })).status, 200);
        assert.equal((await so({ action: 'observe', quantity: '0' })).status, 200);
        await reopen();
        await orderBox().locator('fieldset').nth(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
        const blocked = post('/commercial-operations');
        await orderBox().locator('fieldset').nth(0).getByRole('button', { name: tr('reserve'), exact: true }).click();
        assert.equal((await blocked).status(), 409, 'reservation refused while the discrepancy is open');
        const recount = await so({ action: 'recount', quantity: '4' });
        assert.equal(recount.status, 200, recount.text);
        const reserveOne = async () => {
          await reopen();
          await orderBox().locator('fieldset').nth(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
          const r = post('/commercial-operations');
          await orderBox().locator('fieldset').nth(0).getByRole('button', { name: tr('reserve'), exact: true }).click();
          return r;
        };
        // Finding B3: in the same page session the screen reuses the idempotency key of the refused identical request,
        // so the stored refusal is replayed after the discrepancy has been resolved.
        const stale = await reserveOne();
        assert.equal(stale.status(), 409, 'same-session retry replays the stored refusal');
        assert.match(await stale.text(), /C02_STOCK_RECONCILIATION_REQUIRED/);
        assert.equal((await f.call('GET', `/api/saas/stock/items/${f.item}/operations`)).json.stock.reconciliation_required, false, 'while the stock is reconciled');
        // A fresh page session uses a new key and the re-reservation succeeds.
        await page.reload({ waitUntil: 'networkidle' });
        await openQuote();
        const rr = await reserveOne();
        assert.equal(rr.status(), 200, 're-reservation after reconciliation: ' + await rr.text());
        // Service evidence is refused before real completion, then accepted.
        await reopen();
        const early = post('/commercial-operations');
        await button('serviceDone').click();
        assert.equal((await early).status(), 409);
        assert.equal((await f.call('POST', `/api/saas/pipeline/jobs/${booking.json.work_order_id}/complete`, {})).status, 200);
        await reopen();
        const replayed = post('/commercial-operations');
        await button('serviceDone').click();
        assert.equal((await replayed).status(), 409, 'B3 again: the stored refusal is replayed after real completion');
        await page.reload({ waitUntil: 'networkidle' });
        await openQuote();
        await reopen();
        const done = post('/commercial-operations');
        await button('serviceDone').click();
        assert.equal((await done).status(), 200);
        // Cancel the undelivered product remainder (dialog confirmed), then prepare the consolidated invoice.
        await reopen();
        const cancelled = post('/commercial-operations');
        await button('cancelRest').click();
        assert.equal((await cancelled).status(), 200);
        assert.equal(status().state, 'partially_fulfilled_remainder_cancelled');
        await reopen();
        const drafted = post('/draft-invoice');
        await button('draftInvoice').click();
        assert.equal((await drafted).status(), 201);
        const inv = db.prepare("SELECT d.id FROM tenant_documents d JOIN c02_invoice_links k ON k.invoice_id=d.id WHERE k.order_id=(SELECT id FROM c02_orders WHERE quote_id=?)").pluck().get(f.q);
        assert.deepEqual(db.prepare('SELECT description,quantity FROM fin_lines WHERE document_id=? ORDER BY position').all(inv), [{ description: 'Brass valve', quantity: 1 }, { description: 'Valve installation', quantity: 1 }]);
        const approved = post('/approve');
        await page.getByRole('button', { name: tr('approveInvoice') ?? 'Approve invoice', exact: true }).click();
        assert.equal((await approved).status(), 200);
        const issued = post('/issue');
        await page.getByRole('button', { name: tr('issueInvoice') ?? 'Issue invoice', exact: true }).click();
        assert.equal((await issued).status(), 200);
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv), 'issued');
        // Remedy lifecycle from the order panel.
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openQuote();
        await reopen();
        await orderBox().getByText(tr('remedy'), { exact: true }).click();
        await orderBox().getByLabel(tr('defect'), { exact: true }).fill('Synthetic leaking valve');
        await orderBox().getByLabel(tr('outcome'), { exact: true }).fill('Replace the valve');
        await orderBox().getByLabel(tr('privateNotes'), { exact: true }).fill('Synthetic private note one');
        const createdCase = post('/remedy-cases');
        await button('createCase').click();
        assert.equal((await createdCase).status(), 201);
        const openCase = async () => {
          await reopen();
          await orderBox().getByText(tr('remedy'), { exact: true }).click();
          await orderBox().getByRole('button', { name: new RegExp('^' + tr('openCase')) }).click();
          await orderBox().locator('[data-c02-case]').waitFor();
          return orderBox().locator('[data-c02-case]');
        };
        let box = await openCase();
        await box.getByText(tr('remedyReview'), { exact: true }).click();
        await box.getByLabel(tr('privateNotes'), { exact: true }).fill('Synthetic private note two');
        const reviewed = post('/remedy-cases');
        await box.getByRole('button', { name: tr('remedySave'), exact: true }).click();
        assert.equal((await reviewed).status(), 200);
        box = await openCase();
        const escalated = post('/remedy-cases');
        await box.getByRole('button', { name: tr('escalate'), exact: true }).click();
        assert.equal((await escalated).status(), 200);
        box = await openCase();
        const resolved = post('/remedy-cases');
        await box.getByRole('button', { name: tr('resolve'), exact: true }).click();
        assert.equal((await resolved).status(), 200);
        box = await openCase();
        await box.getByText(tr('remedyHistory'), { exact: true }).click();
        const text = await box.innerText();
        assert.match(text, /Synthetic private note one/);
        assert.match(text, /Synthetic private note two/);
        assert.equal(await box.getByRole('heading', { name: new RegExp('^' + tr('remedyAuthored')) }).count(), 2);
        assert.equal(await box.getByRole('button', { name: tr('remedySave'), exact: true }).count(), 0, 'resolved cases have no review control');
        assert.equal(db.prepare('SELECT COUNT(*) FROM c02_remedy_revisions').pluck().get() >= 2, true);
        assert.ok(await fits(page), 'no sideways scroll');
        assert.equal(await page.locator('html').getAttribute('dir'), rtl ? 'rtl' : 'ltr');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  console.log(`PRG-05C-C02 V5 INDEPENDENT BROWSER CHECKS PASSED: ${results.length}`);
} finally { if (s) { db.close(); await s.stop(); } await browser.close(); }

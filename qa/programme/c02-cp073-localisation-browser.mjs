// CP073 positive acceptance. The setup and navigation follow the preserved CP072 browser fixture.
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

let n = 0;
// Synthetic, checksum-valid and distinct ABNs (weights 10,1,3,...,19; first digit minus one; sum divisible by 89).
function abn(i) {
  const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  for (let x = 70000000000 + i * 1000003; ; x++) {
    const d = String(x).split('').map(Number); d[0] -= 1;
    if (d.reduce((a, v, k) => a + v * w[k], 0) % 89 === 0) return String(x);
  }
}
async function fixture(locale, productQty = 3) {
  n += 1;
  const o = await seedOwner(s, { email: `c72-ui-${n}@c70.example.test`, business: `Synthetic Browser Supplies ${n}` });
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
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: Math.max(5, productQty + 2), unit_cost: 2 });
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Supply and install valves', customer_id: customer, lines: [
    { description: 'Brass valve', quantity: productQty, unit_price: 20, tax_code: 'GST' }, { description: 'Valve installation', quantity: 1, unit_price: 80, tax_code: 'GST' }] })).json.document.id;
  assert.equal((await call('POST', `/api/saas/finance/documents/${q}/approve`, { revision: 1 })).status, 200);
  assert.equal((await call('POST', `/api/saas/finance/documents/${q}/issue`, {})).status, 200);
  return { o, call, item, q, plan, customer };
}
async function open(o, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (dialog) => (dialog.type() === 'prompt' ? dialog.accept('Customer asked for a corrected invoice') : dialog.accept()));
  await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
  return { ctx, page, errors };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

const helpers = (page, lang) => {
  const tr = (k) => key(lang === 'ja' ? 'en' : lang, 'c02.operations.' + k);
  const button = (k) => page.getByRole('button', { name: tr(k), exact: true });
  const orderBox = () => page.locator('[data-c02-order]:not([data-c72-stale])');
  const post = (suffix) => page.waitForResponse((r) => r.url().includes(suffix) && r.request().method() === 'POST');
  const openQuote = async (title) => { await page.getByRole('row').filter({ hasText: title }).filter({ hasText: /QUO/ }).getByRole('button', { name: 'Open', exact: true }).click(); };
  const reopen = async () => {
    await page.evaluate(() => document.querySelectorAll('[data-c02-order]').forEach((e) => e.setAttribute('data-c72-stale', '')));
    await button('open').click();
    await orderBox().waitFor({ timeout: 15000 });
  };
  const line = (i) => orderBox().locator('fieldset').nth(i);
  return { tr, button, orderBox, post, openQuote, reopen, line };
};
const statusOf = (q) => db.prepare('SELECT o.id,o.state,o.revision,o.billing_job_id FROM c02_orders o WHERE o.quote_id=?').get(q);
const so = (f, body) => f.call('POST', `/api/saas/stock/items/${f.item}/operations`, body, { 'Idempotency-Key': randomUUID() });

try {
  // ------------------------------------------------------------------ Part 2: correction, fixed discount and customer history
  for (const [lang, width, rtl] of [['en',1280,false],['hi',768,false],['ur',390,true],['ar',390,true],['ja',1280,false]]) {
    await check(`${lang} ${width}px: durable commercial correction, explicit fixed-discount allocation, local issue`, async () => {
      await fresh();
      const f = await fixture(lang);
      const call = f.call;
      const quote = async (title, lines) => {
        const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: f.customer ?? db.prepare('SELECT customer_id FROM tenant_documents WHERE id=?').pluck().get(f.q), lines })).json.document.id;
        await call('POST', `/api/saas/finance/documents/${q}/approve`, { revision: 1 }); await call('POST', `/api/saas/finance/documents/${q}/issue`, {});
        return q;
      };
      const original = await quote('Discounted valves', [{ description: 'Brass valve', quantity: 4, unit_price: 20, discount: 8, tax_code: 'GST' }]);
      const { ctx, page, errors } = await open(f.o, width);
      const { tr, button, orderBox, post, openQuote, reopen, line } = helpers(page, lang);
      try {
        await page.reload({ waitUntil: 'networkidle' });
        await openQuote('Discounted valves');
        await page.getByLabel(tr('acceptance'), { exact: true }).fill('Customer accepted the issued quote in person.');
        const a = post('/accept'); await button('accept').click(); assert.equal((await a).status(), 200);
        const c = post('/commercial-operations'); await button('create').click(); assert.equal((await c).status(), 201);
        await reopen();
        await line(0).getByLabel(tr('type')).selectOption('product');
        await line(0).getByLabel(tr('activity')).selectOption({ label: 'Retail parts' });
        await line(0).getByLabel(tr('stock')).selectOption(f.item);
        const cf = post('/commercial-operations'); await button('confirm').click(); assert.equal((await cf).status(), 200);
        await reopen();
        await line(0).getByLabel(tr('quantity'), { exact: true }).fill('2');
        const dv = post('/commercial-operations'); await line(0).getByRole('button', { name: tr('deliver'), exact: true }).click(); assert.equal((await dv).status(), 200);
        await reopen();
        const cx = post('/commercial-operations'); await button('cancelRest').click(); assert.equal((await cx).status(), 200);
        // An independently quoted, accepted and confirmed replacement (API: quote issue, acceptance and confirmation).
        const replacement = await quote('Replacement valves', [{ description: 'Brass valve', quantity: 2, unit_price: 20, tax_code: 'GST' }]);
        assert.equal((await call('POST', `/api/saas/business-hub/quote/${replacement}/accept`, { revision: 1, evidence: 'Accepted replacement (synthetic).' })).status, 200);
        const rd = await call('POST', '/api/saas/pipeline/commercial-operations', { action: 'draft', quoteId: replacement, quoteRevision: 1 }, { 'Idempotency-Key': randomUUID() });
        const rl = db.prepare('SELECT id FROM fin_lines WHERE document_id=?').pluck().get(replacement);
        const acts = Object.fromEntries(f.plan.configuration.activities.map((x) => [x.label, x]));
        const rc = await call('POST', '/api/saas/pipeline/commercial-operations', { action: 'confirm', orderId: rd.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: rl, itemId: f.item, kind: 'product', attribution: { revision: f.plan.revision, activityId: acts['Retail parts'].key, packId: acts['Retail parts'].pack_key } }] }, { 'Idempotency-Key': randomUUID() });
        assert.equal(rc.status, 200, rc.text);
        // Correction through the original order panel.
        await reopen();
        await orderBox().getByLabel(tr('replacementOrder')).selectOption(rd.json.order_id);
        await orderBox().getByRole('button', { name: tr('reviewReplacement'), exact: true }).click();
        await orderBox().getByLabel(tr('replacementLine')).selectOption({ index: 1 });
        await orderBox().getByLabel(tr('correctedQuantity')).fill(lang==='ar' ? '٢٫٠' : lang==='hi' ? '२.०' : '2.0');
        await orderBox().getByLabel(tr('correctionReason')).fill('Customer re-ordered the cancelled valves');
        const linked = post('/commercial-operations'); await orderBox().getByRole('button', { name: tr('recordCorrection'), exact: true }).click();
        assert.equal((await linked).status(), 201);
        const origId = statusOf(original).id;
        assert.equal(db.prepare('SELECT replacement_order_id FROM c02_order_corrections WHERE original_order_id=?').pluck().get(origId), rd.json.order_id);
        await reopen();
        assert.match(await orderBox().innerText(), new RegExp(tr('correctionRecorded')));
        // Explicit fixed-discount allocation: half of the $8 discount for 2 of 4 delivered (owner decision, not proration).
        await orderBox().getByText(tr('reviewFixedDiscounts'), { exact: true }).click();
        const panel = orderBox().locator('details').filter({ hasText: tr('reviewFixedDiscounts') });
        assert.match(await panel.innerText(), /20.00 AUD/);
        const inputs = panel.locator('input');
        await inputs.nth(0).fill(lang==='ur' ? '۴٫۰۰' : '4.00');
        await inputs.nth(1).fill(lang==='ar' ? '٣٩٫٦٠' : '39.60');
        await inputs.nth(2).fill('Half of the discount for the delivered half');
        const drafted = post('/draft-invoice'); await panel.getByRole('button', { name: tr('confirmAllocation'), exact: true }).click();
        const dr = await drafted; assert.equal(dr.status(), 201, await dr.text());
        const inv = db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(origId);
        assert.deepEqual(db.prepare('SELECT quantity,discount_cents,ex_cents,gst_cents FROM fin_lines WHERE document_id=?').all(inv), [{ quantity: 2, discount_cents: 400, ex_cents: 3600, gst_cents: 360 }]);
        const ap = post('/approve'); await page.getByRole('button', { name: tr('approveInvoice') ?? 'Approve invoice', exact: true }).click(); assert.equal((await ap).status(), 200);
        const withdraw=page.getByText(tr('withdrawApproval'),{exact:true});
        await withdraw.click();
        assert.equal(await page.getByRole('button',{name:tr('abandonDraft'),exact:true}).count(),0);
        await page.getByLabel(tr('withdrawReason'),{exact:true}).fill('Review this unissued invoice');
        const withdrawn=post('/cancel');
        await page.getByRole('button',{name:tr('confirmWithdrawal'),exact:true}).click();
        assert.equal((await withdrawn).status(),200);
        await page.getByRole('button',{name:tr('abandonDraft'),exact:true}).waitFor();
        assert.equal(await withdraw.count(),0);
        assert.equal(db.prepare('SELECT invoice_revision FROM c02_invoice_links WHERE invoice_id=?').pluck().get(inv),2);
        const again=post('/approve');
        await page.getByRole('button',{name:tr('approveInvoice'),exact:true}).click();
        assert.equal((await again).status(),200);
        const is = post('/issue'); await page.getByRole('button', { name: tr('issueInvoice') ?? 'Issue invoice', exact: true }).click(); assert.equal((await is).status(), 200);
        assert.ok(await fits(page));
        assert.equal(await page.locator('html').getAttribute('dir'), rtl ? 'rtl' : 'ltr');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }

} finally {
  await browser.close();
  if (s) { db.close(); await s.stop(); }
}

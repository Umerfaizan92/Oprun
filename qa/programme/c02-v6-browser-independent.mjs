// Claude independent PRG-05C-C02 version 6 browser acceptance (Checkpoint 072). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. No accepted quote is seeded. API calls are used only for
// quote issue, pipeline booking and completion, stock counts, the independently accepted replacement order and a
// legacy service job. Part 1: full owner workflow in en 1280, hi 768, ur 390, ar 390/1280 and ja (fallback) 1280.
// Part 2: correction, fixed discount and customer history in en, ar and hi. Part 3: command key cases A-I.
// Part 4: decimal stock enrolment in four languages.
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
const part = (n) => !process.env.C72_PARTS || process.env.C72_PARTS.split(',').includes(String(n));
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };

// Every C02 operations key used by the screen has a non-empty translation in hi, ur and ar.
const used = [...fs.readFileSync(path.join(ROOT, 'saas/workspace-finance-platform.js'), 'utf8').matchAll(/tr\('([A-Za-z.]+)'/g)].map((m) => m[1]);
const keys = [...new Set(used)].filter((k) => !k.startsWith('state.'));
if (part(0)) await check('translations: every commercial and remedy control has hi, ur and ar text', async () => {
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

// Untranslated control text introduced by version 6 (finding E14): recorded, not asserted as acceptable.
const untranslated = ['Replacement order', 'Review replacement', 'Record correction', 'Review fixed discounts', 'Confirm allocation and create draft', 'Abandon draft', 'Corrected quantity in atoms'];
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
  // ------------------------------------------------------------------ Part 1: full owner workflow in each language and width
  if (part(1)) for (const [lang, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true], ['ar', 1280, true], ['ja', 1280, false]].filter(([l]) => !process.env.C72_LANGS || process.env.C72_LANGS.split(',').includes(l))) {
    await check(`${lang} ${width}px: issued-quote acceptance, hybrid confirmation, booking selector, partial delivery, same-session re-reservation after recount, same-session service evidence after completion, remainder cancellation, consolidated draft abandonment, replacement draft, approval, issue and remedy history`, async () => {
      await fresh();
      const f = await fixture(lang);
      const { ctx, page, errors } = await open(f.o, width);
      const { tr, button, orderBox, post, openQuote, reopen, line } = helpers(page, lang);
      const status = () => statusOf(f.q);
      try {
        await openQuote('Supply and install valves');
        await page.getByLabel(tr('acceptance'), { exact: true }).fill('Customer accepted by phone after reviewing the issued quote.');
        const accepted = post('/accept'); await button('accept').click(); assert.equal((await accepted).status(), 200);
        const created = post('/commercial-operations'); await button('create').click(); assert.equal((await created).status(), 201);
        await reopen();
        await line(0).getByLabel(tr('type')).selectOption('product');
        await line(0).getByLabel(tr('activity')).selectOption({ label: 'Retail parts' });
        await line(0).getByLabel(tr('stock')).selectOption(f.item);
        await line(1).getByLabel(tr('type')).selectOption('service');
        await line(1).getByLabel(tr('activity')).selectOption({ label: 'Installation' });
        const confirmed = post('/commercial-operations'); await button('confirm').click(); assert.equal((await confirmed).status(), 200);
        assert.equal(status().state, 'reserved');
        // The booking selector (E10) lists the pipeline booking for this quotation; selection, not typing.
        const booking = await f.call('POST', `/api/saas/pipeline/quotes/${f.q}/book`, { start_at: new Date(Date.now() + 2 * 86400000).toISOString(), revision: 1 });
        assert.equal(booking.status, 201, booking.text);
        await reopen();
        const selector = orderBox().getByLabel(tr('booking'), { exact: true });
        assert.equal(await selector.evaluate((e) => e.tagName), 'SELECT');
        assert.deepEqual(await selector.locator('option').evaluateAll((o) => o.map((x) => x.value)), [booking.json.id]);
        const bound = post('/commercial-operations'); await button('bind').click(); assert.equal((await bound).status(), 200);
        await reopen();
        await line(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
        const delivered = post('/commercial-operations'); await line(0).getByRole('button', { name: tr('deliver'), exact: true }).click();
        assert.equal((await delivered).status(), 200);
        // B3: reservation refused during a discrepancy, then retried in the same page session after a legitimate recount.
        const lineId = db.prepare("SELECT id FROM c02_lines WHERE order_id=? AND kind='product'").pluck().get(status().id);
        assert.equal((await so(f, { action: 'release', lineId, expectedRevision: status().revision, quantity: '1' })).status, 200);
        assert.equal((await so(f, { action: 'observe', quantity: '0' })).status, 200);
        const keys = [];
        page.on('request', (r) => { if (r.url().includes('/commercial-operations') && r.method() === 'POST') keys.push(r.headers()['idempotency-key']); });
        await reopen();
        await line(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
        const blocked = post('/commercial-operations'); await line(0).getByRole('button', { name: tr('reserve'), exact: true }).click();
        const b = await blocked; assert.equal(b.status(), 409); assert.match(await b.text(), /C02_STOCK_RECONCILIATION_REQUIRED/);
        assert.equal((await so(f, { action: 'recount', quantity: '4' })).status, 200);
        await reopen();
        await line(0).getByLabel(tr('quantity'), { exact: true }).fill('1');
        const rr = post('/commercial-operations'); await line(0).getByRole('button', { name: tr('reserve'), exact: true }).click();
        assert.equal((await rr).status(), 200, 'same-session retry after recount, no reload');
        assert.equal(new Set(keys).size, keys.length, 'a new key after the definitive refusal');
        // B3: service evidence refused before completion, accepted in the same session after real completion.
        await reopen();
        const early = post('/commercial-operations'); await button('serviceDone').click(); assert.equal((await early).status(), 409);
        assert.equal((await f.call('POST', `/api/saas/pipeline/jobs/${booking.json.work_order_id}/complete`, {})).status, 200);
        await reopen();
        const done = post('/commercial-operations'); await button('serviceDone').click(); assert.equal((await done).status(), 200, 'same-session retry after completion, no reload');
        // Cancellation, a consolidated draft, its abandonment, a replacement draft, approval and local issue.
        await reopen();
        const cancelled = post('/commercial-operations'); await button('cancelRest').click(); assert.equal((await cancelled).status(), 200);
        assert.equal(status().state, 'partially_fulfilled_remainder_cancelled');
        await reopen();
        const drafted = post('/draft-invoice'); await button('draftInvoice').click(); assert.equal((await drafted).status(), 201);
        const firstInvoice = db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(status().id);
        const abandoned = post('/cancel'); await page.getByRole('button', { name: 'Abandon draft', exact: true }).click(); assert.equal((await abandoned).status(), 200);
        assert.deepEqual(db.prepare('SELECT status,reason FROM tenant_documents WHERE id=?').get(firstInvoice), { status: 'cancelled', reason: 'Customer asked for a corrected invoice' });
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openQuote('Supply and install valves');
        await reopen();
        const redrafted = post('/draft-invoice'); await button('draftInvoice').click(); assert.equal((await redrafted).status(), 201);
        const inv = db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(status().id);
        assert.notEqual(inv, firstInvoice);
        assert.deepEqual(db.prepare('SELECT description,quantity FROM fin_lines WHERE document_id=? ORDER BY position').all(inv), [{ description: 'Brass valve', quantity: 1 }, { description: 'Valve installation', quantity: 1 }]);
        const approved = post('/approve'); await page.getByRole('button', { name: tr('approveInvoice') ?? 'Approve invoice', exact: true }).click(); assert.equal((await approved).status(), 200);
        const issued = post('/issue'); await page.getByRole('button', { name: tr('issueInvoice') ?? 'Issue invoice', exact: true }).click(); assert.equal((await issued).status(), 200);
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv), 'issued');
        // Remedy: create, review, escalate, resolve; history with readable actor names (E11).
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openQuote('Supply and install valves');
        await reopen();
        await orderBox().getByText(tr('remedy'), { exact: true }).click();
        await orderBox().getByLabel(tr('defect'), { exact: true }).fill('Synthetic leaking valve');
        await orderBox().getByLabel(tr('outcome'), { exact: true }).fill('Replace the valve');
        await orderBox().getByLabel(tr('privateNotes'), { exact: true }).fill('Synthetic private note one');
        const createdCase = post('/remedy-cases'); await button('createCase').click(); assert.equal((await createdCase).status(), 201);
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
        const reviewed = post('/remedy-cases'); await box.getByRole('button', { name: tr('remedySave'), exact: true }).click(); assert.equal((await reviewed).status(), 200);
        box = await openCase();
        const escalated = post('/remedy-cases'); await box.getByRole('button', { name: tr('escalate'), exact: true }).click(); assert.equal((await escalated).status(), 200);
        box = await openCase();
        const resolved = post('/remedy-cases'); await box.getByRole('button', { name: tr('resolve'), exact: true }).click(); assert.equal((await resolved).status(), 200);
        box = await openCase();
        await box.getByText(tr('remedyHistory'), { exact: true }).click();
        const text = await box.innerText();
        assert.match(text, /Synthetic private note one/); assert.match(text, /Synthetic private note two/);
        const ownerName = db.prepare('SELECT full_name FROM users WHERE id=?').pluck().get(f.o.uid);
        assert.ok(ownerName && text.includes(ownerName), 'readable actor name');
        assert.ok(!text.includes(f.o.uid), 'no raw identifier when the name is available');
        assert.ok(await fits(page), 'no sideways scroll');
        assert.equal(await page.locator('html').getAttribute('dir'), rtl ? 'rtl' : 'ltr');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }

  // ------------------------------------------------------------------ Part 2: correction, fixed discount and customer history
  if (part(2)) for (const [lang, width, rtl] of [['en', 1280, false], ['ar', 390, true], ['hi', 768, false]].filter(([l]) => !process.env.C72_LANGS || process.env.C72_LANGS.split(',').includes(l))) {
    await check(`${lang} ${width}px: durable commercial correction, explicit fixed-discount allocation, local issue and product/service customer history`, async () => {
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
        await orderBox().getByLabel('Replacement order').selectOption(rd.json.order_id);
        await orderBox().getByRole('button', { name: 'Review replacement', exact: true }).click();
        await orderBox().getByLabel('Replacement line').selectOption({ index: 1 });
        await orderBox().getByLabel('Corrected quantity in atoms').fill('2000000');
        await orderBox().getByLabel('Correction reason').fill('Customer re-ordered the cancelled valves');
        const linked = post('/commercial-operations'); await orderBox().getByRole('button', { name: 'Record correction', exact: true }).click();
        assert.equal((await linked).status(), 201);
        const origId = statusOf(original).id;
        assert.equal(db.prepare('SELECT replacement_order_id FROM c02_order_corrections WHERE original_order_id=?').pluck().get(origId), rd.json.order_id);
        await reopen();
        assert.match(await orderBox().innerText(), /Recorded correction/);
        // Explicit fixed-discount allocation: half of the $8 discount for 2 of 4 delivered (owner decision, not proration).
        await orderBox().getByText('Review fixed discounts', { exact: true }).click();
        const panel = orderBox().locator('details').filter({ hasText: 'Review fixed discounts' });
        const inputs = panel.locator('input');
        await inputs.nth(0).fill('400');
        await inputs.nth(1).fill('3960');
        await inputs.nth(2).fill('Half of the discount for the delivered half');
        const drafted = post('/draft-invoice'); await panel.getByRole('button', { name: 'Confirm allocation and create draft', exact: true }).click();
        const dr = await drafted; assert.equal(dr.status(), 201, await dr.text());
        const inv = db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(origId);
        assert.deepEqual(db.prepare('SELECT quantity,discount_cents,ex_cents,gst_cents FROM fin_lines WHERE document_id=?').all(inv), [{ quantity: 2, discount_cents: 400, ex_cents: 3600, gst_cents: 360 }]);
        const ap = post('/approve'); await page.getByRole('button', { name: tr('approveInvoice') ?? 'Approve invoice', exact: true }).click(); assert.equal((await ap).status(), 200);
        const is = post('/issue'); await page.getByRole('button', { name: tr('issueInvoice') ?? 'Issue invoice', exact: true }).click(); assert.equal((await is).status(), 200);
        // Customer history (E8): the product order is labelled and has no photo controls; a service job keeps them.
        const svc = await call('POST', '/api/saas/work-orders', { title: 'Valve inspection', start_at: new Date(Date.now() - 86400000).toISOString(), required_workers: 1, required_level: 1, customer_id: db.prepare('SELECT customer_id FROM tenant_documents WHERE id=?').pluck().get(original) });
        assert.ok(svc.status < 300, svc.text);
        await page.goto(s.base + '/saas/workspace.html#customers/directory', { waitUntil: 'networkidle' });
        await page.locator('.cust-row').filter({ hasText: 'Browser Buyer' }).first().click();
        const detail = page.locator('#cust-detail');
        await detail.getByText('Commercial history').waitFor();
        const prodCard = detail.locator('article.row-card').filter({ hasText: 'Discounted valves' });
        await prodCard.getByText('Product order').waitFor();
        assert.equal(await prodCard.getByRole('button', { name: 'Open photos' }).count(), 0);
        assert.equal(await detail.locator('article.row-card').filter({ hasText: 'Valve inspection' }).getByRole('button', { name: 'Open photos' }).count(), 1);
        assert.ok(await fits(page));
        assert.equal(await page.locator('html').getAttribute('dir'), rtl ? 'rtl' : 'ltr');
        assert.deepEqual(errors, []);
        if (lang !== 'en') console.log(`NOTE ${lang}: untranslated v6 controls shown: ${untranslated.filter((x) => x).join(', ')}`);
      } finally { await ctx.close(); }
    });
  }

  // ------------------------------------------------------------------ Part 3: command key handling A-I
  if (part(3)) await check('B3 key handling: in-flight and repeated clicks share one request; success and definitive refusal retire the key; network failure, lost response, ambiguous error and unverifiable response keep it for a deliberate retry that the server replays once; a changed payload after an ambiguous outcome cannot duplicate; refused mutations are never retried automatically', async () => {
    await fresh();
    const f = await fixture('en', 10);
    const { ctx, page, errors } = await open(f.o, 1280);
    const { tr, button, post, openQuote, reopen, line } = helpers(page, 'en');
    const sent = [];
    page.on('request', (r) => { if (r.url().includes('/commercial-operations') && r.method() === 'POST') sent.push(r.headers()['idempotency-key']); });
    const delivered = () => db.prepare("SELECT COALESCE(SUM(f.qty_atoms),0) FROM c02_fulfilments f JOIN c02_lines l ON l.id=f.line_id WHERE l.order_id=? AND l.kind='product'").pluck().get(statusOf(f.q).id) / 1000000;
    const settle = () => page.waitForTimeout(700);
    try {
      await openQuote('Supply and install valves');
      await page.getByLabel(tr('acceptance'), { exact: true }).fill('Customer accepted the issued quote.');
      const a = post('/accept'); await button('accept').click(); await a;
      const c = post('/commercial-operations'); await button('create').click(); await c;
      await reopen();
      await line(0).getByLabel(tr('type')).selectOption('product'); await line(0).getByLabel(tr('activity')).selectOption({ label: 'Retail parts' }); await line(0).getByLabel(tr('stock')).selectOption(f.item);
      await line(1).getByLabel(tr('type')).selectOption('service'); await line(1).getByLabel(tr('activity')).selectOption({ label: 'Installation' });
      const cf = post('/commercial-operations'); await button('confirm').click(); assert.equal((await cf).status(), 200);
      const bk = await f.call('POST', `/api/saas/pipeline/quotes/${f.q}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
      await reopen(); const bd = post('/commercial-operations'); await button('bind').click(); assert.equal((await bd).status(), 200);
      const deliverButton = async (qty) => { await reopen(); await line(0).getByLabel(tr('quantity'), { exact: true }).fill(qty); return line(0).getByRole('button', { name: tr('deliver'), exact: true }); };
      // A and H.
      let release; const gate = new Promise((r) => { release = r; });
      await page.route('**/commercial-operations', async (route) => { await gate; await route.continue(); }, { times: 1 });
      let btn = await deliverButton('1');
      let n0 = sent.length;
      const firstResponse = post('/commercial-operations');
      await btn.click();
      await btn.evaluate((e) => { e.disabled = false; e.click(); e.click(); });
      await page.waitForTimeout(400);
      release(); assert.equal((await firstResponse).status(), 200); await settle();
      assert.equal(sent.length - n0, 1, 'A/H: one request for an in-flight command and repeated clicks');
      assert.equal(delivered(), 1);
      // B.
      const kA = sent.at(-1);
      btn = await deliverButton('1'); let r = post('/commercial-operations'); await btn.click(); assert.equal((await r).status(), 200);
      assert.notEqual(sent.at(-1), kA, 'B: success retires the key'); assert.equal(delivered(), 2);
      // D.
      await page.route('**/commercial-operations', (route) => route.abort('failed'), { times: 1 });
      btn = await deliverButton('1'); n0 = sent.length; await btn.click(); await settle();
      const kD = sent.at(-1); assert.equal(delivered(), 2, 'D: nothing reached the server');
      r = post('/commercial-operations'); await btn.click(); assert.equal((await r).status(), 200);
      assert.equal(sent.at(-1), kD, 'D: the deliberate retry keeps the key'); assert.equal(delivered(), 3);
      // E.
      await page.route('**/commercial-operations', async (route) => { await route.fetch(); await route.abort('failed'); }, { times: 1 });
      btn = await deliverButton('1'); await btn.click(); await settle();
      const kE = sent.at(-1); assert.equal(delivered(), 4, 'E: committed');
      r = post('/commercial-operations'); await btn.click(); assert.equal((await r).status(), 200);
      assert.equal(sent.at(-1), kE); assert.equal(delivered(), 4, 'E: replayed, not repeated');
      // F.
      await page.route('**/commercial-operations', (route) => route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad gateway' }), { times: 1 });
      btn = await deliverButton('1'); await btn.click(); await settle();
      const kF = sent.at(-1); assert.equal(delivered(), 4);
      r = post('/commercial-operations'); await btn.click(); assert.equal((await r).status(), 200);
      assert.equal(sent.at(-1), kF, 'F: ambiguous error keeps the key'); assert.equal(delivered(), 5);
      // G.
      await page.route('**/commercial-operations', async (route) => { await route.fetch(); await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>ok</p>' }); }, { times: 1 });
      btn = await deliverButton('1'); await btn.click(); await settle();
      const kG = sent.at(-1); assert.equal(delivered(), 6, 'G: committed');
      assert.match(await page.locator('body').innerText(), /could not be verified/i);
      r = post('/commercial-operations'); await btn.click(); assert.equal((await r).status(), 200);
      assert.equal(sent.at(-1), kG); assert.equal(delivered(), 6, 'G: replayed once');
      // I: lost response, then a changed payload in the same (stale) panel: new key, stale revision, no duplicate.
      await page.route('**/commercial-operations', async (route) => { await route.fetch(); await route.abort('failed'); }, { times: 1 });
      btn = await deliverButton('1'); await btn.click(); await settle();
      const kI = sent.at(-1); assert.equal(delivered(), 7);
      await line(0).getByLabel(tr('quantity'), { exact: true }).fill('2');
      r = post('/commercial-operations'); await btn.click(); const changed = await r;
      assert.notEqual(sent.at(-1), kI, 'I: a changed payload gets a new key');
      assert.equal(changed.status(), 409); assert.match(await changed.text(), /C02_ORDER_CHANGED/);
      assert.equal(delivered(), 7, 'I: no duplicate delivery');
      // C and no automatic retry: a definitive refusal sends exactly one request and retires the key.
      await reopen(); n0 = sent.length;
      r = post('/commercial-operations'); await button('serviceDone').click(); assert.equal((await r).status(), 409); await settle();
      assert.equal(sent.length - n0, 1, 'no automatic retry of a refused mutation');
      const kC = sent.at(-1);
      assert.equal((await f.call('POST', `/api/saas/pipeline/jobs/${bk.json.work_order_id}/complete`, {})).status, 200);
      r = post('/commercial-operations'); await button('serviceDone').click(); assert.equal((await r).status(), 200);
      assert.notEqual(sent.at(-1), kC, 'C: a new key after a definitive refusal');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  // ------------------------------------------------------------------ Part 4: decimal stock enrolment (E7) and the Stock dialog key
  if (part(4)) for (const [lang, width] of [['en', 1280], ['hi', 768], ['ur', 390], ['ar', 390]].filter(([l]) => !process.env.C72_LANGS || process.env.C72_LANGS.split(',').includes(l))) {
    await check(`${lang} ${width}px: decimal stock enrolment stores exact atoms, refuses invalid precision, bounds, comma input and historic residue`, async () => {
      await fresh();
      const f = await fixture(lang);
      const call = f.call;
      const t = (k) => key(lang, 'stock.' + k) ?? key('en', 'stock.' + k);
      const mk = async (name, qty) => { const id = (await call('POST', '/api/saas/stock/items', { name, unit: 'kg', cost: 1 })).json.id; await call('POST', `/api/saas/stock/items/${id}/move`, { kind: 'in', qty, unit_cost: 1 }); return id; };
      const exact = await mk('Copper pipe exact', 5.25), residue = await mk('Copper pipe residue', 5.3);
      const { ctx, page, errors } = await open(f.o, width);
      try {
        const enrol = async (name, value) => {
          await page.goto(s.base + '/saas/workspace.html#customers/stock', { waitUntil: 'networkidle' }).catch(() => {});
          const card = page.locator('article.row-card').filter({ hasText: name });
          await card.waitFor({ timeout: 15000 });
          await card.getByRole('button').last().click();
          const dialog = page.locator('dialog[open], dialog').filter({ hasText: name }).last();
          await dialog.locator('input[name="increment"]').fill(value);
          const resp = page.waitForResponse((r) => r.url().includes('/operations') && r.request().method() === 'POST', { timeout: 4000 }).catch(() => null);
          await dialog.locator('button[type="submit"]').click();
          return { response: await resp, dialog };
        };
        for (const bad of ['0.1234567', '1.5', '0,25', '0']) {
          const { response, dialog } = await enrol('Copper pipe exact', bad);
          assert.equal(response, null, `client refuses ${bad}`);
          await dialog.evaluate((d) => d.close?.());
        }
        const ok = await enrol('Copper pipe exact', '0.25');
        assert.equal(ok.response?.status(), 201);
        assert.equal(db.prepare('SELECT quantum_atoms FROM c02_stock_profiles WHERE item_id=?').pluck().get(exact), 250000, 'exact integer atoms');
        const res = await enrol('Copper pipe residue', '0.25');
        assert.equal(res.response?.status(), 409, 'historic residue (5.3 on a 0.25 grid) refused');
        assert.equal(db.prepare('SELECT COUNT(*) FROM c02_stock_profiles WHERE item_id=?').pluck().get(residue), 0);
        assert.ok(await fits(page));
        assert.deepEqual(errors, []);
        void t;
      } finally { await ctx.close(); }
    });
  }
  console.log(`PRG-05C-C02 V6 INDEPENDENT BROWSER CHECKS PASSED: ${results.length}`);
} finally { if (s) { db.close(); await s.stop(); } await browser.close(); }

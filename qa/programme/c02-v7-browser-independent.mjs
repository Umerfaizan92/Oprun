// Claude independent PRG-05C-C02 version 7 browser acceptance (Checkpoint 075). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. OPRUN_C02_V6_TREE: checkout of 121979b (the pinned
// historical executable for the E15 reproduction).
// API calls set up quotation issue, acceptance, order confirmation, delivery, remainder cancellation, the independent
// replacement order and the reversible GST registration change that makes an approved invoice unissuable. Everything
// the owner decides (fixed-discount allocation, approval, issue, correction, withdrawal, abandonment) uses the screen.
// Part 0: translations. Part 1: recovery workflow in en 1280, hi 768, ur 390, ar 390, ar 1280 and ja 1280 (fallback).
// Part 2: withdrawal command keys (network failure, lost response, unverifiable body, definitive refusal then fix).
// Part 3: E15 Stock dialog on the pinned v6 executable and on version 7, enrolled and legacy unenrolled stock.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { installC02Schema } from '../../src/c02-schema.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const source = (lang) => fs.readFileSync(path.join(ROOT, 'saas', ['en', 'ja'].includes(lang) ? 'locale-core.js' : `locale/${lang}.js`), 'utf8');
const key = (lang, k) => { const m = source(lang).match(new RegExp(`"${k.replace(/\./g, '\\.')}":\\s*"([^"]*)"`)); return m?.[1]; };
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let s, db;
async function fresh(server = startServer, installer = installC02Schema) {
  if (s) { db.close(); await s.stop(); }
  s = await server({});
  db = new Database(s.dbPath); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  installer(db);
}
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const part = (n) => !process.env.C75_PARTS || process.env.C75_PARTS.split(',').includes(String(n));
const langOk = (l) => !process.env.C75_LANGS || process.env.C75_LANGS.split(',').includes(l);
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };

// Every version 7 operations key used by the Finance screen has distinct hi, ur and ar text.
const used = [...new Set([...fs.readFileSync(path.join(ROOT, 'saas/workspace-finance-platform.js'), 'utf8').matchAll(/ct\('([A-Za-z]+)'/g)].map((m) => m[1]))];
if (part(0)) await check(`translations: ${used.length} Finance operation keys (withdrawal, abandonment, correction and discount controls and refusals) have hi, ur and ar text`, async () => {
  for (const lang of ['hi', 'ur', 'ar']) for (const k of used) {
    const en = key('en', 'c02.operations.' + k), other = key(lang, 'c02.operations.' + k);
    assert.ok(en, 'en c02.operations.' + k);
    assert.ok(other && other !== en, `${lang} c02.operations.${k}`);
  }
});

let n = 0;
function abn(i) {
  const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  for (let x = 71000000000 + i * 1000003; ; x++) {
    const d = String(x).split('').map(Number); d[0] -= 1;
    if (d.reduce((a, v, k) => a + v * w[k], 0) % 89 === 0) return String(x);
  }
}
const OPS = '/api/saas/pipeline/commercial-operations';
async function fixture(locale) {
  n += 1;
  const o = await seedOwner(s, { email: `c75-ui-${n}@c75.example.test`, business: `Synthetic Browser Supplies ${n}` });
  const call = (m, u, body, h = {}) => s.call(m, u, { cookie: o.cookie, body, headers: h });
  const cmd = (body) => call('POST', OPS, body, { 'Idempotency-Key': randomUUID() });
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(abn(n), o.org); // synthetic checksum-valid ABN
  assert.ok((await call('PUT', '/api/saas/preferences/language', { locale })).status < 300);
  const gst = (on) => call('PUT', '/api/saas/finance/settings', { gst_registered: on, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  assert.equal((await gst(true)).status, 200);
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  const act = plan.configuration.activities.find((x) => x.label === 'Retail parts');
  const customer = (await call('POST', '/api/saas/customers', { name: 'Browser Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 20, unit_cost: 2 });
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  // An accepted, confirmed order (API).
  async function order(title, lines) {
    const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines })).json.document;
    assert.equal((await call('POST', `/api/saas/finance/documents/${q.id}/approve`, { revision: 1 })).status, 200);
    const issued = await call('POST', `/api/saas/finance/documents/${q.id}/issue`, {}); assert.equal(issued.status, 200);
    assert.equal((await call('POST', `/api/saas/business-hub/quote/${q.id}/accept`, { revision: 1, evidence: 'Accepted after review (synthetic).' })).status, 200);
    const dr = await cmd({ action: 'draft', quoteId: q.id, quoteRevision: 1 }); assert.equal(dr.status, 201, dr.text);
    const line = issued.json.document.lines[0].id;
    const cf = await cmd({ action: 'confirm', orderId: dr.json.order_id, expectedRevision: dr.json.revision, quoteRevision: 1, bindings: [{ lineId: line, itemId: item, kind: 'product', attribution: { revision: plan.revision, activityId: act.key, packId: act.pack_key } }] });
    assert.equal(cf.status, 200, cf.text);
    return { quote: q.id, orderId: dr.json.order_id, line, revision: cf.json.revision, job: cf.json.work_order_id };
  }
  return { o, call, cmd, gst, item, customer, order };
}
async function open(o, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  let loads = 0; page.on('load', () => { loads += 1; });
  page.on('dialog', (dialog) => (dialog.type() === 'prompt' ? dialog.accept('Abandon the withdrawn draft') : dialog.accept()));
  await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
  return { ctx, page, errors, loads: () => loads };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const helpers = (page, lang) => {
  const tr = (k) => key(lang === 'ja' ? 'en' : lang, 'c02.operations.' + k);
  const button = (k) => page.getByRole('button', { name: tr(k), exact: true });
  const orderBox = () => page.locator('[data-c02-order]:not([data-c75-stale])');
  const post = (suffix) => page.waitForResponse((r) => r.url().includes(suffix) && r.request().method() === 'POST');
  const openRow = async (title, kind) => { await page.getByRole('row').filter({ hasText: title }).filter({ hasText: kind }).first().getByRole('button', { name: 'Open', exact: true }).click(); };
  const reopen = async () => {
    await page.evaluate(() => document.querySelectorAll('[data-c02-order]').forEach((e) => e.setAttribute('data-c75-stale', '')));
    await button('open').click();
    await orderBox().waitFor({ timeout: 15000 });
  };
  const shown = (text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 });
  return { tr, button, orderBox, post, openRow, reopen, shown };
};
// Localised digits for the language under test.
const digits = { en: (x) => x, ja: (x) => x, ar: (x) => x.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]).replace('.', '٫'), ur: (x) => x.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫'), hi: (x) => x.replace(/\d/g, (d) => '०१२३४५६७८९'[d]) };
const raw = /\batoms?\b|minor units|millionths/i;

try {
  // ------------------------------------------------------------------ Part 1: recovery workflow
  if (part(1)) for (const [lang, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true], ['ar', 1280, true], ['ja', 1280, false]].filter(([l]) => langOk(l))) {
    await check(`${lang} ${width}px: localised fixed-discount draft, approval, correction refused while unissued, issue blocked, reason-required withdrawal, same-session abandonment, localised correction, redraft, approval and local issue without reload`, async () => {
      await fresh();
      const f = await fixture(lang);
      const L = digits[lang];
      const O = await f.order('Discounted valves', [{ description: 'Brass valve', quantity: 4, unit_price: 20, discount: 8, tax_code: 'GST' }]);
      const dv = await f.cmd({ action: 'fulfil_product', lineId: O.line, expectedRevision: O.revision, quantity: '2' }); assert.equal(dv.status, 200, dv.text);
      const cx = await f.cmd({ action: 'cancel_remainder', orderId: O.orderId, expectedRevision: dv.json.revision }); assert.equal(cx.status, 200, cx.text);
      const R = await f.order('Replacement valves', [{ description: 'Brass valve', quantity: 2, unit_price: 20, tax_code: 'GST' }]);
      const { ctx, page, errors, loads } = await open(f.o, width);
      const { tr, button, orderBox, post, openRow, reopen, shown } = helpers(page, lang);
      const linkedInvoice = () => db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(O.orderId);
      try {
        const loads0 = loads();
        await openRow('Discounted valves', /QUO/);
        await reopen();
        // Fixed-discount allocation in local digits; grouping and a comma decimal are refused before any request.
        await orderBox().getByText(tr('reviewFixedDiscounts'), { exact: true }).click();
        const panel = orderBox().locator('details').filter({ hasText: tr('reviewFixedDiscounts') });
        const panelText = await panel.innerText();
        assert.doesNotMatch(panelText, raw, 'no raw internal units');
        assert.match(panelText, /20\.00 AUD/);
        const inputs = panel.locator('input');
        let requests = 0; const count = (r) => { if (r.url().includes('/draft-invoice')) requests += 1; }; page.on('request', count);
        await inputs.nth(0).fill(L('4')); await inputs.nth(1).fill('39,60'); await inputs.nth(2).fill('Half of the discount for the delivered half');
        await panel.getByRole('button', { name: tr('confirmAllocation'), exact: true }).click();
        await shown(tr('invalidAllocation'));
        await inputs.nth(1).fill(L('1,039.60'));
        await panel.getByRole('button', { name: tr('confirmAllocation'), exact: true }).click();
        assert.equal(requests, 0, 'refused in the browser');
        page.off('request', count);
        await inputs.nth(1).fill(L('39.60'));
        const drafted = post('/draft-invoice'); await panel.getByRole('button', { name: tr('confirmAllocation'), exact: true }).click();
        const dr = await drafted; assert.equal(dr.status(), 201, await dr.text());
        const inv = linkedInvoice();
        assert.deepEqual(db.prepare('SELECT quantity,discount_cents,ex_cents,gst_cents FROM fin_lines WHERE document_id=?').all(inv), [{ quantity: 2, discount_cents: 400, ex_cents: 3600, gst_cents: 360 }]);
        const ap = post('/approve'); await button('approveInvoice').click(); assert.equal((await ap).status(), 200);
        // The B4 guard as the owner sees it: correction refused with actionable guidance.
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openRow('Discounted valves', /QUO/);
        await reopen();
        await orderBox().getByLabel(tr('replacementOrder')).selectOption(R.orderId);
        await orderBox().getByRole('button', { name: tr('reviewReplacement'), exact: true }).click();
        await orderBox().getByLabel(tr('replacementLine')).selectOption({ index: 1 });
        const qty = orderBox().getByLabel(new RegExp('^' + esc(tr('correctedQuantity'))));
        await qty.fill(L('2'));
        await orderBox().getByLabel(tr('correctionReason')).fill('Customer re-ordered the cancelled valves');
        const refused = post(OPS); await orderBox().getByRole('button', { name: tr('recordCorrection'), exact: true }).click();
        const rf = await refused; assert.equal(rf.status(), 409); assert.match(await rf.text(), /C02_CORRECTION_UNISSUED_INVOICE/);
        await shown(tr('unissuedCorrection'));
        // A reversible change makes the approved invoice unissuable; the owner withdraws approval on the screen.
        assert.equal((await f.gst(false)).status, 200);
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openRow('Discounted valves', /INV|Approved|معتمد|स्वीकृत/);
        const blocked = post('/issue'); await button('issueInvoice').click(); assert.equal((await blocked).status(), 409);
        await page.getByText(tr('withdrawApproval'), { exact: true }).click();
        await shown(tr('withdrawDescription'));
        const reason = page.getByLabel(tr('withdrawReason'), { exact: true });
        assert.equal(await reason.evaluate((e) => e.tagName + ':' + e.required), 'TEXTAREA:true');
        await reason.fill('  ');
        let withdrawPosts = 0; const wc = (r) => { if (r.url().endsWith('/cancel') && r.method() === 'POST') withdrawPosts += 1; }; page.on('request', wc);
        await page.getByRole('button', { name: tr('confirmWithdrawal'), exact: true }).click();
        await page.waitForTimeout(300);
        assert.equal(withdrawPosts, 0, 'a reason is required before any request');
        await reason.fill('Tax registration changed after approval');
        const wd = post('/cancel'); await page.getByRole('button', { name: tr('confirmWithdrawal'), exact: true }).click();
        const wr = await wd; assert.equal(wr.status(), 200, await wr.text());
        page.off('request', wc);
        await shown(tr('approvalWithdrawn'));
        // Same session: the draft now offers abandonment.
        const abandon = button('abandonDraft'); await abandon.waitFor();
        const ab = post('/cancel'); await abandon.click(); assert.equal((await ab).status(), 200);
        await shown(tr('draftAbandoned'));
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv), 'cancelled');
        const evidence = db.prepare("SELECT action,user_id FROM audit_logs WHERE entity_id=? AND action IN ('finance.invoice_approved','finance.c02_approval_withdrawn') ORDER BY rowid").all(inv);
        assert.deepEqual(evidence.map((e) => e.action), ['finance.invoice_approved', 'finance.c02_approval_withdrawn'], 'approval and withdrawal evidence kept');
        // Now the correction is allowed, entered in local digits.
        await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
        await openRow('Discounted valves', /QUO/);
        await reopen();
        await orderBox().getByLabel(tr('replacementOrder')).selectOption(R.orderId);
        await orderBox().getByRole('button', { name: tr('reviewReplacement'), exact: true }).click();
        await orderBox().getByLabel(tr('replacementLine')).selectOption({ index: 1 });
        const fieldsText = await orderBox().innerText();
        assert.doesNotMatch(fieldsText, raw, 'no raw internal units in the correction form');
        await orderBox().getByLabel(new RegExp('^' + esc(tr('correctedQuantity')))).fill(L('1,000'));
        await orderBox().getByLabel(tr('correctionReason')).fill('Customer re-ordered the cancelled valves');
        await orderBox().getByRole('button', { name: tr('recordCorrection'), exact: true }).click();
        await shown(tr('invalidQuantity'));
        await orderBox().getByLabel(new RegExp('^' + esc(tr('correctedQuantity')))).fill(L('2'));
        const linked = post(OPS); await orderBox().getByRole('button', { name: tr('recordCorrection'), exact: true }).click();
        assert.equal((await linked).status(), 201);
        assert.equal(db.prepare('SELECT corrected_atoms FROM c02_order_correction_lines').pluck().get(), 2000000);
        // Redraft at current settings, approve and issue locally.
        assert.equal((await f.gst(true)).status, 200);
        await reopen();
        await orderBox().getByText(tr('reviewFixedDiscounts'), { exact: true }).click();
        const panel2 = orderBox().locator('details').filter({ hasText: tr('reviewFixedDiscounts') });
        const in2 = panel2.locator('input');
        await in2.nth(0).fill(L('4')); await in2.nth(1).fill(L('39.60')); await in2.nth(2).fill('Redraft after recovery');
        const rd = post('/draft-invoice'); await panel2.getByRole('button', { name: tr('confirmAllocation'), exact: true }).click(); assert.equal((await rd).status(), 201);
        const inv2 = linkedInvoice(); assert.notEqual(inv2, inv);
        const ap2 = post('/approve'); await button('approveInvoice').click(); assert.equal((await ap2).status(), 200);
        const is2 = post('/issue'); await button('issueInvoice').click(); assert.equal((await is2).status(), 200);
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv2), 'issued');
        // Navigation stayed inside the single page: no document load after the first.
        assert.equal(loads(), loads0, 'no page reload');
        assert.ok(await fits(page), 'no sideways scroll');
        assert.equal(await page.locator('html').getAttribute('dir'), rtl ? 'rtl' : 'ltr');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }

  // ------------------------------------------------------------------ Part 2: withdrawal command keys
  if (part(2) && langOk('en')) await check('en 1280px: withdrawal keys keep identity across network failure, lost response and an unverifiable body (one withdrawal each); a definitive refusal retires the key so the corrected same-session retry succeeds', async () => {
    await fresh();
    const f = await fixture('en');
    const approved = async (title) => {
      const O = await f.order(title, [{ description: 'Brass valve', quantity: 2, unit_price: 20, tax_code: 'GST' }]);
      const dv = await f.cmd({ action: 'fulfil_product', lineId: O.line, expectedRevision: O.revision, quantity: '2' }); assert.equal(dv.status, 200);
      const dr = await f.call('POST', `/api/saas/finance/jobs/${O.job}/draft-invoice`, { revision: dv.json.revision }, { 'Idempotency-Key': randomUUID() }); assert.equal(dr.status, 201, dr.text);
      assert.equal((await f.call('POST', `/api/saas/finance/documents/${dr.json.invoice_id}/approve`, { revision: 1 }, { 'Idempotency-Key': randomUUID() })).status, 200);
      return dr.json.invoice_id;
    };
    const ids = { network: await approved('Network failure'), lost: await approved('Lost response'), html: await approved('Unverifiable body'), refusal: await approved('Definitive refusal') };
    const { ctx, page, errors } = await open(f.o, 1280);
    const { tr, post, openRow, shown } = helpers(page, 'en');
    const events = (inv) => db.prepare("SELECT COUNT(*) FROM audit_logs WHERE action='finance.c02_approval_withdrawn' AND entity_id=?").pluck().get(inv);
    const keys = [];
    page.on('request', (r) => { if (r.url().endsWith('/cancel') && r.method() === 'POST') keys.push(r.headers()['idempotency-key']); });
    const start = async (title) => {
      await page.goto(s.base + '/saas/workspace.html#money/sales', { waitUntil: 'networkidle' });
      await openRow(title, /INV|Approved/);
      await page.getByText(tr('withdrawApproval'), { exact: true }).click();
      await page.getByLabel(tr('withdrawReason'), { exact: true }).fill('Owner review');
    };
    const submit = () => page.getByRole('button', { name: tr('confirmWithdrawal'), exact: true }).click();
    try {
      for (const [label, handler] of [
        ['network', (route) => route.abort('failed')],
        ['lost', async (route) => { const r = await route.fetch(); assert.equal(r.status(), 200); await route.abort('failed'); }],
        ['html', async (route) => { const r = await route.fetch(); assert.equal(r.status(), 200); await route.fulfill({ status: 200, contentType: 'text/html', body: '<html>proxy</html>' }); }],
      ]) {
        const title = { network: 'Network failure', lost: 'Lost response', html: 'Unverifiable body' }[label];
        keys.length = 0;
        await start(title);
        await page.route('**/cancel', handler, { times: 1 });
        await submit();
        await page.waitForTimeout(600);
        assert.equal(db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(ids[label]), label === 'network' ? 'approved' : 'draft', label + ' first outcome');
        const retry = post('/cancel'); await submit(); const rr = await retry;
        assert.equal(rr.status(), 200, label + ' retry');
        assert.equal(keys.length, 2); assert.equal(keys[0], keys[1], label + ': the same key');
        assert.equal(events(ids[label]), 1, label + ': exactly one withdrawal');
      }
      // Definitive refusal (contradictory billing evidence), the owner's fix, then a same-session retry with a new key.
      keys.length = 0;
      const job = db.prepare('SELECT work_order_id FROM tenant_documents WHERE id=?').pluck().get(ids.refusal);
      db.prepare("UPDATE work_orders SET due_at='2099-01-01' WHERE id=?").run(job); // fixture: contradictory evidence
      await start('Definitive refusal');
      const first = post('/cancel'); await submit(); const fr = await first;
      assert.equal(fr.status(), 409); assert.match(await fr.text(), /C02_APPROVAL_WITHDRAWAL_REVIEW/);
      await shown(tr('withdrawReview'));
      db.prepare('UPDATE work_orders SET due_at=NULL WHERE id=?').run(job);
      const second = post('/cancel'); await submit(); const sr = await second;
      assert.equal(sr.status(), 200, await sr.text());
      assert.equal(keys.length, 2); assert.notEqual(keys[0], keys[1], 'a new key after the definitive refusal');
      assert.equal(events(ids.refusal), 1);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  // ------------------------------------------------------------------ Part 3: E15 Stock dialog
  if (part(3) && langOk('en')) {
    const tree = process.env.OPRUN_C02_V6_TREE;
    assert.ok(tree, 'OPRUN_C02_V6_TREE is required');
    const v6 = { server: (await import(pathToFileURL(path.join(tree, 'scripts/test-server.mjs')).href)).startServer, schema: (await import(pathToFileURL(path.join(tree, 'src/c02-schema.js')).href)).installC02Schema };
    const stockFlow = async (historical) => {
      await fresh(historical ? v6.server : startServer, historical ? v6.schema : installC02Schema);
      n += 1;
      const o = await seedOwner(s, { email: `c75-stock-${n}@c75.example.test` });
      const post = (p, body) => s.call('POST', p, { cookie: o.cookie, body, headers: { 'Idempotency-Key': randomUUID() } });
      const mk = async (name, enrol, qty = 1) => {
        const id = (await post('/api/saas/stock/items', { name, unit: 'kg', cost: 2 })).json.id;
        assert.equal((await post(`/api/saas/stock/items/${id}/move`, { kind: 'in', qty, unit_cost: 2 })).status, 201);
        if (enrol) assert.equal((await post(`/api/saas/stock/items/${id}/operations`, { action: 'enroll', unit: 'kg', quantumAtoms: 1000000 })).status, 201);
        return id;
      };
      const enrolled = await mk('Enrolled copper', true), legacy = await mk('Legacy copper', false, 5);
      const { ctx, page, errors } = await open(o, 390);
      await page.goto(s.base + '/saas/workspace.html#customers/stock', { waitUntil: 'networkidle' });
      const dialog = page.locator('#stock-move-dialog'), save = dialog.locator('button[value=save]');
      const movePath = (id) => `/api/saas/stock/items/${id}/move`;
      const respond = (id) => page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(movePath(id)));
      const openFor = async (name, qty) => {
        await page.locator('article.row-card').filter({ hasText: name }).first().getByRole('button', { name: 'Update stock', exact: true }).click();
        await dialog.locator('select[name=kind]').selectOption('waste');
        await dialog.locator('input[name=qty]').fill(qty);
      };
      const idem = (r) => r.request().headers()['idempotency-key'];
      const out = {};
      try {
        await openFor('Enrolled copper', '2');
        let r = respond(enrolled); await save.click(); const refusal = await r;
        assert.equal(refusal.status(), 409);
        assert.equal((await post(movePath(enrolled), { kind: 'in', qty: 3, unit_cost: 2 })).status, 201);
        r = respond(enrolled); await save.click(); const retry = await r;
        out.retry = [retry.status(), idem(retry) === idem(refusal) ? 'same key' : 'new key'];
        out.enrolledWaste = db.prepare("SELECT qty FROM stock_moves WHERE item_id=? AND kind='waste' ORDER BY rowid").pluck().all(enrolled);
        if (!historical) {
          await dialog.waitFor({ state: 'hidden' });
          for (const [label, id, name] of [['enrolled', enrolled, 'Enrolled copper'], ['legacy', legacy, 'Legacy copper']]) {
            await openFor(name, '1');
            let lostKey;
            const failed = page.waitForEvent('requestfailed', (x) => x.url().endsWith(movePath(id)));
            await page.route('**' + movePath(id), async (route) => { lostKey = route.request().headers()['idempotency-key']; const res = await route.fetch(); assert.equal(res.status(), 201); await route.abort('failed'); }, { times: 1 });
            await save.click(); await failed;
            r = respond(id); await save.click(); const again = await r;
            out[label] = { status: again.status(), sameKey: idem(again) === lostKey, waste: db.prepare("SELECT qty FROM stock_moves WHERE item_id=? AND kind='waste' ORDER BY rowid").pluck().all(id) };
            console.log('E15 ' + label + ' ' + JSON.stringify(out[label]) + ' ' + (await again.text()).slice(0, 200));
            await dialog.waitFor({ state: 'hidden' });
          }
        }
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
      return out;
    };
    await check('E15 pinned v6 (121979b): an identical same-dialog retry after a definitive stock refusal replays the refusal with the same key', async () => {
      const out = await stockFlow(true);
      assert.deepEqual(out.retry, [409, 'same key']);
      assert.deepEqual(out.enrolledWaste, []);
      console.log('HISTORICAL E15 ' + JSON.stringify(out));
    });
    await check('E15 version 7: the corrected retry gets a new key and succeeds once; a lost response replays with the same key without a duplicate C02 movement; legacy unenrolled stock keeps its earlier non-durable semantics (recorded)', async () => {
      const out = await stockFlow(false);
      assert.deepEqual(out.retry, [201, 'new key']);
      assert.deepEqual(out.enrolledWaste, [-2]);
      assert.deepEqual(out.enrolled, { status: 201, sameKey: true, waste: [-2, -1] }, 'enrolled: replay, no duplicate');
      assert.equal(out.legacy.sameKey, true, 'the browser keeps the key for legacy stock too');
      assert.deepEqual([out.legacy.status, out.legacy.waste], [201, [-1, -1]], 'legacy unenrolled stock: the server ignores the key, so a lost-response retry records the movement twice (pre-existing, recorded)');
      console.log('V7 E15 ' + JSON.stringify(out));
      console.log('NOTE legacy unenrolled stock: a lost-response retry records the movement twice; the legacy route ignores Idempotency-Key, as before CP073');
    });
  }
} finally {
  if (s) { db.close(); await s.stop(); }
  await browser.close();
}
console.log(`PRG-05C-C02 V7 INDEPENDENT BROWSER CHECKS PASSED: ${results.length}`);

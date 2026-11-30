// Claude PRG-05C-C02 independent browser checks (Checkpoint 067). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Fixture state is created through the C02 owner
// routes (with the B1 quote state seeded). In English (1280), Hindi (768), Urdu (390, RTL) and Arabic (390, RTL):
// the Stock operations dialog shows verified availability, the reservation and the observation; a physical count
// below the reservation recorded through the dialog produces the translated discrepancy state; Finance shows the
// translated incomplete-cost profit. In English: consolidated draft, approval and local issue through the Finance
// screens. Japanese falls back to English. Also records that no screen calls the commercial-operations or remedy
// routes (missing interfaces). No sideways scroll and no page errors.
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
const read = (lang) => { const sb = { window: {} }; const src = fs.readFileSync(path.join(ROOT, 'saas', lang === 'en' ? 'locale-core.js' : `locale/${lang}.js`), 'utf8'); return src; };
const key = (lang, k) => { const m = read(lang).match(new RegExp(`"${k.replace(/\./g, '\\.')}":\\s*"([^"]*)"`)); return m?.[1]; };
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const db = new Database(s.dbPath); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
installC02Schema(db);
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };

async function fixture(email, locale, abn = null) {
  const o = await seedOwner(s, { email });
  const call = (m, u, body, h = {}) => s.call(m, u, { cookie: o.cookie, body, headers: h });
  const cmd = (body) => call('POST', '/api/saas/pipeline/commercial-operations', body, { 'Idempotency-Key': randomUUID() });
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(abn, o.org); // synthetic ABN only where an invoice is issued
  assert.ok((await call('PUT', '/api/saas/preferences/language', { locale })).status < 300);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  const act = plan.configuration.activities[0];
  const customer = (await call('POST', '/api/saas/customers', { name: 'Browser Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 5, unit_cost: 2 });
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Valve order', customer_id: customer, lines: [{ description: 'Brass valve', quantity: 3, unit_price: 20, tax_code: 'GST' }] })).json.document.id;
  await call('POST', `/api/saas/finance/documents/${q}/approve`, { revision: 1 });
  await call('POST', `/api/saas/finance/documents/${q}/issue`, {});
  db.prepare("UPDATE tenant_documents SET status='accepted' WHERE id=?").run(q); // B1 fixture
  const line = db.prepare('SELECT id FROM fin_lines WHERE document_id=?').get(q).id;
  const draft = await cmd({ action: 'draft', quoteId: q, quoteRevision: 1 });
  const conf = await cmd({ action: 'confirm', orderId: draft.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: line, itemId: item, kind: 'product', attribution: { revision: plan.revision, activityId: act.key, packId: act.pack_key } }] });
  const anchor = await cmd({ action: 'anchor', orderId: draft.json.order_id, expectedRevision: conf.json.revision });
  const rev = () => db.prepare('SELECT revision FROM c02_orders WHERE id=?').get(draft.json.order_id).revision;
  assert.equal((await cmd({ action: 'fulfil_product', lineId: line, expectedRevision: rev(), quantity: '1' })).status, 200);
  return { o, item, job: anchor.json.work_order_id, order: draft.json.order_id, line, cmd, rev };
}
async function open(o, width, hash) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + '/saas/workspace.html#' + hash, { waitUntil: 'networkidle' });
  return { ctx, page, errors };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

try {
  for (const [lang, width, rtl, copy] of [['en', 1280, false, 'en'], ['hi', 768, false, 'hi'], ['ur', 390, true, 'ur'], ['ar', 390, true, 'ar'], ['ja', 1280, false, 'en']]) {
    const T = (k) => key(copy, 'c02.' + k);
    await check(`${lang} ${width}px: stock availability, reservation and observation; discrepancy recorded through the dialog; incomplete-cost profit`, async () => {
      const f = await fixture(`c67-ui-${lang}@c67.example.test`, lang);
      const { ctx, page, errors } = await open(f.o, width, 'customers/stock');
      try {
        if (lang !== 'ja') await page.waitForFunction((l) => String(window.OprunLocale?.locale).startsWith(l), lang);
        await page.getByRole('button', { name: T('stock.operations'), exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Brass valve' });
        await dialog.waitFor();
        const text = await dialog.innerText();
        for (const [k, v] of [['stock.available', '2'], ['stock.reserved', '2']]) assert.match(text, new RegExp(`${T(k)}: ${v}`), `${k} ${text}`);
        assert.ok(text.includes(T('stock.observed')));
        assert.ok(await fits(page), 'no sideways scroll');
        if (rtl) assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
        // Record a physical count of 1 (below the 2 reserved) through the dialog form.
        const form = dialog.locator('form').filter({ has: page.getByRole('heading', { name: T('stock.observe'), exact: true }) });
        await form.getByLabel(T('stock.quantity')).fill('1');
        const done = page.waitForResponse((r) => r.url().endsWith('/operations') && r.request().method() === 'POST');
        await form.getByRole('button', { name: T('stock.record') }).click();
        assert.equal((await done).status(), 200);
        await page.getByText(T('stock.review'), { exact: true }).first().waitFor();
        assert.equal(db.prepare('SELECT COUNT(*) n FROM c02_stock_counts WHERE organisation_id=? AND resolved_at IS NULL').get(f.o.org).n, 1);
        await page.evaluate((x) => { location.hash = x; }, await page.evaluate(() => window.SuperProNav.pathFor('finance')));
        await page.getByText(T('costing.unresolved'), { exact: true }).first().waitFor();
        assert.ok(await fits(page));
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('en 1280px: consolidated draft, approval and local issue through the Finance screens', async () => {
    const f = await fixture('c67-ui-finance@c67.example.test', 'en', '51824753556');
    const rel = await f.cmd({ action: 'cancel', lineId: f.line, expectedRevision: f.rev(), quantity: '2' });
    assert.equal(rel.status, 200, rel.text);
    const { ctx, page, errors } = await open(f.o, 1280, 'money/sales');
    try {
      const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Prepare invoice draft' }) });
      await form.waitFor();
      await form.locator('select').selectOption(f.job);
      const drafted = page.waitForResponse((r) => r.url().endsWith(`/finance/jobs/${f.job}/draft-invoice`));
      await form.getByRole('button', { name: 'Prepare invoice draft' }).click();
      assert.equal((await drafted).status(), 201);
      const approved = page.waitForResponse((r) => /\/finance\/documents\/[^/]+\/approve$/.test(r.url()));
      await page.getByRole('button', { name: 'Approve', exact: true }).click();
      assert.equal((await approved).status(), 200);
      const issued = page.waitForResponse((r) => /\/finance\/documents\/[^/]+\/issue$/.test(r.url()));
      await page.getByRole('button', { name: 'Issue', exact: true }).click();
      assert.equal((await issued).status(), 200);
      const inv = db.prepare("SELECT status,amount_cents FROM tenant_documents WHERE organisation_id=? AND kind='invoice'").all(f.o.org);
      assert.deepEqual(inv, [{ status: 'issued', amount_cents: 2000 }], 'one issued invoice for the delivered quantity');
      assert.equal(db.prepare("SELECT COUNT(*) n FROM organisation_finance_entries WHERE organisation_id=? AND entry_type='expense'").get(f.o.org).n, 0);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  await check('static: no screen calls the commercial-operations, commercial-orders or remedy routes (authoring, lifecycle cancellation and remedy interfaces missing)', async () => {
    const files = fs.readdirSync(path.join(ROOT, 'saas')).filter((x) => x.endsWith('.js'));
    for (const file of files) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'saas', file), 'utf8'), /commercial-operations|commercial-orders|remedy-cases/, file);
  });
  console.log(`PRG-05C-C02 INDEPENDENT BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { db.close(); await browser.close(); await s.stop(); }

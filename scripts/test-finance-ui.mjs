// Phase 08 in a real browser: Finance settings, Quotes & Invoices (create, approve, issue, payment link, AI-prepared
// draft, adjustment note), Payments & Refunds (receipt, refund with approval), Bank Reconciliation (CSV upload, categorise,
// match), Reports & GST, Change Plan and the Founder Console billing tab, with accessibility checks and phone/iPad fit.
// Stripe is replaced by a local stand-in because the test machine cannot reach it.
//   npm run test:finance-ui
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const calls = [];
const mock = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const params = Object.fromEntries(new URLSearchParams(body));
  calls.push({ path: req.url, auth: req.headers.authorization, p: params });
  const send = (data, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (req.headers.authorization !== `Bearer ${KEY}`) return send({}, 401);
  if (req.method === 'GET') {
    if (req.url === '/v1/account') return send({ object: 'account', id: 'acct_FinanceUIFixture' });
    if (req.url === '/v1/balance') return send({ object: 'balance', livemode: false });
    if (req.url === '/v1/payment_intents/pi_ui_1') {
      return send({ object: 'payment_intent', id: 'pi_ui_1', status: 'succeeded', currency: 'aud', livemode: false });
    }
  }
  if (req.method === 'POST' && req.url === '/v1/refunds') {
    return send({
      id: 're_ui_1', object: 'refund', status: 'succeeded', amount: Number(params.amount),
      currency: 'aud', livemode: false, payment_intent: params.payment_intent,
    });
  }
  if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
    return send({ id: 'cs_ui_' + crypto.randomUUID().slice(0, 6), url: 'https://checkout.stripe.example/pay/ui' });
  }
  return send({}, 404);
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
// Fake keys built at run time (random, never real) so secret scanners do not mistake them for credentials.
const WHSEC = 'whsec_' + crypto.randomBytes(12).toString('hex'), KEY = ['sk', 'test', ''].join('_') + crypto.randomBytes(12).toString('hex');
const s = await startServer({ STRIPE_API_BASE_URL: `http://127.0.0.1:${mock.address().port}` });
const browser = await chromium.launch();
const errors = [];
let passed = 0;
const check = async (name, fn) => { await fn(); passed += 1; console.log('PASS', name); };
const shots = process.env.UI_SHOTS;
const AXE = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const axe = (page, sel) => page.evaluate(async ([src, sc]) => { if (!window.axe) (0, eval)(src); const r = await window.axe.run(document.querySelector(sc), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] }); return r.violations.filter((x) => ['serious', 'critical'].includes(x.impact)).map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`); }, [AXE, sel]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const owner = await seedOwner(s, { business: 'Harbour Plumbing Pty Ltd' });
  const O = (m, u, b) => s.call(m, u, { cookie: owner.cookie, body: b });
  const sql = (q, ...a) => { const d = new Database(s.dbPath); try { return /^\s*select/i.test(q) ? d.prepare(q).all(...a) : d.prepare(q).run(...a); } finally { d.close(); } };
  sql("UPDATE organisations SET abn='51824753556', address_formatted='1 Beach Rd, Fremantle WA 6160' WHERE id=?", owner.org);
  sql("UPDATE organisation_subscriptions SET plan_id='starter',status='active',payment_status='paid' WHERE organisation_id=?", owner.org);
  assert.equal((await O('PUT', '/api/saas/payments/settings', { stripe_secret_key: KEY, stripe_webhook_secret: WHSEC, bank_account_name: 'Harbour Plumbing', bank_bsb: '066-000', bank_account_number: '12345678' })).status, 200);
  for (const pr of (await O('GET', '/api/saas/billing/setup')).json.providers.filter((x) => ['stripe', 'bank'].includes(x.id))) await O('POST', '/api/saas/billing/authorise', { provider: pr.id, confirmed: pr.statements.map((x) => x.key) });
  const now = new Date().toISOString(), cust = crypto.randomUUID();
  sql("INSERT INTO tenant_customers(id,organisation_id,name,email,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", cust, owner.org, 'Riley Quinn', 'riley@example.test', now, now);
  const job = (title) => { const id = crypto.randomUUID(); sql("INSERT INTO work_orders(id,organisation_id,title,start_at,required_skills,status,created_at,updated_at,customer_id,price_cents,gst_applies,completed_at,labour_hours,labour_rate_cents,materials_cents) VALUES (?,?,?,?,'[]','completed',?,?,?,0,1,?,2,9000,5000)", id, owner.org, title, now, now, now, cust, now); return id; };
  job('Hot water service'); job('Leaking tap');

  const ctx = await ownerContext(browser, s, owner, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { errors.push('unexpected dialog: ' + d.message()); d.dismiss(); });
  await page.goto(s.base + '/saas/workspace.html');
  await page.locator('#workspace').waitFor({ state: 'visible' });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const go = async (hash, id) => { await page.evaluate(() => { location.hash = 'b01/home'; }); await page.waitForTimeout(100); await page.evaluate((h) => { location.hash = h; }, hash); const v = page.locator(`#${id}-view`); await v.waitFor({ state: 'visible' }); await page.waitForFunction((i) => { const b = document.querySelector(`#${i}-view [data-fx-body]`); return b && !b.querySelector(':scope > .pl-meta'); }, id); return v; };
  const statusIs = (id, re) => page.waitForFunction(([i, src]) => new RegExp(src).test(document.querySelector(`#${i}-view [data-fx-status]`)?.textContent || ''), [id, re.source]);

  await check('Finance settings: GST registration saved, compliance review and rule sources shown', async () => {
    const v = await go('b07/compliance', 'fincompliance');
    assert.match(await v.textContent(), /Action needed/);
    await v.getByLabel('Registered for GST?').selectOption('1');
    await v.getByRole('button', { name: 'Save finance settings' }).click();
    await statusIs('fincompliance', /Finance settings saved/);
    await v.getByText('Rules used (ruleset AU-2026.10', { exact: false }).waitFor();
    assert.deepEqual(await axe(page, '#fincompliance-view'), [], 'settings and compliance are accessible');
  });

  await check('Quotes & Invoices: create a tax invoice for a job, approve, issue, and create a card payment link', async () => {
    const v = await go('b07/sales', 'finsales');
    await v.locator('summary').filter({hasText:'New invoice or deposit invoice'}).click();
    assert.match(await v.locator('[data-quotes-moved]').innerText(),/Quotes are made in Work → Quotes/,'MB-22: quotes point to Work');
    const f = v.locator('details.fx-panel form');
    await f.getByLabel('Job').selectOption({ label: 'Hot water service' });
    await f.getByLabel('Item description').first().fill('Replace hot water valve');
    await f.getByLabel('Quantity').first().fill('1'); await f.getByLabel('Unit price').first().fill('300');
    await f.getByRole('button', { name: 'Add item' }).click();
    await f.getByLabel('Item description').nth(1).fill('Call-out fee'); await f.getByLabel('Unit price').nth(1).fill('80');
    await f.getByRole('button', { name: 'Save draft' }).click();
    await statusIs('finsales', /Invoice saved as a draft/);
    const d = v.locator('.fx-detail'); await d.getByText('Tax invoice checks pass').waitFor();
    assert.match(await d.textContent(), /Total \$418\.00/);
    if (shots) await page.screenshot({ path: shots + '/fin-invoice-draft.png', fullPage: true });
    await d.getByRole('button', { name: 'Approve' }).click(); await statusIs('finsales', /Approved/);
    await v.locator('.fx-detail').getByRole('button', { name: 'Issue' }).click(); await statusIs('finsales', /Issued/);
    await v.locator('.fx-detail').getByText(/Tax invoice INV-00001/).waitFor();
    await v.locator('.fx-detail').getByRole('button', { name: 'Card payment link' }).click();
    await v.locator('.fx-detail').getByRole('link', { name: /checkout\.stripe\.example/ }).waitFor();
    assert.equal(calls.find((c) => c.path === '/v1/checkout/sessions').auth, `Bearer ${KEY}`, 'charged through the business account');
    assert.deepEqual(await axe(page, '#finsales-view'), [], 'invoice view is accessible');
  });

  await check('Quotes & Invoices: Oprun prepares a draft from a completed job', async () => {
    const v = await go('b07/sales', 'finsales');
    await v.getByRole('button', { name: 'Prepare invoice draft' }).click();
    await statusIs('finsales', /Draft invoice prepared/);
    await v.locator('.fx-detail').getByText(/prepared by Oprun/).waitFor();
    assert.match(await v.locator('.fx-detail').textContent(), /Labour: 2 hours/);
  });

  await check('Payments & Refunds: receipt after the signed Stripe payment, refund only after approval', async () => {
    const pay = sql("SELECT * FROM job_payments WHERE provider='stripe' AND status='pending'")[0];
    const body = JSON.stringify({ id: 'evt_ui_1', type: 'checkout.session.completed', data: { object: { id: pay.provider_ref, payment_status: 'paid', amount_total: pay.amount_cents, currency: 'aud', payment_intent: 'pi_ui_1' } } }), t = Math.floor(Date.now() / 1000);
    const r = await fetch(`${s.base}/api/webhooks/payments/stripe/${owner.org}`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', WHSEC).update(`${t}.${body}`).digest('hex')}` }, body });
    assert.equal(r.status, 200);
    // AUD-17: qualify the premium dashboard with recorded synthetic revenue.
    const overview = await O('GET', '/api/saas/payments/overview');
    assert.equal(overview.status, 200);
    const revenue = overview.json.revenue;
    assert.equal(revenue.available, true);
    assert.ok(revenue.current_cents > 0);
    assert.equal(revenue.series.reduce((n,v)=>n+v.amount_cents,0),
      revenue.current_cents);

    for (const [width,height,label] of [
      [1440,900,'desktop'],
      [820,1180,'tablet'],
      [390,844,'mobile']
    ]) {
      const dc = await ownerContext(browser, s, owner, {
        viewport: {width,height},
        reducedMotion: 'reduce'
      });

      try {
        const dp = await dc.newPage();
        dp.on('pageerror', e => errors.push('AUD17: '+e.message));

        await dp.goto(s.base+'/saas/workspace.html#money/ledger');
        await dp.locator('#workspace').waitFor({state:'visible'});
        await dp.evaluate(() =>
          document.querySelectorAll('dialog[open]').forEach(d=>d.close())
        );

        // AUD17: qualify the native workspace appearance controls.
        for(const theme of ['dark','light']){
          const segment = dp.locator(
            `.appearance-segmented [data-appearance="${theme}"]:visible`
          ).first();

          if(await segment.count()){
            await segment.click();

            assert.equal(
              await segment.getAttribute('aria-checked'),
              'true',
              `${label}: selected appearance`
            );
          }else{
            const toggle = dp.locator(
              '#workspace .theme-toggle:visible'
            ).first();

            await toggle.waitFor({
              state:'visible',
              timeout:10000
            });

            await toggle.click();

            const dialog = dp.locator(
              'dialog.workspace-appearance[open]'
            );

            await dialog.waitFor({state:'visible'});

            await dialog.locator(
              `input[name="appearance"][value="${theme}"]`
            ).check();

            await dialog.locator(
              'button[type="submit"]'
            ).click();

            await dialog.waitFor({state:'hidden'});
          }

          await dp.waitForFunction(
            expected =>
              document.documentElement.dataset.theme === expected,
            theme,
            {timeout:10000}
          );

          const themedChart = dp.locator(
            'svg.lx-chart[aria-label^="Payments received"]:visible'
          ).first();

          await themedChart.waitFor({state:'visible'});

          assert.equal(
            await dp.locator('html').getAttribute('data-theme'),
            theme,
            `${label}: workspace appearance mismatch`
          );

          const themedOverflow = await dp.evaluate(() =>
            document.documentElement.scrollWidth-window.innerWidth
          );

          assert.ok(
            themedOverflow<=1,
            `${label}/${theme}: ${themedOverflow}px overflow`
          );

          await themedChart.scrollIntoViewIfNeeded();

          if(shots){
            await dp.screenshot({
              path:`${shots}/aud17-final-${label}-${theme}-viewport.png`,
              animations:'disabled'
            });

            await dp.screenshot({
              path:`${shots}/aud17-final-${label}-${theme}-full.png`,
              fullPage:true,
              animations:'disabled'
            });
          }

          console.log(
            `PASS AUD17 appearance ${label}/${theme}: overflow=${themedOverflow}`
          );
        }

        const figure = dp.locator('.lx-figure:visible').first();
        await figure.waitFor({state:'visible',timeout:30000});

        const expected = await dp.evaluate(
          ({amount,currency}) => new Intl.NumberFormat(
            document.documentElement.lang||'en-AU',
            {style:'currency',currency,currencyDisplay:'code'}
          ).format(amount/100),
          {amount:revenue.current_cents,currency:revenue.currency}
        );

        assert.equal(await figure.textContent(),expected);

        const chart = dp.locator(
          'svg.lx-chart[aria-label^="Payments received"]:visible'
        ).first();

        await chart.waitFor({state:'visible'});
        assert.ok((await chart.getAttribute('aria-label')).includes(expected));

        const activityTable = dp.locator(
          '#lx-finance-deck .lx-activity-table'
        );

        const activityMobile = dp.locator(
          '#lx-finance-deck .lx-activity-mobile'
        );

        if(width <= 760){
          assert.equal(await activityTable.isVisible(),false);
          assert.equal(await activityMobile.isVisible(),true);

          const rows = activityMobile.locator('.lx-transaction');
          assert.ok(await rows.count() >= 2);

          const dimensions = await rows.evaluateAll(items =>
            items.map(row => ({
              width:row.getBoundingClientRect().width,
              detail:row.querySelector('.lx-transaction-detail')
                .getBoundingClientRect().width,
              value:row.querySelector('.lx-transaction-value')
                .getBoundingClientRect().width,
              overflow:row.scrollWidth-row.clientWidth
            }))
          );

          for(const row of dimensions){
            assert.ok(row.detail >= 70,JSON.stringify(row));
            assert.ok(row.value >= 65,JSON.stringify(row));
            assert.ok(row.overflow <= 1,JSON.stringify(row));
          }
        }else{
          assert.equal(await activityTable.isVisible(),true);
          assert.equal(await activityMobile.isVisible(),false);
        }

        console.log(
          `PASS AUD17 transaction layout ${label}`
        );

        const overflow = await dp.evaluate(() =>
          document.documentElement.scrollWidth-window.innerWidth
        );
        assert.ok(overflow<=1,`${label}: ${overflow}px overflow`);

        if(shots) await dp.screenshot({
          path:`${shots}/aud17-populated-${label}.png`,
          fullPage:true
        });

        await dp.locator('[data-lx-chart="jobs"]:visible').first().click();
        await dp.locator('[data-lx-view="jobs"]:visible').first().waitFor();

        if(shots) await dp.screenshot({
          path:`${shots}/aud17-by-job-${label}.png`,
          fullPage:true
        });

        console.log(`PASS AUD17 populated ${label}: ${expected}; overflow=${overflow}`);
      } finally {
        await dc.close();
      }
    }

    const v = await go('b07/payments-refunds', 'finpayments');
    await v.getByText(/R-\d{4}-0001/).waitFor();
    await v.getByText('Refund', { exact: true }).click();
    await v.getByLabel('Refund amount').fill('20'); await v.getByLabel('Reason for the refund').fill('Valve was cheaper than quoted');
    await v.getByRole('button', { name: 'Request refund' }).click();
    await statusIs('finpayments', /sent for approval/);
    assert.equal(calls.filter((c) => c.path === '/v1/refunds').length, 0, 'no refund before approval');
    const ap = (await O('GET', '/api/saas/approvals')).json.approvals.find((a) => /Refund/.test(a.title));
    assert.equal((await O('POST', `/api/saas/approvals/${ap.id}/decision`, { decision: 'approve' })).status, 200); await sleep(400);
    await go('b07/payments-refunds', 'finpayments');
    await page.locator('#finpayments-view').getByText('Refunded').first().waitFor();
    assert.equal(calls.filter((c) => c.path === '/v1/refunds').length, 1);
    assert.deepEqual(await axe(page, '#finpayments-view'), [], 'payments view is accessible');
  });

  await check('Quotes & Invoices: an adjustment note is sent for approval', async () => {
    const v = await go('b07/sales', 'finsales');
    await v.getByRole('row', { name: /INV-00001/ }).getByRole('button', { name: 'Open' }).click();
    const d = v.locator('.fx-detail'); await d.getByText('Credit or correct this invoice (adjustment note)').click();
    await d.getByLabel('Amount to credit (inc GST)').fill('11'); await d.getByLabel('Reason').fill('Goodwill discount for the delay');
    await d.getByRole('button', { name: 'Send for approval' }).click();
    await statusIs('finsales', /Sent for approval/);
    await v.locator('.fx-detail').getByText('Waiting for approval').first().waitFor();
  });

  await check('Bank Reconciliation: upload a CSV, see suggestions, categorise and match', async () => {
    const v = await go('b07/reconcile', 'finreconcile');
    const d = new Date(), dd = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    await v.getByLabel('Bank statement (CSV)').setInputFiles({ name: 'october.csv', mimeType: 'text/csv', buffer: Buffer.from(`Date,Amount,Description\n${dd},-85.50,BUNNINGS WAREHOUSE FREMANTLE\n${dd},-49.00,TELSTRA MOBILE\n`) });
    await v.getByRole('button', { name: 'Import statement' }).click();
    await statusIs('finreconcile', /Imported 2 line/);
    const row = v.getByRole('row', { name: /BUNNINGS/ });
    assert.equal(await row.getByRole('combobox').inputValue(), 'Materials and supplies', 'Oprun suggested the category');
    await row.getByRole('button', { name: 'Save category' }).click(); await statusIs('finreconcile', /recorded as an expense/);
    await v.getByRole('row', { name: /TELSTRA/ }).getByRole('button', { name: 'Ignore' }).click(); await statusIs('finreconcile', /Ignored/);
    assert.deepEqual(await axe(page, '#finreconcile-view'), [], 'reconciliation is accessible');
    if (shots) await page.screenshot({ path: shots + '/fin-reconcile.png', fullPage: true });
  });

  await check('Reports & GST: profit and loss, BAS draft, money owed and summary', async () => {
    const v = await go('b07/reports', 'finreports');
    for (const t of ['Profit and loss', 'GST (BAS draft)', '1A GST on sales', 'Owed to you', 'not financial, tax or legal advice']) await v.getByText(t, { exact: false }).first().waitFor();
    assert.deepEqual(await axe(page, '#finreports-view'), [], 'reports are accessible');
  });

  await check('Change Plan: shows the prorated upgrade before anything changes', async () => {
    const v = await go('b09/change-plan', 'finplan');
    // The view can re-render just after loading, replacing the select; choose again until the quote appears.
    const quoteText = v.getByText(/rest of this month|changes on|new plan now/);
    for (let attempt = 1; ; attempt++) {
      await v.getByLabel('Plan').selectOption({ index: 1 });
      try { await quoteText.waitFor({ timeout: 8000 }); break; } catch (e) { if (attempt === 3) throw e; await v.getByLabel('Plan').selectOption({ index: 0 }); }
    }
    assert.deepEqual(await axe(page, '#finplan-view'), [], 'plan change is accessible');
  });

  for (const [w, h, label] of [[390, 844, 'phone'], [820, 1180, 'iPad']]) {
    await check(`Money views fit a ${label} without sideways scrolling`, async () => {
      await page.setViewportSize({ width: w, height: h });
      for (const [hash, id] of [['b07/sales', 'finsales'], ['b07/payments-refunds', 'finpayments'], ['b07/reconcile', 'finreconcile'], ['b07/reports', 'finreports'], ['b07/compliance', 'fincompliance'], ['b09/change-plan', 'finplan']]) {
        await go(hash, id); await page.waitForTimeout(200);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 1, `${hash} overflows by ${over}px on ${label}`);
      }
      if (shots) await page.screenshot({ path: `${shots}/fin-${label}.png`, fullPage: true });
    });
  }

  await check('A UK business sees VAT wording, a VAT summary and international address labels (T-169)', async () => {
    const uk = await seedOwner(s, { business: 'Thames Window Cleaning Ltd', email: 'thames@uk.example.test' });
    const U = (m, u, b) => s.call(m, u, { cookie: uk.cookie, body: b });
    sql("UPDATE organisations SET country='GB', verification_level='contact_verified', abn=NULL, business_identifier=NULL, address_formatted='12 River Road, London SE1 9AA', timezone='Europe/London' WHERE id=?", uk.org);
    sql("UPDATE organisation_subscriptions SET plan_id='starter',status='active',payment_status='paid' WHERE organisation_id=?", uk.org);
    const c2 = crypto.randomUUID(), j2 = crypto.randomUUID(), at = new Date().toISOString();
    sql("INSERT INTO tenant_customers(id,organisation_id,name,email,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", c2, uk.org, 'Riley Quinn', 'riley@uk.example.test', at, at);
    sql("INSERT INTO work_orders(id,organisation_id,title,start_at,required_skills,status,created_at,updated_at,customer_id,price_cents,gst_applies,completed_at) VALUES (?,?,?,?,'[]','completed',?,?,?,0,1,?)", j2, uk.org, 'Window cleaning', at, at, at, c2, at);
    assert.equal((await U('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0, tax_number: 'GB123456789', tax_rate_percent: 20 })).status, 200);
    let inv = (await U('POST', '/api/saas/finance/documents', { kind: 'invoice', title: 'Window cleaning', work_order_id: j2, lines: [{ description: 'Window cleaning', quantity: 2, unit_price: 50, tax_code: 'GST' }] })).json.document;
    await U('POST', `/api/saas/finance/documents/${inv.id}/approve`, { revision: inv.revision }); assert.equal((await U('POST', `/api/saas/finance/documents/${inv.id}/issue`)).status, 200);
    const uctx = await ownerContext(browser, s, uk, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const up = await uctx.newPage(); up.on('pageerror', (e) => errors.push('UK: ' + e.message));
    await up.goto(s.base + '/saas/workspace.html'); await up.locator('#workspace').waitFor({ state: 'visible' });
    await up.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await up.evaluate(() => { location.hash = 'b07/reports'; }); const rv = up.locator('#finreports-view'); await rv.waitFor({ state: 'visible' });
    await rv.getByText('VAT summary').first().waitFor(); await rv.getByText('VAT on sales').first().waitFor();
    assert.equal(await rv.locator('h2', { hasText: 'GST (BAS draft)' }).count(), 0, 'no BAS for a UK business'); assert.doesNotMatch(await rv.locator('.page-heading').textContent(), /GST|BAS|ATO/, 'introduction has no Australian wording');
    await up.evaluate(() => { location.hash = 'b07/sales'; }); const sv = up.locator('#finsales-view'); await sv.waitFor({ state: 'visible' });
    await sv.getByRole('button', { name: 'Open' }).first().click(); await sv.getByText(/Ex VAT .* VAT .* Total/).first().waitFor();
    assert.equal(await sv.locator('th', { hasText: /^GST$/ }).count(), 0, 'no GST column');
    await up.evaluate(() => { location.hash = 'b08/settings'; });
    await up.locator('#onboarding-form [name=address_postcode]').waitFor({ state: 'attached' });
    await up.waitForFunction(() => document.querySelector('#onboarding-form [name=address_postcode]')?.closest('label')?.textContent.includes('Postal code'));
    await uctx.close();
  });

  await check('Founder Console: plan prices need approval; renewals, payment problems and revenue shown', async () => {
    const fctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const p = await fctx.newPage(); p.on('pageerror', (e) => errors.push('console: ' + e.message));
    await p.goto(s.base + '/saas/operator-sign-in.html');
    await p.locator('#operator-form input[name=key]').fill(s.adminKey);
    await Promise.all([p.waitForURL(s.base + '/office/'), p.locator('#operator-form button[type=submit]').click()]);
    await p.evaluate(() => { location.hash = 'f03/platform/finance'; });
    const v = p.locator('#console-content');
    await v.getByText('Monthly recurring').waitFor();
    for (const t of ['Plans and prices', 'Renewals and trials', 'Payment problems']) await v.getByText(t).first().waitFor();
    const row = v.getByRole('row', { name: /Starter/ }); await row.getByText('Change price').click();
    const later = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
    await row.getByLabel(/New monthly price/).fill('59'); await row.getByLabel(/Effective date/).fill(later); await row.getByLabel(/Reason for changing/).fill('Provider costs went up');
    await row.getByRole('button', { name: 'Send for approval' }).click();
    await v.getByText(/Price change sent for approval/).waitFor();
    assert.equal(sql("SELECT monthly_fee_cents FROM subscription_plans WHERE id='starter'")[0].monthly_fee_cents, 4900, 'price unchanged until approved');
    if (shots) await p.screenshot({ path: shots + '/founder-finance.png', fullPage: true });
    await fctx.close();
  });
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`\n${passed} checks passed`);
} catch (e) {
  console.error('FAIL', e.message); if (errors.length) console.error('page errors:', errors); process.exitCode = 1;
} finally { await browser.close(); await s.stop(); mock.close(); }

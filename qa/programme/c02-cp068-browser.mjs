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
const read = (lang) => { const src = fs.readFileSync(path.join(ROOT, 'saas', lang === 'en' ? 'locale-core.js' : `locale/${lang}.js`), 'utf8'); return src; };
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
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(abn, o.org); // synthetic ABN only where an invoice is issued
  assert.ok((await call('PUT', '/api/saas/preferences/language', { locale })).status < 300);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  assert.ok(plan.configuration.activities.length);
  const customer = (await call('POST', '/api/saas/customers', { name: 'Browser Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 5, unit_cost: 2 });
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const q = (await call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Valve order', customer_id: customer, lines: [{ description: 'Brass valve', quantity: 3, unit_price: 20, tax_code: 'GST' }] })).json.document.id;
  await call('POST', `/api/saas/finance/documents/${q}/approve`, { revision: 1 });
  await call('POST', `/api/saas/finance/documents/${q}/issue`, {});
  assert.equal((await call('POST',`/api/saas/business-hub/quote/${q}/accept`,{revision:1,evidence:'Accepted after reviewing the issued quote.'})).status,200);
  return { o, item, q };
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
  for (const [lang,width,rtl] of [['en',1280,false],['hi',768,false],['ur',390,true],['ar',390,true],['ar',1280,true]].filter(([lang])=>!process.env.C71_HISTORY_ONLY || lang==='en')) {
    await check(`${lang} ${width}px quotation, order confirmation, delivery and local remedy`,async ()=>{
      const f = await fixture(`cp068-${lang}-${width}@example.test`,lang);
      const {ctx,page,errors} = await open(f.o,width,'money/sales');
      const tr = keyName => key(lang,'c02.operations.'+keyName);
      const button = keyName => page.getByRole('button',{name:tr(keyName),exact:true});
      const post = suffix => page.waitForResponse(r=>r.url().endsWith(suffix)&&r.request().method()==='POST');
      try {
        await page.waitForFunction(l=>String(window.OprunLocale?.locale).startsWith(l),lang);
        await page.getByRole('row').filter({hasText:'Valve order'}).getByRole('button',{name:'Open',exact:true}).click();
        const draft=post('/commercial-operations');
        await button('create').click();
        assert.equal((await draft).status(),201);
        await button('open').click();
        await page.getByLabel(tr('type')).selectOption('product');
        await page.getByLabel(tr('activity')).selectOption({label:'Retail parts'});
        await page.getByLabel(tr('stock')).selectOption(f.item);
        const confirm=post('/commercial-operations');
        await button('confirm').click();
        assert.equal((await confirm).status(),200);
        await button('open').click();
        await page.locator('[data-c02-order]').getByLabel(tr('quantity'),{exact:true}).fill('1');
        const delivery=post('/commercial-operations');
        await button('deliver').click();
        assert.equal((await delivery).status(),200);
        await button('open').click();
        await page.getByText(tr('remedy'),{exact:true}).click();
        await page.getByLabel(tr('defect')).fill('Synthetic defect');
        await page.getByLabel(tr('outcome')).fill('Inspect item');
        const remedy=post('/remedy-cases');
        await button('createCase').click();
        assert.equal((await remedy).status(),201);
        await button('open').click();
        const order=page.locator('[data-c02-order]');
        await order.getByText(tr('remedy'),{exact:true}).click();
        await order.getByRole('button',{name:new RegExp('^'+tr('openCase'))}).click();
        const casePanel=order.locator('[data-c02-case]');
        await casePanel.getByText(tr('remedyHistory'),{exact:true}).click();
        await casePanel.getByRole('heading',{name:new RegExp('^'+tr('remedyAuthored'))}).waitFor();
        assert.match(await casePanel.innerText(),/Synthetic defect/);
        assert.ok(await fits(page));
        if (rtl) assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
        assert.deepEqual(errors,[]);
        if (lang==='en') {
          const customer=db.prepare('SELECT customer_id FROM tenant_documents WHERE id=?').pluck().get(f.q);
          db.prepare(`INSERT INTO work_orders(id,organisation_id,title,customer_id,start_at,created_at,updated_at)
            VALUES(?,?,'Fixture service visit',?,'2030-01-01','then','then')`).run(randomUUID(),f.o.org,customer);
          await page.goto(s.base+'/saas/workspace.html#customers/directory',{waitUntil:'networkidle'});
          await page.locator('#cust-list .cust-row').first().click();
          const detail=page.locator('#cust-detail');
          const product=detail.locator('article').filter({hasText:'Valve order'});
          await product.getByText('Product order',{exact:true}).waitFor();
          assert.equal(await product.getByRole('button',{name:'Open photos'}).count(),0);
          await detail.locator('article').filter({hasText:'Fixture service visit'}).getByRole('button',{name:'Open photos'}).waitFor();
        }
      } finally { await ctx.close(); }
    });
  }
} finally { db.close(); await browser.close(); await s.stop(); }

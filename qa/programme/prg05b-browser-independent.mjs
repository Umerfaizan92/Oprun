// Claude independent PRG-05B browser checks (Checkpoint 043). Run with PLAYWRIGHT_BROWSERS_PATH (or UI_CHROMIUM_PATH)
// and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Drives operational activation and rollback through translated
// accessible names in Urdu and Arabic at phone and desktop widths: current settings, workflow choice, preview,
// conflict explanations, consent, apply, applied and superseded history, rollback with preserved stages; RTL and no
// sideways scroll; English fallback for another language; Stock API before and after.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../saas/workspace-interview-copy.js', import.meta.url), 'utf8'), sandbox);
const COPY = sandbox.window.OprunInterviewCopy;
const fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const shots = process.env.OPRUN_EVIDENCE_DIR;
if (shots) fs.mkdirSync(shots, { recursive: true });
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };
const IV = '/api/saas/onboarding/interview', AP = '/api/saas/workspace-configuration/adaptive-proposal';

async function owner(email, locale) {
  const o = await seedOwner(s, { email });
  const db = new Database(s.dbPath), at = new Date().toISOString();
  try {
    db.prepare('UPDATE organisations SET modules_json=? WHERE id=?').run('{"auto":true}', o.org);
    db.prepare('INSERT INTO onboarding_profiles(organisation_id,industry_code,services,pipeline_stages_json,updated_at) VALUES (?,?,?,?,?)').run(o.org, 'legal', '["Custom"]', '["enquiry","allocation","payment"]', at);
  } finally { db.close(); }
  assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300);
  const { session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
  assert.equal((await s.call('PUT', IV + '/answers/business_activities', { cookie: o.cookie, body: { value: 'services: سباكة Plumbing\nproducts: Retail supplies', state: 'answered', revision: session.revision } })).status, 200);
  const { current, proposal } = (await s.call('GET', AP, { cookie: o.cookie })).json;
  assert.equal((await s.call('POST', AP + '/approve', { cookie: o.cookie, body: { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token } })).status, 201);
  return o;
}
async function open(o, width, locale) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + '/saas/workspace.html', { waitUntil: 'networkidle' });
  await page.waitForFunction((l) => String(window.OprunLocale?.locale).startsWith(l), locale, { timeout: 10000 });
  await page.evaluate((x) => { location.hash = x; }, await page.evaluate(() => window.SuperProNav.pathFor('onboarding')));
  await page.locator('#ob-interview .ob-question, #ob-interview .ob-done').first().waitFor({ timeout: 15000 });
  return { ctx, page, errors };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

try {
  for (const [lang, width] of [['ur', 390], ['ar', 390], ['ur', 1280], ['ar', 1280]]) {
    const C = COPY[lang];
    await check(`${lang} ${width}px: translated activation preview, consent, apply, history and rollback in RTL; Stock API follows activation`, async () => {
      const o = await owner(`act-${lang}-${width}@prg05b.example.test`, lang);
      assert.equal((await s.call('GET', '/api/saas/stock', { cookie: o.cookie })).status, 403, 'Stock closed before activation');
      const { ctx, page, errors } = await open(o, width, lang);
      try {
        const sec = page.locator('#ob-interview');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#ob-interview')).direction), 'rtl');
        await sec.getByText(C.panel, { exact: true }).click();
        await sec.getByText(C.activation, { exact: true }).click();
        await sec.getByText(C.activationIntro, { exact: true }).waitFor();
        await sec.getByText(C.activeConfiguration, { exact: true }).first().waitFor();
        await sec.getByText(C.emptyHistory, { exact: true }).last().waitFor();
        // Default (mixed workflows) preview explains the required selection.
        await sec.getByRole('button', { name: C.previewActivation, exact: true }).click();
        await sec.getByText(C.mixed_workflow_review, { exact: true }).waitFor();
        await sec.getByText(C.regulated_capabilities, { exact: false }).first().waitFor();
        // Choose the services workflow and preview again.
        await sec.getByLabel(C.chooseWorkflow, { exact: true }).selectOption('services');
        await sec.getByRole('button', { name: C.previewActivation, exact: true }).click();
        await sec.getByText(C.proposedConfiguration, { exact: true }).waitFor();
        const text = await sec.innerText();
        assert.ok(text.includes(C.enable) && text.includes(C.stagesAdded) && text.includes(C.navigationChange), 'translated change sections');
        await sec.getByRole('button', { name: C.applyActivation, exact: true }).click();
        await sec.getByText(C.activationConsent, { exact: true }).waitFor();
        await sec.getByLabel(C.confirmActivation, { exact: true }).check();
        await sec.getByRole('button', { name: C.applyActivation, exact: true }).click();
        await page.waitForFunction((t) => [...document.querySelectorAll('#ob-interview [role="status"]')].some((n) => n.textContent.includes(t)), C.activationApplied, { timeout: 10000 });
        assert.equal((await s.call('GET', '/api/saas/stock', { cookie: o.cookie })).status, 200, 'Stock open after activation');
        const hist = await sec.innerText();
        assert.ok(hist.includes(fill(C.revision, { n: 1 })) && hist.includes(C.activationApplied), 'history shows the applied receipt');
        assert.equal(await fits(page), true);
        if (shots) await page.screenshot({ path: path.join(shots, `act-${lang}-${width}-applied.png`), fullPage: false });
        // Roll back through the translated control; stages stay, Stock closes (no records), history shows superseded.
        await sec.getByRole('button', { name: C.previewRollback, exact: true }).click();
        await sec.getByText(C.pipeline_rollback_separate, { exact: true }).waitFor();
        await sec.getByLabel(C.confirmActivation, { exact: true }).check();
        await sec.getByRole('button', { name: C.applyActivation, exact: true }).click();
        await page.waitForFunction((t) => [...document.querySelectorAll('#ob-interview [role="status"]')].some((n) => n.textContent.includes(t)), fill(C.revision, { n: 2 }), { timeout: 10000 });
        const after = await sec.innerText();
        assert.ok(after.includes(C.activationSuperseded) && after.includes(fill(C.restored, { n: 1 })), 'superseded and restored labels');
        assert.equal((await s.call('GET', '/api/saas/stock', { cookie: o.cookie })).status, 403, 'Stock closed after rollback');
        const db = new Database(s.dbPath, { readonly: true });
        try { assert.ok(JSON.parse(db.prepare('SELECT pipeline_stages_json p FROM onboarding_profiles WHERE organisation_id=?').get(o.org).p).includes('booking'), 'added stages preserved after rollback'); }
        finally { db.close(); }
        assert.equal(await fits(page), true);
        assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
        if (shots) await page.screenshot({ path: path.join(shots, `act-${lang}-${width}-rollback.png`), fullPage: true });
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('ja 1280px: activation controls fall back to English', async () => {
    const o = await owner('act-ja@prg05b.example.test', 'ja');
    const { ctx, page, errors } = await open(o, 1280, 'ja');
    try {
      const sec = page.locator('#ob-interview');
      await sec.getByText(COPY.en.panel, { exact: true }).click();
      await sec.getByText(COPY.en.activation, { exact: true }).click();
      await sec.getByRole('button', { name: COPY.en.previewActivation, exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  console.log(`PRG-05B BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

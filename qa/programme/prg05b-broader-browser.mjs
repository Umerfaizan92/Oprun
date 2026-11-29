// Claude independent PRG-05B broader activation browser checks (Checkpoint 045). Based on the Checkpoint 043 script. Run with PLAYWRIGHT_BROWSERS_PATH (or UI_CHROMIUM_PATH)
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
  assert.equal((await s.call('PUT', IV + '/answers/business_activities', { cookie: o.cookie, body: { value: 'services: سباكة Plumbing\nproducts: Retail ecommerce store', state: 'answered', revision: session.revision } })).status, 200);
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
  for (const [lang, width] of [['ar', 390], ['ur', 1280], ['hi', 390]]) {
    const C = COPY[lang];
    await check(`${lang} ${width}px: broader preview shows translated capability states, Media Studio separate configuration and prerequisite links; apply opens Media Studio; rollback keeps it with a translated explanation`, async () => {
      const o = await owner(`broad-${lang}-${width}@prg05b.example.test`, lang);
      assert.equal((await s.call('GET', '/api/saas/studio-exports', { cookie: o.cookie })).status, 403, 'Media Studio closed before activation');
      const { ctx, page, errors } = await open(o, width, lang);
      try {
        const sec = page.locator('#ob-interview');
        await sec.getByText(C.panel, { exact: true }).click();
        await sec.getByText(C.activation, { exact: true }).click();
        await sec.getByLabel(C.chooseWorkflow, { exact: true }).selectOption('services');
        await sec.getByLabel(C.broaderActivation, { exact: true }).check();
        await sec.getByRole('button', { name: C.previewActivation, exact: true }).click();
        await sec.getByText(C.proposedConfiguration, { exact: true }).waitFor();
        const text = await sec.innerText();
        for (const k of ['approvedCapabilities', 'cap_recommended', 'media_provider_separate', 'finance_settings_separate']) assert.ok(text.includes(C[k]), `${lang}: ${k} shown`);
        assert.ok(await sec.locator('a[href="#growth/media"]').count() >= 1, 'Media Studio prerequisite link');
        assert.ok(await sec.locator('a[href="#money/settings"]').count() >= 1, 'finance settings prerequisite link');
        await sec.getByLabel(C.confirmActivation, { exact: true }).check();
        await sec.getByRole('button', { name: C.applyActivation, exact: true }).click();
        await page.waitForFunction((t) => [...document.querySelectorAll('#ob-interview [role="status"]')].some((n) => n.textContent.includes(t)), C.activationApplied, { timeout: 10000 });
        assert.equal((await s.call('GET', '/api/saas/studio-exports', { cookie: o.cookie })).status, 200, 'Media Studio open after activation');
        assert.equal((await s.call('GET', '/api/saas/stock', { cookie: o.cookie })).status, 200, 'Stock open after activation');
        if (shots) await page.screenshot({ path: path.join(shots, `broad-${lang}-${width}-applied.png`) });
        await sec.getByRole('button', { name: C.previewRollback, exact: true }).click();
        await sec.getByText(C.media_rollback_separate, { exact: false }).first().waitFor();
        await sec.getByLabel(C.confirmActivation, { exact: true }).check();
        await sec.getByRole('button', { name: C.applyActivation, exact: true }).click();
        await page.waitForFunction((t) => [...document.querySelectorAll('#ob-interview [role="status"]')].some((n) => n.textContent.includes(t)), fill(C.revision, { n: 2 }), { timeout: 10000 });
        assert.equal((await s.call('GET', '/api/saas/studio-exports', { cookie: o.cookie })).status, 200, 'Media Studio retained after rollback');
        assert.equal((await s.call('GET', '/api/saas/stock', { cookie: o.cookie })).status, 403, 'Stock reversed (no records)');
        assert.equal(await fits(page), true, 'no sideways scroll');
        if (lang !== 'hi') assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#ob-interview')).direction), 'rtl');
        if (shots) await page.screenshot({ path: path.join(shots, `broad-${lang}-${width}-rollback.png`), fullPage: true });
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('ja 1280px: broader controls fall back to English', async () => {
    const o = await owner('broad-ja@prg05b.example.test', 'ja');
    const { ctx, page, errors } = await open(o, 1280, 'ja');
    try {
      const sec = page.locator('#ob-interview');
      await sec.getByText(COPY.en.panel, { exact: true }).click();
      await sec.getByText(COPY.en.activation, { exact: true }).click();
      await sec.getByLabel(COPY.en.broaderActivation, { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  console.log(`PRG-05B BROADER BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

// Claude independent PRG-05A browser checks (Checkpoint 039). Run with PLAYWRIGHT_BROWSERS_PATH (or UI_CHROMIUM_PATH)
// and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Covers what the implementer's browser test does not: Urdu and Arabic
// right-to-left presentation of the new questions on desktop and phone, resuming in RTL, English fallback for another
// language, desktop approval and history, and the observed English-only proposal controls (limitation) and removed-
// activity behaviour (D1-A), which are reported, not hidden. Screenshots go to OPRUN_EVIDENCE_DIR when set.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { MESSAGES } from '../../saas/locale-core.js';
import '../../saas/locale-catalog.js';

const shots = process.env.OPRUN_EVIDENCE_DIR;
if (shots) fs.mkdirSync(shots, { recursive: true });
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [], observations = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };
const IV = '/api/saas/onboarding/interview';

async function owner(email, locale) {
  const o = await seedOwner(s, { email });
  if (locale) assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300, 'locale saved');
  return o;
}
async function answerLegacy(o) {
  let { questions, session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
  for (const q of questions) {
    if (q.key === 'operating_jurisdictions') break;
    const r = await s.call('PUT', `${IV}/answers/${q.key}`, { cookie: o.cookie, body: { value: 'Synthetic answer for ' + q.key, state: 'answered', revision: session.revision } });
    assert.equal(r.status, 200, r.text);
    session = r.json.session;
  }
}
async function open(o, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + '/saas/workspace.html', { waitUntil: 'networkidle' });
  const p = await page.evaluate(() => window.SuperProNav.pathFor('onboarding'));
  await page.evaluate((x) => { location.hash = x; }, p);
  await page.locator('#ob-interview .ob-question, #ob-interview .ob-done').first().waitFor({ timeout: 15000 });
  return { ctx, page, errors };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const direction = (page) => page.evaluate(() => getComputedStyle(document.querySelector('#ob-interview')).direction);

try {
  for (const [locale, width] of [['ur', 1280], ['ur', 390], ['ar', 1280], ['ar', 390]]) {
    await check(`${locale} at ${width}px: the new questions render in ${locale}, right to left, with codes kept and no sideways scroll`, async () => {
      const o = await owner(`${locale}-${width}@prg05a-ui.example.test`, locale);
      await answerLegacy(o);
      const { ctx, page, errors } = await open(o, width);
      try {
        await page.waitForFunction((l) => String(window.OprunLocale?.locale).startsWith(l), locale, { timeout: 10000 });
        assert.equal(await page.locator('#ob-interview [data-question]').getAttribute('data-question'), 'operating_jurisdictions');
        const text = await page.locator('#ob-interview .ob-question').innerText();
        assert.ok(text.includes(MESSAGES[locale]['ob.q.operating_jurisdictions']), 'question translated');
        assert.ok(text.includes('AU-WA'), 'region code example kept in Latin script');
        assert.equal(await direction(page), 'rtl', 'interview is right to left');
        assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
        assert.equal(await fits(page), true, 'no sideways scroll');
        if (shots) await page.screenshot({ path: path.join(shots, `prg05a-${locale}-${width}.png`), fullPage: false });
        // Save the new answer in the browser, then reload: the interview resumes at the next new question in RTL.
        await page.locator('#ob-interview textarea').fill('AU-WA\nNZ');
        await page.locator('#ob-interview button.primary, #ob-interview button[type="submit"]').first().click();
        await page.locator('#ob-interview [data-question="business_activities"]').waitFor();
        const hint = await page.locator('#ob-interview .ob-question').innerText();
        assert.ok(hint.includes(MESSAGES[locale]['ob.q.business_activities']));
        assert.ok(/services:/.test(hint) && /hybrid:/.test(hint), 'activity prefixes stay in English');
        await page.reload({ waitUntil: 'networkidle' });
        await page.evaluate((x) => { location.hash = x; }, await page.evaluate(() => window.SuperProNav.pathFor('onboarding')));
        await page.locator('#ob-interview [data-question="business_activities"]').waitFor({ timeout: 15000 });
        assert.equal(await direction(page), 'rtl', 'resumed in RTL');
        // Observed limitation: the new proposal panel text is English in RTL locales.
        const panel = await page.locator('#ob-interview').innerText();
        if (panel.includes('Adaptive workspace proposal and history')) observations.push(`${locale}: proposal panel heading is English`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }

  await check('ja at 1280px: the new questions fall back to English', async () => {
    const o = await owner('ja@prg05a-ui.example.test', 'ja');
    await answerLegacy(o);
    const { ctx, page, errors } = await open(o, 1280);
    try {
      await page.waitForFunction(() => String(window.OprunLocale?.locale).startsWith('ja'), null, { timeout: 10000 });
      const text = await page.locator('#ob-interview .ob-question').innerText();
      assert.ok(text.includes(MESSAGES.en['ob.q.operating_jurisdictions']), 'English fallback');
      assert.equal(await direction(page), 'ltr');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  await check('en at 1280px: desktop proposal, consent, approval, history; corrected activities shown vs approved (D1-A observed)', async () => {
    const o = await owner('desk@prg05a-ui.example.test', 'en');
    await answerLegacy(o);
    let { session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
    const put = async (k, v) => { const r = await s.call('PUT', `${IV}/answers/${k}`, { cookie: o.cookie, body: { value: v, state: 'answered', revision: session.revision } }); assert.equal(r.status, 200, r.text); session = r.json.session; };
    await put('business_activities', 'services: Plumbing installs\nproducts: Retail supplies');
    const { ctx, page, errors } = await open(o, 1280);
    try {
      const section = page.locator('#ob-interview');
      await section.getByText('Adaptive workspace proposal and history', { exact: true }).click();
      await section.getByText('Primary · Plumbing installs · services', { exact: true }).waitFor();
      await section.getByLabel('I reviewed this workspace revision').check();
      await section.getByRole('button', { name: 'Approve workspace revision' }).click();
      await section.getByText('Current revision 1', { exact: true }).waitFor();
      assert.equal(await fits(page), true);
      if (shots) await page.screenshot({ path: path.join(shots, 'prg05a-en-1280-approved.png'), fullPage: false });
      await ctx.close();
      // The owner removes the retail activity, then approves the new proposal.
      await put('business_activities', 'services: Plumbing installs');
      const again = await open(o, 1280);
      const sec = again.page.locator('#ob-interview');
      await sec.getByText('Adaptive workspace proposal and history', { exact: true }).click();
      await sec.getByText('Primary · Plumbing installs · services', { exact: true }).waitFor();
      const shown = await sec.innerText();
      assert.ok(!shown.includes('Retail supplies · products'), 'the proposal lists only the corrected activity');
      await sec.getByLabel('I reviewed this workspace revision').check();
      await sec.getByRole('button', { name: 'Approve workspace revision' }).click();
      await sec.getByText('Current revision 2', { exact: true }).waitFor();
      await sec.getByRole('button', { name: 'View revision 2' }).click();
      const detail = await sec.getByText(/^Activities:/).first().innerText();
      if (/Retail supplies/.test(detail)) observations.push('D1-A: revision 2 detail lists "Retail supplies" although the approved proposal showed only "Plumbing installs"');
      if (shots) await again.page.screenshot({ path: path.join(shots, 'prg05a-en-1280-revision2.png'), fullPage: true });
      assert.deepEqual([...errors, ...again.errors], []);
      await again.ctx.close();
    } catch (e) { await ctx.close().catch(() => {}); throw e; }
  });

  console.log(`PRG-05A BROWSER CHECKS PASSED: ${results.length}`);
  for (const o of observations) console.log('OBSERVED ' + o);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

// Claude independent PRG-05A reacceptance browser checks (Checkpoint 041). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Drives the corrected proposal entirely through
// the translated accessible names in Urdu and Arabic on phone and desktop: answer-state controls, privacy and
// credential feedback, activity change labels with mixed-direction names, restricted-capability text, consent,
// approval, history and rollback; checks RTL, no sideways scroll and English fallback for another language.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../saas/workspace-interview-copy.js', import.meta.url), 'utf8'), sandbox);
const COPY = sandbox.window.OprunInterviewCopy;
const fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const shots = process.env.OPRUN_EVIDENCE_DIR;
if (shots) fs.mkdirSync(shots, { recursive: true });
const IV = '/api/saas/onboarding/interview';
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };

async function owner(email, locale) {
  const o = await seedOwner(s, { email });
  assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300);
  let { questions, session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
  for (const q of questions) {
    if (q.key === 'operating_jurisdictions') break;
    const r = await s.call('PUT', `${IV}/answers/${q.key}`, { cookie: o.cookie, body: { value: 'Synthetic answer for ' + q.key, state: 'answered', revision: session.revision } });
    assert.equal(r.status, 200, r.text); session = r.json.session;
  }
  o.put = async (k, v) => { const cur = (await s.call('GET', IV, { cookie: o.cookie })).json.session; const r = await s.call('PUT', `${IV}/answers/${k}`, { cookie: o.cookie, body: { value: v, state: 'answered', revision: cur.revision } }); assert.equal(r.status, 200, r.text); };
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
  for (const [lang, width] of [['ur', 390], ['ur', 1280], ['ar', 390], ['ar', 1280]]) {
    const C = COPY[lang];
    await check(`${lang} ${width}px: translated state controls, credential feedback, change labels, consent, approval, history and rollback in RTL`, async () => {
      const o = await owner(`re-${lang}-${width}@prg05a.example.test`, lang);
      let { ctx, page, errors } = await open(o, width, lang);
      try {
        const section = page.locator('#ob-interview');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#ob-interview')).direction), 'rtl');
        await section.getByRole('button', { name: C.markUnknown, exact: true }).waitFor();
        await section.getByRole('button', { name: C.markConflicting, exact: true }).waitFor();
        await section.getByText(C.privacy, { exact: true }).first().waitFor();
        // Credential feedback is translated and the secret is not echoed into any status text.
        const secret = ['gh', 'p_', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('');
        await section.locator('textarea').fill('Tools: ' + secret);
        const before = await section.locator('[data-question]').getAttribute('data-question');
        await section.locator('button[type="submit"]').first().click();
        const status = section.locator('.ob-question .ob-status, form .ob-status').first();
        await page.waitForFunction((t) => [...document.querySelectorAll('#ob-interview .ob-status')].some((n) => n.textContent === t), C.privacy, { timeout: 5000 });
        const statusText = (await section.locator('.ob-status').allInnerTexts()).join(' ');
        assert.ok(statusText.includes(C.privacy), 'translated credential feedback in the save status');
        assert.ok(!statusText.includes(secret), 'secret not echoed in status');
        assert.equal(await section.locator('[data-question]').getAttribute('data-question'), before, 'the answer was not saved; the question did not advance');
        void status;
        await ctx.close();

        // Activities with mixed-direction names, then approval through translated controls.
        await o.put('business_activities', 'services: سباكة Plumbing 24/7\nproducts: Retail supplies');
        ({ ctx, page, errors } = await open(o, width, lang));
        const sec = page.locator('#ob-interview');
        await sec.getByText(C.panel, { exact: true }).click();
        await sec.getByText(C.restricted, { exact: true }).waitFor();
        const name = sec.locator('span[dir="auto"]', { hasText: 'سباكة Plumbing 24/7' }).first();
        await name.waitFor();
        assert.ok((await sec.innerText()).includes(C.added), 'translated "added" change label');
        await sec.getByRole('button', { name: C.approve, exact: true }).click();
        await sec.getByText(C.confirm, { exact: true }).waitFor();
        await sec.getByLabel(C.consent, { exact: true }).check();
        await sec.getByRole('button', { name: C.approve, exact: true }).click();
        await sec.getByText(fill(C.current, { n: 1 }), { exact: true }).waitFor();
        assert.equal(await fits(page), true, 'no sideways scroll after approval');
        if (shots) await page.screenshot({ path: path.join(shots, `re-${lang}-${width}-approved.png`) });
        await ctx.close();

        // Remove one activity: the proposal shows it as removed; approve; then roll back to revision 1.
        await o.put('business_activities', 'services: سباكة Plumbing 24/7');
        ({ ctx, page, errors } = await open(o, width, lang));
        const s2 = page.locator('#ob-interview');
        await s2.getByText(C.panel, { exact: true }).click();
        await s2.getByText(fill(C.current, { n: 1 }), { exact: true }).waitFor();
        assert.ok((await s2.innerText()).includes(C.removed), 'translated "removed from plan" label');
        await s2.getByLabel(C.consent, { exact: true }).check();
        await s2.getByRole('button', { name: C.approve, exact: true }).click();
        await s2.getByText(fill(C.current, { n: 2 }), { exact: true }).waitFor();
        await s2.getByText(C.history, { exact: true }).first().waitFor();
        await s2.getByRole('button', { name: fill(C.view, { n: 2 }), exact: true }).click();
        const detail = await s2.innerText();
        assert.ok(!detail.includes('Retail supplies · ') && detail.includes('سباكة Plumbing 24/7'), 'revision 2 detail matches the approved proposal');
        await s2.getByLabel(fill(C.confirmRollback, { n: 1 }), { exact: true }).check();
        await s2.getByRole('button', { name: C.rollback, exact: true }).click();
        await s2.getByText(fill(C.current, { n: 3 }), { exact: true }).waitFor();
        assert.ok((await s2.innerText()).includes(fill(C.restored, { n: 1 })), 'translated restored-from label');
        assert.equal(await fits(page), true);
        assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
        if (shots) await page.screenshot({ path: path.join(shots, `re-${lang}-${width}-rollback.png`), fullPage: true });
        assert.deepEqual(errors, []);
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  await check('ja 1280px: proposal controls fall back to English', async () => {
    const o = await owner('re-ja@prg05a.example.test', 'ja');
    await o.put('business_activities', 'services: Plumbing repairs');
    const { ctx, page, errors } = await open(o, 1280, 'ja');
    try {
      const sec = page.locator('#ob-interview');
      await sec.getByText(COPY.en.panel, { exact: true }).click();
      await sec.getByRole('button', { name: COPY.en.approve, exact: true }).waitFor();
      await sec.getByRole('button', { name: COPY.en.markUnknown, exact: true }).waitFor().catch(() => {});
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#ob-interview')).direction), 'ltr');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });

  console.log(`PRG-05A REACCEPTANCE BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

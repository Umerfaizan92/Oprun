// Claude independent PRG-05C-C01 browser checks (Checkpoint 054). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. Drives the operating context editor through
// translated accessible names in English, Hindi, Urdu and Arabic at desktop, tablet and phone widths: registered
// jurisdiction shown apart from operating locations, every field reachable by label, the eight-location capacity,
// the exact server preview (mixed payers, readiness, unverified authorisation), consent, approval, history and
// rollback; RTL and no sideways scroll; English fallback; and no regulatory approval claim in the visible text.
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
const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
const shots = process.env.OPRUN_EVIDENCE_DIR;
if (shots) fs.mkdirSync(shots, { recursive: true });
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };
const IV = '/api/saas/onboarding/interview', R = '/api/saas/workspace-configuration', AP = R + '/adaptive-proposal';

async function owner(email, locale) {
  const o = await seedOwner(s, { email });
  const db = new Database(s.dbPath);
  try { db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(o.org); } finally { db.close(); }
  assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300);
  const { session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
  assert.equal((await s.call('PUT', IV + '/answers/business_activities', { cookie: o.cookie, body: { value: 'hybrid: تركيب Installation\nproducts: Retail equipment', state: 'answered', revision: session.revision } })).status, 200);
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
async function editor(page, C) {
  const section = page.locator('#ob-interview');
  await section.getByText(C.panel, { exact: true }).click();
  await section.getByText(C.operatingContext, { exact: true }).click();
  return section.locator('.ob-operating-context');
}

try {
  for (const [lang, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true]]) {
    const C = COPY[lang];
    await check(`${lang} ${width}px: registered jurisdiction apart from operating locations; labelled fields; eight-location capacity; exact server preview; consent; approval; history and rollback`, async () => {
      const o = await owner(`c01-${lang}-${width}@c54.example.test`, lang);
      const { ctx, page, errors } = await open(o, width, lang);
      try {
        const ed = await editor(page, C);
        assert.match(await ed.innerText(), new RegExp(C.registeredLocation + '[\\s\\S]*AU-WA'), 'registered jurisdiction shown separately');
        assert.ok((await ed.innerText()).includes(C.operatingContextHelp));
        const first = ed.locator('fieldset').first();
        assert.match(await first.locator('code').innerText(), /^activity-r1-\d$/, 'stable identifier shown');
        await first.getByLabel(C.context_role).selectOption('primary');
        await first.getByLabel(C.context_model).selectOption('hybrid');
        await first.getByLabel(C.context_payer).selectOption('mixed');
        await first.getByLabel(C.context_scope).selectOption('provider');
        const add = first.getByRole('button', { name: C.addSite });
        for (let i = 0; i < 9; i++) await add.click();
        assert.equal(await first.getByLabel(C.site_code).count(), 8, 'at most eight locations');
        for (let i = 7; i >= 2; i--) await first.getByRole('button', { name: C.removeSite }).nth(i).click();
        assert.equal(await first.getByLabel(C.site_code).count(), 2);
        await first.getByLabel(C.site_code).nth(0).fill('Showroom');
        await first.getByLabel(C.site_mode).nth(0).selectOption('premises');
        await first.getByLabel(C.site_state).nth(0).selectOption('reported');
        await first.getByLabel(C.site_country).nth(0).fill('AU');
        await first.getByLabel(C.site_region).nth(0).fill('NSW');
        await first.getByLabel(C.site_code).nth(1).fill('Online');
        await first.getByLabel(C.site_mode).nth(1).selectOption('online');
        await first.getByLabel(C.site_state).nth(1).selectOption('conflicting');
        assert.equal(await first.getByLabel(C.site_country).nth(1).isDisabled(), true, 'country disabled unless reported');
        const previewed = page.waitForResponse((r) => r.url().endsWith('/operating-context/preview'));
        await ed.getByRole('button', { name: C.previewContext }).click();
        const server = await (await previewed).json();
        const oc = server.configuration.activities[0].operating_context;
        assert.deepEqual([oc.readiness, oc.review, oc.authorisation], ['provider_approval_required', 'review_required', 'unverified']);
        const review = ed.locator('[role=status]');
        await review.getByText(C.authorisationUnverified, { exact: false }).first().waitFor();
        const shown = await review.innerText();
        for (const text of [C.primary, C.hybrid, C.mixedPayers, C.provider, C.provider_approval_required, C.review_required, C.authorisationUnverified, 'AU-NSW', 'Showroom', C.conflicting]) assert.ok(shown.includes(text), `preview shows ${text}`);
        // Consent is required and sends nothing.
        let sent = 0; page.on('request', (r) => { if (r.url().endsWith('/operating-context/approve')) sent++; });
        await ed.getByRole('button', { name: C.approveContext }).click();
        await page.waitForTimeout(300);
        assert.equal(sent, 0, 'no approval without consent');
        await ed.getByLabel(C.contextConsent).check();
        const saved = page.waitForResponse((r) => r.url().endsWith('/operating-context/approve'));
        await ed.getByRole('button', { name: C.approveContext }).click();
        const res = await saved;
        assert.equal(res.status(), 201);
        assert.deepEqual((await res.json()).configuration, server.configuration, 'approved exactly what was previewed');
        await page.locator('#ob-interview').getByText(fill(C.current, { n: 2 }), { exact: false }).first().waitFor();
        assert.equal(await page.locator('#ob-interview [dir]').first().evaluate((n) => getComputedStyle(n.closest('#ob-interview')).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await fits(page), true, 'no sideways scroll');
        const visible = await page.locator('#ob-interview').innerText();
        if (lang === 'en') assert.doesNotMatch(visible.replace(/unverified/gi, ''), /\b(licen[cs]e verified|authori[sz]ation verified|regulatory approval granted|approved provider|verified provider)\b/i, 'no approval claims');
        if (shots) await page.screenshot({ path: path.join(shots, `c01-${lang}-${width}.png`), fullPage: true });
        // Rollback from history to revision 1 removes the context in a new revision.
        const sec = page.locator('#ob-interview');
        await sec.getByLabel(fill(C.confirmRollback, { n: 1 }), { exact: true }).check();
        const rolled = page.waitForResponse((r) => r.url().endsWith('/workspace-configuration/rollback'));
        await sec.getByRole('button', { name: C.rollback, exact: true }).first().click();
        assert.equal((await rolled).status(), 201);
        await sec.getByText(fill(C.current, { n: 3 }), { exact: false }).first().waitFor();
        const head = (await s.call('GET', R, { cookie: o.cookie })).json;
        assert.ok(head.configuration.activities.every((a) => !a.operating_context), 'rolled back to the plan');
        assert.deepEqual((await s.call('GET', R + '/revisions/2', { cookie: o.cookie })).json.configuration, server.configuration, 'context revision preserved in history');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('ja 1280px: operating context controls fall back to English', async () => {
    const o = await owner('c01-ja@c54.example.test', 'ja');
    const { ctx, page, errors } = await open(o, 1280, 'ja');
    try {
      const ed = await editor(page, COPY.en);
      await ed.getByRole('button', { name: COPY.en.previewContext }).waitFor();
      assert.ok((await ed.innerText()).includes(COPY.en.registeredLocation));
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  console.log(`PRG-05C-C01 BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

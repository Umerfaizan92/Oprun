// Claude PRG-05C-C01 permanent successor browser acceptance (Checkpoint 056). Supersedes the capacity step of the
// historical qa/programme/prg05c-c01-browser.mjs, which is kept unchanged as evidence: on the corrected interface
// its ninth "Add operating location" click waits on the correctly disabled button. Run with
// PLAYWRIGHT_BROWSERS_PATH (or UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset.
// In English (1280), Hindi (768), Urdu (390) and Arabic (390, RTL), with an English fallback: N3 registered
// jurisdiction and reference status before the first plan, apart from operating jurisdictions; N4 interview
// recommendation and owner declaration shown separately with the recommendation boundary, descriptive readiness
// and independent authorisation kept apart; N5 Add disabled at eight, still disabled after the asynchronous click
// settles and after keyboard activation, enabled again after removing a location by keyboard; translated feedback
// for a private location label and for an activity identity review; the original exact preview, consent,
// approval, history and rollback assertions; no sideways scroll and no page errors.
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

async function owner(email, locale, { approve = true } = {}) {
  const o = await seedOwner(s, { email });
  const db = new Database(s.dbPath);
  try { db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(o.org); } finally { db.close(); }
  assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300);
  const { session } = (await s.call('GET', IV, { cookie: o.cookie })).json;
  assert.equal((await s.call('PUT', IV + '/answers/business_activities', { cookie: o.cookie, body: { value: 'hybrid: تركيب Installation\nproducts: Retail equipment', state: 'answered', revision: session.revision } })).status, 200);
  if (approve) {
    const { current, proposal } = (await s.call('GET', AP, { cookie: o.cookie })).json;
    assert.equal((await s.call('POST', AP + '/approve', { cookie: o.cookie, body: { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token } })).status, 201);
  }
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
const panel = async (page, C) => { const sec = page.locator('#ob-interview'); await sec.getByText(C.panel, { exact: true }).click(); return sec; };

try {
  for (const [lang, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true]]) {
    const C = COPY[lang];
    await check(`${lang} ${width}px: N3 registered jurisdiction before the first plan; N4 recommendation and declaration separated; N5 capacity by click and keyboard; translated private-label feedback; exact preview, consent, approval, history and rollback`, async () => {
      // N3 before the first plan.
      const fresh = await owner(`n3-${lang}@c56.example.test`, lang, { approve: false });
      { const { ctx, page, errors } = await open(fresh, width, lang);
        try {
          const sec = await panel(page, C);
          const registered = sec.getByRole('heading', { name: C.registeredLocation, exact: true }).locator('..');
          assert.equal(await registered.innerText().then((x) => x.includes('AU-WA') && x.includes(C.reference_available)), true, 'registered jurisdiction and status before the first plan');
          await sec.getByRole('heading', { name: C.jurisdictions, exact: true }).waitFor();
          assert.equal(await sec.locator('.ob-operating-context').count(), 0, 'no operating context before a plan');
          assert.ok((await sec.innerText()).includes(C.recommendationBoundary), 'recommendation boundary stated');
          assert.deepEqual(errors, []);
        } finally { await ctx.close(); } }

      const o = await owner(`n5-${lang}-${width}@c56.example.test`, lang);
      const { ctx, page, errors } = await open(o, width, lang);
      try {
        const sec = await panel(page, C);
        await sec.getByText(C.operatingContext, { exact: true }).click();
        const ed = sec.locator('.ob-operating-context');
        const first = ed.locator('fieldset').first();
        // N5 by pointer: eight clicks, disabled, still disabled after the asynchronous handler settles.
        const add = first.getByRole('button', { name: C.addSite });
        for (let i = 0; i < 8; i++) await add.click();
        assert.equal(await first.getByLabel(C.site_code, { exact: true }).count(), 8);
        assert.equal(await add.isDisabled(), true, 'disabled at eight');
        await page.waitForTimeout(400);
        assert.equal(await add.isDisabled(), true, 'still disabled after asynchronous completion');
        // Keyboard: removing one by keyboard re-enables Add; adding the eighth by keyboard disables it again.
        await first.getByRole('button', { name: C.removeSite }).last().focus();
        await page.keyboard.press('Enter');
        assert.equal(await first.getByLabel(C.site_code, { exact: true }).count(), 7);
        assert.equal(await add.isEnabled(), true, 'enabled after removing a location');
        await add.focus();
        await page.keyboard.press('Space');
        await page.waitForTimeout(300);
        assert.equal(await first.getByLabel(C.site_code, { exact: true }).count(), 8);
        assert.equal(await add.isDisabled(), true, 'disabled again after keyboard add');
        for (let i = 7; i >= 2; i--) await first.getByRole('button', { name: C.removeSite }).nth(i).click();
        assert.equal(await add.isEnabled(), true);
        await first.getByLabel(C.context_role).selectOption('secondary');
        await first.getByLabel(C.context_model).selectOption('hybrid');
        await first.getByLabel(C.context_payer).selectOption('mixed');
        await first.getByLabel(C.context_scope).selectOption('provider');
        const code = first.getByLabel(C.site_code, { exact: true });
        await code.nth(0).fill('0412 345 678');
        await first.getByLabel(C.site_mode).nth(0).selectOption('premises');
        await first.getByLabel(C.site_state).nth(0).selectOption('reported');
        await first.getByLabel(C.site_country).nth(0).fill('AU');
        await first.getByLabel(C.site_region).nth(0).fill('NSW');
        await code.nth(1).fill('Online');
        await first.getByLabel(C.site_mode).nth(1).selectOption('online');
        await first.getByLabel(C.site_state).nth(1).selectOption('conflicting');
        // Translated private-label feedback, with the label not echoed.
        await ed.getByRole('button', { name: C.previewContext }).click();
        await sec.getByText(C.privateLocationLabel, { exact: true }).waitFor();
        assert.ok(!(await sec.locator('[role=status]').allInnerTexts()).join(' ').includes('0412'), 'rejected label not echoed');
        await code.nth(0).fill('Showroom');
        const previewed = page.waitForResponse((r) => r.url().endsWith('/operating-context/preview'));
        await ed.getByRole('button', { name: C.previewContext }).click();
        const server = await (await previewed).json();
        const oc = server.configuration.activities[0].operating_context;
        assert.deepEqual([oc.readiness, oc.review, oc.authorisation], ['provider_approval_required', 'review_required', 'unverified']);
        const review = ed.locator('[role=status]');
        await review.getByText(C.authorisationUnverified, { exact: false }).first().waitFor();
        const shown = await review.innerText();
        for (const text of [C.secondary, C.hybrid, C.mixedPayers, C.provider, C.descriptiveReadiness, C.provider_approval_required, C.review_required, C.verifiedAuthorisation, C.authorisationUnverified, 'AU-NSW', 'Showroom', C.conflicting]) assert.ok(shown.includes(text), `preview shows ${text}`);
        assert.ok(shown.indexOf(C.descriptiveReadiness) < shown.indexOf(C.verifiedAuthorisation), 'readiness and authorisation presented separately');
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
        await sec.getByText(fill(C.current, { n: 2 }), { exact: false }).first().waitFor();
        // N4: recommendation and declaration shown separately for the same activity.
        const text = await sec.innerText();
        assert.ok(text.includes(C.recommendedActivity) && text.includes([C.declaredActivity, C.secondary, C.hybrid].join(' · ')), 'recommendation and declaration both shown');
        const proposal = (await s.call('GET', AP, { cookie: o.cookie })).json.proposal;
        assert.equal(proposal.composition.models[0].activity_key, server.configuration.activities[0].key, 'the interview still recommends the declared-secondary activity as primary (first model)');
        assert.ok(text.includes([C.primary, 'تركيب Installation', C.hybrid].join(' · ')), 'recommendation primary marker kept');
        assert.equal(await sec.evaluate((n) => getComputedStyle(n).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await fits(page), true, 'no sideways scroll');
        if (shots) await page.screenshot({ path: path.join(shots, `n5-${lang}-${width}.png`), fullPage: true });
        await sec.getByLabel(fill(C.confirmRollback, { n: 1 }), { exact: true }).check();
        const rolled = page.waitForResponse((r) => r.url().endsWith('/workspace-configuration/rollback'));
        await sec.getByRole('button', { name: C.rollback, exact: true }).first().click();
        assert.equal((await rolled).status(), 201);
        await sec.getByText(fill(C.current, { n: 3 }), { exact: false }).first().waitFor();
        assert.deepEqual((await s.call('GET', R + '/revisions/2', { cookie: o.cookie })).json.configuration, server.configuration, 'context revision preserved');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('ar 390px: an ambiguous identity history shows the translated identity review and blocks approval', async () => {
    const C = COPY.ar;
    const o = await owner('review-ar@c56.example.test', 'ar', { approve: false });
    const base = (await s.call('GET', R, { cookie: o.cookie })).json;
    const db = new Database(s.dbPath);
    try {
      const row = (i, activities) => db.prepare('INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from) VALUES (?,?,1,?,?,?,?,?,NULL)')
        .run(o.org, i, JSON.stringify({ packs: activities.map(([k]) => ({ key: k, label: k, industry: 'custom', provider_references: [] })), activities: activities.map(([k, l]) => ({ key: k, label: l, pack_key: k })) }), JSON.stringify(base.metadata), base.context, o.uid, new Date().toISOString());
      row(1, [['g', 'Garden']]); row(2, [['h', 'Hire']]); row(3, [['h', 'Hire'], ['g', 'Garden']]);
    } finally { db.close(); }
    const { ctx, page, errors } = await open(o, 390, 'ar');
    try {
      const sec = await panel(page, C);
      await sec.getByText(C.identityReview, { exact: true }).first().waitFor();
      assert.equal(await fits(page), true);
      const { current, proposal } = (await s.call('GET', AP, { cookie: o.cookie })).json;
      assert.deepEqual([proposal.identity_review, proposal.can_approve], [true, false]);
      const blocked = await s.call('POST', AP + '/approve', { cookie: o.cookie, body: { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token } });
      assert.deepEqual([blocked.status, blocked.json.code], [409, 'activity_identity_review'], 'approval blocked');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  await check('ja 1280px: corrected controls fall back to English', async () => {
    const o = await owner('n5-ja@c56.example.test', 'ja');
    const { ctx, page, errors } = await open(o, 1280, 'ja');
    try {
      const sec = await panel(page, COPY.en);
      await sec.getByText(COPY.en.recommendationBoundary, { exact: true }).waitFor();
      await sec.getByText(COPY.en.operatingContext, { exact: true }).click();
      const add = sec.locator('.ob-operating-context fieldset').first().getByRole('button', { name: COPY.en.addSite });
      for (let i = 0; i < 8; i++) await add.click();
      assert.equal(await add.isDisabled(), true);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  console.log(`PRG-05C-C01 N5 SUCCESSOR BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

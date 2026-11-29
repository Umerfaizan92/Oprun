// TR-50 acceptance: guided setup resumes after the browser is closed. Answers two questions, closes the whole
// browser context (cookies kept as a real browser would for a signed-in user; page memory and storage gone), opens it
// again and checks the interview continues at question 3 with both answers kept. Also checks correction and Hindi.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const s = await startServer({});
const owner = await seedOwner(s);
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };
const open = async (width = 1280) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: owner.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, owner.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + '/saas/workspace.html', { waitUntil: 'networkidle' });
  const path = await page.evaluate(() => window.SuperProNav.pathFor('onboarding'));
  await page.evaluate((p) => { location.hash = p; }, path);
  await page.locator('#ob-interview .ob-question, #ob-interview .ob-done').first().waitFor({ timeout: 15000 });
  return { ctx, page, errors };
};
try {
  await check('first visit starts at question 1', async () => {
    const { ctx, page, errors } = await open();
    assert.equal(await page.locator('#ob-interview [data-question]').getAttribute('data-question'), 'business');
    assert.ok(!/(^|\n)\s*(null|undefined)\s*(\n|$)/.test(await page.locator('#ob-interview').innerText()), 'no stray null or undefined text');
    await page.locator('#ob-interview textarea').fill('Residential plumbing and hot water repairs');
    await page.locator('#ob-interview').getByRole('button', { name: 'Save answer' }).click();
    await page.locator('#ob-interview [data-question="services"]').waitFor();
    await page.locator('#ob-interview textarea').fill('Blocked drains, hot water systems, leak repairs');
    await page.locator('#ob-interview').getByRole('button', { name: 'Save answer' }).click();
    await page.locator('#ob-interview [data-question="pricing"]').waitFor();
    assert.match(await page.locator('.ob-progress').innerText(), /2 of 23 answered/);
    assert.match(await page.locator('.ob-context').innerText(), /Australia/, 'questions are for the business country');
    assert.match(await page.locator('.ob-step').innerText(), /Services and pricing/, 'each question shows its topic');
    assert.deepEqual(errors, []);
    await ctx.close(); // the browser is closed: page memory and site storage are gone
  });
  await check('after closing the browser it resumes at question 3 with both answers kept', async () => {
    const { ctx, page, errors } = await open();
    assert.equal(await page.locator('#ob-interview [data-question]').getAttribute('data-question'), 'pricing');
    assert.match(await page.locator('.ob-resume').innerText(), /Carry on from question 3/);
    const answers = await page.locator('.ob-summary li').allInnerTexts();
    assert.match(answers[0], /Residential plumbing/); assert.match(answers[1], /Blocked drains/); assert.match(answers[2], /Not answered yet/);
    // Correction: edit question 1 and save; the answer changes and nothing else is lost.
    await page.locator('#ob-interview').getByRole('button', { name: 'Edit: What does your business do?' }).click();
    assert.equal(await page.locator('#ob-interview textarea').inputValue(), 'Residential plumbing and hot water repairs');
    await page.locator('#ob-interview textarea').fill('Residential and small commercial plumbing');
    await page.locator('#ob-interview').getByRole('button', { name: 'Save answer' }).click();
    await page.waitForTimeout(500);
    assert.match((await page.locator('.ob-summary li').allInnerTexts())[0], /small commercial/);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await check('the corrected answer survives another restart, and the phone layout fits', async () => {
    const { ctx, page } = await open(390);
    assert.match((await page.locator('.ob-summary li').allInnerTexts())[0], /small commercial/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'no sideways scrolling on a phone');
    await ctx.close();
  });
  await check('questions appear in the owner\'s language (Hindi)', async () => {
    const r = await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: 'hi' } });
    if (r.status >= 300) console.log('language PUT', r.status, r.json);
    assert.ok(r.status < 300, 'language saved');
    const { ctx, page } = await open();
    await page.waitForFunction(() => String(window.OprunLocale?.locale).startsWith('hi'), null, { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => window.OprunInterview.reload()); await page.waitForTimeout(800);
    const label = await page.locator('#ob-interview .ob-label').innerText();
    assert.match(label, /[ऀ-ॿ]/, `Hindi question text, got "${label}"`);
    await ctx.close();
  });
  await check('TR-52: the proposed workspace changes nothing until approved with consent, then applies', async () => {
    // A second business, its questions answered through the API; the review and approval happen in the browser.
    const o2 = await seedOwner(s, { business: 'Solo Plumbing', email: 'solo@plumbing.example.test' });
    let r = await s.call('GET', '/api/saas/onboarding/interview', { cookie: o2.cookie });
    for (const [k, v] of [['business', 'Residential plumbing'], ['services', 'Blocked drains, hot water systems'], ['service_area', 'Perth'], ['team', 'Just me']]) r = await s.call('PUT', `/api/saas/onboarding/interview/answers/${k}`, { cookie: o2.cookie, body: { value: v, revision: r.json.session.revision } });
    await s.call('POST', '/api/saas/onboarding/interview/finish', { cookie: o2.cookie, body: {} });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await ctx.addCookies([{ name: 'fp_session', value: o2.token, url: s.base }]);
    await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o2.slug);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(s.base + '/saas/workspace.html', { waitUntil: 'networkidle' });
    await page.evaluate(() => { location.hash = window.SuperProNav.pathFor('onboarding'); });
    await page.getByRole('button', { name: 'Prepare my proposed workspace' }).click();
    await page.locator('.ob-review').waitFor();
    assert.equal(await page.locator('.ob-review input[name="stage"][value="allocation"]').isChecked(), false, 'a one-person business has no allocation stage');
    assert.equal(await page.locator('.ob-review input[name="module"][value="hiring"]').isChecked(), false);
    await page.locator('.ob-review input[name="service"][value="Hot water systems"]').uncheck();
    await page.getByRole('button', { name: 'Approve and apply' }).click();
    assert.match(await page.locator('.ob-review .ob-status').innerText(), /Tick the box/, 'no approval without consent');
    assert.equal((await s.call('GET', '/api/saas/modules', { cookie: o2.cookie })).json.mode, 'all', 'nothing applied yet');
    await page.locator('.ob-review input[name="consent"]').check();
    await page.getByRole('button', { name: 'Approve and apply' }).click();
    await page.locator('.ob-applied').waitFor();
    assert.match(await page.locator('.ob-applied').innerText(), /Applied on/);
    const profile = (await s.call('GET', '/api/saas/onboarding', { cookie: o2.cookie })).json.profile;
    assert.deepEqual(profile.services, ['Blocked drains']);
    assert.equal((await s.call('GET', '/api/saas/modules', { cookie: o2.cookie })).json.mode, 'custom');
    // After the reload, Workflow Guidance shows only the approved stages.
    await page.waitForTimeout(2500);
    await page.evaluate(() => { location.hash = window.SuperProNav.pathFor('dashboard'); });
    await page.waitForFunction(() => Array.isArray(window.GDS_SESSION?.organisation?.pipeline_stages), null, { timeout: 10000 });
    assert.ok(!(await page.evaluate(() => window.GDS_SESSION.organisation.pipeline_stages)).includes('allocation'));
    assert.deepEqual(errors, []);
    await ctx.close();
  });
  await check('PRG-05: phone proposal, consent, approval, revision history and rollback', async () => {
    const locale = await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: 'en' } });
    assert.ok(locale.status < 300);
    const { ctx, page, errors } = await open(390);
    try {
      const section = page.locator('#ob-interview');
      await section.getByRole('button', { name: /Edit: What are your primary/ }).click();
      await section.locator('[data-question="business_activities"] textarea').fill('services: Plumbing installs\nproducts: Retail supplies');
      await section.getByRole('button', { name: 'Save answer' }).click();
      await section.locator('[data-question="business_structure"]').waitFor();
      await section.getByText('Adaptive workspace proposal and history', { exact: true }).click();
      await section.getByText('Primary · Plumbing installs · services', { exact: true }).waitFor();
      await section.getByText('Retail supplies · products', { exact: true }).waitFor();
      const registered = section.getByRole('heading', { name: 'Registered business jurisdiction' }).locator('..');
      assert.match(await registered.innerText(), /AU(?:-WA)? · reference available/);
      assert.ok(await section.getByRole('heading', { name: 'Operating jurisdictions' }).isVisible());
      assert.equal(await section.locator('.ob-operating-context').count(), 0);
      await section.getByRole('button', { name: 'Approve workspace revision' }).click();
      await section.getByText('Confirm that you reviewed the proposal first.', { exact: true }).waitFor();
      await section.getByLabel('I reviewed this workspace revision').check();
      await section.getByRole('button', { name: 'Approve workspace revision' }).click();
      await section.getByText('Current revision 1', { exact: true }).waitFor();
      await section.getByRole('button', { name: 'View revision 1' }).click();
      await section.getByText(/^Activities: Plumbing installs, Retail supplies/).waitFor();
      await section.getByLabel('I reviewed this workspace revision').check();
      await section.getByRole('button', { name: 'Approve workspace revision' }).click();
      await section.getByText('Current revision 2', { exact: true }).waitFor();
      await section.getByLabel('Confirm rollback to revision 1').check();
      await section.getByRole('button', { name: 'Create rollback revision' }).click();
      await section.getByText('Current revision 3', { exact: true }).waitFor();
      await section.getByText(/Revision 3 .* Restored from 1/).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
  for (const [language, width, rtl] of [['hi', 1280, false], ['ur', 1280, true], ['ur', 390, true], ['ar', 1280, true], ['ar', 390, true]]) {
    await check(`PRG-05A: ${language} proposal and history fit at ${width}px`, async () => {
      const response = await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: language } });
      assert.equal(response.status, 200);
      const { ctx, page, errors } = await open(width);
      try {
        await page.waitForFunction(lang => window.OprunLocale?.locale.startsWith(lang), language);
        const copy = await page.evaluate(lang => window.OprunInterviewCopy[lang], language);
        const section = page.locator('#ob-interview');
        await section.getByRole('button', { name: copy.markUnknown, exact: true }).waitFor();
        await section.getByText(copy.panel, { exact: true }).click();
        await section.getByLabel(copy.consent, { exact: true }).waitFor();
        await section.getByRole('button', { name: copy.rollback, exact: true }).first().waitFor();
        await section.getByText(copy.restricted, { exact: true }).waitFor();
        assert.equal(await section.evaluate(node => getComputedStyle(node).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  for (const [language, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 1280, true]]) {
    await check(`PRG-05B: operational activation controls at ${width}px in ${language}`, async () => {
      const updated = await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: language } });
      assert.equal(updated.status, 200);
      const { ctx, page, errors } = await open(width);
      try {
        await page.waitForFunction(lang => window.OprunLocale?.locale.startsWith(lang), language);
        const strings = await page.evaluate(lang => window.OprunInterviewCopy[lang], language);
        const section = page.locator('#ob-interview');
        await section.getByText(strings.panel, { exact: true }).click();
        await section.getByText(strings.activation, { exact: true }).click();
        await section.getByRole('button', { name: strings.previewActivation, exact: true }).click();
        await section.getByText(strings.provider_verification, { exact: false }).first().waitFor();
        if (language === 'en') {
          await section.getByRole('button', { name: strings.applyActivation, exact: true }).click();
          await section.getByText(strings.activationConsent, { exact: true }).waitFor();
          await section.getByLabel(strings.confirmActivation, { exact: true }).check();
          await section.getByRole('button', { name: strings.applyActivation, exact: true }).click();
          await section.getByRole('button', { name: strings.previewRollback, exact: true }).waitFor();
          const me = await s.call('GET', '/api/saas/me', { cookie: owner.cookie });
          assert.deepEqual(me.json.workspace_activation_views, ['stock']);
        }
        if (language === 'ar') {
          await section.getByRole('button', { name: strings.previewRollback, exact: true }).click();
          await section.getByLabel(strings.confirmActivation, { exact: true }).check();
          await section.getByRole('button', { name: strings.applyActivation, exact: true }).click();
          await section.getByText(/تمت الاستعادة من 1/).first().waitFor();
        }
        assert.equal(await section.evaluate(node => getComputedStyle(node).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('broader plan shows the review, existing setup links and eligible navigation at phone width', async () => {
    const { ctx, page, errors } = await open(390);
    try {
      await page.waitForFunction(() => window.OprunLocale?.locale.startsWith('ar'));
      const strings = await page.evaluate(() => window.OprunInterviewCopy.ar);
      const section = page.locator('#ob-interview');
      await section.getByText(strings.panel, { exact: true }).click();
      await section.getByText(strings.activation, { exact: true }).click();
      await section.getByLabel(strings.broaderActivation).check();
      await section.getByRole('button', { name: strings.previewActivation, exact: true }).click();
      await section.getByText(strings.approvedCapabilities, { exact: false }).first().waitFor();
      await section.locator('a[href="#money/settings"]').first().waitFor();
      await section.getByLabel(strings.confirmActivation).check();
      await section.getByRole('button', { name: strings.applyActivation, exact: true }).click();
      await section.getByText(strings.activationApplied + ' · ' + strings.revision.replace('{n}', '3'), { exact: true }).waitFor();
      const views = (await s.call('GET', '/api/saas/me', { cookie: owner.cookie })).json.workspace_activation_views;
      assert.ok(views.includes('customers') && views.includes('finreports'));
      assert.equal(await section.evaluate(node => getComputedStyle(node).direction), 'rtl');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  for (const [language, width, rtl] of [['en', 1280, false], ['hi', 768, false], ['ur', 390, true], ['ar', 390, true]]) {
    await check(`C01: operating context controls in ${language} at ${width}px`, async () => {
      assert.equal((await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: language } })).status, 200);
      const { ctx, page, errors } = await open(width);
      try {
        await page.waitForFunction(lang => window.OprunLocale?.locale.startsWith(lang), language);
        const strings = await page.evaluate(lang => window.OprunInterviewCopy[lang], language);
        const section = page.locator('#ob-interview');
        await section.getByText(strings.panel, { exact: true }).click();
        await section.getByText(strings.operatingContext, { exact: true }).click();
        const editor = section.locator('.ob-operating-context');
        const activity = editor.locator('fieldset').first();
        const addSite = activity.getByRole('button', { name: strings.addSite });
        for (let count = 0; count < 8; count++) await addSite.click();
        assert.equal(await addSite.isDisabled(), true);
        assert.equal(await activity.getByLabel(strings.site_code).count(), 8);
        const remove = activity.getByRole('button', { name: strings.removeSite });
        while (await remove.count() > 1) await remove.last().click();
        assert.equal(await addSite.isEnabled(), true);
        await activity.getByLabel(strings.context_role).selectOption('secondary');
        await activity.getByLabel(strings.context_model).selectOption('hybrid');
        await activity.getByLabel(strings.context_payer).selectOption('mixed');
        await activity.getByLabel(strings.context_scope).selectOption('regulated');
        await activity.getByLabel(strings.site_code).last().fill('0412 345 678');
        await activity.getByLabel(strings.site_mode).last().selectOption('premises');
        await activity.getByLabel(strings.site_state).last().selectOption('reported');
        await activity.getByLabel(strings.site_country).last().fill('AU');
        await activity.getByLabel(strings.site_region).last().fill('NSW');
        await editor.getByRole('button', { name: strings.previewContext }).click();
        await section.getByText(strings.privateLocationLabel, { exact: true }).waitFor();
        await activity.getByLabel(strings.site_code).last().fill('Shop');
        await editor.getByRole('button', { name: strings.previewContext }).click();
        const apply = editor.getByRole('button', { name: strings.approveContext });
        await apply.waitFor();
        await editor.getByText(/AU-NSW/).waitFor();
        assert.ok((await editor.locator('[role=status]').innerText()).includes(strings.mixedPayers));
        await editor.getByText(new RegExp(strings.authorisationUnverified)).waitFor();
        assert.equal(await editor.evaluate(node => getComputedStyle(node).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        if (language === 'ar') {
          await editor.getByLabel(strings.contextConsent).check();
          const saved = page.waitForResponse(res => res.url().endsWith('/operating-context/approve'));
          await apply.click();
          assert.equal((await saved).status(), 201);
          await section.getByText([strings.declaredActivity, strings.secondary, strings.hybrid].join(' · '), { exact: true }).waitFor();
          const primary = section.getByText([strings.primary, 'Plumbing installs', strings.services].join(' · '), { exact: true });
          await primary.locator('..').getByText(strings.recommendedActivity, { exact: true }).waitFor();
        } else {
          await activity.getByLabel(strings.site_region).last().fill('VIC');
          assert.equal(await apply.isDisabled(), true);
        }
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  const configRoute = '/api/saas/workspace-configuration';
  const clean = (await s.call('GET', configRoute, { cookie: owner.cookie })).json;
  const db = new Database(s.dbPath);
  try {
    const insert = db.prepare(`INSERT INTO workspace_configuration_revisions
      (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from)
      VALUES (?,?,1,?,?,?,?,?,NULL)`);
    for (const [offset, key] of [[1, 'original'], [2, 'replacement']]) {
      const configuration = {
        packs: [{ key: 'review-pack', label: 'Private fixture label', industry: 'custom', provider_references: [] }],
        activities: [{ key, pack_key: 'review-pack', label: 'Private fixture label' }],
      };
      insert.run(owner.org, clean.revision + offset, JSON.stringify(configuration),
        JSON.stringify({ ...clean.metadata, composition: undefined }), clean.context, owner.uid, new Date().toISOString());
    }
  } finally { db.close(); }

  for (const [language, width] of [['en', 1280], ['hi', 768], ['ur', 390], ['ar', 390]]) {
    await check(`O1: owner recovery guidance in ${language} at ${width}px`, async () => {
      assert.equal((await s.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: language } })).status, 200);
      const { ctx, page, errors } = await open(width);
      try {
        const strings = await page.evaluate(lang => window.OprunInterviewCopy[lang], language);
        const section = page.locator('#ob-interview');
        await section.getByText(strings.panel, { exact: true }).click();
        const guidance = section.getByRole('status').filter({ hasText: strings.identityReview });
        await guidance.waitFor();
        assert.match(await guidance.innerText(), /review-pack/);
        assert.ok(!(await guidance.innerText()).includes('Private fixture label'));
        assert.equal(await section.getByRole('button', { name: strings.approve, exact: true }).isDisabled(), true);
        if (language === 'ar') {
          const confirm = section.getByLabel(strings.confirmRollback.replace('{n}', clean.revision), { exact: true });
          await confirm.check();
          const saved = page.waitForResponse(res => res.url().endsWith('/workspace-configuration/rollback'));
          const row = confirm.locator('../..');
          await row.getByRole('button', { name: strings.rollback, exact: true }).click();
          assert.equal((await saved).status(), 201);
          await guidance.waitFor({ state: 'detached' });
        }
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  console.log(`ONBOARDING INTERVIEW UI PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }

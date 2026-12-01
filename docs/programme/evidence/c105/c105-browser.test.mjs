// CP105 independent browser acceptance of the CP104 owner evidence register (Claude-owned). Real server, real
// workspace page, real Chromium (Playwright). Covers the locale x viewport matrix, keyboard/focus, empty, loading,
// unavailable and error states, stale-revision and pagination recovery, inert text, authority loss and late
// responses, normal-deployment isolation, client capability manipulation and browser storage. Screenshots go to
// C105_SCREENS when set; observations to C105_RESULTS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';
import { installC03Schema } from '../../../../src/c03-schema.js';

const R = {};
const note = (k, v) => { R[k] = v; };
const SHOTS = process.env.C105_SCREENS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const route = '/api/saas/c03/evidence';
const XSS = '<img src=x onerror="window.__c105xss=1">Repairs & "Checks"';
const declared = { status: 'declared', method: 'owner_attestation', issuer: 'Synthetic Licensing Board', maskedReference: '****Q7', issuedOn: '2024-02-29', effectiveOn: '2024-03-01', expiresOn: '2028-02-28', conditionCodes: ['scope_limited'] };
const PRIVATE = ['Synthetic Licensing Board', '****Q7', '2028-02-28'];
const activity = label => ({ key: 'repairs', label, pack_key: 'repair-pack', operating_context: { version: 1, declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'evidence', locations: [{ code: 'Main depot', mode: 'premises', state: 'reported', country: 'AU', region: 'WA' }] }, readiness: 'evidence_required', review: 'owner_reviewed', authorisation: 'unverified' } });
let browser;
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.C105_CHROMIUM || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] }); });
test.after(async () => { await browser?.close(); if (process.env.C105_RESULTS) writeFileSync(process.env.C105_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

async function fixture(t, { enabled = true, records = 12 } = {}) {
  const server = await startServer({ OPRUN_TEST_C03_REGISTER: enabled ? '1' : '0' });
  t.after(() => server.stop());
  const db = new Database(server.dbPath); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
  const owner = await seedOwner(server, { email: 'owner@c105b.example.test' });
  installC03Schema(db);
  db.prepare(`INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at) VALUES (?,1,1,?,?,'synthetic',?,?)`)
    .run(owner.org, JSON.stringify({ packs: [], activities: [activity(XSS)] }), JSON.stringify({ jurisdiction: { country: 'AU', region: 'WA' }, packs: [] }), owner.uid, new Date().toISOString());
  const now = new Date().toISOString(), wid = randomUUID();
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at) VALUES (?,?,'Synthetic Worker','contractor','active',?,?)").run(wid, owner.org, now, now);
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at) VALUES (?,?,'Archived Person','contractor','archived',?,?)").run(randomUUID(), owner.org, now, now);
  const post = (body, cookie = owner.cookie) => fetch(server.base + route, { method: 'POST', headers: { origin: server.base, cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify(body) }).then(r => r.json());
  const created = [];
  if (enabled) for (let i = 0; i < records; i++) created.push((await post({ action: 'create', subject: i % 3 ? { kind: 'organisation' } : { kind: 'worker', workerId: wid }, category: ['licence', 'insurance', 'training', 'competency'][i % 4], configRevision: 1, metadata: i % 2 ? declared : { status: 'not_supplied', method: 'none' } })).evidence_id);
  const member = async role => {
    const uid = randomUUID(), token = randomBytes(24).toString('hex');
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, uid.slice(0, 8) + '@c105b.example.test', 'Member', 'x', 'x', now, now);
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(owner.org, uid, role, now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
    const cookie = 'fp_session=' + token, legal = await server.call('GET', '/api/saas/legal', { cookie }), version = legal.json?.version || legal.json?.data?.version;
    if (version) await server.call('POST', '/api/saas/legal/accept', { cookie, body: { version, agree: true } });
    return { ...owner, uid, token, cookie };
  };
  const lang = locale => server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale } });
  return { server, db, owner, created, post, member, lang, wid };
}
async function open(f, actor = f.owner, opts = {}) {
  const ctx = await ownerContext(browser, f.server, actor, opts);
  const page = await ctx.newPage();
  const log = { pageErrors: [], consoleErrors: [], failed: [], http: [], c03: [] };
  page.on('pageerror', e => log.pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') log.consoleErrors.push(m.text().slice(0, 200)); });
  page.on('requestfailed', r => log.failed.push(r.url().replace(f.server.base, '') + ' ' + r.failure()?.errorText));
  page.on('response', r => { const u = r.url().replace(f.server.base, ''); if (r.status() >= 400) log.http.push(r.status() + ' ' + u); if (u.startsWith(route)) log.c03.push(r.request().method() + ' ' + r.status() + ' ' + u.split('?')[0].replace(/[0-9a-f-]{36}/, ':id') + (u.includes('cursor=') ? '?cursor' : '')); });
  return { ctx, page, log, reg: page.locator('#owner-evidence-register') };
}
const shot = async (loc, name) => { if (SHOTS) await loc.screenshot({ path: `${SHOTS}/${name}.png` }); };

test('H locale x viewport matrix: translations, direction, overflow, labels, list/detail/form, console and requests', async t => {
  const f = await fixture(t);
  const titles = { en: 'Evidence register', hi: 'साक्ष्य रजिस्टर', ur: 'شواہد کا رجسٹر', ar: 'سجل الأدلة', ja: 'Evidence register' };
  const out = {};
  for (const locale of ['en', 'hi', 'ur', 'ar', 'ja']) {
    assert.ok((await f.lang(locale)).status < 300);
    for (const [vp, width, height] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
      const { ctx, page, log, reg } = await open(f, f.owner, { viewport: { width, height } });
      try {
        await page.goto(f.server.base + '/saas/workspace.html#workforce');
        await reg.getByRole('heading', { name: titles[locale], exact: true }).waitFor({ timeout: 20000 });
        const geometry = () => page.evaluate(() => { const r = document.querySelector('#owner-evidence-register'); const out = { docOverflow: document.documentElement.scrollWidth - innerWidth, regOverflow: r.scrollWidth - r.clientWidth, clipped: [], emptyControls: 0, unlabelled: [] };
          for (const c of r.querySelectorAll('button,input,select')) { const b = c.getBoundingClientRect(); if (b.width && (b.left < -1 || b.right > innerWidth + 1)) out.clipped.push(c.textContent || c.name); if (c.tagName === 'BUTTON' && !c.textContent.trim()) out.emptyControls++;
            if (c.tagName !== 'BUTTON') { const lab = c.closest('label'); const txt = lab ? [...lab.childNodes].filter(n => n !== c).map(n => n.textContent).join('').trim() : ''; if (!txt) out.unlabelled.push(c.name || c.type); } }
          return out; });
        const res = { dir: await reg.getAttribute('dir'), list: await geometry(), rows: await reg.locator('.row-card').count() };
        await shot(reg, `${locale}-${vp}-list`);
        await reg.getByRole('button', { name: /./ }).filter({ hasText: { en: 'View record', hi: 'रिकॉर्ड देखें', ur: 'ریکارڈ دیکھیں', ar: 'عرض السجل', ja: 'View record' }[locale] }).first().click();
        await reg.locator('dl').waitFor({ timeout: 10000 });
        res.detail = await geometry(); await shot(reg, `${locale}-${vp}-detail`);
        await reg.locator('button').filter({ hasText: { en: 'Close', hi: 'बंद करें', ur: 'بند کریں', ar: 'إغلاق', ja: 'Close' }[locale] }).last().click().catch(async () => { await reg.locator('button').last().click(); });
        await reg.locator('.row-card').first().waitFor();
        await reg.locator('button.primary-button').first().click();
        await reg.locator('[name=subject]').waitFor();
        await reg.locator('[name=subject]').selectOption('worker');
        await reg.locator('[name=status]').selectOption('declared');
        res.form = await geometry(); await shot(reg, `${locale}-${vp}-form`);
        res.formText = (await reg.innerText()).slice(0, 4000);
        res.missingCopy = /\b(maskedReference|issuedOn|effectiveOn|expiresOn|sourceRef|conditionCodes|owner_attestation|not_supplied)\b/.test(res.formText);
        res.log = log; out[`${locale}/${vp}`] = res;
      } finally { await ctx.close(); }
    }
  }
  note('H.matrix', Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { ...v, formText: undefined }])));
  note('H.formTextSamples', Object.fromEntries(Object.entries(out).filter(([k]) => k.endsWith('/desktop')).map(([k, v]) => [k, v.formText])));
  for (const [k, v] of Object.entries(out)) {
    const rtl = /^(ur|ar)\//.test(k);
    assert.equal(v.dir, rtl ? 'rtl' : 'ltr', k);
    for (const g of [v.list, v.detail, v.form]) { assert.ok(g.docOverflow <= 1, k + ' doc overflow ' + g.docOverflow); assert.ok(g.regOverflow <= 1, k + ' register overflow'); assert.deepEqual(g.clipped, [], k + ' clipped'); assert.equal(g.emptyControls, 0, k + ' empty control'); assert.deepEqual(g.unlabelled, [], k + ' unlabelled'); }
    assert.equal(v.rows, 10, k + ' first page'); assert.equal(v.missingCopy, false, k + ' raw keys');
    assert.deepEqual(v.log.pageErrors, [], k); assert.deepEqual(v.log.failed, [], k); assert.deepEqual(v.log.http, [], k);
  }
});

test('H keyboard navigation and visible focus inside the register (English desktop)', async t => {
  const f = await fixture(t, { records: 2 });
  await f.lang('en');
  const { ctx, page, reg } = await open(f, f.owner, { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(f.server.base + '/saas/workspace.html#workforce');
    await reg.getByRole('heading', { name: 'Evidence register' }).waitFor({ timeout: 20000 });
    await page.locator('#workforce-view .page-heading button').focus(); // the control immediately before the register
    const steps = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      steps.push(await page.evaluate(() => { const a = document.activeElement; const inside = !!a.closest('#owner-evidence-register'); const s = getComputedStyle(a); return { inside, tag: a.tagName, text: (a.textContent || a.name || '').trim().slice(0, 30), focusVisible: a.matches(':focus-visible'), outline: s.outlineStyle + ' ' + s.outlineWidth }; }));
    }
    const inside = steps.filter(s => s.inside);
    await page.keyboard.press('Shift+Tab'); // move back to a register control if we left it
    const add = reg.getByRole('button', { name: 'Add evidence' }); await add.focus(); await page.keyboard.press('Enter');
    await reg.locator('[name=subject]').waitFor();
    const formSteps = [];
    await reg.locator('[name=subject]').focus();
    for (let i = 0; i < 6; i++) { formSteps.push(await page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { name: a.name || a.textContent?.trim().slice(0, 20), inside: !!a.closest('#owner-evidence-register'), visible: a.matches(':focus-visible'), outline: s.outlineStyle + ' ' + s.outlineWidth }; })); await page.keyboard.press('Tab'); }
    await shot(reg, 'en-desktop-keyboard-form');
    note('H.keyboard', { listSteps: steps, formSteps });
    assert.ok(inside.length >= 2, 'keyboard reaches register controls');
    for (const s of [...inside.map(x => ({ ...x, visible: x.focusVisible })), ...formSteps.filter(s => s.inside)]) assert.ok(s.visible && !/^none/.test(s.outline) && !/ 0px$/.test(s.outline), JSON.stringify(s));
  } finally { await ctx.close(); }
});

test('H states and recovery: empty, loading, unavailable, error, stale revision, pagination restart recovery, inert text', async t => {
  const f = await fixture(t, { records: 22 });
  await f.lang('en');
  const out = {};
  // Empty: a second tenant owner with no records.
  const empty = await fixture(t, { records: 0 }); await empty.lang('en');
  { const { ctx, page, reg } = await open(empty); try { await page.goto(empty.server.base + '/saas/workspace.html#workforce'); await reg.getByText('No evidence recorded yet.').waitFor({ timeout: 20000 }); out.empty = await reg.innerText(); await shot(reg, 'state-empty'); } finally { await ctx.close(); } }
  // Loading: delay the list.
  { const { ctx, page, reg } = await open(f); try {
      await page.route('**' + route + '?*', async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); });
      await page.goto(f.server.base + '/saas/workspace.html#workforce');
      await page.waitForTimeout(700); out.firstLoadWhileLoading = { hidden: await reg.isHidden() };
      await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await reg.getByRole('button', { name: 'Next page' }).click();
      await reg.getByRole('status').filter({ hasText: 'Loading' }).waitFor({ timeout: 5000 }).then(() => out.loadingVisible = true, () => out.loadingVisible = false);
      out.controlsDisabledWhileLoading = await reg.getByRole('button', { name: 'Add evidence' }).isDisabled();
      await shot(reg, 'state-loading'); } finally { await ctx.close(); } }
  // Unavailable: the server refuses.
  { const { ctx, page, reg, log } = await open(f); try { await page.route('**' + route + '?*', r => r.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false,"error":"Request failed."}' })); await page.goto(f.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view').waitFor(); await page.waitForTimeout(1500); out.unavailable = { hidden: await reg.isHidden(), html: await reg.innerHTML(), pageErrors: log.pageErrors }; } finally { await ctx.close(); } }
  // First-load server error and network error.
  for (const [k, fulfil] of [['firstLoad500', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"code":"C03_RETRY","error":"Request failed."}' })], ['firstLoadNetwork', r => r.abort()]]) {
    const { ctx, page, reg } = await open(f); try { await page.route('**' + route + '?*', fulfil); await page.goto(f.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view').waitFor(); await page.waitForTimeout(1500); out[k] = { hidden: await reg.isHidden(), text: (await reg.innerText().catch(() => '')).slice(0, 200) }; await shot(page.locator('#workforce-view'), 'state-' + k); } finally { await ctx.close(); }
  }
  // Error after the register was available: next page fails, message shown, First page recovers.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await page.route('**' + route + '?*cursor=*', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"Request failed."}' }));
      await reg.getByRole('button', { name: 'Next page' }).click(); await reg.getByRole('alert').waitFor();
      out.laterError = { alert: await reg.getByRole('alert').innerText(), rows: await reg.locator('.row-card').count() }; await shot(reg, 'state-error-later');
      await page.unroute('**' + route + '?*cursor=*');
      // Pagination restart recovery: a cursor from a previous server process is refused with C03_INVALID_PAGE.
      const invalid = r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"ok":false,"code":"C03_INVALID_PAGE","error":"Request failed."}' });
      await page.route('**' + route + '?*cursor=*', invalid);
      await reg.getByRole('button', { name: 'Next page' }).click(); await page.waitForTimeout(500);
      out.restartInvalidPageFromPage1 = { alert: await reg.getByRole('alert').innerText(), rows: await reg.locator('.row-card').count(), nextEnabled: await reg.getByRole('button', { name: 'Next page' }).isEnabled(), firstEnabled: await reg.getByRole('button', { name: 'First page' }).isEnabled() };
      await reg.getByRole('button', { name: 'Next page' }).click(); await page.waitForTimeout(500);
      out.restartInvalidPageFromPage1.secondNextAlert = await reg.getByRole('alert').innerText().catch(() => null);
      await shot(reg, 'state-invalid-page-page1');
      // Leaving and re-entering Workforce resets the register and lists afresh (no cursor).
      await page.evaluate(() => { location.hash = '#dashboard'; }); await page.waitForTimeout(400);
      await page.evaluate(() => { location.hash = '#workforce'; }); await reg.locator('.row-card').first().waitFor({ timeout: 10000 });
      out.restartInvalidPageFromPage1.afterReenter = { rows: await reg.locator('.row-card').count(), alert: await reg.getByRole('alert').count() };
      await page.unroute('**' + route + '?*cursor=*');
      await reg.getByRole('button', { name: 'Next page' }).click(); await page.waitForFunction(() => document.querySelectorAll('#owner-evidence-register .row-card').length === 10 && !document.querySelector('#owner-evidence-register [role=status]:not([hidden])'));
      out.page2 = await reg.locator('.row-card').count();
      await page.route('**' + route + '?*cursor=*', invalid);
      await reg.getByRole('button', { name: 'Next page' }).click(); await page.waitForTimeout(500);
      out.restartInvalidPageFromPage2 = { alert: await reg.getByRole('alert').innerText(), rows: await reg.locator('.row-card').count(), firstEnabled: await reg.getByRole('button', { name: 'First page' }).isEnabled() };
      await page.unroute('**' + route + '?*cursor=*');
      await reg.getByRole('button', { name: 'First page' }).click(); await page.waitForFunction(() => document.querySelectorAll('#owner-evidence-register .row-card').length === 10 && !document.querySelector('#owner-evidence-register [role=alert]'));
      out.recoveredFirstPage = await reg.locator('.row-card').count();
    } finally { await ctx.close(); }
  }
  // Stale revision: another session revises while the editor is open; reload, no silent overwrite.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click(); await reg.locator('dl').waitFor();
      const heading = await reg.locator('h3').innerText(); const id = await page.evaluate(() => null);
      await reg.getByRole('button', { name: 'Revise evidence' }).click(); await reg.locator('[name=status]').waitFor();
      await reg.locator('[name=status]').selectOption('declared');
      await reg.locator('[name=issuer]').fill('Editor Board');
      // Concurrent revision through the API using the record shown.
      const listing = await fetch(f.server.base + route + '?limit=50', { headers: { cookie: f.owner.cookie } }).then(r => r.json());
      const shown = listing.items.sort((a, b) => a.evidence_id < b.evidence_id ? -1 : 1)[1];
      const concurrent = await f.post({ action: 'revise', evidenceId: shown.evidence_id, expectedRevision: shown.revision, metadata: { ...declared, issuer: 'Concurrent Board' } });
      await reg.getByRole('button', { name: 'Save', exact: true }).click(); await reg.getByRole('alert').waitFor();
      out.stale = { heading, alert: await reg.getByRole('alert').innerText(), concurrentRevision: concurrent.revision, fieldsDisabled: await reg.locator('fieldset').first().isDisabled() };
      await shot(reg, 'state-stale');
      await reg.getByRole('button', { name: 'Reload latest' }).click(); await reg.locator('dl').waitFor();
      out.stale.afterReload = (await reg.locator('h3').innerText()); out.stale.issuerShown = (await reg.innerText()).includes('Concurrent Board');
      out.stale.revisions = f.db.prepare('SELECT count(*) n FROM c03_evidence_revisions WHERE evidence_id=?').get(shown.evidence_id).n;
      out.stale.editorValueNotSaved = !f.db.prepare("SELECT 1 FROM c03_evidence_revisions WHERE issuer='Editor Board'").get();
    } finally { await ctx.close(); }
  }
  // Inert text: an owner-approved activity label containing markup is shown as text and never executed.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await reg.getByRole('button', { name: 'Add evidence' }).click(); await reg.locator('[name=activity]').waitFor();
      out.inert = { optionText: await reg.locator('[name=activity] option').nth(1).textContent(), executed: await page.evaluate(() => window.__c105xss === 1), imgElements: await reg.locator('img').count() };
    } finally { await ctx.close(); }
  }
  note('H.states', out);
  assert.match(out.empty, /No evidence recorded yet\./); assert.equal(out.loadingVisible, true); assert.equal(out.controlsDisabledWhileLoading, true);
  assert.equal(out.unavailable.hidden, true); assert.equal(out.unavailable.html, ''); assert.deepEqual(out.unavailable.pageErrors, []);
  assert.match(out.laterError.alert, /request failed/i); assert.equal(out.laterError.rows, 10);
  assert.equal(out.page2, 10); assert.ok(out.restartInvalidPageFromPage2.firstEnabled); assert.equal(out.recoveredFirstPage, 10);
  assert.equal(out.restartInvalidPageFromPage1.afterReenter.rows, 10);
  assert.match(out.stale.alert, /changed/i); assert.equal(out.stale.concurrentRevision, 2); assert.match(out.stale.afterReload, /Revision 2/); assert.equal(out.stale.issuerShown, true); assert.equal(out.stale.revisions, 2); assert.equal(out.stale.editorValueNotSaved, true);
  assert.equal(out.inert.optionText, XSS); assert.equal(out.inert.executed, false); assert.equal(out.inert.imgElements, 0);
});

test('E/F authority loss and late responses clear private state; storage holds no evidence', async t => {
  const f = await fixture(t);
  await f.lang('en');
  const out = {};
  const privateIn = async page => { const text = await page.evaluate(() => document.body.innerText); return PRIVATE.filter(p => text.includes(p)); };
  // Late detail response after a workspace/access change.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      let release; const gate = new Promise(r => { release = r; });
      await page.route(/\/api\/saas\/c03\/evidence\/[0-9a-f-]{36}$/, async r => { await gate; await r.continue(); });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click();
      await page.evaluate(() => window.dispatchEvent(new Event('superpro:access-changed')));
      await reg.locator('.row-card').first().waitFor();
      release(); await page.waitForTimeout(1200);
      out.lateAfterAccessChange = { detailShown: await reg.locator('dl').count(), private: await privateIn(page) };
    } finally { await ctx.close(); }
  }
  // Late detail response after leaving the view.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      let release; const gate = new Promise(r => { release = r; });
      await page.route(/\/api\/saas\/c03\/evidence\/[0-9a-f-]{36}$/, async r => { await gate; await r.continue(); });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click();
      await page.evaluate(() => { location.hash = '#dashboard'; });
      await page.waitForTimeout(500); release(); await page.waitForTimeout(1000);
      out.lateAfterLeavingView = { registerHidden: await reg.isHidden(), registerHtml: (await reg.innerHTML()).length, private: await privateIn(page) };
    } finally { await ctx.close(); }
  }
  // Authority loss with an open editor: owner demoted on the server; Save is refused and private state cleared.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click(); await reg.locator('dl').waitFor();
      await reg.getByRole('button', { name: 'Revise evidence' }).click(); await reg.locator('[name=status]').selectOption('declared');
      await reg.locator('[name=issuer]').fill('Pending Board');
      f.db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(f.owner.org, f.owner.uid);
      await reg.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForTimeout(1500);
      out.authorityLossOnSave = { registerHidden: await reg.isHidden(), text: (await reg.innerText().catch(() => '')).slice(0, 400), editorOpen: await reg.locator('form').count(), detailOpen: await reg.locator('dl').count(), rows: await reg.locator('.row-card').count(), private: await privateIn(page), saved: !!f.db.prepare("SELECT 1 FROM c03_evidence_revisions WHERE issuer='Pending Board'").get() };
      await shot(reg, 'authority-loss-on-save');
      // The access refresh (focus) then updates the session role; the register stays empty.
      await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(1500);
      out.afterAccessRefresh = { role: await page.evaluate(() => window.GDS_SESSION?.user?.role), registerHidden: await reg.isHidden(), private: await privateIn(page) };
      f.db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(f.owner.org, f.owner.uid);
    } finally { await ctx.close(); }
  }
  // Storage after a full create/view flow.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click(); await reg.locator('dl').waitFor();
      const ids = f.created;
      out.storage = await page.evaluate(({ ids, priv }) => { const dump = s => Object.keys(s).map(k => k + '=' + s.getItem(k)).join('\n'); const all = dump(localStorage) + '\n' + dump(sessionStorage) + '\n' + document.cookie; return { privateHits: priv.filter(p => all.includes(p)), idHits: ids.filter(i => all.includes(i)).length, keys: Object.keys(localStorage).length + Object.keys(sessionStorage).length }; }, { ids, priv: PRIVATE });
      out.storage.caches = await page.evaluate(async () => { try { return (await caches.keys()).length; } catch { return 'unavailable'; } });
    } finally { await ctx.close(); }
  }
  // Late response after logout.
  {
    const { ctx, page, reg } = await open(f); try {
      await page.goto(f.server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
      let release; const gate = new Promise(r => { release = r; });
      await page.route(/\/api\/saas\/c03\/evidence\/[0-9a-f-]{36}$/, async r => { await gate; await r.continue(); });
      await reg.getByRole('button', { name: 'View record' }).nth(1).click();
      const registerAtLogout = page.evaluate(() => { document.getElementById('logout').click(); const r = document.querySelector('#owner-evidence-register'); return { hidden: r.hidden, html: r.innerHTML.length }; });
      out.atLogout = await registerAtLogout; release(); await page.waitForTimeout(1500);
      out.lateAfterLogout = { url: page.url().replace(f.server.base, ''), private: await privateIn(page).catch(() => []), registerHtml: await reg.innerHTML().then(h => h.length).catch(() => 0) };
    } finally { await ctx.close(); }
  }
  note('EF.browser', out);
  assert.equal(out.lateAfterAccessChange.detailShown, 0); assert.deepEqual(out.lateAfterAccessChange.private, []);
  assert.deepEqual(out.lateAfterLeavingView.private, []); assert.equal(out.lateAfterLeavingView.registerHtml, 0);
  assert.deepEqual(out.atLogout, { hidden: true, html: 0 }); assert.deepEqual(out.lateAfterLogout.private, []);
  // On the refused save the register clears editor, detail and list and shows only the unavailable message; the
  // next access refresh (role now manager) hides it entirely.
  assert.equal(out.authorityLossOnSave.editorOpen, 0); assert.equal(out.authorityLossOnSave.detailOpen, 0); assert.equal(out.authorityLossOnSave.rows, 0);
  assert.match(out.authorityLossOnSave.text, /Evidence is unavailable\./); assert.deepEqual(out.authorityLossOnSave.private, []); assert.equal(out.authorityLossOnSave.saved, false);
  assert.equal(out.afterAccessRefresh.registerHidden, true);
  assert.deepEqual(out.storage.privateHits, []); assert.equal(out.storage.idHits, 0);
});

test('D normal deployment and capability manipulation: no route, no request, no backend access', async t => {
  const out = {};
  // Ordinary isolated-test server without the flag: owner Workforce makes no collection request; route is absent.
  const plain = await fixture(t, { enabled: false }); await plain.lang('en');
  { const { ctx, page, reg, log } = await open(plain); try { await page.goto(plain.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view h1').waitFor({ timeout: 20000 }); await page.waitForTimeout(2000);
      out.normalOwner = { c03Requests: log.c03, hidden: await reg.isHidden(), capability: await page.evaluate(() => window.GDS_SESSION?.c03_owner_register ?? null), http: log.http, pageErrors: log.pageErrors };
      await shot(page.locator('#workforce-view'), 'normal-workforce'); } finally { await ctx.close(); } }
  // Client-side capability forced on the ordinary server.
  { const { ctx, page, reg, log } = await open(plain); try {
      await page.route('**/api/saas/me', async r => { const res = await r.fetch(); const j = await res.json(); j.c03_owner_register = true; if (j.data) j.data.c03_owner_register = true; await r.fulfill({ response: res, json: j }); });
      await page.goto(plain.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view h1').waitFor({ timeout: 20000 }); await page.waitForTimeout(2000);
      const direct = await fetch(plain.server.base + route, { headers: { cookie: plain.owner.cookie } });
      out.forcedCapabilityOrdinaryServer = { c03Requests: log.c03, hidden: await reg.isHidden(), html: (await reg.innerHTML()).length, directApi: [direct.status, (await direct.text()).slice(0, 60)] };
    } finally { await ctx.close(); } }
  // Isolated server, manager session: no capability and no request; forcing owner role + capability client-side still fails at the backend.
  const iso = await fixture(t);
  const manager = await iso.member('manager'); await iso.lang('en');
  { const { ctx, page, reg, log } = await open(iso, manager); try { await page.goto(iso.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view').waitFor({ timeout: 20000 }); await page.waitForTimeout(2000);
      out.managerIsolated = { c03Requests: log.c03, hidden: await reg.isHidden(), capability: await page.evaluate(() => window.GDS_SESSION?.c03_owner_register ?? null) }; } finally { await ctx.close(); } }
  { const { ctx, page, reg, log } = await open(iso, manager); try {
      await page.route('**/api/saas/me', async r => { const res = await r.fetch(); const j = await res.json(); j.c03_owner_register = true; j.user.role = 'owner'; if (j.data) { j.data.c03_owner_register = true; j.data.user.role = 'owner'; } await r.fulfill({ response: res, json: j }); });
      await page.goto(iso.server.base + '/saas/workspace.html#workforce'); await page.locator('#workforce-view').waitFor({ timeout: 20000 }); await page.waitForTimeout(2500);
      const direct = await fetch(iso.server.base + route, { headers: { cookie: manager.cookie } }); const dj = await direct.text();
      out.forcedOwnerCapabilityAsManager = { c03Requests: log.c03, hidden: await reg.isHidden(), html: (await reg.innerHTML()).length, directApi: [direct.status, dj.slice(0, 80)], leak: iso.created.some(id => dj.includes(id)) };
    } finally { await ctx.close(); } }
  note('D.browser', out);
  assert.deepEqual(out.normalOwner.c03Requests, []); assert.equal(out.normalOwner.hidden, true); assert.equal(out.normalOwner.capability, null);
  assert.deepEqual(out.normalOwner.pageErrors, []); assert.ok(!out.normalOwner.http.some(h => h.includes('/c03/')));
  assert.equal(out.forcedCapabilityOrdinaryServer.hidden, true); assert.equal(out.forcedCapabilityOrdinaryServer.html, 0); assert.equal(out.forcedCapabilityOrdinaryServer.directApi[0], 404);
  assert.deepEqual(out.managerIsolated.c03Requests, []); assert.equal(out.managerIsolated.hidden, true); assert.equal(out.managerIsolated.capability, null);
  assert.equal(out.forcedOwnerCapabilityAsManager.hidden, true); assert.equal(out.forcedOwnerCapabilityAsManager.html, 0); assert.equal(out.forcedOwnerCapabilityAsManager.directApi[0], 403); assert.equal(out.forcedOwnerCapabilityAsManager.leak, false);
});

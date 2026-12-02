// CP107 independent acceptance of C1-UI-01 (Claude-owned). Real server, real workspace page, real Chromium.
// The stale cursor is GENUINE: it is issued by the actual C03 evidence service running in a separate OS process on the
// same database (a different process key, exactly what a restarted server would leave behind) and is substituted into
// the browser's own "Next page" request, so the real server performs the 400 C03_INVALID_PAGE refusal. Only the
// failure-path tests substitute synthetic responses, and they say so. Observations go to C107_RESULTS; screenshots
// to C107_SCREENS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';
import { installC03Schema } from '../../../../src/c03-schema.js';

const ROOT = new URL('../../../../', import.meta.url).pathname;
const R = {};
const note = (k, v) => { R[k] = v; };
const SHOTS = process.env.C107_SCREENS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const route = '/api/saas/c03/evidence';
const EXPIRED = { en: 'The list position expired. Showing the first page.', hi: 'सूची में आपकी पिछली स्थिति की समय-सीमा समाप्त हो गई। पहला पृष्ठ दिखाया जा रहा है।', ur: 'فہرست میں آپ کی پچھلی جگہ کی میعاد ختم ہو گئی۔ پہلا صفحہ دکھایا جا رہا ہے۔', ar: 'انتهت صلاحية موضعك في القائمة. تُعرض الآن الصفحة الأولى.', ja: 'The list position expired. Showing the first page.' };
const NEXT = { en: 'Next page', hi: 'अगला पृष्ठ', ur: 'اگلا صفحہ', ar: 'الصفحة التالية', ja: 'Next page' };
const FAILED = 'The request failed. Try again.';
const INVALID_METADATA = 'Check the evidence fields and dates.';
let browser;
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.C107_CHROMIUM || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] }); });
test.after(async () => { await browser?.close(); if (process.env.C107_RESULTS) writeFileSync(process.env.C107_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

async function fixture(t, records = 23) {
  const server = await startServer({ OPRUN_TEST_C03_REGISTER: '1' });
  t.after(() => server.stop());
  const db = new Database(server.dbPath); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
  const owner = await seedOwner(server, { email: 'owner@c107.example.test' });
  installC03Schema(db);
  db.prepare(`INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at) VALUES (?,1,1,?,?,'synthetic',?,?)`)
    .run(owner.org, JSON.stringify({ packs: [], activities: [] }), JSON.stringify({ jurisdiction: { country: 'AU', region: 'WA' }, packs: [] }), owner.uid, new Date().toISOString());
  const api = (url, opts = {}) => fetch(server.base + url, { ...opts, headers: { origin: server.base, cookie: owner.cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID(), ...(opts.headers || {}) } }).then(r => r.json());
  for (let i = 0; i < records; i++) await api(route, { method: 'POST', body: JSON.stringify({ action: 'create', subject: { kind: 'organisation' }, category: ['licence', 'insurance', 'training', 'competency'][i % 4], configRevision: 1, metadata: { status: 'not_supplied', method: 'none' } }) });
  // A fresh owner session (logout destroys the session it is used with).
  const session = () => { const token = randomBytes(24).toString('hex'), now = new Date().toISOString(); db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), owner.uid, createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now); return { ...owner, token, cookie: 'fp_session=' + token }; };
  // Cursor signed by the real service in a separate OS process (different per-process key).
  const foreignProcessCursor = after => {
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import Database from 'better-sqlite3'; import { createC03EvidenceService } from '${ROOT}src/c03-evidence.js';
      const db=new Database(process.argv[1],{timeout:2000}); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
      const s=createC03EvidenceService(db); const id={organisationId:process.argv[2],actorId:process.argv[3],role:'owner'};
      let c=null; for(;;){ const p=s.list(id,{limit:'10',...(c?{cursor:c}:{})},()=>true); if(!p.body.nextCursor)break; c=p.body.nextCursor; if(c.split('.')[0]===process.argv[4])break; }
      console.log(c);`, server.dbPath, owner.org, owner.uid, after], { encoding: 'utf8' });
    const c = r.stdout.trim(); assert.match(c, /^[0-9a-f-]{36}\.[0-9a-f]{64}$/, r.stderr); return c;
  };
  const lang = locale => server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale } });
  return { server, db, owner, api, session, foreignProcessCursor, lang };
}
async function open(f, actor) {
  const ctx = await ownerContext(browser, f.server, actor ?? f.session(), { viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }); // page.route cannot see service-worker fetches
  const page = await ctx.newPage();
  const log = { list: [], pageErrors: [] };
  page.on('pageerror', e => log.pageErrors.push(e.message));
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname === route && r.method() === 'GET') log.list.push({ at: Date.now(), cursor: u.searchParams.get('cursor') }); });
  return { ctx, page, log, reg: page.locator('#owner-evidence-register') };
}
const ids = page => page.locator('#owner-evidence-register .row-card');
const enter = async (f, o) => { await o.page.goto(f.server.base + '/saas/workspace.html#workforce'); await o.reg.locator('.row-card').first().waitFor({ timeout: 20000 }); };
const idle = ms => new Promise(r => setTimeout(r, ms));
const body = j => j?.data ?? j;
const whenEnabled = (o, label) => o.page.waitForFunction(l => [...document.querySelectorAll('#owner-evidence-register button')].some(b => b.textContent.trim() === l && !b.disabled), label, { timeout: 15000 });
// Forward the browser's own request to the real server with the stale cursor substituted; keep the real response.
const substitute = (o, match, stale, sink) => o.page.route(match, async r => { const u = new URL(r.request().url()); u.searchParams.set('cursor', stale); const resp = await r.fetch({ url: u.toString() }); sink.push({ status: resp.status(), body: await resp.json().catch(() => null) }); await r.fulfill({ response: resp }); }, { times: 1 });

for (const startPage of [1, 2]) {
  test(`B genuine stale cursor on page ${startPage}: automatic cursor-free recovery, fresh first page, newly issued cursor`, async t => {
    const f = await fixture(t);
    await f.lang('en');
    const o = await open(f); t.after(() => o.ctx.close());
    const firstPage = body(await f.api(route + '?limit=10')); const secondPage = body(await f.api(route + '?limit=10&cursor=' + encodeURIComponent(firstPage.nextCursor)));
    const genuineNext = startPage === 1 ? firstPage.nextCursor : secondPage.nextCursor;
    const stale = f.foreignProcessCursor(genuineNext.split('.')[0]);
    assert.equal(stale.split('.')[0], genuineNext.split('.')[0]); assert.notEqual(stale, genuineNext);
    await enter(f, o);
    if (startPage === 2) { await o.reg.getByRole('button', { name: 'Next page' }).click(); await whenEnabled(o, 'First page'); }
    const before = o.log.list.length;
    const urlBefore = o.page.url().replace(f.server.base, ''); await o.page.evaluate(() => { window.__c107NoReload = 1; });
    const sink = [];
    await substitute(o, u => u.pathname === route && u.searchParams.get('cursor') === genuineNext, stale, sink);
    await o.reg.getByRole('button', { name: 'Next page' }).click();
    await o.reg.getByText(EXPIRED.en, { exact: true }).waitFor();
    const substituted = sink.length === 1;
    const shown = await o.page.evaluate(() => [...document.querySelectorAll('#owner-evidence-register .row-card strong')].map(n => n.textContent));
    const out = { substituted, staleCursorIssuedByAnotherProcess: true, refusal: [sink[0]?.status, sink[0]?.body?.code ?? sink[0]?.body?.data?.code], requestsAfterClick: o.log.list.slice(before).map(x => x.cursor === null ? null : x.cursor === genuineNext ? 'genuine->stale(substituted)' : x.cursor),
      rows: await ids(o.page).count(), alertRole: await o.reg.getByText(EXPIRED.en, { exact: true }).getAttribute('role'),
      firstDisabled: await o.reg.getByRole('button', { name: 'First page' }).isDisabled(), nextEnabled: await o.reg.getByRole('button', { name: 'Next page' }).isEnabled(),
      retryPresent: await o.reg.getByRole('button', { name: 'Retry', exact: true }).count(), url: o.page.url().replace(f.server.base, ''), urlBefore, sameDocument: await o.page.evaluate(() => window.__c107NoReload === 1), workforceVisible: await o.page.locator('#workforce-view').isVisible(), oldMessagePresent: await o.reg.getByText(INVALID_METADATA).count() };
    out.shownMatchesFreshFirstPage = JSON.stringify(shown) === JSON.stringify(firstPage.items.map(i => ({ licence: 'Licence', insurance: 'Insurance', training: 'Training', competency: 'Competency' }[i.category])));
    if (SHOTS) await o.reg.screenshot({ path: `${SHOTS}/recovered-from-page${startPage}-en.png` });
    // Subsequent pagination uses the newly issued (genuine, current-process) cursor.
    const n = o.log.list.length;
    await o.reg.getByRole('button', { name: 'Next page' }).click();
    await whenEnabled(o, 'First page');
    out.subsequentCursor = o.log.list.slice(n).map(x => x.cursor === firstPage.nextCursor ? 'fresh first-page nextCursor' : x.cursor);
    out.messageClearedOnNavigation = await o.reg.getByText(EXPIRED.en, { exact: true }).count();
    out.pageErrors = o.log.pageErrors;
    note('B.page' + startPage, out);
    assert.equal(substituted, true); assert.deepEqual(out.refusal, [400, 'C03_INVALID_PAGE']);
    assert.deepEqual(out.requestsAfterClick, ['genuine->stale(substituted)', null]);
    assert.equal(out.rows, 10); assert.equal(out.shownMatchesFreshFirstPage, true); assert.equal(out.alertRole, 'alert');
    assert.equal(out.firstDisabled, true); assert.equal(out.nextEnabled, true); assert.equal(out.retryPresent, 0); assert.equal(out.oldMessagePresent, 0);
    assert.equal(out.url, out.urlBefore); assert.equal(out.sameDocument, true); assert.equal(out.workforceVisible, true);
    assert.deepEqual(out.subsequentCursor, ['fresh first-page nextCursor']); assert.equal(out.messageClearedOnNavigation, 0); assert.deepEqual(out.pageErrors, []);
  });
}

test('C bounded recovery: one automatic attempt per failed navigation, working Retry, no loop, unavailable path, unchanged validation and stale copy', async t => {
  const f = await fixture(t);
  await f.lang('en');
  const out = {};
  const scenario = async (name, recoveryResponse, { retries = 1, retryFails = 0 } = {}) => {
    const o = await open(f);
    try {
      await enter(f, o);
      let recoveryCalls = 0;
      // Real server refusal of a tampered (well-formed, wrongly signed) cursor; synthetic recovery failure.
      await o.page.route(u => u.pathname === route, async r => {
        const u = new URL(r.request().url());
        if (u.searchParams.get('cursor')) { const [id, sig] = u.searchParams.get('cursor').split('.'); u.searchParams.set('cursor', id + '.' + (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1)); return r.continue({ url: u.toString() }); }
        recoveryCalls++;
        if (recoveryCalls <= 1 + retryFails) return recoveryResponse(r);
        return r.continue();
      });
      const before = o.log.list.length;
      await o.reg.getByRole('button', { name: 'Next page' }).click();
      await idle(2500);
      const res = { requestsAfterNavigation: o.log.list.slice(before).map(x => (x.cursor ? 'cursor' : 'cursor-free')), text: (await o.reg.innerText().catch(() => '')).slice(0, 260),
        rows: await ids(o.page).count(), retry: await o.reg.getByRole('button', { name: 'Retry', exact: true }).count(), hidden: await o.reg.isHidden() };
      if (SHOTS) await o.reg.screenshot({ path: `${SHOTS}/recovery-${name}.png` }).catch(() => {});
      res.retryClicks = [];
      for (let i = 0; i < retries && res.retry; i++) {
        const b = o.log.list.length;
        await o.reg.getByRole('button', { name: 'Retry', exact: true }).click(); await idle(1500);
        res.retryClicks.push({ requests: o.log.list.slice(b).map(x => (x.cursor ? 'cursor' : 'cursor-free')), rows: await ids(o.page).count(), retryStill: await o.reg.getByRole('button', { name: 'Retry', exact: true }).count(), text: (await o.reg.innerText()).slice(0, 120) });
      }
      res.totalListRequests = o.log.list.length; res.pageErrors = o.log.pageErrors;
      out[name] = res;
      return res;
    } finally { await o.ctx.close(); }
  };
  const fail500 = r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"Request failed."}' });
  const retry500 = r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"code":"C03_RETRY","error":"Request failed."}' });
  const abort = r => r.abort();
  const invalidAgain = r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"ok":false,"code":"C03_INVALID_PAGE","error":"Request failed."}' });
  const forbidden = r => r.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false,"error":"This area is restricted to authorised senior roles."}' });
  for (const [name, fn] of [['recovery500', fail500], ['recovery500Retry', retry500], ['recoveryNetwork', abort], ['recoveryInvalidPageAgain', invalidAgain]]) {
    const r = await scenario(name, fn);
    assert.deepEqual(r.requestsAfterNavigation, ['cursor', 'cursor-free'], name);
    assert.match(r.text, /The request failed\. Try again\./, name); assert.equal(r.rows, 0, name); assert.equal(r.retry, 1, name);
    assert.deepEqual(r.retryClicks[0].requests, ['cursor-free'], name); assert.equal(r.retryClicks[0].rows, 10, name); assert.equal(r.retryClicks[0].retryStill, 0, name);
  }
  const rep = await scenario('repeatedFailures', fail500, { retries: 4, retryFails: 3 });
  assert.deepEqual(rep.requestsAfterNavigation, ['cursor', 'cursor-free']);
  assert.deepEqual(rep.retryClicks.map(c => c.requests), [['cursor-free'], ['cursor-free'], ['cursor-free'], ['cursor-free']]);
  assert.deepEqual(rep.retryClicks.map(c => c.rows), [0, 0, 0, 10]);
  const unavail = await scenario('recoveryForbidden', forbidden);
  assert.deepEqual(unavail.requestsAfterNavigation, ['cursor', 'cursor-free']);
  assert.match(unavail.text, /Evidence is unavailable\./); assert.equal(unavail.retry, 0); assert.equal(unavail.rows, 0);
  // Unrelated validation and command errors keep their original copy.
  const o = await open(f);
  try {
    await enter(f, o);
    await o.reg.getByRole('button', { name: 'Add evidence' }).click(); await o.reg.locator('[name=category]').waitFor();
    await o.reg.locator('[name=category]').selectOption('licence'); await o.reg.locator('[name=status]').selectOption('declared');
    await o.reg.locator('[name=issuer]').fill('<b>Bad</b>');
    await o.reg.getByRole('button', { name: 'Save', exact: true }).click();
    await o.reg.getByRole('alert').waitFor();
    out.metadataValidation = { alert: await o.reg.getByRole('alert').innerText(), retry: await o.reg.getByRole('button', { name: 'Retry', exact: true }).count() };
    await o.reg.getByRole('button', { name: 'Close' }).click().catch(() => {});
    await o.page.goto(f.server.base + '/saas/workspace.html#workforce'); await o.reg.locator('.row-card').first().waitFor();
    await o.reg.getByRole('button', { name: 'View record' }).first().click(); await o.reg.locator('dl').waitFor();
    await o.reg.getByRole('button', { name: 'Revise evidence' }).click(); await o.reg.locator('[name=status]').selectOption('declared');
    await o.reg.locator('[name=issuer]').fill('Editor Board'); await o.reg.locator('[name=maskedReference]').fill('****Z9');
    const first = body(await f.api(route + '?limit=1'));
    await f.api(route, { method: 'POST', body: JSON.stringify({ action: 'revise', evidenceId: first.items[0].evidence_id, expectedRevision: 1, metadata: { status: 'declared', method: 'owner_attestation', issuer: 'Concurrent Board' } }) });
    await o.reg.getByRole('button', { name: 'Save', exact: true }).click(); await o.reg.getByRole('alert').waitFor();
    out.staleCommand = { alert: await o.reg.getByRole('alert').innerText(), reloadLatest: await o.reg.getByRole('button', { name: 'Reload latest' }).count(), retry: await o.reg.getByRole('button', { name: 'Retry', exact: true }).count() };
  } finally { await o.ctx.close(); }
  note('C', out);
  assert.equal(out.metadataValidation.alert, INVALID_METADATA); assert.equal(out.metadataValidation.retry, 0);
  assert.match(out.staleCommand.alert, /changed\. Reload it before editing again\./); assert.equal(out.staleCommand.reloadLatest, 1); assert.equal(out.staleCommand.retry, 0);
});

test('D private-state protection across logout, workspace change, real owner-authority loss and leaving Workforce, for delayed invalid and delayed recovery responses', async t => {
  const f = await fixture(t);
  await f.lang('en');
  const out = {};
  const boundaries = {
    logout: async o => o.page.evaluate(() => { document.getElementById('logout').click(); }),
    workspaceChange: async o => o.page.evaluate(() => { window.GDS_SESSION = { ...window.GDS_SESSION, c03_owner_register: false, organisation: { id: 'different-workspace' } }; window.dispatchEvent(new Event('superpro:workspace-ready')); }),
    ownerAuthorityLoss: async (o, fx) => { fx.db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?").run(fx.owner.org, fx.owner.uid); await o.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await o.page.waitForFunction(() => (window.GDS_SESSION?.user?.role || window.GDS_SESSION?.role) !== 'owner' || document.querySelector('#owner-evidence-register')?.hidden, null, { timeout: 10000 }).catch(() => {}); },
    leaveWorkforce: async o => o.page.evaluate(() => { location.hash = '#dashboard'; }),
  };
  for (const [name, cross] of Object.entries(boundaries)) {
    for (const phase of ['delayedInvalid', 'delayedRecovery']) {
      const o = await open(f);
      try {
        await enter(f, o);
        let release, held; const gate = new Promise(r => { release = r; }); const holding = new Promise(r => { held = r; });
        const after = { listRequestsStartedAfterBoundary: 0 }; let boundaryAt = Infinity;
        await o.page.route(u => u.pathname === route, async r => {
          const u = new URL(r.request().url()), withCursor = !!u.searchParams.get('cursor');
          if (Date.now() >= boundaryAt) after.listRequestsStartedAfterBoundary++;
          if (withCursor) { const [id, sig] = u.searchParams.get('cursor').split('.'); u.searchParams.set('cursor', id + '.' + (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1)); if (phase === 'delayedInvalid') { held(); await gate; } return r.continue({ url: u.toString() }).catch(() => {}); }
          if (phase === 'delayedRecovery') { held(); await gate; }
          return r.continue().catch(() => {});
        });
        await o.reg.getByRole('button', { name: 'Next page' }).click();
        await holding;
        boundaryAt = Date.now();
        await cross(o, f);
        await idle(300);
        release();
        await idle(2000);
        const text = await o.page.evaluate(() => document.querySelector('#owner-evidence-register')?.innerText ?? '').catch(() => '');
        out[name + '/' + phase] = { url: o.page.url().replace(f.server.base, ''), registerHtml: await o.reg.innerHTML().then(h => h.length).catch(() => 0), rows: await ids(o.page).count().catch(() => 0),
          recoveryMessageShown: text.includes(EXPIRED.en), listRequestsStartedAfterBoundary: after.listRequestsStartedAfterBoundary, totalList: o.log.list.map(x => (x.cursor ? 'cursor' : 'cursor-free')), pageErrors: o.log.pageErrors };
      } finally {
        f.db.prepare("UPDATE memberships SET role='owner' WHERE organisation_id=? AND user_id=?").run(f.owner.org, f.owner.uid);
        await o.ctx.close();
      }
    }
  }
  note('D', out);
  for (const [k, v] of Object.entries(out)) {
    assert.equal(v.rows, 0, k); assert.equal(v.recoveryMessageShown, false, k); assert.deepEqual(v.pageErrors, [], k);
    // After the boundary no new list request may begin: a delayed invalid response must not start recovery.
    assert.equal(v.listRequestsStartedAfterBoundary, 0, k);
    if (k.endsWith('delayedInvalid')) assert.deepEqual(v.totalList, ['cursor-free', 'cursor'], k);
    else assert.deepEqual(v.totalList, ['cursor-free', 'cursor', 'cursor-free'], k);
  }
});

test('E recovery message in English, Hindi, Urdu, Arabic and English fallback with direction preserved', async t => {
  const f = await fixture(t, 12);
  const out = {};
  for (const locale of ['en', 'hi', 'ur', 'ar', 'ja']) {
    assert.ok((await f.lang(locale)).status < 300);
    const o = await open(f);
    try {
      await enter(f, o);
      const firstPage = body(await f.api(route + '?limit=10'));
      const stale = f.foreignProcessCursor(firstPage.nextCursor.split('.')[0]);
      const sink = []; await substitute(o, u => u.pathname === route && !!u.searchParams.get('cursor'), stale, sink);
      await o.reg.getByRole('button', { name: NEXT[locale], exact: true }).click();
      await o.reg.getByText(EXPIRED[locale], { exact: true }).waitFor({ timeout: 10000 });
      out[locale] = { realRefusal: sink.map(x => x.status), dir: await o.reg.getAttribute('dir'), lang: await o.page.evaluate(() => document.documentElement.lang), rows: await ids(o.page).count(), overflow: await o.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), alertText: await o.reg.getByRole('alert').innerText() };
      if (SHOTS) await o.reg.screenshot({ path: `${SHOTS}/recovered-${locale}.png` });
    } finally { await o.ctx.close(); }
  }
  note('E', out);
  for (const [k, v] of Object.entries(out)) { assert.equal(v.dir, ['ur', 'ar'].includes(k) ? 'rtl' : 'ltr', k); assert.equal(v.rows, 10, k); assert.ok(v.overflow <= 1, k); assert.equal(v.alertText, EXPIRED[k], k); }
});

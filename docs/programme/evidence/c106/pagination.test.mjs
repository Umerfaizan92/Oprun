// CP106 targeted successor. Synthetic real-server fixture adapted from CP105.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';
import { installC03Schema } from '../../../../src/c03-schema.js';

const route = '/api/saas/c03/evidence';
const XSS = '<img src=x onerror="window.__c105xss=1">Repairs & "Checks"';
const declared = { status: 'declared', method: 'owner_attestation', issuer: 'Synthetic Licensing Board', maskedReference: '****Q7', issuedOn: '2024-02-29', effectiveOn: '2024-03-01', expiresOn: '2028-02-28', conditionCodes: ['scope_limited'] };
const activity = label => ({ key: 'repairs', label, pack_key: 'repair-pack', operating_context: { version: 1, declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'evidence', locations: [{ code: 'Main depot', mode: 'premises', state: 'reported', country: 'AU', region: 'WA' }] }, readiness: 'evidence_required', review: 'owner_reviewed', authorisation: 'unverified' } });
let browser;
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.C106_CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage'] }); });
test.after(() => browser?.close());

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
  if (enabled) for (let i = 0; i < records; i++) assert.ok((await post({ action: 'create', subject: i % 3 ? { kind: 'organisation' } : { kind: 'worker', workerId: wid }, category: ['licence', 'insurance', 'training', 'competency'][i % 4], configRevision: 1, metadata: i % 2 ? declared : { status: 'not_supplied', method: 'none' } })).evidence_id);
  const lang = locale => server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale } });
  return { server, owner, lang };
}
async function open(f, actor = f.owner, opts = {}) {
  const ctx = await ownerContext(browser, f.server, actor, opts);
  const page = await ctx.newPage();
  return { ctx, page, reg: page.locator('#owner-evidence-register') };
}
const invalidPage = { status: 400, json: { code: 'C03_INVALID_PAGE' } };
const listing = '**' + route + '?*';
const expired = 'The list position expired. Showing the first page.';
const rows = reg => reg.locator('.row-card');
const next = reg => reg.getByRole('button', { name: 'Next page' });
const first = reg => reg.getByRole('button', { name: 'First page' });
async function enter(f, page, reg) {
  await page.goto(f.server.base + '/saas/workspace.html#workforce');
  await rows(reg).first().waitFor();
}

for (const later of [false, true]) {
  test(`C1-UI-01 invalid cursor on page ${later ? 2 : 1}, recovery and subsequent pagination`, async t => {
    const f = await fixture(t, { records: 23 });
    const {ctx,page,reg} = await open(f); t.after(() => ctx.close());
    const seen = [];
    const rejected = 'expired-c106-cursor';
    await page.route(listing, async r => {
      seen.push(new URL(r.request().url()).searchParams.get('cursor'));
      if (seen.length=== (later?2:1)){
        const response=await r.fetch();
        const json=await response.json();
        await r.fulfill({response,json:{...json,nextCursor:rejected}});
      } else await r.continue();
    });
    await enter(f,page,reg);
    if (later) {
      await next(reg).click();
      await first(reg).and(reg.locator(':enabled')).waitFor();
    }
    const requestsBefore=seen.length;
    const refusal=page.waitForResponse(response=>response.url().includes('cursor='+rejected));
    await next(reg).click();
    assert.equal((await refusal).status(),400);
    await reg.getByText(expired, {exact:true}).waitFor();
    assert.equal(await rows(reg).count(),10);
    assert.ok(await first(reg).isDisabled());
    assert.deepEqual(seen.slice(requestsBefore),[rejected,null]);
    await next(reg).click();
    await first(reg).and(reg.locator(':enabled')).waitFor();
    assert.equal(seen.length,requestsBefore+3);
    assert.ok(seen.at(-1));
    assert.notEqual(seen.at(-1),rejected);
  });
}

test('C1-UI-01 failed recovery makes exactly one first-page request and offers deliberate Retry', async t => {
  const f = await fixture(t);
  const {ctx,page,reg} = await open(f); t.after(() => ctx.close());
  await enter(f,page,reg);
  const seen=[];
  await page.route(listing, async r => {
    seen.push(new URL(r.request().url()).searchParams.has('cursor'));
    if (seen.length <= 2) await r.fulfill(invalidPage);
    else await r.continue();
  });
  await next(reg).click();
  await reg.getByText('The request failed. Try again.',{exact:true}).waitFor();
  assert.deepEqual(seen,[true,false]);
  assert.equal(await rows(reg).count(),0);
  assert.ok(await next(reg).isDisabled());
  await reg.getByRole('button',{name:'Retry',exact:true}).click();
  await rows(reg).first().waitFor();
  assert.ok(await next(reg).isEnabled());
  assert.deepEqual(seen,[true,false,false]);
  await reg.getByRole('button',{name:'Add evidence'}).click();
  await reg.getByRole('button',{name:'Save',exact:true}).click();
  await reg.getByText('Check the evidence fields and dates.',{exact:true}).waitFor();
  assert.deepEqual(seen,[true,false,false]);
});

for (const cause of ['logout','workspace','role','leave','late-navigation']) {
  test(`C1-UI-01 discards stale results on ${cause}`,async t=>{
    const f=await fixture(t);
    const {ctx,page,reg}=await open(f); t.after(()=>ctx.close());
    await enter(f,page,reg);
    let release;
    const wait=new Promise(resolve=>{release=resolve});
    let started;
    const intercepted=new Promise(resolve=>{started=resolve});
    let completed;
    const delivered=new Promise(resolve=>{completed=resolve});
    let count=0;
    await page.route(listing,async r=>{
      count++;
      if (count===1 && cause!=='late-navigation') return r.fulfill(invalidPage);
      if (count>2) return r.continue();
      started();
      await wait;
      try {
        if(cause==='late-navigation') await r.fulfill(invalidPage);
        else await r.fulfill({json:{items:[{category:'insurance',kind:'organisation',status:'declared',revision:98765}],nextCursor:null}});
      } catch(error) {
        if(cause!=='logout') throw error;
      } finally {completed()}
    });
    await next(reg).click();
    await intercepted;
    if(cause==='logout'){
      const cleared=await page.evaluate(()=>{
        document.getElementById('logout').click();
        const root=document.getElementById('owner-evidence-register');
        return root.hidden && !root.childNodes.length;
      });
      assert.ok(cleared);
    } else if(cause==='leave'||cause==='late-navigation'){
      await page.evaluate(()=>{location.hash='#dashboard'});
      await reg.waitFor({state:'hidden'});
    } else {
      await page.evaluate(event=>{
        if (event==='superpro:access-changed') window.GDS_SESSION.user.role='manager';
        else window.GDS_SESSION={...window.GDS_SESSION,c03_owner_register:false,organisation:{id:'different-workspace'}};
        window.dispatchEvent(new Event(event));
      },cause==='role'?'superpro:access-changed':'superpro:workspace-ready');
      await reg.waitFor({state:'hidden'});
    }
    release();
    await delivered;
    if(cause==='logout') await page.waitForURL(url=>url.pathname==='/');
    else {
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await reg.innerHTML(),'');
    }
    assert.equal(count,cause==='late-navigation'?1:2);
  });
}

test('C1-UI-01 recovery copy in Hindi, Urdu, Arabic and English fallback',async t=>{
  const f=await fixture(t);
  for(const [locale,nextLabel,copy] of [
    ['hi','अगला पृष्ठ','सूची में आपकी पिछली स्थिति की समय-सीमा समाप्त हो गई। पहला पृष्ठ दिखाया जा रहा है।'],
    ['ur','اگلا صفحہ','فہرست میں آپ کی پچھلی جگہ کی میعاد ختم ہو گئی۔ پہلا صفحہ دکھایا جا رہا ہے۔'],
    ['ar','الصفحة التالية','انتهت صلاحية موضعك في القائمة. تُعرض الآن الصفحة الأولى.'],
    ['ja','Next page',expired],
  ]){
    assert.equal((await f.lang(locale)).status,200);
    const {ctx,page,reg}=await open(f);
    try {
      await enter(f,page,reg);
      await page.route('**'+route+'?*cursor=*',r=>r.fulfill(invalidPage));
      await reg.getByRole('button',{name:nextLabel,exact:true}).click();
      await reg.getByText(copy,{exact:true}).waitFor();
      assert.equal(await reg.getAttribute('dir'),['ur','ar'].includes(locale)?'rtl':'ltr');
    } finally {await ctx.close()}
  }
});

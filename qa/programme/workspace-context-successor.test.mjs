import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import Database from 'better-sqlite3';
import {chromium} from 'playwright';
import {startServer} from '../../scripts/test-server.mjs';
import {ownerContext,seedOwner} from '../../scripts/visual/session.mjs';

test('workspace switch retires the document and keeps old requests bound to their original tenant',async()=>{
  const key='superpro_active_organisation';
  const storage=new Map([[key,'business-a']]);
  const effects=[];
  const calls=[];
  const window=new EventTarget();
  window.addEventListener('superpro:context-invalidated',event=>{
    assert.ok(event instanceof Event);
    effects.push(['invalidate',storage.get(key)]);
  });
  window.fetch=async(input,options)=>{
    const org=new Headers(options?.headers).get('X-Organisation-Id');
    calls.push({input,org});
    return {ok:org!=='forbidden',json:async()=>({organisation:{id:org==='wrong-response'?'other':org}})};
  };
  vm.runInNewContext(readFileSync(new URL('../../saas/workspace-context.js',import.meta.url),'utf8'),{
    window,Event,URL,Request,Headers,
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    history:{replaceState(_state,_title,url){ effects.push(['history',url]); }},
    location:{href:'http://127.0.0.1/saas/workspace.html',origin:'http://127.0.0.1',reload(){ effects.push(['reload',storage.get(key)]); }},
  });
  const api=window.SuperProWorkspaceContext;
  await assert.rejects(api.switchTo('forbidden'),/no longer have access/);
  await assert.rejects(api.switchTo('wrong-response'),/could not be verified/);
  assert.equal(storage.get(key),'business-a');
  assert.deepEqual(effects,[]);
  await api.switchTo('business-b');
  assert.deepEqual(effects,[['invalidate','business-a'],['history','workspace.html#dashboard'],['reload','business-b']]);
  assert.deepEqual(calls.at(-1),{input:'/api/saas/me',org:'business-b'});
  await window.fetch('/api/saas/work-orders',{method:'POST'});
  assert.deepEqual(calls.at(-1),{input:'/api/saas/work-orders',org:'business-a'});
  assert.throws(()=>api.bind('business-b'),/Workspace selection mismatch/);
});

test('real workspace reload isolates tenants and discards an invalidated response',{timeout:60000},async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  console.log('Pinned Chromium',browser.version(),process.version);
  const a=await seedOwner(server,{email:'context-a@example.test'});
  const b=await seedOwner(server,{email:'context-b@example.test'});
  const denied=await seedOwner(server,{email:'context-denied@example.test'});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  const addMembership=db.prepare('INSERT INTO memberships(organisation_id,user_id,role,created_at,status) VALUES (?,?,?,?,?)');
  const now=new Date().toISOString();
  addMembership.run(b.org,a.uid,'owner',now,'active');
  const context=await ownerContext(browser,server,a);
  const page=await context.newPage();
  const endpoint='**/api/saas/workspace-configuration';
  const key='superpro_active_organisation';
  const config=label=>({revision:1,configuration:{activities:[{key:'fixture',label}]}});
  const workspace=server.base+'/saas/workspace.html#today/home';
  await page.route(endpoint,route=>{
    const org=route.request().headers()['x-organisation-id'];
    assert.ok([a.org,b.org].includes(org));
    return route.fulfill({json:config(org===a.org?'Business A fixture':'Business B fixture')});
  });
  await page.goto(workspace);
  const activities=page.locator('#signature-activities');
  await activities.getByText('Business A fixture',{exact:true}).waitFor();
  const reject=id=>page.evaluate(async org=>{
    try { await window.SuperProWorkspaceContext.switchTo(org); return false; }
    catch { return true; }
  },id);
  assert.equal(await reject(denied.org),true);
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),key),a.org);

  await page.evaluate(()=>window.addEventListener('superpro:context-invalidated',event=>{
    sessionStorage.setItem('fixture-switch-event',String(event instanceof Event));
  },{once:true}));
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(id=>window.SuperProWorkspaceContext.switchTo(id),b.org),
  ]);
  await page.waitForFunction(id=>window.GDS_SESSION?.organisation?.id===id,b.org);
  await activities.getByText('Business B fixture',{exact:true}).waitFor();
  assert.equal(await activities.getByText('Business A fixture',{exact:true}).count(),0);
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),key),b.org);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('fixture-switch-event')),'true');
  db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(a.org,a.uid);
  assert.equal(await reject(a.org),true);
  assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),key),b.org);

  await page.unroute(endpoint);
  const started=Promise.withResolvers();
  const release=Promise.withResolvers();
  await page.route(endpoint,async route=>{
    started.resolve();
    await release.promise;
    await route.fulfill({json:config('Stale fixture activity')});
  });
  try {
    await page.reload({waitUntil:'domcontentloaded'});
    await started.promise;
    const response=page.waitForResponse(r=>r.url().endsWith('/api/saas/workspace-configuration'));
    await page.evaluate(()=>window.SuperProWorkspaceContext.clear());
    assert.equal(await page.evaluate(k=>sessionStorage.getItem(k),key),null);
    release.resolve();
    await (await response).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await activities.locator('li').count(),0);
    assert.equal(await activities.getByText('Stale fixture activity',{exact:true}).count(),0);
  } finally { release.resolve(); }
});

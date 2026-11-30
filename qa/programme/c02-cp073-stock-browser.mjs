import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const historical=process.argv.includes('--historical');
const server=await startServer();
const db=new Database(server.dbPath);
let browser;
try {
  const owner=await seedOwner(server,{email:'stock-retry@cp073.example.test'});
  const post=(path,body)=>server.call('POST',path,{cookie:owner.cookie,body,headers:{'Idempotency-Key':randomUUID()}});
  const item=(await post('/api/saas/stock/items',{name:'Retry test stock',unit:'kg',cost:2})).json.id;
  const itemPath='/api/saas/stock/items/'+item;
  const movePath=itemPath+'/move';
  assert.equal((await post(movePath,{kind:'in',qty:1,unit_cost:2})).status,201);
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  installC02Schema(db);
  assert.equal((await post(itemPath+'/operations',{action:'enroll',unit:'kg',quantumAtoms:1000000})).status,201);
  browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  await context.addCookies([{name:'fp_session',value:owner.token,url:server.base}]);
  await context.addInitScript(slug=>{
    localStorage.setItem('gds-tour-'+slug,'done');
    const get=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key){return /^superpro_release_seen:/.test(key) ? '1' : get.call(this,key);};
  },owner.slug);
  const page=await context.newPage();
  await page.goto(server.base+'/saas/workspace.html#customers/stock');
  const dialog=page.locator('#stock-move-dialog');
  const save=dialog.locator('button[value=save]');
  const pending=()=>page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith(movePath));
  const open=async quantity=>{
    await page.getByRole('button',{name:'Update stock',exact:true}).click();
    await dialog.locator('select[name=kind]').selectOption('waste');
    await dialog.locator('input[name=qty]').fill(quantity);
  };
  await open('2');
  let response=pending();
  await save.click();
  const refusal=await response;
  assert.equal(refusal.status(),409);
  assert.equal((await post(movePath,{kind:'in',qty:3,unit_cost:2})).status,201);
  response=pending();
  await save.click();
  const retry=await response;
  const idempotency=r=>r.request().headers()['idempotency-key'];
  if (historical) {
    assert.equal(retry.status(),409);
    assert.equal(idempotency(refusal),idempotency(retry));
    assert.equal(db.prepare("SELECT COUNT(*) FROM stock_moves WHERE item_id=? AND kind='waste'").pluck().get(item),0);
    console.log('HISTORICAL: same-dialog key replayed the definitive stock refusal after replenishment');
  } else {
    assert.equal(retry.status(),201);
    assert.notEqual(idempotency(refusal),idempotency(retry));
    await dialog.waitFor({state:'hidden'});
    await open('1');
    let lostKey;
    const lostResponse=page.waitForEvent('requestfailed',r=>r.url().endsWith(movePath));
    await page.route('**'+movePath,async route=>{
      lostKey=route.request().headers()['idempotency-key'];
      const result=await route.fetch();
      assert.equal(result.status(),201);
      await route.abort('failed');
    },{times:1});
    await save.click();
    await lostResponse;
    response=pending();
    await save.click();
    const replay=await response;
    assert.equal(replay.status(),201);
    assert.equal(idempotency(replay),lostKey);
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(db.prepare("SELECT qty FROM stock_moves WHERE item_id=? AND kind='waste' ORDER BY rowid").pluck().all(item),[-2,-1]);
    console.log('PASS same-dialog retry after refusal uses a new key; lost response replays without a duplicate movement');
  }
} finally {
  await browser?.close();
  db.close();
  await server.stop();
}

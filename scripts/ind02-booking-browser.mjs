import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Database from 'better-sqlite3';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {ownerContext,seedOwner} from './visual/session.mjs';

const server=await startServer();
let browser,db;
try {
  browser=await chromium.launch();
  assert.equal(browser.version(),'151.0.7922.34');
  const owner=await seedOwner(server), now=new Date().toISOString();
  db=new Database(server.dbPath);
  for (const width of [1280,390]) {
    const quote=randomUUID(),title='Accepted fixture '+width;
    db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,title,status,amount_cents,revision,created_by,created_at,updated_at)
      VALUES (?,?,'quote',?,'accepted',12345,1,?,?,?)`).run(quote,owner.org,title,owner.uid,now,now);
    const context=await ownerContext(browser,server,owner,{viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    try {
      const page=await context.newPage(), keys=[];
      await page.route('**/api/saas/pipeline/quotes/'+quote+'/book',async route=>{
        keys.push(route.request().headers()['idempotency-key']);
        if(keys.length===1){
          const response=await route.fetch();
          assert.equal(response.status(),201);
          await route.abort();
        } else await route.continue();
      });
      await page.goto(server.base+'/saas/workspace.html#work/quotes');
      const card=page.locator('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
      await card.getByRole('button',{name:'Book the job',exact:true}).click();
      await card.locator('input[name=start_at]').fill('2030-04-01T09:00');
      const submit=card.getByRole('button',{name:'Create booking and job',exact:true});
      await submit.click();
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Create booking and job'&&!b.disabled));
      const response=page.waitForResponse(r=>r.url().endsWith('/'+quote+'/book')&&r.status()===201);
      await submit.click();
      await response;
      assert.equal(keys.length,2);
      assert.match(keys[0],/^[0-9a-f-]{36}$/i);
      assert.equal(keys[0],keys[1]);
      assert.equal(db.prepare("SELECT COUNT(*) n FROM tenant_documents WHERE source_id=? AND kind='booking'").get(quote).n,1);
      console.log(width+'px owner booking lost-response replay passed');
    } finally {await context.close();}
  }
} finally {db?.close(); await browser?.close(); await server.stop();}

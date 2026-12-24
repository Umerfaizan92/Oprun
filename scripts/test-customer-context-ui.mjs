import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import Database from 'better-sqlite3';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {seedOwner,ownerContext} from './visual/session.mjs';

const evidence=process.env.OPRUN_EVIDENCE;
assert.ok(evidence);

const s=await startServer({
  JOBS_DISABLED:'1',
  PLATFORM_RECEIPT_DISPATCH:'0'
});

let browser;
const results=[];

try{
  const owner=await seedOwner(s,{
    business:'Synthetic CRM Security',
    email:'crm-security@example.test'
  });

  const id=randomUUID();
  const name='Synthetic Confidential Customer';
  const now=new Date().toISOString();
  const db=new Database(s.dbPath);

  try{
    db.prepare(`
      INSERT INTO tenant_customers
      (id,organisation_id,name,email,status,
       created_by_user_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)
    `).run(
      id,owner.org,name,
      'confidential@example.test',
      'current',owner.uid,now,now
    );
  }finally{
    db.close();
  }

  browser=await chromium.launch({
    headless:true,
    ...(process.env.CHROMIUM_PATH &&
        fs.existsSync(process.env.CHROMIUM_PATH)
      ? {executablePath:process.env.CHROMIUM_PATH}
      : {}),
    args:['--no-sandbox']
  });

  async function run(nameOfTest,fn){
    const ctx=await ownerContext(browser,s,owner,{
      viewport:{width:1440,height:1000}
    });

    const page=await ctx.newPage();
    const errors=[];

    page.on('pageerror',e=>errors.push(e.message));

    try{
      await page.goto(
        s.base+'/saas/workspace.html#today/home',
        {waitUntil:'domcontentloaded'}
      );

      await page.locator('#lx-command-deck')
        .waitFor({state:'visible',timeout:30000});

      await page.evaluate(()=>{
        location.hash='customers/directory';
      });

      await page.locator('#customers-view')
        .waitFor({state:'visible'});

      await page.locator('#cust-list .cust-row')
        .filter({hasText:name})
        .waitFor({state:'visible'});

      await fn(page);

      assert.deepEqual(errors,[]);

      results.push({name:nameOfTest,passed:true});
      console.log('PASS',nameOfTest);

    }catch(e){
      results.push({
        name:nameOfTest,
        passed:false,
        error:e.message
      });

      console.log('FAIL',nameOfTest,e.message);

      await page.screenshot({
        path:path.join(
          evidence,'failure-'+results.length+'.png'
        )
      }).catch(()=>{});

    }finally{
      await ctx.close();
    }
  }

  async function invalidate(page){
    await page.evaluate(()=>{
      window.dispatchEvent(
        new Event('superpro:context-invalidated')
      );
    });
  }

  async function assertCleared(page){
    const state=await page.evaluate(()=>({
      metrics:[...document.querySelectorAll(
        '.cust-metric strong'
      )].map(e=>e.textContent),

      rows:document.querySelectorAll(
        '#cust-list .cust-row'
      ).length,

      detail:document.querySelector(
        '#cust-detail'
      )?.textContent||'',

      dialog:document.querySelector(
        '#cust-dialog'
      )?.open,

      media:document.querySelector(
        '#jobmedia-dialog'
      )?.open
    }));

    assert.deepEqual(
      state.metrics,['—','—','—','—']
    );

    assert.equal(state.rows,0);
    assert.equal(state.detail,'');
    assert.equal(state.dialog,false);
    assert.equal(state.media,false);
  }

  function deferred(){
    let resolve;
    const promise=new Promise(r=>resolve=r);
    return {promise,resolve};
  }

  async function deadline(promise,label){
    let timer;
    try{
      return await Promise.race([
        promise,
        new Promise((_,reject)=>{
          timer=setTimeout(()=>{
            reject(new Error(label+' timed out'));
          },15000);
        })
      ]);
    }finally{
      clearTimeout(timer);
    }
  }

  await run(
    'Directory and metrics cleared on context invalidation',
    async page=>{
      await invalidate(page);
      await assertCleared(page);
    }
  );

  await run(
    'Open customer profile cleared on context invalidation',
    async page=>{
      await page.locator('#cust-list .cust-row')
        .filter({hasText:name}).click();

      await page.locator('.cust-profile-hero')
        .waitFor({state:'visible'});

      await invalidate(page);
      await assertCleared(page);
    }
  );

  await run(
    'Open edit dialog and customer form cleared',
    async page=>{
      await page.locator('#cust-list .cust-row')
        .filter({hasText:name}).click();

      await page.locator('.cust-profile-edit')
        .click();

      await page.locator('#cust-dialog[open]')
        .waitFor({state:'visible'});

      await invalidate(page);
      await assertCleared(page);

      assert.equal(
        await page.locator(
          '#cust-form input[name="name"]'
        ).inputValue(),''
      );
    }
  );

  await run(
    'Delayed directory response cannot restore retired context',
    async page=>{
      const captured=deferred();
      const release=deferred();
      const delivered=deferred();

      await page.route(
        '**/api/saas/customers?*',
        async route=>{
          try{
            const response=await route.fetch();
            captured.resolve();
            await release.promise;
            await route.fulfill({response});
            delivered.resolve();
          }catch(e){
            captured.resolve();
            delivered.resolve(e);
          }
        }
      );

      try{
        await page.locator('#cust-search')
          .fill('Confidential');

        await deadline(
          captured.promise,'Directory capture'
        );

        await invalidate(page);
        await assertCleared(page);

        release.resolve();

        const error=await deadline(
          delivered.promise,'Directory delivery'
        );

        assert.equal(error,undefined);

        await page.waitForTimeout(500);
        await assertCleared(page);

      }finally{
        release.resolve();
      }
    }
  );

  await run(
    'Delayed customer detail cannot restore retired context',
    async page=>{
      const captured=deferred();
      const release=deferred();
      const delivered=deferred();

      await page.route(
        '**/api/saas/customers/'+id,
        async route=>{
          try{
            const response=await route.fetch();
            captured.resolve();
            await release.promise;
            await route.fulfill({response});
            delivered.resolve();
          }catch(e){
            captured.resolve();
            delivered.resolve(e);
          }
        }
      );

      try{
        await page.locator('#cust-list .cust-row')
          .filter({hasText:name}).click();

        await deadline(
          captured.promise,'Detail capture'
        );

        await invalidate(page);
        await assertCleared(page);

        release.resolve();

        const error=await deadline(
          delivered.promise,'Detail delivery'
        );

        assert.equal(error,undefined);

        await page.waitForTimeout(500);
        await assertCleared(page);

      }finally{
        release.resolve();
      }
    }
  );

  await run(
    'Failed directory request never displays fabricated zeros',
    async page=>{
      await page.route(
        '**/api/saas/customers?*',
        route=>route.fulfill({
          status:503,
          contentType:'application/json',
          body:JSON.stringify({
            error:'Synthetic service unavailable'
          })
        })
      );

      await page.locator('#cust-search')
        .fill('Confidential');

      await page.waitForFunction(()=>{
        return document.querySelector(
          '#cust-intel-status'
        )?.textContent.includes('unavailable');
      });

      assert.deepEqual(
        await page.locator(
          '.cust-metric strong'
        ).allTextContents(),
        ['—','—','—','—']
      );

      assert.equal(
        await page.locator('#cust-list .cust-row')
          .count(),0
      );
    }
  );

  const summary={
    expected:6,
    completed:results.length,
    passed:results.filter(r=>r.passed).length,
    failed:results.filter(r=>!r.passed).length
  };

  fs.writeFileSync(
    path.join(evidence,'context-results.json'),
    JSON.stringify({summary,results},null,2)
  );

  console.log(
    'CRM CONTEXT SUMMARY',
    JSON.stringify(summary)
  );

  assert.equal(summary.completed,6);
  assert.equal(summary.passed,6);

}finally{
  if(browser)await browser.close();
  await s.stop();
}

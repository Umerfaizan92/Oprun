import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner,ownerContext } from './visual/session.mjs';

const evidence=process.env.OPRUN_EVIDENCE;
assert.ok(evidence,'Evidence directory required');

fs.mkdirSync(evidence,{recursive:true});

const s=await startServer({
  JOBS_DISABLED:'1',
  PLATFORM_RECEIPT_DISPATCH:'0'
});

let browser;
const results=[];

try {
  const owner=await seedOwner(s,{
    business:'Synthetic CRM Qualification',
    email:'crm-visual@example.test'
  });

  const db=new Database(s.dbPath);
  const now=new Date().toISOString();

  const fixtures=[
    ['Harbour Engineering','current'],
    ['Atlas Commercial Services','current'],
    ['Northstar Industries','lead'],
    ['Pacific Logistics','past'],
    ['International Infrastructure and Commercial Maintenance Services','lead']
  ];

  try{
    const insert=db.prepare(`
      INSERT INTO tenant_customers
      (id,organisation_id,name,email,phone,address,
       status,notes,created_by_user_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `);

    db.transaction(()=>{
      fixtures.forEach(([name,status],i)=>{
        insert.run(
          randomUUID(),owner.org,name,
          'synthetic'+i+'@example.test',
          '040000000'+i,
          'Synthetic business address '+i,
          status,
          'Synthetic customer qualification record.',
          owner.uid,now,now
        );
      });
    })();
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

  const configs=[
    ['desktop',1440,1000],
    ['tablet',768,1024],
    ['mobile',390,844],
    ['compact',320,640]
  ];

  for(const [device,width,height] of configs){
    for(const theme of ['dark','light']){
      const label=device+'-'+theme;
      const result={
        label,width,height,theme,
        findings:[],errors:[]
      };

      const ctx=await ownerContext(browser,s,owner,{
        viewport:{width,height},
        deviceScaleFactor:1,
        isMobile:width<600,
        hasTouch:width<600
      });

      const page=await ctx.newPage();

      page.on('pageerror',e=>{
        result.errors.push(e.message);
      });

      try{
        await page.goto(
          s.base+'/saas/workspace.html#today/home',
          {waitUntil:'domcontentloaded'}
        );

        await page.locator('#lx-command-deck')
          .waitFor({state:'visible',timeout:30000});

        if(await page.locator('html')
          .getAttribute('data-theme')!==theme){

          const direct=page.locator(
            `.appearance-segmented [data-appearance="${theme}"]:visible`
          ).first();

          if(await direct.count()){
            await direct.click();
          }else{
            await page.locator(
              '#workspace .theme-toggle:visible'
            ).first().click();

            const dialog=page.locator(
              'dialog.workspace-appearance[open]'
            );

            await dialog.locator(
              `input[name="appearance"][value="${theme}"]`
            ).check();

            await dialog.getByRole('button',{
              name:'Done',exact:true
            }).click();
          }
        }

        await page.waitForFunction(
          t=>document.documentElement.dataset.theme===t,
          theme
        );

        await page.evaluate(()=>{
          location.hash='customers/directory';
        });

        await page.locator('#customers-view')
          .waitFor({state:'visible',timeout:20000});

        await page.waitForFunction(()=>{
          return document.querySelector(
            '[data-cust-metric="total"] strong'
          )?.textContent==='5';
        });

        const metrics=await page.locator(
          '.cust-metric strong'
        ).allTextContents();

        assert.deepEqual(metrics,['5','2','2','1']);

        result.metrics=metrics;

        await page.evaluate(()=>document.fonts.ready);

        await page.screenshot({
          path:path.join(evidence,label+'-directory.png')
        });

        await page.locator('#cust-search')
          .fill('Harbour Engineering');

        await page.waitForFunction(()=>{
          const rows=document.querySelectorAll(
            '#cust-list .cust-row'
          );
          return rows.length===1 &&
            rows[0].textContent.includes('Harbour Engineering');
        });

        assert.deepEqual(
          await page.locator('.cust-metric strong')
            .allTextContents(),
          ['5','2','2','1']
        );

        await page.locator('#cust-list .cust-row')
          .first().click();

        await page.locator('.cust-profile-hero')
          .waitFor({state:'visible'});

        assert.match(
          await page.locator('.cust-profile-identity')
            .innerText(),
          /Harbour Engineering/
        );

        assert.equal(
          await page.locator('.cust-avatar-large')
            .innerText(),
          'HE'
        );

        await page.locator('.cust-profile-hero')
          .scrollIntoViewIfNeeded();

        await page.screenshot({
          path:path.join(evidence,label+'-profile.png')
        });

        await page.locator('.cust-profile-edit').click();

        await page.locator('#cust-dialog[open]')
          .waitFor({state:'visible'});

        assert.equal(
          await page.locator(
            '#cust-form input[name="name"]'
          ).inputValue(),
          'Harbour Engineering'
        );

        result.dialog=await page.locator(
          '#cust-dialog'
        ).evaluate(e=>{
          const r=e.getBoundingClientRect();
          return {
            width:r.width,height:r.height,
            fits:r.left>=-1 &&
              r.right<=innerWidth+1 &&
              r.top>=-1 &&
              r.bottom<=innerHeight+1
          };
        });

        assert.ok(result.dialog.fits,'Dialog overflow');

        await page.screenshot({
          path:path.join(evidence,label+'-edit.png')
        });

        await page.locator(
          '#cust-form button[value="cancel"]'
        ).click();

        await page.locator('#cust-search').fill('');
        await page.locator('#cust-status')
          .selectOption('lead');

        await page.waitForFunction(()=>{
          const rows=[...document.querySelectorAll(
            '#cust-list .cust-row'
          )];
          return rows.length===2 &&
            rows.every(r=>r.querySelector(
              '[data-status="lead"]'
            ));
        });

        await page.locator('#cust-list .cust-row')
          .filter({hasText:'International Infrastructure'})
          .click();

        await page.waitForFunction(()=>{
          return document.querySelector(
            '.cust-profile-identity h2'
          )?.textContent.includes(
            'International Infrastructure'
          );
        });

        result.layout=await page.evaluate(()=>{
          const root=document.querySelector(
            '#customers-view'
          );

          const nodes=[
            ...root.querySelectorAll(
              '.cust-intel-hero,.cust-metric,.cust-row,.cust-profile-hero,.cust-facts'
            )
          ];

          return {
            viewport:innerWidth,
            documentWidth:document.documentElement.scrollWidth,
            viewWidth:root.clientWidth,
            viewScrollWidth:root.scrollWidth,
            internalOverflow:nodes.filter(e=>
              e.scrollWidth>e.clientWidth+2
            ).map(e=>e.className)
          };
        });

        assert.ok(
          result.layout.documentWidth<=width+2,
          'Document horizontal overflow'
        );

        assert.ok(
          result.layout.viewScrollWidth<=
            result.layout.viewWidth+2,
          'Customer view horizontal overflow'
        );

        assert.deepEqual(
          result.layout.internalOverflow,[],
          'Customer component overflow'
        );

        await page.locator('#cust-search')
          .fill('No matching synthetic customer');

        await page.waitForFunction(()=>{
          return document.querySelector(
            '#cust-list'
          )?.textContent.includes('No matching customers');
        });

        assert.deepEqual(
          await page.locator('.cust-metric strong')
            .allTextContents(),
          ['5','2','2','1']
        );

        await page.locator('#cust-new').click();

        await page.locator('#cust-dialog[open]')
          .waitFor({state:'visible'});

        assert.equal(
          await page.locator(
            '#cust-form input[name="name"]'
          ).inputValue(),
          ''
        );

        await page.locator(
          '#cust-form button[value="cancel"]'
        ).click();

        assert.deepEqual(result.errors,[]);

        result.passed=true;

      }catch(e){
        result.passed=false;
        result.findings.push(e.message);

        await page.screenshot({
          path:path.join(evidence,label+'-failure.png')
        }).catch(()=>{});

      }finally{
        results.push(result);
        console.log('CRM CONFIG',JSON.stringify(result));
        await ctx.close();
      }
    }
  }

  const summary={
    expected:8,
    completed:results.length,
    passed:results.filter(r=>r.passed).length,
    failed:results.filter(r=>!r.passed).length,
    browserErrors:results.reduce(
      (n,r)=>n+r.errors.length,0
    )
  };

  fs.writeFileSync(
    path.join(evidence,'crm-results.json'),
    JSON.stringify({summary,results},null,2)
  );

  console.log('CRM VISUAL SUMMARY',JSON.stringify(summary));

  assert.equal(summary.completed,8);
  assert.equal(summary.passed,8);
  assert.equal(summary.browserErrors,0);

}finally{
  if(browser)await browser.close();
  await s.stop();
}

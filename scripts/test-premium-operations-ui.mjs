import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  randomUUID,randomBytes,createHash
} from 'node:crypto';
import Database from 'better-sqlite3';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {
  seedOwner,ownerContext
} from './visual/session.mjs';

const evidence=process.env.OPRUN_EVIDENCE;

assert.ok(evidence);

fs.mkdirSync(evidence,{recursive:true});

const s=await startServer({
  JOBS_DISABLED:'1',
  PLATFORM_RECEIPT_DISPATCH:'0'
});

let browser;
let db;

const results=[];

try{
  const owner=await seedOwner(s,{
    business:'Harbour Commercial Operations',
    email:'operations-owner@example.test'
  });

  db=new Database(s.dbPath);
  db.pragma('busy_timeout = 5000');

  const now=new Date().toISOString();

  const worker={
    uid:randomUUID(),
    id:randomUUID(),
    token:randomBytes(24).toString('hex'),
    slug:owner.slug,
    org:owner.org
  };

  worker.cookie='fp_session='+worker.token;

  db.transaction(()=>{
    db.prepare(`
      INSERT INTO users(
        id,email,full_name,password_hash,
        password_salt,created_at,updated_at
      ) VALUES(?,?,?,?,?,?,?)
    `).run(
      worker.uid,
      'operations-worker@example.test',
      'Synthetic Field Specialist',
      'x','x',now,now
    );

    db.prepare(`
      UPDATE users SET
        email_verified=1,phone_verified=1
      WHERE id=?
    `).run(worker.uid);

    db.prepare(`
      INSERT INTO memberships(
        organisation_id,user_id,role,created_at
      ) VALUES(?,?,'worker',?)
    `).run(owner.org,worker.uid,now);

    db.prepare(`
      INSERT INTO user_sessions(
        id,user_id,token_hash,expires_at,
        created_at,last_seen_at
      ) VALUES(?,?,?,?,?,?)
    `).run(
      randomUUID(),worker.uid,
      createHash('sha256')
        .update(worker.token).digest('hex'),
      new Date(Date.now()+3600000).toISOString(),
      now,now
    );

    db.prepare(`
      INSERT INTO workers(
        id,organisation_id,user_id,full_name,
        status,declared_work_status,
        approved_for_scheduling,
        work_rights_status,created_at,updated_at
      ) VALUES(
        ?,?,?,?,
        'active','australian_citizen',
        1,'verified',?,?
      )
    `).run(
      worker.id,owner.org,worker.uid,
      'Synthetic Field Specialist',now,now
    );

    db.prepare(`
      INSERT INTO worker_compliance_requirements(
        id,organisation_id,worker_id,
        requirement_code,category,label,
        required,status,verification_method,
        evidence_reference,verified_at,
        created_at,updated_at
      ) VALUES(
        ?,?,?,
        'synthetic_work_rights','work_rights',
        'Synthetic qualification evidence',
        1,'verified','authorised_review',
        'TEST-FIXTURE-ONLY',?,?,?
      )
    `).run(
      randomUUID(),owner.org,worker.id,
      now,now,now
    );
  }).immediate();

  const legal=await s.call(
    'GET','/api/saas/legal',
    {cookie:worker.cookie}
  );

  const version=legal.json?.version||
    legal.json?.data?.version;

  if(version){
    await s.call(
      'POST','/api/saas/legal/accept',{
        cookie:worker.cookie,
        body:{version,agree:true}
      }
    );
  }

  const insertJob=db.prepare(`
    INSERT INTO work_orders(
      id,organisation_id,title,start_at,
      created_at,updated_at
    ) VALUES(?,?,?,?,?,?)
  `);

  const insertOffer=db.prepare(`
    INSERT INTO job_offers(
      id,organisation_id,work_order_id,
      worker_id,offered_at
    ) VALUES(?,?,?,?,?)
  `);

  const hidden=randomUUID();

  insertJob.run(
    hidden,owner.org,
    'Restricted owner-only work order',
    new Date(Date.now()+30*86400000).toISOString(),
    now,now
  );

  browser=await chromium.launch({
    headless:true,
    args:['--no-sandbox']
  });

  const configs=[
    ['desktop',1440,900],
    ['tablet',768,1024],
    ['mobile',390,844],
    ['compact',320,640]
  ];

  async function openWorkspace(page,theme){
    await page.goto(
      s.base+'/saas/workspace.html',
      {waitUntil:'domcontentloaded'}
    );

    await page.locator('#workspace').waitFor({
      state:'visible',timeout:30000
    });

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
      theme=>document.documentElement
        .dataset.theme===theme,
      theme
    );

    await page.evaluate(()=>{
      location.hash='work/jobs';
    });

    await page.locator('#jobs-view').waitFor({
      state:'visible',timeout:20000
    });

    await page.evaluate(()=>document.fonts.ready);
  }

  async function geometry(page){
    return page.evaluate(()=>{
      const root=document.documentElement;

      return {
        width:root.clientWidth,
        scrollWidth:root.scrollWidth,
        overflow:Math.max(
          0,root.scrollWidth-root.clientWidth
        ),
        theme:root.dataset.theme
      };
    });
  }

  let index=0;

  for(const [device,width,height] of configs){
    for(const theme of ['dark','light']){
      const label=device+'-'+theme;

      if(process.env.OPRUN_CONFIG&&
         process.env.OPRUN_CONFIG!==label)
        continue;

      const result={
        label,width,height,theme,
        findings:[],errors:[]
      };

      results.push(result);

      const title='Commercial maintenance '+label;
      const job=randomUUID();
      const offer=randomUUID();

      insertJob.run(
        job,owner.org,title,
        new Date(
          Date.now()+(2+index++)*86400000
        ).toISOString(),
        now,now
      );

      insertOffer.run(
        offer,owner.org,job,worker.id,now
      );

      const options={
        viewport:{width,height},
        deviceScaleFactor:1,
        isMobile:width<600,
        hasTouch:width<600,
        reducedMotion:'reduce'
      };

      let ctx;

      try{
        ctx=await ownerContext(
          browser,s,owner,options
        );

        const page=await ctx.newPage();

        page.on('pageerror',e=>
          result.errors.push('owner: '+e.message)
        );

        await openWorkspace(page,theme);

        const ownerCard=page.locator(
          '#jobs .ops-job-card',
          {hasText:title}
        );

        await ownerCard.waitFor({
          state:'attached',timeout:20000
        });

        // Verify the complete authorised list before filtering.
        assert.equal(
          await page.locator('#jobs')
            .getByText(
              'Restricted owner-only work order',
              {exact:true}
            ).count(),1
        );

        // Use the actual Jobs search control rather than
        // bypassing mobile focus pagination.
        await page.locator('#ops-search').fill(title);

        await ownerCard.waitFor({
          state:'visible',timeout:20000
        });

        assert.equal(
          await page.locator('#jobs .ops-job-card').count(),
          1
        );

        assert.equal(
          await ownerCard.locator(
            '[data-own-offer]'
          ).count(),0
        );



        result.ownerGeometry=await geometry(page);

        assert.ok(
          result.ownerGeometry.overflow<=1,
          'Owner Jobs page horizontal overflow'
        );

        await page.screenshot({
          path:path.join(
            evidence,label+'-owner-jobs.png'
          )
        });

        result.findings.push('Owner Jobs passed');

        await ctx.close();

        ctx=await ownerContext(
          browser,s,worker,options
        );

        const field=await ctx.newPage();

        field.on('pageerror',e=>
          result.errors.push('worker: '+e.message)
        );

        await openWorkspace(field,theme);

        const card=field.locator(
          '#jobs .ops-job-card',
          {hasText:title}
        );

        await card.waitFor({
          state:'attached',timeout:20000
        });

        // Verify isolation before applying a search filter.
        assert.equal(
          await field.locator('#jobs')
            .getByText(
              'Restricted owner-only work order',
              {exact:true}
            ).count(),0
        );

        await field.locator('#ops-search').fill(title);

        await card.waitFor({
          state:'visible',timeout:20000
        });

        assert.equal(
          await field.locator('#jobs .ops-job-card').count(),
          1
        );

        assert.equal(
          await card.getByText(
            'Personal job offer',
            {exact:true}
          ).count(),1
        );

        assert.equal(
          await field.locator('#jobs')
            .getByText(
              'Restricted owner-only work order',
              {exact:true}
            ).count(),0
        );

        assert.equal(
          await card.locator(
            '[data-offer-job],[data-job-media],[data-job-stock]'
          ).count(),0
        );

        const accept=card.getByRole('button',{
          name:'Accept assignment',exact:true
        });

        const decline=card.getByRole('button',{
          name:'Decline',exact:true
        });

        assert.ok(await accept.isVisible());
        assert.ok(await decline.isVisible());

        assert.ok(
          (await accept.boundingBox()).height>=44
        );

        assert.ok(
          (await decline.boundingBox()).height>=44
        );

        result.workerGeometry=await geometry(field);

        assert.ok(
          result.workerGeometry.overflow<=1,
          'Worker Jobs page horizontal overflow'
        );

        await card.scrollIntoViewIfNeeded();

        await field.screenshot({
          path:path.join(
            evidence,label+'-worker-offer.png'
          )
        });

        // Cancelling confirmation must not mutate the offer.
        field.once('dialog',d=>d.dismiss());

        await accept.click();

        assert.equal(
          db.prepare(`
            SELECT status FROM job_offers
            WHERE id=?
          `).get(offer).status,
          'offered'
        );

        const response=theme==='dark'
          ?'accepted':'declined';

        const received=field.waitForResponse(r=>
          r.request().method()==='POST'&&
          new URL(r.url()).pathname===
            '/api/saas/job-offers/'+offer+'/respond'
        );

        field.once('dialog',d=>d.accept());

        await (
          response==='accepted'?accept:decline
        ).click();

        const reply=await received;

        assert.equal(
          reply.status(),200,
          await reply.text()
        );

        assert.equal(
          db.prepare(`
            SELECT status FROM job_offers
            WHERE id=?
          `).get(offer).status,
          response
        );

        if(response==='accepted'){
          await card.getByText(
            'Assignment accepted',
            {exact:true}
          ).waitFor();

          assert.equal(
            await card.locator(
              '[data-own-offer]'
            ).count(),0
          );
        }else{
          await card.waitFor({state:'hidden'});
        }

        await field.screenshot({
          path:path.join(
            evidence,label+'-worker-result.png'
          )
        });

        result.findings.push(
          'Worker isolation passed',
          'Confirmation cancellation passed',
          'Worker '+response+' passed'
        );

        assert.deepEqual(result.errors,[]);

        result.passed=true;

        console.log('PASS',label,response);

      }catch(error){
        result.passed=false;
        result.failure=error.stack||error.message;

        console.error('FAIL',label,result.failure);

        const page=ctx?.pages().at(-1);

        if(page){
          await page.screenshot({
            path:path.join(
              evidence,label+'-failure.png'
            )
          }).catch(()=>{});
        }

      }finally{
        await ctx?.close();

        fs.writeFileSync(
          path.join(evidence,'results.json'),
          JSON.stringify(results,null,2)
        );
      }
    }
  }

  const passed=results.filter(r=>r.passed).length;

  console.log(
    'RESPONSIVE OPERATIONS:',passed+'/'+results.length
  );

  assert.ok(results.length>0);

  assert.equal(passed,results.length);

}finally{
  await browser?.close();
  db?.close();
  await s.stop();
}

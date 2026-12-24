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


  const second=randomUUID();

  db.prepare(`
    INSERT INTO workers(
      id,organisation_id,full_name,status,
      declared_work_status,approved_for_scheduling,
      work_rights_status,created_at,updated_at
    ) VALUES(?,?,?,'active','australian_citizen',
      1,'verified',?,?)
  `).run(
    second,owner.org,
    'Synthetic Reserve Specialist',now,now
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
    randomUUID(),owner.org,second,now,now,now
  );

  browser=await chromium.launch({
    headless:true,args:['--no-sandbox']
  });

  const configs=[
    ['desktop-dark',1440,900,'dark'],
    ['tablet-light',768,1024,'light'],
    ['mobile-dark',390,844,'dark'],
    ['compact-light',320,640,'light']
  ];

  let index=0;

  for(const [label,width,height,theme] of configs){
    if(process.env.OPRUN_CONFIG&&
       process.env.OPRUN_CONFIG!==label)continue;

    const result={label,checks:[],errors:[]};
    results.push(result);

    const check=async(name,fn)=>{
      await fn();
      result.checks.push(name);
      console.log('PASS',label,name);
    };

    const ctx=await ownerContext(
      browser,s,owner,{
        viewport:{width,height},
        deviceScaleFactor:1,
        isMobile:width<600,
        hasTouch:width<600,
        reducedMotion:'reduce'
      }
    );

    const page=await ctx.newPage();

    page.on('pageerror',e=>
      result.errors.push(e.message)
    );

    const shot=async(name)=>{
      await page.screenshot({
        path:path.join(evidence,label+'-'+name+'.png')
      });
    };

    const go=async(hash)=>{
      await page.evaluate(h=>location.hash=h,hash);
    };

    const status=view=>page.locator(
      '#'+view+'-view [data-pl-status]'
    );

    const waitStatus=async(view,text)=>{
      await page.waitForFunction(
        ({view,text})=>document.querySelector(
          '#'+view+'-view [data-pl-status]'
        )?.textContent.includes(text),
        {view,text}
      );
    };

    const title='Final dispatch '+label;
    const card=view=>page.locator(
      '#'+view+'-view .pl-card',
      {hasText:title}
    );

    const date=new Date(
      Date.now()+(10+index++*3)*86400000
    ).toISOString().slice(0,10);

    try{
      await page.goto(
        s.base+'/saas/workspace.html'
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

          const appearance=page.locator(
            'dialog.workspace-appearance[open]'
          );

          await appearance.locator(
            `input[name="appearance"][value="${theme}"]`
          ).check();

          await appearance.getByRole('button',{
            name:'Done',exact:true
          }).click();
        }
      }

      await page.waitForFunction(
        theme=>document.documentElement.dataset.theme===theme,
        theme
      );

      await check('Create isolated booking',async()=>{
        await go('b02/enquiries');

        const form=page.locator(
          '#enquiries-view .pl-new'
        );

        await form.waitFor({state:'attached'});

        if(!await form.isVisible()){
          await page.locator(
            '#enquiries-view .pl-newwrap summary'
          ).click();
        }

        await form.locator('[name=title]').fill(title);
        await form.locator('[name=details]').fill(
          'Synthetic operational acceptance'
        );
        await form.locator('[name=channel]')
          .selectOption('phone');

        await form.locator('[name=name]')
          .fill('Synthetic Customer '+label);

        await form.locator('[name=phone]')
          .fill('0411 111 111');

        await form.getByRole('button',{
          name:'Save enquiry',exact:true
        }).click();

        await waitStatus('enquiries','Enquiry saved');

        await page.locator(
          '#enquiries-view .pl-toolbar input[type=search]'
        ).fill(title);

        await card('enquiries').getByRole('button',{
          name:'Create quote',exact:true
        }).click();

        await card('enquiries').locator(
          '.pl-inline [name=amount]'
        ).fill('250');

        await card('enquiries').getByRole('button',{
          name:'Save quote draft',exact:true
        }).click();

        await waitStatus('enquiries','Quote draft saved');

        await go('b02/quotes');

        await page.locator(
          '#quotes-view .pl-toolbar input[type=search]'
        ).fill(title);

        await card('quotes').getByRole('button',{
          name:'Approve quote',exact:true
        }).click();

        await waitStatus('quotes','Quote approved');

        await card('quotes').getByRole('button',{
          name:'Record customer acceptance',exact:true
        }).click();

        await card('quotes').locator(
          '.pl-inline [name=evidence]'
        ).fill('Synthetic acceptance only');

        await card('quotes').getByRole('button',{
          name:'Record acceptance',exact:true
        }).click();

        await waitStatus('quotes','Acceptance recorded');

        await card('quotes').getByRole('button',{
          name:'Book the job',exact:true
        }).click();

        await card('quotes').locator(
          '.pl-inline [name=start_at]'
        ).fill(date+'T09:30');

        await card('quotes').getByRole('button',{
          name:'Create booking and job',exact:true
        }).click();

        await waitStatus('quotes','Booked');

        await go('b02/bookings');

        await page.locator(
          '#bookings-view .pl-toolbar input[type=search]'
        ).fill(title);

        await card('bookings').waitFor();
      });

      const job=db.prepare(`
        SELECT id FROM work_orders
        WHERE organisation_id=? AND title=?
      `).get(owner.org,title);

      assert.ok(job);

      const offers=()=>db.prepare(`
        SELECT worker_id,status FROM job_offers
        WHERE organisation_id=? AND work_order_id=?
      `).all(owner.org,job.id);

      const dialog=page.locator(
        'dialog.pl-dispatch-dialog[open]'
      );

      const send=dialog.getByRole('button',{
        name:/Send .* selected offer/
      });

      const openDispatch=async()=>{
        await card('bookings').getByRole('button',{
          name:/^Offer to workers$|^Offer again$/
        }).click();

        await dialog.waitFor();
      };

      await check('Explicit selection and cancellation',async()=>{
        await openDispatch();

        assert.equal(await send.isDisabled(),true);

        const selected=dialog.locator(
          `input[value="${worker.id}"]`
        );

        const reserve=dialog.locator(
          `input[value="${second}"]`
        );

        assert.ok(await selected.isVisible());
        assert.ok(await reserve.isVisible());

        await selected.check();

        assert.equal(await send.isEnabled(),true);
        assert.equal(await reserve.isChecked(),false);

        await shot('dispatch-review');

        await dialog.getByRole('button',{
          name:'Cancel',exact:true
        }).click();

        await dialog.waitFor({state:'hidden'});

        assert.equal(offers().length,0);
      });

      await check('Submit only selected worker',async()=>{
        await openDispatch();

        await dialog.locator(
          `input[value="${worker.id}"]`
        ).check();

        const pending=page.waitForResponse(r=>
          r.request().method()==='POST'&&
          new URL(r.url()).pathname===
            '/api/saas/work-orders/'+job.id+'/offer'
        );

        await send.click();

        const response=await pending;

        assert.equal(response.status(),200);

        assert.deepEqual(
          response.request().postDataJSON(),
          {worker_ids:[worker.id]}
        );

        assert.deepEqual(offers(),[
          {worker_id:worker.id,status:'offered'}
        ]);

        await waitStatus('bookings','1 new offer');

        await shot('dispatch-result');
      });

      await check('Calendar appointment approval',async()=>{
        // Locate the existing calendar through its actual
        // workspace registration, not a synthetic mount.
        const calendar=page.locator('.ap-panel');

        for(const route of [
          'work/bookings',
          'work/calendar',
          'work/appointments',
          'work/jobs'
        ]){
          await go(route);

          try{
            await calendar.waitFor({
              state:'visible',timeout:2500
            });
            break;
          }catch{}
        }

        await calendar.waitFor({
          state:'visible',timeout:10000
        });

        result.calendarRoute=new URL(page.url()).hash;

        const newAppointment=calendar.getByRole(
          'button',{name:'New appointment',exact:true}
        );

        await newAppointment.click();

        const form=calendar.locator('.ap-form');

        await form.waitFor();

        const apTitle='Appointment review '+label;

        await form.locator('[name=title]').fill(apTitle);
        await form.locator('[name=kind]').selectOption('phone');

        await form.locator('[name=contact_name]')
          .fill('Synthetic Appointment Customer');

        await form.locator('[name=contact_email]')
          .fill('appointment@example.test');

        await form.locator('[name=date]').fill(date);
        await form.locator('[name=time]').fill('15:30');

        await form.locator('[name=remind_channel]')
          .selectOption('email');

        await form.locator('[name=remind_customer]').check();

        const approval=form.locator(
          '[name=approve_reminder]'
        );

        const save=form.getByRole('button',{
          name:'Save appointment',exact:true
        });

        const preview=form.locator('.ap-preview');

        await preview.waitFor({state:'visible'});

        await page.waitForFunction(()=>{
          const a=document.querySelector(
            '.ap-form [name=approve_reminder]'
          );
          return a&&!a.disabled;
        });

        assert.match(
          await preview.textContent(),
          /appointment@example\.test/
        );

        assert.match(
          await preview.textContent(),
          /Subject:/
        );

        assert.equal(await save.isDisabled(),true);

        await approval.check();

        assert.equal(await save.isEnabled(),true);

        await shot('appointment-approved-preview');

        await form.locator('[name=title]')
          .fill(apTitle+' updated');

        await page.waitForFunction(()=>{
          const a=document.querySelector(
            '.ap-form [name=approve_reminder]'
          );
          return a&&!a.checked;
        });

        assert.equal(await save.isDisabled(),true);

        await page.waitForFunction(()=>{
          const a=document.querySelector(
            '.ap-form [name=approve_reminder]'
          );
          return a&&!a.disabled;
        });

        await approval.check();

        const pending=page.waitForResponse(r=>
          r.request().method()==='POST'&&
          new URL(r.url()).pathname===
            '/api/saas/appointments'
        );

        await save.click();

        const response=await pending;

        assert.equal(
          response.status(),201,
          await response.text()
        );

        const body=await response.json();
        const id=body.appointment.id;

        const saved=db.prepare(`
          SELECT * FROM appointments
          WHERE organisation_id=? AND id=?
        `).get(owner.org,id);

        assert.equal(saved.remind_customer,1);
        assert.equal(saved.remind_channel,'email');

        assert.equal(
          saved.contact_email,
          'appointment@example.test'
        );

        const event=calendar.locator('.ap-event',{
          hasText:apTitle+' updated'
        });

        await event.waitFor();

        await shot('calendar-created');

        // Rescheduling through the authenticated API
        // must invalidate the original approval.
        const moved=new Date(
          Date.parse(saved.starts_at)+3600000
        ).toISOString();

        const changed=await s.call(
          'PATCH','/api/saas/appointments/'+id,{
            cookie:owner.cookie,
            body:{starts_at:moved}
          }
        );

        assert.equal(changed.status,200);

        await calendar.getByRole('button',{
          name:'Next week',exact:true
        }).click();

        await calendar.getByRole('button',{
          name:'Previous week',exact:true
        }).click();

        await event.getByRole('button',{
          name:'Review reminder for '+apTitle+' updated',
          exact:true
        }).click();

        const review=page.locator(
          'dialog.ap-review-dialog[open]'
        );

        await review.waitFor();

        const approve=review.getByRole('button',{
          name:'Approve reminder',exact:true
        });

        assert.equal(await approve.isDisabled(),true);

        await review.getByRole('button',{
          name:'Review message',exact:true
        }).click();

        const consent=review.locator(
          'input[type=checkbox]'
        );

        await page.waitForFunction(()=>{
          const c=document.querySelector(
            '.ap-review-dialog[open] input[type=checkbox]'
          );
          return c&&!c.disabled;
        });

        assert.match(
          await review.textContent(),
          /appointment@example\.test/
        );

        await consent.check();

        await shot('appointment-reapproval');

        const renewed=page.waitForResponse(r=>
          r.request().method()==='POST'&&
          new URL(r.url()).pathname===
            '/api/saas/appointments/'+id+'/reminder-approve'
        );

        await approve.click();

        assert.equal((await renewed).status(),200);

        await review.waitFor({state:'hidden'});

        assert.equal(db.prepare(`
          SELECT remind_customer FROM appointments
          WHERE id=?
        `).get(id).remind_customer,1);

        await event.getByRole('button',{
          name:'Mark '+apTitle+' updated done',
          exact:true
        }).click();

        await page.waitForFunction(
          title=>[...document.querySelectorAll(
            '.ap-event[data-status=done]'
          )].some(e=>e.textContent.includes(title)),
          apTitle
        );

        assert.equal(db.prepare(`
          SELECT status FROM appointments WHERE id=?
        `).get(id).status,'done');

        await shot('calendar-completed');
      });

      await check('Responsive geometry and errors',async()=>{
        const geometry=await page.evaluate(()=>({
          width:document.documentElement.clientWidth,
          scroll:document.documentElement.scrollWidth,
          theme:document.documentElement.dataset.theme
        }));

        result.geometry=geometry;

        assert.ok(geometry.scroll<=geometry.width+1);
        assert.equal(geometry.theme,theme);
        assert.deepEqual(result.errors,[]);
      });

      result.passed=true;

    }catch(error){
      result.passed=false;
      result.failure=error.stack||error.message;

      console.error('FAIL',label,result.failure);

      await shot('failure').catch(()=>{});

    }finally{
      await ctx.close();

      fs.writeFileSync(
        path.join(evidence,'results.json'),
        JSON.stringify(results,null,2)
      );
    }
  }

  const passed=results.filter(r=>r.passed).length;

  console.log(
    'FINAL OPERATIONS BROWSER:',
    passed+'/'+results.length
  );

  assert.ok(results.length>0);
  assert.equal(passed,results.length);

}finally{
  await browser?.close();
  db?.close();
  await s.stop();
}

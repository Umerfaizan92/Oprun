import test from 'node:test';
import Database from 'better-sqlite3';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

test('AUD-13 Staff and Workforce dialog qualification', async () => {
  const s = await startServer();
  let browser;
  try {
    const owner = await seedOwner(s, {
      business: 'Dialog Test Business',
      name: 'Test Owner',
      email: 'dialog-owner@example.test'
    });
    const worker = await s.call('POST', '/api/saas/workers', {
      cookie: owner.cookie,
      body: {
        full_name: 'Dialog Test Worker',
        email: 'dialog-worker@example.test',
        role_title: 'Office employee',
        employment_type: 'casual',
        worker_level: 2,
        work_status: 'australian_citizen'
      }
    });
    assert.ok(worker.status < 300, worker.text);
    browser = await chromium.launch({headless:true});
    for (const width of [390, 1440]) {
      const ctx = await ownerContext(browser, s, owner, {
        viewport: {width, height:900}
      });
      try {
        const page = await ctx.newPage();
        await page.setViewportSize({width,height:900});
        const prompts = [];
        page.on('dialog', async d => {
          prompts.push({type:d.type(),message:d.message()});
          await d.dismiss();
        });
        await page.goto(s.base+'/saas/workspace.html#people/staff');
        const invite = page.locator('#team-open-invite');
        await invite.waitFor({state:'visible'});
        console.log('STAFF BUTTON', width, await invite.evaluate(e => {
          const c = getComputedStyle(e);
          return {
            classes:e.className,
            background:c.backgroundColor,
            color:c.color,
            border:c.border,
            radius:c.borderRadius,
            height:e.getBoundingClientRect().height
          };
        }));
        await page.evaluate(() => location.hash='people/workers');
        const compliance = page.locator('[data-worker-compliance]').first();
        await compliance.waitFor({state:'visible',timeout:15000});
        await compliance.click();
        const review = page.locator('#workforce-dialog [data-review-requirement]').first();
        await review.waitFor({state:'visible'});
        await review.click();
        console.log('NATIVE DIALOGS',width,JSON.stringify(prompts));
        const action = page.locator('dialog.workspace-action-dialog');
        await action.waitFor({state:'visible'});
        assert.equal(prompts.length,0,'No native browser prompts');
        assert.equal(await action.locator('select[name=decision]').inputValue(),'');
        const bounds = await action.boundingBox();
        assert.ok(bounds.x>=0 && bounds.y>=0);
        assert.ok(bounds.x+bounds.width<=width+1);
        assert.ok(bounds.y+bounds.height<=901);
        await action.getByRole('button',{name:'Cancel',exact:true}).click();
        await action.waitFor({state:'detached'});
        assert.ok(await page.locator('#workforce-dialog').isVisible());
        assert.ok(await invite.evaluate(e=>e.classList.contains('primary-button')));
        console.log('PASS: branded dialog, explicit status, cancellation and responsive bounds',width);
        await review.click();
        await action.waitFor({state:'visible'});
        const submit = action.getByRole('button',{name:'Save compliance review',exact:true});
        await submit.click();
        assert.ok(await action.isVisible(),'Missing status must prevent submission');
        await action.locator('[name=evidence]').fill('  Synthetic evidence reference  ');
        await action.locator('[name=decision]').selectOption('review_required');
        const responsePromise = page.waitForResponse(r =>
          r.request().method()==='PATCH' &&
          /\/api\/saas\/workers\/[^/]+\/compliance\/[^/]+$/.test(new URL(r.url()).pathname)
        );
        await submit.click();
        const response = await responsePromise;
        assert.ok(response.ok(),await response.text());
        const payload = response.request().postDataJSON();
        assert.equal(payload.status,'review_required');
        assert.equal(payload.evidence_reference,'Synthetic evidence reference');
        const requirementId = new URL(response.url()).pathname.split('/').pop();
        const db = new Database(s.dbPath,{readonly:true,fileMustExist:true});
        try {
          const saved = db.prepare('SELECT status,evidence_reference,evidence_note FROM worker_compliance_requirements WHERE id=?').get(requirementId);
          assert.ok(saved,'Compliance record must exist');
          assert.equal(saved.status,'review_required');
          assert.equal(saved.evidence_reference,'Synthetic evidence reference');
          assert.equal(saved.evidence_note,'Authorised workforce review');
        } finally {
          db.close();
        }
        console.log('PASS: independent database persistence',width);
        await action.waitFor({state:'detached'});
        assert.equal(prompts.length,0);
        console.log('PASS: compliance validation and successful API submission',width);
        const documentReview = page.locator('#workforce-dialog [data-review-document]').first();
        await documentReview.waitFor({state:'visible'});
        await documentReview.click();
        await action.waitFor({state:'visible'});
        assert.equal(await action.locator('[name=status]').inputValue(),'');
        const saveDocument = action.getByRole('button',{name:'Save document review',exact:true});
        await saveDocument.click();
        assert.ok(await action.isVisible(),'Missing document status must prevent submission');
        await action.locator('[name=evidence]').fill('  Synthetic document reference  ');
        await action.locator('[name=status]').selectOption('review_required');
        const documentResponse = page.waitForResponse(r =>
          r.request().method()==='PATCH' &&
          /\/api\/saas\/workers\/[^/]+\/documents\/[^/]+$/.test(new URL(r.url()).pathname)
        );
        await saveDocument.click();
        const dr = await documentResponse;
        assert.ok(dr.ok(),await dr.text());
        const documentId = new URL(dr.url()).pathname.split('/').pop();
        const documentDb = new Database(s.dbPath,{readonly:true,fileMustExist:true});
        try {
          const saved = documentDb.prepare('SELECT verification_status,evidence_reference,notes FROM worker_documents WHERE id=?').get(documentId);
          assert.ok(saved);
          assert.equal(saved.verification_status,'review_required');
          assert.equal(saved.evidence_reference,'Synthetic document reference');
          assert.equal(saved.notes,'Authorised document review');
        } finally {
          documentDb.close();
        }
        await action.waitFor({state:'detached'});
        assert.equal(prompts.length,0);
        console.log('PASS: document validation, API submission and database persistence',width);
                await page.locator('#workforce-dialog').evaluate(d=>d.close());
        const workerInvite = page.locator('[data-worker-invite]').first();
        await workerInvite.click();
        await action.waitFor({state:'visible'});
        assert.ok(await workerInvite.isDisabled());

        await action.getByRole('button',{name:'Cancel',exact:true}).click();
        await action.waitFor({state:'detached'});
        await workerInvite.click();
        await action.waitFor({state:'visible'});

        await action.locator('[name=email]').fill('invalid-email');
        const createInvite = action.getByRole('button',{name:'Create invitation',exact:true});
        await createInvite.click();
        assert.ok(await action.isVisible());

        await action.locator('[name=email]').fill('dialog-worker@example.test');
        await action.locator('[name=phone]').fill('');

        const pending = page.waitForResponse(r =>
          r.request().method()==='POST' &&
          /\/api\/saas\/workers\/[^/]+\/invite$/.test(new URL(r.url()).pathname)
        );

        await createInvite.click();
        const ir = await pending;
        assert.equal(ir.status(),201);

        const workerId = new URL(ir.url()).pathname.split('/').at(-2);
        const idb = new Database(s.dbPath,{readonly:true,fileMustExist:true});
        try {
          const rows = idb.prepare("SELECT * FROM worker_onboarding_invites WHERE worker_id=? AND status='active'").all(workerId);
          assert.equal(rows.length,1);
          assert.equal(rows[0].invited_email,'dialog-worker@example.test');
          assert.equal(Date.parse(rows[0].expires_at)-Date.parse(rows[0].created_at),604800000);
        } finally {
          idb.close();
        }

        await action.waitFor({state:'detached'});
        assert.equal(prompts.length,0);
        console.log('PASS: invitation validation, cancellation, API and persistence',width);
                const deletionId = `synthetic-deletion-${width}`;
        const now = new Date().toISOString();
        const eligible = new Date(Date.now()+7*86400000).toISOString();
        const adb = new Database(s.dbPath,{fileMustExist:true});

        try {
          adb.prepare(`
            INSERT INTO account_deletion_requests
            (id,organisation_id,requested_by_user_id,status,
             code_hash,expires_at,eligible_after,requested_at,confirmed_at)
            VALUES (?,?,?,?,?,?,?,?,?)
          `).run(
            deletionId,owner.org,owner.uid,'scheduled',
            'synthetic-test-only',now,eligible,now,now
          );

          await page.goto(s.base+"/saas/workspace.html?audit=account-cancellation#setup/plans?section=your-workspace-stays-yours");

          const cancelDeletion = page.locator('#cancel-account-deletion');
          console.log("ACCOUNT VISIBILITY",await cancelDeletion.evaluate(e=>({url:location.href,ancestors:Array.from((function*(n){while(n){yield n;n=n.parentElement}})(e)).map(n=>({id:n.id,hidden:n.hidden,display:getComputedStyle(n).display,visibility:getComputedStyle(n).visibility}))})));
          console.log("PANEL RULES",await page.locator("#account-lifecycle-panel").evaluate(e=>({inline:e.getAttribute("style"),classes:e.className,rules:Array.from(document.styleSheets).flatMap(s=>{try{return Array.from(s.cssRules).filter(r=>r.selectorText&&r.style?.display==="none"&&e.matches(r.selectorText)).map(r=>({file:s.href,rule:r.cssText}))}catch{return []}})})));
          await page.locator("#billing-view").waitFor({state:"visible"});
          await cancelDeletion.waitFor({state:'visible'});
          await cancelDeletion.click();
          await action.waitFor({state:'visible'});

          await action.getByRole('button',{
            name:'Cancel',exact:true
          }).click();
          await action.waitFor({state:'detached'});

          const readDeletion = () => adb.prepare(
            'SELECT * FROM account_deletion_requests WHERE id=?'
          ).get(deletionId);

          assert.equal(readDeletion().status,'scheduled');
          assert.equal(readDeletion().cancelled_at,null);

          await cancelDeletion.click();
          await action.waitFor({state:'visible'});

          const cancellation = page.waitForResponse(r =>
            r.request().method()==='POST' &&
            new URL(r.url()).pathname==='/api/saas/account/deletion/cancel'
          );

          await action.getByRole('button',{
            name:'Keep workspace',exact:true
          }).click();

          const cr = await cancellation;
          assert.equal(cr.status(),200);
          assert.equal(readDeletion().status,'cancelled');
          assert.ok(readDeletion().cancelled_at);
          assert.equal(readDeletion().completed_at,null);

          assert.ok(adb.prepare(
            'SELECT id FROM organisations WHERE id=?'
          ).get(owner.org));

          assert.ok(adb.prepare(
            'SELECT id FROM users WHERE id=?'
          ).get(owner.uid));

          await cancelDeletion.waitFor({state:'hidden'});
          assert.equal(prompts.length,0);

          console.log(
            'PASS: account cancellation and account preservation',width
          );
        } finally {
          adb.close();
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});

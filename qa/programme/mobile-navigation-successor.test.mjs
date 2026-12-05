import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import {chromium} from 'playwright';
import {startServer} from '../../scripts/test-server.mjs';
import {ownerContext,seedOwner} from '../../scripts/visual/session.mjs';

test('adaptive dock qualifies current destinations, Phone controls and role boundaries', {timeout:60000}, async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  console.log('Pinned Chromium',browser.version(),process.version);
  const owner=await seedOwner(server,{business:'Harbour خدمات Maintenance'});
  const staff=await seedOwner(server,{email:'restricted-fixture@example.test'});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  db.prepare("UPDATE memberships SET role='worker' WHERE organisation_id=? AND user_id=?").run(staff.org,staff.uid);
  const context=await ownerContext(browser,server,owner,{viewport:{width:390,height:900},reducedMotion:'reduce'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const workspace=server.base+'/saas/workspace.html';
  await page.goto(workspace+'#work/jobs');
  await page.locator('#jobs-view').waitFor();
  const dock=page.getByRole('navigation',{name:'Mobile navigation',exact:true});
  console.log('Jobs dock visible at view readiness:',await dock.isVisible());
  const destinations=dock.locator('.signature-mobile-primary .mobile-workspace-item');
  await destinations.nth(4).waitFor();
  assert.deepEqual(await destinations.allTextContents(),['Home','Work','Call','AI','More']);
  await page.waitForFunction(()=>!document.documentElement.classList.contains('sp-motion-enabled'));
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'no-preference'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark' &&
    document.documentElement.classList.contains('sp-motion-enabled'));
  const tokens=()=>page.locator('html').evaluate(root=>{
    const style=getComputedStyle(root);
    return ['--sp-gold','--sp-accent'].map(name=>style.getPropertyValue(name).trim().toLowerCase());
  });
  assert.deepEqual(await tokens(),['#e6b455','#e6b455']);
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light' &&
    !document.documentElement.classList.contains('sp-motion-enabled'));
  assert.deepEqual(await tokens(),['#9a6b16','#9a6b16']);
  assert.equal(await page.locator('.sp-motion-toggle').count(),0);

  const more=dock.getByRole('button',{name:'More',exact:true});
  await more.focus();
  await more.press('Enter');
  const rail=page.locator('#business-navigation');
  await page.waitForFunction(()=>document.querySelector('#business-navigation')?.dataset.drawer==='true');
  await rail.locator('[data-nav-page=jobs]').waitFor();
  assert.ok(await rail.locator('[data-nav-page=finance]').count());
  const sidebar=await page.evaluate(()=>{
    const nav=window.SuperProNav;
    const items=nav.DOMAINS.flatMap(domain=>domain.items);
    const mismatches=[];
    for(const item of items){
      const rendered=document.querySelector(`#business-navigation [data-nav-page="${item.view}"]`);
      if(Boolean(rendered)===Boolean(item.merged))mismatches.push(item.view);
      const paths=item.merged?[item.path]:[item.path,...(item.alias||[])];
      if(paths.some(path=>nav.resolve(path,'owner')!==(item.merged||item.view)))mismatches.push(item.path);
    }
    return {count:items.length,mismatches};
  });
  assert.deepEqual(sidebar,{count:62,mismatches:[]});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('#business-navigation')?.dataset.drawer==='false');
  assert.equal(await more.evaluate(node=>{
    const b=node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
  }),true,'floating controls leave the drawer trigger reachable');
  const call=dock.getByRole('button',{name:'Call',exact:true});
  await call.focus();
  await call.press('Enter');
  const callDialog=page.getByRole('dialog',{name:'Call',exact:true});
  await callDialog.waitFor();
  await callDialog.getByRole('button',{name:'Close',exact:true}).click();

  await page.goto(workspace+'#communications/phone');
  await page.locator('.ph-keypad .ph-pad').waitFor();
  const sections=dock.locator('.mobile-phone-sections');
  await sections.waitFor();
  assert.deepEqual(await sections.getByRole('button').allTextContents(),['Keypad','Recents','Contacts']);
  for (const name of ['Recents','Contacts','Keypad']) {
    const button=sections.getByRole('button',{name,exact:true});
    assert.equal(await button.getAttribute('aria-controls'),'dialer-panel-'+name.toLowerCase());
    await button.press('Enter');
    await page.locator('#dialer-panel-'+name.toLowerCase()).waitFor();
  }
  const pref=await server.call('PUT','/api/saas/preferences/language',{cookie:owner.cookie,body:{locale:'ar'}});
  assert.equal(pref.status,200);
  await page.reload();
  await page.waitForFunction(()=>document.documentElement.dataset.preferredLocale==='ar');
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  assert.equal(await page.locator('.workspace-mobile-identity bdi').getAttribute('title'),'Harbour خدمات Maintenance');
  assert.deepEqual(errors,[]);

  const staffContext=await ownerContext(browser,server,staff,{viewport:{width:390,height:900}});
  const staffPage=await staffContext.newPage();
  await staffPage.goto(workspace+'#today/home');
  const staffDock=staffPage.locator('#mobile-workspace-dock');
  await staffDock.getByRole('button',{name:'More',exact:true}).waitFor();
  assert.equal(await staffDock.getByRole('button',{name:'Call',exact:true}).count(),0);
  assert.equal(await staffDock.getByRole('link',{name:'AI',exact:true}).count(),0);
  await staffDock.getByRole('button',{name:'More',exact:true}).click();
  assert.equal(await staffPage.locator('#business-navigation [data-nav-page=finance]').count(),0);
  assert.equal((await server.call('GET','/api/saas/finance/overview',{cookie:staff.cookie})).status,403);
});

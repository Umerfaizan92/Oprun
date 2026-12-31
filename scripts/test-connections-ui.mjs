// Uses synthetic accounts and provider responses; never connects a production account.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
import {startServer} from './test-server.mjs';
import {seedOwner,ownerContext} from './visual/session.mjs';
const server=await startServer();let browser;
try{
 const owner=await seedOwner(server);
 browser=await chromium.launch({headless:true,...(process.env.UI_CHROMIUM_PATH?{executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
 const ctx=await ownerContext(browser,server,owner),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
 let selected=['test-account'],saved=null,emailSaved=false,metaConfirmed=false,tiktokTest='pass';
 await page.route('**/api/saas/integrations/self-service',async route=>{
  const response=await route.fetch(),data=await response.json(),t=data.integrations.find(x=>x.provider==='tiktok');
  Object.assign(t,{status:'connected',provider_ready:true,account_label:'Synthetic business',last_test_status:tiktokTest,last_tested_at:'2026-11-20T01:00:00.000Z',resources:[{id:'test-account',type:'tiktok_account',label:'Synthetic business'}],selected_resources:selected.map(id=>({id,type:'tiktok_account'})),insights:{fetched_at:'2026-11-01T07:00:00Z',results:[{resource_id:'test-account',type:'tiktok_account',label:'Synthetic business',source:'TikTok',period:'Current provider counters',fetched_at:'2026-11-01T07:00:00Z',status:'available',metrics:[{label:'Followers',value:null,note:'user.info.stats approval required.'},{label:'Public videos',value:0}]}]}});
  // T-070: a fresh Meta sign-in waiting for the owner to confirm the account, then healthy once confirmed.
  Object.assign(data.integrations.find(x=>x.provider==='meta'),{status:'connected',provider_ready:true,account_label:'Alex Morgan',connected_at:'2026-11-10T01:00:00.000Z',needs_confirmation:!metaConfirmed,health:metaConfirmed?{level:'green',title:'Working',detail:'',fix:null,checked_at:'2026-11-10T01:00:00.000Z'}:{level:'amber',title:'Confirm the account',detail:'Check this is the right account for this business before it is used.',fix:'confirm',checked_at:null}});
  Object.assign(data.integrations.find(x=>x.provider==='website'),{status:'setup_ready',website:{url:'https://synthetic-business.org',hostname:'synthetic-business.org',verification_name:'_superpro.synthetic-business.org',verification_value:'superpro-verification=synthetic',verified:false}});
  if(emailSaved)Object.assign(data.integrations.find(x=>x.provider==='email_sms'),{status:'connected',last_test_status:'pass',transport:{email:{sender:'hello@synthetic-business.org',status:'verified'}}});
  await route.fulfill({response,json:data});
 });
 await page.route('**/api/saas/integrations/self-service/tiktok/resources',async route=>{saved=route.request().postDataJSON().resource_ids;selected=saved;await route.fulfill({json:{ok:true}})});
 await page.route('**/api/saas/integrations/self-service/meta/confirm',async route=>{metaConfirmed=true;await route.fulfill({json:{ok:true,confirmed:true}})});
 await page.route('**/api/saas/integrations/self-service/email_sms/credentials',async route=>{assert.equal(route.request().postDataJSON().api_key,'test-write-only-key');emailSaved=true;await route.fulfill({json:{ok:true,secret_stored:true}})});
 await page.goto(server.base+'/saas/workspace.html#b08/connections');await page.locator('#integrations-view').waitFor({state:'visible'});
 await page.getByRole('tab',{name:'Your business connections',exact:true}).click();
 const grid=page.locator('#self-service-integration-grid'),tk=grid.locator('[data-provider-card="tiktok"]'),pager=page.locator('#self-service-integration-grid + .focus-pagination');
 await tk.locator('[data-im-resource]').waitFor();assert.equal(await grid.locator('[data-provider-card]').count(),11);
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:1000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document overflow at '+width);
  const box=await tk.boundingBox(),picker=await tk.locator('.integration-resource-picker').boundingBox(),actions=await tk.locator('.integration-manager-actions').boundingBox();
  assert.ok(picker.y>=actions.y+actions.height-1);assert.ok(picker.x>=box.x&&picker.x+picker.width<=box.x+box.width+1);
  assert.match(await tk.innerText(),/Not available/);assert.match(await tk.innerText(),/user.info.stats/);
  if(process.env.UI_SCREENSHOT_DIR){fs.mkdirSync(process.env.UI_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.UI_SCREENSHOT_DIR,'connections-'+width+'.png'),fullPage:true})}
 }
 // TR-62: one list with every connection, its live status, Test and Reconnect.
 const list=page.locator('#connection-status-list');await list.locator('[data-cl-provider="receptionist_phone"]').waitFor();
 assert.equal(await list.locator('.cl-row').count(),12,'11 providers plus the AI Receptionist phone number');
 assert.ok(await page.getByRole('tab',{name:'Your business connections',exact:true}).isVisible(),'section tabs stay');
 const tkRow=list.locator('[data-cl-provider="tiktok"]');assert.match(await tkRow.locator('[data-cl-status]').innerText(),/Connected · checked/);
 assert.equal(await list.locator('[data-cl-provider="youtube"] [data-cl-test]').count(),0,'no test before a provider is connected');
 let tests=0;await page.route('**/api/saas/integrations/self-service/tiktok/test',async route=>{tests++;if(tests===1)await route.fulfill({json:{ok:true,provider:'tiktok',status:'connected',partial:false}});else{tiktokTest='fail';await route.fulfill({status:502,json:{ok:false,error:'TikTok did not accept the saved sign-in.',diagnostic:{reference:'REF-1'}}})}});
 await tkRow.getByRole('button',{name:'Test TikTok connection'}).click();await list.locator('[data-cl-provider="tiktok"] .cl-result').getByText('Test passed.').waitFor();
 await list.locator('[data-cl-provider="tiktok"]').getByRole('button',{name:'Test TikTok connection'}).click();await list.locator('[data-cl-provider="tiktok"] .cl-result').getByText(/Test did not pass: TikTok did not accept/).waitFor();
 assert.match(await list.locator('[data-cl-provider="tiktok"] [data-cl-status]').innerText(),/Needs attention/,'status matches the provider test');
 assert.match(await tk.locator('.connection-state').first().innerText(),/Needs attention/,'the card shows the same status');
 tiktokTest='pass';await page.unroute('**/api/saas/integrations/self-service/tiktok/test');
 await list.locator('[data-cl-provider="email_sms"]').getByRole('button',{name:'Details: Email & SMS'}).click();await grid.locator('[data-provider-card="email_sms"]').waitFor({state:'visible'});
 await pager.getByRole('button',{name:'← Previous',exact:true}).click();if(await pager.getByRole('button',{name:'← Previous',exact:true}).isEnabled())await pager.getByRole('button',{name:'← Previous',exact:true}).click();
 await page.evaluate(()=>window.SuperProIntegrationManager?.render?.(true));await tk.locator('.connection-state').getByText('Connected · checked').waitFor();
 const meta=grid.locator('[data-provider-card="meta"]');
 assert.match(await meta.locator('.connection-confirm').innerText(),/You signed in as Alex Morgan\. It will be used only for Harbour Plumbing Pty Ltd\./);
 assert.match(await meta.locator('.connection-health').innerText(),/Needs action: Confirm the account/);
 assert.match(await meta.locator('.connection-capabilities').textContent(),/Posts: Available with limits \(Facebook Page text or media and Instagram media with publishing permission\)[\s\S]*Messages: Not available yet/);
 assert.match(await grid.locator('[data-provider-card="youtube"] .connection-checklist').textContent(),/owner, not manager[\s\S]*never sees or stores your password/);
 for(const width of [390,1440]){await page.setViewportSize({width,height:1000});
  await page.waitForFunction(()=>document.documentElement.clientWidth<=window.innerWidth);
  const [c,h]=await meta.evaluate(async card=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return [card,card.querySelector('.connection-confirm')].map(el=>el.getBoundingClientRect().toJSON());
  });
  assert.ok(h.x>=c.x-1&&h.x+h.width<=c.x+c.width+1,'confirm step fits the card at '+width);for(const btn of await meta.locator('.connection-confirm button').all())assert.ok((await btn.boundingBox()).height>=44,'touch target')}
 if(process.env.UI_SCREENSHOT_DIR)await meta.screenshot({path:path.join(process.env.UI_SCREENSHOT_DIR,'connections-confirm.png')});
 await meta.getByRole('button',{name:'Yes, use this account',exact:true}).click();await meta.locator('.connection-health.health-green').waitFor();
 assert.equal(await meta.locator('.connection-confirm').count(),0);assert.match(await meta.locator('.connection-health').innerText(),/^Working\n/);
 if(process.env.UI_SCREENSHOT_DIR)await meta.screenshot({path:path.join(process.env.UI_SCREENSHOT_DIR,'connections-healthy.png')});
 await tk.locator('[data-im-resource]').uncheck();await tk.getByRole('button',{name:'Save selection',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[data-provider-card="tiktok"] [data-im-save]')?.disabled);assert.deepEqual(saved,[]);
 // Owner request: switch account and the business's own app keys.
 let switchBody=null;await page.route('**/api/saas/integrations/self-service/meta/authorise',async route=>{switchBody=route.request().postDataJSON();await route.fulfill({json:{ok:true,status:'authorisation_pending'}})});
 page.once('dialog',d=>d.accept());await meta.getByRole('button',{name:'Switch account',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[data-provider-card="meta"] [data-im-switch]')?.disabled);assert.deepEqual(switchBody,{switch_account:true});
 assert.match(await meta.textContent(),/never asks for or stores your social-media password/);
 await meta.locator('[data-im-more] > summary').click();await meta.locator('[data-im-app] > summary').click();await meta.locator('[data-im-app-form]').waitFor();
 assert.match(await meta.locator('[data-im-app]').innerText(),/\/api\/saas\/integrations\/oauth\/meta\/callback/);
 assert.equal(await meta.getByLabel('App secret',{exact:true}).getAttribute('type'),'password');
 await meta.getByLabel('App ID',{exact:true}).fill('987654321012345');await meta.getByLabel('App secret',{exact:true}).fill('own-meta-secret-value-123');
 const savedKeys=page.waitForResponse(r=>r.url().endsWith('/meta/app-keys')&&r.request().method()==='PUT');await meta.getByRole('button',{name:'Save my app keys',exact:true}).click();assert.equal((await savedKeys).status(),200);await grid.locator('[data-provider-card="meta"]').getByText('Your app keys are saved.',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('own-meta-secret-value-123')),false);
 if(!await meta.locator('[data-im-app]').isVisible())await meta.locator('[data-im-more] > summary').click();await meta.locator('[data-im-app] > summary').click();await meta.getByRole('button',{name:'Remove my keys',exact:true}).waitFor();assert.match(await meta.locator('[data-im-app]').innerText(),/Your own app \(9876…2345\)/);
 const email=grid.locator('[data-provider-card="email_sms"]');
 for(let pageNumber=0;pageNumber<3&&!await email.isVisible();pageNumber++)await pager.getByRole('button',{name:'Next →',exact:true}).click();
 await email.waitFor({state:'visible'});
 await email.locator('[data-connect-provider]').click();const resendForm=email.locator('details:has(> summary:text-is("Connect business email with Resend"))');await email.locator('[data-im-config="email_sms"]').waitFor({state:'visible'});if(!await resendForm.evaluate(d=>d.open))await email.getByText('Connect business email with Resend',{exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-provider-card="email_sms"] details:has(form[data-im-credentials="email"])')?.open===true,null,{timeout:5000}).catch(()=>{throw new Error('CG-003: Resend form did not stay open after one Connect and one summary click');});
 await email.getByLabel('Resend API key',{exact:true}).fill('test-write-only-key');await email.getByLabel('Verified sender email',{exact:true}).fill('hello@synthetic-business.org');
 assert.equal(await email.getByLabel('Resend API key',{exact:true}).getAttribute('type'),'password');
 await email.getByRole('button',{name:'Verify and save email',exact:true}).click();await email.getByText('Provider verified and saved.',{exact:false}).waitFor();
 assert.equal(await email.getByLabel('Resend API key',{exact:true}).inputValue(),'');assert.match(await pager.innerText(),/Page [23] of/);
 assert.match(await email.locator('[data-im-webhook]').innerText(),new RegExp('/resend/'+owner.org));
 assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage}).includes('test-write-only-key')),false);
 await email.getByRole('button',{name:'Troubleshoot',exact:true}).click();await email.locator('[data-im-assistant]').waitFor();assert.match(await email.locator('[data-im-assistant]').innerText(),/cannot approve provider apps/);
 // Website card: the saved address is shown in the box, and the TXT name is given as the short host first.
 const web=grid.locator('[data-provider-card="website"]');
 for(let n=0;n<3&&!await web.isVisible();n++){const prev=pager.getByRole('button',{name:'← Previous',exact:true});if(await prev.isDisabled())break;await prev.click();}
 for(let n=0;n<3&&!await web.isVisible();n++)await pager.getByRole('button',{name:'Next →',exact:true}).click();
 await web.getByRole('button',{name:'Set up my website',exact:true}).click();
 assert.equal(await web.getByLabel('Website address',{exact:true}).inputValue(),'https://synthetic-business.org','the saved address is filled in');
 const proofText=await web.locator('[data-im-website-proof]').innerText();
 assert.match(proofText,/Name \(Host\)\s*_superpro\s/);assert.match(proofText,/type only _superpro/);assert.match(proofText,/_superpro\.synthetic-business\.org/);
 // MB-25: one-tap copy for the TXT value.
 await page.context().grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
 const copyValue=web.locator('[data-im-copy="superpro-verification=synthetic"]');await copyValue.click();
 await assert.doesNotReject(copyValue.filter({hasText:/Copied|Selected/}).waitFor({timeout:3000}),'copy button confirms');
 await page.evaluate(fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'));
 for(const theme of ['dark','light']){await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await page.waitForTimeout(450);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))).then(()=>Promise.race([Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,3000))])));const violations=await page.evaluate(async()=>{const result=await axe.run(document.querySelector('#integrations-view'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return result.violations.filter(v=>['critical','serious'].includes(v.impact)).map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,html:n.html}))}))});assert.deepEqual(violations,[],theme+' Connections accessibility');}
 assert.deepEqual(errors,[]);console.log('PASS Connections: 11 providers, pagination, three viewport sizes, truthful metrics, account confirm step, health light, capability list, resource save, switch account, own app keys, write-only credential form, clearing secrets, tenant webhook instructions and diagnostics.');
}finally{await browser?.close();await server.stop()}

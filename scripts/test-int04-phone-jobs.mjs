import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';
const baseline=process.argv.includes('--baseline');
const out=process.argv[2];
const locale=process.env.INT04_LOCALE || 'ar';
const receipts={
  en:['Seen','Delivered','Sent','Your message could not be sent. Try again.'],
  hi:['देखा गया','पहुँचा','भेजा गया','आपका संदेश नहीं भेजा जा सका। फिर कोशिश करें।'],
  ur:['دیکھا گیا','پہنچا دیا گیا','بھیجا گیا','آپ کا پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔'],
  ar:['تمت المشاهدة','تم التسليم','تم الإرسال','تعذّر إرسال رسالتك. أعد المحاولة.']
};
assert.ok(Object.hasOwn(receipts,locale));
mkdirSync(out,{recursive:true});
const server=await startServer();
let browser;
try {
  const owner=await seedOwner(server,{business:'Harbour خدمات Regional Equipment and Maintenance Operations',email:'int04@example.test'});
  const pref=await server.call('PUT','/api/saas/preferences/language',{cookie:owner.cookie,body:{locale}});
  assert.equal(pref.status,200);
  const post=async(url,body)=>{const r=await server.call('POST',url,{cookie:owner.cookie,body});assert.ok(r.status<300,r.text);return r.json};
  const customer=await post('/api/saas/customers',{name:'Synthetic regional customer with a long organisation name'});
  const enquiry=await post('/api/saas/pipeline/enquiries',{title:'Synthetic equipment installation',customer_id:customer.id});
  const quote=await post('/api/saas/pipeline/enquiries/'+enquiry.id+'/quote',{amount:125.75,gst_applies:false});
  const doc='/api/saas/finance/documents/'+quote.id;
  const {json:{document}}=await server.call('GET',doc,{cookie:owner.cookie});
  await post(doc+'/approve',{revision:document.revision});
  await post(doc+'/issue',{});
  await post('/api/saas/business-hub/quote/'+quote.id+'/accept',{revision:document.revision,evidence:'Synthetic acceptance'});
  await post('/api/saas/pipeline/quotes/'+quote.id+'/book',{revision:document.revision,start_at:new Date(Date.now()+86400000).toISOString()});
  browser=await chromium.launch();
  console.log(process.version,browser.version());
  const context=await ownerContext(browser,server,owner,{viewport:{width:390,height:900},reducedMotion:'reduce'});
  const page=await context.newPage();
  await page.goto(server.base+'/saas/workspace.html#work/jobs');
  await page.locator('#jobs-view').waitFor();
  const dock=page.locator('#mobile-workspace-dock');
  console.log('Jobs dock visible at view readiness:',await dock.isVisible());
  await page.waitForFunction(() => document.querySelectorAll('#mobile-workspace-dock .signature-mobile-primary .mobile-workspace-item').length===5);
  await dock.locator('.signature-mobile-primary .mobile-workspace-item').first().waitFor();
  assert.equal(await dock.locator('.signature-mobile-primary .mobile-workspace-item').count(),5);
  await page.screenshot({path:out+'/jobs.png'});
  await page.goto(server.base+'/saas/workspace.html#communications/phone');
  const pad=page.locator('.ph-keypad .ph-pad');
  await pad.waitFor();
  await page.waitForFunction(code=>document.documentElement.dataset.preferredLocale===code,locale);
  await page.screenshot({path:out+'/phone-'+locale+'.png'});
  const digits=pad.locator('.ph-key');
  const one=await digits.nth(0).boundingBox(), three=await digits.nth(2).boundingBox();
  console.log('RTL keypad one and three x:',one.x,three.x);
  if(!baseline)assert.ok(one.x<three.x);
  await digits.nth(0).click(); await digits.nth(1).click(); await digits.nth(2).click();
  assert.equal(await page.locator('input.ph-number').inputValue(),'123');
  for(const name of ['recents','contacts','keypad']){
    const button=dock.locator('[aria-controls="dialer-panel-'+name+'"]');
    await button.click();
    await page.locator('#dialer-panel-'+name).waitFor();
  }
  if(!baseline)assert.equal(await dock.locator('.mobile-phone-sections').count(),1);
  await page.route('**/api/saas/staff-chat**',route=>{
    if(route.request().method()==='POST')return route.fulfill({status:503,json:{error:'Synthetic provider detail'}});
    const created_at=new Date().toISOString();
    return route.fulfill({json:{unread:2,messages:[
      {id:'seen',mine:true,sender_name:'Fixture Owner',sender_role:'owner',created_at,message:'Fixture seen message',read_by:['Alex أبجد'],delivered_count:1},
      {id:'delivered',mine:true,sender_name:'Fixture Owner',sender_role:'owner',created_at,message:'Fixture delivered message',read_by:[],delivered_count:1},
      {id:'sent',mine:true,sender_name:'Fixture Owner',sender_role:'owner',created_at,message:'Fixture sent message',read_by:[],delivered_count:0}
    ]}});
  });
  await page.evaluate(()=>window.SuperProStaffChat.open());
  await page.locator('#gds-staff-chat-panel').waitFor();
  await page.locator('[data-id="seen"]').waitFor();
  if(!baseline){
    for(const [index,id] of ['seen','delivered','sent'].entries()) {
      assert.ok((await page.locator(`[data-id="${id}"] .sc-ticks`).innerText()).includes(receipts[locale][index]));
    }
    const chat=page.locator('#gds-staff-chat-panel');
    await chat.locator('textarea').fill('Fixture failed message');
    await chat.locator('.sc-send').click();
    await page.getByText(receipts[locale][3],{exact:true}).first().waitFor();
  }
  await page.screenshot({path:out+'/chat-'+locale+'.png'});
  if(!baseline){
    const name=page.locator('.workspace-mobile-identity bdi');
    assert.equal(await name.getAttribute('title'),'Harbour خدمات Regional Equipment and Maintenance Operations');
  }
  console.log('PASS populated Jobs, five navigation controls, RTL keypad, phone sections and Team Chat');
} finally {
  await browser?.close();
  await server.stop();
}

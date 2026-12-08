import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const out = process.argv[2];
const homepageOnly = process.argv.includes('--homepage-only');
mkdirSync(out,{recursive:true});
const require = createRequire(import.meta.url);
const axe = readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
const server = await startServer();
let browser;
try {
  browser = await chromium.launch();
  console.log(process.version, browser.version());
  for (const width of [320,360,768,1440]) for (const scheme of ['light','dark']) {
    const context=await browser.newContext({viewport:{width,height:900},colorScheme:scheme,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage();
    await page.goto(server.base + '/');
    const film = page.locator('#brand-film video.lx-brand-film');
    assert.equal(await film.count(), 1);
    const frame = await page.evaluate(() => {
      const brand = document.querySelector('.sp-brand__lockup').getBoundingClientRect();
      const actions = document.querySelector('.sp-nav__actions').getBoundingClientRect();
      return { fit: document.documentElement.scrollWidth <= innerWidth + 1,
        brand: brand.width, overlap: brand.right > actions.left };
    });
    assert.ok(frame.fit && frame.brand > 10 && !frame.overlap, JSON.stringify(frame));
    await film.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('#brand-film video').getAttribute('poster') ===
      '/saas/media/brand/oprun-globe-poster-960.webp');
    const media = await film.evaluate(video => ({
      manual: video.paused && video.controls && video.playsInline && !video.autoplay && !video.loop,
      sources: [...video.querySelectorAll('source')].map(source => [source.getAttribute('src'), source.type]),
      captions: [...video.textTracks].some(track => track.kind === 'captions' && track.language === 'en'),
    }));
    assert.equal(media.manual, true);
    assert.deepEqual(media.sources, [
      ['/saas/media/demos/oprun-brand.webm', 'video/webm'],
      ['/saas/media/demos/oprun-brand.mp4', 'video/mp4'],
    ]);
    assert.equal(media.captions, true);
    if (width === 1440 && scheme === 'dark') {
      await film.evaluate(video => video.play());
      await page.waitForFunction(() => document.querySelector('#brand-film video').currentTime > 0);
      await film.evaluate(video => video.pause());
    }
    console.log('PASS homepage brand film', width, scheme);
    if (!homepageOnly) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({path:path.join(out,`home-${width}-system-${scheme}.png`)});
    }
    await context.close();
  }
  if (!homepageOnly) await reviewWorkspaceAndSignIn();
} finally {
  await browser?.close();
  await server.stop();
}

async function reviewWorkspaceAndSignIn() {
  for(const [choice,scheme,want] of [['system','light','light'],['system','dark','dark'],['light','dark','light'],['dark','light','dark']]){
    const context=await browser.newContext({viewport:{width:768,height:900},colorScheme:scheme,serviceWorkers:'block'});
    await context.addInitScript(mode=>{if(mode!=='system')localStorage.setItem('oprun-appearance',mode)},choice);
    const page=await context.newPage();
    await page.goto(server.base+'/saas/sign-in.html');
    assert.equal(await page.locator('html').getAttribute('data-theme'),want);
    await page.evaluate(axe);
    const serious=await page.evaluate(async()=>(await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.id,v.nodes.map(n=>n.target)]));
    assert.deepEqual(serious,[]);
    await page.screenshot({path:path.join(out,`sign-in-${choice}-${scheme}.png`)});
    await context.close();
  }

  const communicationOwner=await seedOwner(server,{business:'Harbour خدمات Synthetic',email:'int03-communications@example.test'});
  const locales=[
    ['en',390,'dark','Connect number','Message your team…','Send'],
    ['hi',820,'light','नंबर जोड़ें','अपनी टीम को संदेश लिखें…','भेजें'],
    ['ur',1440,'dark','نمبر منسلک کریں','اپنی ٹیم کو پیغام لکھیں…','بھیجیں'],
    ['ar',390,'light','ربط الرقم','اكتب رسالة لفريقك…','إرسال']
  ];
  for(const [locale,width,scheme,setup,placeholder,send] of locales){
    const pref=await server.call('PUT','/api/saas/preferences/language',{cookie:communicationOwner.cookie,body:{locale}});
    assert.equal(pref.status,200);
    const context=await ownerContext(browser,server,communicationOwner,{viewport:{width,height:900},colorScheme:scheme,reducedMotion:'reduce'});
    const page=await context.newPage();
    await page.goto(server.base+'/saas/workspace.html#communications/phone');
    const phone=page.locator('#dialer-view');
    await phone.getByRole('link',{name:setup,exact:true}).waitFor();
    assert.equal(await page.locator('html').getAttribute('dir'),['ur','ar'].includes(locale)?'rtl':'ltr');
    await page.screenshot({path:path.join(out,`phone-keypad-${locale}-${width}.png`)});
    await page.evaluate(()=>window.SuperProStaffChat.open());
    const chat=page.locator('#gds-staff-chat-panel');
    await chat.getByPlaceholder(placeholder,{exact:true}).waitFor();
    assert.equal(await chat.locator('.sc-send').textContent(),send);
    const area=chat.locator('textarea');
    assert.ok(await area.evaluate(node=>document.activeElement===node));
    await page.screenshot({path:path.join(out,`chat-composer-${locale}-${width}.png`)});
    console.log('PASS rendered setup and chat composer',locale,width,scheme);
    await context.close();
  }

  for(const model of ['service','product','hybrid']){
    const owner=await seedOwner(server,{business:`Southern Coast Synthetic ${model} Operations`,email:`int03-${model}@example.test`});
    const send=async(method,url,body,status)=>{
      const r=await server.call(method,url,{cookie:owner.cookie,body});
      assert.equal(r.status,status,r.text);
      return r.json;
    };
    const config='/api/saas/workspace-configuration';
    const interview='/api/saas/onboarding/interview';
    const {session}=await send('GET',interview,undefined,200);
    const value=[...(model!=='service'?['products: Retail equipment']:[]),...(model!=='product'?['services: Equipment installation']:[])].join('\n');
    await send('PUT',interview+'/answers/business_activities',{value,state:'answered',revision:session.revision},200);
    const {proposal,current}=await send('GET',config+'/adaptive-proposal',undefined,200);
    await send('POST',config+'/adaptive-proposal/approve',{consent:true,expected_revision:current.revision,expected_context:current.context,proposal_token:proposal.proposal_token},201);
    for(let index=1; index<=5; index++){
      const customer=(await send('POST','/api/saas/customers',{name:`Synthetic regional purchasing and service customer ${index}`},201)).id;
      const enquiry=(await send('POST','/api/saas/pipeline/enquiries',{title:`Synthetic equipment enquiry ${index}`,customer_id:customer},201)).id;
      const quote = await send('POST',`/api/saas/pipeline/enquiries/${enquiry}/quote`,{amount:125.75*index,gst_applies:false},201);
      if (index===1 && model!=='product') {
        const route='/api/saas/finance/documents/'+quote.id;
        const {document}=await send('GET',route,undefined,200);
        await send('POST',route+'/approve',{revision:document.revision},200);
        await send('POST',route+'/issue',{},200);
        await send('POST',`/api/saas/business-hub/quote/${quote.id}/accept`,{revision:document.revision,evidence:'Synthetic fixture acceptance'},200);
        const booking=await send('POST',`/api/saas/pipeline/quotes/${quote.id}/book`,{revision:document.revision,start_at:new Date(Date.now()+86400000).toISOString()},201);
        const job='/api/saas/pipeline/jobs/'+booking.work_order_id;
        await send('POST',job+'/complete',{},200);
        await send('POST',job+'/invoice',{},201);
      }
    }
    if(model!=='service')await send('POST','/api/saas/stock/items',{name:'Synthetic commercial replacement assembly',unit:'each',cost:2},201);
    await send('PUT','/api/saas/studio-projects/'+randomUUID(),{
      expected_version:0,mutation_id:randomUUID(),document:{kind:'creative',title:'Synthetic product walkthrough',idea:'Local fixture',prompt:'',script:'',scenes:[],fields:{},media_ids:[]}
    },200);
    const width=model==='service'?390:model==='product'?820:1440;
    const c=await ownerContext(browser,server,owner,{viewport:{width,height:900},colorScheme:model==='product'?'light':'dark',reducedMotion:'reduce'});
    const page=await c.newPage();
    for(const [route,id] of [['today/home','dashboard'],['customers/directory','customers'],['work/quotes','quotes'],['work/bookings','bookings'],['work/jobs','jobs'],['growth/media','video'],['money/sales','finsales'],['communications/inbox','unifiedinbox'],['growth/hub','growth'],['setup/settings','onboarding']]){
      await page.goto(server.base+'/saas/workspace.html#'+route);
      const view=page.locator(`#${id}-view`);
      await view.waitFor();
      const condition=await page.evaluate(()=> {
        const launchers=[...document.querySelectorAll('#workspace-assistance :is(.sc-launch,.copilot-launch)')].filter(el=>el.getClientRects().length);
        return {fit:document.documentElement.scrollWidth<=innerWidth+1,
          launcherPositions:launchers.map(el=>[getComputedStyle(el).position,getComputedStyle(el.parentElement).position])};
      });
      assert.ok(condition.fit,route);
      assert.ok(condition.launcherPositions.every(pair=>pair.every(mode=>mode!=='fixed')),JSON.stringify(condition));
      if (['customers','quotes','finsales','dashboard','video'].includes(id)||(['bookings','jobs'].includes(id)&&model!=='product')){
        await page.screenshot({path:path.join(out,`workspace-${model}-${id}-${width}.png`)});
      }
      if (['onboarding','unifiedinbox','growth','finsales'].includes(id)){
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        await page.screenshot({path:path.join(out,`clearance-${model}-${id}-${width}.png`)});
      }
    }
    console.log('PASS populated synthetic',model,width);
    await c.close();
  }
}

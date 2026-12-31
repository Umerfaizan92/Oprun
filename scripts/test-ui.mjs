// Real-browser regression checks against an isolated local server and throwaway accounts.
// Setup: npx playwright install chromium; npm run test:ui
import { chromium } from 'playwright';
import {createDb} from '../src/db.js';
import { startServer } from './test-server.mjs';
import { randomBytes } from 'node:crypto';
import {verificationCodeDigest} from '../src/recovery-verification.js';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const secret=()=>randomBytes(32).toString('hex');
const adminKey=randomBytes(32).toString('hex');
const otpEnv={SAAS_SESSION_SECRET:secret()};
// Accelerated multi-context browser qualification shares one loopback address.
// Dedicated API rate-limit contracts retain their independent low limits.
const server=await startServer({
  ...otpEnv,
  SAAS_VERIFICATION_TEST_MODE:'1',
  ADMIN_API_KEY:adminKey,
  API_RATE_LIMIT_TEST:'50000'
});
const {base,dbPath}=server;
let browser;const errors=[],results=[],failedFounderRequests=[],failedOperatorRequests=[];
const check=async(name,fn)=>{await fn();results.push(name);console.log('PASS',name)};
const screenshot=async(page,name)=>{if(process.env.UI_SCREENSHOT_DIR){fs.mkdirSync(process.env.UI_SCREENSHOT_DIR,{recursive:true});try { await page.screenshot({path:path.join(process.env.UI_SCREENSHOT_DIR,name+'.png'),fullPage:true}); }
  catch(error) { console.error('Screenshot failure',JSON.stringify({name,checksCompleted:results.length,viewport:page.viewportSize()})); throw error; }}};
try{
  assert.ok((await fetch(base+'/healthz')).ok,'local server starts');
  browser=await chromium.launch({headless:true,...(process.env.UI_CHROMIUM_PATH?{executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}:{} )});
  console.log('Chromium',browser.version());
  const context=await browser.newContext({serviceWorkers:'block'});const page=await context.newPage();page.setDefaultTimeout(15000);// E-036: 8s missed slow re-renders under CI load at different steps (lines 173, 220, 235); other UI suites use 10-12s
  page.on('pageerror',e=>errors.push(e.message));
  await check('MB-10: the retired old landing page address opens the current home page',async()=>{
    await page.setViewportSize({width:390,height:900});await page.goto(base+'/saas/index.html');
    assert.equal(new URL(page.url()).pathname,'/');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  });
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:900});await page.goto(base+'/saas/sign-in.html');
    await check(`sign-in at ${width}px: no horizontal overflow; shared font and separate business form`,async()=>{
      const initial=await page.locator('html').evaluate(root=>({
        device:root.dataset.device,shell:root.dataset.shell,pointer:root.dataset.pointer,
        theme:root.dataset.theme,systemLight:matchMedia('(prefers-color-scheme: light)').matches,
      }));
      assert.equal(initial.device,width<700?'phone':width<1024?'tablet':'desktop');
      assert.equal(initial.shell,'browser');
      assert.equal(initial.pointer,'fine');
      assert.equal(initial.theme,initial.systemLight?'light':'dark');
      const email=page.locator('#login-form input[name=email]');
      await email.focus();
      await email.press('Tab');
      assert.equal(await email.evaluate(element=>document.activeElement===element),false);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const fit=await page.evaluate(()=>({height:innerHeight,scroll:document.documentElement.scrollHeight,main:document.querySelector('main').getBoundingClientRect().height}));assert.ok(fit.scroll<=fit.height+1,JSON.stringify({width,...fit}));
      assert.match(await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily),/Manrope/);
      assert.equal(await page.locator('#operator-form').count(),0);assert.ok(await page.locator('#login-form').isVisible());const operatorLink=page.locator('#signin-operator-link');assert.equal(await operatorLink.count(),1,'preserved Operator sign-in entry (T-078)');assert.ok(await operatorLink.isVisible());assert.equal(await page.locator('#sign-in-install-link, a[href*="install"]').filter({visible:true}).count(),0,'no Install entry on Business sign-in');
      await page.locator('#login-form .pw-eye').click();assert.equal(await page.locator('#login-form input[name=password]').getAttribute('type'),'text');
      await page.locator('#login-form .pw-eye').click();assert.equal(await page.locator('#login-form input[name=password]').getAttribute('type'),'password');
    });
    await screenshot(page,'signin-'+width);
  }
  await check('sign-in desktop mode removes tall blank columns and keeps MFA reachable',async()=>{
    for(const height of [1760,2100]){
      await page.setViewportSize({width:980,height});await page.goto(base+'/saas/sign-in.html');
      const form=await page.locator('.auth-form-side').boundingBox(),features=await page.locator('.signin-feature-panel').boundingBox(),footer=await page.locator('.sp-global-trust-footer').boundingBox();assert.ok(form.width>=980*.7);assert.ok(features.y>=form.y+form.height);assert.ok(footer.y-features.y-features.height<48,JSON.stringify({features,footer}));assert.ok(Math.abs(footer.y+footer.height-height)<=2,JSON.stringify(footer));assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1));assert.ok(Number.parseFloat(await page.locator('input[name=email]').evaluate(e=>getComputedStyle(e).fontSize))>=24);assert.equal(await page.locator('.signin-feature').count(),6);
      await page.locator('#mfa-details summary').click();assert.ok(await page.locator('input[name=mfa_code]').isVisible());await page.locator('#mfa-details summary').click();await screenshot(page,'signin-tall-desktop-mode-'+height);
    }
  });
  await page.goto(base+'/saas/sign-in.html#operator');await page.waitForURL(base+'/saas/operator-sign-in.html');await check('legacy operator deep link opens separate founder sign-in',async()=>assert.ok(await page.locator('#operator-form').isVisible()));
  const password='UI-only-'+secret()+'!';
  const post=async(url,data)=>{const r=await context.request.post(base+url,{data});assert.ok(r.ok(),`${url}: ${r.status()} ${await r.text()}`);return r.json()};
  const registration=await post('/api/saas/registration/start',{business_name:'Design Test Services',identifier_type:'ABN',business_identifier:'33051775556',state:'WA',postcode:'6000',full_name:'UI Test Owner',email:'ui.owner@example.test',phone:'0411222667',password,confirm_password:password,plan_id:'starter',accept_terms:true,terms_version:'2026-09'});
  await post('/api/saas/registration/verify',{pending_id:registration.pending_id,email_code:registration.delivery.test_codes.email,sms_code:registration.delivery.test_codes.sms});
  await post('/api/saas/login',{email:'ui.owner@example.test',password});
  const me=await (await context.request.get(base+'/api/saas/me')).json();
  const legal=await (await context.request.get(base+'/api/saas/legal')).json();await post('/api/saas/legal/accept',{version:legal.version,agree:true});
  await page.goto(base+'/saas/workspace.html');
  await page.evaluate(slug=>{localStorage.setItem(`gds-tour-${slug}`,'done');localStorage.setItem(`gds-tour-${slug}-setup`,'prompted')},me.organisation.slug);
  const release=await (await context.request.get(base+'/api/saas/releases/latest')).json();if(release.release)await page.evaluate(v=>localStorage.setItem('superpro_release_seen:'+v,'1'),release.release.version);
  await page.reload();await page.locator('#workspace').waitFor({state:'visible'});
  await check('terms dialog fits its content on mobile and tall desktop-mode screens',async()=>{
    const db=createDb(dbPath);try{db.prepare('DELETE FROM legal_acceptances').run()}finally{db.close()}
    for(const width of [390,980]){
      await page.setViewportSize({width,height:1500});await page.reload();const dialog=page.locator('dialog.legal-modal');await dialog.waitFor({state:'visible'});
      const b=await dialog.boundingBox();assert.ok(b.height<600,JSON.stringify(b));assert.ok(b.y>=0&&b.y+b.height<=1501);
      assert.equal(await dialog.getByRole('button',{name:'I agree and continue'}).isEnabled(),false);
      await screenshot(page,'compact-terms-'+width);await dialog.locator('#legal-agree').check();await dialog.getByRole('button',{name:'I agree and continue'}).click();await dialog.waitFor({state:'hidden'});
      if(width===390){const d=createDb(dbPath);try{d.prepare('DELETE FROM legal_acceptances').run()}finally{d.close()}}
    }
    await page.setViewportSize({width:1440,height:900});await page.locator("body[data-lux-rail=pinned]").waitFor();await page.locator("#business-navigation:not([inert]) #logout").waitFor({state:"visible"});assert.ok(await page.locator("#logout").isEnabled());
  });
  // Dismiss first-run notices in this throwaway workspace; no production records are touched.
  await page.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.querySelector('[data-tour-skip]')?.click()});
  await check('business navigation resolves every owner route to one visible view',async()=>{
    const views=await page.evaluate(()=>window.SuperProNav?.DOMAINS.flatMap(d=>d.items.filter(i=>!i.roles||i.roles.includes('owner')))||[]);
    // Source-driven canonical routes, including the views whose data starts empty.
    const hashes=views.length?views.map(v=>v.path):['today/home','today/approvals','customers/list','customers/stock','customers/inbox','customers/jobs','people/workers','people/staff','people/hiring','marketing/studio','marketing/growth','marketing/search','marketing/connections','money/ledger','money/billing','setup/settings','setup/import','setup/print','setup/trust','setup/help','setup/manual'];
    for(const hash of hashes){const found=views.find(v=>v.path===hash),expected=found?.merged||found?.view;await page.evaluate(h=>{location.hash=h},hash);await page.waitForTimeout(80);if(expected)await page.locator('#'+expected+'-view').waitFor({state:'visible',timeout:8000}).catch(()=>{}); // TR-72: a page's code loads on first open
    assert.equal(await page.locator('#workspace .view:visible').count(),1,hash); // TR-60: a merged address opens the page it became
    if(expected)assert.ok(await page.locator('#'+expected+'-view').isVisible(),hash)}
    console.log('Business routes checked:',hashes.length);
  });
  await check('AI Receptionist is one self-service section; old phone and calls routes point to it',async()=>{
    const pageErrors=[];const onError=e=>pageErrors.push(String(e.message||e));page.on('pageerror',onError);
    await page.evaluate(()=>{location.hash='communications/receptionist'});
    // T-177: the five cards are steps; the step list opens each one.
    await page.locator('#receptionist-view .rx-steps [data-rx-step="1"]').click();
    await page.locator('#receptionist-view .rx-step').first().waitFor({state:'visible'});
    assert.equal(await page.locator('#receptionist-view .rx-step').count(),5);
    await page.locator('#receptionist-view .rx-steps [data-rx-step="5"]').click();assert.ok(await page.locator('#receptionist-view .rx-step').nth(4).isVisible());
    assert.equal(await page.locator('#receptionist-view .rx-step:visible').count(),1);
    await page.locator('#receptionist-view .rx-steps [data-rx-step="1"]').click();
    assert.equal(await page.locator('#receptionist-view h1').first().textContent(),'AI Receptionist');
    assert.ok(await page.locator('#receptionist-view input[name=api_key][type=password]').isVisible());
    assert.ok(await page.locator('#receptionist-view a[href^="https://portal.telnyx.com"]').count()>=3);
    assert.equal(await page.locator('#receptionist-view').getByText('Save isolated draft').count(),0);
    await screenshot(page,'ai-receptionist-desktop');await page.setViewportSize({width:390,height:844});await page.locator('#receptionist-view .rx-step').first().scrollIntoViewIfNeeded();await screenshot(page,'ai-receptionist-phone');await page.setViewportSize({width:1440,height:900});
    // TR-60: the older addresses open this page at the matching step; the old sections keep their IDs.
    for(const [hash,step] of [['communications/numbers',1],['communications/calls-sms',3],['communications/call-handling',3],['phone',1],['voiceflow',3]]){await page.evaluate(()=>{location.hash='dashboard'});await page.locator('#dashboard-view').waitFor({state:'visible'});await page.evaluate(h=>{location.hash=h},hash);await page.locator('#receptionist-view').waitFor({state:'visible'});await page.waitForFunction(()=>location.hash==='#communications/receptionist');await page.locator(`#receptionist-view .rx-steps [data-rx-step="${step}"][aria-current=step]`).waitFor();assert.ok(await page.locator('#receptionist-view .rx-step').nth(step-1).isVisible(),hash)}
    for(const id of ['phone','calls','voiceflow'])assert.equal(await page.locator(`#${id}-view`).count(),1,`#${id}-view kept`);
    assert.equal(await page.locator('#business-navigation [data-nav-page="phone"], #business-navigation [data-nav-page="calls"], #business-navigation [data-nav-page="voiceflow"]').count(),0,'merged pages leave the menu');
    page.off('pageerror',onError);assert.deepEqual(pageErrors,[]);
  });
  await check('Website is one self-service section; older website, SEO and backlink addresses still open',async()=>{
    const pageErrors=[];const onError=e=>pageErrors.push(String(e.message||e));page.on('pageerror',onError);
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>{location.hash='website/home'});
    await page.locator('#websitehub-view .ws-tabs').waitFor({state:'visible'});
    assert.equal(await page.locator('#websitehub-view h1').first().textContent(),'Website');
    assert.equal(await page.locator('#websitehub-view .ws-tabs [role=tab]').count(),6);
    await page.locator('#websitehub-view .rx-checks li').first().waitFor({state:'visible'});
    await page.locator('#websitehub-view .ws-tabs [role=tab]',{hasText:'Domain'}).click();
    await page.locator('#websitehub-view a[href^="https://www.spaceship.com/domain-search/"]').waitFor({state:'visible'});
    await page.locator('#websitehub-view .ws-tabs [role=tab]',{hasText:'Build'}).click();
    await page.locator('#websitehub-view').getByText('B. Bring in your existing website').waitFor({state:'visible'});
    // W-18: Growth shows the AI answer engines panel; with no site yet it explains what to do first.
    await page.locator('#websitehub-view .ws-tabs [role=tab]',{hasText:'Growth'}).click();
    await page.locator('#websitehub-view h2',{hasText:'AI answer engines'}).waitFor({state:'visible'});
    await page.locator('#websitehub-view').getByText('Create and publish your website first').waitFor({state:'visible'});
    await page.locator('#websitehub-view .ws-tabs [role=tab]',{hasText:'Build'}).click();
    await screenshot(page,'website-desktop');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);const vis=await page.evaluate(()=>{const v=document.querySelector('#websitehub-view');const t=v?.querySelector('.ws-tabs');return {hidden:v?.hidden,display:v&&getComputedStyle(v).display,tabs:t?getComputedStyle(t).display:null,hash:location.hash,rect:t?.getBoundingClientRect().toJSON()}});if(!vis.rect||vis.hidden)console.log('website view on phone:',JSON.stringify(vis));await page.evaluate(()=>window.scrollTo(0,0));await screenshot(page,'website-phone');
    const wide=await page.evaluate(()=>document.querySelector('#websitehub-view').scrollWidth>document.documentElement.clientWidth+2);assert.equal(wide,false,'no sideways scrolling on a phone');
    await page.setViewportSize({width:1440,height:900});
    const nav=await page.evaluate(()=>{const ds=window.SuperProNav?.DOMAINS||[];const items=ds.flatMap(d=>d.items);const find=h=>items.find(i=>i.path===h||(i.alias||[]).includes(h))?.view;return {group:ds.find(d=>d.id==='growth')?.items.filter(i=>!i.secondary&&['websitehub','seobuilder','seocentre'].includes(i.view)).map(i=>i.view),builder:find('growth/website-builder'),b06:find('b06/builder'),seo:find('growth/seo'),backlinks:find('b06/backlinks'),domain:find('growth/website-domain')}});
    if(nav.group){assert.deepEqual(nav.group,['websitehub'],'Website is the one main entry; its tools sit under More (T-171)');assert.equal(nav.builder,'seobuilder');assert.equal(nav.b06,'seobuilder');assert.equal(nav.seo,'seocentre');assert.equal(nav.backlinks,'backlinks');assert.equal(nav.domain,'website');}
    await page.evaluate(()=>{location.hash='website/backlinks'});await page.locator('#backlinks-view a[href="#website/home"]').waitFor({state:'visible'});
    page.off('pageerror',onError);assert.deepEqual(pageErrors,[]);
  });
  await check('Business setup is step by step and saved per step; Add worker is three steps on a phone',async()=>{
    const touch=await browser.newContext({serviceWorkers:'block',hasTouch:true,isMobile:true,viewport:{width:390,height:844},storageState:await context.storageState()});
    try{
      const p=await touch.newPage();await p.goto(base+'/saas/workspace.html#setup/settings');
      const label=p.locator('.setup-stepper-label').first();await label.waitFor({state:'visible'});
      await p.evaluate(()=>{const e=document.getElementById('business-type');if(!e.value)e.value='Plumbing services'});
      const start=Number((await label.textContent()).match(/Step (\d+)/)[1]);
      assert.match(await label.textContent(),/of 8/);
      const saved=p.waitForResponse(r=>r.url().endsWith('/api/saas/onboarding')&&r.request().method()==='PUT');
      await p.locator('#setup-step-next').click();const res=await saved;assert.equal(res.status(),200,'each step saves');
      assert.match(await label.textContent(),new RegExp('Step '+Math.min(start+1,8)+' of 8'));
      assert.equal(await p.locator('#onboarding-form .settings-content > article:not([hidden])').count(),1,'one section per screen');
      await p.reload();await label.waitFor({state:'visible'});assert.match(await label.textContent(),new RegExp('Step '+Math.min(start+1,8)+' of 8'),'the step is remembered');
      while(await p.locator('#setup-step-next').isVisible()){await p.locator('#setup-step-next').click();if(await p.locator('#setup-review').isVisible())break;}
      assert.equal(await p.locator('#setup-review li').count(),8,'review lists every section');
      await p.locator('#setup-review li').nth(1).getByRole('button',{name:'Edit'}).click();assert.match(await label.textContent(),/Step 2 of 8/);
      await p.evaluate(()=>{location.hash='people/workers'});await p.locator('#worker-form').waitFor({state:'attached'});
      await p.evaluate(()=>{const b=[...document.querySelectorAll('[aria-controls="workforce-view-section-0"]')].find(x=>x.getClientRects().length);b&&b.click()});
      const step=p.locator('.worker-step-label');await step.waitFor({state:'visible'});assert.match(await step.textContent(),/Step 1 of 3/);
      assert.equal(await p.locator('#worker-form [name=role_title]').isVisible(),false,'role comes on the next screen');
      await p.locator('.worker-step-actions .primary-button').click();assert.match(await step.textContent(),/Step 1 of 3/,'an empty name stops the step');
      await p.fill('#worker-form [name=full_name]','Step Test Worker');await p.locator('.worker-step-actions .primary-button').click();assert.match(await step.textContent(),/Step 2 of 3/);
      await p.fill('#worker-form [name=role_title]','Technician');await p.locator('.worker-step-actions .primary-button').click();assert.match(await step.textContent(),/Step 3 of 3/);
      assert.equal(await p.locator('#worker-form button[type=submit]').isVisible(),true);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scrolling');
    }finally{await touch.close()}
  });
  await check('Bookings has reminder and confirmation settings that save',async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>{location.hash='work/bookings'});
    const box=page.locator('#bookings-view details.pl-reminders');await box.waitFor({state:'visible'});
    await box.locator('summary').click();await box.locator('select[name=customer_mode]').waitFor({state:'visible'});
    assert.equal(await box.locator('select[name=customer_mode]').inputValue(),'approve','customer messages wait for approval by default');
    await box.locator('select[name=customer_mode]').selectOption('off');await box.getByRole('button',{name:'Save'}).click();
    await page.locator('#bookings-view [data-pl-status]',{hasText:'Reminder settings saved.'}).waitFor();
  });
  await check('Jobs uses visible shared depth, heading icons and actual hover feedback',async()=>{
    await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>location.hash='customers/jobs');await page.locator('#jobs-view').waitFor({state:'visible'});
    const card=page.locator('#jobs-view .sp-surface-card:visible').first();await card.waitFor({state:'visible'});assert.ok(await card.locator('.sp-section-icon').count()>0);await card.hover();await page.waitForTimeout(220);assert.notEqual(await card.evaluate(e=>getComputedStyle(e).translate),'none');await screenshot(page,'jobs-shared-layering');await page.mouse.move(0,0);
  });
  await check('live card heading updates retain one shared icon without mutation loops',async()=>{
    await page.evaluate(()=>{const card=document.createElement('section');card.id='sp-test-live-card';card.className='panel';card.innerHTML='<h2>Live jobs</h2>';document.querySelector('#jobs-view').append(card)});
    const card=page.locator('#sp-test-live-card');await card.locator('.sp-section-icon').waitFor();
    await card.locator('h2').evaluate(e=>e.textContent='Updated jobs');await card.locator('.sp-section-icon').waitFor();
    await page.evaluate(()=>{window.spTestMutations=0;window.spTestObserver=new MutationObserver(r=>window.spTestMutations+=r.length);window.spTestObserver.observe(document.querySelector('#sp-test-live-card'),{childList:true,subtree:true})});
    await page.waitForTimeout(200);assert.equal(await card.locator('.sp-section-icon').count(),1);assert.equal(await page.evaluate(()=>window.spTestMutations),0);
    await page.evaluate(()=>{window.spTestObserver.disconnect();document.querySelector('#sp-test-live-card').remove();delete window.spTestObserver;delete window.spTestMutations});
  });
  await check('short dashboard pages do not push the footer down with blank viewport space',async()=>{
    await page.evaluate(()=>location.hash='today/home');
    for(const width of [390,980,1440]){
      await page.setViewportSize({width,height:1500});await page.waitForTimeout(100);
      const footer=await page.locator('.app-footer').boundingBox(),trust=await page.locator('.sp-global-trust-footer').boundingBox();
      if(footer&&trust)assert.ok(trust.y-footer.y-footer.height<40,JSON.stringify({width,footer,trust}));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await screenshot(page,'compact-dashboard-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
  });
  await check('seven groups plus Setup preserve nested submenu pages and selected state',async()=>{
    const rail=page.locator('#business-navigation'); assert.equal(await rail.locator('[data-domain]').count(),8); assert.equal(await rail.locator('.navigation-page').count(),58); // +1: Website section (T-147), +1 Phone (T-183); -4 merged pages (TR-60)
    await page.locator('#logout:visible, .navigation-business-trigger:visible').first().waitFor();if(await page.locator('.navigation-business-trigger').isVisible())await page.locator('.navigation-business-trigger').click(); // desktop keeps a pinned rail (CENTRAL-159); narrower windows open the drawer
    await rail.locator('[data-domain=people]').click(); await rail.locator('[data-nav-page=team]').click(); await page.locator('#team-view').waitFor({state:'visible'});
    assert.equal(await rail.locator('[data-nav-page=team]').getAttribute('aria-current'),'page'); assert.equal(await page.locator('.portal-subtabs [data-jump]').count(),0);
  });
  await check('nested navigation supports keyboard and a mobile drawer',async()=>{
    await page.setViewportSize({width:980,height:900}); await page.locator('.navigation-business-trigger').waitFor({state:'visible'}); // the drawer exists below the pinned-rail width
    await page.locator('.navigation-business-trigger').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#business-navigation').getAttribute('data-drawer'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#business-navigation').getAttribute('data-drawer'),'false');
    assert.equal(await page.locator('.navigation-business-trigger').evaluate(e=>e===document.activeElement),true);
    await page.setViewportSize({width:1440,height:900}); await page.locator('#logout').waitFor({state:'visible'});
    const touch=await browser.newContext({serviceWorkers:'block',hasTouch:true,isMobile:true,viewport:{width:390,height:844},storageState:await context.storageState()});try{const p=await touch.newPage();await p.goto(base+'/saas/workspace.html');await p.locator('#workspace').waitFor({state:'visible'});await p.locator('#mobile-workspace-dock [data-dock-key=menu]').tap();await p.locator('#business-navigation [data-domain=setup]').tap();{const m=p.locator('[data-nav-page=manual]');if(!await m.isVisible()){await p.locator('[data-nav-page=support]').tap();await p.locator('#support-view').waitFor({state:'visible'});await p.locator('#mobile-workspace-dock [data-dock-key=menu]').tap();if(await p.locator('#business-navigation [data-domain=setup]').getAttribute('aria-expanded')!=='true')await p.locator('#business-navigation [data-domain=setup]').tap();}await m.tap();}await p.locator('#manual-view').waitFor({state:'visible'});assert.equal(await p.locator('#business-navigation').getAttribute('data-drawer'),'false');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}finally{await touch.close()}
  });
  await check('live update notice stays clear of the folded rail on phones and tablets',async()=>{
    const p=await context.newPage();try{await p.goto(base+'/saas/workspace.html');await p.locator('#workspace').waitFor({state:'visible'});await p.locator('#gds-live-toasts').waitFor({state:'attached'});
      await p.evaluate(()=>{document.querySelector('#gds-live-toasts').innerHTML='<div class="gds-live-toast success show"><span>✓</span><div><b>Live update</b><small>Notice geometry check</small></div></div>'});
      for(const width of [390,700,768,1440]){await p.setViewportSize({width,height:844});await p.mouse.move(width-4,600);await p.waitForFunction(()=>!document.body.classList.contains('navigation-drawer-open'));
        const g=await p.evaluate(()=>{const n=document.querySelector('#gds-live-toasts .gds-live-toast').getBoundingClientRect(),r=document.querySelector('.portal-rail').getBoundingClientRect();return{left:n.left,right:n.right,railRight:r.right,vw:innerWidth}});
        assert.ok(g.left>=g.railRight,'notice under rail at '+width+': '+JSON.stringify(g));assert.ok(g.right<=g.vw,'notice off screen at '+width+': '+JSON.stringify(g))}
    }finally{await p.close()}
  });
  await check('email centre separates folders and keeps drafts behind review',async()=>{
    await page.evaluate(()=>location.hash='b04/email');await page.locator('#mail-view').waitFor({state:'visible'});await page.mouse.move(1400,700);await page.locator('.portal-rail button:focus').evaluateAll(es=>es.forEach(e=>e.blur()));await page.waitForTimeout(220);await screenshot(page,'email-centre');await page.locator('#mail-view').getByRole('button',{name:'Compose',exact:true}).click();const dialog=page.locator('dialog.portal-modal');await dialog.locator('[name=recipient]').fill('ui-recipient@example.test');await dialog.locator('[name=subject]').fill('Review test');await dialog.locator('[name=body]').fill('An unsent draft for review.');await dialog.getByRole('button',{name:'Save draft for review'}).click();await dialog.waitFor({state:'hidden'});await page.locator('.portal-mail-row').filter({hasText:'Review test'}).click();await page.locator('dialog.portal-modal').getByRole('button',{name:'Approve reviewed version'}).waitFor();assert.equal(await page.locator('dialog.portal-modal').getByRole('button',{name:'Send approved email'}).count(),0);await page.locator('dialog.portal-modal').getByRole('button',{name:'Close',exact:true}).click();
  });
  await check('default workspace appearance follows System and persists manual themes',async()=>{
    const storageState=await context.storageState();
    const gold={light:'#9a6b16',dark:'#e6b455'};
    for (const [colorScheme,width] of [['light',390],['dark',1440]]) {
      const appearanceContext=await browser.newContext({
        storageState,colorScheme,viewport:{width,height:900},serviceWorkers:'block',
      });
      try {
        const themePage=await appearanceContext.newPage();
        const html=themePage.locator('html');
        const assertTheme=async theme=>{
          await themePage.waitForFunction(expected=>document.documentElement.dataset.theme===expected,theme);
          const tokens=await html.evaluate(root=>{
            const style=getComputedStyle(root);
            return ['--sp-accent','--sp-gold'].map(name=>style.getPropertyValue(name).trim().toLowerCase());
          });
          assert.deepEqual(tokens,[gold[theme],gold[theme]]);
        };
        await themePage.goto(base+'/saas/workspace.html');
        await themePage.locator('#workspace').waitFor({state:'visible'});
        await assertTheme(colorScheme);
        assert.ok(await themePage.locator('.sp-motion-visible').count()<=12);
        assert.equal(await themePage.locator('.sp-motion-toggle').count(),0);
        await themePage.waitForFunction(()=>document.documentElement.classList.contains('sp-motion-enabled'));
        await screenshot(themePage,`workspace-system-${colorScheme}-${width}`);
        await themePage.emulateMedia({reducedMotion:'reduce'});
        await themePage.waitForFunction(()=>!document.documentElement.classList.contains('sp-motion-enabled'));
        const manual=colorScheme==='light'?'dark':'light';
        await themePage.emulateMedia({colorScheme:manual});
        await assertTheme(manual);
        await themePage.emulateMedia({colorScheme});
        await assertTheme(colorScheme);
        // Wide windows show the Light / Dark / System segmented control (CENTRAL-238); narrower ones open the appearance dialog.
        const segmented=themePage.locator('.app-topbar .appearance-segmented:visible');
        if(await segmented.count()){
          const option=segmented.locator(`[role=radio][data-appearance="${manual}"]`);
          await option.focus();await option.press('Enter');
          assert.equal(await option.getAttribute('aria-checked'),'true');
        } else {
          const toggle=themePage.locator('.theme-toggle:visible').first();
          await toggle.focus();
          await toggle.press('Enter');
          const dialog=themePage.locator('dialog.workspace-appearance');
          await dialog.locator(`input[value="${manual}"]`).check();
          await dialog.getByRole('button',{name:'Done',exact:true}).click();
        }
        await assertTheme(manual);
        await themePage.reload();
        await themePage.locator('#workspace').waitFor({state:'visible'});
        await assertTheme(manual);
        await screenshot(themePage,`workspace-manual-${manual}-${width}`);
      } finally { await appearanceContext.close(); }
    }
  });
  assert.equal(await page.locator('#workspace-operator-link').isVisible(),false,'subscriber owners do not receive the founder shortcut');
  let integrationReads=0;page.on('request',r=>{if(new URL(r.url()).pathname==='/api/saas/integrations/self-service')integrationReads++});
  await page.evaluate(()=>location.hash='marketing/connections');
  await check('connectors page two stays selected while readiness details update',async()=>{
    const grid=page.locator('#self-service-integration-grid');
    await page.getByRole('tab',{name:'Your business connections',exact:true}).click();
    await grid.locator('[data-provider-card]').first().waitFor();
    const pager=page.locator('#self-service-integration-grid + .focus-pagination');
    assert.equal(await grid.locator('[data-provider-card="snapchat"]').count(),1,'Snapchat stays in the connection list');
    await pager.getByRole('button',{name:'Next →',exact:true}).click();
    await page.waitForTimeout(800);
    assert.match(await pager.innerText(),/Page 2 of/);
    const later=grid.locator('[data-provider-card]').filter({visible:true}).first();
    assert.ok(await later.isVisible(),'A connector on page two remains reachable');
    const laterProvider=await later.getAttribute('data-provider-card');const laterCard=grid.locator(`[data-provider-card="${laterProvider}"]`);
    await laterCard.locator('[data-connect-provider]').click();
    await page.waitForTimeout(400);
    assert.match(await pager.innerText(),/Page 2 of/);
    assert.ok(await laterCard.locator('[data-im-requirements]').isVisible());
    await screenshot(page,'connectors-second-page');
    const before=integrationReads;await page.waitForTimeout(700);assert.equal(integrationReads,before,'an idle connector list must not refetch itself');
    for(const provider of ['website','email_sms']){const card=grid.locator(`[data-provider-card="${provider}"]`);for(let n=0;n<3&&!await card.isVisible();n++)await pager.getByRole('button',{name:'Next →',exact:true}).click();assert.ok(await card.isVisible(),provider+' is reachable by paging');}
    for(let n=0;n<4&&!/Page 1 of/.test(await pager.innerText());n++)await pager.getByRole('button',{name:'← Previous',exact:true}).click();
    assert.match(await pager.innerText(),/Page 1 of/);
  });
  await check('connected TikTok resources stay separate from controls and save exact selections',async()=>{
    let selected=['test-tiktok-account'],saved=null;
    const fixture=async route=>{const response=await route.fetch(),data=await response.json();const item=data.integrations.find(x=>x.provider==='tiktok');Object.assign(item,{status:'connected',provider_ready:true,account_label:'UI Test Account',resources:[{id:'test-tiktok-account',label:'UI Test Account',type:'tiktok_account'}],selected_resources:selected.map(id=>({id})),last_test_status:'pass'});await route.fulfill({response,json:data})};
    await page.route('**/api/saas/integrations/self-service',fixture);
    await page.route('**/api/saas/integrations/self-service/tiktok/resources',async route=>{saved=route.request().postDataJSON().resource_ids;selected=saved;await route.fulfill({json:{ok:true}})});
    await page.evaluate(()=>window.loadSelfServiceIntegrations(true));await page.evaluate(()=>window.SuperProIntegrationManager.enhance());
    const card=page.locator('[data-provider-card="tiktok"]');await card.locator('[data-im-resource]').waitFor();
    for(const width of [390,980,1440]){
      await page.setViewportSize({width,height:1200});await page.waitForTimeout(200);const {actions,picker,box,input}=await card.evaluate(card=>{const rect=selector=>{const e=selector?card.querySelector(selector):card;return e?JSON.parse(JSON.stringify(e.getBoundingClientRect())):null};return {actions:rect('.integration-manager-actions'),picker:rect('.integration-resource-picker'),box:rect(),input:rect('[data-im-resource]')}});assert.ok(actions&&picker&&box&&input,JSON.stringify({width,actions,picker,box,input}));assert.ok(picker.y>=actions.y+actions.height-1,JSON.stringify({width,actions,picker}));assert.ok(input.width>0&&input.width<=20&&input.height<=20,JSON.stringify(input));assert.ok(picker.x>=box.x&&picker.x+picker.width<=box.x+box.width+1);await screenshot(page,'connected-tiktok-'+width);
    }
    await card.locator('[data-im-resource]').uncheck();
    const savedResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/saas/integrations/self-service/tiktok/resources'&&r.request().method()==='POST');
    const requests=[];const onRequest=r=>{if(r.url().includes('/integrations/self-service'))requests.push(r.method()+' '+new URL(r.url()).pathname+' '+(Date.now()%100000))};page.on('request',onRequest);
    savedResponse.catch(()=>{});
    await page.evaluate(()=>{window.__saveClicks=[];document.addEventListener('click',e=>{window.__saveClicks.push({phase:'capture',target:(e.target.outerHTML||String(e.target)).slice(0,140),x:e.clientX,y:e.clientY})},true);window.addEventListener('click',e=>{if(e.target.closest?.('[data-im-save]'))window.__saveClicks.push({phase:'reached-window',prevented:e.defaultPrevented})})});
    await card.getByRole('button',{name:'Save selection'}).hover();await page.mouse.move(980,470,{steps:3});
    assert.equal(await card.evaluate(c=>c.classList.contains('is-tilting')||c.classList.contains('tilt')),false,'E-036: a card with controls must not tilt under the pointer');
    await card.getByRole('button',{name:'Save selection'}).click({timeout:12000}).catch(async error=>{
      const state=await page.evaluate(()=>{const c=document.querySelector('[data-provider-card="tiktok"]'),b=c?.querySelector('[data-im-save]');const r=b?.getBoundingClientRect();const top=r&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return{save:b&&{text:b.textContent,disabled:b.disabled,rect:[r.x,r.y,r.width,r.height],covered:top&&top!==b&&!b.contains(top)?(top.id||top.className||top.tagName):null},checked:[...(c?.querySelectorAll('[data-im-resource]')||[])].map(i=>i.checked),viewport:[innerWidth,innerHeight],scrollY}});
      console.log('DIAG TikTok click state: '+JSON.stringify(state));throw error;});
    const response=await savedResponse.catch(async error=>{
      const state=await card.evaluate(c=>({checked:[...c.querySelectorAll('[data-im-resource]')].map(i=>i.checked),save:[...c.querySelectorAll('[data-im-save]')].map(b=>({text:b.textContent,disabled:b.disabled})),connected:c.isConnected,cards:document.querySelectorAll('[data-provider-card="tiktok"]').length}));
      console.log('DIAG TikTok save state: '+JSON.stringify({requests,state,clicks:await page.evaluate(()=>window.__saveClicks),named:await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Save selection').map(b=>{const r=b.getBoundingClientRect();return{attrs:[...b.attributes].map(a=>a.name).join(' '),inCard:!!b.closest('[data-provider-card="tiktok"]'),rect:[r.x|0,r.y|0,r.width|0,r.height|0]}}))}));throw error;});
    page.off('request',onRequest);
    assert.ok(response.ok(),'resource selection request must succeed');
    await page.waitForFunction(()=>!document.querySelector('[data-provider-card="tiktok"] [data-im-save]')?.disabled);
    assert.deepEqual(saved,[]);
    await page.unrouteAll({behavior:'wait'});
  });
  await check('Import help opens on mobile and supported files reach the dry-run review',async()=>{
    await page.setViewportSize({width:390,height:900});await page.evaluate(()=>location.hash='setup/import');await page.locator('#migration-view').waitFor({state:'visible'});
    await page.locator('#migration-help').click();await page.locator('.gds-support-panel').waitFor({state:'visible'});await page.locator('.gds-support-close').click();
    await page.locator('#migration-entity').selectOption('workers');await page.locator('#migration-file').setInputFiles({name:'example.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('unsupported fixture')});await page.waitForFunction(()=>document.querySelector('#migration-file-info').textContent.includes('.csv or .json'));
    await page.locator('#migration-file').setInputFiles({name:'workers.csv',mimeType:'text/csv',buffer:Buffer.from('Full name,Email\nImport Preview Person,preview@example.test\n')});await page.locator('#migration-preview').waitFor({state:'visible'});await page.locator('#migration-preview').click();await page.locator('#migration-result-panel').waitFor({state:'visible'});assert.match(await page.locator('#migration-counts').innerText(),/Will create/);await screenshot(page,'import-dry-run-mobile');
  });
  await check('Finance, Billing, setup and exports stay organised across phone and desktop widths',async()=>{
    for(const width of [390,980]){
      await page.setViewportSize({width,height:1200});
      for(const view of ['finance','billing','onboarding','exports']){
        await page.evaluate(view=>location.hash=view,view);await page.locator('#'+view+'-view').waitFor({state:'visible'});await page.waitForTimeout(180);
        if(view==='billing'){for(const label of ['Payment connections','Usage & add-ons']){await (width<=760?page.locator('#mobile-workspace-dock button',{hasText:label}).first():page.locator('#billing-view').getByRole('tab',{name:label,exact:true})).click();await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await screenshot(page,'billing-'+label.replaceAll(' ','-')+'-'+width)}}
        if(view==='exports'){assert.ok(await page.locator('#export-backup').isVisible());const backup=await page.locator('.export-backup').boundingBox(),grid=await page.locator('.export-grid').boundingBox();assert.ok(backup.width>=grid.width-2)}
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),view+' '+width);await screenshot(page,view+'-organised-'+width);
      }
    }
  });
  await page.evaluate(()=>location.hash='customers/list');await page.waitForTimeout(100);
  await check('customer dialog fits mobile and Cancel works with required fields empty',async()=>{
    await page.setViewportSize({width:390,height:700});
    // Open using the actual customer control, then test native validation/cancel behavior.
    await page.locator('#cust-new').click();const dialog=page.locator('#cust-dialog');assert.ok(await dialog.isVisible());
    const b=await dialog.boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=391&&b.y+b.height<=701,JSON.stringify(b));
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await dialog.isVisible(),false);
  });
  await check('Smart setup and Eligibility engine controls reach their working sections',async()=>{
    await page.evaluate(()=>location.hash='setup/settings');await page.locator('#onboarding-view').waitFor({state:'visible'});await page.getByRole('button',{name:'Smart setup',exact:true}).click();assert.equal(await page.locator('#industry-search').evaluate(e=>e===document.activeElement),true);
    await page.evaluate(()=>location.hash='customers/jobs');await page.locator('#jobs-view').waitFor({state:'visible'});await page.getByRole('button',{name:'Eligibility engine',exact:true}).click();await page.locator('#workforce-view').waitFor({state:'visible'});
  });
  await check('owner can find role authorisation and save employee permissions',async()=>{
    await page.evaluate(()=>location.hash='people/staff');await page.locator('#team-view').waitFor({state:'visible'});
    // E-036: intermittent timeout here (1 in 3 to 1 in 4 runs). On failure, record why the button is not visible.
    await page.locator('#team-open-invite').waitFor({state:'visible'}).catch(async error=>{
      const state=await page.evaluate(()=>{const b=document.querySelector('#team-open-invite'),r=b?.getBoundingClientRect(),hidden=[];
        for(let x=b;x;x=x.parentElement){const cs=getComputedStyle(x);if(x.hidden||x.inert||cs.display==='none'||cs.visibility!=='visible'||+cs.opacity===0)hidden.push(`${x.id||x.className||x.tagName} hidden=${x.hidden} inert=${x.inert} ${cs.display}/${cs.visibility}/${cs.opacity}`)}
        return{hash:location.hash,width:innerWidth,rect:r&&[r.x,r.y,r.width,r.height],hidden,visibleViews:[...document.querySelectorAll('.view')].filter(v=>!v.hidden).map(v=>v.id),openDialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.id)}});
      console.log('DIAG E-036 state: '+JSON.stringify(state));throw error;});
    const worker=await post('/api/saas/workers',{full_name:'UI Test Employee',email:'ui.employee@example.test',role_title:'Office employee',employment_type:'casual',work_status:'australian_citizen'});
    const invitation=await post('/api/saas/team-accounts/invitations',{worker_id:worker.id,email:'ui.employee@example.test',role:'employee'});
    const db=createDb(dbPath);
    try{const now=new Date().toISOString();db.prepare('INSERT INTO team_invite_verifications(invite_id,code_hash,expires_at,sent_at) VALUES (?,?,?,?)').run(invitation.id,verificationCodeDigest(otpEnv,'team-invite-email',invitation.id,'654321'),new Date(Date.now()+600000).toISOString(),now)}finally{db.close()}
    await post('/api/saas/team-accounts/accept',{token:invitation.invite_path.split('#')[1],email:'ui.employee@example.test',password,email_code:'654321',consent:true});
    await page.reload();await page.locator('[data-team-role]').waitFor({state:'visible'});
    const form=page.locator('[data-team-role]').first();
    const memberId=await form.getAttribute('data-team-role');
    const changeRole=async role=>{
      await form.locator('select').selectOption(role);
      const response=page.waitForResponse(r=>r.request().method()==='PATCH'&&
        new URL(r.url()).pathname===`/api/saas/team-accounts/members/${memberId}/role`);
      await form.getByRole('button',{name:'Save role'}).click();
      assert.ok((await response).ok(),`server accepted ${role} role`);
      await page.waitForFunction(({memberId,role})=>{
        const form=[...document.querySelectorAll('[data-team-role]')].find(node=>node.dataset.teamRole===memberId);
        const select=form?.querySelector('select');
        return select?.value===role && select.selectedOptions[0]?.defaultSelected;
      },{memberId,role});
    };
    await changeRole('manager');
    await page.waitForFunction(()=>document.querySelector('#team-status')?.textContent.includes('Role authorised'));
    await changeRole('employee');
    await page.locator('[data-staff-permissions]').first().click();const access=page.locator('.sp-access-dialog');await access.waitFor({state:'visible'});
    await page.setViewportSize({width:980,height:2000});const bounds=await access.boundingBox(),formBounds=await access.locator('form').boundingBox();assert.ok(bounds.height<1100,JSON.stringify(bounds));assert.ok(bounds.y+bounds.height-formBounds.y-formBounds.height<45);await screenshot(page,'staff-access-compact');
    await access.locator('select[name=mode]').selectOption('custom');await access.locator('input[value="customers.read"]').check();await access.getByRole('button',{name:'Save this member’s access'}).click();await page.waitForFunction(()=>document.querySelector('#staff-access-note')?.textContent.startsWith('Saved.'));
    await access.locator('select[name=mode]').selectOption('role');await access.getByRole('button',{name:'Save this member’s access'}).click();await page.waitForTimeout(300);await access.getByRole('button',{name:'Close',exact:true}).click();

  });
  await check('employee sends an AI question and receives a text answer',async()=>{
    const employee=await browser.newContext({serviceWorkers:'block'});await employee.addInitScript(({slug,version})=>{Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});if(version)localStorage.setItem('superpro_release_seen:'+version,'1');localStorage.setItem('gds-tour-'+slug,'done')},{slug:me.organisation.slug,version:release.release?.version||''});try{
      const r=await employee.request.post(base+'/api/saas/login',{data:{email:'ui.employee@example.test',password}});assert.ok(r.ok());const employeeLegal=await (await employee.request.get(base+'/api/saas/legal')).json();assert.ok((await employee.request.post(base+'/api/saas/legal/accept',{data:{version:employeeLegal.version,agree:true}})).ok());
      const p=await employee.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'/saas/workspace.html');await p.locator('#workspace').waitFor({state:'visible'});
      await p.evaluate(slug=>{localStorage.setItem(`gds-tour-${slug}`,'done');document.querySelectorAll('dialog[open]').forEach(d=>d.close())},me.organisation.slug);
      // The Home microphone must work with MediaRecorder even when the browser
      // does not provide the separate SpeechRecognition API. No real mic or
      // paid transcription provider is invoked by this regression.
      await p.evaluate(()=>{window.spOriginalAIClient=window.SuperProAIClient;window.spAskEvents=0;window.addEventListener('superpro:ask',()=>window.spAskEvents++);window.SuperProAIClient={...window.SuperProAIClient,listen:async({onListening})=>{onListening(true);onListening(false);return {text:'Review my assigned jobs'}},stopListening(){},isListening(){return false}}});
      assert.ok(await p.locator('.sp-ask-mic').isEnabled());await p.locator('.sp-ask-mic').click();await p.waitForFunction(()=>document.querySelector('#sp-ask-input').value==='Review my assigned jobs');assert.equal(await p.evaluate(()=>window.spAskEvents),0);
      await p.locator('#sp-ask-input').fill('');await p.evaluate(()=>{window.SuperProAIClient.listen=()=>new Promise(resolve=>window.spLateTranscript=resolve)});await p.locator('.sp-ask-mic').click();
      await p.evaluate(()=>{window.dispatchEvent(new CustomEvent('gds:viewchange',{detail:{view:'jobs'}}));window.spLateTranscript({text:'Cancelled old request'})});await p.waitForTimeout(50);assert.equal(await p.locator('#sp-ask-input').inputValue(),'');assert.equal(await p.locator('.sp-ask-mic').getAttribute('aria-pressed'),'false');
      await p.evaluate(()=>window.SuperProAIClient=window.spOriginalAIClient);
      await p.locator('#sp-ask-input').fill('How do I see my assigned work?');await p.locator('.sp-ask-send').click();
      await p.locator('[data-copilot-speaker]').click();
      await p.waitForFunction(()=>document.querySelectorAll('.copilot-message.ai:not(.waiting)').length>1);assert.ok((await p.locator('.copilot-message.ai').last().innerText()).length>30);
      assert.equal(await p.locator('.nav-item[data-view="team"]').count(),0);assert.equal(await p.locator('#workspace-operator-link').isVisible(),false);assert.match(await p.locator('#workspace-member-name').innerText(),/UI Test Employee/);
      await p.setViewportSize({width:390,height:844});if(!await p.locator('#logout').isVisible())await p.locator((await p.viewportSize()).width<=760?'[data-dock-key=menu]':'.navigation-business-trigger').click();assert.ok(await p.locator('#logout').isVisible());const logoutResponses=[];
      const logoutFailures=[];
      p.on('response',r=>{
        if(new URL(r.url()).pathname==='/api/saas/logout'){
          logoutResponses.push(r.status());
        }
      });
      p.on('requestfailed',r=>{
        if(new URL(r.url()).pathname==='/api/saas/logout'){
          logoutFailures.push(r.failure()?.errorText);
        }
      });

      try{
        const responsePromise=p.waitForResponse(r=>
          r.request().method()==='POST'&&
          new URL(r.url()).pathname==='/api/saas/logout'
        );

        await p.locator('#logout').click();

        const response=await responsePromise;
        assert.equal(response.status(),200);
        assert.equal(
          (await employee.request.get(base+'/api/saas/me')).status(),
          401
        );

        await p.waitForURL(base+'/',{
          waitUntil:'domcontentloaded'
        });

        assert.equal(await p.evaluate(()=>
          sessionStorage.getItem('superpro_active_organisation')
        ),null);

        console.log('PASS employee logout: HTTP 200, session revoked, context cleared, home navigation');

      }catch(error){
        console.log('LOGOUT FAILURE '+JSON.stringify({
          path:new URL(p.url()).pathname,
          responses:logoutResponses,
          failures:logoutFailures,
          sessionStatus:(await employee.request.get(
            base+'/api/saas/me'
          )).status()
        }));
        throw error;
      }

    }finally{await employee.request.post(base+'/api/saas/logout',{data:{}});await employee.close()}
  });
  await check('notification preferences and delivery activity are visible on mobile',async()=>{
    const releaseNotice=page.locator('#superpro-release-dialog');if(await releaseNotice.isVisible())await releaseNotice.getByRole('button',{name:'Got it',exact:true}).click();
    await page.locator('[aria-label="Notifications"]').click();const dialog=page.locator('#superpro-platform-notices');await dialog.waitFor({state:'visible'});
    assert.equal(await dialog.locator('.pn-settings').isVisible(),false,'settings start minimised');await dialog.locator('[data-notice-settings]').click();await dialog.locator('input[name=muted]').check();await page.waitForFunction(()=>document.querySelector('[data-preferences-status]')?.textContent==='Preferences saved.');
    assert.equal((await (await context.request.get(base+'/api/saas/notification-preferences')).json()).preferences.muted,true);
    await dialog.locator('input[name=muted]').uncheck();await page.waitForFunction(async()=>(await (await fetch('/api/saas/notification-preferences')).json()).preferences.muted===false);
    const deliveryResponse=page.waitForResponse(r=>
      r.request().method()==='GET'&&
      new URL(r.url()).pathname==='/api/saas/message-delivery'
    );
    await dialog.locator('[data-delivery-tab]').click();
    assert.equal((await deliveryResponse).status(),200);
    await dialog.getByRole('heading',{
      name:'Delivery & follow-ups',exact:true
    }).waitFor();
    await dialog.locator(
      '.delivery-activity .pn-empty,.delivery-activity .pn-delivery'
    ).first().waitFor();
    assert.equal(await dialog.locator(
      '.delivery-activity [role="alert"]'
    ).count(),0);
    await dialog.locator('[data-notice-close]').click();
  });
  await check('staff sender identity, sent/seen receipts and compact availability work across sessions',async()=>{
    const employee=await browser.newContext({serviceWorkers:'block'});await employee.addInitScript(({slug,version})=>{Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});if(version)localStorage.setItem('superpro_release_seen:'+version,'1');localStorage.setItem('gds-tour-'+slug,'done')},{slug:me.organisation.slug,version:release.release?.version||''});try{
      assert.ok((await employee.request.post(base+'/api/saas/login',{data:{email:'ui.employee@example.test',password}})).ok());
      const p=await employee.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'/saas/workspace.html');await p.locator('#workspace').waitFor({state:'visible'});await p.waitForFunction(()=>!!window.SuperProStaffChat);
      await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());localStorage.setItem('superpro_copilot_voice','off')});
      await page.evaluate(()=>window.SuperProStaffChat.open());const chat=page.locator('#gds-staff-chat');await chat.locator('.sc-compose textarea').fill('Delivery receipt browser test');await chat.locator('.sc-send').click();await chat.locator('.sc-msg.mine').last().getByText('UI Test Owner',{exact:true}).waitFor();
      await p.evaluate(()=>window.SuperProStaffChat.open());await p.locator('.sc-bubble p').filter({hasText:'Delivery receipt browser test'}).waitFor();
      await chat.locator('.sc-msg.mine').last().locator('.sc-ticks').filter({hasText:'Seen'}).waitFor({timeout:12000});
      await chat.locator('.sc-team>summary').click();await chat.locator('.staff-status-editor>summary').click();await chat.locator('.staff-availability-form select').selectOption('busy');await chat.locator('input[name=reason]').fill('Reviewing enquiries');await chat.getByRole('button',{name:'Update my status'}).click();
      await chat.locator('.staff-directory-person').filter({hasText:'UI Test Owner'}).filter({hasText:'busy'}).waitFor();
      assert.ok((await employee.request.post(base+'/api/saas/logout',{data:{}})).ok());await page.bringToFront();
      await page.waitForFunction(()=>![...document.querySelectorAll('.staff-directory-list .staff-directory-person')].some(e=>e.textContent.includes('UI Test Employee')),{},{timeout:12000});
      await chat.locator('.staff-offline>summary').click();await chat.locator('.staff-offline-list .staff-directory-person').filter({hasText:'UI Test Employee'}).filter({hasText:'offline'}).waitFor();
      assert.ok(await chat.locator('.staff-directory-list').evaluate(e=>e.clientHeight<=120));await screenshot(page,'staff-chat-availability');await page.evaluate(()=>window.SuperProStaffChat.close());
    }finally{await employee.request.post(base+'/api/saas/logout',{data:{}});await employee.close()}
  });
  await check('closing AI before playback context resumes prevents late audio',async()=>{
    await page.locator('.copilot-launch').click();
    await page.evaluate(()=>{window.__spoken=0;window.__stopped=0;window.SuperProAIClient={ensurePlaybackContext:()=>new Promise(r=>window.__resume=r),speak:()=>{window.__spoken++;return Promise.resolve()},stopSpeech:()=>window.__stopped++,stopListening:()=>{}};window.GDSProductGuide.answerAsync=async()=>({text:'A delayed test reply',language:'en'})});
    await page.locator('.copilot-panel textarea').fill('Test delayed reply');await page.locator('.copilot-send').click();await page.waitForFunction(()=>typeof window.__resume==='function');
    await page.locator('[data-copilot-close]').click();await page.evaluate(()=>window.__resume());await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.__spoken),0);assert.ok(await page.evaluate(()=>window.__stopped)>0);
    await page.reload();await page.locator('#workspace').waitFor({state:'visible'});
  });
  await check('light and dark chat controls keep readable text and contained layout',async()=>{
    for(const theme of ['light','dark']){
      await page.evaluate(t=>{localStorage.setItem('foai-theme',t);document.documentElement.dataset.theme=t},theme);await page.locator('.copilot-launch').click();await page.waitForTimeout(100);assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
      const styles=await page.locator('.copilot-panel textarea').evaluate(e=>{const s=getComputedStyle(e);return {color:s.color,bg:s.backgroundColor}});assert.notEqual(styles.color,styles.bg);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await screenshot(page,'chat-'+theme);await page.locator('[data-copilot-close]').click();
    }
  });
  await screenshot(page,'business-mobile');
  await page.emulateMedia({reducedMotion:'reduce'});await check('reduced motion disables decorative animation',async()=>assert.equal(await page.locator('.sp-logo').first().evaluate(e=>getComputedStyle(e).animationName),'none'));
  await page.setViewportSize({width:390,height:900});
  page.on('response',r=>{if(r.status()<400)return;const u=new URL(r.url());if(u.origin!==base)return;
    if(u.pathname.startsWith('/api/admin/'))failedFounderRequests.push(r.status()+' '+u.pathname);
    if(u.pathname.startsWith('/api/operator/'))failedOperatorRequests.push(r.status()+' '+u.pathname);
  });
  await page.goto(base+'/saas/sign-in.html#operator');await page.locator('#operator-form input[name=key]').fill(adminKey);await page.locator('#operator-link-label').waitFor({state:'visible'});await page.locator('input[name=link_workspace]').check();await page.locator('#operator-form button[type=submit]').click();await page.waitForURL(base+'/office/');await page.locator('#console-nav [data-section]').first().waitFor({state:'attached'});
  await check('founder uses ten isolated groups (nine areas plus My work) and nested pages',async()=>{
    assert.equal(await page.locator('#console-nav [data-section]').count(),10);
    for(const section of ['f01','f10','f02','f03','f04','f05','f06','f07','f08','f09']){await page.evaluate(h=>location.hash=h,section);await page.waitForTimeout(120);assert.ok(await page.locator('#console-nav .navigation-page').count()>0);const unavailable=await page.locator('#console-content').getByText('Action unavailable',{exact:true}).count();if(unavailable)console.error('Founder section failure',JSON.stringify({section,adminRequests:failedFounderRequests,operatorRequests:failedOperatorRequests}));assert.equal(unavailable,0,section)}
    await page.evaluate(()=>location.hash='f01');await screenshot(page,'founder-mobile');await page.setViewportSize({width:1440,height:1000});await screenshot(page,'founder-desktop');
  });
  await check('founder API requests succeed across all sections',async()=>assert.deepEqual(failedFounderRequests,[]));
  await check('only the independently verified founder sees the workspace operator shortcut',async()=>{
    const me=await (await context.request.get(base+'/api/saas/me')).json();assert.equal(me.user.platform_owner,true);
    const account=await context.newPage();try{await account.goto(base+'/saas/workspace.html');await account.locator('#workspace').waitFor({state:'visible'});await account.locator('#logout:visible, .navigation-business-trigger:visible').first().waitFor();if(await account.locator('.navigation-business-trigger').isVisible())await account.locator('.navigation-business-trigger').click();assert.ok(await account.locator('#workspace-operator-link').isVisible());assert.equal(await account.locator('#workspace-operator-link').getAttribute('href'),'operator-sign-in.html')}finally{await account.close()}
  });
  await check('no browser JavaScript exceptions',async()=>assert.deepEqual(errors,[]));
  console.log(`UI CHECKS PASSED: ${results.length}`);
}finally{try{await browser?.close();}finally{await server.stop();}}

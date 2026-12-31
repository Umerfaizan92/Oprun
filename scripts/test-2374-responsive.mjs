import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server = await startServer({ MEETING_STUN_URLS:'', JOBS_DISABLED:'1', NODE_OPTIONS:'--import=./scripts/comms-loopback.mjs' });
const widths = [320,390,820,1440], issues = [];
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
let browser;
try {
  const owner = await seedOwner(server);
  const db = new Database(server.dbPath), now = new Date().toISOString(), token = randomBytes(12).toString('hex'), role = randomUUID();
  db.prepare("INSERT INTO hiring_roles(id,organisation_id,title,employment_type,public_token,created_at,updated_at) VALUES (?,?,'Site assistant','casual',?,?,?)").run(role,owner.org,token,now,now);
  for (const name of ['Pat Opted','Sam Private']) {
    db.prepare("INSERT INTO hiring_applicants(id,organisation_id,role_id,full_name,email,consent_at,notice_version,retention_until,created_at,updated_at,ai_consent_at) VALUES (?,?,?,?,'application@example.test',?,'2026-12','2099',?,?,?)")
      .run(randomUUID(),owner.org,role,name,now,now,now,name==='Pat Opted'?now:null);
  }
  db.close();
  browser = await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-dev-shm-usage','--no-sandbox']});
  console.log('Chromium',browser.version(),'fake media, simulated local recognition, loopback only');
  const context = await ownerContext(browser,server,owner,{hasTouch:true});
  await context.grantPermissions(['camera','microphone'],{origin:server.base});
  await context.route('**/*',route=>new URL(route.request().url()).origin===server.base?route.continue():route.abort());
  await context.addInitScript(()=>{
    window.starts=0;
    window.SpeechRecognition=class {
      get processLocally(){ return this.local; }
      set processLocally(value){ this.local=value; }
      start(){ if (!this.local) throw Error('Local only'); window.starts++; window.activeRecognition=this; }
      abort(){ this.aborted=true; }
    };
  });
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>issues.push(e.message));
  const go=async path=>{
    await page.goto(server.base+path);
    await page.evaluate(readFileSync(axe,'utf8'));
  };
  const button=name=>page.getByRole('button',{name,exact:true});
  const size=async width=>{
    await page.setViewportSize({width,height:width<390?640:850});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  async function inspect(width,scope,targets){
    const findings=await page.evaluate(async({scope,targets})=>{
      const root=document.querySelector(scope), failures=[];
      for(const node of [document.documentElement,root]){
        if(node.scrollWidth>node.clientWidth+1) failures.push(['overflow',node.tagName,node.scrollWidth,node.clientWidth]);
      }
      const controls=[...root.querySelectorAll(targets)].filter(e=>e.getClientRects().length);
      if(!controls.length) failures.push('no controls');
      for(const el of controls){
        const {width,height}=el.getBoundingClientRect();
        if(width<44 || height<44) failures.push(['target',el.textContent.trim().slice(0,25),width,height]);
      }
      const result=await window.axe.run(root,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']},resultTypes:['violations']});
      for(const v of result.violations) failures.push([v.id,v.nodes.map(n=>n.target)]);
      return failures;
    },{scope,targets});
    console.log(width,scope,JSON.stringify(findings));
    if(findings.length) issues.push([width,scope,findings]);
  }
  const key=async (locator,k='Enter')=>{
    await locator.focus();
    assert.ok(await locator.evaluate(el=>el===document.activeElement));
    await page.keyboard.press(k);
  };
  await go('/saas/apply.html?t='+token);
  const ai=page.locator('#ap-ai-consent');
  await ai.waitFor();
  for(const w of widths){
    await size(w);
    assert.equal(await ai.isChecked(),false);
    await key(ai,'Space');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('#ap-consent').evaluate(el=>el===document.activeElement&&!el.checked));
    await key(ai,'Space');
    await key(page.locator('#ap-send'));
    assert.match(await page.locator('#ap-msg').innerText(),/name and email/);
    await inspect(w,'#ap-form','.ap-consent,button');
    if(w===390){
      await page.evaluate(()=>document.documentElement.dataset.theme='light');
      await inspect(w,'#ap-form','.ap-consent,button');
      await page.evaluate(()=>document.documentElement.dataset.theme='dark');
    }
  }
  await go('/saas/workspace.html#b03/hiring');
  await page.getByRole('tab',{name:'Applicants'}).click();
  for(const w of widths){
    await size(w);
    for(const name of ['Sam Private','Pat Opted']){
      await key(page.locator('.hire-card').filter({hasText:name}).getByRole('button',{name:'Open'}));
      await page.locator('.hire-dlg').waitFor();
      assert.equal(await button('Write summary').count(),name==='Pat Opted'?1:0);
      if(name==='Sam Private') await page.getByText('AI summary unavailable without applicant consent.').waitFor();
      await inspect(w,'.hire-dlg','button,select');
      await page.keyboard.press('Escape');
      await page.locator('.hire-dlg').waitFor({state:'detached'});
    }
  }
  await page.evaluate(()=>window.GDSSupport.open());
  await key(page.locator('.gds-support-track summary'));
  const track=page.locator('.gds-track-form');
  for(const w of widths){
    await size(w);
    await track.locator('[name=reference]').fill('TEST-2374');
    await page.keyboard.press('Tab');
    assert.ok(await track.locator('[name=access]').evaluate(el=>el===document.activeElement&&el.type==='password'));
    await track.locator('[name=access]').fill('invalid-token');
    const response=page.waitForResponse(r=>r.url().includes('/api/support/cases/TEST-2374'));
    await page.keyboard.press('Enter');
    assert.equal((await response).status(),404);
    await track.getByText(/Case not found/).waitFor();
    await inspect(w,'.gds-support-track','input,button,summary');
  }
  await page.evaluate(()=>window.GDSSupport.close());
  await go('/saas/workspace.html#b04/meetings');
  await button('Start video call').waitFor();
  for(const w of widths){ await size(w); await inspect(w,'#meetings-view','.mt-quick button'); }
  await button('Start video call').click();
  await button('Transcribe').waitFor();
  page.once('dialog',d=>d.accept());
  await key(button('Transcribe'));
  const agree=button('I agree to share my speech'), withdraw=button('Withdraw consent');
  let submissions=0;
  page.on('request',r=>{if(r.url().endsWith('/call/transcript')) submissions++;});
  for(const [i,w] of widths.entries()){
    await size(w);
    await agree.waitFor();
    assert.equal(await page.evaluate(()=>window.starts),i);
    if(w<820) await agree.tap(); else await key(agree);
    await withdraw.waitFor();
    await page.waitForFunction(n=>window.starts===n,i+1);
    await inspect(w,'#meeting-call-overlay','.mc-rec button,.mc-controls button');
    assert.equal(await page.evaluate(()=>Boolean(window.activeRecognition.aborted)),false);
    if(w<820) await withdraw.tap(); else await key(withdraw);
    await page.waitForFunction(()=>window.activeRecognition.aborted===true);
    await page.evaluate(()=>window.activeRecognition.onresult({resultIndex:0,results:[Object.assign([{transcript:'Late speech'}],{isFinal:true})]}));
    await page.locator('.mc-rec button:enabled').waitFor();
    await inspect(w,'.mc-rec','button');
    console.log(w,'PASS opt-in, active recognizer aborted, late callback tested');
  }
  assert.equal(submissions,0);
  page.once('dialog',d=>d.accept());
  await key(button('End for everyone'));
  await page.getByText('The organiser ended this meeting.',{exact:false}).first().waitFor();
  assert.deepEqual(issues,[]);
  console.log('PASS four widths, keyboard, touch, overflow, axe, error states and consent lifecycle');
} finally { await browser?.close(); await server.stop(); }

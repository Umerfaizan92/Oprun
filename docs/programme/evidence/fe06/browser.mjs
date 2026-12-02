import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner } from '../../../../scripts/visual/session.mjs';

const out=process.argv[2];
const control=process.argv.includes('--control');
mkdirSync(out,{recursive:true});
const server=await startServer();
const browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox']});
const db=new Database(server.dbPath);
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const results=[];
const errors=[];
const external=[];
const now=new Date().toISOString();
function operator(role,grants) {
  const id=randomUUID(),token=randomUUID();
  db.prepare('INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id,role+'@fe06.example.test','Synthetic '+role,'unused','unused','unused',role,JSON.stringify(grants),'active',now);
  db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)')
    .run(createHash('sha256').update(token).digest('hex'),id,new Date(Date.now()+3600000).toISOString(),now);
  return token;
}
async function context(width,scheme='dark') {
  const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:scheme,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.route('**/*',r=>{
    if(new URL(r.request().url()).origin!==server.base){external.push(r.request().url());return r.abort();}
    return r.continue();
  });
  return ctx;
}
async function founder(ctx) {
  const page=await ctx.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(server.base+'/saas/operator-sign-in.html');
  await page.locator('#operator-form input[name=key]').fill(server.adminKey);
  await Promise.all([page.waitForURL(server.base+'/office/'),page.locator('#operator-form button[type=submit]').click()]);
  await page.locator('#console-breadcrumb').waitFor();
  return page;
}
try {
  await seedOwner(server,{email:'workspace@fe06.example.test',business:'Synthetic subscriber'});
  for (const width of [1440,820,390]) {
    const ctx=await context(width,width===820?'light':'dark');
    const page=await founder(ctx);
    for(let sample=1;sample<=3;sample++){
      await page.reload();
      await page.locator('#console-content').getByRole('heading',{name:'Provider readiness',exact:true}).waitFor();
      const values=await page.evaluate(async()=>{
        await document.fonts.ready;
        const n=performance.getEntriesByType('navigation')[0];
        return {
          fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
          elapsed:performance.now(),load:n.loadEventEnd,
          bytes:performance.getEntriesByType('resource').reduce((s,r)=>s+r.transferSize,0)
        };
      });
      results.push({width,sample,...values});
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),String(width));
    if(!control){
      await page.getByRole('navigation',{name:'Management departments'}).waitFor();
      await page.screenshot({path:out+'/central-'+width+'.png',animations:'disabled'});
      const appearance=page.locator('#console-theme');
      await appearance.focus();
      await page.keyboard.press('Enter');
      const dialog=page.getByRole('dialog',{name:'Appearance'});
      await dialog.waitFor();
      assert.equal(await dialog.getByRole('radio',{name:'System'}).isChecked(),true);
      await dialog.getByRole('radio',{name:'Light'}).check();
      assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
      await dialog.getByRole('radio',{name:'Dark'}).check();
      assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
      await dialog.getByRole('radio',{name:'System'}).check();
      await page.emulateMedia({colorScheme:'light'});
      await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
      await page.keyboard.press('Escape');
      assert.ok(await appearance.evaluate(e=>e===document.activeElement));
      await page.getByRole('navigation',{name:'Management departments'}).getByRole('link',{name:'Agents',exact:true}).click();
      await page.locator('[data-agent="platform_health"]').waitFor();
      assert.equal(await page.locator('[data-agent]').count(),13);
      assert.ok(await page.locator('[data-agent="platform_health"]').getByText('Infrastructure',{exact:true}).isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),String(width));
      if(width===390){
        await page.screenshot({path:out+'/agents-mobile.png',animations:'disabled'});
        await page.evaluate(axe);
        const findings=await page.evaluate(async()=> (await window.axe.run('#console-content',{runOnly:['button-name','link-name','region','heading-order']})).violations.map(v=>v.id));
        assert.deepEqual(findings,[]);
      }
    }
    await ctx.close();
  }
  if(!control) {
    const limited=operator('support',['overview.read','support.read']);
    const maintenance=operator('maintenance',['operations.read']);
    for(const [token,denied] of [[limited,'/api/operator/agents'],[maintenance,'/api/operator/subscribers']]){
      assert.equal((await server.call('GET',denied,{headers:{'x-platform-session':token}})).status,403);
      const ctx=await context(390);
      await ctx.addCookies([{name:'sp_operator',value:token,url:server.base}]);
      const page=await ctx.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(server.base+'/office/#'+'f07/agents/list');
      await page.locator('#console-breadcrumb').waitFor();
      if(token===limited){
        const index=page.getByRole('navigation',{name:'Management departments'});
        await index.waitFor();
        assert.equal(await index.getByRole('link',{name:'Agents',exact:true}).count(),0);
        assert.equal(await index.getByRole('link',{name:'Tickets',exact:true}).count(),1);
        assert.equal(await page.locator('[data-agent]').count(),0);
        assert.equal(await page.getByText('Synthetic subscriber',{exact:true}).count(),0);
      } else {
        await page.locator('[data-agent]').first().waitFor();
        assert.equal(await page.getByRole('button',{name:/Run .* now/}).count(),0);
        assert.equal(await page.getByRole('button',{name:/Pause agent/}).count(),0);
        assert.ok(await page.getByText('Read-only access to this roster.').first().isVisible());
      }
      await ctx.close();
    }
    for(const [email,role] of [['other-owner','owner'],['employee','employee']]){
      const member=await seedOwner(server,{email:email+'@fe06.example.test'});
      db.prepare('UPDATE memberships SET role=? WHERE user_id=?').run(role,member.uid);
      assert.equal((await server.call('GET','/api/operator/me',{cookie:member.cookie})).status,401);
      assert.equal((await server.call('GET','/api/operator/agents',{cookie:member.cookie})).status,401);
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('PASS Oprun Central responsive, appearance, registry and access checks');
} finally {
  writeFileSync(out+'/observations.json',JSON.stringify({commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,browser:browser.version(),results,errors,external},null,2)+'\n');
  db.close();
  await browser.close();
  await server.stop();
}

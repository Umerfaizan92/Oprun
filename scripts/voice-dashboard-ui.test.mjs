import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

test('Voice dashboard and AI receptionist', async t => {
  const server = await startServer({RECEPTIONIST_ENABLED:'1',RECEPTIONIST_VOICES_JSON:JSON.stringify([{id:'sample',name:'Sample voice'}])});
  t.after(()=>server.stop());
  const owner = await seedOwner(server);
  const db = new Database(server.dbPath);
  const now = new Date().toISOString();
  const insert = db.prepare(`INSERT INTO voice_calls(call_control_id,organisation_id,scope,stage,from_number,started_at,updated_at,voicemail)
      VALUES (?,?,'business','ended',?,?,?,?)`);
  for (const i of [0,1]) insert.run('fixture-'+i,owner.org,'+6140000000'+i,now,now,i);
  db.close();
  const browser = await chromium.launch({headless:true});
  t.after(()=>browser.close());
  const ctx = await ownerContext(browser,server,owner,{reducedMotion:'reduce'});
  await ctx.route('**/*',route=>route.request().url().startsWith(server.base+'/') ? route.continue() : route.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  for (const [route,selector] of [['phone','#dialer-view'],['receptionist','#receptionist-view']]) {
    await page.goto(server.base+'/saas/workspace.html#communications/'+route);
    const root = page.locator(selector);
    await root.locator('.voice-metrics,.rx-overview').waitFor();
    assert.doesNotMatch(await root.innerText(), /\b(?:null|undefined)\b/);
    await page.evaluate(()=>document.fonts.ready);
    for (const width of [1440,768,320]) for (const theme of ['dark','light']) {
      await t.test(`${route} ${width} ${theme}`,async()=>{
        await page.setViewportSize({width,height:width===768?1024:900});
        await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
        await page.waitForTimeout(300);
        if(process.env.UI_SCREENSHOT_DIR) await page.screenshot({path:`${process.env.UI_SCREENSHOT_DIR}/${route}-${width}-${theme}.png`,animations:'disabled'});
        assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
        assert.ok(await root.evaluate(el=>document.documentElement.scrollWidth<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1));
      });
    }
    if(route==='phone') {
      await root.locator('.voice-metrics button').nth(1).click();
      await root.locator('.ph-missed').waitFor();
      await root.getByLabel('Filter call history').selectOption({label:'Voicemail'});
      await root.getByLabel('Find a caller').fill('000001');
      assert.equal(await root.locator('#dialer-panel-recents .ph-row').count(),1);
      await root.locator('.ph-detail summary').click();
      await root.getByText('Follow up in Inbox').waitFor();
    } else {
      await root.locator('[data-rx-step="2"]').click();
      await root.getByLabel('Voice',{exact:true}).selectOption('sample');
      await root.getByLabel('Speaking pace').selectOption('slower');
      await root.getByText('Save voice',{exact:true}).click();
      await root.getByText('Voice preference saved.',{exact:true}).first().waitFor();
      await page.reload();
      await root.locator('.rx-voice').waitFor();
      assert.equal(await root.getByLabel('Voice',{exact:true}).inputValue(),'sample');
      for(let i=1;i<=9;i++){
        await root.locator(`[data-rx-step="${i}"]`).click();
        assert.ok(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'320px step '+i);
      }
    }
  }
  assert.deepEqual(errors,[]);
});

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { workforceCandidates } from '../src/agents/workforce-candidates.js';
import { PUBLIC_WORKFORCE } from './site/content.mjs';
import { publicWorkforce } from './site/workforce.mjs';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

const output = process.env.OPRUN_CENTRAL166_OUTPUT;

test('the recovered named roster contains thirteen distinct proposals and remains outside public publication', () => {
  assert.equal(workforceCandidates.length, 13);
  assert.equal(new Set(workforceCandidates.map(a => a.id)).size, 13);
  assert.equal(new Set(workforceCandidates.map(a => a.name)).size, 13);
  assert.equal(new Set(workforceCandidates.map(a => a.specialty)).size, 13);
  for (const agent of workforceCandidates) {
    assert.ok(agent.tasks && agent.escalation && agent.workflow, agent.id);
    assert.equal(agent.intendedSchedule, '24/7');
    assert.match(agent.availability, /unverified/);
  }
  assert.deepEqual(PUBLIC_WORKFORCE.filter(a=>a.classification==='proposed').map(a=>a.id), workforceCandidates.map(a=>a.id));
  assert.deepEqual(publicWorkforce(PUBLIC_WORKFORCE).profiles, []);
});

test('authenticated workspace reviews the roster and prepares a local draft under desktop, tablet and phone appearances', {timeout:120000}, async t => {
  const server = await startServer({ JOBS_DISABLED:'1', PLATFORM_RECEIPT_DISPATCH:'0' });
  const browser = await chromium.launch();
  t.after(()=>server.stop());
  t.after(()=>browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  const owner = await seedOwner(server,{email:'workforce-review@example.test'});
  assert.equal((await server.call('GET','/api/saas/ai/threads?view=workforce-candidates')).status,401);
  assert.equal((await server.call('GET','/api/saas/ai/threads?view=workforce-video')).status,401);
  const authorised = await server.call('GET','/api/saas/ai/threads?view=workforce-candidates',{cookie:owner.cookie});
  assert.equal(authorised.status,200);
  assert.equal(authorised.json.candidates.length,13);
  assert.equal((await server.call('GET','/api/saas/ai/threads?view=workforce-candidates',{
    cookie:owner.cookie, headers:{'X-Organisation-Id':'00000000-0000-4000-8000-000000000001'}})).status,403);
  const portrait = '/api/saas/ai/threads?view=workforce-portrait&agent=';
  assert.equal((await server.call('GET', portrait+'mira-ellison')).status,401);
  assert.equal((await server.call('GET', portrait+'unknown',{cookie:owner.cookie})).status,404);
  assert.equal((await server.call('GET', portrait+'mira-ellison',{
    cookie:owner.cookie, headers:{'X-Organisation-Id':'00000000-0000-4000-8000-000000000001'}})).status,403);
  const portraitHashes = new Set();
  const request = await browser.newContext({extraHTTPHeaders:{Cookie:owner.cookie}});
  try {
    for (const agent of workforceCandidates) {
      const response = await request.request.get(server.base+portrait+agent.id);
      assert.equal(response.status(),200,agent.id);
      assert.equal(response.headers()['content-type'],'image/webp');
      portraitHashes.add(createHash('sha256').update(await response.body()).digest('hex'));
    }
  } finally {
    await request.close();
  }
  assert.equal(portraitHashes.size,workforceCandidates.length);
  const intros = '/api/saas/ai/threads?view=workforce-intro&agent=';
  assert.equal((await server.call('GET', intros+'mira-ellison')).status,401);
  assert.equal((await server.call('GET', intros+'unknown',{cookie:owner.cookie})).status,404);
  assert.equal((await server.call('GET', intros+'mira-ellison',{
    cookie:owner.cookie, headers:{'X-Organisation-Id':'00000000-0000-4000-8000-000000000001'}})).status,403);
  const metrics = [];
  const candidates = [[1440,900,'dark','dark'],[820,1180,'light','light'],[390,844,'system','dark']];
  if (output) await mkdir(output,{recursive:true});
  for (const [width,height,appearance,colorScheme] of candidates) {
    const record = width === 1440 && process.env.OPRUN_CENTRAL166_RECORD === '1' && output;
    const ctx = await ownerContext(browser,server,owner,{viewport:{width,height},colorScheme,reducedMotion:'reduce',
      ...(record ? {recordVideo:{dir:output,size:{width:1280,height:800}}} : {})});
    try {
      await ctx.addInitScript(mode => {
        mode === 'system' ? localStorage.removeItem('oprun-appearance') : localStorage.setItem('oprun-appearance',mode);
      },appearance);
      const page = await ctx.newPage();
      let submissions = 0;
      page.on('request',req=>{
        if (req.method()==='POST' && new URL(req.url()).pathname==='/api/saas/ai/threads') submissions++;
      });
      await page.goto(server.base+'/saas/workspace.html#assistant',{waitUntil:'load'});
      await page.evaluate(() => {
        document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
        document.querySelector('[data-tour-skip]')?.click();
      });
      const roster=page.locator('.workforce-review');
      await roster.waitFor();
      await page.locator('html[data-theme=' + colorScheme + ']').waitFor();
      await roster.getByText('Browse proposed profiles').click();
      await roster.locator('.workforce-profile').last().waitFor();
      assert.equal(await roster.locator('.workforce-profile').count(),13);
      const mira=roster.locator('.workforce-profile').filter({hasText:'Mira Ellison'});
      await mira.locator(':scope > summary').click();
      await mira.locator('img').scrollIntoViewIfNeeded();
      await mira.locator('img').evaluate(image => image.decode());
      await mira.getByText(/availability and channels are unverified/).waitFor();
      await mira.getByText('Organise enquiry details and prepare a handover.').waitFor();
      await mira.getByText('Refer live calls, recordings and urgent cases to staff.').waitFor();
      if (output) await roster.screenshot({path:path.join(output, 'workforce-'+width+'-'+appearance+'.png'),animations:'disabled'});
      if (record) await page.waitForTimeout(6000);
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close()));
      await mira.getByRole('button',{name:'Prepare workspace draft'}).press('Enter');
      const instruction=page.locator('#assistant-form textarea');
      assert.match(await instruction.inputValue(),/Do not initiate a call or process call media/);
      await mira.getByRole('status').getByText(/Draft ready/).waitFor();
      assert.equal(submissions,0);
      if (process.env.OPRUN_CENTRAL166_RECORD !== '1') {
        assert.equal(await roster.locator('video').count(),0);
        await roster.getByText('Watch the workspace draft walkthrough').click();
        const player=roster.locator('video');
        await player.waitFor();
        assert.equal(await player.evaluate(v=>v.paused && !v.autoplay),true);
        await player.evaluate(v=>v.play());
        await page.waitForFunction(()=>document.querySelector('.workforce-review video')?.currentTime > 0.5);
        await player.evaluate(v=>v.pause());
        const caption = await page.request.get(server.base+'/api/saas/ai/threads?view=workforce-captions');
        assert.equal(caption.status(),200);
        assert.match(await caption.text(),/^WEBVTT/);
      }
      await mira.getByText('Watch introduction', {exact:true}).click();
      const intro = mira.locator('.workforce-introduction video');
      assert.equal(await intro.evaluate(v=>v.paused && !v.autoplay && v.preload==='none'),true);
      await intro.evaluate(v=>v.play());
      await page.waitForFunction(()=>document.querySelector('.workforce-review .workforce-introduction video')?.currentTime > 0.25);
      await page.waitForFunction(()=>document.querySelector('.workforce-review .workforce-introduction track')?.track.activeCues?.length === 1);
      const cue = await intro.evaluate(v=>v.textTracks[0].activeCues[0].text);
      assert.match(cue,/Mira Ellison.*Fictional OPRUN AI character/);
      if (output) await intro.screenshot({path:path.join(output,'workforce-intro-'+width+'.png')});
      await mira.getByText('Watch introduction', {exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.workforce-review .workforce-introduction video')?.paused);
      if (width===1440) {
        const verified = await page.evaluate(async ids => {
          const root = '/api/saas/ai/threads?view=workforce-intro';
          const results = [];
          for (const id of ids) {
            const video = document.createElement('video');
            video.muted = true;
            const played = new Promise((resolve, reject) => {
              video.addEventListener('timeupdate', () => {
                if (video.currentTime > 0.1) resolve();
              });
              video.addEventListener('error', reject, {once:true});
            });
            video.src = root+'&agent='+id;
            await video.play();
            await played;
            video.pause();
            video.removeAttribute('src');
            video.load();
            const captions = await fetch(root+'-captions&agent='+id);
            const text = await captions.text();
            results.push(captions.ok && text.startsWith('WEBVTT') && text.includes('00:00:34.000'));
          }
          return results;
        }, workforceCandidates.map(agent=>agent.id));
        assert.deepEqual(verified, Array(13).fill(true));
      }
      if (record) await page.waitForTimeout(9000);
      metrics.push(await page.evaluate(({width,appearance})=>{
        const nav=performance.getEntriesByType('navigation')[0];
        const fcp=performance.getEntriesByName('first-contentful-paint')[0];
        return {width,appearance,ttfbMs:nav.responseStart,fcpMs:fcp?.startTime ?? null,
          horizontalOverflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
      },{width,appearance}));
      if (record) {
        const video=page.video();
        await ctx.close();
        await video.saveAs(path.join(output,'workforce-draft-walkthrough.webm'));
      }
    } finally { await ctx.close(); }
  }
  if (output) await writeFile(path.join(output,'measurements.json'),JSON.stringify(metrics,null,2)+'\n');
});

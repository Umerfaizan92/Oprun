import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

const output = process.argv[2];
if (!output) throw new Error('Supply a directory for the guides');
await mkdir(output, {recursive:true});
const server = await startServer({JOBS_DISABLED:'1', PLATFORM_RECEIPT_DISPATCH:'0'});
const browser = await chromium.launch();
const guides = [
  {
    id: 'oprun-overview',
    scenes: [
      {url:'/', ready:'.sp-hero', text:'Oprun brings customers, jobs and finances together. AI can help prepare drafts for human review.'},
      {url:'/#product', ready:'#product', text:'The product tour uses real Oprun screens populated with synthetic data.'},
      {url:'/features/ai', ready:'main h1', text:'Explore AI capabilities and the approval controls for business workflows.'},
    ],
  },
  {
    id: 'business-sign-in',
    scenes: [
      {url:'/saas/sign-in.html', ready:'form', text:'Open Business Sign-in for your subscriber workspace and enter the account details you use for your business.'},
      {url:'/saas/recover-account.html', ready:'form', text:'Use account recovery when you cannot sign in. Fill in the form only for your own account.'},
      {url:'/saas/verify-account.html', ready:'main', text:'Complete account verification if requested. Platform operators use a separate sign-in.'},
    ],
  },
  {
    id: 'workspace-onboarding', owner: true,
    scenes: [
      {url:'/saas/workspace.html#today/home', jump:'onboarding', ready:'#onboarding-business-profile', text:'Start with your business profile and choose the industry that matches your work.'},
      {tab:'#onboarding-services-brand', ready:'#onboarding-services-brand', text:'Add your services and specify how you want your business to communicate.'},
      {tab:'#onboarding-controls-ai', ready:'#onboarding-controls-ai', text:'Review which AI actions require a person to approve them before saving the configuration.'},
    ],
  },
];

const clock = seconds => '00:' + String(Math.floor(seconds/60)).padStart(2,'0') + ':' + (seconds%60).toFixed(3).padStart(6,'0');
async function record(guide) {
  const options = {
    viewport:{width:1280,height:800},
    colorScheme:'dark',
    reducedMotion:'reduce',
    recordVideo:{dir:output,size:{width:960,height:600}},
  };
  const context = guide.owner
    ? await ownerContext(browser,server,await seedOwner(server,{email:'onboarding-guide@example.test'}),options)
    : await browser.newContext(options);
  try {
    const page = await context.newPage();
    const started = performance.now();
    let nextCue = 0;
    const cues = [];
    for (const scene of guide.scenes) {
      if (scene.url) await page.goto(server.base+scene.url, {waitUntil:'load'});
      if (scene.jump) {
        await page.waitForFunction(() => Boolean(window.SuperProNav?.pathFor('onboarding')));
        await page.evaluate(view => {
          document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
          document.querySelector('[data-tour-skip]')?.click();
          location.hash=window.SuperProNav.pathFor(view);
        }, scene.jump);
      }
      if (scene.tab) {
        const labelledBy=await page.locator(scene.tab).getAttribute('aria-labelledby');
        await page.locator('#'+labelledBy).click();
      }
      await page.locator(scene.ready).first().waitFor();
      const elapsed = (performance.now()-started)/1000;
      if (cues.length) cues.at(-1).end = elapsed;
      cues.push({start:nextCue, end:elapsed, text:scene.text});
      await page.waitForTimeout(6100);
      nextCue = (performance.now()-started)/1000;
    }
    cues.at(-1).end=nextCue;
    for (let index=1; index<cues.length; index++) cues[index].start=cues[index-1].end;
    const video=page.video();
    await context.close();
    await video.saveAs(path.join(output,guide.id+'.webm'));
    await video.delete();
    const vtt=cues.map(({start,end,text})=>clock(start)+' --> '+clock(end)+'\n'+text).join('\n\n');
    await writeFile(path.join(output,guide.id+'.vtt'),'WEBVTT\n\n'+vtt+'\n',{flag:'wx'});
  } finally {
    await context.close();
  }
}

try {
  const selected = process.argv[3] ? guides.filter(guide=>guide.id===process.argv[3]) : guides;
  if (!selected.length) throw new Error('Unknown guide');
  for (const guide of selected) await record(guide);
} finally {
  await browser.close();
  await server.stop();
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

test('Workforce submission and recorded activity dashboard',
  {timeout:120000}, async t => {

  const server = await startServer({
    JOBS_DISABLED:'1',
    PLATFORM_RECEIPT_DISPATCH:'0',
    FREE_AI_MODE:'0',
    OPENAI_API_KEY:'',
    GEMINI_API_KEY:'',
    ANTHROPIC_API_KEY:''
  });

  t.after(()=>server.stop());

  const browser = await chromium.launch();
  t.after(()=>browser.close());

  const owner = await seedOwner(server,{
    email:'workforce-dashboard@example.test'
  });

  const ctx = await ownerContext(browser,server,owner,{
    viewport:{width:1440,height:900},
    reducedMotion:'reduce'
  });

  t.after(()=>ctx.close());

  const page = await ctx.newPage();

  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(server.base).origin
      ? route.continue()
      : route.abort();
  });

  await page.goto(server.base+'/saas/workspace.html#assistant',
    {waitUntil:'load'});

  await page.evaluate(()=>{
    document.querySelectorAll('dialog[open]')
      .forEach(dialog=>dialog.close());
    document.querySelector('[data-tour-skip]')?.click();
  });

  const form = page.locator('#assistant-form');
  const roster = page.locator('.workforce-review');

  await roster.getByText('Browse proposed profiles').click();

  const mira = roster.locator(
    '[data-agent-id="mira-ellison"]'
  );

  await mira.locator(':scope > summary').click();

  await mira.getByRole('button',{
    name:'Prepare workspace draft'
  }).click();

  assert.equal(
    await form.locator('[name="agent_id"]').inputValue(),
    'mira-ellison'
  );

  await form.getByText(
    'Selected draft specialist: Mira Ellison'
  ).waitFor();

  const response = page.waitForResponse(r=>
    r.request().method()==='POST' &&
    new URL(r.url()).pathname==='/api/saas/ai/threads'
  );

  await form.locator('button[type="submit"]').click();

  const saved = await response;

  assert.equal(saved.status(),201);

  const result = await saved.json();

  assert.equal(result.agent_id,'mira-ellison');
  assert.equal(result.source,'local-operational-fallback');

  const filter = page.locator('#workforce-history-filter');

  await filter.waitFor();

  await page.waitForFunction(()=>
    document.querySelector('#assistant-form [name="agent_id"]')
      ?.value === ''
  );

  const general = await server.call(
    'POST','/api/saas/ai/threads',{
      cookie:owner.cookie,
      body:{
        title:'General dashboard qualification',
        message:'Prepare a fictional checklist.'
      }
    }
  );

  assert.equal(general.status,201);

  await page.reload({waitUntil:'load'});

  await page.evaluate(()=>{
    document.querySelectorAll('dialog[open]')
      .forEach(dialog=>dialog.close());
    document.querySelector('[data-tour-skip]')?.click();
  });

  await filter.waitFor({state:'attached'});

  const historyPanel = await filter.evaluate(el =>
    el.closest('.focus-section')?.id
  );

  if (historyPanel) {
    await page.locator(
      '[role="tab"][aria-controls="' + historyPanel + '"]'
    ).click();
  }

  await filter.waitFor();

  const metrics = page.locator(
    '.workforce-activity-metric strong'
  );

  const entries = page.locator(
    '.workforce-history-results .signature-thread'
  );

  assert.deepEqual(
    await metrics.allTextContents(),
    ['2','0','2','0']
  );

  assert.equal(await entries.count(),2);

  await filter.selectOption('agent:mira-ellison');

  assert.deepEqual(
    await metrics.allTextContents(),
    ['1','0','1','0']
  );

  assert.equal(await entries.count(),1);
  assert.match(await entries.first().innerText(),/Mira Ellison/);

  await filter.selectOption('general');

  assert.equal(await entries.count(),1);
  assert.match(
    await entries.first().innerText(),
    /General dashboard qualification/
  );

  await filter.selectOption('all');

  const output = process.env.WORKFORCE_UI_OUTPUT;

  if (output) await mkdir(output,{recursive:true});

  for (const width of [1440,820,390,320]) {
    await page.setViewportSize({width,height:900});

    const overflow = await page.evaluate(()=>
      Math.max(0,document.documentElement.scrollWidth-innerWidth)
    );

    assert.equal(overflow,0,`Overflow at ${width}px`);

    assert.equal(await entries.count(),2);

    if (output) {
      await page.locator('#threads').screenshot({
        path:path.join(output,`activity-${width}.png`),
        animations:'disabled'
      });
    }

    console.log(`PASS: Activity dashboard at ${width}px`);
  }
});

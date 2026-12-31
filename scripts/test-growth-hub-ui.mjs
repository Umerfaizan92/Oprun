import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server=await startServer();
let browser;

try {
  const owner=await seedOwner(server,{
    business:'OPRUN Growth Qualification'
  });

  browser=await chromium.launch({
    headless:true
  });

  const ctx=await ownerContext(browser,server,owner,{
    viewport:{width:1440,height:900},
    reducedMotion:'reduce'
  });

  const page=await ctx.newPage();
  const errors=[];

  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(30000);

  await page.goto(
    server.base+'/saas/workspace.html#growth/hub'
  );

  const view=page.locator('#growth-view');

  await view.waitFor({state:'visible'});

  await page.waitForFunction(()=>{
    const host=document.querySelector('#gr-channels');
    return host?.children.length>0 &&
      !host.hasAttribute('aria-busy');
  });

  const tabs=view.locator('[data-gr-tab]');

  assert.equal(await tabs.count(),5);

  for(const name of [
    'plan','calendar','reuse','about','activity'
  ]){
    const b=view.locator(`[data-gr-tab="${name}"]`);

    assert.equal(
      await b.getAttribute('aria-controls'),
      'gr-'+name
    );

    assert.equal(
      await view.locator('#gr-'+name)
        .getAttribute('role'),
      'tabpanel'
    );
  }

  console.log('PASS: five associated Growth tabs');

  const plan=view.locator('[data-gr-tab="plan"]');

  await plan.click();
  await plan.focus();
  await page.keyboard.press('ArrowRight');

  assert.equal(
    await view.locator('[data-gr-tab="calendar"]')
      .getAttribute('aria-selected'),
    'true'
  );

  await page.keyboard.press('End');

  assert.equal(
    await view.locator('[data-gr-tab="activity"]')
      .getAttribute('aria-selected'),
    'true'
  );

  await page.keyboard.press('Home');

  assert.equal(
    await plan.getAttribute('aria-selected'),
    'true'
  );

  console.log('PASS: keyboard tab navigation');

  const axeSource=fs.readFileSync(
    new URL('../node_modules/axe-core/axe.min.js',
      import.meta.url),'utf8'
  );

  await page.evaluate(axeSource);

  const shots=process.env.UI_SCREENSHOT_DIR;

  if(shots)fs.mkdirSync(shots,{recursive:true});

  const failures=[];

  for(const width of [1440,820,390,320]){
    await page.setViewportSize({
      width,height:900
    });

    for(const name of [
      'plan','calendar','reuse','about','activity'
    ]){
      await page.evaluate(name=>{
        document.querySelector(
          `[data-gr-tab="${name}"]`
        ).click();
      },name);

      await view.locator('#gr-'+name)
        .waitFor({state:'visible'});

      await page.waitForTimeout(350);

      const result=await page.evaluate(()=>({
        viewport:innerWidth,
        document:document.documentElement.scrollWidth,
        overflow:Math.max(0,
          document.documentElement.scrollWidth-innerWidth)
      }));

      console.log(
        'LAYOUT',name,JSON.stringify(result)
      );

      if(result.overflow>1){
        failures.push(
          `${name} at ${width}: ${result.overflow}px overflow`
        );
      }

      if([1440,320].includes(width)){
        const violations=await page.evaluate(async()=>{
          const r=await axe.run(
            document.querySelector('#growth-view'),
            {
              runOnly:{
                type:'tag',
                values:[
                  'wcag2a','wcag2aa',
                  'wcag21aa','wcag22aa'
                ]
              }
            }
          );

          return r.violations
            .filter(v=>['serious','critical']
              .includes(v.impact))
            .map(v=>({
              id:v.id,
              nodes:v.nodes.map(n=>n.target)
            }));
        });

        if(violations.length){
          failures.push(
            `${name} at ${width}: `+
            JSON.stringify(violations)
          );
        }
      }

      if(shots){
        await page.screenshot({
          path:path.join(shots,
            `growth-${name}-${width}.png`),
          fullPage:true
        });
      }
    }
  }

  console.log('LAYOUT AND ACCESSIBILITY FINDINGS',
    JSON.stringify(failures,null,2));

  assert.deepEqual(failures,[]);
  assert.deepEqual(errors,[]);

  console.log('PASS: Growth responsive and accessibility qualification');

} finally {
  await browser?.close();
  await server.stop();
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const evidence = process.env.OPRUN_EVIDENCE;
assert.ok(evidence);

const server = await startServer();
let browser;
const results = [];

const json = (route, body) => route.fulfill({
  status:200,
  contentType:'application/json',
  body:JSON.stringify(body)
});

const booking = (title, days, status) => ({
  id:title.toLowerCase().replace(/\W+/g,'-'),
  type:'booking',
  title,
  status,
  start:new Date(Date.now()+days*86400000).toISOString(),
  end:new Date(Date.now()+days*86400000+3600000).toISOString()
});

try {
  browser = await chromium.launch({
    executablePath:
      process.env.UI_CHROMIUM_PATH ||
      (fs.existsSync('/usr/bin/chromium')
        ? '/usr/bin/chromium'
        : undefined)
  });

  const owner = await seedOwner(server);

  for (const device of [
    {name:'desktop',width:1440,height:1000},
    {name:'tablet',width:768,height:1024},
    {name:'mobile',width:390,height:844}
  ]) {
    for (const theme of ['dark','light']) {

      const label = `${device.name}-${theme}`;

      const ctx = await ownerContext(
        browser,server,owner,{
          viewport:{
            width:device.width,
            height:device.height
          },
          reducedMotion:'reduce'
        }
      );

      try {
        const page = await ctx.newPage();
        const errors = [];

        page.on('pageerror',e=>errors.push(e.message));

        await page.route(
          '**/api/saas/calendar?*',
          route=>json(route,{
            ok:true,
            timezone:'Australia/Perth',
            events:[
              booking('Workshop equipment service',-1,'completed'),
              booking('Commercial maintenance',-2,'completed'),
              booking('Customer consultation',-3,'completed'),
              booking('On-site installation',1,'confirmed'),
              booking('Scheduled inspection',2,'confirmed'),
              booking('Equipment maintenance',3,'confirmed')
            ]
          })
        );

        await page.route(
          '**/api/saas/notifications',
          route=>json(route,{
            ok:true,
            unread:2,
            notifications:[
              {
                id:'synthetic-1',
                title:'Installation appointment confirmed',
                created_at:new Date().toISOString(),
                read_at:null
              },
              {
                id:'synthetic-2',
                title:'Customer consultation scheduled',
                created_at:new Date(Date.now()-3600000).toISOString(),
                read_at:null
              }
            ]
          })
        );

        await page.goto(
          server.base+'/saas/workspace.html#dashboard'
        );

        const deck = page.locator('#lx-command-deck');

        await deck.waitFor({
          state:'visible',
          timeout:20000
        });

        if(await page.locator('html').getAttribute('data-theme')!==theme){

          const direct = page.locator(
            `.appearance-segmented [data-appearance="${theme}"]:visible`
          ).first();

          if(await direct.count()){
            await direct.click();
          }else{
            await page.locator(
              '#workspace .theme-toggle:visible'
            ).first().click();

            const dialog = page.locator(
              'dialog.workspace-appearance[open]'
            );

            await dialog.locator(
              `input[name="appearance"][value="${theme}"]`
            ).check();

            await dialog.getByRole(
              'button',{name:'Done',exact:true}
            ).click();
          }
        }

        await page.waitForFunction(
          theme=>document.documentElement.dataset.theme===theme,
          theme
        );

        await deck.getByText(
          'Workshop equipment service',
          {exact:true}
        ).waitFor();

        await deck.getByText(
          'On-site installation',
          {exact:true}
        ).waitFor();

        await page.evaluate(()=>document.fonts.ready);

        await page.waitForTimeout(1000);

        await page.evaluate(()=>window.scrollTo(0,0));

        const metrics = await page.evaluate(()=>{
          const root=document.querySelector('#lx-command-deck');
          const grid=root.querySelector('.cc3-grid');

          return {
            theme:document.documentElement.dataset.theme,
            viewport:innerWidth,
            overflow:Math.max(
              0,document.documentElement.scrollWidth-innerWidth
            ),
            columns:getComputedStyle(grid).gridTemplateColumns,
            panels:[...grid.children].map(el=>{
              const r=el.getBoundingClientRect();
              return {
                name:el.className,
                width:Math.round(r.width),
                height:Math.round(r.height),
                top:Math.round(r.top)
              };
            }),
            brokenImages:[...root.querySelectorAll('img')]
              .filter(i=>i.complete&&!i.naturalWidth)
              .map(i=>i.src)
          };
        });

        assert.equal(metrics.theme,theme);
        assert.ok(metrics.overflow<=1);
        assert.equal(metrics.brokenImages.length,0);

        await page.screenshot({
          path:path.join(evidence,label+'-viewport.png'),
          animations:'disabled'
        });

        await page.screenshot({
          path:path.join(evidence,label+'-full.png'),
          fullPage:true,
          animations:'disabled'
        });

        await deck.locator('.cc3-ai').scrollIntoViewIfNeeded();

        await page.waitForFunction(
          ()=>typeof window.GDSLive?.push==='function'
        );

        await page.evaluate(()=>{
          window.GDSLive.push(
            'Synthetic appointment update confirmed.',
            'success'
          );
        });

        const toast = page.locator(
          '#gds-live-toasts .gds-live-toast'
        ).filter({
          hasText:'Synthetic appointment update confirmed.'
        }).last();

        await toast.waitFor({state:'visible'});

        await page.waitForTimeout(350);

        const notification = await toast.evaluate(el=>{
          const r=el.getBoundingClientRect();

          return {
            x:r.x,
            y:r.y,
            width:r.width,
            height:r.height,
            withinViewport:
              r.left>=-1 &&
              r.right<=innerWidth+1 &&
              r.top>=-1 &&
              r.bottom<=innerHeight+1,
            pointerEvents:getComputedStyle(el).pointerEvents,
            background:getComputedStyle(el).backgroundColor
          };
        });

        await page.screenshot({
          path:path.join(evidence,label+'-notification.png'),
          animations:'disabled'
        });

        assert.equal(notification.withinViewport,true);
        assert.equal(notification.pointerEvents,'none');

        results.push({
          label,metrics,notification,errors
        });

        console.log(
          'PASS:',label,
          'overflow='+metrics.overflow,
          'panels='+metrics.panels.length,
          'notification=within-viewport',
          'browserErrors='+errors.length
        );

      } finally {
        await ctx.close();
      }
    }
  }

  fs.writeFileSync(
    path.join(evidence,'visual-results.json'),
    JSON.stringify(results,null,2)
  );

  assert.equal(results.length,6);

  console.log('PASS: Six visual configurations');
  console.log('EVIDENCE:',evidence);

} finally {
  if(browser) await browser.close();
  await server.stop();
}

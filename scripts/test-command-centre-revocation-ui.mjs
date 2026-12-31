import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server = await startServer();
let browser;

const json = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });

const payload = {
  ok: true,
  timezone: 'Australia/Perth',
  events: [{
    id: 'obsolete-booking',
    type: 'booking',
    title: 'OBSOLETE PRIVATE BOOKING',
    status: 'confirmed',
    start: new Date(Date.now()+3600000).toISOString(),
    end: new Date(Date.now()+7200000).toISOString()
  }]
};

try {
  browser = await chromium.launch({
    executablePath:
      process.env.UI_CHROMIUM_PATH ||
      (existsSync('/usr/bin/chromium')
        ? '/usr/bin/chromium'
        : undefined)
  });

  const owner = await seedOwner(server);

  for (const width of [390,1440]) {
    for (const mode of ['access','context']) {

      const ctx = await ownerContext(
        browser,server,owner,
        {viewport:{width,height:900}}
      );

      let release;
      const gate = new Promise(r => { release = r; });

      try {
        const page = await ctx.newPage();

        let captured = false;
        let delivered = false;
        let calls = 0;

        await page.route(
          '**/api/saas/calendar?*',
          async route => {
            calls++;

            if (calls === 1) {
              captured = true;
              await gate;
              await json(route,payload);
              delivered = true;
              return;
            }

            return json(route,{ok:false},403);
          }
        );

        await page.goto(
          server.base+'/saas/workspace.html#dashboard'
        );

        const deadline = Date.now()+20000;

        while (!captured && Date.now()<deadline) {
          await new Promise(r=>setTimeout(r,50));
        }

        assert.equal(captured,true,
          'Calendar request must be in flight');

        await page.evaluate(() => {
          window.__obsoleteExposed = false;

          const check = () => {
            const deck = document.getElementById(
              'lx-command-deck'
            );

            if (deck?.textContent.includes(
              'OBSOLETE PRIVATE BOOKING'
            )) {
              window.__obsoleteExposed = true;
            }
          };

          new MutationObserver(check).observe(
            document.body,{
              childList:true,
              subtree:true,
              characterData:true
            }
          );

          check();
        });

        await page.evaluate(mode => {
          window.dispatchEvent(new Event(
            mode === 'access'
              ? 'superpro:access-changed'
              : 'superpro:context-invalidated'
          ));
        },mode);

        release();

        const deliveryDeadline = Date.now()+10000;

        while (!delivered &&
               Date.now()<deliveryDeadline) {
          await new Promise(r=>setTimeout(r,50));
        }

        assert.equal(delivered,true,
          'Obsolete response must actually be delivered');

        if (mode === 'access') {
          await page.locator('#lx-command-deck')
            .getByText(
              'Calendar unavailable or access restricted.',
              {exact:true}
            ).waitFor({timeout:20000});

          assert.ok(calls>=2,
            'Fresh calendar request required');

        } else {
          await page.evaluate(() => {
            window.dispatchEvent(
              new Event('gds:viewchange')
            );
          });

          await page.waitForTimeout(1500);

          assert.equal(
            await page.locator('#lx-command-deck').count(),
            0
          );
        }

        assert.equal(
          await page.evaluate(
            ()=>window.__obsoleteExposed
          ),
          false,
          'Obsolete private booking must never reappear'
        );

        console.log(
          `PASS: ${width}px ${mode} invalidation; `+
          `obsolete response rejected; requests=${calls}`
        );

      } finally {
        release();
        await ctx.close();
      }
    }
  }

  console.log('PASS: 4 delayed-response browser cases');

} finally {
  if(browser) await browser.close();
  await server.stop();
}

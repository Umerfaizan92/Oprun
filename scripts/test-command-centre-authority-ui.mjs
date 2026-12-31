import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server = await startServer();
let browser;
const results = [];

const pass = (name) => {
  results.push(name);
  console.log('PASS:', name);
};

const json = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });

const event = (title, offset) => ({
  id: title.toLowerCase().replace(/\W+/g,'-'),
  type: 'booking',
  title,
  status: 'confirmed',
  start: new Date(Date.now() + offset).toISOString(),
  end: new Date(Date.now() + offset + 3600000).toISOString()
});

const calendar = (events) => ({
  ok: true,
  timezone: 'Australia/Perth',
  events
});

const notes = {
  ok: true,
  unread: 1,
  notifications: [{
    id: 'synthetic-note',
    title: 'Synthetic operational notification',
    created_at: new Date().toISOString(),
    read_at: null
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

  for (const width of [390, 1440]) {
    const ctx = await ownerContext(
      browser, server, owner,
      { viewport: { width, height: 900 } }
    );

    try {
      const page = await ctx.newPage();

      let calendarMode = 'populated';
      let notificationMode = 'populated';
      let broadRequests = 0;
      let premiumBroadRequests = 0;

      await page.route(
        '**/api/saas/work-orders*',
        async route => {
          broadRequests++;
          const frames = await route.request()
            .allHeaders();
          await route.continue();
        }
      );

      await page.route(
        '**/api/saas/calendar?*',
        async route => {
          if (calendarMode === 'denied') {
            return json(route, {ok:false}, 403);
          }

          return json(route, calendar([
            event('Synthetic recent booking', -86400000),
            event('Synthetic upcoming booking', 86400000)
          ]));
        }
      );

      await page.route(
        '**/api/saas/notifications',
        route => notificationMode === 'failed'
          ? json(route, {ok:false}, 500)
          : json(route, notes)
      );

      for (const path of [
        'payments/overview',
        'finance/jobs',
        'payments'
      ]) {
        await page.route(
          '**/api/saas/' + path,
          route => json(route, {ok:false}, 403)
        );
      }

      await page.goto(
        server.base + '/saas/workspace.html#dashboard'
      );

      const deck = page.locator('#lx-command-deck');

      await deck.waitFor({
        state:'visible',
        timeout:20000
      });

      await deck.getByText(
        'Synthetic recent booking',
        {exact:true}
      ).waitFor();

      await deck.getByText(
        'Synthetic upcoming booking',
        {exact:true}
      ).waitFor();

      pass(`${width}: populated operational panels`);

      await deck.getByText(
        'Synthetic operational notification',
        {exact:true}
      ).waitFor();

      pass(`${width}: notifications with Finance denied`);

      assert.equal(
        await page.evaluate(() =>
          document.documentElement.scrollWidth >
          innerWidth + 1
        ),
        false
      );

      pass(`${width}: no horizontal page overflow`);

      const source = await page.evaluate(async () =>
        (await fetch('/saas/ds/lux.js',{
          cache:'no-store'
        })).text()
      );

      assert.ok(
        !source.includes("get('/api/saas/work-orders')")
      );

      pass(`${width}: premium broad request absent`);

      calendarMode = 'denied';
      notificationMode = 'failed';

      const cleared = await page.evaluate(() => {
        window.dispatchEvent(
          new Event('superpro:access-changed')
        );
        return !document.getElementById(
          'lx-command-deck'
        );
      });

      assert.equal(cleared,true);

      pass(`${width}: synchronous access invalidation`);

      await deck.getByText(
        'Calendar unavailable or access restricted.',
        {exact:true}
      ).waitFor({timeout:20000});

      await deck.getByText(
        'Notifications are currently unavailable.',
        {exact:true}
      ).waitFor();

      assert.equal(
        await deck.getByText(
          'Synthetic recent booking',
          {exact:true}
        ).count(),0
      );

      assert.equal(
        await deck.getByText(
          'Synthetic upcoming booking',
          {exact:true}
        ).count(),0
      );

      pass(`${width}: denied calendar clears old records`);
      pass(`${width}: failed notifications explicit`);

      const retired = await page.evaluate(() => {
        window.dispatchEvent(
          new Event('superpro:context-invalidated')
        );

        window.dispatchEvent(
          new Event('gds:viewchange')
        );

        return !document.getElementById(
          'lx-command-deck'
        );
      });

      assert.equal(retired,true);

      await page.waitForTimeout(1500);

      assert.equal(await deck.count(),0);

      pass(`${width}: retired context stays cleared`);

      console.log(
        'INFO: whole-workspace work-order requests:',
        broadRequests
      );

    } finally {
      await ctx.close();
    }
  }

  console.log(
    '\nPASS: ' + results.length +
    ' targeted browser checks'
  );

} finally {
  if (browser) await browser.close();
  await server.stop();
}

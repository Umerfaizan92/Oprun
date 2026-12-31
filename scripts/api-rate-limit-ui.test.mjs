// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
import Database from "better-sqlite3";
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

// A code from a time step the server still accepts (current ±1) that this test has not used yet.
function unusedCode(secret, used) {
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now + 1, now - 1]) if (!used.has(step)) { used.add(step); return totp(secret, step * 30000 + 1000); }
  throw new Error('no unused step');
}
async function enrolled(s) {
  const key = { 'x-admin-key': s.adminKey };
  const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
  const conf = await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
  return { key, en, conf };
}
const login = (s, code) => fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code }) });
const sessionOf = (r) => ({ 'x-platform-session': /sp_operator=([^;]+)/.exec(r.headers.get('set-cookie'))[1] });


for (const width of [390, 1440]) {
  test(`Founder startup rate limiting preserves credentials at ${width}px`, async () => {
    const server = await startServer({
      API_RATE_LIMIT_TEST: '10000'
    });

    let browser;

    try {
      browser = await chromium.launch({
        headless: true
      });

      for (const legacy of [false, true]) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        });

        try {
          await ctx.addInitScript(key => {
            sessionStorage.setItem('fp-admin-key', key);
          }, server.adminKey);

          const page = await ctx.newPage();
          const errors = [];
          const requests = [];

          page.on('pageerror', error => {
            errors.push(error.message);
          });

          await page.route('**/api/**', async route => {
            const path = new URL(
              route.request().url()
            ).pathname;

            requests.push({
              path,
              key: Boolean(
                route.request().headers()['x-admin-key']
              )
            });

            if (path === '/api/operator/me') {
              await route.fulfill({
                status: 429,
                headers: {
                  'content-type': 'application/json',
                  'retry-after': '120'
                },
                body: JSON.stringify({
                  ok: false,
                  error: 'Too many requests.',
                  error_code: 'API_RATE_LIMIT',
                  retry_after_seconds: 120
                })
              });
            } else {
              await route.abort();
            }
          });

          const path = legacy
            ? '/office/legacy.html?view=subscribers'
            : '/office/console.html';

          await page.goto(server.base + path);

          await page.getByText(
            'Request limit reached. Please wait before reloading this page. Your credentials have been preserved.',
            { exact: true }
          ).waitFor({ state: 'visible' });

          await page.waitForTimeout(1000);

          assert.equal(
            await page.evaluate(() =>
              sessionStorage.getItem('fp-admin-key')
            ),
            server.adminKey
          );

          assert.equal(
            new URL(page.url()).pathname,
            path.split('?')[0]
          );

          assert.equal(
            requests.filter(r =>
              r.path === '/api/operator/me'
            ).length,
            1
          );

          assert.equal(
            requests.some(r => r.key),
            false
          );

          assert.equal(
            requests.some(r =>
              r.path.startsWith('/api/admin/') ||
              r.path.startsWith('/api/operator/legacy/')
            ),
            false
          );

          if (legacy) {
            assert.equal(
              await page.locator('#app').isVisible(),
              false
            );
          } else {
            assert.equal(
              await page.locator('#console-nav')
                .locator('button, a').count(),
              0
            );
          }

          assert.deepEqual(errors, []);

          console.log(
            `PASS ${legacy ? 'Legacy' : 'Modern'} Founder startup ${width}px`
          );
        } finally {
          await ctx.close();
        }
      }
    } finally {
      if (browser) await browser.close();
      await server.stop();
    }
  });
}test('Authenticated Founder receives accurate retry guidance', async () => {
  const server = await startServer();
  let browser;

  const scenarios = [
    { seconds: 1, message: 'Request limit reached. Please try again in 1 second.' },
    { seconds: 45, message: 'Request limit reached. Please try again in 45 seconds.' },
    { seconds: 60, message: 'Request limit reached. Please try again in 1 minute.' },
    { seconds: 61, message: 'Request limit reached. Please try again in 2 minutes.' },
    { seconds: 900, message: 'Request limit reached. Please try again in 15 minutes.' },
    { seconds: null, message: 'Request limit reached. Please wait before trying again.' },
    { dedicated: true, message: 'Synthetic usage allowance reached.' },
    { plain: true, message: 'Too many requests. Please wait before trying again.' }
  ];

  try {
    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce'
      });

      try {
        const page = await ctx.newPage();
        const errors = [];
        let reads = 0;
        let writes = 0;
        let scenario;

        page.on('pageerror', e => errors.push(e.message));

        await page.goto(
          server.base + '/saas/operator-sign-in.html'
        );

        await page.locator('#operator-form input[name=key]')
          .fill(server.adminKey);

        await Promise.all([
          page.waitForURL(server.base + '/office/'),
          page.locator('#operator-form button[type=submit]').click()
        ]);

        await page.locator('#console-nav button, #console-nav a')
          .first().waitFor({ state: 'attached' });

        await page.route(
          '**/api/operator/notifications/read',
          async route => {
            writes++;
            await route.abort();
          }
        );

        await page.route(
          '**/api/operator/notifications',
          async route => {
            reads++;

            if (scenario.plain) {
              await route.fulfill({
                status: 429,
                contentType: 'text/plain',
                body: 'Too many requests'
              });
              return;
            }

            const body = scenario.dedicated
              ? {
                  ok: false,
                  error: scenario.message
                }
              : {
                  ok: false,
                  error: 'Too many requests.',
                  error_code: 'API_RATE_LIMIT',
                  retry_after_seconds: scenario.seconds
                };

            await route.fulfill({
              status: 429,
              json: body
            });
          }
        );

        for (const current of scenarios) {
          scenario = current;
          const before = reads;
          const credentialBefore = await page.evaluate(() => sessionStorage.getItem("fp-admin-key"));
          assert.ok(credentialBefore);

          await page.locator('#console-notifications').click();

          await page.locator('#console-notice')
            .getByText(current.message, { exact: true })
            .waitFor({ state: 'visible' });

          await page.waitForTimeout(300);

          assert.equal(reads, before + 1);
          assert.equal(writes, 0);

          assert.equal(
            await page.evaluate(() =>
              sessionStorage.getItem('fp-admin-key')
            ),
            credentialBefore
          );

          assert.equal(
            new URL(page.url()).pathname,
            '/office/'
          );

          assert.equal(
            await page.locator('dialog:modal').count(),
            0
          );

          console.log(`PASS ${width}px: ${current.message}`);
        }

        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    await server.stop();
  }
});test('Subscriber and legacy API helpers handle rate limits consistently', async () => {
  const server = await startServer();
  let browser;

  const cases = [
    [1, 'Request limit reached. Please try again in 1 second.'],
    [45, 'Request limit reached. Please try again in 45 seconds.'],
    [60, 'Request limit reached. Please try again in 1 minute.'],
    [61, 'Request limit reached. Please try again in 2 minutes.'],
    [900, 'Request limit reached. Please try again in 15 minutes.'],
    [null, 'Request limit reached. Please wait before trying again.'],
    ['dedicated', 'Synthetic usage allowance reached.'],
    ['plain', 'Too many requests. Please wait before trying again.']
  ];

  try {
    const { ownerContext } = await import('./visual/session.mjs');

    const owner = await seedOwner(server, {
      business: 'Synthetic Rate Limit Business',
      name: 'Synthetic Owner',
      email: 'rate-limit-owner@example.test'
    });

    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      for (const legacy of [false, true]) {
        const options = {
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        };

        const ctx = legacy
          ? await browser.newContext(options)
          : await ownerContext(browser, server, owner, options);

        try {
          const page = await ctx.newPage();
          const errors = [];
          let requests = 0;
          let current;

          page.on('pageerror', e => errors.push(e.message));

          if (legacy) {
            await ctx.addInitScript(key => {
              sessionStorage.setItem('fp-admin-key', key);
            }, server.adminKey);
          }

          await page.goto(server.base + (legacy
            ? '/office/legacy.html?view=subscribers'
            : '/saas/workspace.html#today/home'));

          const helper = legacy
            ? 'oprunLegacyApi'
            : 'SuperProApi';

          await page.waitForFunction(name =>
            typeof window[name] === 'function', helper);

          if (legacy) {
            await page.locator('#app').waitFor({
              state: 'visible'
            });
          }

          const initialPath = new URL(page.url()).pathname;

          const credentialBefore = legacy
            ? await page.evaluate(() =>
                sessionStorage.getItem('fp-admin-key'))
            : (await ctx.cookies()).find(c =>
                c.name === 'fp_session')?.value;

          assert.ok(credentialBefore);

          await page.route(
            '**/api/synthetic-rate-limit-test',
            async route => {
              requests++;

              assert.equal(route.request().method(), 'GET');

              if (current === 'plain') {
                await route.fulfill({
                  status: 429,
                  contentType: 'text/plain',
                  body: 'Too many requests'
                });
                return;
              }

              await route.fulfill({
                status: 429,
                json: current === 'dedicated'
                  ? {
                      ok: false,
                      error: 'Synthetic usage allowance reached.'
                    }
                  : {
                      ok: false,
                      error: 'Too many requests.',
                      error_code: 'API_RATE_LIMIT',
                      retry_after_seconds: current
                    }
              });
            }
          );

          for (const [value, expected] of cases) {
            current = value;
            const before = requests;

            const result = await page.evaluate(async name => {
              try {
                await window[name]('/api/synthetic-rate-limit-test');
                return { unexpectedSuccess: true };
              } catch (error) {
                return {
                  message: error.message,
                  status: error.status,
                  payload: error.payload
                };
              }
            }, helper);

            assert.equal(result.message, expected);
            assert.equal(result.unexpectedSuccess, undefined);

            if (!legacy) {
              assert.equal(result.status, 429);
              assert.ok(result.payload);
            }

            await page.waitForTimeout(250);

            assert.equal(requests, before + 1);
            assert.equal(new URL(page.url()).pathname, initialPath);

            const credentialAfter = legacy
              ? await page.evaluate(() =>
                  sessionStorage.getItem('fp-admin-key'))
              : (await ctx.cookies()).find(c =>
                  c.name === 'fp_session')?.value;

            assert.equal(credentialAfter, credentialBefore);

            console.log(
              `PASS ${legacy ? 'Legacy' : 'Subscriber'} ${width}px: ${expected}`
            );
          }

          assert.deepEqual(errors, []);
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    await server.stop();
  }
});test('Individual Founder session survives rate limiting and resumes access', async () => {
  const server = await startServer();
  let browser;

  try {
    const { en, conf } = await enrolled(server);

    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const response = await login(
      server,
      totp(en.json.secret, Date.now() - 30000)
    );

    assert.equal(response.status, 200);

    const token = sessionOf(response)['x-platform-session'];

    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      for (const legacy of [false, true]) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        });

        try {
          await ctx.addCookies([{
            name: 'sp_operator',
            value: token,
            domain: new URL(server.base).hostname,
            path: '/api/operator',
            httpOnly: true,
            sameSite: 'Strict'
          }]);

          const page = await ctx.newPage();
          const errors = [];
          let probes = 0;
          let limited = true;
          const sharedKeyRequests = [];

          page.on('pageerror', e => errors.push(e.message));

          await page.route('**/api/**', async route => {
            const request = route.request();
            const path = new URL(request.url()).pathname;

            if (request.headers()['x-admin-key'] ||
                path.startsWith('/api/admin/')) {
              sharedKeyRequests.push(path);
              await route.abort();
              return;
            }

            if (path === '/api/operator/me') {
              probes++;

              if (limited) {
                await route.fulfill({
                  status: 429,
                  json: {
                    ok: false,
                    error_code: 'API_RATE_LIMIT',
                    retry_after_seconds: 60
                  }
                });
                return;
              }
            }

            if (limited ||
                !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
              await route.abort();
              return;
            }

            await route.continue();
          });

          const path = legacy
            ? '/office/legacy.html?view=subscribers'
            : '/office/console.html';

          await page.goto(server.base + path);

          await page.getByText(
            'Request limit reached. Please wait before reloading this page. Your credentials have been preserved.',
            { exact: true }
          ).waitFor({ state: 'visible' });

          await page.waitForTimeout(500);

          assert.equal(probes, 1);

          assert.equal(
            (await ctx.cookies()).find(c =>
              c.name === 'sp_operator')?.value,
            token
          );

          limited = false;

          const [identity] = await Promise.all([
            page.waitForResponse(r =>
              new URL(r.url()).pathname === '/api/operator/me' &&
              r.status() === 200
            ),
            page.reload()
          ]);

          assert.equal(identity.status(), 200);

          if (legacy) {
            await page.locator('#app').waitFor({
              state: 'visible'
            });
          } else {
            await page.locator('#console-nav button, #console-nav a')
              .first().waitFor({ state: 'attached' });
          }

          assert.equal(
            (await ctx.cookies()).find(c =>
              c.name === 'sp_operator')?.value,
            token
          );

          assert.deepEqual(sharedKeyRequests, []);
          assert.deepEqual(errors, []);

          console.log(
            `PASS Individual Founder recovery ${legacy ? 'Legacy' : 'Modern'} ${width}px`
          );
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    await server.stop();
  }
});
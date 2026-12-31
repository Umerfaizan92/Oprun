import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const require = createRequire(import.meta.url);

test('AUD-07: receptionist review interface', async () => {
  const server = await startServer({
    RECEPTIONIST_ENABLED: '1'
  });

  let browser;

  try {
    const owner = await seedOwner(server, {
      business: 'Review Browser Test'
    });

    const db = new Database(server.dbPath);

    try {
      const insert = db.prepare(`
        INSERT INTO voice_calls (
          call_control_id,
          organisation_id,
          scope,
          stage,
          from_number,
          started_at,
          updated_at,
          answered_at,
          voicemail,
          transferred_to_human,
          summary_json
        ) VALUES (
          ?, ?, 'business', 'ended',
          ?, ?, ?, ?, ?, ?, ?
        )
      `);

      const review = JSON.stringify({
        method: 'owner_review',
        review_required: true,
        review_reason: 'ambiguous_speaker_attribution',
        summary: 'AUD07_PRIVATE_BROWSER_SUMMARY'
      });

      const fixtures = [
        ['review', '+61400000001', true, 0, 0, review],
        ['answered', '+61400000002', true, 0, 0, '{}'],
        ['transfer', '+61400000003', true, 0, 1, '{}'],
        ['voicemail', '+61400000004', true, 1, 0, '{}'],
        ['missed', '+61400000005', false, 0, 0, '{}']
      ];

      fixtures.forEach((f, i) => {
        const at = new Date(
          Date.now() - i * 60000
        ).toISOString();

        insert.run(
          'aud07-ui-' + f[0],
          owner.org,
          f[1],
          at,
          at,
          f[2] ? at : null,
          f[3],
          f[4],
          f[5]
        );
      });
            const at = new Date().toISOString();

      db.prepare(`
        INSERT INTO comms_threads (
          id, organisation_id, channel,
          contact_address, subject, status,
          last_message_at, created_at, updated_at
        ) VALUES (
          ?, ?, 'voice', ?, ?, 'needs_reply',
          ?, ?, ?
        )
      `).run(
        'aud07-review-thread',
        owner.org,
        '+61400000001',
        'AUD07 Call Review',
        at, at, at
      );

      db.prepare(`
        INSERT INTO comms_messages (
          id, organisation_id, thread_id,
          direction, kind, body,
          status, occurred_at, created_at
        ) VALUES (
          ?, ?, ?, 'inbound', 'call_log',
          ?, 'received', ?, ?
        )
      `).run(
        'aud07-review-message',
        owner.org,
        'aud07-review-thread',
        'Synthetic call awaiting owner review.',
        at, at
      );

      db.prepare(`
        UPDATE voice_calls
        SET thread_id=?, inbox_message_id=?
        WHERE call_control_id=? AND organisation_id=?
      `).run(
        'aud07-review-thread',
        'aud07-review-message',
        'aud07-ui-review',
        owner.org
      );
    } finally {
      db.close();
    }

    browser = await chromium.launch({
      headless: true
    });

    const ctx = await ownerContext(
      browser, server, owner
    );

    const page = await ctx.newPage();
    const errors = [];

    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(20000);

    await page.goto(
      server.base +
      '/saas/workspace.html#communications/receptionist'
    );

    const view = page.locator('#receptionist-view');

    await view.waitFor({ state: 'visible' });

    async function openHistory() {
      await view.locator('[data-rx-step="5"]').click();

      const panel = view.locator('.rx-step').filter({
        has: page.getByRole('heading', {
          name: 'Test your receptionist'
        })
      });

      await panel.waitFor({ state: 'visible' });
      return panel;
    }

    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({
        width,
        height: width < 500 ? 844 : 900
      });

      const panel = await openHistory();

      const rows = panel.locator('.rx-calls li');

      await rows.first().waitFor();

      assert.equal(await rows.count(), 5);

      const flagged = rows.filter({
        hasText: '+61400000001'
      });

      assert.match(
        await flagged.innerText(),
        /Answered/
      );

      await flagged.getByText(
        'Review required',
        { exact: true }
      ).waitFor({ state: 'visible' });

      assert.match(
        await flagged.innerText(),
        /Speaker attribution is uncertain/
      );

      assert.equal(
        await panel.locator(
          '.rx-review-required'
        ).count(),
        1
      );

      for (const [number, outcome] of [
        ['+61400000002', 'Answered'],
        ['+61400000003', 'Transferred'],
        ['+61400000004', 'Voicemail'],
        ['+61400000005', 'Missed']
      ]) {
        const row = rows.filter({ hasText: number });

        assert.match(
          await row.innerText(),
          new RegExp(outcome)
        );

        assert.equal(
          await row.locator(
            '.rx-review-required'
          ).count(),
          0
        );
      }

      assert.ok(
        !(await view.innerText()).includes(
          'AUD07_PRIVATE_BROWSER_SUMMARY'
        )
      );

      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth
            <= innerWidth + 1
        ),
        `Horizontal overflow at ${width}px`
      );

      console.log(
        `PASS ${width}px: five outcomes, review warning, no horizontal overflow`
      );
    }

    // Accessibility screening of the review panel.
    await page.evaluate(
      fs.readFileSync(
        require.resolve('axe-core/axe.min.js'),
        'utf8'
      )
    );

    const accessibility = await page.evaluate(
      async () => {
        const result = await axe.run(
          document.querySelector('#receptionist-view'),
          {
            runOnly: {
              type: 'tag',
              values: ['wcag2a', 'wcag2aa', 'wcag21aa']
            }
          }
        );

        return {
          violations: result.violations
            .filter(v =>
              ['critical', 'serious'].includes(v.impact)
            )
            .map(v => v.id),
          incomplete: result.incomplete.length
        };
      }
    );

    console.log(
      'Accessibility screening:',
      JSON.stringify(accessibility)
    );

    assert.deepEqual(accessibility.violations, []);

    // Simulate unavailable history without changing permissions.
    const endpoint = '**/api/saas/comms/voice';

    await page.route(endpoint, route =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: 'Access denied'
        })
      })
    );

    let panel = await openHistory();

    await panel.getByRole('button', {
      name: 'Refresh',
      exact: true
    }).click();

    panel = await openHistory();

    await panel.getByText(
      'Call history is unavailable.',
      { exact: false }
    ).waitFor({ state: 'visible' });

    assert.equal(
      await panel.getByText(
        'No calls yet.',
        { exact: true }
      ).count(),
      0
    );

    console.log('PASS unavailable history');

    await page.unroute(endpoint);

    // Simulate an authorised but empty call history.
    await page.route(endpoint, route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          calls: [],
          settings: {},
          number: null,
          profile: null
        })
      })
    );

    await panel.getByRole('button', {
      name: 'Refresh',
      exact: true
    }).click();

    panel = await openHistory();

    await panel.getByText(
      'No calls yet.',
      { exact: true }
    ).waitFor({ state: 'visible' });

    console.log('PASS empty history');

    // Restore actual synthetic backend history.
    await page.unroute(endpoint);

    await panel.getByRole('button', {
      name: 'Refresh',
      exact: true
    }).click();

    panel = await openHistory();

    await panel.getByText(
      'Review required',
      { exact: true }
    ).waitFor({ state: 'visible' });

    assert.equal(
      await panel.locator('.rx-calls li').count(),
      5
    );

    console.log('PASS refresh restores call history');

        // Verify the flagged call in the actual Unified Inbox.
    await page.evaluate(() => {
      location.hash = 'b04/unified';
    });

    const inbox = page.locator('#unifiedinbox-view');
    await inbox.waitFor({ state: 'visible' });

    await inbox.getByText(
      'AUD07 Call Review',
      { exact: false }
    ).first().waitFor({ state: 'visible' });

    await inbox.getByText(
      'Needs reply',
      { exact: true }
    ).first().waitFor({ state: 'visible' });

    await inbox.getByText(
      'Synthetic call awaiting owner review.',
      { exact: false }
    ).first().waitFor({ state: 'visible' });

    assert.equal(
      await inbox.getByText(
        'AUD07_PRIVATE_BROWSER_SUMMARY',
        { exact: false }
      ).count(),
      0
    );

    console.log('PASS flagged call visible in Unified Inbox');
    assert.deepEqual(errors, []);

    console.log('PASS zero browser page errors');

  } finally {
    await browser?.close();
    await server.stop();
  }
});
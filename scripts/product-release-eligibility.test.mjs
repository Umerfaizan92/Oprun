import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('NEW-04: product release eligibility', async () => {
  const server = await startServer();
  let db;
  try {
    const owner = await seedOwner(server);
    db = new Database(server.dbPath);
    const endpoint = '/api/saas/releases/latest';
    const get = () => server.call('GET', endpoint, {
      cookie: owner.cookie
    });
    const historical = await get();
    assert.equal(historical.status, 200);
    assert.ok(historical.json.release);
    assert.equal(historical.json.release.popup_eligible, false);
    console.log('PASS: historical release preserved and suppressed');

    const insert = db.prepare(`
      INSERT INTO product_release_events
      (id,version,title,summary,details_json,released_at)
      VALUES (?,?,?,?,?,?)
    `);
    insert.run('new04-test','new04-test',
      'Synthetic product update','Test only','[]',
      new Date().toISOString());

    const update = db.prepare(`
      UPDATE product_release_events
      SET released_at=? WHERE id='new04-test'
    `);

    const day = 86400000;
    const now = Date.now();
    const cases = [
      ['recent', new Date(now-day).toISOString(), true],
      ['within 30 days', new Date(now-29*day).toISOString(), true],
      ['30-day boundary', new Date(now-30*day).toISOString(), false],
      ['expired', new Date(now-31*day).toISOString(), false],
      ['future', new Date(now+day).toISOString(), false],
      ['invalid date', 'invalid-date', false]
    ];

    for (const [label, date, expected] of cases) {
      update.run(date);
      const result = await get();
      assert.equal(result.status, 200);
      assert.equal(result.json.release.id, 'new04-test');
      assert.equal(result.json.release.popup_eligible, expected);
      console.log('PASS:', label);
    }

    const preserved = db.prepare(`
      SELECT COUNT(*) AS count FROM product_release_events
      WHERE id=?
    `).get(historical.json.release.id);
    assert.equal(preserved.count, 1);
    console.log('PASS: historical record retained');

    const anonymous = await server.call('GET', endpoint);
    assert.equal(anonymous.status, 401);
    console.log('PASS: unauthenticated access refused');
  } finally {
    db?.close();
    await server.stop();
  }
});

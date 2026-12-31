import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createBillingOps } from '../src/billing-ops.js';

function setup() {
  const db = new Database(':memory:'), calls = [];
  db.exec(`CREATE TABLE organisations (id TEXT PRIMARY KEY); INSERT INTO organisations VALUES ('o1');`);
  const lifecycle = { sendInvoice: async (org, i) => { calls.push({ org, reminder: i.reminder || 0, number: i.number }); return { sent: true }; } };
  const ops = createBillingOps({ db, env: {}, lifecycle, entitlements: {}, audit: () => {}, timers: false });
  let n = 0;
  const add = (id, status, extra = {}) => db.prepare(`INSERT INTO platform_invoices (id,organisation_id,number,period_start,period_end,lines_json,subtotal_cents,gst_cents,total_cents,status,due_at,send_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, 'o1', 'SP-T-' + id, `2030-0${++n}-01T00:00:00Z`, '2030-01-31T00:00:00Z', '[]', 9900, 990, 10890, status, extra.due || '2030-01-08T00:00:00Z', extra.send || null, '2030-01-01T00:00:00Z');
  return { db, calls, ops, add };
}

test('only approved invoices whose time has come are sent, once', async () => {
  const { db, calls, ops, add } = setup();
  add('a', 'approved', { send: '2030-01-01T00:00:00Z' }); add('b', 'approved', { send: '2099-01-01T00:00:00Z' }); add('c', 'draft');
  assert.equal(await ops.sendDue(new Date('2030-01-02T00:00:00Z')), 1);
  assert.deepEqual(calls.map((c) => c.number), ['SP-T-a']);
  assert.equal(db.prepare(`SELECT status FROM platform_invoices WHERE id='a'`).get().status, 'sent');
  assert.equal(await ops.sendDue(new Date('2030-01-03T00:00:00Z')), 0, 'already sent invoices are not sent again');
});
test('overdue reminders start 3 days late and again at 7', async () => {
  const { calls, ops, add } = setup();
  add('a', 'sent');
  assert.equal(await ops.remindOverdue(new Date('2030-01-09T00:00:00Z')), 0, 'one day late is too early');
  assert.equal(await ops.remindOverdue(new Date('2030-01-12T00:00:00Z')), 1);
  assert.equal(calls.at(-1).reminder, 3);
  await ops.remindOverdue(new Date('2030-01-16T00:00:00Z'));
  assert.equal(calls.at(-1).reminder, 7);
});


test('AUD-03: expired trials remain visible without additional digest actions', () => {
  const { db, ops } = setup();

  try {
    db.exec(`
      ALTER TABLE organisations ADD COLUMN name TEXT;
      ALTER TABLE organisations ADD COLUMN display_name TEXT;

      CREATE TABLE organisation_subscriptions (
        organisation_id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        trial_ends_at TEXT
      );

      CREATE TABLE organisation_addons (
        organisation_id TEXT,
        addon_id TEXT,
        requested_at TEXT,
        status TEXT
      );
    `);

    const now = new Date('2030-01-10T10:00:00.000Z');
    const DAY = 86400000;
    const t = now.getTime();
    const iso = ms => new Date(ms).toISOString();

    const fixtures = [
      ['expired-today', 'trialing', iso(t - 3600000)],
      ['expired-earlier', 'trialing', iso(t - 2 * DAY)],
      ['exact-now', 'trialing', iso(t)],
      ['upcoming', 'trialing', iso(t + DAY)],
      ['exact-three-days', 'trialing', iso(t + 3 * DAY)],
      ['outside-window', 'trialing', iso(t + 3 * DAY + 1)],
      ['missing-expiry', 'trialing', null],
      ['invalid-expiry', 'trialing', 'invalid-date'],
      ['empty-expiry', 'trialing', ''],
      ['active-expired', 'active', iso(t - DAY)],
      ['cancelled-expired', 'cancelled', iso(t - DAY)]
    ];

    for (const [id, status, expiry] of fixtures) {
      db.prepare(`
        INSERT INTO organisations (id,name)
        VALUES (?,?)
      `).run(id, id);

      db.prepare(`
        INSERT INTO organisation_subscriptions
        VALUES (?,?,?)
      `).run(id, status, expiry);
    }

    const before = db.prepare(`
      SELECT * FROM organisation_subscriptions
      ORDER BY organisation_id
    `).all();

    const items = ops.attention(now);

    const expired = items.filter(
      i => i.kind === 'trial_expired'
    );

    const upcoming = items.filter(
      i => i.kind === 'trial_ending'
    );

    assert.deepEqual(
      expired.map(i => i.org).sort(),
      ['expired-earlier', 'expired-today']
    );

    assert.deepEqual(
      upcoming.map(i => i.org).sort(),
      ['exact-now', 'exact-three-days', 'upcoming']
    );

    assert.ok(expired.every(i => i.level === 'info'));
    assert.ok(upcoming.every(i => i.level === 'action'));

    const digestEligible = items.filter(
      i => i.level === 'action' &&
        i.kind !== 'platform_payment_refund_review'
    );

    assert.equal(digestEligible.length, 3);

    assert.deepEqual(
      db.prepare(`
        SELECT * FROM organisation_subscriptions
        ORDER BY organisation_id
      `).all(),
      before,
      'attention reporting must not modify subscriptions'
    );
  } finally {
    db.close();
  }
});
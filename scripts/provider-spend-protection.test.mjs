// CENTRAL-275 F03: provider spending protection. No commercial rate is created or activated here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { createAiUsage, requireAiMeter, aiMeterRequired, AiUsageLimitError } from '../src/ai-usage.js';

function meterWith(opts = {}) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE usage_events (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, full_name TEXT); CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT);
    CREATE TABLE memberships (organisation_id TEXT, user_id TEXT); INSERT INTO organisations VALUES ('org-a','A',NULL);`);
  return { db, meter: createAiUsage({ db, entitlements: null, rules: {}, ...opts }) };
}
const count = (db, key) => db.prepare('SELECT COUNT(*) n FROM ai_usage_ledger WHERE idempotency_key=?').get(key).n;

test('the meter can be required before it exists, so no OPRUN-funded call runs before installation', () => {
  requireAiMeter();
  assert.equal(aiMeterRequired(), true);
});

test('an OPRUN-funded operation with no approved rate is refused before dispatch when approved rates are required', () => {
  const { db, meter } = meterWith({ requireApprovedRates: true });
  assert.throws(() => meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', provider: 'unrated-provider', funding: 'oprun' }), (e) => e instanceof AiUsageLimitError && /No approved rate/.test(e.message) && e.detail.rate_required === true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_usage_ledger').get().n, 0, 'nothing was reserved or charged');
});

test('a zero rate cannot be proposed as approved without an explicit zero-cost policy', () => {
  const { meter } = meterWith({ requireApprovedRates: true });
  const p = meter.setRate({ operation: 'video', provider: 'p', microcents_per_unit: 0, source: 'evidence' }, { id: 'x' });
  assert.equal(p.ok, true, 'a proposal alone never activates anything');
  const r = meter.setRate({ operation: 'video', provider: 'p', status: 'active', proposal_id: p.proposal_id }, { id: 'x' });
  assert.equal(r.ok, false);
  assert.throws(() => meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', provider: 'p', funding: 'oprun' }), /No approved rate/);
});

test('subscriber-funded work stays separate and is not blocked by missing OPRUN rates', () => {
  const { db, meter } = meterWith({ requireApprovedRates: true });
  const h = meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', funding: 'subscriber', idempotencyKey: 'k1' });
  assert.equal(h.duplicate, false);
  assert.equal(db.prepare(`SELECT funding FROM ai_usage_ledger WHERE id=?`).get(h.id).funding, 'subscriber');
});

test('a duplicate reservation is reported, counted once, and never settled twice', () => {
  const { db, meter } = meterWith();
  const a = meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', funding: 'subscriber', idempotencyKey: 'ai-video:j1' });
  const b = meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', funding: 'subscriber', idempotencyKey: 'ai-video:j1' });
  assert.equal(a.duplicate, false); assert.equal(b.duplicate, true); assert.equal(b.id, a.id);
  meter.commit(b, { provider: 'x' });
  assert.equal(db.prepare(`SELECT status FROM ai_usage_ledger WHERE id=?`).get(a.id).status, 'reserved', 'a duplicate handle cannot settle');
  meter.commit(a, { provider: 'x' }); meter.commit(a, { provider: 'x' });
  assert.equal(count(db, 'ai-video:j1'), 1);
});

test('the video adapter does not dispatch on a duplicate reservation, and the server requires the meter and approved rates from startup', () => {
  const video = fs.readFileSync(new URL('../src/ai-video.js', import.meta.url), 'utf8');
  const dispatches = [...video.matchAll(/withMeteredDispatch\(\s*\(\)\s*=>\s*start\(job,\s*key,/g)];
  const guards = [...video.matchAll(/if\s*\(vh\?\.duplicate\)/g)];
  assert.equal(dispatches.length, 2);
  assert.equal(guards.length, 2);
  for (let i = 0; i < 2; i++) {
    assert.ok(guards[i].index < dispatches[i].index && (i === 0 || guards[i].index > dispatches[i-1].index), 'each duplicate guard precedes its dispatch');
  }
  const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.ok(server.indexOf('\nrequireAiMeter();') > 0 && server.indexOf('\nrequireAiMeter();') < server.indexOf('createAiUsage({'));
  assert.match(server, /createAiUsage\(\{[^\n]*requireApprovedRates:true/);
});

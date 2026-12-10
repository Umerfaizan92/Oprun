// CENTRAL-277 F03: ambiguous provider outcomes are held for reconciliation, never released or re-dispatched automatically;
// settlement failures are recorded rather than swallowed; definite refusals still release; allowance refunds are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createAiUsage, isAmbiguousOutcome, setAiMeter } from '../src/ai-usage.js';
import { installMessagingMeter } from '../src/messaging-meter.js';
const FOUNDER = (id = 'founder-1') => ({ id, role: 'founder', individual_founder: true });

const fixture = () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE usage_events (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, full_name TEXT); CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT);
    CREATE TABLE memberships (organisation_id TEXT, user_id TEXT); INSERT INTO organisations VALUES ('org-a','A',NULL);`);
  return { db, meter: createAiUsage({ db, entitlements: null, rules: {}, requireApprovedRates: true }) };
};
const row = (db, id) => db.prepare('SELECT status,needs_reconciliation n,hold_reason FROM ai_usage_ledger WHERE id=?').get(id);

test('only a definite refusal or a failure before anything was sent is safe to release', () => {
  for (const s of [400, 401, 403, 404, 422, 429]) assert.equal(isAmbiguousOutcome(s), false, String(s));
  for (const s of [408, 500, 502, 503, 504]) assert.equal(isAmbiguousOutcome(s), true, String(s));
  assert.equal(isAmbiguousOutcome(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })), false);
  assert.equal(isAmbiguousOutcome(Object.assign(new Error('x'), { cause: { code: 'ENOTFOUND' } })), false);
  assert.equal(isAmbiguousOutcome(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), true);
  assert.equal(isAmbiguousOutcome(new Error('socket hang up')), true);
});

test('a held reservation keeps its identity, is never auto-released, and only an operator resolves it', () => {
  const { db, meter } = fixture();
  const ctx = { organisation_id: 'org-a' }, opts = { operation: 'video', funding: 'subscriber', idempotencyKey: 'k-held' };
  const h = meter.reserve(ctx, opts);
  assert.equal(meter.settleFailure(h, new Error('socket hang up')), 'held');
  assert.equal(row(db, h.id).n, 1);
  assert.equal(meter.reserve(ctx, opts).duplicate, true, 'the same request is refused as a duplicate');
  db.prepare('UPDATE ai_usage_ledger SET created_at=? WHERE id=?').run('2000-01-01T00:00:00.000Z', h.id);
  assert.equal(meter.reconcile(0), 0, 'automatic reconciliation never releases a held reservation');
  meter.release(h, 'caller error'); assert.equal(row(db, h.id).status, 'reserved', 'a plain release cannot drop a held reservation');
  assert.equal(meter.platformSummary().pending_reconciliation.length, 1);
  assert.equal(meter.resolveHeld(h.id, 'maybe').ok, false);
  assert.equal(meter.resolveHeld(h.id, 'not_delivered', FOUNDER('op')).ok, true);
  assert.equal(row(db, h.id).status, 'released');
  assert.equal(meter.reserve(ctx, opts).duplicate, false, 'after confirmation of non-delivery a retry may dispatch');
  const h2 = meter.reserve(ctx, { ...opts, idempotencyKey: 'k-2' }); meter.hold(h2, { reason: 'x' });
  assert.equal(meter.resolveHeld(h2.id, 'delivered', FOUNDER()).ok, true); assert.deepEqual(row(db, h2.id), { status: 'committed', n: 0, hold_reason: 'x' });
});

test('definite refusals release and refund exactly as before', () => {
  const { db, meter } = fixture();
  const h = meter.reserve({ organisation_id: 'org-a' }, { operation: 'video', funding: 'subscriber', idempotencyKey: 'k-def' });
  assert.equal(meter.settleFailure(h, 400), 'released'); assert.equal(row(db, h.id).status, 'released');
});

test('messaging: an ambiguous delivery is held and the identical request is not re-dispatched; refusals and new requests are', async () => {
  const { db, meter } = fixture(); setAiMeter(meter);
  const realFetch = globalThis.fetch; let sent = 0, mode = 503;
  globalThis.fetch = async () => { sent++; if (mode === 'throw') throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }); return new Response('{}', { status: mode }); };
  try {
    installMessagingMeter({ env: {}, db: null, log: () => {} });
    const send = (body) => globalThis.fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer subscriber-own-key-123' }, body });
    assert.equal((await send('{"to":"a"}')).status, 503); assert.equal(sent, 1);
    const again = await send('{"to":"a"}'); assert.equal(again.status, 409); assert.equal((await again.json()).needs_reconciliation, true); assert.equal(sent, 1, 'no second provider dispatch');
    assert.equal((await send('{"to":"b"}')).status, 503); assert.equal(sent, 2, 'a different message is a different request');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_usage_ledger WHERE needs_reconciliation=1').get().n, 2);
    mode = 400; assert.equal((await send('{"to":"c"}')).status, 400); assert.equal((await send('{"to":"c"}')).status, 400); assert.equal(sent, 4, 'a definite refusal is released and may be retried');
    mode = 'throw'; await assert.rejects(() => send('{"to":"d"}'), /socket hang up/);
    assert.equal((await send('{"to":"d"}').catch((e) => e)).status, 409, 'an ambiguous transport failure is held too'); assert.equal(sent, 5);
  } finally { globalThis.fetch = realFetch; setAiMeter(null); }
});

test('messaging: a settlement failure is held and logged, never swallowed', async () => {
  const { db, meter } = fixture(); const logs = [];
  const failing = { ...meter, commit() { throw new Error('ledger unavailable'); } }; setAiMeter(failing);
  const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 200 });
  try {
    installMessagingMeter({ env: {}, db: null, log: (...a) => logs.push(a.join(' ')) });
    const r = await globalThis.fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer subscriber-own-key-123' }, body: '{"to":"z"}' });
    assert.equal(r.status, 200, 'the delivered message is not turned into a failure');
    assert.ok(logs.some((l) => /settlement failed/.test(l)), logs.join('|'));
    assert.equal(db.prepare("SELECT needs_reconciliation n,hold_reason FROM ai_usage_ledger").get().n, 1);
    assert.match(db.prepare('SELECT hold_reason h FROM ai_usage_ledger').get().h, /ledger unavailable/);
  } finally { globalThis.fetch = realFetch; setAiMeter(null); }
});

test('reconciliation is atomic: a failed settlement rolls back, and repeated or competing attempts settle once', () => {
  const { db, meter } = fixture();
  const ctx = { organisation_id: 'org-a' }, mk = (k) => { const h = meter.reserve(ctx, { operation: 'video', funding: 'subscriber', idempotencyKey: k }); meter.hold(h, { reason: 'x' }); return h; };
  // settlement failure: the held state, the reservation and the duplicate block all survive
  const h = mk('k-atomic');
  db.exec(`CREATE TRIGGER fail_settle BEFORE UPDATE OF status ON ai_usage_ledger WHEN NEW.status IN ('committed','released') BEGIN SELECT RAISE(ABORT,'settlement unavailable'); END`);
  for (const o of ['delivered', 'not_delivered']) { const r = meter.resolveHeld(h.id, o, FOUNDER('op')); assert.equal(r.ok, false); assert.equal(r.status, 500); }
  assert.deepEqual(row(db, h.id), { status: 'reserved', n: 1, hold_reason: 'x' }, 'still held after a failed settlement');
  assert.equal(meter.reserve(ctx, { operation: 'video', funding: 'subscriber', idempotencyKey: 'k-atomic' }).duplicate, true, 'no duplicate dispatch');
  db.exec('DROP TRIGGER fail_settle');
  // an audit failure rolls the settlement back too
  const audited = createAiUsage({ db, rules: {}, requireApprovedRates: true, log: () => { throw new Error('audit unavailable'); } });
  assert.equal(audited.resolveHeld(h.id, 'delivered', FOUNDER('op')).ok, false);
  assert.deepEqual(row(db, h.id), { status: 'reserved', n: 1, hold_reason: 'x' }, 'no settlement without its audit record');
  // repeated and competing attempts: exactly one wins, the other finds nothing to settle
  const logs = []; const m2 = createAiUsage({ db, rules: {}, requireApprovedRates: true, log: (...a) => logs.push(a.join('|')) });
  const first = m2.resolveHeld(h.id, 'delivered', FOUNDER('op1')), second = m2.resolveHeld(h.id, 'not_delivered', FOUNDER('op2')), third = m2.resolveHeld(h.id, 'delivered', FOUNDER('op3'));
  assert.equal(first.ok, true); assert.equal(second.status, 404); assert.equal(third.status, 404);
  assert.equal(row(db, h.id).status, 'committed', 'a later not_delivered cannot release a delivered reservation');
  assert.equal(logs.length, 1, 'one audit record');
  // the same in the other order
  const h2 = mk('k-order'); assert.equal(m2.resolveHeld(h2.id, 'not_delivered', FOUNDER('a')).ok, true); assert.equal(m2.resolveHeld(h2.id, 'delivered', FOUNDER('b')).status, 404);
  assert.equal(row(db, h2.id).status, 'released');
});

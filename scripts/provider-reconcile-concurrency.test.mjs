// CENTRAL-283 Stage 2: disk-backed, WAL, two independent connections (and two real processes) competing to reconcile
// the same held reservation. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { createAiUsage } from '../src/ai-usage.js';
const FOUNDER = (id = 'founder-1') => ({ id, role: 'founder', individual_founder: true });

const SELF = fileURLToPath(import.meta.url);
const open = (file) => { const db = new Database(file); db.pragma('journal_mode = WAL'); db.pragma('busy_timeout = 5000'); return db; };
// The reconciliation audit record is written by the log callback INSIDE the transaction, to the same database.
const meterFor = (db, fail = false) => createAiUsage({ db, rules: {}, requireApprovedRates: true,
  log: (actor, action, detail, ref) => { if (fail) throw new Error('audit unavailable'); db.prepare('INSERT INTO audit_test(actor,action,detail,ref) VALUES (?,?,?,?)').run(actor, action, detail, ref); } });
const prepare = (file) => {
  const db = open(file);
  db.exec(`CREATE TABLE usage_events (id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, full_name TEXT); CREATE TABLE organisations (id TEXT PRIMARY KEY, name TEXT, display_name TEXT);
    CREATE TABLE memberships (organisation_id TEXT, user_id TEXT); INSERT INTO organisations VALUES ('org-a','A',NULL);
    CREATE TABLE audit_test(actor TEXT, action TEXT, detail TEXT, ref TEXT);`);
  const meter = meterFor(db), ctx = { organisation_id: 'org-a' };
  const held = (key) => { const h = meter.reserve(ctx, { operation: 'video', funding: 'subscriber', idempotencyKey: key }); meter.hold(h, { reason: 'ambiguous' }); return h; };
  return { db, meter, ctx, held };
};
const state = (db, id) => db.prepare('SELECT status,needs_reconciliation n FROM ai_usage_ledger WHERE id=?').get(id);
const audits = (db, id) => db.prepare(`SELECT detail FROM audit_test WHERE action='ai_usage.reconciled' AND ref=?`).all(id);

if (process.env.RECONCILE_WORKER) {
  const [file, id, outcome] = JSON.parse(process.env.RECONCILE_WORKER);
  const db = open(file); const meter = meterFor(db);
  while (!fs.existsSync(file + '.go')) await new Promise((r) => setTimeout(r, 2)); // start both together
  process.stdout.write(JSON.stringify(meter.resolveHeld(id, outcome, FOUNDER('worker-' + outcome))));
  process.exit(0);
}

test('two real processes race delivered vs not_delivered: exactly one settles, one audit record, no leakage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reconcile-')), file = path.join(dir, 'ledger.db');
  try {
    const a = prepare(file); const h = a.held('k-race');
    const run = (outcome) => new Promise((res) => { const p = spawn(process.execPath, [SELF], { env: { ...process.env, RECONCILE_WORKER: JSON.stringify([file, h.id, outcome]) } }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.on('close', () => res(JSON.parse(out))); });
    const both = Promise.all([run('delivered'), run('not_delivered')]); await new Promise((r) => setTimeout(r, 400)); fs.writeFileSync(file + '.go', '1');
    const results = await both;
    assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results));
    assert.equal(results.filter((r) => !r.ok).every((r) => r.status === 404), true, 'the loser finds nothing to settle');
    const b = open(file); // a third, independent connection sees only a consistent final state
    const s = state(b, h.id); assert.equal(s.n, 0); assert.ok(['committed', 'released'].includes(s.status));
    assert.equal(audits(b, h.id).length, 1, 'exactly one reconciliation audit record');
    assert.equal(audits(b, h.id)[0].detail, s.status === 'committed' ? 'delivered' : 'not_delivered', 'the audit record matches the settlement');
    assert.equal(b.prepare(`SELECT COUNT(*) n FROM ai_usage_ledger WHERE id=? AND status IN ('committed','released')`).get(h.id).n, 1);
    a.db.close(); b.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a lock held by another connection makes reconciliation fail cleanly: still reserved and held, duplicates blocked, nothing leaks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reconcile-')), file = path.join(dir, 'ledger.db');
  try {
    const a = prepare(file); const h = a.held('k-lock');
    const b = new Database(file); b.pragma('journal_mode = WAL'); b.pragma('busy_timeout = 50'); const mb = meterFor(b);
    a.db.exec('BEGIN IMMEDIATE'); // connection A holds the write lock
    for (const o of ['delivered', 'not_delivered']) { const r = mb.resolveHeld(h.id, o, FOUNDER('b')); assert.equal(r.ok, false); assert.equal(r.status, 500); assert.match(r.error, /nothing was changed/); }
    a.db.exec('COMMIT');
    assert.deepEqual(state(b, h.id), { status: 'reserved', n: 1 }, 'transaction failure preserved the held state');
    assert.equal(audits(b, h.id).length, 0, 'no audit record without a settlement');
    assert.equal(mb.reserve(a.ctx, { operation: 'video', funding: 'subscriber', idempotencyKey: 'k-lock' }).duplicate, true, 'duplicate dispatch stays blocked');
    // an audit failure on one connection leaves nothing visible on the other
    assert.equal(meterFor(b, true).resolveHeld(h.id, 'delivered', FOUNDER('b')).ok, false);
    assert.deepEqual(state(a.db, h.id), { status: 'reserved', n: 1 });
    assert.equal(audits(a.db, h.id).length, 0);
    // then one clean reconciliation succeeds, a repeat from the other connection does not
    assert.equal(mb.resolveHeld(h.id, 'not_delivered', FOUNDER('b')).ok, true);
    assert.equal(a.meter.resolveHeld(h.id, 'delivered', FOUNDER('a')).status, 404);
    assert.deepEqual(state(a.db, h.id), { status: 'released', n: 0 }); assert.equal(audits(a.db, h.id).length, 1);
    a.db.close(); b.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

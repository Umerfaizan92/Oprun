// Claude independent design review experiments for C2 (durable commercial correction) and C3 (financial
// reconciliation). Checkpoint 070. The test needs no runtime change. It builds a disposable copy of the real
// application schema at version 5. On that copy it applies the CP069 proposed DDL as published, then the
// corrected DDL recommended in docs/programme/CLAUDE-PRG05C-C02-V5-REACCEPTANCE.md. Each experiment shows a
// defect in the proposal and the corrected behaviour. All data is synthetic and local.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const open = (f) => { const db = new Database(f); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON'); return db; };
const refuses = (db, sql, args = [], re = /constraint|correction|reconciliation|immutable|allocation|FOREIGN KEY|CHECK|UNIQUE/i) =>
  assert.throws(() => db.prepare(sql).run(...args), re, sql);

// ---------------------------------------------------------------- C2 DDL
// Proposal (CP069), with the stated tenant-qualified order references. Freeze guards were described but not given.
const C2_PROPOSED = `
CREATE TABLE c02_order_corrections (organisation_id TEXT NOT NULL, original_order_id TEXT NOT NULL, replacement_order_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500), recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,original_order_id), UNIQUE(organisation_id,replacement_order_id), CHECK(original_order_id<>replacement_order_id),
  FOREIGN KEY(organisation_id,original_order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,replacement_order_id) REFERENCES c02_orders(organisation_id,id)) STRICT;
CREATE TABLE c02_order_correction_lines (organisation_id TEXT NOT NULL, original_order_id TEXT NOT NULL, original_line_id TEXT NOT NULL,
  replacement_line_id TEXT NOT NULL, corrected_atoms INTEGER NOT NULL CHECK(corrected_atoms>0),
  PRIMARY KEY(organisation_id,original_order_id,original_line_id), UNIQUE(organisation_id,replacement_line_id),
  FOREIGN KEY(organisation_id,original_order_id) REFERENCES c02_order_corrections(organisation_id,original_order_id),
  FOREIGN KEY(organisation_id,original_line_id) REFERENCES c02_lines(organisation_id,id),
  FOREIGN KEY(organisation_id,replacement_line_id) REFERENCES c02_lines(organisation_id,id)) STRICT;`;

export const C2_CORRECTED = `
CREATE TABLE c02_order_corrections (
  organisation_id TEXT NOT NULL,
  original_order_id TEXT NOT NULL,
  replacement_order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  original_revision INTEGER NOT NULL CHECK(original_revision>0),
  replacement_revision INTEGER NOT NULL CHECK(replacement_revision>0),
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  command_key TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY(organisation_id,original_order_id),
  UNIQUE(organisation_id,replacement_order_id),
  UNIQUE(organisation_id,original_order_id,replacement_order_id),
  CHECK(original_order_id<>replacement_order_id),
  FOREIGN KEY(organisation_id,original_order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,replacement_order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,customer_id) REFERENCES tenant_customers(organisation_id,id)
) STRICT;
CREATE TABLE c02_order_correction_lines (
  organisation_id TEXT NOT NULL,
  original_order_id TEXT NOT NULL,
  replacement_order_id TEXT NOT NULL,
  original_line_id TEXT NOT NULL,
  replacement_line_id TEXT NOT NULL,
  corrected_atoms INTEGER NOT NULL CHECK(corrected_atoms BETWEEN 1 AND 10000000000000),
  PRIMARY KEY(organisation_id,original_order_id,original_line_id),
  UNIQUE(organisation_id,replacement_line_id),
  FOREIGN KEY(organisation_id,original_order_id,replacement_order_id)
    REFERENCES c02_order_corrections(organisation_id,original_order_id,replacement_order_id),
  FOREIGN KEY(organisation_id,original_line_id,original_order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,replacement_line_id,replacement_order_id) REFERENCES c02_lines(organisation_id,id,order_id)
) STRICT;
CREATE TRIGGER c02_order_correction_insert BEFORE INSERT ON c02_order_corrections
WHEN EXISTS (SELECT 1 FROM c02_order_corrections c WHERE c.organisation_id=NEW.organisation_id
    AND (c.original_order_id=NEW.original_order_id OR c.replacement_order_id=NEW.replacement_order_id))
  OR NOT EXISTS (SELECT 1 FROM c02_orders o JOIN c02_orders r ON r.organisation_id=o.organisation_id
    WHERE o.organisation_id=NEW.organisation_id AND o.id=NEW.original_order_id AND r.id=NEW.replacement_order_id
      AND o.customer_id=NEW.customer_id AND r.customer_id=NEW.customer_id AND o.quote_id<>r.quote_id
      AND o.revision=NEW.original_revision AND r.revision=NEW.replacement_revision
      AND o.state IN ('cancelled','partially_fulfilled_remainder_cancelled') AND r.state IN ('confirmed','reserved')
      AND o.confirmed_at IS NOT NULL AND r.confirmed_at>o.confirmed_at)
  OR EXISTS (SELECT 1 FROM c02_reservations h JOIN c02_lines l ON l.organisation_id=h.organisation_id AND l.id=h.line_id
    WHERE h.organisation_id=NEW.organisation_id AND l.order_id=NEW.original_order_id AND h.held_atoms<>0)
  OR EXISTS (SELECT 1 FROM c02_invoice_links i WHERE i.organisation_id=NEW.organisation_id AND i.order_id=NEW.replacement_order_id)
  OR EXISTS (WITH RECURSIVE up(id) AS (SELECT NEW.original_order_id UNION
      SELECT c.original_order_id FROM c02_order_corrections c JOIN up ON c.replacement_order_id=up.id WHERE c.organisation_id=NEW.organisation_id)
    SELECT 1 FROM up WHERE id=NEW.replacement_order_id)
BEGIN SELECT RAISE(ABORT,'C02 order correction requires review'); END;
CREATE TRIGGER c02_order_correction_update BEFORE UPDATE ON c02_order_corrections BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_delete BEFORE DELETE ON c02_order_corrections BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_line_insert BEFORE INSERT ON c02_order_correction_lines
WHEN EXISTS (SELECT 1 FROM c02_order_correction_lines x WHERE x.organisation_id=NEW.organisation_id
    AND ((x.original_order_id=NEW.original_order_id AND x.original_line_id=NEW.original_line_id) OR x.replacement_line_id=NEW.replacement_line_id))
  OR NOT EXISTS (SELECT 1 FROM c02_lines o JOIN c02_lines r ON r.organisation_id=o.organisation_id
    WHERE o.organisation_id=NEW.organisation_id AND o.id=NEW.original_line_id AND r.id=NEW.replacement_line_id
      AND o.frozen_at IS NOT NULL AND r.frozen_at IS NOT NULL AND o.kind=r.kind AND o.unit=r.unit
      AND o.stock_item_id IS r.stock_item_id AND o.currency=r.currency
      AND NEW.corrected_atoms<=o.cancelled_atoms AND NEW.corrected_atoms<=r.qty_atoms-r.cancelled_atoms)
BEGIN SELECT RAISE(ABORT,'C02 order correction line requires review'); END;
CREATE TRIGGER c02_order_correction_line_update BEFORE UPDATE ON c02_order_correction_lines BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;
CREATE TRIGGER c02_order_correction_line_delete BEFORE DELETE ON c02_order_correction_lines BEGIN SELECT RAISE(ABORT,'C02 order correction is immutable'); END;`;

// ---------------------------------------------------------------- C3 DDL
const C3_PROPOSED = `
CREATE UNIQUE INDEX c02_fin_payment_tenant_key ON job_payments(organisation_id,id);
CREATE TABLE c02_reconciliations (organisation_id TEXT NOT NULL, id TEXT NOT NULL, order_id TEXT NOT NULL,
  expected_order_revision INTEGER NOT NULL CHECK(expected_order_revision>0), resolved_invoice_id TEXT NOT NULL, recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL, reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500), evidence_hash TEXT NOT NULL CHECK(length(evidence_hash)=64),
  PRIMARY KEY(organisation_id,id), UNIQUE(organisation_id,resolved_invoice_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,resolved_invoice_id) REFERENCES tenant_documents(organisation_id,id)) STRICT;
CREATE TABLE c02_reconciliation_allocations (organisation_id TEXT NOT NULL, reconciliation_id TEXT NOT NULL, ordinal INTEGER NOT NULL CHECK(ordinal>0),
  source_line_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('previous_billing','deposit','fixed_discount')), prior_invoice_id TEXT,
  prior_invoice_line_id TEXT, prior_payment_id TEXT, evidence_key TEXT NOT NULL, allocated_atoms INTEGER NOT NULL CHECK(allocated_atoms>=0),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), discount_minor INTEGER NOT NULL CHECK(discount_minor>=0),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'), ruleset_id TEXT NOT NULL, effective_date TEXT NOT NULL,
  PRIMARY KEY(organisation_id,reconciliation_id,ordinal), UNIQUE(organisation_id,evidence_key),
  FOREIGN KEY(organisation_id,reconciliation_id) REFERENCES c02_reconciliations(organisation_id,id),
  FOREIGN KEY(organisation_id,source_line_id) REFERENCES c02_lines(organisation_id,id),
  FOREIGN KEY(organisation_id,prior_invoice_id) REFERENCES tenant_documents(organisation_id,id),
  FOREIGN KEY(organisation_id,prior_invoice_id,prior_invoice_line_id) REFERENCES fin_lines(organisation_id,document_id,id),
  FOREIGN KEY(organisation_id,prior_payment_id) REFERENCES job_payments(organisation_id,id),
  CHECK((kind='previous_billing' AND prior_invoice_id IS NOT NULL AND prior_invoice_line_id IS NOT NULL AND allocated_atoms>0)
     OR (kind='deposit' AND prior_invoice_id IS NOT NULL AND prior_payment_id IS NOT NULL AND allocated_atoms=0 AND amount_minor>0)
     OR (kind='fixed_discount' AND prior_invoice_id IS NULL AND prior_invoice_line_id IS NULL AND prior_payment_id IS NULL AND discount_minor>0))) STRICT;`;

// Corrected bounded contract for the two category B operations only: previous billing of exact quantities and an
// approved fixed-discount allocation. Deposits, payments and credits are not representable (categories C and D).
export const C3_CORRECTED = `
CREATE TABLE c02_reconciliations (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  expected_order_revision INTEGER NOT NULL CHECK(expected_order_revision>0),
  resolved_invoice_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  ruleset_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  evidence_hash TEXT NOT NULL CHECK(length(evidence_hash)=64 AND evidence_hash NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,resolved_invoice_id),
  UNIQUE(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,resolved_invoice_id,order_id) REFERENCES c02_invoice_links(organisation_id,invoice_id,order_id)
) STRICT;
CREATE TABLE c02_reconciliation_allocations (
  organisation_id TEXT NOT NULL,
  reconciliation_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 100),
  source_line_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('previous_billing','fixed_discount')),
  prior_invoice_id TEXT,
  prior_invoice_line_id TEXT,
  allocated_atoms INTEGER,
  discount_minor INTEGER,
  PRIMARY KEY(organisation_id,reconciliation_id,ordinal),
  FOREIGN KEY(organisation_id,reconciliation_id,order_id) REFERENCES c02_reconciliations(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,source_line_id,order_id) REFERENCES c02_lines(organisation_id,id,order_id),
  FOREIGN KEY(organisation_id,prior_invoice_id,prior_invoice_line_id) REFERENCES fin_lines(organisation_id,document_id,id),
  CHECK((kind='previous_billing' AND prior_invoice_id IS NOT NULL AND prior_invoice_line_id IS NOT NULL
        AND allocated_atoms BETWEEN 1 AND 10000000000000 AND discount_minor IS NULL)
     OR (kind='fixed_discount' AND prior_invoice_id IS NULL AND prior_invoice_line_id IS NULL
        AND allocated_atoms IS NULL AND discount_minor BETWEEN 1 AND 9007199254740991))
) STRICT;
CREATE UNIQUE INDEX c02_reconciliation_billing_identity ON c02_reconciliation_allocations
  (organisation_id,reconciliation_id,source_line_id,prior_invoice_id,prior_invoice_line_id) WHERE kind='previous_billing';
CREATE UNIQUE INDEX c02_reconciliation_discount_identity ON c02_reconciliation_allocations
  (organisation_id,reconciliation_id,source_line_id) WHERE kind='fixed_discount';
CREATE TRIGGER c02_reconciliation_allocation_insert BEFORE INSERT ON c02_reconciliation_allocations
WHEN EXISTS (SELECT 1 FROM c02_reconciliation_allocations x WHERE x.organisation_id=NEW.organisation_id
    AND x.reconciliation_id=NEW.reconciliation_id AND x.ordinal=NEW.ordinal)
  OR (NEW.kind='previous_billing' AND NOT EXISTS (
    SELECT 1 FROM tenant_documents d JOIN c02_orders o ON o.organisation_id=d.organisation_id AND o.id=NEW.order_id
    WHERE d.organisation_id=NEW.organisation_id AND d.id=NEW.prior_invoice_id AND d.kind='invoice'
      AND d.status IN ('issued','part_paid','paid','overdue') AND d.customer_id=o.customer_id))
  OR (NEW.kind='previous_billing' AND (SELECT COALESCE(SUM(a.allocated_atoms),0) FROM c02_reconciliation_allocations a
      JOIN c02_reconciliations r ON r.organisation_id=a.organisation_id AND r.id=a.reconciliation_id
      JOIN c02_invoice_links k ON k.organisation_id=r.organisation_id AND k.invoice_id=r.resolved_invoice_id AND k.state='linked'
      WHERE a.organisation_id=NEW.organisation_id AND a.kind='previous_billing' AND a.prior_invoice_line_id=NEW.prior_invoice_line_id)
    + NEW.allocated_atoms > (SELECT CAST(round(f.quantity*1000000) AS INTEGER) FROM fin_lines f
      WHERE f.organisation_id=NEW.organisation_id AND f.document_id=NEW.prior_invoice_id AND f.id=NEW.prior_invoice_line_id))
  OR (NEW.kind='fixed_discount' AND NEW.discount_minor > (SELECT l.discount_cents FROM c02_lines l
      WHERE l.organisation_id=NEW.organisation_id AND l.id=NEW.source_line_id) - (SELECT COALESCE(SUM(a.discount_minor),0)
      FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.organisation_id=a.organisation_id AND r.id=a.reconciliation_id
      JOIN c02_invoice_links k ON k.organisation_id=r.organisation_id AND k.invoice_id=r.resolved_invoice_id AND k.state='linked'
      WHERE a.organisation_id=NEW.organisation_id AND a.kind='fixed_discount' AND a.source_line_id=NEW.source_line_id))
BEGIN SELECT RAISE(ABORT,'C02 reconciliation allocation requires review'); END;
CREATE TRIGGER c02_reconciliation_insert BEFORE INSERT ON c02_reconciliations
WHEN EXISTS (SELECT 1 FROM c02_reconciliations x WHERE x.organisation_id=NEW.organisation_id AND (x.id=NEW.id OR x.resolved_invoice_id=NEW.resolved_invoice_id))
BEGIN SELECT RAISE(ABORT,'C02 reconciliation requires review'); END;
CREATE TRIGGER c02_reconciliation_update BEFORE UPDATE ON c02_reconciliations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_delete BEFORE DELETE ON c02_reconciliations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_allocation_update BEFORE UPDATE ON c02_reconciliation_allocations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;
CREATE TRIGGER c02_reconciliation_allocation_delete BEFORE DELETE ON c02_reconciliation_allocations BEGIN SELECT RAISE(ABORT,'C02 reconciliation is immutable'); END;`;

async function fixture(t) {
  const s = await startServer();
  const O = await seedOwner(s, { email: 'c70-design@c70.example.test' });
  const P = await seedOwner(s, { email: 'c70-design-foreign@c70.example.test' });
  const db0 = open(s.dbPath); assert.equal(installC02Schema(db0), 5); db0.pragma('wal_checkpoint(TRUNCATE)'); db0.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c70-design-'));
  const base = path.join(dir, 'base.sqlite'); fs.copyFileSync(s.dbPath, base);
  await s.stop();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { O, P, copy(name) { const f = path.join(dir, name + '.sqlite'); fs.copyFileSync(base, f); return open(f); } };
}

// Synthetic commercial records on the disposable copy. Database fixtures, not application flows.
function seed(db, org, uid) {
  const now = '2026-11-01T00:00:00.000Z', later = '2026-11-02T00:00:00.000Z';
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES(?,?, 'Synthetic customer',?,?)").run('cust-' + org, org, now, now);
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES(?,?, 'Other customer',?,?)").run('other-' + org, org, now, now);
  db.prepare("INSERT INTO stock_items(id,organisation_id,name,unit,cost_cents,active,created_at,updated_at) VALUES(?,?,'Fittings','kg',101,1,?,?)").run('item-' + org, org, now, now);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'kg',100000,?,?)").run(org, 'item-' + org, uid, now);
  const order = (id, customer, state, confirmed, lines) => {
    db.prepare("INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at) VALUES(?,?,'quote',?,'Quote','accepted',?,?,?)").run('q-' + id, org, customer, uid, now, now);
    db.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,?,?,?,'draft',?,?)").run(org, id, 'q-' + id, customer, now, now);
    for (const [i, [lid, kind, qty, cancelled, discount]] of lines.entries()) {
      db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,approved_revision,activity_id,pack_id,activity_model,frozen_at,cancelled_atoms)
        VALUES (?,?,?,?,?,?,'Line',?,?,1000,?,1000,100,1100,'AUD','GST','AU-2026.10',0,1,NULL,NULL,NULL,NULL,?,?)`).run(org, lid, id, i, kind, kind === 'product' ? 'item-' + org : null, qty, kind === 'product' ? 'kg' : 'each', discount ?? 0, now, cancelled ?? 0);
    }
    db.prepare('UPDATE c02_orders SET state=?,confirmed_at=?,accepted_quote_revision=1 WHERE organisation_id=? AND id=?').run(state, confirmed, org, id);
  };
  return { order, now, later };
}

test('C2 design review: the proposed correction DDL permits cycles, cross-order line ownership, cross-customer and same-quote replacement, over-correction and mutation; the corrected DDL refuses each, freezes the link, and linking writes no reservation, stock, invoice or payment row', { timeout: 120000 }, async (t) => {
  const F = await fixture(t);
  const org = F.O.org;
  for (const variant of ['proposed', 'corrected']) {
    const db = F.copy('c2-' + variant);
    const s = seed(db, org, F.O.uid);
    s.order('A', 'cust-' + org, 'cancelled', s.now, [['A1', 'product', 2000000, 2000000]]);
    s.order('B', 'cust-' + org, 'confirmed', s.later, [['B1', 'product', 1000000, 0], ['B2', 'service', 1000000, 0]]);
    s.order('C', 'cust-' + org, 'confirmed', '2026-11-03T00:00:00.000Z', [['C1', 'product', 1000000, 0]]);
    s.order('X', 'other-' + org, 'confirmed', s.later, [['X1', 'product', 1000000, 0]]);
    db.exec(variant === 'proposed' ? C2_PROPOSED : C2_CORRECTED);
    const before = JSON.stringify(['c02_reservations', 'stock_moves', 'c02_fulfilments', 'c02_invoice_links', 'job_payments', 'tenant_documents'].map((x) => db.prepare(`SELECT COUNT(*) FROM ${x}`).pluck().get()));
    if (variant === 'proposed') {
      const link = db.prepare("INSERT INTO c02_order_corrections VALUES (?,?,?,'Reason','u','now')");
      const line = db.prepare('INSERT INTO c02_order_correction_lines VALUES (?,?,?,?,?)');
      link.run(org, 'A', 'B');
      line.run(org, 'A', 'A1', 'C1', 9000000);          // replacement line from another order, quantity above both lines
      link.run(org, 'B', 'A');                          // cycle A -> B -> A
      link.run(org, 'C', 'X');                          // replacement for another customer
      db.prepare("UPDATE c02_order_corrections SET reason='rewritten' WHERE original_order_id='A'").run();
      db.prepare("DELETE FROM c02_order_correction_lines").run();
      assert.equal(db.prepare('SELECT COUNT(*) FROM c02_order_corrections').pluck().get(), 3, 'proposal accepted the cycle, the cross-customer link and the mutation');
    } else {
      const link = (o, r, ro = 1, rr = 1, customer = 'cust-' + org) => db.prepare("INSERT INTO c02_order_corrections VALUES (?,?,?,?,?,?,'Reason','k','u','now')").run(org, o, r, customer, ro, rr);
      const line = (o, r, ol, rl, atoms) => db.prepare('INSERT INTO c02_order_correction_lines VALUES (?,?,?,?,?,?)').run(org, o, r, ol, rl, atoms);
      assert.throws(() => link('A', 'X', 1, 1, 'other-' + org), /requires review/, 'cross-customer replacement');
      assert.throws(() => link('A', 'B', 2, 1), /requires review/, 'stale original revision');
      assert.throws(() => link('B', 'C'), /requires review/, 'original must be finished and cancelled');
      db.prepare("INSERT INTO c02_reservations VALUES (?,?,?,1000000,'now')").run(org, 'A1', 'item-' + org);
      assert.throws(() => link('A', 'B'), /requires review/, 'original with a remaining hold');
      db.prepare("DELETE FROM c02_reservations WHERE line_id='A1'").run();
      link('A', 'B');
      assert.throws(() => link('A', 'C'), /requires review|UNIQUE/, 'one direct replacement per original');
      assert.throws(() => line('A', 'B', 'A1', 'C1', 1000000), /FOREIGN KEY/, 'replacement line must belong to the replacement order');
      assert.throws(() => line('A', 'B', 'A1', 'B2', 1000000), /requires review/, 'kind and unit must match');
      assert.throws(() => line('A', 'B', 'A1', 'B1', 1500000), /requires review/, 'not above the replacement line');
      line('A', 'B', 'A1', 'B1', 1000000);
      assert.throws(() => line('A', 'B', 'A1', 'B1', 1000000), /requires review|UNIQUE|PRIMARY/, 'no repeated mapping');
      // Cycle prevention: with B finished, B -> A is refused (A is finished, older, and an ancestor of B).
      db.prepare("UPDATE c02_orders SET state='cancelled' WHERE id='B'").run();
      assert.throws(() => link('B', 'A'), /requires review/, 'cycle refused');
      // A chain is allowed: B -> C, where C is a later confirmed order.
      db.prepare("UPDATE c02_lines SET cancelled_atoms=qty_atoms WHERE order_id='B'").run();
      link('B', 'C');
      for (const sql of ["UPDATE c02_order_corrections SET reason='x'", 'DELETE FROM c02_order_corrections', 'DELETE FROM c02_order_correction_lines',
        "UPDATE c02_order_correction_lines SET corrected_atoms=1", "INSERT OR REPLACE INTO c02_order_correction_lines SELECT * FROM c02_order_correction_lines"]) {
        refuses(db, sql);
      }
      db.pragma('foreign_keys = OFF'); db.pragma('recursive_triggers = OFF');
      refuses(db, "INSERT OR REPLACE INTO c02_order_correction_lines SELECT * FROM c02_order_correction_lines");
      refuses(db, 'DELETE FROM c02_order_corrections');
      db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
    }
    const after = JSON.stringify(['c02_reservations', 'stock_moves', 'c02_fulfilments', 'c02_invoice_links', 'job_payments', 'tenant_documents'].map((x) => db.prepare(`SELECT COUNT(*) FROM ${x}`).pluck().get()));
    assert.equal(after, before, 'linking orders writes no reservation, stock, fulfilment, invoice, payment or document');
    db.close();
  }
});

test('C3 design review: on the actual Finance schema the proposed allocation DDL accepts duplicate economic allocation under a different evidence key, contradictory kind fields, quotes or drafts as prior invoices, payments from another job, lower-case Finance currencies, over-allocation and mutation; payments carry no invoice reference; the corrected bounded contract refuses each', { timeout: 120000 }, async (t) => {
  const F = await fixture(t);
  const org = F.O.org, uid = F.O.uid;
  // The actual Finance schema: payments belong to a work order, not to an invoice; currency defaults to lower case.
  { const db = F.copy('schema');
    const cols = db.prepare("SELECT name FROM pragma_table_info('job_payments')").pluck().all();
    assert.ok(cols.includes('work_order_id') && !cols.some((c) => /document|invoice/.test(c)), 'job_payments has no invoice or document reference');
    assert.match(db.prepare("SELECT sql FROM sqlite_schema WHERE name='job_payments'").pluck().get(), /currency TEXT NOT NULL DEFAULT 'aud'/);
    assert.equal(db.prepare("SELECT type FROM pragma_table_info('fin_lines') WHERE name='quantity'").pluck().get(), 'REAL', 'prior invoice quantities are REAL, not atoms');
    db.close(); }
  for (const variant of ['proposed', 'corrected']) {
    const db = F.copy('c3-' + variant);
    const s = seed(db, org, uid);
    s.order('O', 'cust-' + org, 'fulfilled', s.now, [['L1', 'product', 2000000, 0, 100]]);
    const job = (id) => db.prepare("INSERT INTO work_orders(id,organisation_id,title,customer_id,required_workers,status,start_at,created_at,updated_at) VALUES(?,?,'Job',?,0,'completed','2026-11-01T00:00:00.000Z','now','now')").run(id, org, 'cust-' + org);
    job('J1'); job('J2');
    const docIns = db.prepare("INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at,work_order_id) VALUES(?,?,?,?,'Doc',?,?,'now','now',?)");
    docIns.run('INV1', org, 'invoice', 'cust-' + org, 'issued', uid, 'J1');
    docIns.run('DRAFT', org, 'invoice', 'cust-' + org, 'draft', uid, 'J1');
    docIns.run('QUOTE', org, 'quote', 'cust-' + org, 'accepted', uid, null);
    docIns.run('RES', org, 'invoice', 'cust-' + org, 'draft', uid, 'J1');
    const fl = db.prepare("INSERT INTO fin_lines(id,organisation_id,document_id,position,description,quantity,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,tax_code) VALUES(?,?,?,0,'Line',?,1000,0,1000,100,1100,'GST')");
    fl.run('INV1-L', org, 'INV1', 1); fl.run('DRAFT-L', org, 'DRAFT', 1); fl.run('QUOTE-L', org, 'QUOTE', 1);
    db.prepare("INSERT INTO job_payments(id,organisation_id,work_order_id,provider,status,amount_cents,created_at,updated_at) VALUES('PAY2',?,'J2','manual','paid',500,'now','now')").run(org);
    db.prepare("INSERT INTO c02_invoice_links VALUES (?,?,'RES','linked',1,'now')").run(org, 'O');
    db.exec(variant === 'proposed' ? C3_PROPOSED : C3_CORRECTED);
    const hash = 'a'.repeat(64);
    if (variant === 'proposed') {
      db.prepare("INSERT INTO c02_reconciliations VALUES (?,'R1','O',1,'RES','u','now','Reason',?)").run(org, hash);
      const a = db.prepare('INSERT INTO c02_reconciliation_allocations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
      a.run(org, 'R1', 1, 'L1', 'previous_billing', 'INV1', 'INV1-L', null, 'key-1', 1000000, 1000, 0, 'AUD', 'AU-2026.10', '2026-11-01');
      a.run(org, 'R1', 2, 'L1', 'previous_billing', 'INV1', 'INV1-L', null, 'key-2', 1000000, 1000, 0, 'AUD', 'AU-2026.10', '2026-11-01'); // same evidence, new key
      a.run(org, 'R1', 3, 'L1', 'previous_billing', 'INV1', 'INV1-L', 'PAY2', 'key-3', 5000000, 1000, 77, 'AUD', 'AU-2026.10', '2026-11-01'); // over-allocation, contradictory payment and discount
      a.run(org, 'R1', 4, 'L1', 'previous_billing', 'QUOTE', 'QUOTE-L', null, 'key-4', 1000000, 1000, 0, 'AUD', 'AU-2026.10', '2026-11-01'); // a quote as prior invoice
      a.run(org, 'R1', 5, 'L1', 'deposit', 'DRAFT', 'DRAFT-L', 'PAY2', 'key-5', 0, 500, 9, 'AUD', 'AU-2026.10', '2026-11-01'); // draft deposit, another job's payment
      a.run(org, 'R1', 6, 'L1', 'fixed_discount', null, null, null, 'key-6', 2000000, 999, 100000, 'AUD', 'AU-2026.10', '2026-11-01'); // discount above the line and with quantity
      db.prepare("UPDATE c02_reconciliation_allocations SET amount_minor=1 WHERE ordinal=1").run();
      db.prepare('DELETE FROM c02_reconciliation_allocations WHERE ordinal=6').run();
      assert.equal(db.prepare('SELECT COUNT(*) FROM c02_reconciliation_allocations').pluck().get(), 5, 'proposal accepted every contradictory allocation and the mutation');
      assert.throws(() => a.run(org, 'R1', 7, 'L1', 'previous_billing', 'INV1', 'INV1-L', null, 'key-7', 1, 1, 0, 'aud', 'AU-2026.10', '2026-11-01'), /CHECK/, 'Finance lower-case currency is refused by the proposal');
    } else {
      db.prepare("INSERT INTO c02_reconciliations VALUES (?,'R1','O',1,'RES','AUD','AU-2026.10','k','u','now','Reason',?)").run(org, hash);
      refuses(db, "INSERT INTO c02_reconciliations VALUES (?,'R2','O',1,'INV1','AUD','AU-2026.10','k','u','now','Reason',?)", [org, hash], /FOREIGN KEY/); // resolved invoice must be the C02-linked draft
      const a = (ordinal, kind, inv, line, atoms, discount) => db.prepare('INSERT INTO c02_reconciliation_allocations VALUES (?,?,?,?,?,?,?,?,?,?)').run(org, 'R1', 'O', ordinal, 'L1', kind, inv, line, atoms, discount);
      a(1, 'previous_billing', 'INV1', 'INV1-L', 600000, null);
      assert.throws(() => a(2, 'previous_billing', 'INV1', 'INV1-L', 100000, null), /UNIQUE/, 'same economic evidence cannot be allocated twice in one reconciliation');
      assert.throws(() => a(3, 'previous_billing', 'QUOTE', 'QUOTE-L', 100000, null), /requires review/, 'a quote is not a prior invoice');
      assert.throws(() => a(3, 'previous_billing', 'DRAFT', 'DRAFT-L', 100000, null), /requires review/, 'a draft is not a prior invoice');
      assert.throws(() => a(3, 'previous_billing', 'INV1', 'INV1-L', 100000, 5), /CHECK/, 'contradictory fields');
      assert.throws(() => a(3, 'fixed_discount', null, null, null, 101), /requires review/, 'discount above the line discount');
      assert.throws(() => a(3, 'deposit', 'INV1', null, null, 50), /CHECK/, 'deposits are not representable');
      a(3, 'fixed_discount', null, null, null, 60);
      assert.throws(() => a(4, 'fixed_discount', null, null, null, 40), /UNIQUE/, 'one discount allocation per line per reconciliation');
      // Cumulative cap across reconciliations: a second linked resolution can use only the remaining 0.4 of INV1-L.
      docIns.run('RES2', org, 'invoice', 'cust-' + org, 'draft', uid, 'J1');
      s.order('O2', 'cust-' + org, 'fulfilled', s.now, [['L2', 'product', 2000000, 0, 0]]);
      db.prepare("INSERT INTO c02_invoice_links VALUES (?,?,'RES2','linked',1,'now')").run(org, 'O2');
      db.prepare("INSERT INTO c02_reconciliations VALUES (?,'R2','O2',1,'RES2','AUD','AU-2026.10','k2','u','now','Reason',?)").run(org, hash);
      const b = (atoms) => db.prepare("INSERT INTO c02_reconciliation_allocations VALUES (?,'R2','O2',1,'L2','previous_billing','INV1','INV1-L',?,NULL)").run(org, atoms);
      assert.throws(() => b(500000), /requires review/, 'cumulative cap across reconciliations');
      b(400000);
      for (const sql of ['UPDATE c02_reconciliation_allocations SET allocated_atoms=1', 'DELETE FROM c02_reconciliation_allocations',
        "UPDATE c02_reconciliations SET reason='x'", 'DELETE FROM c02_reconciliations',
        'INSERT OR REPLACE INTO c02_reconciliation_allocations SELECT * FROM c02_reconciliation_allocations']) refuses(db, sql);
      db.pragma('foreign_keys = OFF'); db.pragma('recursive_triggers = OFF');
      refuses(db, 'INSERT OR REPLACE INTO c02_reconciliation_allocations SELECT * FROM c02_reconciliation_allocations');
      refuses(db, 'INSERT OR REPLACE INTO c02_reconciliations SELECT * FROM c02_reconciliations');
      db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
      // Abandoning a linked draft (link state 'cancelled') returns its allocations to availability.
      db.prepare("UPDATE c02_invoice_links SET state='cancelled' WHERE invoice_id='RES2'").run();
      docIns.run('RES3', org, 'invoice', 'cust-' + org, 'draft', uid, 'J1');
      s.order('O3', 'cust-' + org, 'fulfilled', s.now, [['L3', 'product', 2000000, 0, 0]]);
      db.prepare("INSERT INTO c02_invoice_links VALUES (?,?,'RES3','linked',1,'now')").run(org, 'O3');
      db.prepare("INSERT INTO c02_reconciliations VALUES (?,'R3','O3',1,'RES3','AUD','AU-2026.10','k3','u','now','Reason',?)").run(org, hash);
      db.prepare("INSERT INTO c02_reconciliation_allocations VALUES (?,'R3','O3',1,'L3','previous_billing','INV1','INV1-L',400000,NULL)").run(org);
    }
    db.close();
  }
});

import { resolveC02ServiceLink } from './c02-service-link.js';
import { randomUUID } from 'node:crypto';
import { C02BusinessConflict } from './c02-commands.js';
import { atomsToLegacyQuantity, legacyQuantityToAtoms, parseQuantityAtoms, sumQuantityAtoms } from './c02-quantity.js';

const refuse = code => { throw new C02BusinessConflict(code); };

function quantities(db, organisationId, item) {
  const moves = db.prepare('SELECT qty FROM stock_moves WHERE organisation_id=? AND item_id=? ORDER BY rowid').pluck().all(organisationId, item.id);
  const holds = db.prepare('SELECT held_atoms FROM c02_reservations WHERE organisation_id=? AND item_id=?').pluck().safeIntegers().all(organisationId, item.id);
  try {
    return {
      onHand: sumQuantityAtoms(moves.map(qty => legacyQuantityToAtoms(qty, BigInt(item.quantum_atoms)))),
      held: sumQuantityAtoms(holds),
    };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return refuse('C02_STOCK_PRECISION_REVIEW');
  }
}

function stockItem(db, organisationId, id) {
  const row = db.prepare(`SELECT s.id,s.unit,s.cost_cents,p.quantum_atoms,p.unit enrolled_unit
    FROM stock_items s JOIN c02_stock_profiles p ON p.organisation_id=s.organisation_id AND p.item_id=s.id
    WHERE s.organisation_id=? AND s.id=? AND s.active=1`).get(organisationId, id);
  if (!row || row.unit !== row.enrolled_unit) refuse('C02_STOCK_NOT_ENROLLED');
  return row;
}

export function c02OrderProgress(db, org, order) {
  const rows = db.prepare(`SELECT l.qty_atoms,l.cancelled_atoms,l.kind,COALESCE(r.held_atoms,0) held,
    COALESCE((SELECT SUM(f.qty_atoms) FROM c02_fulfilments f WHERE f.organisation_id=l.organisation_id AND f.line_id=l.id),0) done
    FROM c02_lines l LEFT JOIN c02_reservations r ON r.organisation_id=l.organisation_id AND r.line_id=l.id
    WHERE l.organisation_id=? AND l.order_id=?`).safeIntegers().all(org, order);
  const complete = rows.every(row => row.done + row.cancelled_atoms === row.qty_atoms);
  const delivered = rows.some(row => row.done > 0n);
  if (complete) {
    if (!delivered) return 'cancelled';
    return rows.some(row => row.cancelled_atoms > 0n) ? 'partially_fulfilled_remainder_cancelled' : 'fulfilled';
  }
  if (delivered) return 'partially_fulfilled';
  const product = rows.filter(row => row.kind === 'product');
  if (product.some(row => row.held > 0n) && product.every(row => row.held + row.cancelled_atoms === row.qty_atoms)) return 'reserved';
  return 'confirmed';
}

// Internal mutation for executeC02Command's guarded immediate transaction.
// The transport adapter must separately validate visibility and grants.
export function mutateC02ProductLine(db, context, kind, { lineId, expectedRevision, quantity }) {
  if (!db.inTransaction || !['hold', 'release', 'fulfil_product', 'cancel'].includes(kind)) {
    throw new Error('C02 product mutation requires a guarded command transaction');
  }
  const { organisationId: org, actorId, commandKey } = context;
  const line = db.prepare(`SELECT l.*,o.state,o.revision,o.billing_job_id,o.billing_anchor_kind,COALESCE(r.held_atoms,0) held,
      COALESCE((SELECT SUM(f.qty_atoms) FROM c02_fulfilments f WHERE f.organisation_id=l.organisation_id AND f.line_id=l.id),0) done
    FROM c02_lines l JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
    LEFT JOIN c02_reservations r ON r.organisation_id=l.organisation_id AND r.line_id=l.id
    WHERE l.organisation_id=? AND l.id=? AND l.kind='product'`).safeIntegers().get(org, lineId);
  if (!line || !line.frozen_at || !['confirmed', 'reserved', 'partially_fulfilled'].includes(line.state) ||
      !Number.isSafeInteger(expectedRevision) || line.revision !== BigInt(expectedRevision) || expectedRevision >= Number.MAX_SAFE_INTEGER) refuse('C02_ORDER_CHANGED');
  const item = stockItem(db, org, line.stock_item_id);
  if (item.unit !== line.unit) refuse('C02_STOCK_PRECISION_REVIEW');
  let atoms;
  try {
    atoms = parseQuantityAtoms(quantity, { quantum: BigInt(item.quantum_atoms) });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return refuse('C02_INVALID_QUANTITY');
  }
  const remainder = line.qty_atoms - line.cancelled_atoms - line.done;
  if (line.held > remainder || remainder < 0n) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
  const at = new Date().toISOString();
  let held = line.held;
  let movementId;
  if (kind === 'hold' || kind === 'fulfil_product') {
    const open = db.prepare('SELECT 1 FROM c02_stock_counts WHERE organisation_id=? AND item_id=? AND resolved_at IS NULL').get(org, item.id);
    if (open) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
    const totals = quantities(db, org, item);
    if (totals.onHand < totals.held) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
    if (kind === 'hold') {
      if (atoms > totals.onHand - totals.held || atoms > remainder - held) refuse('C02_STOCK_UNAVAILABLE');
      held += atoms;
    } else {
      if (atoms > held) refuse('C02_HOLD_INSUFFICIENT');
      // The movement is linked through fulfilment evidence. Do not also
      // attach it to the legacy service materials aggregation.
      if (!line.billing_job_id || !db.prepare(`SELECT 1 FROM work_orders j JOIN c02_orders o
        ON o.organisation_id=j.organisation_id AND o.billing_job_id=j.id
        WHERE j.organisation_id=? AND j.id=? AND o.id=? AND j.customer_id=o.customer_id
          AND ((o.billing_anchor_kind='product_fulfilment' AND j.product_order_id=o.id)
            OR (o.billing_anchor_kind='service' AND j.product_order_id IS NULL))`)
        .get(org, line.billing_job_id, line.order_id)) refuse('C02_BILLING_ANCHOR_REVIEW');
      if (line.billing_anchor_kind==='service' && !resolveC02ServiceLink(db,org,line.order_id)) refuse('C02_BILLING_ANCHOR_REVIEW');
      movementId = randomUUID();
      db.prepare(`INSERT INTO stock_moves
        (id,organisation_id,item_id,kind,qty,unit_cost_cents,created_by_user_id,created_at)
        VALUES (?,?,?,'use',?,?,?,?)`).run(movementId, org, item.id, atomsToLegacyQuantity(-atoms), item.cost_cents, actorId, at);
      db.prepare(`INSERT INTO c02_fulfilments VALUES (?,?,?,'fulfil_product',?,?,?,?,?,?)`)
        .run(org, randomUUID(), lineId, commandKey, atoms, movementId, null, actorId, at);
      held -= atoms;
    }
  } else if (kind === 'release') {
    if (atoms > held) refuse('C02_HOLD_INSUFFICIENT');
    held -= atoms;
  } else {
    if (atoms > remainder) refuse('C02_INVALID_QUANTITY');
    if (db.prepare("SELECT 1 FROM c02_invoice_links WHERE organisation_id=? AND order_id=? AND state='linked'").get(org, line.order_id)) {
      refuse('C02_FINANCE_RECONCILIATION_REQUIRED');
    }
    db.prepare('UPDATE c02_lines SET cancelled_atoms=cancelled_atoms+? WHERE organisation_id=? AND id=?').run(atoms, org, lineId);
    if (held > remainder - atoms) held = remainder - atoms;
  }
  db.prepare(`INSERT INTO c02_reservations VALUES (?,?,?,?,?)
    ON CONFLICT(organisation_id,line_id) DO UPDATE SET held_atoms=excluded.held_atoms,updated_at=excluded.updated_at`)
    .run(org, lineId, item.id, held, at);
  const state = c02OrderProgress(db, org, line.order_id);
  db.prepare('UPDATE c02_orders SET state=?,revision=revision+1,updated_at=? WHERE organisation_id=? AND id=?')
    .run(state, at, org, line.order_id);
  const body = { line_id: lineId, state, held_atoms: held.toString(), revision: Number(line.revision + 1n) };
  if (movementId) body.movement_id = movementId;
  return { status: 200, body, audit: { entityType: 'c02_line', entityId: lineId, details: { atoms: atoms.toString(), ...body } } };
}

// Records new physical observations without replacing the first unresolved
// observation. Subsequent counts remain in their command receipts and audit.
export function countC02Stock(db, context, kind, { itemId, quantity }) {
  if (!db.inTransaction || !['stock_count', 'reconcile_stock'].includes(kind)) {
    throw new Error('C02 stock count requires a guarded command transaction');
  }
  const { organisationId: org, actorId, role } = context;
  if (role !== 'owner') refuse('C02_OWNER_REQUIRED');
  const item = stockItem(db, org, itemId);
  const { onHand, held } = quantities(db, org, item);
  if (onHand < held) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
  let counted;
  try {
    counted = parseQuantityAtoms(quantity, { quantum: BigInt(item.quantum_atoms), allowZero: true });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return refuse('C02_INVALID_QUANTITY');
  }
  const open = db.prepare('SELECT id FROM c02_stock_counts WHERE organisation_id=? AND item_id=? AND resolved_at IS NULL').get(org, itemId);
  const at = new Date().toISOString();
  let observationId = open?.id;
  let ledger = onHand;
  if (kind === 'reconcile_stock' && (!open || counted < held)) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
  if (kind === 'stock_count' && counted < held && !open) {
    observationId = randomUUID();
    db.prepare(`INSERT INTO c02_stock_counts
      (organisation_id,id,item_id,counted_atoms,ledger_atoms,held_atoms,reported_by,reported_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(org, observationId, itemId, counted, onHand, held, actorId, at);
  }
  const needsReview = kind === 'stock_count' && Boolean(observationId);
  if (!needsReview) {
    let delta;
    try { delta = atomsToLegacyQuantity(counted - onHand); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return refuse('C02_INVALID_QUANTITY');
    }
    if (delta) {
      db.prepare(`INSERT INTO stock_moves
        (id,organisation_id,item_id,kind,qty,unit_cost_cents,created_by_user_id,created_at)
        VALUES (?,?,?,'adjust',?,?,?,?)`).run(randomUUID(), org, itemId, delta, item.cost_cents, actorId, at);
    }
    ledger = counted;
    if (open) {
      db.prepare(`UPDATE c02_stock_counts SET resolved_by=?,resolved_at=?,resolution='owner_reconciled'
        WHERE organisation_id=? AND id=? AND resolved_at IS NULL`).run(actorId, at, org, open.id);
    }
  }
  const body = {
    item_id: itemId, counted_atoms: counted.toString(), ledger_atoms: ledger.toString(), held_atoms: held.toString(),
    available_atoms: needsReview ? null : (ledger - held).toString(), reconciliation_required: needsReview,
  };
  if (observationId) body.observation_id = observationId;
  return { status: 200, body, audit: { entityType: 'stock_item', entityId: itemId, details: body } };
}

// A legacy database has no enrolments. Call within the write transaction
// when choosing the writer so enrolment cannot race the decision.
export function isC02StockEnrolled(db, org, itemId) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_stock_profiles'").get()) return false;
  return Boolean(db.prepare('SELECT 1 FROM c02_stock_profiles WHERE organisation_id=? AND item_id=?').get(org, itemId));
}

export function readC02Stock(db, org, itemId) {
  if (!db.inTransaction) return db.transaction(() => readC02Stock(db, org, itemId))();
  const item = stockItem(db, org, itemId);
  const { onHand, held } = quantities(db, org, item);
  const observation = db.prepare('SELECT id,counted_atoms FROM c02_stock_counts WHERE organisation_id=? AND item_id=? AND resolved_at IS NULL')
    .safeIntegers().get(org, itemId);
  const blocked = Boolean(observation) || onHand < held;
  return {
    item_id: itemId, ledger_atoms: String(onHand), held_atoms: String(held),
    available_atoms: blocked ? null : String(onHand - held), reconciliation_required: blocked,
    ...(observation && { observation_id: observation.id, counted_atoms: String(observation.counted_atoms) }),
  };
}

// Shared enrolled-item boundary for the existing inventory movement endpoint.
// Open count evidence survives replenishment until an owner verifies a recount.
export function moveC02Stock(db, context, { itemId, kind, quantity, unitCost, jobId, note }) {
  if (!db.inTransaction || !['in', 'use', 'waste', 'adjust'].includes(kind)) {
    throw new Error('C02 stock move requires a guarded command transaction');
  }
  if (kind === 'adjust') return countC02Stock(db, context, 'stock_count', { itemId, quantity });
  const { organisationId: org, actorId } = context;
  const item = stockItem(db, org, itemId);
  const snapshot = readC02Stock(db, org, itemId);
  let amount;
  try {
    amount = parseQuantityAtoms(quantity, { quantum: BigInt(item.quantum_atoms) });
    sumQuantityAtoms([BigInt(snapshot.ledger_atoms), amount * (kind === 'in' ? 1n : -1n)]);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return refuse('C02_INVALID_QUANTITY');
  }
  if (kind !== 'in') {
    if (snapshot.available_atoms === null) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
    if (amount > BigInt(snapshot.available_atoms)) refuse('C02_STOCK_UNAVAILABLE');
  }
  const id = randomUUID(), at = new Date().toISOString();
  const newCost = kind === 'in' ? unitCost : null;
  if (newCost != null && (!Number.isSafeInteger(newCost) || newCost < 0)) refuse('C02_INVALID_COST');
  db.prepare(`INSERT INTO stock_moves
    (id,organisation_id,item_id,kind,qty,unit_cost_cents,work_order_id,note,created_by_user_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, org, itemId, kind,
      atomsToLegacyQuantity(kind === 'in' ? amount : -amount), newCost ?? item.cost_cents, jobId, note, actorId, at);
  if (newCost != null) db.prepare('UPDATE stock_items SET cost_cents=?,updated_at=? WHERE organisation_id=? AND id=?').run(newCost, at, org, itemId);
  const body = { ...readC02Stock(db, org, itemId), movement_id: id };
  return { status: 201, body, audit: { entityType: 'stock_item', entityId: itemId, details: { ...body, movement_kind: kind } } };
}

// Owner-command implementation for a future enrolment adapter. Verify every
// existing movement on the proposed grid before recording the profile.
export function enrollC02Stock(db, context, { itemId, unit, quantumAtoms }) {
  if (!db.inTransaction) throw new Error('C02 enrolment requires a guarded command transaction');
  const { organisationId: org, actorId, role } = context;
  if (role !== 'owner') refuse('C02_OWNER_REQUIRED');
  if (!Number.isSafeInteger(quantumAtoms) || quantumAtoms < 1 || quantumAtoms > 1000000 ||
      1000000 % quantumAtoms !== 0) refuse('C02_INVALID_QUANTITY');
  const item = db.prepare('SELECT id,unit FROM stock_items WHERE organisation_id=? AND id=? AND active=1').get(org,itemId);
  if (!item || item.unit !== unit) refuse('C02_STOCK_NOT_ENROLLED');
  if (isC02StockEnrolled(db, org, itemId)) refuse('C02_STOCK_ALREADY_ENROLLED');
  const { onHand } = quantities(db, org, { ...item, quantum_atoms: quantumAtoms });
  if (onHand < 0n) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
  const at = new Date().toISOString();
  db.prepare('INSERT INTO c02_stock_profiles VALUES (?,?,?,?,?,?)').run(org,itemId,unit,quantumAtoms,actorId,at);
  const body = { item_id: itemId, unit, quantum_atoms: quantumAtoms, ledger_atoms: String(onHand) };
  return { status: 201, body, audit: { entityType: 'stock_item', entityId: itemId, details: body } };
}

import { resolveC02ServiceLink } from './c02-service-link.js';
import { C02BusinessConflict } from './c02-commands.js';
import { legacyQuantityToAtoms } from './c02-quantity.js';

const refuse = (code,reason) => { throw new C02BusinessConflict(code,reason); };
const atomScale = 1000000n;
const maxCents = BigInt(Number.MAX_SAFE_INTEGER);

function evidence(db, org, line) {
  return db.prepare(`SELECT f.kind,f.qty_atoms,f.movement_id,f.work_order_id,
    m.item_id,m.kind AS movement_kind,m.qty,m.unit_cost_cents,j.completed_at,j.status AS job_status,j.customer_id
    FROM c02_fulfilments f
    LEFT JOIN stock_moves m ON m.organisation_id=f.organisation_id AND m.id=f.movement_id
    LEFT JOIN work_orders j ON j.organisation_id=f.organisation_id AND j.id=f.work_order_id
    WHERE f.organisation_id=? AND f.line_id=?`).all(org, line.id);
}

function productMovementCost(row, itemId) {
  if (row.kind !== 'fulfil_product' || row.item_id !== itemId || !row.movement_id ||
      row.movement_kind !== 'use' || !Number.isSafeInteger(row.unit_cost_cents) || row.unit_cost_cents < 0) {
    refuse('C02_PRODUCT_COST_EVIDENCE_REQUIRED');
  }
  try {
    if (legacyQuantityToAtoms(row.qty) !== -BigInt(row.qty_atoms)) refuse('C02_PRODUCT_COST_EVIDENCE_REQUIRED');
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    refuse('C02_PRODUCT_COST_EVIDENCE_REQUIRED');
  }
  return BigInt(row.qty_atoms) * BigInt(row.unit_cost_cents);
}

function roundCost(atoms) {
  const cost = (atoms + atomScale / 2n) / atomScale;
  if (cost > maxCents) refuse('C02_PRODUCT_COST_LIMIT');
  return Number(cost);
}

// Local evidence calculation only. Invoice and ledger writes have their own
// idempotency, tax and permissions requirements.
export function readC02BillingEvidence(db, org, orderId, currentRuleset, currentInvoiceId = null, discounts = null) {
  if (!db.inTransaction) throw new Error('C02 billing readiness requires a guarded transaction');
  const order = db.prepare(`SELECT o.*,j.id AS job_id,j.product_order_id,j.start_at,j.completed_at,j.status AS job_status
    FROM c02_orders o JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=o.billing_job_id AND j.customer_id=o.customer_id
    WHERE o.organisation_id=? AND o.id=?`).get(org, orderId);
  if (!order || !order.confirmed_at || !['fulfilled','partially_fulfilled_remainder_cancelled'].includes(order.state)) {
    refuse('C02_BILLING_EVIDENCE_REQUIRED');
  }
  if (order.billing_anchor_kind === 'product_fulfilment') {
    if (order.product_order_id !== order.id || order.start_at !== null || order.completed_at !== null) refuse('C02_BILLING_EVIDENCE_REQUIRED');
  } else if (!resolveC02ServiceLink(db,org,order.id)?.completed_at) {
    refuse('C02_BILLING_EVIDENCE_REQUIRED');
  }
  const linkedInvoice = db.prepare(`SELECT 1 FROM c02_invoice_links WHERE organisation_id=? AND order_id=? AND state='linked' AND invoice_id IS NOT ?`)
    .get(org,order.id,currentInvoiceId);
  if (linkedInvoice) refuse('C02_FINANCE_RECONCILIATION_REQUIRED','existing_consolidated_invoice');
  const prior = db.prepare(`SELECT kind FROM tenant_documents WHERE organisation_id=? AND kind IN ('deposit','invoice')
    AND status NOT IN ('cancelled','void') AND id IS NOT ? AND (work_order_id=? OR parent_id=? OR source_id=?)
    ORDER BY CASE kind WHEN 'deposit' THEN 0 ELSE 1 END LIMIT 1`)
    .get(org,currentInvoiceId,order.job_id,order.quote_id,order.quote_id);
  if (prior) refuse('C02_FINANCE_RECONCILIATION_REQUIRED',prior.kind === 'deposit' ? 'existing_deposit' : 'prior_invoice');
  let costAtoms = 0n;
  const lines = db.prepare('SELECT * FROM c02_lines WHERE organisation_id=? AND order_id=? ORDER BY position').all(org, orderId);
  if (!lines.length) refuse('C02_BILLING_EVIDENCE_REQUIRED');
  const billable = [];
  for (const line of lines) {
    if (!line.frozen_at) refuse('C02_BILLING_EVIDENCE_REQUIRED');
    if (!currentRuleset || line.ruleset_id !== currentRuleset) refuse('C02_FINANCE_RECONCILIATION_REQUIRED','sales_rules_changed');

    let delivered = 0n;
    for (const row of evidence(db, org, line)) {
      if (line.kind === 'product') costAtoms += productMovementCost(row, line.stock_item_id);
      else if (row.kind !== 'fulfil_service' || !row.completed_at || row.job_status === 'cancelled' ||
          row.customer_id !== order.customer_id || row.work_order_id !== order.job_id) refuse('C02_BILLING_EVIDENCE_REQUIRED');
      delivered += BigInt(row.qty_atoms);
    }
    if (order.billing_anchor_kind === 'product_fulfilment' && line.kind !== 'product') refuse('C02_BILLING_EVIDENCE_REQUIRED');
    if (delivered + BigInt(line.cancelled_atoms) !== BigInt(line.qty_atoms)) refuse('C02_BILLING_EVIDENCE_REQUIRED');
    if (delivered === 0n) continue;
    const discount = discounts?.get(line.id) || 0;
    const gross = (delivered * BigInt(line.unit_cents) + atomScale / 2n) / atomScale;
    if ((line.discount_cents > 0 && !discount) || !Number.isSafeInteger(discount) || discount < 0 ||
        discount > line.discount_cents || BigInt(discount) > gross ||
        (delivered === BigInt(line.qty_atoms) && discount !== line.discount_cents)) {
      refuse('C02_FINANCE_RECONCILIATION_REQUIRED','fixed_discount');
    }
    billable.push({ line_id: line.id, delivered_atoms: String(delivered), source: line, discount });
  }
  if (discounts && billable.filter(item=>item.discount>0).length !== discounts.size) refuse('C02_FINANCE_RECONCILIATION_REQUIRED','fixed_discount');
  if (!billable.length) refuse('C02_BILLING_EVIDENCE_REQUIRED');
  return { work_order_id: order.job_id, billable, product_cost_cents: roundCost(costAtoms) };
}

// No purchase-tax classification or accounting posting exists in schema v4.
// An outstanding amount can affect delivery, invoice and payment periods.
export function hasUnresolvedC02ProductCost(db, org, { jobId = null, through = null } = {}) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_fulfilments'").get()) return false;
  return Boolean(db.prepare(`SELECT 1 FROM c02_fulfilments f
    JOIN c02_lines l ON l.organisation_id=f.organisation_id AND l.id=f.line_id
    JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
    WHERE f.organisation_id=? AND f.kind='fulfil_product'
      AND (? IS NULL OR o.billing_job_id=?) AND (? IS NULL OR substr(f.recorded_at,1,10)<=?) LIMIT 1`)
    .get(org,jobId,jobId,through,through));
}

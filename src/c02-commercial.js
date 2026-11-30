import { attachC02ProductAnchor } from './c02-billing-anchor.js';
import { randomUUID } from 'node:crypto';
import { C02BusinessConflict } from './c02-commands.js';
import { resolveC02Attribution } from './c02-attribution.js';
import { quoteLocalDate } from './quote-acceptance.js';
import { legacyQuantityToAtoms } from './c02-quantity.js';
import { c02OrderProgress, mutateC02ProductLine } from './c02-stock.js';

const refuse = (code, reason) => { throw new C02BusinessConflict(code, reason); };

// Create an operational draft for an already accepted Finance quote. The
// quote remains authoritative and is never rewritten by this operation.
export function createC02Draft(db, context, { quoteId, quoteRevision }) {
  if (!db.inTransaction) throw new Error('C02 draft requires a guarded transaction');
  const org = context.organisationId;
  const quote = db.prepare(`SELECT q.customer_id,q.status,q.revision,q.issued_at,q.ruleset_id,q.valid_until FROM tenant_documents q JOIN tenant_customers c
    ON c.organisation_id=q.organisation_id AND c.id=q.customer_id
    WHERE q.organisation_id=? AND q.id=? AND q.kind='quote'`).get(org, quoteId);
  if (!quote) refuse('C02_QUOTE_REVIEW_REQUIRED');
  if (quote.status === 'booked') refuse('C02_QUOTE_REVIEW_REQUIRED', 'already_booked');
  if (['cancelled','withdrawn'].includes(quote.status)) refuse('C02_QUOTE_REVIEW_REQUIRED', 'withdrawn');
  if (['superseded','converted'].includes(quote.status) || quote.revision !== quoteRevision)
    refuse('C02_QUOTE_REVIEW_REQUIRED', 'superseded');
  if (quote.status === 'accepted' && !quote.issued_at)
    refuse('C02_QUOTE_REVIEW_REQUIRED', 'accepted_without_issue');
  if (quote.status !== 'accepted' && quote.valid_until && quote.valid_until < quoteLocalDate(db, org))
    refuse('C02_QUOTE_REVIEW_REQUIRED', 'expired');
  if (quote.status !== 'accepted' || !quote.issued_at || !quote.ruleset_id) refuse('C02_QUOTE_REVIEW_REQUIRED');
  if (db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND quote_id=?').get(org, quoteId)) {
    refuse('C02_QUOTE_ORDER_EXISTS');
  }
  const id = randomUUID(), now = new Date().toISOString();
  db.prepare(`INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at)
    VALUES (?,?,?,?,'draft',?,?)`).run(org, id, quoteId, quote.customer_id, now, now);
  const body = { order_id: id, state: 'draft', revision: 1, quote_revision: quoteRevision };
  return { status: 201, body, audit: { entityType: 'c02_order', entityId: id, details: body } };
}

// Confirmation is invoked inside executeC02Command. Financial snapshots are
// copied from the issued quote; callers supply only line-to-activity/stock bindings.
export function confirmC02Order(db, context, { orderId, expectedRevision, quoteRevision, bindings }) {
  if (!db.inTransaction) throw new Error('C02 confirmation requires a guarded transaction');
  const org = context.organisationId;
  const order = db.prepare("SELECT * FROM c02_orders WHERE organisation_id=? AND id=? AND state='draft'").get(org, orderId);
  if (!order || order.revision !== expectedRevision) refuse('C02_ORDER_CHANGED');
  const quote = db.prepare(`SELECT * FROM tenant_documents WHERE organisation_id=? AND id=? AND customer_id=?
    AND kind='quote' AND status='accepted' AND revision=?`).get(org, order.quote_id, order.customer_id, quoteRevision);
  if (!quote || !quote.issued_at || !quote.ruleset_id) refuse('C02_QUOTE_REVIEW_REQUIRED');
  let seller;
  try { seller = JSON.parse(quote.seller_json); } catch { refuse('C02_QUOTE_REVIEW_REQUIRED'); }
  if (!seller || !/^[A-Z]{3}$/.test(seller.currency) || typeof seller.prices_include_gst !== 'boolean' ||
      typeof seller.gst_registered !== 'boolean') refuse('C02_QUOTE_REVIEW_REQUIRED');

  const lines = db.prepare('SELECT * FROM fin_lines WHERE organisation_id=? AND document_id=? ORDER BY position,id').all(org, quote.id);
  const mapped = new Map(bindings.map(binding => [binding.lineId, binding]));
  if (!lines.length || lines.length !== bindings.length || mapped.size !== lines.length ||
      lines.some((line, index) => line.position !== index || !mapped.has(line.id))) refuse('C02_QUOTE_LINES_CHANGED');
  if (db.prepare('SELECT 1 FROM c02_lines WHERE organisation_id=? AND order_id=?').get(org, orderId)) refuse('C02_DRAFT_LINES_REVIEW_REQUIRED');

  const now = new Date().toISOString();
  const insert = db.prepare(`INSERT INTO c02_lines (
    organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,
    ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,
    approved_revision,activity_id,pack_id,activity_model,location_ordinal,location_label,operating_country,
    operating_region,location_state,frozen_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const line of lines) {
    const { kind, itemId, attribution } = mapped.get(line.id);
    if (!['product', 'service'].includes(kind) || (kind === 'service' && itemId != null)) refuse('C02_LINE_REVIEW_REQUIRED');
    const item = kind === 'product' ? db.prepare(`SELECT p.unit,p.quantum_atoms FROM c02_stock_profiles p
      JOIN stock_items i ON i.organisation_id=p.organisation_id AND i.id=p.item_id AND i.unit=p.unit AND i.active=1
      WHERE p.organisation_id=? AND p.item_id=?`).get(org, itemId) : null;
    if (kind === 'product' && !item) refuse('C02_STOCK_NOT_ENROLLED');
    let quantity;
    try { quantity = legacyQuantityToAtoms(line.quantity, BigInt(item?.quantum_atoms ?? 1)); }
    catch (error) {
      if (!(error instanceof RangeError)) throw error;
      refuse('C02_INVALID_QUANTITY');
    }
    if (quantity <= 0n) refuse('C02_INVALID_QUANTITY');
    const a = resolveC02Attribution(db, org, { ...attribution, lineKind: kind });
    insert.run(org, line.id, orderId, line.position, kind, itemId ?? null, line.description, quantity, item?.unit ?? 'each',
      line.unit_cents, line.discount_cents, line.ex_cents, line.gst_cents, line.inc_cents, seller.currency, line.tax_code,
      quote.ruleset_id, Number(seller.prices_include_gst), Number(seller.gst_registered), a.approved_revision, a.activity_id,
      a.pack_id, a.activity_model, a.location_ordinal ?? null, a.location_label ?? null, a.operating_country ?? null,
      a.operating_region ?? null, a.location_state ?? null, now);
  }
  db.prepare(`UPDATE c02_orders SET state='confirmed',accepted_quote_revision=?,confirmed_at=?,updated_at=?,revision=revision+1
    WHERE organisation_id=? AND id=?`).run(quoteRevision, now, now, org, orderId);
  let revision = expectedRevision + 1;
  let state = 'confirmed';
  for (const line of lines) {
    if (mapped.get(line.id).kind !== 'product') continue;
    const effect = mutateC02ProductLine(db, context, 'hold', { lineId: line.id, expectedRevision: revision, quantity: String(line.quantity) });
    revision += 1;
    state = effect.body.state;
  }
  const anchor = bindings.every(line => line.kind === 'product')
    ? attachC02ProductAnchor(db, context, { orderId, expectedRevision: revision })
    : null;
  const body = { order_id: orderId, state, revision: anchor?.revision ?? revision, quote_revision: quoteRevision };
  if (anchor) body.work_order_id = anchor.work_order_id;
  return { status: 200, body, audit: { entityType: 'c02_order', entityId: orderId, details: body } };
}

// Record evidence from the existing completed service job. This operation
// does not complete, allocate, schedule or otherwise mutate the service job.
export function recordC02ServiceFulfilment(db, context, { lineId, expectedRevision }) {
  if (!db.inTransaction) throw new Error('C02 service evidence requires a guarded transaction');
  const { organisationId: org, actorId, commandKey } = context;
  const row = db.prepare(`SELECT l.*,o.revision,o.state,j.id AS job_id,j.completed_at,j.status AS job_status
    FROM c02_lines l JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
    JOIN tenant_documents b ON b.organisation_id=o.organisation_id AND b.id=o.booking_id
      AND b.kind='booking' AND b.source_id=o.quote_id AND b.customer_id=o.customer_id
    JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=b.work_order_id AND j.customer_id=o.customer_id
    LEFT JOIN c02_orders anchor ON anchor.organisation_id=j.organisation_id AND anchor.billing_job_id=j.id
    WHERE l.organisation_id=? AND l.id=? AND l.kind='service'
      AND (anchor.billing_anchor_kind IS NULL OR anchor.billing_anchor_kind='service')`).get(org, lineId);
  if (!row || !row.frozen_at || row.revision !== expectedRevision || !row.completed_at || row.job_status === 'cancelled' ||
      !['confirmed', 'reserved', 'partially_fulfilled'].includes(row.state)) refuse('C02_SERVICE_EVIDENCE_REQUIRED');
  if (db.prepare('SELECT 1 FROM c02_fulfilments WHERE organisation_id=? AND line_id=?').get(org, lineId) ||
      row.cancelled_atoms >= row.qty_atoms) refuse('C02_SERVICE_ALREADY_RESOLVED');
  const at = new Date().toISOString();
  db.prepare(`INSERT INTO c02_fulfilments (organisation_id,id,line_id,kind,command_key,qty_atoms,work_order_id,recorded_by,recorded_at)
    VALUES (?,?,?,'fulfil_service',?,?,?,?,?)`).run(org, randomUUID(), lineId, commandKey,
      row.qty_atoms - row.cancelled_atoms, row.job_id, actorId, at);
  const state = c02OrderProgress(db, org, row.order_id);
  db.prepare('UPDATE c02_orders SET state=?,revision=revision+1,updated_at=? WHERE organisation_id=? AND id=?').run(state, at, org, row.order_id);
  const body = { line_id: lineId, state, revision: row.revision + 1 };
  return { status: 200, body, audit: { entityType: 'c02_line', entityId: lineId, details: body } };
}

// Bind existing service work to the commercial order without creating or
// altering a booking, assigning workers or dispatching a service event.
export function bindC02ServiceBooking(db, context, { orderId, bookingId, expectedRevision }) {
  if (!db.inTransaction) throw new Error('C02 service binding requires a guarded transaction');
  const org=context.organisationId;
  const row=db.prepare(`SELECT j.id AS job_id FROM c02_orders o
    JOIN tenant_documents b ON b.organisation_id=o.organisation_id AND b.id=? AND b.kind='booking'
      AND b.source_id=o.quote_id AND b.customer_id=o.customer_id
    JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=b.work_order_id AND j.customer_id=o.customer_id
    WHERE o.organisation_id=? AND o.id=? AND o.revision=? AND o.billing_job_id IS NULL AND o.booking_id IS NULL
      AND o.state IN ('confirmed','reserved','partially_fulfilled') AND b.status<>'cancelled'
      AND j.status<>'cancelled' AND j.product_order_id IS NULL AND j.start_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id
        AND l.kind='service' AND l.frozen_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM c02_orders a WHERE a.organisation_id=o.organisation_id AND a.billing_job_id=j.id)`)
    .get(bookingId,org,orderId,expectedRevision);
  if (!row) refuse('C02_SERVICE_EVIDENCE_REQUIRED');
  db.prepare(`UPDATE c02_orders SET booking_id=?,billing_job_id=?,billing_anchor_kind='service',
    revision=revision+1,updated_at=? WHERE organisation_id=? AND id=?`).run(bookingId,row.job_id,new Date().toISOString(),org,orderId);
  const body={order_id:orderId,booking_id:bookingId,work_order_id:row.job_id,revision:expectedRevision+1};
  return {status:200,body,audit:{entityType:'c02_order',entityId:orderId,details:body}};
}

// Cancel only the undelivered remainder. Financial documents and completed
// but unrecorded service work require review before this operation can proceed.
export function cancelC02Remainder(db, context, { orderId, lineId, expectedRevision }) {
  if (!db.inTransaction) throw new Error('C02 cancellation requires a guarded transaction');
  const { organisationId: org } = context;
  const order = db.prepare(`SELECT o.*,j.completed_at FROM c02_orders o
    LEFT JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=o.billing_job_id
    WHERE o.organisation_id=? AND o.id=?`).get(org, orderId);
  if (!order || order.revision !== expectedRevision ||
      !['confirmed','reserved','partially_fulfilled'].includes(order.state)) refuse('C02_ORDER_CHANGED');
  if (db.prepare(`SELECT 1 FROM c02_invoice_links WHERE organisation_id=? AND order_id=? AND state='linked'
    UNION ALL SELECT 1 FROM tenant_documents WHERE organisation_id=? AND kind IN ('invoice','deposit')
      AND status NOT IN ('cancelled','void') AND (work_order_id=? OR parent_id=? OR source_id=?) LIMIT 1`)
    .get(org, orderId, org, order.billing_job_id, order.quote_id, order.quote_id)) refuse('C02_FINANCE_RECONCILIATION_REQUIRED');
  const lines = db.prepare(`SELECT l.id,l.kind,l.frozen_at,l.qty_atoms-l.cancelled_atoms-COALESCE(
      (SELECT SUM(f.qty_atoms) FROM c02_fulfilments f WHERE f.organisation_id=l.organisation_id AND f.line_id=l.id),0) AS remaining
    FROM c02_lines l WHERE l.organisation_id=? AND l.order_id=? AND (? IS NULL OR (l.id=? AND l.kind='service'))`)
    .all(org, orderId, lineId ?? null, lineId ?? null);
  if (!lines.length || lines.some(line => !line.frozen_at || line.remaining < 0)) refuse('C02_ORDER_CHANGED');
  const affected = lines.filter(line => line.remaining > 0);
  if (!affected.length) refuse('C02_ORDER_CHANGED');
  if (order.completed_at && affected.some(line => line.kind === 'service')) refuse('C02_SERVICE_EVIDENCE_REQUIRED');
  const at = new Date().toISOString();
  for (const line of affected) {
    db.prepare('UPDATE c02_lines SET cancelled_atoms=cancelled_atoms+? WHERE organisation_id=? AND id=?').run(line.remaining, org, line.id);
    db.prepare('UPDATE c02_reservations SET held_atoms=0,updated_at=? WHERE organisation_id=? AND line_id=?').run(at, org, line.id);
  }
  const state = c02OrderProgress(db, org, orderId);
  db.prepare('UPDATE c02_orders SET state=?,revision=revision+1,updated_at=? WHERE organisation_id=? AND id=?').run(state, at, org, orderId);
  const body = { order_id: orderId, state, revision: expectedRevision + 1 };
  return { status: 200, body, audit: { entityType: 'c02_order', entityId: orderId, details: { ...body, cancelled_line_ids: affected.map(line => line.id) } } };
}

export function linkC02Correction(db, context, payload) {
  if (!db.inTransaction) throw new Error('C02 correction requires a guarded transaction');
  const { organisationId:org, actorId, commandKey } = context;
  const { orderId, replacementId, expectedRevision, replacementRevision, reason, mappings } = payload;
  const load = db.prepare(`SELECT o.*,q.issued_at,q.acceptance_evidence FROM c02_orders o
    JOIN tenant_documents q ON q.organisation_id=o.organisation_id AND q.id=o.quote_id AND q.kind='quote' AND q.customer_id=o.customer_id
      AND q.revision=o.accepted_quote_revision
    WHERE o.organisation_id=? AND o.id=?`);
  const original=load.get(org,orderId), replacement=load.get(org,replacementId);
  if (original?.revision!==expectedRevision || replacement?.revision!==replacementRevision) refuse('C02_ORDER_CHANGED');
  if (!original.issued_at || !original.acceptance_evidence || !replacement.issued_at || !replacement.acceptance_evidence ||
      !mappings.length || db.prepare(`SELECT 1 FROM c02_fulfilments f JOIN c02_lines l
      ON l.organisation_id=f.organisation_id AND l.id=f.line_id WHERE l.organisation_id=? AND l.order_id=? LIMIT 1`).get(org,replacementId)) {
    refuse('C02_CORRECTION_REVIEW_REQUIRED');
  }
  // The command holds an immediate writer transaction. An approved invoice
  // still depends on the current order revision until formal issuance.
  const pendingInvoice = db.prepare(`SELECT 1 FROM c02_invoice_links l
    LEFT JOIN tenant_documents d ON d.organisation_id=l.organisation_id AND d.id=l.invoice_id
    WHERE l.organisation_id=? AND l.order_id IN (?,?) AND l.state='linked'
      AND (d.id IS NULL OR d.issued_at IS NULL OR d.status IN ('draft','approved')) LIMIT 1`).get(org, orderId, replacementId);
  if (pendingInvoice) refuse('C02_CORRECTION_UNISSUED_INVOICE');
  const at=new Date().toISOString();
  try {
    db.prepare('INSERT INTO c02_order_corrections VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(org,orderId,replacementId,original.customer_id,expectedRevision,replacementRevision,reason,commandKey,actorId,at);
    const add=db.prepare('INSERT INTO c02_order_correction_lines VALUES (?,?,?,?,?,?)');
    for (const mapping of mappings) add.run(org,orderId,replacementId,mapping.originalLineId,mapping.replacementLineId,mapping.atoms);
    // Deferred foreign keys are not suitable for ordinary business refusal.
    if (db.pragma('foreign_key_check(c02_order_correction_lines)').length) refuse('C02_CORRECTION_REVIEW_REQUIRED');
  } catch (error) {
    if (!error.code?.startsWith('SQLITE_CONSTRAINT')) throw error;
    refuse('C02_CORRECTION_REVIEW_REQUIRED');
  }
  db.prepare('UPDATE c02_orders SET revision=revision+1,updated_at=? WHERE organisation_id=? AND id IN (?,?)')
    .run(at,org,orderId,replacementId);
  const body={order_id:orderId,replacement_order_id:replacementId,revision:expectedRevision+1,replacement_revision:replacementRevision+1};
  return {status:201,body,audit:{entityType:'c02_order',entityId:orderId,details:body}};
}

import { randomUUID } from "node:crypto";
import { C02BusinessConflict, executeC02Command } from "./c02-commands.js";

// Resolve only a persisted tenant-qualified classification. Legacy databases
// have no C02 order table and therefore no C02 billing anchors.
export function resolveC02BillingAnchor(db, organisationId, jobId) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get()) return null;
  return db.prepare(`SELECT id AS order_id, customer_id, billing_anchor_kind AS kind
    FROM c02_orders WHERE organisation_id=? AND billing_job_id=?`).get(organisationId, jobId) ?? null;
}

// Keep the creation boundary internal until every service and Finance path
// and continuous database identity protection have been verified.
export function createC02ProductAnchor(db, identity, { orderId, expectedRevision }, authorized) {
  const { organisationId: org } = identity;
  return executeC02Command(db, {
    ...identity, kind: 'confirm', payload: { operation: 'product_billing_anchor', orderId, expectedRevision },
  }, {
    authorize(context) {
      const order = db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND id=?').get(org, orderId);
      return Boolean(order && authorized(context));
    },
    apply(context) {
      const body = attachC02ProductAnchor(db, context, { orderId, expectedRevision });
      return { status: 201, body, audit: { entityType: 'c02_order', entityId: orderId, details: body } };
    },
  });
}

export function attachC02ProductAnchor(db, { organisationId: org, actorId }, { orderId, expectedRevision }) {
  if (!db.inTransaction) throw new Error('C02 product anchor requires a guarded transaction');
  const order = db.prepare(`SELECT o.customer_id,o.billing_job_id,o.billing_anchor_kind,q.title FROM c02_orders o JOIN tenant_documents q
    ON q.organisation_id=o.organisation_id AND q.id=o.quote_id AND q.customer_id=o.customer_id AND q.kind='quote'
    WHERE o.organisation_id=? AND o.id=? AND o.revision=? AND o.state IN ('confirmed','reserved')
      AND o.confirmed_at IS NOT NULL AND o.booking_id IS NULL
      AND EXISTS(SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id)
      AND NOT EXISTS(SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id
        AND (l.kind<>'product' OR l.frozen_at IS NULL))`).get(org, orderId, expectedRevision);
  if (!order) throw new C02BusinessConflict('C02_BILLING_ANCHOR_INELIGIBLE');
  if (order.billing_job_id) {
    if (order.billing_anchor_kind !== 'product_fulfilment') throw new C02BusinessConflict('C02_BILLING_ANCHOR_INELIGIBLE');
    return { order_id: orderId, work_order_id: order.billing_job_id, revision: expectedRevision };
  }
  const jobId = randomUUID(), at = new Date().toISOString();
  db.prepare(`INSERT INTO work_orders
    (id,organisation_id,title,customer_id,required_workers,status,created_at,updated_at,created_by_user_id,product_order_id)
    VALUES (?,?,?,?,0,'product_fulfilment',?,?,?,?)`).run(jobId, org, order.title, order.customer_id, at, at, actorId, orderId);
  db.prepare(`UPDATE c02_orders SET billing_job_id=?,billing_anchor_kind='product_fulfilment',revision=revision+1,updated_at=?
    WHERE organisation_id=? AND id=?`).run(jobId, at, org, orderId);
  return { order_id: orderId, work_order_id: jobId, revision: expectedRevision + 1 };
}

// A booking can already exist before bind_service records a billing anchor.
export function requiresC02JobBilling(db, org, jobId) {
  if (resolveC02BillingAnchor(db, org, jobId)) return true;
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get()) return false;
  return Boolean(db.prepare(`SELECT 1 FROM tenant_documents b
    JOIN c02_orders o ON o.organisation_id=b.organisation_id
      AND o.quote_id=b.source_id AND o.customer_id=b.customer_id
    WHERE b.organisation_id=? AND b.work_order_id=? AND b.kind='booking' LIMIT 1`).get(org, jobId));
}

export function isC02ManagedDocument(db, org, document) {
  if (document.work_order_id && requiresC02JobBilling(db, org, document.work_order_id)) return true;
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get()) return false;
  return Boolean(db.prepare(`SELECT 1 FROM c02_orders WHERE organisation_id=? AND (quote_id=? OR booking_id=?)
    UNION ALL SELECT 1 FROM c02_invoice_links WHERE organisation_id=? AND invoice_id=? LIMIT 1`)
    .get(org, document.id, document.id, org, document.id));
}


// Legacy work_orders has no discriminator and contains only service jobs.
export function serviceWorkOrderPredicate(db) {
  const hasDiscriminator = db.prepare("SELECT 1 FROM pragma_table_info('work_orders') WHERE name='product_order_id'").get();
  return hasDiscriminator ? 'product_order_id IS NULL' : '1=1';
}

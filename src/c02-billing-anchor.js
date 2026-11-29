// Resolve only a persisted tenant-qualified classification. Legacy databases
// have no C02 order table and therefore no C02 billing anchors.
export function resolveC02BillingAnchor(db, organisationId, jobId) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get()) return null;
  return db.prepare(`SELECT id AS order_id, customer_id, billing_anchor_kind AS kind
    FROM c02_orders WHERE organisation_id=? AND billing_job_id=?`).get(organisationId, jobId) ?? null;
}

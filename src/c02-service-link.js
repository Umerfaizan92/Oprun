// A physical stock pool belongs to the immutable product line. The service
// job belongs to the order's booking. Keep the legacy movement job column empty
// so the same delivery cannot enter ordinary job materials accounting.
export function resolveC02ServiceLink(db, org, orderId, requestedBookingId = null) {
  const row = db.prepare(`SELECT b.*,j.id AS service_job_id,j.completed_at AS service_completed_at,
      o.booking_id AS bound_booking_id,o.billing_job_id,o.billing_anchor_kind
    FROM c02_orders o
    JOIN tenant_documents q ON q.organisation_id=o.organisation_id AND q.id=o.quote_id
      AND q.kind='quote' AND q.customer_id=o.customer_id
    JOIN tenant_documents b ON b.organisation_id=o.organisation_id
      AND b.id=COALESCE(?,o.booking_id) AND b.kind='booking' AND b.source_id=q.id
      AND b.customer_id=o.customer_id AND b.status<>'cancelled'
    JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=b.work_order_id
      AND j.customer_id=o.customer_id AND j.status<>'cancelled'
      AND j.product_order_id IS NULL AND j.start_at IS NOT NULL
    WHERE o.organisation_id=? AND o.id=?`).get(requestedBookingId,org,orderId);
  if (!row) return null;
  if (requestedBookingId === null) {
    if (row.billing_anchor_kind!=='service' || row.billing_job_id!==row.service_job_id) return null;
  } else if (row.bound_booking_id || row.billing_job_id) return null;
  if (row.operating_site_json != null) {
    let site;
    try { site=JSON.parse(row.operating_site_json); } catch { return null; }
    if (!site || typeof site!=='object' || !Number.isSafeInteger(site.approved_revision) ||
        !Number.isSafeInteger(site.location_ordinal) || !site.activity_id || !site.pack_id) return null;
    if (db.prepare(`SELECT 1 FROM c02_lines WHERE organisation_id=? AND order_id=? AND kind='service'
      AND (approved_revision IS NOT ? OR activity_id IS NOT ? OR pack_id IS NOT ? OR location_ordinal IS NOT ?) LIMIT 1`)
      .get(org,orderId,site.approved_revision,site.activity_id,site.pack_id,site.location_ordinal)) return null;
  }
  return {booking_id:row.id,work_order_id:row.service_job_id,completed_at:row.service_completed_at};
}

// Detect a product obligation even before the service booking is explicitly
// bound. The ordinary materials endpoint cannot bypass commercial delivery.
export function hasC02ProductObligation(db, org, jobId) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get()) return false;
  return Boolean(db.prepare(`SELECT 1 FROM c02_orders o
    WHERE o.organisation_id=? AND (o.billing_job_id=? OR EXISTS(
      SELECT 1 FROM tenant_documents b WHERE b.organisation_id=o.organisation_id
        AND b.work_order_id=? AND b.kind='booking' AND b.source_id=o.quote_id AND b.customer_id=o.customer_id))
    AND EXISTS(SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id
      AND l.order_id=o.id AND l.kind='product') LIMIT 1`).get(org,jobId,jobId));
}

// Intl validates IANA identifiers and aliases. Numeric offset identifiers
// are not business timezones because they cannot represent daylight saving.
export function organisationTimezone(value) {
  if (typeof value !== 'string' || !/^(?:UTC|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat('en', { timeZone:value }).resolvedOptions().timeZone;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}

// An absent or invalid organisation timezone falls back to UTC.
export function quoteLocalDate(db, organisationId, instant = Date.now()) {
  const timezone = db.prepare('SELECT timezone FROM organisations WHERE id=?').get(organisationId)?.timezone || 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
    return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return new Date(instant).toISOString().slice(0,10);
  }
}

// Finance issue records the immutable commercial evidence for a sent quote.
// Legacy approved quotes remain acceptable through their existing workflow.
export function canAcceptQuote(quote, revision, today) {
  if (!quote || quote.kind !== 'quote' || quote.revision !== revision) return false;
  if (quote.status === 'approved') return !quote.issued_at;
  return quote.status === 'sent' && Boolean(quote.issued_at && quote.ruleset_id &&
    quote.seller_json && quote.buyer_json && quote.approved_revision === revision &&
    quote.valid_until && quote.valid_until >= today);
}

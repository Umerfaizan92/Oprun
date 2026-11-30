// Finance issue records the immutable commercial evidence for a sent quote.
// Legacy approved quotes remain acceptable through their existing workflow.
export function canAcceptQuote(quote, revision, today) {
  if (!quote || quote.kind !== 'quote' || quote.revision !== revision) return false;
  if (quote.status === 'approved') return !quote.issued_at;
  return quote.status === 'sent' && Boolean(quote.issued_at && quote.ruleset_id &&
    quote.seller_json && quote.buyer_json && quote.approved_revision === revision &&
    quote.valid_until && quote.valid_until >= today);
}

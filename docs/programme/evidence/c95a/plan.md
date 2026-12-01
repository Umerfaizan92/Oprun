# CP095A pre-execution plan

Use synthetic SQLite only, on Node 22.22.0 and 22.23.5. Preserve CP094A and P1–P6. Run the 200-worker durable control only with adequate durable capacity. No large-roster matrix.

- Publication: recheck exact revision, roster membership, count and digest under an immediate transaction. Negatives: partial, duplicate, substituted, stale, cross-tenant and interrupted captures, subsequent append/edit/delete/replace/upsert and stale publisher. Positive: two process publishers, arbitrary IDs, sequence ordering.
- Authority: server-owned clock and explicit owner-authorised issuance. Negatives: wrong role, forged issuance, ended periods, expiry, overdue review, backdating, substituted metadata, replay upon authority loss and history replacement while still authorised.
- Accounting: refuse missing, unresolved, empty or foreign candidates and final record mutations by insert/update/delete/replace/upsert. Verify successor attribution.
- Lifecycle: independently version cases; exercise intake, receipt, joining, assessment admission, distinct/continuity, dispute, inadmissibility, both withdrawal paths, same/different correction, supersession and restrictive privacy. Negative checks include stale predecessors, bad roles, invalid anchors, retained holds and unknown privacy.
- Overlap: compute stored connected components and validate exact membership and revision under lock. Refuse missing/stale/new overlap, coordinator adjudication or release. Exercise concurrent publishers of batch decisions and preserve unrelated holds.
- Mutation: inventory CP094A J and test missing, changed and unexpected triggers. Preserve ordinary write availability.

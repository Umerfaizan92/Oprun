# FE-04 — Connected Business Operations

FE-04 continues accepted FE-03A publication `b2e24496c6658048c4b24a8ec709f6b688a25242` and its tested executable `a84af6c0639c7f155d35d2f65e19e03595fa795a`. Branch `codex/premium-frontend-business-operations-04`. The tested runtime is `ff02f342653529a73744181889f20f32ec6463dd`. The verified remote head containing this report identifies publication. See [ownership](evidence/fe04/ownership.md) and the [complete inventory](evidence/fe04/changed-files.txt).

The reset resumed the existing eight-file unstaged implementation, its journey fixture, passing service evidence and outstanding product/hybrid order-panel checks. Existing work was preserved. WEB-01, WEB-02 and partial FE-05 remained separate assignments.

## Operational screens

| Surface | Change |
| --- | --- |
| CRM | The customer detail opens directly and links to the authorised customer's enquiries, quotes and bookings. Existing contact details, notes, job and product history, and photo controls remain. The directory distinguishes an unavailable request from an empty result and refuses superseded list or detail responses. |
| Enquiries and quotations | Related-record views use actual source IDs and customer IDs from authorised records. Quotes link back to their enquiry and forward to the existing Finance document. A quote without applied GST no longer makes a GST-free classification claim. |
| Bookings, jobs and workforce | Bookings link to their actual work order. The job view can show that one authorised job, while preserving the full list, existing appointments and completion controls. Workforce and jobs share the record accent and suppress obsolete list responses. The existing worker assignment and credential controls retain their original authority. |
| Inventory and fulfilment | Stock requiring reconciliation is labelled without advertising its disputed availability. Verified available and held quantities remain separate on other enrolled stock. Product fulfilment stays on the existing commercial order in Finance. Services may still carry stock. |
| Finance | Deep-linked sales pages request the authorised hub, list and selected document concurrently. The list and document render together instead of presenting a completed list above a second loading stage. Record actions link to the customer, preceding document or job where the server supplied a reference and the existing route is available. Existing totals, statuses, controls, currencies and scrollable Finance regions remain. |

The route catalogue, Wordmark asset, mobile dock, tenant switch reload, paid-provider boundaries and backend transactions are preserved. New relationship filters run against the existing authorised list. Unknown or foreign references return an unavailable view without revealing other records. No new workflow table, data source or browser persistence was introduced. Existing AI remains on its authorised surfaces. Customer detail does not send client-side record data into a new AI action.

## WEB-01 findings

Independently reproduced three failures on the accepted FE-03A checkout. All three were corrected within existing workspace ownership and derived assets. The unchanged targeted checks passed 15/15.

- WEB01-F01 — Restore `ds/layout.css` as the last stylesheet.
- WEB01-F02 — Regenerate the design catalogue from its workspace source.
- WEB01-F03 — Keep one canonical `today.priorities` tag. The separate operational heading uses explicitly marked English fallback.

[Accepted-baseline failure log](evidence/fe04/initial/web01-baseline.log) · [Candidate check](evidence/fe04/web01-current.log)

## Synthetic verification and screenshots

The journey suite passed 4/4. The workspace and dock selection passed 24/24. The preserved browser suite passed its route inventory, mobile Call readiness, RTL, and the targeted Finance scroll region axe check. Both desktop and mobile handoff passed. Stock operations passed in English, Hindi, Urdu and Arabic. Manifest and secret scanning passed. See [commands](evidence/fe04/commands.md) and [exact exit receipts](evidence/fe04/final-exits.txt).

The journey fixture tests service, product and hybrid workflows, command replay, staged rollback, historic configuration/location binding, role and tenant refusal, stale customer data after context invalidation and draft-only billing. It constructs a previously issued synthetic quote as fixture state, then exercises the real acceptance endpoint and downstream stages. No quotation issuance endpoint, delivery, invoice issuance, payment, live call, or external communication was used.

- [Desktop service CRM](evidence/fe04/screens/service-customer.png) · [Quotation](evidence/fe04/screens/service-quotation.png) · [Booking](evidence/fe04/screens/service-booking.png)
- [Job](evidence/fe04/screens/service-job.png) · [Workforce](evidence/fe04/screens/service-workforce.png)
- [Tablet light inventory](evidence/fe04/screens/product-inventory.png) · [Product fulfilment](evidence/fe04/screens/product-fulfilment.png)
- [Mobile hybrid enquiry](evidence/fe04/screens/hybrid-enquiry.png) · [Fulfilment](evidence/fe04/screens/hybrid-fulfilment.png) · [Finance draft](evidence/fe04/screens/hybrid-finance.png)

## Performance

The five 390px dashboard samples stayed at **0.017 CLS**. Finance worst CLS improved from **0.126 to 0.087**, while the median rose from **0.040 to 0.083** and missed the preferred 0.05 target. Median mobile Finance FCP fell from **340 ms to 292 ms**. Finance FCP increased at tablet and desktop widths. These are laboratory results. [All widths, transfer, long tasks and raw traces](evidence/fe04/performance.md)

## Remaining requirements

FE01B-O2 remains open for a separately authorised tenant accent persistence package under the existing [branding specification](evidence/fe03/branding-dependency.md). S4-O2 durable quotation idempotency, E19, C03 activation, C04/D2 valuation, provider and consent restrictions remain open. Full integrated, pinned-browser and native-device qualification remain separate. Newly added operational guidance uses English; existing English, Hindi, Urdu and Arabic shell/RTL coverage does not certify new copy localisation. The official public designation is **Faizan Sabir — Founder & CEO**, as approved at resumption. No Founder or public assets were changed. The Signature master amendment remains authoritative for product requirements.

The next independent package is subject to central coordination. FE-05 partial work, WEB-02 and FE-06 remain separate.

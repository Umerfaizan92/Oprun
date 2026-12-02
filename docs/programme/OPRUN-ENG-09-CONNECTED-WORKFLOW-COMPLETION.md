# ENG-09 connected ordinary business workflow

Verified baseline `6a333ffca49a48fdeb45e3629029139ab98c0fca` from the ENG-08 remote branch. ENG-01–ENG-06 engineering acceptance, ENG-07 isolated provisional acceptance and ENG-08 documentation closure are preserved. The [integration plan](OPRUN-ENG-08-OPERATIONAL-INTEGRATION-PLAN.md), [capability matrix](OPRUN-PRODUCT-CAPABILITY-MATRIX.md), [requirements register](OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md) and [reliability map](OPRUN-LONG-TERM-RELIABILITY-DEPENDENCY-MAP.md) define the existing route and release boundaries.

Tested executable `81e1a3095bec6099f4a5c695291d3753e81b4700`. The commit carrying this report is the publication on `codex/accelerated-connected-workflow-09`. [Changed-file inventory](evidence/eng09/changed-files.txt)

## Demonstrated gaps and corrections

| Baseline observation | Correction |
| --- | --- |
| Injecting a Finance line write failure still returned 201 from the existing enquiry-to-quote route. The enquiry transition and incomplete quote had already committed when formalisation failed. | Move the existing Finance formalisation hook inside the pipeline draft transaction. Failure now rolls back both the quotation and enquiry transition. A subsequent successful request creates one complete quotation under the existing Finance numbering and totals logic. |
| Both the Quotes route and Finance Sales documents existed. The quote card had no direct link to the matching Finance record and its approval guidance skipped the formal issuance step. The browser probe could not find a handoff. | Add a Finance-read-gated link to the existing Sales documents view, including the document UUID as a hash parameter. The existing Finance detail loader validates the shape and accesses the same authorised API. Keep existing navigation, editor, approval and issuance actions. |

The fixture work adds no route or schema. The pipeline still produces an enquiry-linked draft, and the existing Finance editor can revise its line items before approval. Narrow browser checks cover the corrected handoff at desktop and mobile widths. The three full journeys use authenticated application HTTP routes.

## Journey acceptance

- Each journey creates and approves workspace configuration from an interview answer, records a customer and enquiry, creates the enquiry-linked quotation, edits Finance lines, approves and formally issues the synthetic quotation, records revision-bound acceptance and confirms the C02 order.
- **Service** creates and binds an eligible booking, completes the work and records service fulfilment. The Finance draft contains one line and totals 5,500 cents.
- **Product** receives stock through the enrolled C02 writer, confirms the order, refuses service completion on the product anchor and records delivery. The Finance draft totals 2,200 cents.
- **Hybrid** refuses product fulfilment before binding the service booking. After recording independent service and product fulfilment, the two-line Finance draft totals 7,700 cents.
- Negative fixtures cover stale quotation and previously approved C01 revisions, cross-tenant lookup and commands, a demoted owner role, and partial quotation failure. Replays of confirmation and Finance drafting return the original results. Subsequent configuration approval preserves the earlier location and revision bound into commercial lines. Quotation, customer and enquiry associations remain intact. All invoices stop in unissued draft state with no payment records.
- The accepted synthetic C02 installer is used only on a fresh already-running test database. No populated database is restarted or migrated. The production populated-schema startup fence remains active.

## Verification

Baseline's existing onboarding and C02 selection passed 5/5. The new rollback assertion failed on the baseline with 201 instead of 500. The baseline browser lacked the new quote-to-Finance link. Early candidate runs surfaced two incorrect fixture expectations, 200 for a C01 approval that returns 201 and 403 for a cross-tenant C02 lookup that conceals existence with 404. Those outputs and corrected runs are preserved. [Baseline and candidate evidence](evidence/eng09/)

On each of Node 22.22.0 and 22.23.5, the combined journey, historical C02, onboarding, C01 and Finance selection passed 20/20. The browser handoff passed at 1280 px and 390 px on both runtimes. Manifest verification and secret scanning passed.

The functional browser uses Playwright with the recorded system Chromium executable. This is focused navigation evidence. The pinned browser and full acceptance profiles were not executed. Durable `/tmp` remained below the 512 MiB full-qualification minimum. [Exact launcher](evidence/eng09/verify.sh)

## Remaining release restrictions

C03 regulated eligibility, registry and reviewer capabilities retain their fences. C04 synthetic calculations and C05 dispatch are outside this integration. E19 legacy stock idempotency remains open. This workflow exercises enrolled stock only. D1, programme D2, P1 and P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11, hosted CI and provider approval gates remain open. No main merge, deployment, live send, payment or issuance of a real invoice was performed.

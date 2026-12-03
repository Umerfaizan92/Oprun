# IND-02 service scheduling and workforce controls

Verified IND-01 baseline `97c471df63b9bca28c8ccb380ab02d18c92d780a`. Isolated branch `codex/ind02-service-scheduling-workforce-20261203`. No conflicting reservation appeared in the checked refs and coordination records. Tested commit `f4735760fa8611f0ecf131d92550cf3e2bc29737`, with runtime correction `0372e23a5f16613891c1b3bc8dc1bdfd33dd9837`. The publication commit containing this report adds documentation and evidence. Its exact verified SHA is supplied in the remote handover.

## Lifecycle and correction matrix

| Stage | Delivered and verified | Remaining |
| --- | --- | --- |
| Accepted quote to booking and job | Existing pipeline now uses the BE-01 tenant/actor/operation-scoped command receipt for keyed booking. The accepted state and revision are checked under the transaction. Booking and work order commit with the receipt. Same-key lost-response retry returns original IDs, conflicting keys/inputs fail, and foreign resource requests are refused. The normal booking form retains the key for an unchanged retry. | Unkeyed and alternate/public booking routes retain their original semantics. Post-commit notification recovery and production multi-instance qualification remain open. |
| Time and duration | The existing ISO-offset contract normalises start time to UTC and preserves estimated elapsed duration and exact quote cents. Worker conflict handling uses half-open overlap for measured intervals. Same start and a start inside another known interval conflict even when one duration is absent. No end time is invented for unknown duration. The fixture includes an offset transition input, overnight conflict and adjacent boundary. | Explicit organisation/site time entry, ambiguous local DST times, per-site working hours and independently qualified working calendars remain open. |
| Offer and acceptance | Offers cannot overwrite an allocated, completed or cancelled work order. Acceptance rechecks active worker, membership and user, job state and expiry inside the write transaction. It checks existing work-rights logic, explicitly unavailable/on-leave/day-off state and committed assignments of the same tenant account. Concurrent overlapping accept requests produce at most one accepted offer. | Full eligibility at all writers, location-specific allocation grants, supervised reassignment and cancelled-offer history remain open. |
| Completion and Finance draft | Existing work-order authorisation and ENG-09 workflow regressions exercise job completion and unissued draft handoff with exact cents, source linkage and replay. | Qualified partial service completion, additional-work approval, cancellation after work starts, rescheduling and dispute policy are not implemented in this checkpoint. |
| Workspace | Pinned Chromium exercises an actual populated owner quote at desktop and mobile sizes, drops a committed HTTP response, then proves the unchanged retry reuses its key and leaves one booking. | Representative manager, employee and contractor browser journeys, availability calendar, cancellation and reassignment navigation are still open. |

## Operating site and permissions

Approved C01 revisions and existing C02 service attribution retain the tenant-qualified operating site and historical revision. The booking job address remains a customer service destination. Free-text booking addresses do not select an operating site, grant worker authority or alter a commercial line's frozen site. The route accepts no foreign site-selection field. IND-01 evidence already proves owner-approved multiple, mobile, online and premises locations and tenant qualification. IND-02 adds no direct ordinary booking-site selector or independent temporary-site approval. Dedicated site-specific assignment grants, job history across supported site changes and physical stock locations need separately bounded work.

Existing owner/admin/manager offer roles and worker-specific offer response rules remain in force. The regression exercises manager refusal on an allocated job, an employee actor's own offers, explicit availability boundaries, membership suspension, and no state change for rejected offers. It does not grant job or finance access to new roles. Employee/contractor access remains subject to existing role and assignment checks. Private C03 evidence, professional eligibility, ACT-LT, V-10 and V-11 remain gated. No AI dispatch or external communications were activated. Recommendations cannot override the new persisted-boundary conflict checks.

## Reproduction and verification

On the accepted runtime, a keyed retry returned 409 after a successful booking and two overlapping offers could both be accepted. Original probes, the fixture correction for missing created-by and work-rights fields, and the confirmed baseline failures are retained. The final regression validates concurrent HTTP commands under one real application process. SQLite immediate transactions protect the changed writers. Cross-instance and all-writer production qualification remain open.

```bash
TMPDIR=/dev/shm node --test scripts/{ind02-scheduling,pipeline,workorder-runtime-auth,be01-command-integrity}.test.mjs qa/programme/eng09-connected-workflow.test.mjs
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node scripts/ind02-booking-browser.mjs
```

Focused checks passed 12/12 on each supported Node version. Pinned Chromium 151.0.7922.34 passed both owner browser runs. TAP and browser receipts are in evidence/ind02. Durable scratch had 9,007,104 available bytes against the 536,870,912-byte minimum. No full qualification or hosted CI ran.

The changed application files are src/server.js, src/pipeline.js and saas/workspace-pipeline.js. Verification additions are scripts/ind02-scheduling.test.mjs and scripts/ind02-booking-browser.mjs. Publication adds this report and its evidence directory, updates both programme registers and regenerates SHA256SUMS.txt.

Recommended next assignment is IND-03 site-specific product inventory, reservations and fulfilment. Use independently approved stock-location IDs and movement ownership, and preserve C02 immutable history and D2. Keep all BE, D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and release gates open. Founder, AI Workforce and Showroom remain unpublished.

[IND-01 operating profile evidence](OPRUN-IND-01-ADAPTIVE-BUSINESS-OPERATIONS-COMPLETION.md) · [IND-02 receipts](evidence/ind02/)

# IND-06A service operations runtime integration

| Checkpoint | Value |
|---|---|
| Accepted IND-05 base | `0d2481817535023680fb9631f400e5079ac96d58` |
| Tested runtime and successor test | `a963527f746131593881e873dece422b03b1a329` |
| Publication branch | `codex/ind06a-service-runtime-integration-20261203` |

This bounded candidate changes the application pipeline and existing Bookings workspace. It preserves earlier programme records and release gates. The documentation publication provides the durable continuation checkpoint.

## Runtime, compatibility and permissions

| Operation | Runtime disposition and verification |
|---|---|
| Site selection and creation | The quote booking route accepts an optional current C01 activity, pack, revision and location ordinal. The server lists reported mobile and premises locations from owner-reviewed ordinary service context. It rejects stale revisions and inconsistent C02 service-line attribution. The operator selects a site separately from the customer job address. |
| Historical compatibility | The additive nullable booking snapshot keeps existing site-less bookings site-less. Historical site attribution and C02 configuration lineage remain distinct from the rescheduled time. No backfill or default site. |
| Time | Site selection and rescheduling require an explicit offset in the workspace. The API stores the exact instant in UTC. Existing legacy booking inputs remain accepted. No missing duration is manufactured. Working hours and IANA zone validation are still open. |
| Rescheduling | The Bookings form uses an expected revision and a durable command key. Only future, awaiting-allocation jobs with no offer history can be rescheduled. The booking, job, schedule audit and command receipt are updated in an immediate transaction. The quote, amount, duration, address and site snapshot are preserved. |
| Permissions | Existing jobs create/edit permissions apply. Site selection and rescheduling additionally require an active tenant owner. The transaction rechecks current role and membership even for replay. The package adds no manager site grants or worker access. |
| Existing lifecycle | Booking, offering, acceptance and completion continue using existing routes and IND-02 guards. Reassignment, commencement and cancellation remain outside the new controls. |
| Financial boundary | The legacy Pipeline invoice-draft path now uses the IND-04 consolidated billing guard before explicit service binding, closing the parallel path. No new issuance, payment, refund or fees. |

## Verification

- The [baseline receipt](evidence/ind06a/baseline.tap) records the missing site-list route on accepted IND-05. The focused successor uses the actual Express pipeline route installer and an in-memory SQLite database. Its identity and staff access middleware are synthetic, with real pipeline owner and membership checks executed. Qualification does not extend to full application authentication.
- [Node 22.22.0](evidence/ind06a/v22.22.0.tap) and [Node 22.23.5](evidence/ind06a/v22.23.5.tap) each passed the focused route test and workspace syntax check. Assertions cover foreign tenant, manager refusal, stale or regulated site, inconsistent commercial scope, concurrent same-key replay on one process, stale scheduling revision, changed keys, demoted replay, worker offer refusal, exact time and amount preservation and pre-binding draft refusal.
- Durable capacity remained below 512 MiB. The sparse qualification checkout did not support the full application and populated pinned Chromium journeys. No independent SQLite connection, multi-instance, working-hours or DST qualification is claimed.

## Remaining implementation dependencies

| Affected area | Blocker and next acceptance action |
|---|---|
| Booking permissions and workforce routes | Decide durable site grant policy and reconciliation for historical site-less jobs. Extend the existing staff authority model and run direct route and browser tests for managers, assigned employees and contractors, including revocation during allocation. |
| Calendar and availability | Agree site IANA timezone and working-hours schema. Add calendar filtering and interval checks to the existing booking and workforce transaction boundaries. Verify overnight, adjacent, unknown duration and DST folds and gaps against real routes. |
| Offered and allocated bookings | Agree notice-free reassignment and cancellation semantics and persist an explicit commencement signal. Qualify transactional offer invalidation, worker acceptance races and retained assignment history before expanding actions. Work started or incurred commercial obligations require separate recovery decisions. |
| Finance | Run a completed service through the existing unissued draft with source and amount assertions, and repeat hybrid gating in the full application. |
| Browser and concurrency | Reuse production middleware, schema and pinned browser once storage permits. Verify populated owner, manager and worker desktop/mobile journeys and independent SQLite contention before multi-instance qualification. |

## Publication inventory and continuation

Runtime files are `src/pipeline.js` and `saas/workspace-pipeline.js`. The successor is `scripts/ind06a-pipeline-runtime.test.mjs`. Publication adds this report, three receipts, both programme register updates and the checksum update. Changed manifest entries were verified in the sparse checkout. An independent full manifest pass remains open.

Resume from the verified remote branch after Central review. IND-06B can follow for inventory runtime integration under separate ownership. Retain the service scheduling follow-ups, legacy stock reconciliation fences and all BE/IND regulatory, privacy, financial and release gates.

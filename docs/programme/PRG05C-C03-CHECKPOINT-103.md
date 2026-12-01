# CP103 · C03 engineering consolidation and remaining delivery plan

## A–B. Acceptance, central exception and provenance

CP103 starts from independent CP102 `69281f87b2ed3ee06aaca67363d77307d9a69e82`, descended from CP101 publication `dc72d66d7de47457912f30437afdf8446128357b` and accepted runtime `8194202167174eeed49a52274353af42a0cab622`. The CP102 record accepts A1–A3, A4 service enforcement and A4-SQL-01 through -03. Established verification passed **73/73 plain and 74/74 with manifest** on Node 22.22.0 and 22.23.5. The initial second-runtime plain verification had an environmental port collision and passed on repeat. The strict durable result was **3/4**, with one failed race run. Central accepts this exception solely for closure of the bounded, disabled engineering assignment. Identity activation remains prohibited. Existing accepted runtime, schema and deployment paths are byte-identical to CP101, and all original evidence remains on the branch. [CP102 acceptance](CLAUDE-PRG05C-C03-CHECKPOINT-101-FINAL-SQL-ACCEPTANCE.md) · [CP101 publication](PRG05C-C03-CHECKPOINT-101.md) · [CP102 measurements](evidence/c102/)

## C. Mandatory activation blocker ACT-LT

| Requirement | Registration |
| --- | --- |
| ACT-LT | Intermittent identity transaction lock-duration and ordinary-write availability |
| Owners | PRG08 for operational recovery, writer governance and durability coordination. O4 for real-media concurrency and availability qualification. A separately authorised implementation owner may be assigned after qualification evidence is reviewed. |
| State | Open. Blocks any worker identity activation. The 3/4 strict durable verdict remains failed as a gate. |
| Observed | CP101 `closeRoster` approximately 73.3 ms and `stage` approximately 70.5 ms. Two concurrent material worker updates failed after the existing 50 ms busy timeout. CP100 diagnostic calls reached approximately 100.2 ms and 68.9 ms with two attributable racer failures. Those diagnostics are separate from the four-run gate. |
| Interpretation | No CP101-specific regression was demonstrated. Root cause remains unresolved. Absence of ordinary unrelated-writer failures elsewhere does not erase the material-writer failures. |
| Exit criteria | Independent qualification on intended media and approved writer configuration, including material and unrelated concurrent writes. Preserve existing 50 ms busy timeout and the existing latency, zero attributable failures, zero unrelated invalidations and integrity criteria. Identify or bound the long-tail mechanism with evidence, record the qualified load envelope and obtain explicit activation approval. |

No new benchmark or correction is part of CP103. CP102's raw, strict and diagnostic results remain the authoritative measurements. [CP102 gate and diagnostics](CLAUDE-PRG05C-C03-CHECKPOINT-101-FINAL-SQL-ACCEPTANCE.md#j-final-bounded-durable-regression)

## D. Consolidated C03 delivery register

CP076 defines the original A–F sequence. CP077/CP078 narrowed and accepted A, CP079/CP080 established the private B foundation, CP081/CP082 accepted v3 hardening within its private-service scope, and CP097–CP102 separately built and accepted the disabled identity service. The identity work did not complete C, D, E or F. C03-01–15 remain the design and acceptance identifiers. [Original plan](PRG05C-C03-CHECKPOINT-076.md) · [Slice A acceptance](CLAUDE-PRG05C-C03-SLICE-A-ACCEPTANCE.md) · [Slice B acceptance](CLAUDE-PRG05C-C03-SLICE-B-ACCEPTANCE.md) · [V3 hardening acceptance](CLAUDE-PRG05C-C03-V3-HARDENING-ACCEPTANCE.md)

| Slice | Verified repository status | Remaining boundary |
| --- | --- | --- |
| A · Private evidence metadata | Implemented and independently accepted in bounded scope. `src/c03-evidence.js` implements owner command and single-record reads; the explicit C03 installer and startup validators live in `src/c03-schema.js`. | No listing/discovery or owner evidence register was found on these routes. A populated schema fails the startup fence pending approved writer cutover. Metadata is an unverified declaration or submission. |
| B · Private review and authority history | `createC03ReviewService(db, authorize)` exposes internal `execute`, `inspect`, `recuse`. The grant, conflict/recusal, authority-period and immutable revision/receipt foundation is independently accepted within private scope. | Verifier-facing routes, verification decisions, official-source applicability, conflict clearance and review activation are deferred. Institutional or statutory verification authority is unsupported. |
| Worker identity through CP102 | Implemented and accepted for disabled engineering. The isolated installer, service, publication, decisions, accounting and SQL guards are in the three `src/worker-identity*` files. | ACT-LT and remaining gates block activation. Representative claims are unsupported and fail closed. |
| C · Evidence management and review interface | Owner metadata routes exist. A dedicated owner register, editor and history interface is not implemented in the accepted tree. Existing workforce UI does not establish this capability. | Start with owner metadata management in isolated fixtures. Reviewer actions, attachments and activation stay outside this increment. |
| D · Licence/evidence requirement registry | Design and research evidence only. The proposed C03 requirement registry was excluded from the installed slice. | Authoritative source/scope policy, provenance and effective dates, versioning, tenant access, two-person publication review and supersession are still required. |
| E · Shadow eligibility | Deferred. Existing allocation behaviour and synthetic identity decisions are distinct from a C03 eligibility evaluator. | Pure assessment and explanatory shadow comparison need approved requirements and evidence. Operational assignment effects require separate authorisation and regulatory sign-off. |
| F · Attachments and provider dependencies | Generic file safety and storage code exist. No accepted C03 attachment workflow or active verification provider integration is established. | P1/D1, subject binding, scan/quarantine, secure storage and restoration, per-download authority, provider contract review and readiness. Until then, attachments and provider verification are unsupported by C03. |

## E–F. Proposed next assignment · Slice C owner evidence register

**Authorise only an isolated, owner-facing metadata interface.** Deliver a discoverable register, create form, record details with revision history, and a revision form. Keep it unavailable in normal deployment until the populated-schema startup and writer cutover dependencies are separately resolved. A test worker fixture can supply synthetic C03 data through the existing explicit installer and authenticated owner context. This assignment adds no reviewer UI, regulated eligibility, automated matching, attachment handling or provider action.

Existing service contract (source `src/c03-evidence.js:67–180` and `src/server.js:6454–6468`):

- `createC03EvidenceService(db).execute(identity, key, payload, authorize)` handles `create` and `revise` through `POST /api/saas/c03/evidence`. The route requires an active owner and UUID idempotency key. Creation checks the current approved configuration revision, subject and tenant, and activity/location scope. Archived or inactive subjects are refused for new worker evidence. Revision requires `expectedRevision` and appends history rather than overwriting.
- `createC03EvidenceService(db).read(identity, id, revision, authorize)` serves `GET /api/saas/c03/evidence/:id`, optionally with a positive integer `revision`. This supports details and direct revision retrieval by known ID. Neither route enumerates records. The route middleware derives tenant and actor from the authenticated session and rechecks membership, absolute session age and plan lock. The service rechecks active owner membership.
- Smallest backend addition: a bounded, tenant-filtered owner-only list operation and explicit route using the same authorization and no-store responder. Return an allowlisted summary and stable cursor. Detail already provides the revision number, so browse older immutable revisions through existing GET without adding a bulk history or export endpoint. Keep list and detail private and refuse malformed pagination or cross-tenant worker scope. Any new route must be separately inventoried and independently reviewed rather than changing F6 historical assertions.
- Components: owner navigation entry available only when the private feature is enabled, paginated register for organisation and authorised worker subjects, current subject/configuration selection, create and revise forms, detail/history panel, conflict recovery and empty/unavailable states. Show uncertain jurisdiction and dated metadata without implying that evidence is verified or that a worker may perform a regulated task.
- Localisation: follow existing keyed workspace copy and locale selection conventions, using `saas/workspace-interview-copy.js` with `saas/workspace-interview.js` and the established workspace translations as references. Cover English, Hindi, Urdu and Arabic with English fallback, RTL and responsive views. Keep API codes separate from translated labels.
- Privacy: reuse bounded and masked fields only. Avoid raw identifiers, credentials, uploads and unrestricted notes. Keep condition codes and other sensitive detail out of list summaries, local storage, telemetry, broad audit payloads, search, AI and ordinary exports. Use the existing append-only audit chain and revision receipts, with a minimal event for any newly approved access-audit requirement. A new list must not leak existence through per-role counts or foreign identifiers.

## G. Dependencies, acceptance and programme sequencing

**Slice C independent acceptance.** Verify owner discovery, create, revise and revision readback in actual authenticated isolated application routes. Cover foreign tenant and worker IDs, former and inactive memberships, locked plans, expired sessions, unauthorised roles, stale revision, same-key replay and conflicting retries, immutable prior evidence, no-store headers, sensitive-field exclusions and direct API probing. Verify existing startup fences and F6 plus any separately reviewed successor. Exercise all supported languages, fallback, RTL and desktop/tablet/mobile. Run accepted C01/C02/C03 regressions on both required Node versions. Evidence remains an unverified owner declaration or submission. C03 licence registry is unnecessary for this metadata-only increment. Binding requirements or verification guidance to actual activity and jurisdiction depends on D and separately verified sources.

**Programme order.** Preserve C03 then C04–C11 under the existing separate allocations. Readiness below identifies work that does not need identity activation. It grants no implementation authority or reassignment. Codex owns the proposed C03 implementation only after central authorisation, and Claude retains independent acceptance.

| Package | Ordinary work separable from worker identity activation | Preserved boundary |
| --- | --- | --- |
| C04 tax and commerce | Draft finance records, reconciliation and corrections subject to its own finance approval. | D2 purchase evidence/valuation, tax classes and accountant-reviewed rules remain separate. No lodgement or provider action. |
| C05 marketing | Draft campaigns and owner consent/suppression design under separate authorisation. | Sending, channel operation and provider rights retain approval gates. |
| C06 health | Ordinary administrative scheduling can use existing general workflows. | Clinical records, claims and practitioner/site rules require regulatory validation. |
| C07 NDIS | Ordinary bookings and job administration remain separable. | Participant-specific, incident, screening and claiming workflows remain separately gated. |
| C08 property trust | Ordinary CRM and quotes can proceed under the existing scope. | Trust balances, receipts, disbursements and reconciliation require separate legal/accounting approval. |
| C09 licensed trades and food | General templates and unregulated administrative work are separable. | Licence and supervision support depends on source-verified C03 requirements and local review. |
| C10 integrations | Manual prerequisites and approval planning are separable. | Provider contracts, authorisation and sandbox verification remain required before provider operation. |
| C11 international | Language, locale and currency presentation can be designed independently. | Regulated activity is unsupported without jurisdiction-specific validation. |

PRG06's final archive and GitHub readback close the research-artifact preservation gap. They provide provenance for planning rather than regulatory evidence or provider permission. The separate archive was retrieved at branch head `f37f3555d5bdbc3a99bfadb71f6c473e244bc073`, which records archive publication `897106eadcb76712ce8bad662b19232448b82014`. CP046–CP052 retain their approved source scope. The Master Owner Requirements document remains a separate preservation assignment. [Delivery readiness register](PRG06-PRG05C-CHECKPOINT-046.md) · [Accepted PRG06 archive](https://github.com/Umerfaizan92/Oprun/blob/f37f3555d5bdbc3a99bfadb71f6c473e244bc073/docs/programme/PRG06-FINAL-ARCHIVE-ACCEPTANCE.md)

Open gates are D1 production authentication and trusted writers, D2 purchase tax and valuation, P1 privacy/deletion/retention/staging cleanup, PRG08 recovery/custody/reconciliation/durability, O4 infrastructure and larger-workforce qualification, E19 legacy stock idempotency, ACT-LT, V-10 human review quality and V-11 complete real-route writer coverage. V3-1, V3-2, H-1, L-1 and instrumented migration remain on the programme register. Representative claims remain unsupported and fail closed. Production activation remains prohibited.

## H. Exact changed-file inventory

- Added `docs/programme/PRG05C-C03-CHECKPOINT-103.md`.
- Appended CP103 closure, ACT-LT and the next-slice decision gate to `.claude/project-memory/PROGRESS.md`.
- Updated `SHA256SUMS.txt` with the established generator.

CP103 ran source and ancestry comparisons, manifest verification, secret scanning and whitespace validation. No new application, browser or performance tests were run.

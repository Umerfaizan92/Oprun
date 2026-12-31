# Oprun outstanding requirements register

Status is assessed at accepted CP109. Accepted work remains closed within the recorded scope. Historical `PENDING_TASKS.md` and acceptance records remain the detailed references for original task IDs and closure evidence. This register groups unresolved deliverables and their activation limits. It does not allocate implementation or approve release.

| Area | Status and next requirement | Gate and source |
| --- | --- | --- |
| C01 and C02 | Accepted bounded activity and commercial workflows. Continue ordinary permitted operations. Inventory, financial and product review deferrals remain open. | C02 CP075 and CP076. D2 purchase tax and valuation, E19 legacy stock idempotency, E5, E17, E18 and registration timezone follow-ups. Previous-billing, deposit, invoice-level payment, customer-credit and historical tax exclusions remain. |
| C03 evidence A, B and C1 | Accepted bounded private engineering. A and B private metadata/review foundations and C1 owner register stay within their accepted boundaries. Reviewer-facing C, attachment access and verification remain pending. | CP076, CP103, CP107. Preserve V3-1/V3-2, H-1/L-1, instrumented migration and CP105/R-107-1/R-107-2. P1-C03-EXPORT remains open. |
| C03 identity and D1 registry | Implemented and accepted while disabled. CP109 closes synthetic D1 only. Future source custody, provenance and legal applicability, durable publication/withdrawal, two-person platform authority and audit remain pending. | CP102/103 and CP109. D1, P1, PRG08, ACT-LT, O4, V-10, V-11. CP102 strict durable gate is 3/4. No representative claims. |
| C03 shadow and providers | Pending. Define approved applicability and explainable shadow assessment before operational eligibility. Attachments, regulatory provider verification and allocation integration are blocked. | CP076 C03-01–15 and CP108/109. Security, consent, sector sign-off and independent release qualification. |
| C04 tax and commerce | Ordinary draft finance exists. Tax rules, scope, precision, reconciliation and purchase valuation remain partial or pending. | CP046/048, D2, PRG03. Certified accounting and lodgement blocked. |
| C05 marketing | Existing drafts and human approvals. Consent, suppression, channel isolation and verified sending remain partial. | CP046/048 and provider approval. Live sends blocked. |
| C06 health | Ordinary scheduling exists. Clinical records, practitioner/site rules and Medicare, DVA or insurer claiming pending. | CP046/049, legal and provider validation. Regulated operation blocked. |
| C07 NDIS | Ordinary bookings exist. Participant-specific data, registration, screening, incident and claim workflows pending. | CP046/049, regulator and provider acceptance. |
| C08 property trust | Ordinary CRM and quotes exist. Segregated ledger, trust receipt/disbursement, AML scope and reconciliation pending. | CP046/049, specialist and accounting approval. |
| C09 trades and food | Ordinary templates exist. Licence classes, local authority, supervision, food and liquor decisions pending. | C03 verified source and jurisdiction review, CP046/047/049. |
| C10 integrations | Adapters and manual prerequisites partially implemented. Verify each approved provider and sandbox contract, webhook and replay semantics. | CP050–052, T-053/T-055/T-057/T-072/T-242, PRG08. Authorised staging evidence required. |
| C11 international | Country profile, language and currency presentation exist. Jurisdictional rules, residency and supported fiscal semantics pending. | CP046/049. Regulated international operations unsupported. |
| Integration security and reliability | Partial. Platform versus subscriber OAuth selection, account binding, rotation, stale callbacks, trust of webhooks, degraded dependency state and restore evidence remain qualification work. | CP050–052, T-067/T-068/T-073, PRG08 integration verification. |
| Operator console and platform | Implemented administrative interfaces and scoped checks. Platform role/permission review, safe delegated support, audited production operations and incident access remain release qualification. | Operator navigation and control matrices, PRG04, PRG08. |
| AI and human workforce | Partial. Existing human approval and agent controls retain scope. Verify workforce isolation, approval attribution, model/provider limits and safe failure. Further regulated checks depend on C03. | PRG05, CP103, CP107, CP109, V-10/V-11. |
| Premium frontend and accessibility | Partial. Keep accepted workspace and localisation behaviour. Resolve accessible-name and keyboard issues, mobile/RTL refinements and performance budget through dedicated work. | T-037/T-236/T-258–262 and CP105/107. Store signing and device approval remain independent. |
| Cloud and scalability | Partial. Persistent storage, backup, monitoring and worker-process designs exist. Operational proof, capacity, scheduling isolation, queue recovery, region and infrastructure selection remain open. | PRG08, O4, ACT-LT, T-048/T-060/T-241/T-245/T-253/T-264. |
| Commercial controls, usage and credits | Partial. Plans, entitlements and approval surfaces exist. Preserve precision, refunds, metering and provider-spend boundaries. Verify credits, reconciliation and upgrade controls with independent financial acceptance. | PRG03/04, T-057/T-271/T-272/T-274, PRG08 refund plan. |
| Licensing, compliance and release | Production-blocked. Verify licence, regulatory and provider authority by surface. Preserve consent, tenant isolation, P1 rights and staged release, including Android/iOS signing where applicable. | PRG06 research inventory and accepted archive, T-076/T-240, PRG08. Master Owner Requirements preservation remains separate. |

**Cross-cutting open dependencies** D1 production authentication and trusted writers; D2 purchase tax and valuation; P1 privacy, deletion and retention; P1-C03-EXPORT; PRG08 recovery, custody, reconciliation and durability; O4 infrastructure qualification; E19 legacy stock idempotency; ACT-LT identity transaction availability; V-10 review quality; V-11 complete real-route writer coverage.

[CP109](CLAUDE-PRG05C-C03-SLICE-D1-ACCEPTANCE-109.md) · [CP103](PRG05C-C03-CHECKPOINT-103.md) · [Research register](PRG06-PRG05C-CHECKPOINT-046.md) · [Release gates](PRG08-PRODUCTION-READINESS-2026-11-28.md) · [Detailed tasks](../../.claude/project-memory/PENDING_TASKS.md)

## ENG-06 integration dispositions

- C04 ordinary commerce (ENG-03) and the durable C03 registry (ENG-04 Boundary A) are provisionally accepted as isolated synthetic engineering. Production tax rules, accountant authority, programme D2 valuation, C03 platform authority and custody, formal applicability and operational integration remain open.
- ENG-01, ENG-02 and ENG-05 are finally accepted as engineering following SEC-02. Hosted CI and full dual-runtime qualification of the combined ENG-06 executable (73/73 and 74/74) remain open. The durable scratch minimum remains 512 MiB.
- CP108's historical isolation assertion and the ENG-04 contracts 11/12 receipts are retained. The proposed ENG-06 successor covers both registries and the C04 foundation, with negative fixtures for deployment references. Its disposition requires independent acceptance.
- Historical OAuth migration, legacy shared transport authority, provider account-version custody, historical payment reconciliation, notification recovery, callback configuration, provider sandbox and multi-instance refresh qualification, backup custody and restoration remain open. All cross-cutting dependencies above are carried forward.

### SEC-02 observations

| ID | Open observation | Disposition |
| --- | --- | --- |
| S2-O1 | Starting a test server on a chosen free fixed port times out because IPC readiness requires port 0. No current test relies on a free fixed port. | Non-blocking harness observation. |
| S2-O2 | A differently sized verified second payment fails amount binding and creates no operator review record. | Historical payment reconciliation. |
| S2-O3 | Payment attempts flagged for review have no in-app resolution workflow. | Existing payment reconciliation work. |

All three are deferred from ENG-06. [SEC-02](CLAUDE-SEC02-TARGETED-SECURITY-CLOSURE.md)

### SEC-03 observations

| ID | Open observation | Disposition |
| --- | --- | --- |
| S3-O1 | The CP108 isolation successor scans tracked deployed files only. An untracked file and a string-concatenated dynamic import (`'c03-requirement-' + 'registry-d2.js'`) are not detected. Committed files are scanned, and route inventory and functional isolation tests remain. | Non-blocking static-guard limitation. |
| S3-O2 | The D2 ledger's SQL specification checks rely on the connection registering `registry_valid_spec`. A connection without it cannot write, but a writer holding the file can register a permissive function and append a non-canonical draft. Publication and withdrawal still require the exact draft and publication content. | Trusted synthetic writer boundary. Production custody under D1 and PRG08. |
| S3-O3 | D2 author cancellation requires the author to have drafted some revision in the stream, not necessarily the pending draft. | Production role policy decision. |
| S3-O4 | C04 snapshots with `accountingBasis: 'unresolved'` are still calculated as `reviewed_fixture`. Only registration and line classification fail closed. | Programme D2 and accountant authority. |
| S3-O5 | The D2 date validator accepts years below 1000 (for example `0999-01-01`). | Non-blocking validation refinement. |

[SEC-03](CLAUDE-SEC03-CONSOLIDATED-ENGINEERING-ACCEPTANCE.md)

## ENG-07 C05 bounded engineering

The consent and approval fixture models private synthetic evidence, suppression, exact-content approval and readiness. C05 live consent intake, sender and provider qualification, jurisdiction and telemarketing controls, recording, production role and queue integration remain open. ENG-07 awaits central engineering acceptance.

## ENG-08 operational readiness

The [integration plan](OPRUN-ENG-08-OPERATIONAL-INTEGRATION-PLAN.md) and [capability matrix](OPRUN-PRODUCT-CAPABILITY-MATRIX.md) identify existing application integration seams and release prerequisites. Existing guards, isolated foundations and provisional C05 acceptance are preserved. The GEM-02 source package is ready for review. The complete original Master Owner Requirements document remains unavailable and requires separate preservation. Hosted CI, provider qualification, SEC-02 and SEC-03 observations, and all activation and release dependencies retain their existing dispositions.

### SEC-04 observations

| ID | Open observation | Disposition |
| --- | --- | --- |
| S4-O1 | A failed quotation transaction returns Express's default HTML 500, not the JSON error envelope. The body is generic in production and shows a stack trace in test mode. Pre-existing for thrown errors. | Non-blocking error-handling refinement. |
| S4-O2 | Creating a quotation from an enquiry takes no idempotency key. A double submission creates two numbered quotations; re-quoting a quoted enquiry is allowed by design. | Non-blocking; consider a command key before production. |
| S4-O3 | Browser qualification used Chromium revision 1243 (158.0.8127.36) aliased as the Playwright-pinned revision 1234, which is not installed here. | Hosted CI and browser pin qualification. |

[SEC-04](CLAUDE-SEC04-CONSOLIDATED-OPERATIONAL-ACCEPTANCE.md)

### Signature Cinematic frontend programme

The [owner-approved Signature amendment](OPRUN-SIGNATURE-CINEMATIC-MASTER-IMPLEMENTATION-AMENDMENT.md) preserves the FE-02–06 and WEB-01–04 delivery sequence, prominent mobile calling, complete AI workforce identity and introduction coverage, approved public demonstrations and verified claims. Founder preparations use Faizan Sabir and remain asset- and publication-gated. Neither original Founder image nor original GEM-02 V1/V2 has been recovered in FE-01B. The [FE-01B completion report](OPRUN-FE-01B-PREMIUM-FRONTEND-IMPLEMENTATION.md) records evidence, the mobile Finance keyboard issue and the subscriber accent control dependency. Existing activation and release gates remain open.

### FE-02 Signature navigation

The [FE-02 completion report](OPRUN-FE-02-NAVIGATION-AND-MOBILE-EXPERIENCE-COMPLETION.md) records the proposed central acceptance of the shared navigation and mobile Call readiness entry. FE01B-O1 has focused correction evidence. FE01B-O2 needs reconciled accent persistence and owner authority. FE01B-O3 has comparative laboratory evidence and leaves production performance and native device qualification open. Adopt the new dock assertion only after central review of the preserved historical test and successor. S4-O3 and all existing release dependencies carry forward.

### FE-03 Adaptive Intelligence

The [FE-03 completion report](OPRUN-FE-03-ADAPTIVE-INTELLIGENCE-COMPLETION.md) records the bounded adaptive dashboard, Guided setup and subscriber AI work. FE02-O1 has a mandatory current dock successor plus the full pinned original. FE02-O2/O3 retain measured mobile performance evidence and release qualification. FE01B-O2 remains open with a bounded owner-controlled tenant branding specification. The internally registered platform workforce remains separate from subscriber capabilities. Full accessibility, pinned-browser S4-O3, native devices, hosted CI, all original media and identity deliverables, and existing activation gates carry forward.

### FE-03A Mobile stability

The [bounded correction and matched traces](OPRUN-FE-03A-MOBILE-STABILITY-COMPLETION.md) establish 0.017 mobile Dashboard CLS in five matched runs. Finance CLS retained a 0.040 median with greater individual variance. First-paint and wider-viewport long-task findings remain open for integrated qualification. The correction is submitted for central acceptance. No release gate, native-device, pinned-browser or owner-accent dependency is closed here.

### FE-04 connected operations

The [FE-04 completion report](OPRUN-FE-04-CONNECTED-BUSINESS-OPERATIONS-COMPLETION.md) records bounded record navigation, Finance rendering, synthetic workflow evidence and the three workspace baseline assertions corrected from WEB-01. Mobile Finance's worst sampled CLS fell below 0.10. Its median stayed above the preferred 0.05 and wider Finance FCP regressed. Integrated performance qualification stays open. FE01B-O2, S4-O2, E19, existing provider and activation dependencies, and all previously reserved programme work remain open. Central confirmed **Faizan Sabir — Founder & CEO** as the official public designation. FE-04 made no public Founder or portrait changes.

### INT-01 frontend consolidation

The [INT-01 integration](OPRUN-INT-01-FRONTEND-CONSOLIDATION-COMPLETION.md) preserves FE-06 and the accepted WEB-01→WEB-02 lineage. Full primary-runtime verification and the pinned browser remain blocked by local preflight. FE04-P01 (preferred Finance median CLS), FE04-P02 (wider Finance first paint), FE06-P01 (mobile provider heading), and earlier performance findings remain tracked. The public reveal observation, historical CP108 and dock successor dispositions remain preserved. Founder and AI workforce publication approvals and all security, commercial, infrastructure and release gates are open. FE-05, WEB-03 and WEB-04 remain pending.

### FE-05R communications and media

The [FE-05R engineering package](OPRUN-FE-05R-COMMUNICATIONS-MEDIA-COMPLETION.md) is submitted for central review. Full integrated qualification still requires durable scratch and the complete pinned-browser gate. Focused pinned Chromium launched successfully. Keep the intermittent public reveal observation, FE04-P01/P02, FE06-P01, INT-01 mobile Finance first paint, FE-05R new-copy localisation coverage and all existing provider, consent, regulatory and release gates open. The unpublished Grok artifacts remain unavailable for reconciliation.

FE-05R's [final candidate](OPRUN-FE-05R-FINAL-ACCEPTANCE-CANDIDATE.md) preserves the original Grok handover and records O01–O04 for review. O05 remains open for full integrated qualification on adequate durable scratch. Integrated pinned-browser qualification and the existing release gates remain open.

### INT-02 integration and independent review

INT-02 integrates the accepted FE-05R and WEB-04 lineages without duplicating WEB-01/02. FE05R-O05 and full integrated qualification remain open on durable scratch. The focused pinned Chromium results are local evidence. Hosted CI, native devices and release qualification remain separate. FE04-P01/P02, FE06-P01, INT-01 Finance first paint and the intermittent public reveal stay registered.

Central GEM-04 findings are recorded in the INT-02 report. The complete original GEM-04 and GROK-06 artifacts were unavailable. Preserve them in their named programme files when supplied. GROK-06 is expected to be 9,691 bytes with SHA-256 `f5c34909971cc721bc40b60b2f4d0ec57da7e62f4d1ce308c594080bbc7b359f`. The separate Master Owner Requirements preservation dependency remains open.

Unapproved wording, commercial claims, Founder biography and photography, original AI portraits, introduction and feature videos, AI identity activation, dedicated showroom routing and regulated international operations remain deferred. Business-model showroom filters stay a recommended enhancement. All previous production activation gates stay open.

### INT-03 graphical refinement

The [INT-03 candidate](OPRUN-INT-03-FINAL-GRAPHICAL-REFINEMENT-COMPLETION.md) records GF-01 through GF-11 dispositions and the unchanged original GEM-05 with a separate discrepancy receipt. Remaining items include full communications chrome coverage, duplicate and clipped navigation review, populated workforce and messaging visuals, performance and full integrated qualification. Commercial copy, content, portraits and videos require owner decisions. Existing release and independent acceptance gates remain open.

### INT-03 bounded central acceptance and preservation handover

INT-03 at `1773a0269947205f1e093ad0d2a440634c2d1421` is accepted within bounded frontend engineering scope. GF-06, GF-09, GF-10 and GF-11 remain partial. Secondary mobile Phone navigation, exact GEM-06 original preservation, Finance performance and the full graphical and release gates remain open. The Showroom applicability deferral is accepted. [Central reconciliation and evidence](OPRUN-INT-03-CENTRAL-RECONCILIATION.md)

### INT-04 targeted frontend candidate

The [INT-04 completion report](OPRUN-INT-04-TARGETED-FRONTEND-COMPLETION.md) records bounded Phone secondary-navigation, RTL dialling and dynamic copy corrections. Keep broader locale/SEO review, the populated density and permission visual matrix, matched Finance root-cause investigation, original GEM-06 preservation and full integrated qualification open. Prior owner and release gates remain in place.

### INF-01 infrastructure qualification

Durable full verification and hosted CI qualification remain blocked or unverified. Retain PRG08, O4, ACT-LT, production recovery, approved custody and key recovery, provider and financial reconciliation, and all earlier release dependencies. The infrastructure inventory and isolated restore tests establish bounded engineering evidence only. Keep remaining frontend observations for practical testing. [INF-01 completion](OPRUN-INF-01-INFRASTRUCTURE-RELIABILITY-COMPLETION.md)

### INF-02 reliability implementation

Operator probes and snapshot verification are implemented within synthetic engineering scope. Full durable qualification and hosted CI allowance remain open. Preserve PRG08 recovery targets, actual independent custody and financial and media restoration proof, O4 capacity, tenant object accounting, contention telemetry, provider readiness and all previous release requirements. [INF-02 completion](OPRUN-INF-02-INFRASTRUCTURE-RELIABILITY-IMPLEMENTATION-COMPLETION.md)

### BE-01 bounded command integrity

S4-O2 and E19 have engineered keyed replay protection for the ordinary enquiry quote and legacy stock movement commands. Unkeyed client paths and integrated concurrency qualification remain open. P1-C03-EXPORT's reproduced HTTP 500 is corrected with a partial, allowlisted historical-revision disposition. P1 completeness, S2-O2, S2-O3 and every previously open activation dependency remain subject to their recorded gates. [BE-01 dispositions](OPRUN-BE-01-BACKEND-SECURITY-FINANCIAL-INTEGRITY-COMPLETION.md)

### BE-02 payment discrepancy review

S2-O2 and S2-O3 have a bounded engineering correction for newly account-bound Stripe and Square platform payment attempts. Historical attempts, credential-version custody, external execution and independent release qualification remain open. Preserve all BE-01 and infrastructure carry-forward gates. [BE-02 dispositions](OPRUN-BE-02-PAYMENT-RECONCILIATION-COMPLETION.md)

### BE-03 provider custody

Uncertain Stripe and Square platform checkout holds and historical custody review are implemented in bounded engineering. Independent evidence admission, verified historical associations, release of holds, cross-provider reconciliation and central approval of historical verification successors remain open. Preserve every previous activation, privacy and recovery gate. [BE-03 dispositions](OPRUN-BE-03-PROVIDER-CREDENTIAL-RECONCILIATION-COMPLETION.md)

### BE-04 synthetic financial recovery

Independent evidence admission and two-human hold release are implemented within a dedicated synthetic fixture. Production wiring, provider ledger and account provenance, reference recovery, mandatory historical gate reconciliation and independent activation approval remain open. All existing privacy, authentication, financial and infrastructure gates carry forward. [BE-04 completion](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md)

### BE-05 privacy, export and identity

Tenant customer export and partial coverage notices are implemented and the retention planner is isolated. D1 production trust, P1 legal holds and closure, complete classification and export, large dataset qualification, and independent backup and restore treatment remain open. Financial recovery and every earlier activation dependency carry forward. [BE-05 dispositions](OPRUN-BE-05-PRIVACY-RETENTION-AUTHENTICATION-COMPLETION.md)

### BE-06 data portability

The scoped synthetic snapshot fixture passed volume probes through 100,000 narrow records on both supported Node versions. Production export streaming, durable volume and writer-contention qualification, role and field classification, closure and complete export remain open. D1 individual human authentication and trusted writers and all prior gates carry forward. [BE-06 completion](OPRUN-BE-06-DATA-PORTABILITY-SCALABILITY-COMPLETION.md)

### BE-07 human identity foundation

Synthetic enrolment, session revocation, recovery referral and attributable step-up approvals passed focused checks. D1 actual passkey verification, production identity and recovery, writer-by-writer migration, Founder continuity and individual credential qualification remain open. Preserve all prior gates. [BE-07 completion](OPRUN-BE-07-HUMAN-AUTHENTICATION-COMPLETION.md)

### BE-08 WebAuthn staging

Pinned-browser WebAuthn verification and single-device-loss recovery are implemented in an isolated staging fixture. D1 proofed recovery from total device loss, physical and synchronised authenticator qualification, legacy-stage coexistence, actual human writer attribution and Owner-approved migration remain open. Preserve BE-04 and all earlier gates. [BE-08 dispositions](OPRUN-BE-08-WEBAUTHN-SECURE-RECOVERY-COMPLETION.md)

### BE-09 migration and recovery

Isolated loopback TLS WebAuthn and dual-control recovery passed synthetic rehearsal. Real identity proofing, attended devices, independent release acceptance, controlled Founder migration and per-writer cutover remain open. All financial, privacy, regulated and production gates carry forward. [BE-09 dispositions](OPRUN-BE-09-IDENTITY-MIGRATION-RECOVERY-COMPLETION.md)

### IND-01 adaptive operations

Nine synthetic activity profiles and three representative connected workflows passed bounded qualification. Site-specific stock pools, variant coverage, workforce dispatch and operational cancellation breadth, independent regulatory review, and full production qualification remain open. Preserve all BE and existing activation gates. [IND-01 dispositions](OPRUN-IND-01-ADAPTIVE-BUSINESS-OPERATIONS-COMPLETION.md)

### IND-02 scheduling integrity

Keyed quote booking now replays its committed IDs. The existing offer path preserves allocated job state and worker acceptance serialises committed availability and overlap checks. Site grants, work calendars, rescheduling and cancellation breadth, all writer and production concurrency qualification remain open. [IND-02 dispositions](OPRUN-IND-02-SERVICE-SCHEDULING-WORKFORCE-COMPLETION.md)

### IND-03 stock locations and fulfilment

Synthetic independent stock-pool mapping and atomic transfers over C02 v7 verified. Production site authorisation, historic stock reconciliation and migration, scoped staff grants, location-aware catalogue and fulfilment UI, transfer reversal and multi-instance qualification remain open. IND-04 must qualify stock-to-job attribution and combined draft gating. [IND-03 evidence and dispositions](OPRUN-IND-03-MULTILOCATION-INVENTORY-COMPLETION.md)

### IND-04 hybrid operations

Legacy Finance draft guard corrected for C02 bookings before explicit binding. Qualified synthetic sequences in both completion orders. Hybrid amendment and cancellation policy, staff-scoped execution, UI controls, concurrency and production stock-location integration remain open. [IND-04 dispositions](OPRUN-IND-04-INTEGRATED-HYBRID-OPERATIONS-COMPLETION.md)

### IND-05 industry eligibility and compliance

Synthetic monitoring and refusal verified with scope, revision, provenance, freshness and separate human review checks. Production evidence admission, trusted snapshot adapter, multiple-rule coverage, monitoring and writer integration and sector-specific activation remain open. [IND-05 dispositions](OPRUN-IND-05-INDUSTRY-ELIGIBILITY-COMPLIANCE-COMPLETION.md)

### IND-06A service operations

Owner-only explicit site booking and unallocated rescheduling are engineered. Site calendars, staff site grants, commencement, cancellation, reassignment, full application and browser qualification, and multi-connection concurrency remain open. [IND-06A dispositions](OPRUN-IND-06A-SERVICE-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06B inventory operations

Owner location and pool controls now use C02 runtime paths. Historical reconciliation enrolment, durable staff location grants, transfer reversal and in-transit work, service materials and hybrid integration, authenticated and browser qualification, and multi-connection concurrency remain outstanding. All IND-06A follow-ups remain open. [IND-06B dispositions](OPRUN-IND-06B-INVENTORY-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06C hybrid runtime

Booking scope is revalidated at binding, fulfilment and Finance drafting. Single-connection synthetic routes passed both completion orders. Full qualification, site and pool grants, service scheduling and cancellation, historical stock reconciliation, and hybrid amendment and recovery remain open. [Dependency-ordered runtime completion register](OPRUN-IND-06C-HYBRID-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06R qualification recovery

The unchanged full preflight refused execution. Durable storage, complete checkout, full local authentication and populated pinned browser verification remain open. The IND-06F register orders F01–F10 with acceptance evidence and keeps IND-06D paused. [Recovery and implementation sequence](OPRUN-IND-06R-QUALIFICATION-RECOVERY-COMPLETION.md)

### IND-06F01 transfer preflight

The fresh durable-storage check failed before materialisation. F01 and F02 remain authorised subject to baseline qualification. F03 through F10 remain open. [IND-06F01 continuation checkpoint](OPRUN-IND-06F01-SCOPED-OPERATIONAL-AUTHORITY-COMPLETION.md)

### OD-CONSENT-01 — Strict recording consent

Central approved STRICT in CENTRAL-086. Recording requires reviewed consent wording in the selected language. Recording must remain disabled when reviewed wording for that language is unavailable. English wording may be used for recording consent only when English is the selected language. This entry records the owner decision. Implementation and qualification require separate allocation.

### CENTRAL-116 corrective allocation and owner decisions

- **OD-PAY-01** authorises a durable refund review for every distinct authenticated additional payment, including the same amount. Review is restricted to authorised operators. Preserve the winning settlement and both authenticated records. Approval is required before a refund. The review never submits a refund or creates a second settlement or receipt. This implements the policy disposition for C114-F02 while preserving R-1 and R-3.
- **OD-OA-13** requires suspension to revoke scoped grants immediately and atomically. Reactivation never restores them. Fresh owner authorisation is required. The paired scope, 30-day limit and OA01–OA12 remain in force.
- EXEC-06A–D uses a separate corrective branch. Claude retains independent acceptance. Hosted staging, F03–F10, IND-06D and release activation remain separate.

### CENTRAL-122 owner decisions

- **OD-VOICE-02** preserves the AI Receptionist feature requirements. Keep recording, transcription and provider processing disabled unless the applicable consent conditions are established. OD-CONSENT-01 STRICT remains governing. Ordinary account-scoped routing and non-recording transfer remain in scope.
- **OD-RR-07** requires independent authority in an owner-recipient approval. A different active owner may propose the exact verified recipient, who must confirm from their own session. Existing app-issued self-authorisations are retired with immutable evidence. A sole owner cannot self-approve. Any independent platform verification alternative remains unapproved.

### CENTRAL-126 sole-owner receipt-recipient verification

**OD-RR-08** approves a verification path for sole-owner organisations under CENTRAL-138 / EXEC-08. OD-RR-07 remains governing for multi-owner organisations.

- RR-SO-01 and RR-SO-05 require the authenticated sole owner to request verification and separately confirm the exact verified billing address.
- RR-SO-02–04 require a distinct individually authenticated OPRUN verification officer with a dedicated entitlement. The applicant cannot approve the request or grant themselves the entitlement.
- RR-SO-06–07 bind the request to the tenant, individual, membership and immutable address-verification revision. Relevant changes invalidate pending requests irreversibly.
- RR-SO-08 requires immutable approval, confirmation and revocation evidence.
- RR-SO-09–10 restrict officers to verification and keep incomplete, unverified or revoked authorisations inactive.

Production receipt dispatch stays disabled. This decision authorises neither provider activation nor broader financial entitlements. [EXEC-08 reconciliation](OPRUN-EXEC08-RECONCILIATION.md)


### OPRUN-LOCAL-001 — Public appearance and contrast correction

Date: 20 December 2026.

Founder decision: NEW-01 approves a premium dark default for the public website, with selectable System, Light and Dark appearance preferences. Existing subscriber workspace and Founder Console appearance policies remain unchanged.

- NEW-01: Public appearance implementation completed across all 23 generated public website pages.
- LOCAL-AUD-003: Homepage primary-button contrast corrected in both dark and light themes.
- Public responsive screening: 69/69 passed.
- Homepage button contrast verification: 48/48 passed.
- Permanent appearance regression: 41/41 appearance-state checks passed, covering desktop, tablet, mobile and storage failure handling.
- CENTRAL-143 integrated browser regression: 1/1 passed.
- Brotli and Gzip appearance assets match their source.
- Structural preservation audit passed without unexpected removals.
- Source syntax and tracked whitespace checks passed.

Qualification is bounded to the tested functionality. The earlier timing-related appearance test failure remains part of the historical evidence.

Complete accessibility, typography, graphical quality, section visibility, interactive controls, AI demonstrations, physical-device compatibility and comprehensive product acceptance remain outstanding.

Storage failure fallback is limited to the current page. Existing visitors whose historical System preference was represented by an absent storage key cannot be distinguished from new visitors.

No production activation, external provider activation, push, merge or deployment is authorised by this correction.

Production release remains HOLD.


## OPRUN-LOCAL-001 — AUD-09 Public Section Visibility

Date: 20 December 2026
Status: CORRECTED — LOCALLY QUALIFIED

- Baseline pricing regression: 6/9 cases passed; normal animation failed across all three viewport sizes.
- Corrected public reveal opacity in saas/ds/lux-site.css.
- Essential reveal content remains fully opaque.
- Entrance movement reduced from 18px to 6px.
- Reduced-motion preferences preserved.
- Shared animation engine unchanged.
- Pricing regression after correction: 9/9 cases passed.
- Comprehensive public qualification: 414/414 cases passed.
- Coverage: 23 pages, three viewport sizes, two themes and three motion conditions.
- Reveal-element inspections: 2,646.
- Unexpected transparent reveal elements: zero.
- Horizontal overflow, JavaScript errors and HTTP failures: zero.
- Brotli and Gzip source equivalence: PASS.
- Permanent regression tests:
  - scripts/public-visibility.test.mjs
  - scripts/public-section-visibility.test.mjs
- Original baseline failures retained as qualification findings.
- Observer-failure simulation passed before and after correction.
- Physical-device testing, intentionally hidden content, complete
  accessibility, graphical quality and interactive functionality
  remain outside this bounded qualification.
- No production changes, provider activation, push, merge or deployment.

Production release: HOLD.

### OPRUN-LOCAL-001 — AUD-12 Authentication Readability

Date: 20 December 2026
Status: QUALIFIED — BOUNDED LOCAL CORRECTION

Corrections:
- Improved authentication form background opacity.
- Improved light-theme gold text and link contrast.
- Improved authentication keyboard-focus styling.
- Preserved premium metallic gold primary buttons.
- Preserved existing authentication and security logic.

Qualification:
- Three authentication pages, two themes, three viewports.
- Browser cases: 18/18 passed.
- Primary-button interaction checks: 18/18 passed.
- Registration-state checks: 6/6 passed.
- Rendered contrast measurements: 352.
- Potential low-contrast findings: 0.
- Unresolved rendered measurements: 0.
- Authentication functional tests: 15/15 across runs.
- BE-08 fixture dependency restored and test passed.
- Brotli and Gzip assets match CSS source.
- Final rendered regression: zero failures.

Outstanding:
- 918 inconclusive automated accessibility inspections.
- Full WCAG qualification.
- Australian-specific field contrast.
- Gradient text and focus-outline contrast.
- Physical-device and Founder visual acceptance.

Preservation:
- No authentication backend changes.
- No production configuration changes.
- No live provider activation.
- Unrelated Gzip modifications excluded.
- No push, merge or deployment.

Production release remains HOLD.
### OPRUN-LOCAL-001 — NEW-05 Command Centre greeting readability

Date: 20 December 2026
Status: Bounded local qualification passed.

Implemented:
- Theme-specific greeting and supporting text colours.
- Background gradient to improve text readability.
- Responsive wrapping for long subscriber names.
- Existing transport imagery and layout preserved.

Verification:
- Responsive browser regression: 20/20 passed.
- Five viewport widths: 320, 390, 640, 768 and 1440px.
- Dark and light themes, short and long subscriber names.
- Refined contrast screening: 100 measurements, zero potential findings.
- Zero unresolved measurements or execution failures.
- No detected text clipping or horizontal overflow.
- Brotli and Gzip assets match source.
- Git whitespace validation passed.

Limitations:
- Original diagnostic findings of 94 and 96 retained in historical results.
- Refined contrast sampling has limitations and is not full WCAG certification.
- Mobile hero shortcuts remain hidden; alternative navigation requires testing.
- Other industry imagery, physical devices and Founder visual acceptance remain outstanding.
- Solid gold name styling replaces the previous metallic gradient locally.

No production changes, external provider activation, push, merge or deployment.
Production release remains HOLD.

### OPRUN-LOCAL-001 — AUD-11 Workspace assistance and navigation

Date: 20 December 2026
Status: Bounded local qualification passed.

Original findings:
- Eight Command Centre cases failed maximised chat restoration.
- Initial cross-module regression passed 320/342 cases.
- Twenty-two cross-module cases failed assistance interactions.
- Initial modal priority regression failed all 22 targeted cases.

Implemented:
- Raised open assistance panels above contextual navigation.
- Preserved original closed-panel stacking behaviour.
- Protected native modal dialogs from underlying chat Escape handlers.
- Respected previously prevented keyboard events.
- Preserved existing chat controls and navigation architecture.

Verification:
- Comprehensive workspace regression: 342/342 passed.
- Targeted interaction regression: 22/22 passed.
- Modal priority regression: 22/22 passed.
- Final Command Centre regression: 22/22 passed.
- Total: 408 successful overlapping test-case executions.
- Cross-module coverage: 57 routes, three widths, two themes.
- Command Centre coverage: 11 widths, 320px to 1920px.
- Zero recorded final interaction failures.
- Zero cross-module obstructions, overflow or page errors.
- JavaScript syntax validation passed.
- Brotli and Gzip layout assets match source.

Regression sources:
- scripts/workspace-chat-layout.test.mjs
- scripts/workspace-chat-modules.test.mjs
- scripts/workspace-chat-targeted.test.mjs
- scripts/workspace-chat-modal.test.mjs

Limitations:
- Synthetic browser qualification only.
- Physical devices and custom overlays remain outstanding.
- Additional restricted-role scenarios require qualification.
- Full accessibility and Founder visual acceptance remain outstanding.
- Original failure evidence retained in local diagnostic logs.

Preservation:
- No backend, authentication or permission logic changes.
- No production configuration or external provider changes.
- Unrelated regenerated assets excluded from intended commit.
- No push, merge or deployment.

Production release remains HOLD.

### OPRUN-LOCAL-001 — AUD-14 navigation qualification
Date: 2026-12-20
Baseline: b7b3403
Disposition: QUALIFIED — BOUNDED

- Email and Reports navigation: 44/44 responsive cases passed.
- Functional navigation: 44/44 cases passed.
- Combined targeted control checks: 660/660 passed.
- Broader navigation regression: 652 route/section checks passed.
- Coverage: 60 business and 42 Founder pages at mobile and desktop widths.
- Restricted-role and state-management tests passed.
- No missing expected sections or recorded regression errors.
- Desktop persistent navigation and mobile drawer assertions reconciled.
- Historical GST (BAS draft) label explicitly mapped to GST summary.
- Original navigation specification and financial implementation preserved.
- No application source correction required within the tested scope.

Evidence:
- /tmp/oprun-aud14-baseline.log
- /tmp/oprun-aud14-baseline-v2.log
- /tmp/oprun-aud14-functional.log
- ~/oprun-aud14-evidence.tJnc66Oi
- ~/oprun-aud14-evidence.eq4HZMqi
- ~/oprun-aud14-evidence.AFUJMjRl
- ~/oprun-aud14-evidence.suhBdneC

Reservations:
- Earlier failed executions preserved.
- Test counts include overlapping coverage.
- Dedicated keyboard and physical-device qualification outstanding.
- Financial calculation accuracy and international tax variants not qualified.
- Founder visual acceptance outstanding.
- Local evidence has not been independently archived.
- Fifteen unrelated compressed asset modifications excluded.
- No push, merge or deployment authorised.

Production release: HOLD.

### OPRUN-LOCAL-001 — AUD-02 / AUD-03 — 20 December 2026

Status: IMPLEMENTED AND QUALIFIED — BOUNDED LOCAL ACCEPTANCE.

Implementation:
- Executive Overview reports unresolved critical and warning Reliability alerts.
- Open and acknowledged alerts are included; resolved alerts are excluded.
- Unavailable Reliability data is distinguished from zero alerts.
- Existing platform permission boundaries are preserved.
- Expired trials remain visible while recorded as trialing.
- Existing subscription status and entitlement behaviour are preserved.
- Legacy billing attention includes expired trials as informational items.
- Daily digest wording accurately describes action-item summaries.
- Legacy module initialization waits for deferred scripts.
- Missing and invalid credentials redirect to operator sign-in.
- Unsupported legacy routes fall back to Subscribers.
- Responsive header, payment and connection overflow defects corrected.

Qualification:
- Backend regression: 9/9 passed.
- Executive Console browser configurations: 8/8 passed.
- Legacy billing browser configurations: 8/8 passed.
- Legacy module initialization: 12/12 passed.
- Internal table scroll reachability: 6/6 passed.
- Authentication and route fallback: 5/5 scenarios passed.
- Executive effective light/dark appearance: 8/8 passed.
- Executive automated contrast: zero confirmed violations;
  456 incomplete measurements remain outstanding.
- JavaScript syntax and patch whitespace validation passed.

Preserved limitations:
- Legacy selectable light appearance is not qualified.
- Full accessibility and physical-device testing remain outstanding.
- Individual Founder-session compatibility remains under AUD-01/AUD-06.
- Live payments, integrations and provider operations are not qualified.
- Actual daily digest delivery was not tested.
- Broader legacy contrast screening remains outstanding.
- Founder visual acceptance and independent evidence backup remain pending.
- Fifteen unrelated compressed asset modifications are excluded.

Production release: HOLD.
No push, merge, deployment or live commercial activation authorized.

### OPRUN-LOCAL-001 — AUD-04 / AUD-05 — 20 December 2026

Status: IMPLEMENTED AND QUALIFIED — BOUNDED LOCAL ACCEPTANCE.

AUD-04 implementation:
- Structured objects and arrays render as readable text.
- Nested records preserve their labels and values.
- Empty arrays and nested empty objects display None.
- Numeric zero, null and Boolean values remain distinguishable.
- HTML-like content is rendered as text rather than executable markup.
- Shared rendering covers subscriber summaries, staff permission
  references and read-only support views.

AUD-05 implementation:
- Added a billing-read-protected receipt availability endpoint.
- Disabled receipt recovery displays an explicit availability message.
- Disabled and unknown availability states do not request receipt scopes.
- Denied access, service failure and empty scopes remain distinguishable.
- Existing receipt authorization and organisation boundaries are preserved
  in the unchanged receipt-processing routes.
- No receipt capture, dispatch or worker activation was introduced.

Qualification:
- AUD-04 interface and viewport combinations: 9/9 passed.
- AUD-04 tested viewport widths: 390, 768 and 1440 pixels.
- AUD-04 tested browser errors and horizontal overflow: none detected
  within the asserted scope.
- AUD-05 backend availability authorization: 12/12 passed.
- AUD-05 browser availability configurations: 18/18 passed.
- Synthetic organisation selection and request targeting passed.
- Founder Console regression: 108/108 page checks passed.
- JavaScript syntax and patch whitespace validation passed.

Regression evidence:
- scripts/console-object-rendering.test.mjs
- scripts/receipt-availability.test.mjs
- scripts/receipt-availability-ui.test.mjs
- scripts/test-console-all-tabs.mjs
- scripts/test-console-platform.mjs

Preserved limitations:
- Structured-data rendering uses synthetic API responses.
- Entirely empty root payloads remain unqualified.
- Actual support-access authorization is not established by these tests.
- Enabled receipt-service browser responses are synthetic.
- Actual enabled receipt runtime, provider readiness and delivery
  remain unqualified.
- Individual Founder-session compatibility remains under AUD-01/AUD-06.
- Full accessibility, physical-device testing and Founder visual
  acceptance remain outstanding.
- Independent evidence backup remains pending.
- Fifteen unrelated compressed asset modifications are excluded.

Production release: HOLD.
No push, merge, deployment or live commercial activation authorized.

### OPRUN-LOCAL-001 — AUD-01 / AUD-06 — 21 December 2026

Status: IMPLEMENTED AND QUALIFIED — BOUNDED LOCAL ACCEPTANCE.

Implementation:
- Individual Founder authentication supports six legacy modules.
- Explicit method and path allowlists protect compatibility endpoints.
- Existing administrator authentication is not globally widened.
- Individual authentication takes precedence over stored shared keys.
- Conflicting credentials and invalid session fallback are refused.
- Staff permissions, session expiry and revocation remain enforced.
- Founder-only navigation and modern-to-legacy handoff are restored.
- Logout failures preserve recoverable session state.
- Successful logout revokes the individual session.
- Follow-up drafts support creation, editing, persistence and discard.
- Invalid draft updates preserve existing database records.
- Individual Founder drafts use local templates without external AI.
- Sensitive commercial and external execution operations remain restricted.
- Corresponding interface controls display availability restrictions.
- Historical routes and tested historical controls are preserved.

Qualification:
- Final integrated regression: 22/22 tests passed.
- Failed, cancelled and skipped tests: zero.
- HTTP authorization and restriction checks: 96/96 passed.
- Founder and historical module initialization: 24/24 passed.
- Navigation permission checks: 84/84 passed.
- Modern-to-legacy navigation: 12/12 passed.
- Populated Founder commercial restrictions: 30/30 passed.
- Historical commercial control preservation: 30/30 passed.
- Credential precedence: 14/14 passed.
- Invalid session fallback refusals: 12/12 passed.
- Follow-up browser lifecycle: 2/2 viewport scenarios passed.
- Secure logout failure, retry and revocation: 2/2 passed.
- Historical commercial backend regression: 13/13 passed.
- Shared interface regression: 37/37 passed.
- Tested business route coverage: 62 routes.
- Browser qualification used synthetic isolated environments.
- Scenario counts overlap and must not be summed as unique tests.

Regression evidence:
- scripts/legacy-founder-*.test.mjs
- scripts/legacy-initialization.test.mjs
- scripts/founder-identity.test.mjs
- scripts/platform-credential-conflict.test.mjs
- scripts/platform-session-fallback.test.mjs
- scripts/followup-integrity.test.mjs
- scripts/test-ui.mjs

Preserved limitations and outstanding requirements:
- Founder-approved bounded compatibility scope is retained.
- Dedicated commercial mutation safety qualification remains pending.
- Durable follow-up delivery, concurrency, idempotency and ambiguous
  provider outcome reconciliation require separate qualification.
- External AI generation and email sending remain restricted in the
  new individual Founder compatibility routes.
- Payment configuration, provider testing, invoice mutations,
  add-on mutations, reminders and external execution remain restricted.
- Historical behaviour preservation does not establish live safety.
- Production credentials and provider readiness remain unverified.
- Actual passkey runtime qualification remains outstanding.
- Some tables require contained horizontal scrolling.
- Full accessibility, physical-device testing and Founder visual
  acceptance remain outstanding.
- Independent evidence backup remains pending.
- Fifteen unrelated compressed asset modifications are excluded.

Production release: HOLD.
No push, merge, deployment or live commercial activation authorized.

### OPRUN-LOCAL-001 — NEW-04 — 21 December 2026

Status: LOCALLY QUALIFIED — bounded synthetic acceptance.

- Founder-approved policy: automatic product-update dialogs are eligible only for releases aged less than 30 days.
- Expired, future and invalid publication dates are suppressed.
- Historical release records and operational notification mechanisms are preserved.
- Deferred product updates revalidate eligibility before presentation.
- Responsive release dialog includes scrollable content and accessible dismissal positioning with a minimum 44px button height.
- Baseline reproduced off-screen dismissal controls in three of four viewports. Historical tour overlap was not reproduced.
- Final sequential regression: five tests passed, zero failures, zero skipped, duration 295783ms.
- Backend eligibility: nine condition checks passed.
- Historical release suppression: four viewport scenarios passed.
- Recent release presentation, dismissal and reload persistence: four viewport scenarios passed.
- Deferred eligibility revalidation: four viewport scenarios passed.
- Guided tour navigation: 18 displayed steps across four viewports passed.
- Tested viewports: 320x568, 390x844, 844x390 and 1440x900.
- Zero browser page errors reported in the tested scenarios.
- No production database changes, external provider activation, push or deployment.
- Remaining limitations: physical devices, full accessibility, keyboard focus management, complete coverage of all defined tour steps and live production verification.
- Existing latest-release selection and browser-local acknowledgement semantics retained.
- Fifteen unrelated gzip modifications excluded from this correction.

Disposition: NEW-04 locally qualified. Production release remains HOLD.


### OPRUN-LOCAL-001 — AUD-13 — 22 December 2026

Status: LOCALLY QUALIFIED — bounded synthetic acceptance.

- Staff invitation button corrected to use the branded primary-button styling.
- Six native browser prompt and confirmation workflows replaced with branded responsive action dialogs.
- Compliance and document reviews require explicit status selection without automatically selecting verified.
- Worker invitation validation, cancellation, API submission and database persistence qualified.
- Invitation clipboard feedback accurately distinguishes successful copying from copying failure.
- Account deletion cancellation qualified with organisation and user preservation.
- Commercial remainder cancellation qualified with reservation release and completed delivery preservation.
- Invoice draft abandonment qualified with mandatory reason validation and financial history preservation.
- Replacement invoice eligibility and identical $77.00 invoice totals verified.
- Zero duplicate stock consumption in tested financial scenarios.
- Zero native browser prompts in tested workflows.
- Permanent dual-viewport financial regression: two tests passed, zero failures, zero skipped, duration 72662ms.
- Staff, Workforce and account regression: one test passed, zero failures, zero skipped, duration 56213ms.
- Tested viewport widths: 390px and 1440px.
- Existing API endpoints, financial revision controls and backend authorisation mechanisms retained.
- Fifteen unrelated gzip modifications excluded from this correction.

#### Outstanding safeguard findings

- AUD13-F01: Compliance and document review updates can clear existing dates when omitted.
- AUD13-F02: Document review updates can clear an existing official source URL.
- AUD13-F03: Verified status can be accepted without an evidence reference.
- AUD13-F04: Invitation link recovery requires improvement when delivery and clipboard copying both fail.
- AUD13-F05: Dialog focus restoration, stale workspace protection, failed submission recovery and cross-session concurrency require further qualification.
- AUD13-F06: Full accessibility, physical-device testing and live provider delivery remain unverified.

These findings remain open and are not resolved by the bounded interface qualification.

Disposition: AUD-13 locally qualified within the tested scope. Production release remains HOLD.

No production database changes, push, merge, deployment or live commercial activation authorised.



## OPRUN-LOCAL-001 — AUD-07 Speaker Attribution
Date: 2026-12-22
Status: BOUNDED LOCAL QUALIFICATION PASSED
Production release: HOLD

### Original requirement
CENTRAL-332 AUD-07 — Correct caller and AI speaker attribution.
Priority: High.
Original live finding was not reproduced because customer transcripts were deliberately not opened.

### Founder-approved disposition
Option A: Preserve ambiguous calls and original Unified Inbox messages for owner review. Withhold automatic customer and enquiry creation or modification, reply generation and follow-up links. Preserve normal labelled conversation processing and existing consent safeguards.

### Implemented corrections
- Restrict deterministic extraction and summaries to explicitly labelled caller speech.
- Remove fallback extraction from unlabelled receptionist speech.
- Detect ambiguous, missing, unknown and mixed speaker labels.
- Preserve original transcripts and Inbox messages.
- Mark ambiguous calls for owner review and Inbox threads as needs_reply.
- Prevent repeated processing of already flagged calls.
- Bound AI extraction to complete transcript lines within 12,000 characters.
- Use caller-only deterministic extraction when bounded AI input contains no caller speech.
- Expose only recognised review metadata through tenant-scoped call history.
- Preserve compatibility with standalone voice database schemas.
- Display review warnings in the AI Receptionist interface.
- Distinguish unavailable call history from empty call history.
- Correct responsive receptionist wizard navigation.
- Preserve existing role, permission and tenant boundaries.
- Preserve existing transcription consent and commercial safeguards.

### Qualification evidence
- Initial speaker attribution tests: 3 passed, 4 failed.
- Final speaker attribution, intake and internal tests: 39 passed.
- Call routing and schema compatibility: 6 passed.
- Targeted HTTP permission and tenant isolation: 1 passed.
- Strict consent regression: 2 passed.
- Communications backend regression: 13 passed.
- Receptionist review browser regression: 1 passed.
- Original receptionist settings API regression: 2 passed.
- Total automated tests: 64 passed, zero failures.
- Historical receptionist browser regression: passed.
- Historical communications browser checks: 10 passed.
- Responsive review interface: 320, 390, 820 and 1440 pixels passed.
- Flagged call visibility in Unified Inbox: passed.
- Browser page errors: zero.
- Targeted accessibility screening: zero confirmed violations, one incomplete check.

### Evidence and preservation notes
- All qualification used isolated synthetic fixtures.
- No actual customer transcripts were opened.
- An accidental duplicate test insertion was identified, backed up, verified and removed from the incorrect file.
- Original API regression tests passed after restoration.
- Communications browser fixture required a synthetic approved loopback rate to exercise the existing commercial gate.
- The synthetic rate is not a real provider price or Founder-approved production rate.
- No production financial safeguards were bypassed.
- Fifteen unrelated compressed asset modifications remain outside this correction.

### Outstanding requirements — proposed local tracking IDs
The following findings require further qualification or Founder disposition. They are not confirmed production incidents.

- AUD07-F01: Qualify actual provider and worker speaker attribution, including malformed labels and multilingual conversations.
- AUD07-F02: Review caller identity verification and inherited customer matching before exposing customer-specific information.
- AUD07-F03: Review fuzzy name, telephone and email matching, existing customer contact mutations and consent attribution.
- AUD07-F04: Verify customer and enquiry relationship consistency and tenant-scoped relationship enforcement.
- AUD07-F05: Review automatic follow-up link destinations and caller-supplied callback numbers.
- AUD07-F06: Review call update scoping, worker idempotency binding and concurrent processing.
- AUD07-F07: Establish a durable owner review workflow beyond the five most recent calls, including explicit review reasons and resolution history.
- AUD07-F08: Verify the deployed voice worker source, actual provider integration and caller-facing information disclosure boundaries.
- AUD07-F09: Complete physical-device, accessibility, multilingual, concurrency and live integration qualification.
- AUD07-F10: Reconcile transcription notice wording with existing strict consent requirements.
- AUD07-F11: Qualify actual AI extraction accuracy and production SMS accounting and delivery.

### Release disposition
AUD-07 local mitigation is qualified within the tested synthetic scope.
End-to-end live speaker attribution and caller identity verification remain unqualified.
No production activation, push, merge or deployment authorised.
Production release remains HOLD.

## AUD-08 — Workspace Route Scroll Correction
Date: 22 December 2026
Status: BOUNDED LOCAL QUALIFICATION PASSED

### Original finding
- Source: CENTRAL-332 prioritised correction register.
- Expected behaviour: destination pages open at the top.
- Historical audit recorded one displaced page among 58.
- Visible page flashing was not independently measured.

### Baseline verification
- Initial baseline completed 134 of 232 measurements before a loading timeout.
- Original baseline evidence preserved.
- Improved diagnostic baseline used independent synthetic servers.
- Completed measurements: 232 of 232.
- Initial scroll-position failures: 30.
- Settled scroll-position failures: 2.
- Browser errors: zero.
- Recorded HTTP errors and loading timeouts: zero.
- Original interruption cause remains unconfirmed.

### Implemented correction
- File: saas/app.js.
- Replaced delayed smooth route scrolling with an immediate scroll reset before the navigation event.
- Preserved navigation permissions, route mappings, lazy loading, history handlers and intentional section scrolling.
- Global smooth-scrolling CSS remains unchanged.
- Existing instant parameter retained for compatibility.

### Final qualification
- Route scroll measurements: 232 of 232 passed.
- Active routes: 58.
- Configurations: desktop and mobile, normal and reduced motion.
- Initial scroll failures: zero.
- Settled scroll failures: zero.
- Browser errors: zero.
- Recorded HTTP errors and loading timeouts: zero.
- Comprehensive navigation regression: 652 checks passed in each of two executions.
- Coverage: 60 business pages and 42 Founder pages.
- Existing history, deep-link, reload, keyboard, restricted-role and state checks passed within their tested scope.
- Targeted section scrolling: four of four scenarios passed.
- Desktop section: Campaigns.
- Mobile section: Marketing consent.
- Destination visibility, panel focus and selected-section state passed.
- Subsequent route reset: zero pixels in all four scenarios.

### Evidence and preservation
- Original router backup: ~/OPRUN-LOCAL-TOOLS/aud08-app-before.js
- Original router SHA-256: b2c024efaf3b46104a477dd3bb4e59c4ece8a4df6ff368031d952be6938fd94f
- Original baseline: ~/OPRUN-LOCAL-TOOLS/aud08-baseline-original.log
- Original test: ~/OPRUN-LOCAL-TOOLS/aud08-original.test.mjs
- Complete diagnostic baseline: ~/aud08-diagnostic-baseline.log
- Corrected regression: ~/aud08-corrected.log
- Navigation evidence: ~/oprun-aud08-evidence.ZYXLPPGV
- Additional navigation evidence: ~/oprun-aud08-evidence.Xingttkj
- Primary test: scripts/workspace-scroll-navigation.test.mjs
- Targeted test: scripts/workspace-section-scroll.test.mjs
- Targeted test execution output recorded in coordination conversation.
- Duplicate navigation execution resulted from an accidental repeated command.
- Unexpected zero-byte file preserved outside the repository.
- Fifteen unrelated compressed asset modifications remain excluded.
- All runtime qualification used isolated synthetic fixtures.

### Outstanding requirements — proposed local tracking IDs
- AUD08-F01: Independently reproduce and resolve Receptionist initial loading failure handling when mandatory API requests fail. Original timeout cause remains unconfirmed.
- AUD08-F02: Verify actual rendered page flashing, physical-device behaviour and cross-browser compatibility.
- AUD08-F03: Complete exhaustive section alignment, focus restoration, lazy-loading race and accessibility qualification.

### Release disposition
AUD-08 route scroll correction is qualified within the tested local synthetic scope.
Representative section visibility and focus are verified; exact final section alignment is not established.
Outstanding findings remain open and are not confirmed production incidents.
No production activation, push, merge or deployment authorised.
Production release remains HOLD.
## OPRUN-LOCAL-001 — AUD-15 Branding and Trust Centre Correction

**Date:** 22 December 2026
**Disposition:** Bounded local qualification passed; production qualification pending.

### Completed corrections

- Founder-approved official slogan: RUN THE WORLD.
- Standardised active brand definitions, public website wording, manifest and supporting product descriptions.
- Regenerated all 23 public website pages.
- Corrected repeated globe backgrounds across the shared graphical layout.
- Synchronized GZIP and Brotli stylesheet assets.
- Revised general product guide telephony descriptions while retaining provider search keywords, connection verification and security protections.

### Verification evidence

- Brand library: 8/8 tests passed.
- Public responsive regression: 414/414 scenarios passed.
- Shared background regression: 78/78 scenarios passed.
- Repeated backgrounds reduced from 30 to zero.
- Workspace context regression: 6/6 tests passed.
- Zero HTTP failures, horizontal overflow, browser errors or execution failures in the final background regression.
- GZIP and Brotli exact source equality confirmed.
- Git patch formatting check passed.

### Founder decision — Professional video production deferred

All existing brand films, product demonstrations, AI agent introductions, tutorials and other videos are not Founder-approved.

Stop video production, rendering and narration work until the remaining functional product is completed. Preserve all existing media and historical source assets. Professional video production will be undertaken as a separate final assignment.

The existing eight-second MP4 and WebM brand films contain no audio tracks. All three preserved CENTRAL-166 brand narration checksums matched the authoritative inventory. The original opening uses the retired slogan; the closing uses the approved slogan. No media replacement or regeneration was performed.

### Outstanding requirements

- AUD15-F01: Investigate 24 existing theme mismatches.
- AUD15-F02: Assess mobile floating support control overlap.
- AUD15-F03: Complete physical-device, accessibility and graphical acceptance.
- AUD15-F04: Preserve provider transparency and verify actual integration readiness.
- AUD15-F05: Deferred professional video production and pre-release disposition of unapproved media.

These proposed follow-up identifiers preserve outstanding findings and do not represent completed qualifications.

No production changes, external provider activation, paid narration, push, merge or deployment performed.

**Production release: HOLD pending essential functional, security and operational qualification and Founder approval.**

## OPRUN-LOCAL-001 — AUD-16 Labels and Date Consistency

**Date:** 22 December 2026

**Disposition:** Confirmed corrections locally qualified; original heading discrepancy remains outstanding.

### Completed corrections

- Corrected singular and plural wording in the Founder Console legacy inventory.
- Standardised Activity Log and notification timestamp formatting using Australian English.
- Preserved viewer-local timezone behaviour and original stored timestamps.
- Updated the historical Founder Console regression to recognise exactly one authorised missing-session startup probe followed by successful identity verification.
- Preserved existing application authentication and permission protections.

### Verification evidence

- Targeted browser regression: 6/6 scenarios passed.
- Australian, American and German browser locales verified across mobile and desktop viewports.
- Inventory counts of zero, one and two verified.
- Founder Console regression: 108/108 page checks passed across 36 pages and three viewport widths.
- Three expected missing-session startup probes verified.
- Zero unexpected HTTP errors or browser rendering failures within the tested scope.
- Tracked patch formatting check passed.

### Outstanding requirements

- AUD16-F01: Recover original incorrect heading evidence and correct the confirmed discrepancy.
- AUD16-F02: Complete physical-device, accessibility and production qualification.

The original CENTRAL-331 report was not located in the checked preservation directory. No speculative heading changes were made.

These proposed follow-up identifiers do not represent completed qualifications. Browser testing used synthetic data and the historical shared-key Founder fixture.

No production changes, authentication policy changes, push, merge or deployment performed.

**Production release: HOLD.**

## OPRUN-LOCAL-001 — NEW-02 Shared API Rate-Limit Error Handling

Date: 22 December 2026

Disposition: BOUNDED LOCAL QUALIFICATION PASSED. Production capacity qualification remains outstanding.

### Implemented corrections

- Structured HTTP 429 responses with API_RATE_LIMIT error code, retry_after_seconds, Retry-After and Cache-Control: no-store.
- Consistent retry guidance across subscriber workspace, modern Founder Console and legacy Founder interfaces.
- Accurate singular and plural retry-time wording.
- Safe fallback messages for unavailable retry timing and non-JSON rate-limit responses.
- Existing specialised usage-limit messages preserved within the tested scope.
- Founder startup credentials preserved during rate limiting without shared-key fallback or automatic identity retries.
- Existing shared API thresholds, dedicated limits, authentication requirements and Telnyx webhook exemptions preserved.

### Qualification evidence

Final isolated regression execution: 9/9 automated tests passed, zero failures, zero skipped, duration 104497 ms.

- Backend enforcement: 4/4 tests, 16 HTTP requests.
- Founder startup: 4/4 browser scenarios.
- Authenticated Founder notification actions: 16/16 scenarios.
- Subscriber API helpers: 16/16 scenarios.
- Legacy API helpers: 16/16 scenarios.
- Individual Founder session recovery: 4/4 scenarios.
- Total browser scenarios: 56/56.
- No unintended notification writes in the tested failure scenarios.
- No observed immediate automatic retries.
- Existing authentication rejection and unsigned webhook refusal preserved.

Permanent regression files:

- scripts/api-rate-limit.test.mjs
- scripts/api-rate-limit-ui.test.mjs

### Outstanding qualification requirements

NEW02-F01: Verify production reverse-proxy topology, client-IP attribution, shared-IP capacity and legitimate concurrent subscriber usage.

NEW02-F02: Assess polling frequency, sustained traffic, actual cooldown recovery, multi-instance rate-limit consistency and longer-duration retry behaviour.

NEW02-F03: Qualify screen-specific error presentation, accessibility, physical mobile devices and additional browser engines.

NEW02-F04: Verify live provider webhook signatures and operational delivery independently of synthetic exemption tests.

These are proposed local tracking identifiers, not independently approved closure decisions.

No production rate-limit increase, authentication bypass, provider activation, push, merge or deployment performed.

Production release remains HOLD.

## OPRUN-LOCAL-001 — NEW-03 Shared Operator Authentication Security

**Date:** 22 December 2026
**Disposition:** Implemented and locally qualified — bounded.
**Founder decision:** Option A approved. Permanently invalidate historical browser sessions following retirement, preserve individual Founder authentication and existing machine-access policy, and require fresh authentication for emergency recovery.

### Implemented controls

- Generation-bound historical session signatures.
- Permanent invalidation following retirement and reinstatement.
- Migration of installations with existing retirement records.
- Persistent emergency configuration tracking and generation rotation.
- Fail-closed authentication for unavailable, malformed or inconsistent settings.
- Consolidated authentication-state reads.
- Atomic retirement and generation updates.
- Preservation of MFA enforcement and authenticator replay protection.
- Accurate enabled, retired and unavailable Founder status reporting.

### Qualification evidence

Final isolated integrated regression: 15 passed, 0 failed, 0 skipped. Duration: 159729.648169 ms.

Test suites:

- scripts/shared-key-retirement.test.mjs
- scripts/founder-identity.test.mjs
- scripts/central-access.test.mjs
- scripts/legacy-founder-browser.test.mjs

All 12 legacy desktop and mobile module scenarios passed. Existing commercial restrictions were preserved in tested scenarios.

### Outstanding requirements

| ID | Requirement | Status |
|---|---|---|
| NEW03-F01 | Complete migration away from historical browser-stored credentials and review raw-key entry paths. | Open |
| NEW03-F02 | Multi-instance authentication concurrency and configuration transition qualification. | Open |
| NEW03-F03 | Production emergency recovery procedure, configuration verification and Founder approval. | Open |
| NEW03-F04 | Backup, restore and rollback protection against historical session reactivation. | Open |
| NEW03-F05 | Rendered status-specific acceptance, physical-device and accessibility qualification. | Open |
| NEW03-F06 | Authentication audit durability, failed reinstatement rollback and remaining configuration corruption scenarios. | Open |

### Preservation and release controls

No production retirement, emergency override, credential rotation, push, merge or deployment authorised or performed. Fifteen unrelated compressed asset modifications remain outside this assignment.

Production release remains HOLD.
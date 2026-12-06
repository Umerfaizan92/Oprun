# Oprun product capability matrix

Inventory at ENG-07 publication `d64e9f79f6de7b4730d17bb4539bda743c2a2fda`. Operational means an existing application path is wired in this tree. Production readiness remains subject to the separate release decision. Partial, missing and isolated entries identify distinct implementation states. Links are pinned to the inspected baseline.

| Subscriber or operator capability | Existing operational implementation and boundaries | Isolated foundation, partial, missing or gated |
| --- | --- | --- |
| Adaptive business onboarding | Interview answers and finish, proposal review and approval at `/api/saas/onboarding/interview` and `/api/saas/onboarding/proposal/:id/approve` use SaaS session and role checks. The workspace interview and setup views drive the flow. [Interview](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/onboarding-interview.js) · [Proposal](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/onboarding-proposal.js) · [UI](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/saas/workspace-interview.js) | AI ranking is advisory and separately gated. Registration timezone confirmation and broader localisation follow-ups stay open. |
| Workspace configuration | `/api/saas/workspace-configuration` exposes approved configuration through C01 authority checks. `workspace_configuration_revisions` retains immutable approved revisions and activity/location context. [Configuration](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/workspace-configuration.js) · [Schema](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/workspace-configuration-schema.js) · [Context](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/workspace-activity-context.js) | Jurisdiction and activity settings can inform workflows. Legal or provider applicability is unresolved outside approved scope. |
| CRM and enquiries | `tenant_customers`, `/api/saas/customers` and `/api/saas/pipeline/enquiries` support customer records, enquiries and links to jobs and threads. SaaS roles and `can('customers',…)` apply per route. [CRM](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/saas-platform.js#L366) · [Pipeline](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/pipeline.js#L162) | P1 governs privacy, exports and retention. Customer links and incoming provider channels need channel-specific assurance. |
| Quotes and bookings | `/api/saas/pipeline/enquiries/:id/quote`, `/api/saas/pipeline/quotes/:id/book` and `/api/saas/appointments` use existing CRM, job and host permissions. Customer links and formal quote acceptance have separate bindings. [Pipeline](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/pipeline.js#L197) · [Quote acceptance](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/quote-acceptance.js) · [Appointments](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/appointments.js) | C02 formal acceptance and fulfilment contracts are accepted. Historical stranded orders and populated-startup restrictions stay in force. |
| Jobs and workforce allocation | `work_orders`, `/api/saas/work-orders/:id/eligible`, `/offer`, and job-offer response paths cover existing scheduling and offers with SaaS roles and job checks. [Work orders and offers](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/server.js#L4157) · [Permissions](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/staff-access.js) | C03 legal eligibility enforcement is missing and unauthorised. Identity remains disabled. Preserve product-anchor exclusion and V-10/V-11. |
| Products, stock and fulfilment | Existing `stock_items`, stock movement routes, and owner commercial operations under `/api/saas/pipeline/commercial-operations` and `/api/saas/stock/items/:id/operations`. C02 owner and domain checks extend legacy paths. [Stock](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/saas-platform.js#L569) · [C02 owner routes](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/c02-owner-routes.js) | E19 legacy movement idempotency, programme D2 valuation and populated-schema activation stay open. |
| Invoices, payments and Finance | Tenant Finance and platform billing are separate. `/api/saas/pipeline/jobs/:id/invoice` and `/api/saas/pipeline/invoices/:id/issue` use Finance permissions. Finance has document, reporting and bank reconciliation services. Payment and refund services have provider boundaries. [Pipeline Finance](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/pipeline.js#L278) · [Finance](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/finance/routes.js) · [Subscriber payments](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/payments.js) · [Platform payments](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/platform-pay.js) | C04 is isolated. Production accountant authority, jurisdiction-specific rules, purchase evidence and valuation, S2-O2/O3 reconciliation and provider qualification remain open. |
| Consent, communications and approvals | Unified inbox, consent and suppression routes, public unsubscribe, campaign and approval paths use tenant or operator guards. Service owns communications scheduling and sends. [Routes](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/comms/routes.js) · [Service](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/comms/service.js) | ENG-07 C05 is provisionally accepted in isolation. Existing send paths lack the new full scope contract. Legal authority, opt-out coverage, recheck at dispatch, sender and provider qualification remain open. |
| AI receptionist | `/api/saas/comms/voice`, voice settings and `/api/saas/receptionist/telnyx` expose voice configuration with separate tenant owner actions and inbound integrations. [Voice routes](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/comms/routes.js#L41) · [Telnyx](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/server.js#L6556) · [UI](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/saas/workspace-receptionist.js) | Provider number ownership, recording permission, jurisdiction, spend and live recovery need qualification. A displayed setting grants no recording or booking authority. |
| Marketing and campaigns | Campaign drafting, audience preview, submit and cancel live under `src/comms/routes.js`. Growth calendar generation, approval and publish have explicit approval gates. [Campaigns](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/comms/routes.js#L55) · [Growth](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/growth.js) | Platform campaigns and subscriber campaigns retain distinct authority. C05 opt-out and provider gates precede new channel activation. |
| Media Studio | `/api/saas/studio-projects` and versions use tenant scope, `studio_projects` and UI editor surfaces. `/api/saas/media` and render routes use separate Studio roles. [Projects](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/studio-projects.js) · [UI](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/saas/workspace-studio.js) | Provider media rights, retention, content safety, render spend and external publication require separate qualification. |
| Subscriber dashboards and settings | `/api/saas/dashboard` returns role-scoped content. `/saas/workspace.html`, dashboard view, canonical hash navigation and Setup use existing role context and lazy modules. [Dashboard](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/server.js#L3681) · [Shell](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/saas/workspace.html) · [Navigation](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/saas/workspace-nav.js) | Responsive and localisation refinements are partial. Backend authorisation governs API access independently of navigation visibility. |
| Operator Console | Separate `/office/console.html`, `/api/operator/overview`, `/api/operator/subscribers` and scoped support access use platform identity. [Console](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/office/console.html) · [Routes](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/operator-console.js) · [Platform identity](https://github.com/Umerfaizan92/Oprun/blob/d64e9f7/src/platform-identity.js) | D1, audit custody and access review remain open. Operator observation does not confer subscriber consent, registry publication or legal approval authority. |

The [integration plan](OPRUN-ENG-08-OPERATIONAL-INTEGRATION-PLAN.md) identifies rollout prerequisites and C06–C11 boundaries.

## INT-02 qualification overlay

The ENG-07 inventory above remains historical. This overlay records the integrated frontend state and the scope of INT-02 evidence.

| Capability | Integrated status | Evidence and remaining boundary |
| --- | --- | --- |
| Public homepage, feature pages, registration and sign-in | Implemented, bounded engineering accepted. Integration locally exercised. | Public route and browser suites, mobile preview and sign-in contrast checks. Full release qualification open. |
| Founder, AI workforce and interactive showroom | Private presentation and approval infrastructure implemented. Public activation outstanding. | Synthetic review only. The showroom route and public sitemap entry remain absent. Portrait, rights, content, identity, visibility and release approval gates remain independent. |
| Adaptive onboarding, service/product/hybrid configuration and trade workflow | Implemented, bounded engineering accepted. Integration locally exercised. | ENG-09 workflow and quotation handoff checks. C02 storage and valuation gates, E19 and provider readiness stay open. |
| Finance, invoice drafting and payment readiness | Implemented but production and integration release qualification outstanding. | Tenant and synthetic workflow tests. Historical reconciliation, financial authority, provider authorisations and latency observations remain open. |
| Inbox, Phone, Team Chat and approval navigation | Implemented, bounded engineering accepted. Integration locally exercised. | FE-05R browser tests on English, Hindi, Urdu and Arabic. Scoped staff access and provider readiness remain in effect. |
| Growth, Media Studio, subscriber Website and SEO | Implemented with partial release evidence. | Authenticated view captures and retained workflow evidence. Live release, publishing rights, spend and provider controls remain open. |
| Oprun Central | Implemented, bounded engineering accepted. Integration locally exercised. | Synthetic operator scope checks. D1, audit custody and support-access review remain open. |
| Worker identity, evidence registry, C04 tax, C05 consent foundation | Isolated or partially implemented under existing decisions. | Existing programme approvals and activation gates apply. |
| Member wallets, additional payment rails and international regulated operations | Outstanding or designed only. | No INT-02 activation or implementation authority. |
| Full integrated, hosted CI, native-device and production qualification | Blocked or outstanding. | Durable scratch below minimum. Focused pinned-browser runs establish only their recorded scope. |
| Original GEM-04, GROK-06 and Master Owner Requirements evidence | Original evidence unavailable in the supplied artifacts. | Preserve complete originals when supplied. |

INT-03 adds bounded graphical review evidence for approved synthetic service, product and hybrid configurations, and improves the existing presentation of Phone, Chat, Central and private candidate review. The [INT-03 disposition register](OPRUN-INT-03-FINAL-GRAPHICAL-REFINEMENT-COMPLETION.md) identifies remaining visual and release coverage. No published capability or provider integration was activated.

### INT-03 central acceptance overlay

| Surface | Bounded disposition | Remaining evidence or gate |
| --- | --- | --- |
| GF-01–05, GF-07 and GF-08 | Corrections accepted in their tested engineering scope. | Independent graphical coverage limits, remaining secondary Phone navigation and release qualification. |
| GF-06, GF-09, GF-10 and GF-11 | Partial. | Full communications and RTL chrome, dashboard presentation and timing, secondary navigation and populated workflow coverage. |
| Private Founder, workforce and Showroom | Existing approval gates retained. | Owner content and release approval. Showroom model filtering remains deferred for lack of verified applicability metadata. |
| Performance and production | Release gates remain open. | Evidence and preservation limits are recorded in the [central reconciliation](OPRUN-INT-03-CENTRAL-RECONCILIATION.md). |

### INF-01 infrastructure and operator evidence

Operations-authorised storage reporting, private object-storage support, SQLite snapshot and replication tooling and queue reporting are implemented. Isolated restore and bounded backup-reporting behaviour are verified. Production capacity, attachment recovery, replica freshness, custody, provider readiness, expenditure and hosted qualification remain unverified. [INF-01 completion](OPRUN-INF-01-INFRASTRUCTURE-RELIABILITY-COMPLETION.md)

### INF-02 operator reliability

Oprun Central reports measured database responsiveness, WAL and filesystem capacity, queue lease warnings and recorded backup freshness behind existing operations permissions. Snapshot structural verification is implemented. Production recovery, host telemetry, storage accounting and qualification remain open. [INF-02 completion](OPRUN-INF-02-INFRASTRUCTURE-RELIABILITY-IMPLEMENTATION-COMPLETION.md)

### BE-01 integrity evidence

Keyed quotation and legacy stock movement replay and safe partial export of unsupported historical configuration revisions pass focused synthetic verification. Full qualification, payment discrepancy resolution and regulatory data export coverage remain open. [BE-01 completion](OPRUN-BE-01-BACKEND-SECURITY-FINANCIAL-INTEGRITY-COMPLETION.md)

### BE-02 platform billing review

New, authenticated and account-bound amount discrepancies on settled platform invoices enter scoped operator review. Immutable decisions record acknowledgement, investigation, uncertainty or a no-action disposition. Provider execution, historical reconciliation and production qualification remain open. [BE-02 completion](OPRUN-BE-02-PAYMENT-RECONCILIATION-COMPLETION.md)

### BE-03 platform checkout custody

The custody view shows held Stripe and Square checkouts, account-version conflicts and missing historical evidence. Scoped operators may append immutable evidence references and dispositions. Independent ownership verification, hold release, provider execution and production qualification remain open. [BE-03 evidence](OPRUN-BE-03-PROVIDER-CREDENTIAL-RECONCILIATION-COMPLETION.md)

### BE-04 recovery foundation

Authenticated evidence admission and two-human decisions are isolated synthetic capabilities. Confirmed execution enters reconciliation and independently confirmed non-execution alone can release a synthetic hold. Production checkout and operator workflows retain BE-03 boundaries. [BE-04 policy](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md)

### BE-05 privacy boundaries

Owner-only ordinary export supports tenant customers and documents known omissions. Historical configuration payloads outside the supported format remain excluded and identified. Retention eligibility and approval separation are synthetic only. Production deletion, complete export and production authentication qualification remain open. [BE-05 evidence](OPRUN-BE-05-PRIVACY-RETENTION-AUTHENTICATION-COMPLETION.md)

### BE-06 portability qualification

Stable paged snapshots, bounded staging and manifests are implemented in a synthetic fixture. Ordinary owner export retains BE-05 partial scope. Production wiring, independent release qualification and full legal portability coverage remain open. [BE-06 classification](OPRUN-BE-06-EXPORT-CLASSIFICATION.md)

### BE-07 identity and approvals

Individual lifecycle and human approvals are isolated fixture capabilities. Real WebAuthn and authenticated human approvals in production remain pending. The existing operator and subscriber authentication paths are preserved. [BE-07 architecture](OPRUN-BE-07-HUMAN-AUTHENTICATION-COMPLETION.md)

### BE-08 passkeys

Actual WebAuthn verification with virtual devices, scoped approvals and surviving-device recovery are isolated engineering capabilities. Existing production sign-in and Founder access remain in force. [BE-08 completion](OPRUN-BE-08-WEBAUTHN-SECURE-RECOVERY-COMPLETION.md)

### BE-09 identity rehearsal

Verified browser passkeys, secure fixture cookies, distinct human recovery approvals and synthetic legacy rollback are isolated staging capabilities. Existing application authentication remains in force. [BE-09 completion](OPRUN-BE-09-IDENTITY-MIGRATION-RECOVERY-COMPLETION.md)

### IND-01 adaptive operations

The existing service, product and hybrid paths reached unissued finance drafts in synthetic verification. Owner-approved activities and operating locations supplied tenant-bound commercial context. Regulated eligibility, physical stock location accounting and wider production readiness remain unqualified. [IND-01 readiness matrix](OPRUN-IND-01-ADAPTIVE-BUSINESS-OPERATIONS-COMPLETION.md)

### IND-02 scheduling and allocation

Keyed booking and transactional worker acceptance conflict checks are engineered and synthetically verified. Operating-site history stays within the accepted C01/C02 boundary. Full site scheduling, workforce dispatch and production qualification remain open. [IND-02 lifecycle](OPRUN-IND-02-SERVICE-SCHEDULING-WORKFORCE-COMPLETION.md)

### IND-03 physical stock pools

Implemented and verified in isolation. Tenant-owned stock-pool metadata and atomic paired transfers reuse the existing C02 ledger, reservations and durable receipts. Existing draft finance and catalogue paths passed focused regression checks. Application activation and production qualification remain outstanding. [IND-03 compatibility contract](OPRUN-IND-03-MULTILOCATION-INVENTORY-COMPLETION.md)

### IND-04 hybrid billing

Existing C02 joint service and product draft billing passed focused verification in both completion orders. Ordinary draft creation for an unbound C02 booking now fails closed. Stock-pool attribution was exercised with isolated IND-03 metadata. [IND-04 qualification](OPRUN-IND-04-INTEGRATED-HYBRID-OPERATIONS-COMPLETION.md)

### IND-05 industry eligibility

An isolated executable monitor exercises synthetic evidence verification, separate human approval and fail-closed refusal. The package adds no production eligibility or activation. [IND-05 evidence](OPRUN-IND-05-INDUSTRY-ELIGIBILITY-COMPLIANCE-COMPLETION.md)

### IND-06A site booking and rescheduling

Existing quote booking and Bookings workspace now support optional C01 site attribution and rescheduling future bookings without offer history. Focused route fixtures verified owner-only authority and durable replay. [IND-06A evidence](OPRUN-IND-06A-SERVICE-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06B physical inventory

Owner-only stock locations and transfers use existing C02 stock items and quantity controls. Focused runtime route testing reached an exact unissued Finance draft after partial fulfilment from the selected pool. Historical enrolment and production qualification remain gated. [IND-06B receipts](OPRUN-IND-06B-INVENTORY-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06C hybrid runtime attribution

The existing commercial order joins the reserved pool to its verified service booking and job. Both completion orders reached one exact unissued draft in focused route verification. Broader operational and production qualification remain outstanding. [IND-06C evidence](OPRUN-IND-06C-HYBRID-RUNTIME-INTEGRATION-COMPLETION.md)

### IND-06R environment status

IND-06R verified the clean accepted checkpoint, lockfile identity, reusable Node/SQLite/Playwright components and the durable storage blocker. Application and browser qualification remain outstanding. [Recovery evidence](OPRUN-IND-06R-QUALIFICATION-RECOVERY-COMPLETION.md)

### IND-06F01 scoped operational authority

Grant management and scoped reads remain outstanding pending a qualifying durable environment. [Transfer preflight](OPRUN-IND-06F01-SCOPED-OPERATIONAL-AUTHORITY-COMPLETION.md)

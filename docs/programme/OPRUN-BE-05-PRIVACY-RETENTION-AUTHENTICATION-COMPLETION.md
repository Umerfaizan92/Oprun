# BE-05 privacy, retention and authentication

## Provenance

Accepted BE-04 remote base `9615d9b6ca523ca3505f09dbf7887a128c1f3cbc`. Branch `codex/be05-privacy-retention-authentication-20261203`. No conflicting BE-05 reservation appeared in checked branch refs and coordination records. Tested commit `c436ffcc8e46e36929684bf46dff4c088235d7d9`. The publication commit containing this report adds programme records, receipts and the manifest. Its exact verified SHA is supplied in the remote handover.

## Sensitive information and trusted writers

| Boundary | Storage and writer | Access, export and retention |
| --- | --- | --- |
| Subscriber, customer and work records | SQLite organisations, users, memberships, tenant_customers, tenant_documents and work_orders. The SaaS identity and staff middleware in src/server.js and src/staff-access.js scope CRM and pipeline writers. | Server selects active membership. Ordinary owner export now includes a customer field allowlist. Operational and historical coverage remains partial. |
| Workers, recruitment and identity | Workers, employment and legacy worker documents, recruitment/application stores, private C03 evidence and revisions. Workforce, hiring and private C03 writers have distinct scopes. | Ordinary export has legacy metadata and excludes private C03 evidence and file bodies. Legacy worker fields and payload classification need specialist review. Preserve C03 startup and writer fences. |
| Communications and recordings | Portal mail, threads and messages, call metadata, provider media references. Application and verified provider routes write within platform or workspace scope. | Selected tenant messages are exported. Retention of recordings, transcripts, provider copies, consent and derived summaries needs a reviewed inventory and access policy. |
| Finance and payments | Finance routes, organisation finance entries, tenant and platform invoices, payment and refund attempts, and approved provider handlers. | Ordinary export includes selected financial records. Complete immutable ledgers, payment evidence and legacy stock histories require class-specific export approval. Separate platform billing custody stays outside ordinary tenant export. |
| Healthcare and regulated data | General customer, notes, messages, file and activity records can contain sensitive material. No healthcare-specific store or compliant regulated activation is established by this review. | Purpose, permitted roles, export and retention require specialist approval before regulated operation. |
| AI and Studio | Conversations, workspace approvals, media metadata, caption and Studio project versions, and private assets. Approved application services and provider jobs write under current guards. | Ordinary export has selected approvals and operational content. Conversation, derived assets, external provider retention and sensitive prompt lineage need classification before expanding export. |
| Uploads and generated assets | Private file storage or configured object storage, tenant-scoped references and signed access. Routes and workers write file metadata and content. | No upload bodies in the ordinary export. Reconcile references, object versions, staging files and media before promising deletion or completeness. |
| Audit and backups | Server audit and governance append paths, local snapshots and possible offsite backup/replication. Recovery jobs and infrastructure credentials are separate writers. | Ordinary audit representation excludes C03. Preserve record hashes and lawful holds. Backup version deletion, key custody, restore suppression and independent evidence remain open. |

This inventory is based on schema and route inspection. No live records, credentials or backup copies were accessed. D1 still requires a complete trusted-writer inventory beyond the inspected routes, including operator/support access, scheduler and provider identities, privileged files and maintenance writers.

## P1 and export disposition

The baseline owner request returned HTTP 200 with no customers table for a populated synthetic tenant. The bounded correction adds an explicit tenant-owned customer field list. JSON includes table counts for this response, scope, named omissions and a count of unsupported workspace configuration revisions when queried. CSV advertises partial coverage in response headers. The column union preserves the unsupported-revision marker when the first row is valid and a later row is unsupported. BE-01's partial export correction remains in effect. Revision payloads that fail parsing stay excluded.

No new general data access or complete portability claim is introduced. Authorised delegated access remains an explicit policy question and the existing route remains owner-only. JSON and CSV still materialise tables in memory. Large-dataset streaming, immutable snapshot consistency, complete finance and operational coverage, download packaging of omission notices and sensitive legacy JSON field review are open. The focused checks do not qualify large datasets.

## Retention and legal-hold foundation

The standalone synthetic planner requires a configured and approved-basis policy, eligible record age, no hold, matching tenant and revision, and distinct human requester, approver and executor. Its outputs only describe eligibility. Financial, audit and backup classes are preserved. Missing policy or stale authorisation leaves a hold. The fixture cannot mutate rows, anonymise files, close production accounts or write an approval ledger. It adds no legal period.

The existing PRG08 account closure conflict between tenant cascades and immutable governance records remains open. Closure must quiesce work, revoke access, preserve legal holds and retained financial/audit records, and independently track object and replica obligations. Restoring a copy must prevent resurrection of revoked sessions, removed records and external effects. Require specialist approval of lawful basis and minimum scope by class, regulator and jurisdiction, Controller/Processor roles, legal-hold release authority, backup expiration and restore-suppression policy. The current repository comments and existing rules are implementation evidence only and do not establish a statutory requirement.

## D1 authentication findings

Subscriber identity is distinct from platform identity. Subscriber middleware resolves a hashed cookie through live session, expiry, user status and membership, then enforces workspace and staff scope. The direct export regression checks a foreign organisation header, expiry and the logged-out cookie. Historical owner/admin/manager/worker access tests were rerun. Platform-team regression checks scoped platform grants and subscriber separation. The work-order regression checks direct route permissions. These checks do not establish production trust.

No reproduced authentication defect warranted editing the existing guards in this checkpoint. Human Founder authentication still requires independent replacement and qualification of the existing operator key/session boundary. Specify phishing-resistant step-up and passkey enrolment, MFA reset and device/account recovery, individual employee and operator revocation, scoped service credentials, dual control for sensitive approvals and explicit verified human attribution. Identify all direct writer paths and AI versus human approvals. A service key or model summary cannot qualify a human approval.

## Verification and publication inventory

```bash
TMPDIR=/dev/shm node --test scripts/{be05-export,be01-command-integrity,saas-platform,platform-team,workorder-runtime-auth}.test.mjs
```

Focused verification passed 9/9 on Node 22.22.0 and 22.23.5. The baseline reproduction and final TAP receipts are under evidence/be05. The first candidate probes failed because the test helper did not return HTTP headers. The corrected probe reads the direct HTTP response. No full qualifying run or hosted CI was attempted. The existing durable minimum is 536,870,912 bytes and available space was 9,371,648 bytes. Runtime change is limited to src/saas-platform.js. The other implementation files are scripts/be05-export.test.mjs and scripts/fixtures/be05-retention.mjs. Publication adds this report and evidence, updates the programme register and capability matrix, and regenerates SHA256SUMS.txt.

BE-02 through BE-04 evidence and all carry-forward gates remain intact, including historical successor approval, true provider evidence, hold release, historical ownership, lost checkout references, real human identity and multi-instance financial qualification. D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10 and V-11 remain open. Founder, AI Workforce and Showroom remain unpublished.

Next bounded assignment is a synthetic, read-only export coverage and volume qualification package. Propose an allowlisted class inventory, bounded streaming, snapshot consistency and explicit omissions before expanding dataset scope. Separately obtain Owner and specialist approval of legal-hold and closure obligations and identify the trusted authentication and service-writer contract before any production policy change.

[PRG08 account closure evidence](PRG08-ACCOUNT-DELETION-P1-2026-11-28.md) · [BE-01 export evidence](OPRUN-BE-01-BACKEND-SECURITY-FINANCIAL-INTEGRITY-COMPLETION.md) · [BE-04 financial recovery](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md)

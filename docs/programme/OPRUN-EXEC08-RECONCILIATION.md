# CENTRAL-138 EXEC-08 reconciliation

The starting commit is `26dbfb129b0e878a69ba21b102591f36ab84d3bd` and its tree is `e1849b12f9179768916b34778a3d6751e2598a6b`. CENTRAL-125 preserved both mandatory outer results at 72/74, exit 1. Of 174 raw files, Node 22.22.0 recorded 160 passes, 13 failures and one timeout. Node 22.23.5 recorded 161 passes and 13 failures. Both production AI selections recorded 2/2. The original sealed supplement contains 2,002 checksum entries and has SHA-256 `148c2d009a4ede828e4260fbf11cd6d9b1350f777db2916777ddf09331322c85`.

## Backend and qualification allocation

- `src/platform-receipt-recipient-provisioning.js` and `src/platform-receipt-recipient-verification.js` own the recipient revision, invalidation, and independent verification changes. `src/server.js` only wires the receipt-specific API. Receipt operator recovery and platform entitlements retain their existing permissions. The officer verification entitlement has its own tenant-scoped record and grants no billing or refund authority. Service-managed entitlement issuance requires an independently governed administrative process. The public application exposes no entitlement issuance route.
- `scripts/exec08-receipt-verification.test.mjs`, the EXEC-06 successor route inventory and the EXEC-08 mandatory overlay cover the new routes and tests. The historical 168-file inventory and historical assertions remain recorded. Tests for earlier browser, voice and reporter successors are explicitly included. `scripts/saas-platform.test.mjs` and `scripts/workorder-runtime-auth.test.mjs` reuse the isolated server harness for startup and retain the original assertions.
- CENTRAL-137 owns graphical design, responsive layout and frontend performance. EXEC-08 reserves no frontend files. Integrate the receipt command `request_verification`, the exact-request operator lookup and approval endpoint, and the existing recipient confirmation step when incorporating the owner and officer controls. An approval alone cannot activate a recipient.

## Release dependencies

Preserve historical case 5o and the original failed security and receipt results for independent disposition. Current mandatory selection or route changes do not dispose of those assertions. Browser and final mandatory qualification belong to the integrated candidate.

STRICT voice remains governed by OD-CONSENT-01 and OD-VOICE-02. Reviewed selected-language wording, the authoritative language and privacy approvals, and provider processing evidence are required for the affected positive media paths. Preserve supported ordinary call handling and the existing fail-closed state. Keep hosted isolation, the original ISO/STG definitions and portable fixture, live credential readiness, and production release separately gated.

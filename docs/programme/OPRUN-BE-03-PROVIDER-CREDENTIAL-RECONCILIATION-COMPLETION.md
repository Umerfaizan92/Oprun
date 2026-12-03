# BE-03 provider credential custody and historical payment reconciliation

## Provenance and disposition

Accepted BE-02 remote base `e2d2747ff228c59ca898e815cef0a214eb316d1b`. Candidate runtime `e97a5e12478449e43a8b014e78620b056a1169f3` on isolated branch `codex/be03-provider-credential-reconciliation-20261203`. No conflicting reservation appeared in the checked coordination records and branch refs. The publication commit containing this report adds documentation, receipts and checksums. The remote handover reports its full SHA.

| Requirement | Delivered | Remaining |
| --- | --- | --- |
| Credential ownership and replacement | Stripe and Square callback association requires the exact stored tenant and encrypted configuration fingerprint. A disabled configuration is refused. Checkout completion checks whether configuration changed or was disabled during the call. Existing webhook signature and mode/location checks remain. Only the platform provider store is used. | No provider-side expiry introspection or historical vault. Applying a new version can strand existing attempts safely. External account ownership and production rotations require independent receipts. |
| Historical reconciliation | Current credentials cannot bind an older unbound attempt. Operations show recorded settlement, missing evidence, credential conflicts and checkout holds. Operators may record evidence references and uncertainty or refer independent evidence for review. | The system does not validate external evidence or promote a historical association. Ambiguous ownership remains unresolved. Historical events require independent proof under a separately accepted admission contract. |
| Uncertain external execution | Committed per-invoice hold precedes Stripe or Square dispatch. Lost responses, local receipt failure, interruption and configuration changes leave the hold in place. A guarded failure returns a reconciliation message and cannot fall back during that request. Re-entry with a hold cannot dispatch. Public checkout re-entry also blocks on a recorded created Stripe or Square attempt. | The original URL is not recovered on response loss. A hold has no automatic expiry or operator release command. Manual verified outcome and a separate release policy are needed. This work does not change PayPal capture or qualify queues and other provider flows. |
| Permissions and history | Billing read lists bounded platform custody records and reads history. Billing edit plus security read is required to append a note. Actor identity, opaque reference, time and disposition are append-only. A repeated command returns its original success, and a changed command under the same key conflicts. Oprun Central shows current custody and holds. | No subscriber or AI endpoint, financial mutation, plaintext credential evidence, or automatic settlement for historical transactions. Review notes do not establish ownership. |

The transaction atomically records the successful checkout attempt and its binding before clearing its hold. Refused attempts do not change invoice totals or create allocations, refunds or credits. SQLite guards reject updating, deleting and replacing existing notes. Operator notes remain separate from verified provider evidence. The checkout fence is deliberately conservative after a provider error because response status alone may not establish the external outcome.

## Verification evidence

- The original SEC-02 C-3 and platform fallback probes passed 2/2 on BE-02. The original assertions and evidence remain unchanged. They failed 2/2 on BE-03 because they expect settlement of an unbound historical attempt and provider switching after a Stripe 500. Both candidate failures are retained. Named BE-03 successor cases exercise the new fail-closed contract while the BE-02 account-bound payment regression remains green. Updating mandatory historical gate disposition is reserved for central review.
- Focused selection passed 8/8 on Node 22.22.0 and 22.23.5. It covers Stripe and Square lost responses, receipt rollback, simulated interruption by database serialisation and reopen, rotation, disabled configuration, public response-loss replay, historical association refusal, provider account and tenant checks, operator permission, concurrent replay and immutable history. It does not qualify a real process kill or multi-instance environment.
- Pinned Chromium console regression passed 16/16 at mobile and desktop widths. Custody notes with populated records were tested via the API. A populated browser decision flow was not run.
- Durable /tmp held 9,371,648 free bytes against the 536,870,912-byte minimum. Full integrated qualification was not run. Focused test storage was isolated. No hosted CI was dispatched.

```bash
TMPDIR=/dev/shm node --test scripts/{be03-provider-custody,be02-payment-reconciliation}.test.mjs qa/programme/current-route-inventory.test.mjs
TMPDIR=/dev/shm node --test --test-name-pattern='C-3:|first provider fails' docs/programme/evidence/sec02/sec02-probes.test.mjs scripts/platform-pay.test.mjs
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node scripts/test-console-platform.mjs
```

## Changed files and handover

- Runtime and presentation: src/platform-pay.js and office/console-platform.js.
- Successor regression: scripts/be03-provider-custody.test.mjs.
- Publication: this report, outstanding requirements register, product capability matrix, SHA256SUMS.txt and the initial, final, historical and browser receipts under evidence/be03.

Next bounded assignment is to approve and qualify an independent evidence intake plus a two-person hold-release policy, with historical gate successors and protected provider account/version custody. Preserve D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and all existing financial, privacy, infrastructure, release and publication restrictions. Founder, AI Workforce and Showroom remain unpublished.

[BE-02 acceptance candidate](OPRUN-BE-02-PAYMENT-RECONCILIATION-COMPLETION.md) · [SEC-02 acceptance](CLAUDE-SEC02-TARGETED-SECURITY-CLOSURE.md)

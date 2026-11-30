# CP069 work-order source inventory

Static direct-consumer inventory captured with `rg -n -i "\bwork_orders\b|resolveC02BillingAnchor|serviceWorkOrderPredicate" src --glob "*.js"`. References are relative to the candidate. Mixed surfaces remain subject to independent review of indirect call paths, especially future queued producers and any production writer. The inventory identifies direct source consumers. It does not certify every possible indirect execution path.

| Source | Classification | Locations |
| --- | --- | --- |
| `src/appointments.js` | Service-only scheduling; requires a time | 52 |
| `src/automation/catalogue.js` | Mixed; queued service actions and Finance actions checked by classification | 1, 51, 193, 196, 210, 244, 296, 297, 304, 321, 322, 344, 349, 352, 360 |
| `src/automation/engine.js` | Mixed; event processing with product-aware service guards | 17, 173, 184 |
| `src/automation/routes.js` | Service-only sampling and actions | 1, 231 |
| `src/business-ops.js` | Commercial history and service search; separate product result type | 1, 65, 67, 69 |
| `src/c02-billing-anchor.js` | Product fulfilment and Finance boundary | 6, 45, 54, 62, 63, 64 |
| `src/c02-commercial.js` | Product fulfilment and ordinary service; type-bound order events | 106, 132, 153 |
| `src/c02-finance-readiness.js` | Finance | 13, 42 |
| `src/c02-schema.js` | Operator diagnostics and integrity checks | 27, 56, 67, 79, 80, 87, 100, 166, 167, 168, 174, 175, 217, 227, 231, 233, 242 |
| `src/c02-stock.js` | Product fulfilment | 86 |
| `src/comms/receptionist-booking.js` | Service-only capacity; requires a service start | 59 |
| `src/comms/receptionist-internal.js` | Service-only context; shared predicate | 1, 127 |
| `src/comms/receptionist-knowledge.js` | Service-only context; shared predicate | 1, 77, 84 |
| `src/comms/service.js` | Service-only reminders and campaign service segmentation; requires date or explicit service predicate | 5, 221, 274, 275 |
| `src/customer-links.js` | Mixed; service reviews require completion; public quote links follow accepted quote contract | 150, 314 |
| `src/db.js` | Operator diagnostics and schema only | 676, 698, 706, 1004, 1728, 1732, 1733, 1737, 1782, 1799, 1801, 1820, 2003 |
| `src/finance/routes.js` | Finance | 4, 54, 55, 109 |
| `src/finance/service.js` | Finance | 4, 10, 132, 215, 388, 389, 439, 476, 529, 775, 816, 871, 879, 889, 900, 964, 993 |
| `src/finance/stripe-refunds.js` | Finance | 58 |
| `src/job-lifecycle.js` | Service-only; start and classification gates | 11, 106, 107, 120, 123 |
| `src/lead-sources.js` | Finance attribution; product revenue stays eligible | 65 |
| `src/operator-console.js` | Operator diagnostics | 457 |
| `src/payments.js` | Finance | 170, 171, 173, 181, 198, 228, 290, 299, 300, 433, 460, 474, 481, 487, 505, 543, 564, 593 |
| `src/pipeline-notices.js` | Mixed; service event notifications and historical invoice context | 20 |
| `src/pipeline.js` | Mixed; service booking and completion plus legacy Finance bridges | 3, 5, 37, 47, 244, 250, 263, 297 |
| `src/saas-platform.js` | Mixed; scoped commercial history, exports, Finance and service dashboard | 4, 175, 364, 387, 407, 408, 410, 433, 442, 463, 468, 470, 476, 482, 517, 623, 641, 642, 675, 699, 700, 701, 702, 855, 871, 874, 903, 915 |
| `src/seo/service.js` | Commercial history; raw title-based aggregate used for keyword evidence | 171 |
| `src/server.js` | Mixed; staffing, media, dashboard and Finance. Context-specific guards and invariants apply. | 31, 3655, 4140, 4158, 4188, 4193, 4195, 4201, 4203, 4332, 4335, 4345, 4346, 4358, 4366, 4375, 4383, 4890, 4891 |

Relevant execution evidence comes from the C02 issued-quote, fulfilment and queued-price tests, the pinned independent work-order review, job lifecycle and automation regression, tenant checks and the broad builds. Finance and SEO/CRM commercial history intentionally retain legitimate product facts. Service campaigns exclude product anchors even when a product title would otherwise match a service keyword.

## Frontend endpoints and remaining review surfaces

| Source | Classification and handling |
| --- | --- |
| `saas/app.js:533,546,549,554` | Service suggestions, roster listing, create and offer. The server owns classification and rejects product workforce actions. |
| `saas/workspace-pipeline.js:134,143` | Worker eligibility and offer use the guarded service endpoints. |
| `saas/workspace-stock.js:95` and `saas/workspace-setup.js:23,36` | Service picker and setup progress rely on the guarded service collection. |
| `saas/workspace-customers.js:21,51,56,59` | Mixed commercial history and service media. The media route refuses product anchors. The product treatment of old customer-history presentation remains in scope for independent review. |
| `saas/workspace-exports.js:5` | Tenant-authorised commercial export. Product references remain useful for reconciliation. |
| `saas/workspace-migration.js:8` | Service-record import requires an appointment start. |
| `saas/workspace-finance-platform.js` | Mixed owner UI. Orders and private remedy history follow existing owner-scoped reads. Finance retains legitimate product work-order anchors. |

The scan covered direct references. Independently verify indirect event producers, third-party integrations and out-of-process writers before any decision to replace the startup fence.

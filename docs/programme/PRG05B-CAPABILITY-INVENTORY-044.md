# PRG-05B capability inventory

The browser inventory in `scripts/verify-modules.mjs` has 46 subscriber rows and 20 founder rows. This reconciliation uses those exact read probes and navigation aliases. A working read probe is evidence for the listed local surface. Provider authorisation, transaction permission, scheduling, and specialised regulatory eligibility use their own controls.

Classification **active** means the existing surface is available to eligible users. **Priority** means the broader preview may reorder an already available view. **Automatic** permits the listed additive switch only. **Manual**, **approval**, **provider**, and **regulatory** identify the separate prerequisite. Unavailable operations are called out in the boundary column. Founder rows remain outside tenant activation and under their existing operator/admin boundaries.

## Subscriber inventory

| Verified module | View or feature | Classification | Verified aliases and APIs | Implementation and boundary |
|---|---|---|---|---|
| Dashboard | `dashboard` | active | `b01/home`; `/api/saas/dashboard`, `/api/saas/command-centre`, `/api/saas/pipeline/overview` | `src/server.js`, `src/saas-platform.js`, `src/pipeline.js`. Role-filtered workspace summary. |
| Business setup | `onboarding` | manual | `b08/settings`; `/api/saas/onboarding` | `src/server.js`, `src/onboarding-interview.js`. Existing settings and descriptive plan approval. |
| CRM and customers | `customers` | priority | `b02/customers`; `/api/saas/customers` | `src/saas-platform.js`, `src/server.js`. Existing customer records and access. |
| Enquiries | `enquiries` | priority | `b02/enquiries`; `/api/saas/pipeline/enquiry` | `src/pipeline.js`. Existing enquiries and approval boundaries. |
| Quotations | `quotes` | priority | `b02/quotes`; `/api/saas/pipeline/quote` | `src/pipeline.js`. Existing quote workflow; separate issue/acceptance actions. |
| Bookings | `bookings` | priority | `b02/bookings`; `/api/saas/pipeline/booking` | `src/pipeline.js`. Existing booking workflow; services and hybrid priority. |
| Jobs | `jobs` | priority | `b02/jobs`; `/api/saas/work-orders` | `src/server.js`, `src/pipeline.js`. Existing jobs, assignment and access boundaries. |
| Work orders | `jobs` | priority | `b02/jobs`; `/api/saas/work-orders`, `/api/saas/work-orders/skill-suggestions` | `src/server.js`, `src/pipeline.js`. Same Jobs view, no duplicate priority. |
| Worker allocation | `jobs` | approval | `b02/jobs`, `b02/bookings`; `/api/saas/work-orders` | `src/server.js`, `src/pipeline.js`. Worker offers and assignment reviews remain separate. |
| Workforce compliance | `workforce` | regulatory | `b03/workers`; `/api/saas/workers` | `src/server.js`, `src/saas-platform.js`. Verification evidence and individual eligibility retained; VEVO is a manual portal record. |
| Offshore staff | `offshore` | regulatory | `b03/offshore`; `/api/saas/workers/offshore` | `src/saas-platform.js`, `src/business-ops.js`. Existing worker records; offshore eligibility and checks separately reviewed. |
| AI receptionist | `receptionist` | provider | `b04/receptionist`; `/api/saas/receptionist-profile`, `/api/saas/service-requests/receptionist` | `src/server.js`, `src/saas-platform.js`, `src/business-hub.js`. Number, routing and provider setup in Communications. |
| Unified inbox | `comms` | provider | `b04/inbox`; `/api/saas/comms/channels`, `/api/saas/comms/threads` | `src/server.js`, `src/comms/routes.js`, `src/saas-platform.js`. Local inbox; live channels configured separately. |
| Email and messaging | `mail` | provider | `b04/email`, `b04/calls`; `/api/saas/mail` | `src/mail-centre.js`, `src/comms/routes.js`. Local mail and separate send permissions/provider. |
| Invoices | `businessinvoices` | priority | `b07/invoices`; `/api/saas/pipeline/invoice` | `src/pipeline.js`, `src/finance/routes.js`. Existing invoices; issue remains a separate action. |
| Payments | `finpayments` | approval | `b07/ledger`; `/api/saas/payments`, `/api/saas/payments/overview`, `/api/saas/payments/settings` | `src/payments.js`, `src/finance/routes.js`. Manual/bank records plus separately verified card rails; no automatic financial action. |
| Accounting and GST | `finance` | priority | `b07/ledger`; `/api/saas/finance`, `/api/saas/finance/overview`, `/api/saas/finance/jobs` | `src/finance/routes.js`, `src/server.js`, `src/saas-platform.js`. Bookkeeping surface with existing finance permissions; settings separately configured. |
| Marketing | `growth` | approval | `b05/growth`; `/api/saas/growth/overview`, `/api/saas/growth/calendar` | `src/growth.js`. Drafts and calendar; publication requires connection and approval. |
| Campaigns | `campaignstudio` | approval | `b05/campaigns`; `/api/saas/business-hub/campaign` | `src/growth.js`, `src/comms/routes.js`. Consent and provider authorisation precede sending. |
| Social media | `integrations` | provider | `b05/growth`, `b08/connections`; `/api/saas/integrations/self-service` | `src/server.js`, `src/integration-runtime.js`. Per-provider setup and owner permission. |
| Content studio | `media` | automatic | `b05/studio`; `/api/saas/media`, `/api/saas/video-renders` | `src/server.js`, `src/studio-editor.js`, `src/reel-maker.js`, `src/ai-video.js`. Opt-in local switch and capacity/renderer checks; hosted AI calls separately authorised. |
| Website management | `websitehub` | manual | `b06/website`; `/api/saas/service-requests/website` | `src/saas-platform.js`, `src/website/hub.js`. Service request surface; automated registrar provisioning unavailable in this flow. |
| SEO | `visibility` | provider | `b06/search`, `b06/search-console`, `b06/backlinks`; `/api/saas/seo/overview` | `src/seo/routes.js`, `src/seo-cluster.js`. Local readiness views; external source connections separate. |
| AI approvals | `approvals` | active | `b01/approvals`; `/api/saas/approvals` | `src/server.js`. Existing role- and scope-bound approval queue. |
| Files and documents | `archive` | active | `b05/studio`, `b08/print`, `b02/archive`; `/api/saas/media`, `/api/saas/business-archive` | `src/server.js`, `src/saas-platform.js`, `src/business-hub.js`. Existing archive and uploads with current access; no move or deletion. |
| Reports | `finreports` | priority | `b08/print`, `b07/ledger`; `/api/saas/finance/overview` | `src/finance/routes.js`, `src/saas-platform.js`. Existing reports; finance read remains mandatory. |
| Analytics | `dashboard/finreports` | priority | `b01/home`, `b07/ledger`, `b06/search`; `/api/saas/dashboard`, `/api/saas/finance/overview` | `src/server.js`, `src/finance/routes.js`, `src/saas-platform.js`. Finance reports may be prioritised; external analytics remain separate. |
| Branding | `onboarding` | manual | `b08/settings`; `/api/saas/branding` | `src/server.js`. Existing branding settings. |
| Notifications | `dashboard` | provider | `b01/home`; `/api/saas/notifications`, `/api/saas/notification-preferences` | `src/server.js`, `src/notifications.js`. Local notices; outbound delivery settings separate. |
| Help and support | `support` | active | `b08/help`, `b08/support-access`; `/api/saas/support-access` | `src/server.js`, `src/saas-platform.js`, `src/operator-console.js`. Existing help and support requests. |
| Integrations | `integrations` | provider | `b08/connections`; `/api/saas/integrations/self-service` | `src/server.js`, `src/integration-runtime.js`. Connection verification and credentials remain owner-controlled. |
| SEO Command Centre and reports | `seoreports` | provider | `b06/seo`, `b06/reports`, `b06/analytics`; `/api/saas/seo/command`, `/api/saas/seo/dashboard`, `/api/saas/seo/reports` | `src/seo/routes.js`. Local reports and separate external data authorisation. |
| Technical SEO audit and keyword clusters | `seoaudit` | manual | `b06/audit`, `b06/keywords`; `/api/saas/seo/audit`, `/api/saas/seo/keywords` | `src/seo/routes.js`. Audits are explicit actions; no crawl on activation. |
| Google Integration Centre and local SEO | `seogoogle` | provider | `b06/google`, `b06/local`; `/api/saas/seo/google`, `/api/saas/seo/local` | `src/seo/routes.js`. Google OAuth and live verification separate. |
| Content Studio and Website Builder | `seostudio/seobuilder` | manual | `b06/studio`, `b06/builder`; `/api/saas/seo/studio`, `/api/saas/seo/sites` | `src/seo/routes.js`. Local editor; AI drafts and publish approvals separate. |
| AI automations and approvals | `automations` | approval | `b01/automations`, `b01/approvals`; `/api/saas/automation/engine`, `/api/saas/automation/workflows`, `/api/saas/automation/runs`, `/api/saas/automation/audit`, `/api/saas/approvals` | `src/automation/routes.js`, `src/server.js`. Existing approval and scheduling controls; automatic activation unavailable. |
| Automation settings | `automation` | manual | `b08/automation`; `/api/saas/automation`, `/api/saas/approvals`, `/api/saas/payments/settings` | `src/automation/routes.js`, `src/server.js`, `src/business-ops.js`, `src/payments.js`. Configured in Setup; no timers or policies changed. |
| Unified Inbox (all folders and AI triage) | `unifiedinbox` | provider | `b04/unified`; `/api/saas/comms/unified`, `/api/saas/comms/unified/suggestions` | `src/comms/routes.js`. Local inbox; external channels and AI separately configured. |
| Call handling (voice) | `voiceflow` | provider | `b04/voice`; `/api/saas/comms/voice` | `src/comms/routes.js`. Call routing/provider verification separate. |
| Campaign Studio and consent | `campaignstudio` | approval | `b05/campaign-studio`, `b05/consent`; `/api/saas/growth/campaigns`, `/api/saas/comms/consents` | `src/growth.js`, `src/comms/routes.js`. Consent, provider and individual sending approvals. |
| Quotes, estimates, deposits and tax invoices | `finsales` | active | `b07/sales`; `/api/saas/finance/hub`, `/api/saas/finance/documents`, `/api/saas/finance/settings` | `src/finance/routes.js`. Drafting/approvals exist; card collection separately verified. |
| Payments, receipts and refunds | `finpayments` | approval | `b07/payments-refunds`; `/api/saas/finance/receipts`, `/api/saas/finance/refunds` | `src/finance/routes.js`, `src/payments.js`. Refund lifecycle preserved; card dispatch is a separate approved action. |
| Bank reconciliation | `finreconcile` | manual | `b07/reconcile`; `/api/saas/finance/reconciliation` | `src/finance/routes.js`. Owner/staff finance workflow; import and reconciliation separate. |
| Financial reports and GST | `finreports` | priority | `b07/reports`; `/api/saas/finance/reports/pl`, `/api/saas/finance/reports/gst`, `/api/saas/finance/reports/aged`, `/api/saas/finance/insights` | `src/finance/routes.js`. Same finance reporting view, priority deduplicated. |
| Finance settings, compliance and audit | `fincompliance` | manual | `b07/compliance`; `/api/saas/finance/compliance`, `/api/saas/finance/audit`, `/api/saas/finance/rules` | `src/finance/routes.js`. Rules, audit and tax settings require finance review. |
| Change plan | `finplan` | approval | `b09/change-plan`; `/api/saas/finance/plan-changes` | `src/finance/routes.js`. Plan change is separately approved; no purchase from activation. |

## Additional existing subscriber controls

| Capability | Classification and existing operational source |
|---|---|
| `stock` / inventory products | Automatic additive switch in `src/module-rules.js`, with local stock-item and movement routes in `src/saas-platform.js`. Capacity comes from `src/entitlements.js`. Rollback keeps the switch on when any stock or movement record exists. |
| Services and product activities | Existing onboarding service list and descriptive activity packs in `src/onboarding-proposal.js` and `src/workspace-composition.js`; stock keeps its separate inventory items. A standalone storefront or industry product system is outside this activation scope. |
| `hiring` | Manual recruitment configuration through People → Hiring (`src/hiring.js`); candidate intake and provider-assisted drafts stay distinct. |
| `meetings` | Provider/configuration prerequisite via Communications → Video Meetings (`src/meetings.js`); existing meeting operations and invitations use their own policies. |
| `media` details | Local render availability from `src/media-tools.js`. The switch gates existing routes; a render/export or hosted AI request still needs its own explicit request and authorisation. Automated Media Studio rollback is deferred to preserve projects, exports and in-flight work. |
| `website`, `growth`, `offshore`, `receptionist` | Optional switches in `src/module-rules.js`, with manual, provider, approval or regulatory steps above. Activation does not change their value. |
| Roles, delegated permissions, and entitlements | `src/staff-access.js` and `src/server.js` enforce the active membership, role ceilings and staff grants. `src/entitlements.js` applies plan and per-create limits. The activation registry uses the existing role read definitions and checks Stock/media capacity at preview and approval. |
| Workspace plans and pipeline | `src/workspace-configuration.js`, `src/workspace-composition.js`, `src/onboarding-proposal.js`, and `src/pipeline.js`. Service, product and hybrid templates reuse canonical stage identifiers. Additive guidance never rewrites bookings, work orders, stage assignments, or communication schedules. |
| Route reconciliation | `saas/workspace-nav.js` defines existing canonical views and legacy aliases. `src/staff-access.js` maps request families to permissions and leaves action enforcement to the corresponding API. `src/workspace-activation-capabilities.js` keeps a bounded view allowlist, with no fallback that promotes an unknown route. |

## Founder inventory outside subscriber activation

| Verified founder module | Classification | Verified aliases and read APIs | Implementation / separate prerequisite |
|---|---|---|---|
| Subscriber administration | Restricted to the existing operator/admin surface | `f02/subscribers`; `/api/operator/subscribers` | `src/operator-console.js`. Existing operator authority |
| Organisation management | Restricted to the existing operator/admin surface | `f02/subscribers`; `/api/operator/subscribers` | `src/operator-console.js`. Existing operator authority |
| Subscription plans | Restricted to the existing operator/admin surface | `f03/legacy:subscribers`, `f09/platform/configuration`; `/api/admin/subscription-plans`, `/api/operator/platform/configuration` | `src/subscribers.js`, `src/platform-health.js`. Existing operator authority |
| Platform billing | Restricted to the existing operator/admin surface | `f03/invoices`, `f03/legacy:subpay`; `/api/operator/invoices` | `src/operator-console.js`. Stripe for platform card payments |
| Revenue analytics | Restricted to the existing operator/admin surface | `f01/platform/revenue`; `/api/operator/platform/revenue` | `src/platform-health.js`. Figures are Oprun records; reconcile with Stripe |
| Infrastructure status | Restricted to the existing operator/admin surface | `f01/system`; `/api/operator/system`, `/api/operator/jobs` | `src/observability.js`, `src/job-queue.js`. Existing operator authority |
| Platform SEO and website | Restricted to the existing operator/admin surface | `f06/platform/seo`; `/api/operator/seo/command`, `/api/operator/seo/audit` | `src/operator-console.js`, `src/server.js`. Google service account for Search Console and GA4 |
| Platform automations | Restricted to the existing operator/admin surface | `f07/platform/automation`; `/api/operator/automation`, `/api/operator/automation/audit` | `src/automation/routes.js`. Deployments and key rotation are always done by a person |
| Storage and backups | Restricted to the existing operator/admin surface | `f01/platform/backups`; `/api/operator/platform/backups` | `src/platform-health.js`. AWS S3 buckets and keys |
| AI usage and costs | Restricted to the existing operator/admin surface | `f01/platform/ai-usage`; `/api/operator/platform/ai-usage` | `src/platform-health.js`. Provider cost is not recorded by Oprun |
| Platform marketing | Restricted to the existing operator/admin surface | `f06/records:prospect`, `f06/records:campaign`, `f06/records:content`; `/api/operator/records/prospect`, `/api/operator/records/campaign` | `src/operator-console.js`, `src/server.js`. Records only; publishing needs providers |
| System email | Restricted to the existing operator/admin surface | `f04/mail`; `/api/operator/mail` | `src/mail-centre.js`. Resend for sending |
| Support tickets | Restricted to the existing operator/admin surface | `f04/records:ticket`, `f04/support-access`; `/api/operator/records/ticket`, `/api/operator/support-access` | `src/operator-console.js`. Existing operator authority |
| Security and audit logs | Restricted to the existing operator/admin surface | `f08/audit`; `/api/operator/audit` | `src/platform-identity.js`. Existing operator authority |
| Feature flags | Restricted to the existing operator/admin surface | `f09/platform/configuration`, `f09/complimentary`; `/api/operator/platform/configuration`, `/api/operator/complimentary` | `src/platform-health.js`, `src/operator-console.js`. Plan and grant based; no runtime on/off switches |
| Compliance | Restricted to the existing operator/admin surface | `f08/platform/compliance`; `/api/operator/platform/compliance` | `src/platform-health.js`. Existing operator authority |
| Platform configuration | Restricted to the existing operator/admin surface | `f09/platform/configuration`, `f09/staff`; `/api/operator/platform/configuration` | `src/platform-health.js`. Existing operator authority |
| Newsletter campaigns (platform) | Restricted to the existing operator/admin surface | `f06/platform/campaigns`; `/api/operator/campaigns`, `/api/operator/comms/overview` | `src/comms/routes.js`. Resend and PLATFORM_MAIL_FROM for sending |
| Plan prices, renewals, dunning and revenue | Restricted to the existing operator/admin surface | `f03/platform/finance`; `/api/operator/finance/plans`, `/api/operator/finance/renewals`, `/api/operator/finance/dunning`, `/api/operator/finance/revenue` | `src/finance/routes.js`. Existing operator authority |
| Reliability and backups | Restricted to the existing operator/admin surface | `f07/platform/reliability`; `/api/operator/reliability` | `src/reliability/index.js`. AWS S3 backup bucket and keys; not verified against live AWS |

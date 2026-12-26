# Connections and Voice continuity register

**Production release HOLD.** This register records code paths and synthetic qualification. No production account, consent grant, registration, carrier route, delivery or settlement was verified.

## Reading a connection

Founder readiness describes platform configuration and callback checks. Only the workspace owner manages self-service credentials. A platform developer app can broker consent. The business owns the account grant and selects its resources. A workspace app overrides the platform app where supported. Assigned staff use Channel Operations under separate resource and action permissions.

A configured app can still need external review. Pending sign-in, account confirmation, a successful check and resource selection are distinct steps. A recent successful check applies only to the tested capabilities. A failed or partial check needs review. Reconnect after expiry or loss of permission. Disconnect removes local access. Also revoke the app or key at the provider and review remote webhooks, routing and pending deliveries. Local removal cannot undo a request already accepted remotely.

## Provider inventory

The eleven self-service cards come from src/server.js. Capability limits follow src/integration-runtime.js, src/integration-insights.js, src/channel-providers.js and src/channel-operations.js. Each row needs its own grant and applicable provider review. Earlier observations in AUDIT-2026-11-01.md are historical.

| Service | Implemented scope | Remaining gates or limits |
| --- | --- | --- |
| Facebook and Instagram | Meta sign-in, Pages and linked professional accounts, figures, posts, media and comment workflows | Page access, linked parent, publishing permissions and approval. No general direct messaging here |
| WhatsApp Business | Business portfolio, WABA and phone selection, signed inbound events and replies | Number registration, webhook subscription, messaging window, approval and consent. Charges may apply |
| Google and Workspace Gmail | Mailbox selection, inbox sync and approved replies | Restricted scopes and Google review. No general Workspace administration |
| YouTube | Channel discovery, figures, comments, replies and video adapter | Upload scope, media eligibility, privacy choice and approval |
| Google Business Profile | Locations, reviews, replies and local posts | Verified eligible location and scope |
| Search Console, Analytics, Tag Manager, Google Ads | Independent property and account discovery, available reporting | API access per service. Ads reporting also requires a developer token. No ad purchase or tag deployment through Connections |
| TikTok | Identity, permitted figures, video list and creator video workflow | Separate statistics and publish grants, privacy selection and provider processing |
| X / Twitter | Identity, counters and post adapter | Access tier, write scope and media.write for media |
| Snapchat | Marketing identity only | Publishing and general reporting unavailable |
| Website | HTTPS address, DNS TXT proof and recorded form enquiries | DNS ownership and separate form installation. No universal CMS login |
| Email and SMS | Subscriber Resend domain and Telnyx sender verification, signed events and receipts | Provider signing keys and tenant webhook URL, consent and sender eligibility. Sender names cannot receive replies. Platform SMTP and notices remain separate |
| Telnyx Phone and AI Receptionist | Separate status and setup. Optional browser calling for a verified numeric SMS sender. D-R12 uses subscriber keys | Review outbound settings and charges before opting in. SMS disconnection invalidates derived calling credentials. Independently connected Receptionist remains separate |
| Stripe and PayPal | Separate business Payments setup | Financial roles, provider verification, signed events and settlement controls. No payment action from Connections |
| Zoom | Separate Video Meetings workflow | Meeting permissions and provider configuration |
| Microsoft, Microsoft 365, Outlook and LinkedIn | No subscriber OAuth connector in this inventory | Future registration, consent, adapters and qualification. A Studio format does not publish content |
| Xero, MYOB and QuickBooks | No direct account sync here | File import and finance classification confer no remote access |
| Platform infrastructure | AI generation and speech, storage, backup, hosting and platform delivery are administered separately | No subscriber grant through this directory. See docs/release/INTEGRATIONS.md for infrastructure scope |

Communications and CRM consume authorised messages, receipts and enquiries. Social, Studio and Grow still require eligible resources, separate publishing approvals and permitted media. Drafts, plans and generated assets confer no spending authority. The Founder legacy TikTok account is separate from subscriber accounts.

## Step 2368 continuity

Keep strict consent in force. Inbound AI answering, transcription and voicemail recording remain blocked without compliant consent. Retain the permitted transfer or apology fallback. Carrier service, number ownership, routing, webhook verification, emergency handling and charging still need separate controlled acceptance. A saved configuration cannot establish live activation. Preview depends on available sample assets or local device speech. Older configurations lacking step evidence must save voice, booking and approval preferences before re-enabling. Carry forward the incomplete automated accessibility check on call review for manual assessment. Preserve recording privacy, tenant isolation and financial approval controls.

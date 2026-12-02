# Oprun public content: owner approval register

Generated from the source data by `node scripts/web04-approval-register.mjs`; `--check` fails if this file is out of date. The wording below is exactly what would be published.

**How approvals work.** Each item is a separate owner decision. Approving one item approves nothing else. Central engineering acceptance is not owner publication approval. Nothing is published until its own item and its public-visibility item are both approved, the decision is recorded in the source data with a date, and the site is rebuilt and released through the normal release process.

| Status key | Meaning |
|---|---|
| APPROVED | Owner approval recorded in the source data, with its date |
| PENDING | Awaiting the owner |
| DRAFT | Proposed wording awaiting the owner |
| NOT STARTED | Needs owner-supplied facts or media first |

## 1. Founder

| Item | Value | Status |
|---|---|---|
| Full name | Faizan Sabir | APPROVED 2026-12-02 |
| Designation | Founder & CEO, Oprun | APPROVED 2026-12-02 |
| Brand slogan | RUN THE WORLD. | Recorded |

### F-001 · Founder introduction · DRAFT

> Faizan Sabir is the Founder & CEO of Oprun. He is building Oprun as one adaptive platform that shapes itself around each business, whatever it does and wherever it operates, so the people who run it stay in control.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-002 · Vision · DRAFT

> Our vision is a business platform that adapts to every business — services, products or both, in any industry and, over time, in many countries — bringing people, operations and artificial intelligence together so owners can focus on their customers, their work and their growth.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-003 · Mission · DRAFT

> Our mission is to take routine work off business owners' hands — enquiries, quotes, bookings, invoices, stock and paperwork — while keeping people in charge: each business decides how much its AI may prepare or do, and anything that matters waits for a person to approve it.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-004 · Brand philosophy (RUN THE WORLD.) · DRAFT

> RUN THE WORLD. starts with running your own world well: your customers, your team and your day. Oprun prepares the work and adapts to the way you operate. You decide. You approve.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-005 · Biography · NOT STARTED

No biography has been drafted, because it must be built only from facts the owner supplies. To prepare one, the owner provides, in their own words, whatever they want public:

- background relevant to Oprun (for example, why Oprun was started);
- any roles, experience, qualifications or achievements to mention, each confirmed as accurate and publishable;
- location to state publicly, if any.

Nothing about qualifications, history or achievements is inferred or invented. Approval gate: `biographyApproved` (separate from the other founder wording).

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-006 · Founder portrait · NOT STARTED

- Source: the original photograph supplied by the owner. No generated or substitute person.
- Deliverable: a professionally prepared version that keeps a recognisable likeness, with sensitive metadata (for example GPS) removed, a 4:5 crop for the profile, and responsive sizes as local `/saas/` images.
- Alt text (proposed): "Faizan Sabir, Founder & CEO of Oprun."
- Rights: the owner confirms they hold the rights to publish the photograph and any edited version.
- Approval gate: `portraitApproved`.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-007 · Founder introduction video (optional) · NOT STARTED

- Recorded by or with the owner; no synthetic likeness or voice of the owner.
- Needs: usage rights, a local video file, `.vtt` captions and a full transcript. No autoplay; native controls.
- Placement: below the Vision, Mission and RUN THE WORLD. panels.
- Approval gate: `videoApproved` (and media rights).

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### F-008 · Founder section public visibility · PENDING

Publishes the Founder section on the home page once identityApproved, designationApproved, portraitApproved, contentApproved are approved. Gate: `publicVisibilityApproved`.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

## 2. AI workforce

The 13 standard platform reporting jobs are deterministic background jobs and are never presented as AI identities; no approval is requested for them.

The 13 candidates below come from the GROK-05B reconciliation. They are unapproved, not operating, and have no verified capabilities. Each needs its own separate decisions:

- identity and public name (`identityApproved`);
- department, designation, role and responsibilities (`contentApproved`);
- introduction and identity story (`contentApproved`);
- verified capabilities, each with private engineering evidence (capability verification);
- operational limitations and human approval boundaries (`contentApproved`);
- an original AI portrait, its usage rights and the AI disclosure label "AI identity · illustrated portrait" (`portraitRightsApproved`);
- optionally an introduction video with rights, captions and a transcript;
- public visibility (`publicVisibilityApproved`).

Required gates per identity: `identityApproved`, `contentApproved`, `portraitRightsApproved`, `publicVisibilityApproved`. Classification must be one of verified AI (active, with evidence), provider-dependent, configured but inactive, or proposed. Public text may not claim 24-hour service, autonomous execution, regulatory authorisation or professional qualifications.

| ID | Proposed name | Area from GROK-05B | Classification | Status |
|---|---|---|---|---|
| W-009 | Adrian Cole | Product guidance | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-010 | Mira Ellison | Receptionist | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-011 | Nia Okonkwo | Communications drafting | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-012 | Rowan Peck | Channel analysis and editing | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-013 | Leila Nasir | Media Studio planning | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-014 | Jules Hart | Website content | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-015 | Soren Vale | Growth | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-016 | Priya Raman | Search guidance | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-017 | Ellis Ward | Account notes | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-018 | Hamish Crowe | Recruitment content | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-019 | Quinn Adler | Operations drafting | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-020 | Vera Lin | Draft review | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |
| W-021 | Tomas Reed | Captions and translation | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |

The private owner review groups the candidates into Front office, Communications, Growth and media, Operations and People. That grouping, and the designation pattern "<area> (proposed)", are review placeholders requiring their own decision.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

## 3. Interactive showroom

Status: content PENDING, public visibility PENDING. Default preview time 10 seconds (choices 5, 10, 15, 20). Engineering labels: "Engineering complete; not yet release-qualified" or "Engineering partly complete; not yet release-qualified". Release label on every feature: "Not yet release-qualified: release checks in progress".

Section heading and introduction:

> See Oprun at work
> Short previews of every feature, and a full step-by-step demonstration of each. All examples are made up: nothing is sent, saved or charged.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-022 · Adaptive business onboarding (Getting started)

| Field | Wording |
|---|---|
| Preview line | Oprun sets up a workspace that fits how your business actually works. |
| Description | After you sign up, Oprun asks about your business and proposes a workspace setup. Nothing changes until you review the proposal and approve it. |
| What is built | The setup interview and the proposal you approve are built into the workspace. |
| Synthetic workflow | 1. You: Create an account and open the setup interview<br>2. Oprun: Asks short questions about your services, team and area<br>3. Oprun: Prepares a proposed workspace setup<br>4. You: Review the proposal and approve it (waits for your approval)<br>5. Oprun: Switches on the parts you approved |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Sign up and complete the setup interview. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | AI suggestions during setup are advice only; you choose what is switched on.<br>More languages and regional settings are still being added. |
| Feature page link | Start your free trial (/start) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-023 · Business interviews (Getting started)

| Field | Wording |
|---|---|
| Preview line | A guided conversation about your business, in plain words. |
| Description | The interview records what you sell, who does the work and how customers reach you. Your answers shape the workspace proposal, and you can come back and change them. |
| What is built | Interview answers are saved to your workspace and feed the setup proposal. |
| Synthetic workflow | 1. Oprun: Asks what your business does<br>2. You: Answer by typing or choosing options<br>3. Oprun: Summarises your answers for you to check<br>4. You: Finish the interview and review the proposal (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Nothing extra to set up. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Confirming your time zone at registration is still being refined. |
| Feature page link | See industries (/for) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-024 · Service, product and hybrid workspaces (Getting started)

| Field | Wording |
|---|---|
| Preview line | One platform, shaped for service work, product sales, or both. |
| Description | Service businesses see jobs and bookings first. Product businesses see stock and orders. Hybrid businesses get both. The approved setup decides which tools appear. |
| What is built | Workspace configuration keeps a record of each approved setup and adapts the workspace to it. |
| Synthetic workflow | 1. You: Approve a service, product or hybrid setup (waits for your approval)<br>2. Oprun: Shows the tools that match your setup<br>3. You: Change the setup later if your business changes (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Approve your workspace setup. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Industry and location settings guide your workflows; they are not legal advice. |
| Feature page link | See industries (/for) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-025 · Customer management (Customers and sales)

| Field | Wording |
|---|---|
| Preview line | One record per customer, with their jobs and messages. |
| Description | Contact details, past jobs and conversations sit on one page, so anyone you allow can pick up where you left off. |
| What is built | Customer records are linked to enquiries, jobs and message threads, with access set by each person's role. |
| Synthetic workflow | 1. Customer: Gets in touch for the first time<br>2. Oprun: Creates or matches the customer record<br>3. You: See their history on one page<br>4. You: Merge duplicate records (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Import existing customers from a spreadsheet, if you have them. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Workers and contractors only see the jobs assigned to them.<br>Privacy, export and retention controls are still being completed. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-026 · Enquiries (Customers and sales)

| Field | Wording |
|---|---|
| Preview line | Every enquiry lands in one list, ready to quote. |
| Description | Enquiries from your website, email and connected channels arrive in one place, linked to the customer, so nothing is retyped. |
| What is built | The enquiry pipeline records each enquiry and links it to the customer, quote and job. |
| Synthetic workflow | 1. Customer: Sends an enquiry from your website form<br>2. Oprun: Adds it to your enquiries with the customer linked<br>3. Oprun: Drafts a reply for you<br>4. You: Approve and send the reply (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Connect the channels you want enquiries from. |
| Outside services | Each outside channel needs your own account with that service. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Each incoming channel is checked separately before it is relied on. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-027 · Quotations (Customers and sales)

| Field | Wording |
|---|---|
| Preview line | Turn an enquiry into a quote with the details carried across. |
| Description | Draft a quote from the enquiry, send it once you approve it, and see when the customer accepts. Accepting proposes a booking. |
| What is built | Quotes are created from enquiries, and customer acceptance is recorded against the quote. |
| Synthetic workflow | 1. You: Open an enquiry and choose Make a quote<br>2. Oprun: Fills in the customer and the work requested<br>3. You: Check the prices and approve the quote (waits for your approval)<br>4. Customer: Opens the quote and accepts it<br>5. Oprun: Proposes a booking for you to confirm (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Add your services and prices. |
| Outside services | A payment link on a quote needs your own Stripe or PayPal account. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Sending a quote always waits for a person. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-028 · Bookings (Customers and sales)

| Field | Wording |
|---|---|
| Preview line | Accepted work becomes a confirmed booking on your calendar. |
| Description | Book from an accepted quote or straight onto the calendar. Confirming a booking is your decision. |
| What is built | Appointments are created from quotes or directly, using your team's calendar permissions. |
| Synthetic workflow | 1. Oprun: Proposes a time from an accepted quote<br>2. You: Confirm the booking (waits for your approval)<br>3. Oprun: Adds it to the calendar and the job list |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Set your working hours. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Confirming a booking always waits for a person. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-029 · Jobs (Work and people)

| Field | Wording |
|---|---|
| Preview line | Jobs your crew can run from a phone. |
| Description | Assigned workers see their jobs, addresses and notes, take photos on site and mark work complete. They never see prices unless you allow it. |
| What is built | Work orders can be scheduled and offered to eligible workers, who accept or decline the offer. |
| Synthetic workflow | 1. You: Create a job from a booking<br>2. Oprun: Lists the workers you could offer it to<br>3. You: Offer the job (waits for your approval)<br>4. Worker: Accepts the offer on their phone<br>5. Worker: Adds photos and marks the job complete |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Invite your workers. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | You record work rights; Oprun does not yet block an offer automatically based on them. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-030 · Workforce (Work and people)

| Field | Wording |
|---|---|
| Preview line | Worker records, licences and permissions in one place. |
| Description | Record work rights, licences and expiry dates, invite workers to add their own details, and decide exactly what each person can see and do. |
| What is built | Staff records and per-person permissions are built in; workers and contractors cannot be given access to money or the customer list. |
| Synthetic workflow | 1. You: Send a worker a secure invitation<br>2. Worker: Adds their own details and documents<br>3. You: Record work-rights check results (waits for your approval)<br>4. You: Set what they can see and do (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Invite your team. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | You run work-rights checks on the official government services and record the result.<br>Identity document verification is not switched on. |
| Feature page link | People and compliance (/features#people) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-031 · Products and inventory (Products)

| Field | Wording |
|---|---|
| Preview line | Stock that knows where it went. |
| Description | Keep a list of your stock items, record what comes in and goes out, and see what each job used. |
| What is built | Stock items and stock movements are recorded, with owner checks on stock operations. |
| Synthetic workflow | 1. You: Add a stock item and its quantity<br>2. Worker: Records what a job used<br>3. Oprun: Updates the stock count and the job's costs |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Add your stock items. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Stock valuation reporting is still being built. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-032 · Fulfilment (Products)

| Field | Wording |
|---|---|
| Preview line | Track product orders from accepted to delivered. |
| Description | Owners can move product orders through their fulfilment steps, with the stock and the customer kept in step. |
| What is built | Owner commercial operations cover order fulfilment steps with owner and domain checks. |
| Synthetic workflow | 1. Customer: Accepts a quote for products<br>2. You: Confirm the order (waits for your approval)<br>3. You: Mark it packed and sent<br>4. Oprun: Updates stock and the customer record |
| Engineering | Engineering partly complete; not yet release-qualified |
| Setup | Owner access is required. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Some fulfilment steps are still being completed.<br>Available to business owners only. |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-033 · Finance and invoices (Money)

| Field | Wording |
|---|---|
| Preview line | Invoice the moment the job is done. |
| Description | Turn a finished job into an invoice, issue it when you approve it, and take payment through your own payment account. Oprun never holds your money. |
| What is built | Invoices are created from jobs and issued with Finance permissions; Finance also keeps documents, reports and bank reconciliation. |
| Synthetic workflow | 1. Worker: Marks the job complete<br>2. Oprun: Drafts the invoice from the job<br>3. You: Approve and issue the invoice (waits for your approval)<br>4. Customer: Pays through your payment link<br>5. Oprun: Records the payment and the receipt |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Add your business and tax details.<br>Connect your payment account if you want card payments. |
| Outside services | Card payments need your own Stripe or PayPal account. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Oprun does not replace your accountant.<br>A quarterly GST summary for your BAS is on the roadmap. |
| Feature page link | Money (/features#money) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-034 · Communications (Communication)

| Field | Wording |
|---|---|
| Preview line | Calls, texts and email in one inbox. |
| Description | Every conversation with a customer is in one thread. Oprun drafts the reply; you read it, change it if you like, and send it. |
| What is built | The unified inbox keeps threads per customer, with consent and unsubscribe records for marketing messages. |
| Synthetic workflow | 1. Customer: Replies by email<br>2. Oprun: Adds it to their thread<br>3. Oprun: Drafts a reply<br>4. You: Edit and approve the reply (waits for your approval)<br>5. Oprun: Sends it from your business |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Connect your email and messaging accounts. |
| Outside services | Email, SMS and WhatsApp need accounts with those services. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Bulk email campaigns stay off until consent records and one-click unsubscribe are complete.<br>No message leaves the business until a person approves it. |
| Feature page link | Communications (/features#communications) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-035 · AI receptionist (Communication)

| Field | Wording |
|---|---|
| Preview line | An add-on that answers your business number. |
| Description | The receptionist answers calls, takes the caller's details and passes them to you. It is switched on per business once your number is set up. |
| What is built | Voice settings and inbound call handling are built, with owner-only controls. |
| Synthetic workflow | 1. Customer: Calls your business number<br>2. Oprun: Answers and takes the caller's details<br>3. Oprun: Adds a call note and an enquiry<br>4. You: Review the call and decide what happens next (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Arrange your business number for the add-on.<br>Choose the receptionist settings. |
| Outside services | Needs a phone number set up with a calling service. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | An add-on, switched on per business.<br>A setting on screen does not by itself allow call recording or bookings. |
| Feature page link | The AI receptionist (/receptionist) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-036 · AI office assistance (AI and control)

| Field | Wording |
|---|---|
| Preview line | Ask about your business in plain words. |
| Description | Ask who owes you money or what is waiting on you today, by typing or speaking. Oprun answers from your own records and prepares the work for you to approve. |
| What is built | The workspace assistant answers from your records and places drafts in your approvals. |
| Synthetic workflow | 1. You: Ask: who owes us money?<br>2. Oprun: Lists the overdue invoices from your records<br>3. Oprun: Drafts polite reminders<br>4. You: Approve the reminders you want sent (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Nothing extra to set up. |
| Outside services | Uses Oprun's AI service; you do not need your own account. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | AI answers can be wrong; check anything important.<br>Anything that sends, pays, publishes or deletes needs a person to approve it. |
| Feature page link | AI and approvals (/features#ai) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-037 · Approvals (AI and control)

| Field | Wording |
|---|---|
| Preview line | Nothing leaves your business until a person says yes. |
| Description | Drafted replies, quotes, invoices and posts wait for a decision. In the email centre, editing a draft resets its approval, so what goes out is exactly what was approved. |
| What is built | The approvals queue records each decision, and only people allowed to decide can approve. |
| Synthetic workflow | 1. Oprun: Prepares a drafted email for approval<br>2. You: Open it and make a change<br>3. Oprun: Resets the approval because the draft changed<br>4. You: Approve the final version (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Choose who in your team can approve. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | (none) |
| Feature page link | AI and approvals (/features#ai) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-038 · Reporting (AI and control)

| Field | Wording |
|---|---|
| Preview line | See what needs you today and how the business is going. |
| Description | Your dashboard shows what is waiting on you, and Finance reports show money in and out. What each person sees depends on their role. |
| What is built | The dashboard is role-scoped, and Finance provides named reports. |
| Synthetic workflow | 1. You: Open the dashboard<br>2. Oprun: Shows today's approvals, jobs and overdue invoices<br>3. You: Open a Finance report for the month |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Nothing extra to set up. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Stock valuation reports are still being built. |
| Feature page link | Money (/features#money) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-039 · Marketing and growth (Growth and media)

| Field | Wording |
|---|---|
| Preview line | A month of posts drafted in your voice. |
| Description | Get a growth plan and a 30-day content calendar with posts written for each platform. You approve every post before it goes out. |
| What is built | Growth calendars and campaign drafts have explicit approval steps before anything is published. |
| Synthetic workflow | 1. You: Describe your services and area<br>2. Oprun: Drafts a 30-day content calendar<br>3. You: Edit and approve the posts (waits for your approval)<br>4. Oprun: Publishes approved posts to connected accounts |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Connect the social accounts you post to. |
| Outside services | Publishing needs your own social media accounts. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Some platforms get a ready-to-post reminder instead of automatic publishing.<br>Bulk email campaigns stay off for now. |
| Feature page link | Content and growth (/features#growth) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-040 · Media Studio (Growth and media)

| Field | Wording |
|---|---|
| Preview line | Plan and edit images and short videos for your business. |
| Description | Media Studio keeps your projects and versions in your workspace, so you can plan, edit and review content before it is used anywhere. |
| What is built | Studio projects and their versions are stored per business, with separate Studio roles. |
| Synthetic workflow | 1. You: Start a Studio project<br>2. Oprun: Keeps each version you save<br>3. You: Review the final version (waits for your approval)<br>4. You: Choose where it is used (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Nothing extra to set up. |
| Outside services | Some media tools use outside services. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Publishing outside Oprun always needs your approval.<br>Media rights and outside rendering services are still being checked. |
| Feature page link | Content and growth (/features#growth) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-041 · Bring in your existing records (Getting started)

| Field | Wording |
|---|---|
| Preview line | Move customers and records across from a spreadsheet or another system. |
| Description | Drop in a spreadsheet or an export from another system. Oprun reads the columns, shows a trial run of what would be imported, and saves nothing until you confirm. |
| What is built | The data import wizard checks the file with a server-side trial run before anything is saved. |
| Synthetic workflow | 1. You: Drop in a spreadsheet of customers<br>2. Oprun: Matches the columns to Oprun fields<br>3. Oprun: Shows a trial run of what would be imported<br>4. You: Confirm the import (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Export your records from your current system as CSV or JSON. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Large imports are split into smaller files (up to 1,000 rows each). |
| Feature page link | Customers and work (/features#customers) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-042 · Recruitment (Work and people)

| Field | Wording |
|---|---|
| Preview line | Write job ads and keep applicants in one place. |
| Description | Owners and admins draft job ads, approve them before they are used, and keep applications together. Editing an approved ad sends it back to draft. |
| What is built | Hiring has its own records and files, available to owners and admins only, with approval of each ad. |
| Synthetic workflow | 1. You: Draft a job ad<br>2. You: Approve the ad (waits for your approval)<br>3. Oprun: Keeps applications in one list<br>4. You: Change the ad; it returns to draft for approval (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Owner or admin access is required. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Posting to outside job boards is not included. |
| Feature page link | People and compliance (/features#people) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-043 · Customer payments (Money)

| Field | Wording |
|---|---|
| Preview line | Ask for payment and record it against the job. |
| Description | Send a payment request, show a QR code on site, or give bank details. Payments are recorded with a receipt, and money goes to your own payment account. |
| What is built | Payment requests, recorded payments and reminders are built, with Stripe, PayPal or bank details connected by the business. |
| Synthetic workflow | 1. You: Ask the customer for payment<br>2. Customer: Pays through your payment link<br>3. Oprun: Records the payment and the receipt<br>4. You: Refund only by your own decision (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Connect Stripe or PayPal, or add your bank details. |
| Outside services | Card payments need your own Stripe or PayPal account. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Oprun never holds your money.<br>Payment providers are checked separately before release. |
| Feature page link | Money (/features#money) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-044 · Video meetings (Communication)

| Field | Wording |
|---|---|
| Preview line | Start or schedule a video call with a private guest link. |
| Description | Start a call now or schedule one, and share a private link. A guest waits until someone in your business lets them in. Sound and picture go directly between the participants's browsers and are not recorded by Oprun. |
| What is built | Meeting rooms, the guest waiting room and call signalling run in Oprun for each business. |
| Synthetic workflow | 1. You: Schedule a meeting<br>2. Oprun: Creates a private guest link<br>3. Customer: Opens the link and waits<br>4. You: Let the guest in (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Nothing extra to set up. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Calls are not recorded.<br>Call quality depends on each participant's connection and browser. |
| Feature page link | Communications (/features#communications) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-045 · AI automations (AI and control)

| Field | Wording |
|---|---|
| Preview line | Build step-by-step automations that wait for approval. |
| Description | Set a trigger, conditions and a proposed action, then test it with a trial run. Each automation keeps its versions and a record of every run, and its action goes through your approval step. |
| What is built | The automation engine supports trial runs, versions and run history, with an approval step before an action is carried out. |
| Synthetic workflow | 1. You: Choose a trigger and conditions<br>2. Oprun: Runs a trial run and shows the result<br>3. You: Approve the automation (waits for your approval)<br>4. Oprun: Records every run |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Build and approve each automation. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Automations do not act outside the approval step.<br>Some actions depend on accounts you connect. |
| Feature page link | AI and approvals (/features#ai) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-046 · Exports and backups (AI and control)

| Field | Wording |
|---|---|
| Preview line | Print reports and download a full copy of your data. |
| Description | Owners can print reports and download a full backup of the business's data. Every export is recorded in the activity log. |
| What is built | The owner-only export hub creates printable reports and a full business backup, and logs each export. |
| Synthetic workflow | 1. You: Open exports<br>2. You: Download a full backup<br>3. Oprun: Records the export in the activity log |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Owner access is required. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Available to the business owner only. |
| Feature page link | AI and approvals (/features#ai) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-047 · Search and AI visibility (Growth and media)

| Field | Wording |
|---|---|
| Preview line | Check how your website shows up in search and AI answers. |
| Description | Oprun checks your public pages every week and gives a plain list of what to fix for search and AI-answer readiness. |
| What is built | Weekly checks cover search, answer-engine and AI readiness for each business's own website. |
| Synthetic workflow | 1. Oprun: Checks your public website pages<br>2. Oprun: Lists what to fix in plain words<br>3. You: Choose which fixes to make |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Add your website address. |
| Outside services | Search figures need your website connected to your own Google account. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Oprun cannot promise search rankings. |
| Feature page link | Content and growth (/features#growth) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-048 · Website builder (Growth and media)

| Field | Wording |
|---|---|
| Preview line | Build a new website or bring in the one you have. |
| Description | A step-by-step builder creates a new site, or you can transfer an existing one. Connecting your own domain and business email is guided from the same place. |
| What is built | The Website section offers a build wizard, transfer, domain and business email steps for each business. |
| Synthetic workflow | 1. You: Answer the builder's questions<br>2. Oprun: Shows a summary of what will be created<br>3. You: Approve and create the site (waits for your approval)<br>4. You: Connect your own domain |
| Engineering | Engineering partly complete; not yet release-qualified |
| Setup | Choose a domain you own or buy one. |
| Outside services | A domain and business email need a domain registrar and an email provider. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Some builder steps open the Website section instead of finishing in the wizard. |
| Feature page link | Content and growth (/features#growth) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-049 · Integration readiness (Connections and mobile)

| Field | Wording |
|---|---|
| Preview line | See which of your accounts are connected and ready. |
| Description | Connect your own accounts for payments, email, social media and search. Each connection shows whether it is ready, and you can disconnect it at any time. |
| What is built | Businesses connect their own accounts through self-service connections; each account belongs to the business. |
| Synthetic workflow | 1. You: Choose an account to connect<br>2. You: Sign in to that service and allow access (waits for your approval)<br>3. Oprun: Shows the connection as ready |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Sign in to each service you want to connect. |
| Outside services | Every connection needs your own account with that service. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Each outside service is checked separately before release. |
| Feature page link | Integrations (/integrations) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-050 · Mobile business management (Connections and mobile)

| Field | Wording |
|---|---|
| Preview line | Run the business from your phone. |
| Description | The workspace works on phones and tablets, and you can install Oprun on your home screen. Approve drafts, check jobs and reply to customers from anywhere. |
| What is built | The workspace adapts to phone, tablet and desktop, and can be installed from the browser. |
| Synthetic workflow | 1. You: Install Oprun on your phone<br>2. Oprun: Shows what is waiting on you<br>3. You: Approve a reply between jobs (waits for your approval) |
| Engineering | Engineering complete; not yet release-qualified |
| Setup | Install Oprun from your browser. |
| Outside services | No outside service needed. |
| Release | Not yet release-qualified: release checks in progress |
| Limitations | Some screens are still being refined for small phones. |
| Feature page link | Install Oprun (/install) |
| Video | None. Labelled synthetic interactive demonstration used. |

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-051 · Dedicated showroom page proposal · PENDING

- Proposed address: `/showroom`. Not registered; the sitemap is unchanged until approval.
- Layout (shown in the private owner review): slogan "Run the world.", heading "See every part of Oprun at work", the introduction, the full showroom, and a closing line "Ready to try it with your own business? Start your free trial, and nothing leaves your business until you approve it."
- Implementing it needs a route in `src/public-site.js`, a sitemap entry and the normal release process after approval.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

### S-052 · Showroom public visibility · PENDING

Publishes the showroom on the home page (and on `/showroom` if that page is approved). Gates: `contentApproved` and `publicVisibilityApproved`.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

## 4. Media rights and disclosure (applies to every item)

- Every image and video is stored locally under `/saas/` and needs recorded usage rights before publication.
- Every video needs `.vtt` captions and a transcript, has native controls and never autoplays with sound.
- AI portraits are original, never depict a real person, and always carry the "AI identity · illustrated portrait" disclosure.
- The founder portrait is derived only from the owner-supplied photograph.
- Synthetic demonstrations are always labelled as made-up examples, never as customer data or recorded activity.
- No paid media generation is assumed; any future paid generation needs separate spending approval.

**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______

## 5. Observations for the owner (no change made)

- The current home page proof line reads "Built for Australian service businesses", and several existing pages describe service businesses. The revised Founder vision describes a multi-industry, international adaptive platform. The owner may wish to approve broader public site wording separately; WEB-04 did not change approved site copy.
- Production release qualification of each capability, including provider qualification, remains a separate release decision; the showroom states "Not yet release-qualified" until then.

## 6. Summary of separate approvals

| Area | Items | Approved | Pending, draft or not started |
|---|---|---|---|
| Founder | identity, designation, introduction, vision, mission, philosophy, biography, portrait, video, visibility | identity, designation | 4 wording drafts, biography, portrait, video, visibility |
| AI workforce | 13 candidates × (identity, content, capability verification, portrait rights, visibility), grouping | none | all |
| Showroom | introduction, 29 features, dedicated page, visibility | none | all |
| Media and disclosure | rules above | none | all |


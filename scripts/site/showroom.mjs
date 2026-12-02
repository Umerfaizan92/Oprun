// WEB-03 Interactive Product Showroom: subscriber-facing capability inventory, truthful status labels and
// publication gates. Every entry restates a capability that exists in this tree (see `source`, which is internal and
// never published) and the boundaries recorded in docs/programme/OPRUN-PRODUCT-CAPABILITY-MATRIX.md. Operator Console
// capabilities are deliberately excluded. Demonstrations are synthetic: fixed text rendered in the page, with no API
// calls, no real customer, subscriber or employee data, and nothing sent, paid, booked or saved.
import { screenPublicText } from './workforce.mjs';

const PENDING = { approved: false, date: null, by: null };
export const SHOWROOM_SETTINGS = {
  // Separate owner decisions. The showroom stays off the public site until both are approved.
  approvals: { contentApproved: PENDING, publicVisibilityApproved: PENDING },
  previewSeconds: 10, // proposed default; visitors can choose 5, 10, 15 or 20 seconds
  previewChoices: [5, 10, 15, 20]
};

// The four separate dimensions shown for every feature.
// WEB-04: engineering wording never implies release or production qualification, which is a separate decision.
export const ENGINEERING = { built: 'Engineering complete; not yet release-qualified', partial: 'Engineering partly complete; not yet release-qualified' };
export const RELEASE = 'Not yet release-qualified: release checks in progress'; // production qualification is a separate release decision for every capability
export const CATEGORIES = [
  ['start', 'Getting started'], ['sales', 'Customers and sales'], ['work', 'Work and people'], ['products', 'Products'],
  ['money', 'Money'], ['comms', 'Communication'], ['ai', 'AI and control'], ['growth', 'Growth and media'], ['connect', 'Connections and mobile']
];

const S = (actor, text, approval = false) => ({ actor, text, approval });
export const SHOWROOM_FEATURES = [
  {
    id: 'onboarding', category: 'start', title: 'Adaptive business onboarding',
    summary: 'Oprun sets up a workspace that fits how your business actually works.',
    description: 'After you sign up, Oprun asks about your business and proposes a workspace setup. Nothing changes until you review the proposal and approve it.',
    capability: 'The setup interview and the proposal you approve are built into the workspace.',
    workflow: [S('You', 'Create an account and open the setup interview'), S('Oprun', 'Asks short questions about your services, team and area'), S('Oprun', 'Prepares a proposed workspace setup'), S('You', 'Review the proposal and approve it', true), S('Oprun', 'Switches on the parts you approved')],
    setup: ['Sign up and complete the setup interview.'], provider: null, engineering: 'built',
    limitations: ['AI suggestions during setup are advice only; you choose what is switched on.', 'More languages and regional settings are still being added.'],
    link: ['/start', 'Start your free trial'], source: 'src/onboarding-interview.js, src/onboarding-proposal.js, saas/workspace-interview.js'
  },
  {
    id: 'business-interview', category: 'start', title: 'Business interviews',
    summary: 'A guided conversation about your business, in plain words.',
    description: 'The interview records what you sell, who does the work and how customers reach you. Your answers shape the workspace proposal, and you can come back and change them.',
    capability: 'Interview answers are saved to your workspace and feed the setup proposal.',
    workflow: [S('Oprun', 'Asks what your business does'), S('You', 'Answer by typing or choosing options'), S('Oprun', 'Summarises your answers for you to check'), S('You', 'Finish the interview and review the proposal', true)],
    setup: [], provider: null, engineering: 'built',
    limitations: ['Confirming your time zone at registration is still being refined.'],
    link: ['/for', 'See industries'], source: 'src/onboarding-interview.js, saas/workspace-interview.js'
  },
  {
    id: 'workspaces', category: 'start', title: 'Service, product and hybrid workspaces',
    summary: 'One platform, shaped for service work, product sales, or both.',
    description: 'Service businesses see jobs and bookings first. Product businesses see stock and orders. Hybrid businesses get both. The approved setup decides which tools appear.',
    capability: 'Workspace configuration keeps a record of each approved setup and adapts the workspace to it.',
    workflow: [S('You', 'Approve a service, product or hybrid setup', true), S('Oprun', 'Shows the tools that match your setup'), S('You', 'Change the setup later if your business changes', true)],
    setup: ['Approve your workspace setup.'], provider: null, engineering: 'built',
    limitations: ['Industry and location settings guide your workflows; they are not legal advice.'],
    link: ['/for', 'See industries'], source: 'src/workspace-configuration.js, src/workspace-composition.js, src/workspace-activation.js'
  },
  {
    id: 'customers', category: 'sales', title: 'Customer management',
    summary: 'One record per customer, with their jobs and messages.',
    description: 'Contact details, past jobs and conversations sit on one page, so anyone you allow can pick up where you left off.',
    capability: 'Customer records are linked to enquiries, jobs and message threads, with access set by each person\'s role.',
    workflow: [S('Customer', 'Gets in touch for the first time'), S('Oprun', 'Creates or matches the customer record'), S('You', 'See their history on one page'), S('You', 'Merge duplicate records', true)],
    setup: ['Import existing customers from a spreadsheet, if you have them.'], provider: null, engineering: 'built',
    limitations: ['Workers and contractors only see the jobs assigned to them.', 'Privacy, export and retention controls are still being completed.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/saas-platform.js tenant_customers, /api/saas/customers'
  },
  {
    id: 'enquiries', category: 'sales', title: 'Enquiries',
    summary: 'Every enquiry lands in one list, ready to quote.',
    description: 'Enquiries from your website, email and connected channels arrive in one place, linked to the customer, so nothing is retyped.',
    capability: 'The enquiry pipeline records each enquiry and links it to the customer, quote and job.',
    workflow: [S('Customer', 'Sends an enquiry from your website form'), S('Oprun', 'Adds it to your enquiries with the customer linked'), S('Oprun', 'Drafts a reply for you'), S('You', 'Approve and send the reply', true)],
    setup: ['Connect the channels you want enquiries from.'], provider: 'Each outside channel needs your own account with that service.', engineering: 'built',
    limitations: ['Each incoming channel is checked separately before it is relied on.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/pipeline.js /api/saas/pipeline/enquiries'
  },
  {
    id: 'quotations', category: 'sales', title: 'Quotations',
    summary: 'Turn an enquiry into a quote with the details carried across.',
    description: 'Draft a quote from the enquiry, send it once you approve it, and see when the customer accepts. Accepting proposes a booking.',
    capability: 'Quotes are created from enquiries, and customer acceptance is recorded against the quote.',
    workflow: [S('You', 'Open an enquiry and choose Make a quote'), S('Oprun', 'Fills in the customer and the work requested'), S('You', 'Check the prices and approve the quote', true), S('Customer', 'Opens the quote and accepts it'), S('Oprun', 'Proposes a booking for you to confirm', true)],
    setup: ['Add your services and prices.'], provider: 'A payment link on a quote needs your own Stripe or PayPal account.', engineering: 'built',
    limitations: ['Sending a quote always waits for a person.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/pipeline.js quote routes, src/quote-acceptance.js'
  },
  {
    id: 'bookings', category: 'sales', title: 'Bookings',
    summary: 'Accepted work becomes a confirmed booking on your calendar.',
    description: 'Book from an accepted quote or straight onto the calendar. Confirming a booking is your decision.',
    capability: 'Appointments are created from quotes or directly, using your team\'s calendar permissions.',
    workflow: [S('Oprun', 'Proposes a time from an accepted quote'), S('You', 'Confirm the booking', true), S('Oprun', 'Adds it to the calendar and the job list')],
    setup: ['Set your working hours.'], provider: null, engineering: 'built',
    limitations: ['Confirming a booking always waits for a person.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/appointments.js, src/pipeline.js book route'
  },
  {
    id: 'jobs', category: 'work', title: 'Jobs',
    summary: 'Jobs your crew can run from a phone.',
    description: 'Assigned workers see their jobs, addresses and notes, take photos on site and mark work complete. They never see prices unless you allow it.',
    capability: 'Work orders can be scheduled and offered to eligible workers, who accept or decline the offer.',
    workflow: [S('You', 'Create a job from a booking'), S('Oprun', 'Lists the workers you could offer it to'), S('You', 'Offer the job', true), S('Worker', 'Accepts the offer on their phone'), S('Worker', 'Adds photos and marks the job complete')],
    setup: ['Invite your workers.'], provider: null, engineering: 'built',
    limitations: ['You record work rights; Oprun does not yet block an offer automatically based on them.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/server.js work_orders and offer routes, src/staff-access.js'
  },
  {
    id: 'workforce', category: 'work', title: 'Workforce',
    summary: 'Worker records, licences and permissions in one place.',
    description: 'Record work rights, licences and expiry dates, invite workers to add their own details, and decide exactly what each person can see and do.',
    capability: 'Staff records and per-person permissions are built in; workers and contractors cannot be given access to money or the customer list.',
    workflow: [S('You', 'Send a worker a secure invitation'), S('Worker', 'Adds their own details and documents'), S('You', 'Record work-rights check results', true), S('You', 'Set what they can see and do', true)],
    setup: ['Invite your team.'], provider: null, engineering: 'built',
    limitations: ['You run work-rights checks on the official government services and record the result.', 'Identity document verification is not switched on.'],
    link: ['/features#people', 'People and compliance'], source: 'src/staff-access.js, saas/workspace-hiring.js'
  },
  {
    id: 'inventory', category: 'products', title: 'Products and inventory',
    summary: 'Stock that knows where it went.',
    description: 'Keep a list of your stock items, record what comes in and goes out, and see what each job used.',
    capability: 'Stock items and stock movements are recorded, with owner checks on stock operations.',
    workflow: [S('You', 'Add a stock item and its quantity'), S('Worker', 'Records what a job used'), S('Oprun', 'Updates the stock count and the job\'s costs')],
    setup: ['Add your stock items.'], provider: null, engineering: 'built',
    limitations: ['Stock valuation reporting is still being built.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/saas-platform.js stock_items, /api/saas/stock/items/:id/operations'
  },
  {
    id: 'fulfilment', category: 'products', title: 'Fulfilment',
    summary: 'Track product orders from accepted to delivered.',
    description: 'Owners can move product orders through their fulfilment steps, with the stock and the customer kept in step.',
    capability: 'Owner commercial operations cover order fulfilment steps with owner and domain checks.',
    workflow: [S('Customer', 'Accepts a quote for products'), S('You', 'Confirm the order', true), S('You', 'Mark it packed and sent'), S('Oprun', 'Updates stock and the customer record')],
    setup: ['Owner access is required.'], provider: null, engineering: 'partial',
    limitations: ['Some fulfilment steps are still being completed.', 'Available to business owners only.'],
    link: ['/features#customers', 'Customers and work'], source: 'src/c02-owner-routes.js /api/saas/pipeline/commercial-operations'
  },
  {
    id: 'finance', category: 'money', title: 'Finance and invoices',
    summary: 'Invoice the moment the job is done.',
    description: 'Turn a finished job into an invoice, issue it when you approve it, and take payment through your own payment account. Oprun never holds your money.',
    capability: 'Invoices are created from jobs and issued with Finance permissions; Finance also keeps documents, reports and bank reconciliation.',
    workflow: [S('Worker', 'Marks the job complete'), S('Oprun', 'Drafts the invoice from the job'), S('You', 'Approve and issue the invoice', true), S('Customer', 'Pays through your payment link'), S('Oprun', 'Records the payment and the receipt')],
    setup: ['Add your business and tax details.', 'Connect your payment account if you want card payments.'], provider: 'Card payments need your own Stripe or PayPal account.', engineering: 'built',
    limitations: ['Oprun does not replace your accountant.', 'A quarterly GST summary for your BAS is on the roadmap.'],
    link: ['/features#money', 'Money'], source: 'src/pipeline.js invoice routes, src/finance/routes.js, src/payments.js'
  },
  {
    id: 'communications', category: 'comms', title: 'Communications',
    summary: 'Calls, texts and email in one inbox.',
    description: 'Every conversation with a customer is in one thread. Oprun drafts the reply; you read it, change it if you like, and send it.',
    capability: 'The unified inbox keeps threads per customer, with consent and unsubscribe records for marketing messages.',
    workflow: [S('Customer', 'Replies by email'), S('Oprun', 'Adds it to their thread'), S('Oprun', 'Drafts a reply'), S('You', 'Edit and approve the reply', true), S('Oprun', 'Sends it from your business')],
    setup: ['Connect your email and messaging accounts.'], provider: 'Email, SMS and WhatsApp need accounts with those services.', engineering: 'built',
    limitations: ['Bulk email campaigns stay off until consent records and one-click unsubscribe are complete.', 'No message leaves the business until a person approves it.'],
    link: ['/features#communications', 'Communications'], source: 'src/comms/routes.js, src/comms/service.js'
  },
  {
    id: 'receptionist', category: 'comms', title: 'AI receptionist',
    summary: 'An add-on that answers your business number.',
    description: 'The receptionist answers calls, takes the caller\'s details and passes them to you. It is switched on per business once your number is set up.',
    capability: 'Voice settings and inbound call handling are built, with owner-only controls.',
    workflow: [S('Customer', 'Calls your business number'), S('Oprun', 'Answers and takes the caller\'s details'), S('Oprun', 'Adds a call note and an enquiry'), S('You', 'Review the call and decide what happens next', true)],
    setup: ['Arrange your business number for the add-on.', 'Choose the receptionist settings.'], provider: 'Needs a phone number set up with a calling service.', engineering: 'built',
    limitations: ['An add-on, switched on per business.', 'A setting on screen does not by itself allow call recording or bookings.'],
    link: ['/receptionist', 'The AI receptionist'], source: 'src/comms/routes.js voice routes, saas/workspace-receptionist.js'
  },
  {
    id: 'assistant', category: 'ai', title: 'AI office assistance',
    summary: 'Ask about your business in plain words.',
    description: 'Ask who owes you money or what is waiting on you today, by typing or speaking. Oprun answers from your own records and prepares the work for you to approve.',
    capability: 'The workspace assistant answers from your records and places drafts in your approvals.',
    workflow: [S('You', 'Ask: who owes us money?'), S('Oprun', 'Lists the overdue invoices from your records'), S('Oprun', 'Drafts polite reminders'), S('You', 'Approve the reminders you want sent', true)],
    setup: [], provider: 'Uses Oprun\'s AI service; you do not need your own account.', engineering: 'built',
    limitations: ['AI answers can be wrong; check anything important.', 'Anything that sends, pays, publishes or deletes needs a person to approve it.'],
    link: ['/features#ai', 'AI and approvals'], source: 'saas/workspace-chat.js, saas/workspace-ai-runtime.js'
  },
  {
    id: 'approvals', category: 'ai', title: 'Approvals',
    summary: 'Nothing leaves your business until a person says yes.',
    description: 'Drafted replies, quotes, invoices and posts wait for a decision. In the email centre, editing a draft resets its approval, so what goes out is exactly what was approved.',
    capability: 'The approvals queue records each decision, and only people allowed to decide can approve.',
    workflow: [S('Oprun', 'Prepares a drafted email for approval'), S('You', 'Open it and make a change'), S('Oprun', 'Resets the approval because the draft changed'), S('You', 'Approve the final version', true)],
    setup: ['Choose who in your team can approve.'], provider: null, engineering: 'built',
    limitations: [],
    link: ['/features#ai', 'AI and approvals'], source: 'src/server.js /api/saas/approvals, src/mail-centre.js approval reset on edit'
  },
  {
    id: 'reporting', category: 'ai', title: 'Reporting',
    summary: 'See what needs you today and how the business is going.',
    description: 'Your dashboard shows what is waiting on you, and Finance reports show money in and out. What each person sees depends on their role.',
    capability: 'The dashboard is role-scoped, and Finance provides named reports.',
    workflow: [S('You', 'Open the dashboard'), S('Oprun', 'Shows today\'s approvals, jobs and overdue invoices'), S('You', 'Open a Finance report for the month')],
    setup: [], provider: null, engineering: 'built',
    limitations: ['Stock valuation reports are still being built.'],
    link: ['/features#money', 'Money'], source: 'src/server.js /api/saas/dashboard, src/finance/routes.js reports'
  },
  {
    id: 'growth', category: 'growth', title: 'Marketing and growth',
    summary: 'A month of posts drafted in your voice.',
    description: 'Get a growth plan and a 30-day content calendar with posts written for each platform. You approve every post before it goes out.',
    capability: 'Growth calendars and campaign drafts have explicit approval steps before anything is published.',
    workflow: [S('You', 'Describe your services and area'), S('Oprun', 'Drafts a 30-day content calendar'), S('You', 'Edit and approve the posts', true), S('Oprun', 'Publishes approved posts to connected accounts')],
    setup: ['Connect the social accounts you post to.'], provider: 'Publishing needs your own social media accounts.', engineering: 'built',
    limitations: ['Some platforms get a ready-to-post reminder instead of automatic publishing.', 'Bulk email campaigns stay off for now.'],
    link: ['/features#growth', 'Content and growth'], source: 'src/growth.js, src/comms/routes.js campaigns'
  },
  {
    id: 'media-studio', category: 'growth', title: 'Media Studio',
    summary: 'Plan and edit images and short videos for your business.',
    description: 'Media Studio keeps your projects and versions in your workspace, so you can plan, edit and review content before it is used anywhere.',
    capability: 'Studio projects and their versions are stored per business, with separate Studio roles.',
    workflow: [S('You', 'Start a Studio project'), S('Oprun', 'Keeps each version you save'), S('You', 'Review the final version', true), S('You', 'Choose where it is used', true)],
    setup: [], provider: 'Some media tools use outside services.', engineering: 'built',
    limitations: ['Publishing outside Oprun always needs your approval.', 'Media rights and outside rendering services are still being checked.'],
    link: ['/features#growth', 'Content and growth'], source: 'src/studio-projects.js, saas/workspace-studio.js'
  },
  // WEB-04 reconciliation: verified subscriber-facing workspace features that were missing from the WEB-03 inventory.
  {
    id: 'data-import', category: 'start', title: 'Bring in your existing records',
    summary: 'Move customers and records across from a spreadsheet or another system.',
    description: 'Drop in a spreadsheet or an export from another system. Oprun reads the columns, shows a trial run of what would be imported, and saves nothing until you confirm.',
    capability: 'The data import wizard checks the file with a server-side trial run before anything is saved.',
    workflow: [S('You', 'Drop in a spreadsheet of customers'), S('Oprun', 'Matches the columns to Oprun fields'), S('Oprun', 'Shows a trial run of what would be imported'), S('You', 'Confirm the import', true)],
    setup: ['Export your records from your current system as CSV or JSON.'], provider: null, engineering: 'built',
    limitations: ['Large imports are split into smaller files (up to 1,000 rows each).'],
    link: ['/features#customers', 'Customers and work'], source: 'saas/workspace-migration.js'
  },
  {
    id: 'recruitment', category: 'work', title: 'Recruitment',
    summary: 'Write job ads and keep applicants in one place.',
    description: 'Owners and admins draft job ads, approve them before they are used, and keep applications together. Editing an approved ad sends it back to draft.',
    capability: 'Hiring has its own records and files, available to owners and admins only, with approval of each ad.',
    workflow: [S('You', 'Draft a job ad'), S('You', 'Approve the ad', true), S('Oprun', 'Keeps applications in one list'), S('You', 'Change the ad; it returns to draft for approval', true)],
    setup: ['Owner or admin access is required.'], provider: null, engineering: 'built',
    limitations: ['Posting to outside job boards is not included.'],
    link: ['/features#people', 'People and compliance'], source: 'src/hiring.js, saas/workspace-hiring.js'
  },
  {
    id: 'payments', category: 'money', title: 'Customer payments',
    summary: 'Ask for payment and record it against the job.',
    description: 'Send a payment request, show a QR code on site, or give bank details. Payments are recorded with a receipt, and money goes to your own payment account.',
    capability: 'Payment requests, recorded payments and reminders are built, with Stripe, PayPal or bank details connected by the business.',
    workflow: [S('You', 'Ask the customer for payment'), S('Customer', 'Pays through your payment link'), S('Oprun', 'Records the payment and the receipt'), S('You', 'Refund only by your own decision', true)],
    setup: ['Connect Stripe or PayPal, or add your bank details.'], provider: 'Card payments need your own Stripe or PayPal account.', engineering: 'built',
    limitations: ['Oprun never holds your money.', 'Payment providers are checked separately before release.'],
    link: ['/features#money', 'Money'], source: 'src/payments.js, saas/workspace-payments.js'
  },
  {
    id: 'meetings', category: 'comms', title: 'Video meetings',
    summary: 'Start or schedule a video call with a private guest link.',
    description: 'Start a call now or schedule one, and share a private link. A guest waits until someone in your business lets them in. Sound and picture go directly between the participants\'s browsers and are not recorded by Oprun.',
    capability: 'Meeting rooms, the guest waiting room and call signalling run in Oprun for each business.',
    workflow: [S('You', 'Schedule a meeting'), S('Oprun', 'Creates a private guest link'), S('Customer', 'Opens the link and waits'), S('You', 'Let the guest in', true)],
    setup: [], provider: null, engineering: 'built',
    limitations: ['Calls are not recorded.', 'Call quality depends on each participant\'s connection and browser.'],
    link: ['/features#communications', 'Communications'], source: 'src/meetings.js, saas/workspace-meetings.js, saas/meet-call.js'
  },
  {
    id: 'automations', category: 'ai', title: 'AI automations',
    summary: 'Build step-by-step automations that wait for approval.',
    description: 'Set a trigger, conditions and a proposed action, then test it with a trial run. Each automation keeps its versions and a record of every run, and its action goes through your approval step.',
    capability: 'The automation engine supports trial runs, versions and run history, with an approval step before an action is carried out.',
    workflow: [S('You', 'Choose a trigger and conditions'), S('Oprun', 'Runs a trial run and shows the result'), S('You', 'Approve the automation', true), S('Oprun', 'Records every run')],
    setup: ['Build and approve each automation.'], provider: null, engineering: 'built',
    limitations: ['Automations do not act outside the approval step.', 'Some actions depend on accounts you connect.'],
    link: ['/features#ai', 'AI and approvals'], source: 'src/automation/engine.js, saas/workspace-automations.js'
  },
  {
    id: 'exports', category: 'ai', title: 'Exports and backups',
    summary: 'Print reports and download a full copy of your data.',
    description: 'Owners can print reports and download a full backup of the business\'s data. Every export is recorded in the activity log.',
    capability: 'The owner-only export hub creates printable reports and a full business backup, and logs each export.',
    workflow: [S('You', 'Open exports'), S('You', 'Download a full backup'), S('Oprun', 'Records the export in the activity log')],
    setup: ['Owner access is required.'], provider: null, engineering: 'built',
    limitations: ['Available to the business owner only.'],
    link: ['/features#ai', 'AI and approvals'], source: 'saas/workspace-exports.js'
  },
  {
    id: 'search-visibility', category: 'growth', title: 'Search and AI visibility',
    summary: 'Check how your website shows up in search and AI answers.',
    description: 'Oprun checks your public pages every week and gives a plain list of what to fix for search and AI-answer readiness.',
    capability: 'Weekly checks cover search, answer-engine and AI readiness for each business\'s own website.',
    workflow: [S('Oprun', 'Checks your public website pages'), S('Oprun', 'Lists what to fix in plain words'), S('You', 'Choose which fixes to make')],
    setup: ['Add your website address.'], provider: 'Search figures need your website connected to your own Google account.', engineering: 'built',
    limitations: ['Oprun cannot promise search rankings.'],
    link: ['/features#growth', 'Content and growth'], source: 'saas/workspace-seo.js, src/seo-cluster.js'
  },
  {
    id: 'website', category: 'growth', title: 'Website builder',
    summary: 'Build a new website or bring in the one you have.',
    description: 'A step-by-step builder creates a new site, or you can transfer an existing one. Connecting your own domain and business email is guided from the same place.',
    capability: 'The Website section offers a build wizard, transfer, domain and business email steps for each business.',
    workflow: [S('You', 'Answer the builder\'s questions'), S('Oprun', 'Shows a summary of what will be created'), S('You', 'Approve and create the site', true), S('You', 'Connect your own domain')],
    setup: ['Choose a domain you own or buy one.'], provider: 'A domain and business email need a domain registrar and an email provider.', engineering: 'partial',
    limitations: ['Some builder steps open the Website section instead of finishing in the wizard.'],
    link: ['/features#growth', 'Content and growth'], source: 'saas/workspace-website.js, saas/workspace-website-wizard.js'
  },
  {
    id: 'connections', category: 'connect', title: 'Integration readiness',
    summary: 'See which of your accounts are connected and ready.',
    description: 'Connect your own accounts for payments, email, social media and search. Each connection shows whether it is ready, and you can disconnect it at any time.',
    capability: 'Businesses connect their own accounts through self-service connections; each account belongs to the business.',
    workflow: [S('You', 'Choose an account to connect'), S('You', 'Sign in to that service and allow access', true), S('Oprun', 'Shows the connection as ready')],
    setup: ['Sign in to each service you want to connect.'], provider: 'Every connection needs your own account with that service.', engineering: 'built',
    limitations: ['Each outside service is checked separately before release.'],
    link: ['/integrations', 'Integrations'], source: 'src/server.js /api/saas/integrations/self-service, src/integration-security.js'
  },
  {
    id: 'mobile', category: 'connect', title: 'Mobile business management',
    summary: 'Run the business from your phone.',
    description: 'The workspace works on phones and tablets, and you can install Oprun on your home screen. Approve drafts, check jobs and reply to customers from anywhere.',
    capability: 'The workspace adapts to phone, tablet and desktop, and can be installed from the browser.',
    workflow: [S('You', 'Install Oprun on your phone'), S('Oprun', 'Shows what is waiting on you'), S('You', 'Approve a reply between jobs', true)],
    setup: ['Install Oprun from your browser.'], provider: null, engineering: 'built',
    limitations: ['Some screens are still being refined for small phones.'],
    link: ['/install', 'Install Oprun'], source: 'saas/workspace-mobile.js, saas/workspace-nav.js'
  }
];

const text = (v) => typeof v === 'string' && v.trim().length > 0;
const yes = (v) => v === true || v?.approved === true;
const safeLink = (href) => /^\/(?!\/)[a-z0-9/#?=&_.-]*$/i.test(href);
const ACTORS = ['You', 'Oprun', 'Customer', 'Worker'];

// Checks one feature. Returns the public projection (allowlisted fields only) or the problems.
export function evaluateFeature(f) {
  const missing = [];
  if (!text(f?.id) || !/^[a-z0-9-]+$/.test(f.id)) missing.push('id');
  if (!CATEGORIES.some(([k]) => k === f?.category)) missing.push('category');
  for (const k of ['title', 'summary', 'description', 'capability']) if (!text(f?.[k])) missing.push(k);
  if (!ENGINEERING[f?.engineering]) missing.push('engineering status');
  if (!Array.isArray(f?.workflow) || f.workflow.length < 2) missing.push('workflow (two or more steps)');
  else for (const s of f.workflow) if (!ACTORS.includes(s.actor) || !text(s.text)) missing.push('a workflow step');
  if (!Array.isArray(f?.setup) || !Array.isArray(f?.limitations)) missing.push('setup and limitations lists');
  if (!Array.isArray(f?.link) || !safeLink(f.link[0]) || !text(f.link[1])) missing.push('feature-page link');
  if (!text(f?.source)) missing.push('internal source reference');
  if (f?.video && !(yes(f.video.rightsApproved) && text(f.video.captions) && text(f.video.transcript))) missing.push('video rights, captions and transcript');
  missing.push(...screenPublicText([f?.title, f?.summary, f?.description, f?.capability, f?.provider, ...(f?.setup || []), ...(f?.limitations || []), ...(f?.workflow || []).map((s) => s.text)]));
  if (missing.length) return { ok: false, missing, feature: null };
  return {
    ok: true, missing: [], feature: {
      id: f.id, category: f.category, title: f.title, summary: f.summary, description: f.description, capability: f.capability,
      workflow: f.workflow.map((s) => ({ actor: s.actor, text: s.text, approval: !!s.approval })),
      status: { engineering: ENGINEERING[f.engineering], setup: f.setup.length ? f.setup : ['Nothing extra to set up.'], provider: f.provider || 'No outside service needed.', release: RELEASE },
      limitations: [...f.limitations], link: { href: f.link[0], label: f.link[1] },
      video: f.video ? { src: f.video.src, captions: f.video.captions, transcript: f.video.transcript, poster: f.video.poster || null } : null
    }
  };
}

export function showroomModel(features = SHOWROOM_FEATURES, settings = SHOWROOM_SETTINGS) {
  const evaluated = features.map(evaluateFeature);
  const gates = Object.entries(settings.approvals).filter(([, v]) => !yes(v)).map(([k]) => `owner approval: ${k}`);
  const valid = evaluated.filter((e) => e.ok).map((e) => e.feature);
  return {
    publish: gates.length === 0 && valid.length > 0, gates,
    problems: evaluated.map((e, i) => ({ id: features[i]?.id, ok: e.ok, missing: e.missing })).filter((x) => !x.ok).map(({ id, missing }) => ({ id, missing })),
    features: valid, categories: CATEGORIES.filter(([k]) => valid.some((f) => f.category === k)),
    previewSeconds: settings.previewSeconds, previewChoices: settings.previewChoices
  };
}

// Selectable locale catalogue. Selection is distinct from translation certification.
// ISO 639-1 languages plus common script/region variants; no paid translation API.
export const LANGUAGE_CODES = ('aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu').split(' ');
export const SELECTABLE_LOCALES = Object.freeze([...new Set([...LANGUAGE_CODES, 'en-AU', 'en-GB', 'en-US', 'es-MX', 'fr-CA', 'pt-BR', 'pt-PT', 'zh-Hans', 'zh-Hant', 'pa-Arab', 'pa-Guru', 'sr-Cyrl', 'sr-Latn'].map(code => Intl.getCanonicalLocales(code)[0]))]);
const allowed = new Set(SELECTABLE_LOCALES);
// TR-72: results are cached; these are pure and were recomputed for every translated element.
const canonicalCache = new Map();
export function canonicalLocale(input) {
  if (typeof input !== 'string' || input.length > 40) return null;
  if (canonicalCache.has(input)) return canonicalCache.get(input);
  let result = null; try { const value = Intl.getCanonicalLocales(input)[0]; result = allowed.has(value) ? value : null; } catch { result = null; }
  if (canonicalCache.size < 500) canonicalCache.set(input, result);
  return result;
}
export function localeDirection(locale) {
  const parsed = new Intl.Locale(canonicalLocale(locale) || 'en');
  const script = parsed.maximize().script;
  return ['Arab', 'Hebr', 'Thaa', 'Nkoo', 'Adlm', 'Syrc'].includes(script) ? 'rtl' : 'ltr';
}
// TR-72: English is built in; other languages load on demand (loadLanguage) so an English workspace does not download
// every dictionary. saas/locale-catalog.js registers all of them for the server and the tests.
export const MESSAGES = {
  en: Object.freeze({
  "int04.phone-busy": "Busy",
  "int04.phone-record-wait": "Recording starts once the call is connected.",
  "int04.phone-record-consent": "Before recording, tell the other person this call is being recorded. In Australia recording a call without consent can be unlawful. Start recording?",
  "int04.phone-record-unavailable": "This browser cannot record calls.",
  "int04.phone-record-saved": "Call recording saved. Find it in Recents.",
  "int04.phone-record-failed": "The call recording could not be saved.",
  "int04.phone-speaker-only": "Only one speaker is available on this device.",
  "int04.phone-speaker-error": "Could not change the speaker.",
  "int04.phone-speaker-choice": "Sound: {label}",
  "int04.phone-call-contact": "Call {name}",
  "int04.phone-rec-label": "Recording of the call with {name}",
  "int04.phone-zero": "0 (hold for +)",
  "int04.phone-just-now": "Just now",
  "int04.phone-min-ago": "{minutes} min ago",
  "int04.calling-now": "Calling…",
  "int04.phone-ringing": "Ringing…",
  "int04.phone-held": "On hold",
  "int04.phone-ending": "Ending…",
  "int04.phone-ended": "Call ended",
  "int04.phone-no-answer": "No answer",
  "int04.phone-number-required": "Enter a number first.",
  "int04.phone-finish-current": "Finish the current call first.",
  "int04.phone-microphone": "Allow the microphone for this site to make calls.",
  "int04.phone-error": "The call could not be started.",
  "int04.phone-mobile": "Answer your mobile to connect.",
  "int04.phone-mute": "Mute",
  "int04.phone-hold": "Hold",
  "int04.phone-resume": "Resume",
  "int04.phone-record": "Record",
  "int04.phone-stop-record": "Stop rec",
  "int04.phone-recording": "Recording",
  "int04.phone-speaker": "Speaker",
  "int04.phone-end-call": "End call",
  "int04.phone-progress": "Call in progress",
  "int04.phone-tones": "Send keypad tones",
  "int04.chat-unread": "{count, plural, one {# unread message} other {# unread messages}}",
  "int04.chat-seen": "Seen",
  "int04.chat-seen-by": "Seen by {names}",
  "int04.chat-delivered": "Delivered",
  "int04.chat-sent": "Sent",
  "int04.chat-read-notice": "{name} read your message.",
  "int04.chat-delivery-notice": "Your message was delivered.",
  "int04.chat-new-message": "New message from {name}.",
  "int04.chat-send-error": "Your message could not be sent. Try again.",
  "int04.chat-status-error": "Your availability could not be saved.",
  "int04.chat-today": "Today",
  "int04.chat-yesterday": "Yesterday",
  "int03.device-calls": "Calls use this device. Connect a business number in AI Receptionist to show it to recipients.",
  "int03.mobile-needed": "Add a mobile number to your profile to call from the business number. Until then, calls use this device.",
  "int03.connect-number": "Connect number",
  "int03.add-mobile": "Add my mobile",
  "int03.calling-from": "Business caller ID",
  "int03.direct-call": "Calls go straight from here to the number you dial.",
  "int03.rings-first": "Your mobile rings first. Answer it to connect.",
  "int03.ring-mobile": "Ring my mobile instead",
  "int03.enter-number": "Enter a number",
  "int03.delete-digit": "Delete last digit",
  "int03.add-plus": "Add plus for an international number",
  "int03.call": "Call",
  "int03.search-name": "Search name or number",
  "int03.customers": "Customers",
  "int03.team": "Team",
  "int03.no-match": "No contact matches that search.",
  "int03.no-contacts": "No contacts with a phone number yet. Add phone numbers to customers in Customers.",
  "int03.incoming": "Incoming",
  "int03.outgoing": "Outgoing",
  "int03.chat-title": "Office staff chat",
  "int03.chat-subtitle": "Your team, one place",
  "int03.chat-close": "Close staff chat",
  "int03.chat-minimise": "Minimise staff chat",
  "int03.chat-maximise": "Maximise staff chat",
  "int03.chat-restore": "Restore staff chat size",
  "int03.chat-expand": "Expand staff chat",
  "int03.chat-placeholder": "Message your team…",
  "int03.chat-compose": "Message your team",
  "int03.chat-send": "Send",
  "int03.chat-send-label": "Send message",
  "int03.chat-availability": "Active staff & availability",
  "int03.chat-offline": "Offline staff (managers only)",
  "int03.chat-update": "Update my availability",
  "int03.chat-reason": "Short reason (optional)",
  "int03.chat-reason-example": "e.g. On a customer call",
  "int03.chat-return": "Return time (optional)",
  "int03.chat-no-online": "No staff online right now.",
  "int03.chat-no-offline": "No offline staff.",
  "int03.staff-available": "Available",
  "int03.staff-busy": "Busy",
  "int03.staff-unavailable": "Unavailable",
  "int03.staff-on_leave": "On leave",
  "int03.staff-day_off": "Day off",
  "int03.staff-working_from_home": "Working from home",
  "int03.staff-offline": "Offline",
  "int03.chat-status": "Status",
  "int03.chat-save": "Save",
  "fe05.call-transcripts": "Review available call history and transcripts when your phone setup supports them.",
  "fe05.approved-plan": "Approved plan · not published",
  "fe05.manage-connections": "Manage connections",
  "fe05.receptionist-ready": "Receptionist enabled in settings. Check your number and call routing before relying on it.",
  "fe05.chat-empty": "No messages yet. Say hello to your team.",
  "fe05.loading-status": "Loading…",
  "fe05.retry-action": "Try again",
  "fe05.view-error": "This view could not be loaded.",
  "fe05.thread-error": "The conversation could not be loaded.",
  "fe05.thread-loading": "Loading conversation…",
  "fe05.thread-select": "Select a conversation to read its messages.",
  "fe05.approved": "Approved · not sent",
  "fe05.approved-post": "Approved · not posted",
  "fe05.queued": "Queued",
  "fe05.related": "Related tools",
  "fe05.email": "Email",
  "fe05.phone": "Phone",
  "fe05.team-chat": "Team chat",
  "fe05.receptionist": "Receptionist setup",
  "fe05.content-plan": "Content plan",
  "fe05.consent": "Marketing consent",
  "fe05.connections": "Connections",
  "fe05.campaigns": "Campaigns",
  "fe05.plan-error": "The content plan could not be loaded.",
  "fe05.site-error": "This website section could not be loaded.",
  "fe05.phone-desc": "Use the keypad, find a contact or review recent calls.",
  "fe05.phone-error": "Phone details could not be loaded.",
  "fe05.phone-ready": "Business calling configured",
  "fe05.phone-setup": "Business calling needs setup",
  "fe05.keypad": "Keypad",
  "fe05.recents": "Recents",
  "fe05.contacts": "Contacts",
  "fe05.no-calls": "No calls yet.",
  "fe05.refresh": "Refresh",
  "fe05.call-history": "Call history",
  "fe05.team-messages": "Team messages",
  "fe05.chat-error": "Team messages could not be loaded.",
  "fe05.team-error": "Team availability could not be loaded.",
  "fe05.chat-info": "Messages are shared with staff who have Team Chat access.",
  "fe05.phone-number": "Phone number",
  "fe05.search-contacts": "Search contacts",

  "ob.q.operating_jurisdictions": "Which countries and states do you operate in?",
  "ob.h.operating_jurisdictions": "Enter country and optional region codes on separate lines, such as AU-WA or NZ.",
  "ob.q.business_activities": "What are your primary and additional business activities?",
  "ob.h.business_activities": "Enter one activity per line, primary first. Start with services:, products:, or hybrid:. Use activity labels only.",
  "ob.q.business_structure": "How is the business organised?",
  "ob.h.business_structure": "Describe its structure and how staff and contractors work together.",
  "ob.q.funding": "How is the work funded?",
  "ob.h.funding": "Describe funding categories. Leave out account numbers and customer records.",
  "ob.q.reporting_needs": "What reports do you need?",
  "ob.h.reporting_needs": "Describe the decisions or workflows these reports should support.",
  "ob.q.sensitive_requirements": "Do you handle sensitive information or regulated work?",
  "ob.h.sensitive_requirements": "Enter none or comma-separated codes: personal-data, health-data, financial-data, minors, regulated-work, other. Leave out personal records.",
  "ob.q.preferred_communication": "Which languages and communication channels do you prefer?",
  "ob.h.preferred_communication": "Include relevant accessibility or communication preferences.",
  "c02.stock.unknown": "Unknown",
  "c02.stock.review": "Reconciliation required",
  "c02.stock.available": "Verified available",
  "c02.stock.reserved": "Reserved",
  "c02.stock.operations": "Stock operations",
  "c02.stock.close": "Close",
  "c02.stock.record": "Record",
  "c02.stock.enrol": "Enrol stock",
  "c02.operations.order": "Commercial order",
  "c02.operations.acceptance": "Customer acceptance evidence",
  "c02.operations.accept": "Record acceptance",
  "c02.operations.localLink": "Create local acceptance link",
  "c02.operations.create": "Create order draft",
  "c02.operations.reissue": "Create and issue a new quotation, then obtain fresh acceptance.",
  "c02.operations.open": "Open order",
  "c02.operations.anchorReview": "Finance must review the missing billing work order.",
  "c02.operations.service": "Service",
  "c02.operations.product": "Product",
  "c02.operations.choose": "Choose",
  "c02.operations.type": "Line type",
  "c02.operations.activity": "Approved activity",
  "c02.operations.stock": "Enrolled stock item",
  "c02.operations.confirm": "Confirm order and reserve stock",
  "c02.operations.selectBinding": "Select an approved activity and enrolled stock for every product line.",
  "c02.operations.booking": "Eligible service booking",
  "c02.operations.noBooking": "No eligible booking exists for this quotation.",
  "c02.operations.bind": "Link service booking",
  "c02.operations.ordered": "Ordered",
  "c02.operations.reserved": "Reserved",
  "c02.operations.delivered": "Fulfilled",
  "c02.operations.cancelled": "Cancelled",
  "c02.operations.quantity": "Quantity",
  "c02.operations.reserve": "Reserve",
  "c02.operations.deliver": "Record delivery",
  "c02.operations.cancelQty": "Cancel quantity",
  "c02.operations.serviceDone": "Record completed service",
  "c02.operations.cancelService": "Cancel service remainder",
  "c02.operations.cancelRest": "Cancel all remaining quantities",
  "c02.operations.cancelConfirm": "Cancel remaining quantities and release their reservations?",
  "c02.operations.draftInvoice": "Prepare consolidated invoice",
  "c02.operations.remedyCurrent": "Current case information",
  "c02.operations.remedyHistory": "Private text history",
  "c02.operations.remedyUnavailable": "Earlier history unavailable",
  "c02.operations.remedyMigrated": "Migrated snapshot",
  "c02.operations.remedyAuthored": "Authored revision",
  "c02.operations.remedyActor": "Recorded by",
  "c02.operations.remedyMigrationActor": "System migration",
  "c02.operations.remedyReview": "Review case text",
  "c02.operations.remedySave": "Save review",
  "c02.operations.remedy": "Local remedy and safety cases",
  "c02.operations.defect": "Reported defect",
  "c02.operations.outcome": "Requested outcome",
  "c02.operations.privateNotes": "Private notes",
  "c02.operations.safety": "Safety concern",
  "c02.operations.createCase": "Record local case",
  "c02.operations.openCase": "Open case",
  "c02.operations.reviewCase": "Mark under review",
  "c02.operations.escalate": "Escalate safety concern",
  "c02.operations.resolve": "Resolve local case",
  "c02.operations.replacementOrder": "Replacement order",
  "c02.operations.reviewReplacement": "Review replacement",
  "c02.operations.correctionInstructions": "Link only cancelled quantities. Review both orders and enter each quantity in its displayed unit.",
  "c02.operations.leaveUnlinked": "Leave unlinked",
  "c02.operations.replacementLine": "Replacement line",
  "c02.operations.correctedQuantity": "Corrected quantity",
  "c02.operations.correctionReason": "Correction reason",
  "c02.operations.recordCorrection": "Record correction",
  "c02.operations.correctionRecorded": "Recorded correction",
  "c02.operations.cancelledQuantity": "Cancelled quantity",
  "c02.operations.invalidCorrection": "Select at least one mapping and enter a reason.",
  "c02.operations.invalidQuantity": "Enter a positive decimal quantity with up to six places.",
  "c02.operations.reviewFixedDiscounts": "Review fixed discounts",
  "c02.operations.allocationInstructions": "Enter amounts in the displayed currency. Review the delivered quantity and total. Prior bills and deposits require separate Finance review.",
  "c02.operations.discountAllocation": "Discount allocation",
  "c02.operations.originalDiscount": "Original discount",
  "c02.operations.unitPrice": "Unit price",
  "c02.operations.reviewedInvoiceTotal": "Reviewed invoice total including tax",
  "c02.operations.allocationReason": "Reason for this allocation",
  "c02.operations.confirmAllocation": "Confirm allocation and create draft",
  "c02.operations.invalidAllocation": "Enter a valid total, each positive discount and a reason using the supported currency precision.",
  "c02.operations.withdrawApproval": "Withdraw approval",
  "c02.operations.confirmWithdrawal": "Confirm withdrawal",
  "c02.operations.withdrawReason": "Enter a reason for withdrawal.",
  "c02.operations.withdrawDescription": "Approved and unissued. Withdrawing returns the invoice to draft and preserves its lines and approval history.",
  "c02.operations.approvalWithdrawn": "Approval withdrawn. You can now review or abandon the draft.",
  "c02.operations.withdrawReview": "Refresh and review the current invoice and its issue or payment history.",
  "c02.operations.withdrawEvidence": "Finance must review the original approval evidence.",
  "c02.operations.abandonDraft": "Abandon draft",
  "c02.operations.abandonReason": "Give a reason to abandon this unissued draft. Its original lines and history will be kept.",
  "c02.operations.draftAbandoned": "Draft abandoned. The order remains available for invoicing.",
  "c02.operations.unissuedCorrection": "Issue the affected invoice first or abandon the draft. If it is already approved and cannot be issued, withdraw approval before abandoning it.",
  "c02.operations.reviewedTotalMismatch": "The reviewed total differs from the calculated invoice total. Check quantities, discount and sales tax.",
  "c02.operations.approveInvoice": "Approve invoice",
  "c02.operations.invoiceApproved": "Invoice approved. Issue it when ready.",
  "c02.operations.issueInvoice": "Issue invoice",
  "c02.operations.invoiceIssued": "Invoice issued locally.",
  "c02.operations.state.draft": "Draft",
  "c02.operations.state.confirmed": "Confirmed",
  "c02.operations.state.reserved": "Reserved",
  "c02.operations.state.partially_fulfilled": "Partially fulfilled",
  "c02.operations.state.fulfilled": "Fulfilled",
  "c02.operations.state.cancelled": "Cancelled",
  "c02.operations.state.partially_fulfilled_remainder_cancelled": "Partially fulfilled, remainder cancelled",
  "c02.operations.state.open": "Open",
  "c02.operations.state.reviewing": "Under review",
  "c02.operations.state.escalated": "Escalated",
  "c02.operations.state.resolved": "Resolved",
  "c02.stock.increment": "Quantity increment (for example, 0.25)",
  "c02.stock.invalidIncrement": "Enter an increment from 0.000001 to 1, with at most six decimal places.",
  "c02.stock.observed": "Last physical observation",
  "c02.stock.quantity": "Quantity",
  "c02.stock.observe": "Record physical count",
  "c02.stock.recount": "Reconcile with a recount",
  "c02.stock.release": "Release reservation",
  "c02.stock.recorded": "Stock movement recorded.",
  "c02.costing.unresolved": "Profit unavailable: purchase-tax treatment is unresolved.",
  "ob.p.prepare": "Prepare my proposed workspace", "ob.p.title": "Proposed workspace", "ob.p.intro": "Here is how Oprun suggests setting up your workspace. Untick anything you do not want. Nothing changes until you approve.", "ob.p.profile": "Business profile", "ob.p.profileApply": "Use this as my business profile", "ob.p.teamSolo": "Working on your own", "ob.p.teamTeam": "Working with a team", "ob.p.services": "Services", "ob.p.modules": "Modules", "ob.p.stages": "Workflow stages", "ob.p.templates": "Message templates", "ob.p.reasonSolo": "Off because you work on your own", "ob.p.reasonIndustry": "Not usually needed for this kind of business", "ob.p.recommended": "Recommended", "ob.p.consentHeading": "Your approval", "ob.p.approve": "Approve and apply", "ob.p.decline": "Not now", "ob.p.applied": "Applied on {date} by {name}.", "ob.p.declined": "You chose not to apply this proposal. Nothing was changed.", "ob.p.stale": "Your answers changed after this proposal was made.", "ob.p.remake": "Make a new proposal", "ob.p.ownerOnly": "Only the owner or an admin can approve this.", "ob.p.copy": "Copy", "ob.p.copied": "Copied", "ob.p.needConsent": "Tick the box to confirm you approve this setup.", "ob.p.working": "Preparing your proposal…", "ob.t.about": "About the business", "ob.t.services": "Services and pricing", "ob.t.operations": "How work runs", "ob.t.staff": "Staff", "ob.t.customers": "Customers", "ob.t.scheduling": "Scheduling", "ob.t.communications": "Communications", "ob.t.finance": "Finance", "ob.t.marketing": "Marketing", "ob.t.integrations": "Software you use", "ob.t.compliance": "Compliance", "ob.t.goals": "What you want help with", "ob.forBusiness": "Questions for {industry} in {country}.", "ob.forBusinessGuess": "Questions for {industry} in {country}, based on your first answer.", "ob.q.pricing": "How do you price your work?", "ob.h.pricing": "Fixed prices, hourly rates, a quote for each job, packages or memberships.", "ob.q.service_area_retail": "Where do you sell?", "ob.h.service_area_retail": "A shop address, markets, online, or delivery areas.", "ob.q.job_flow": "How does a typical job go, from first contact to getting paid?", "ob.h.job_flow": "For example: call, site visit, quote, booking, the work, invoice, payment.", "ob.q.job_flow_retail": "How does a typical order go, from first contact to getting paid?", "ob.h.job_flow_retail": "For example: online order, payment, packing, delivery or pickup, returns.", "ob.q.job_flow_care": "How does a typical client or patient go, from first contact to getting paid?", "ob.h.job_flow_care": "For example: referral or booking, intake, sessions or visits, notes, billing or claims.", "ob.q.staff_checks": "Do your workers need licences or certificates?", "ob.h.staff_checks": "Oprun can keep their documents and remind you before they expire.", "ob.q.staff_checks_au": "Do your workers need licences, police checks or Working with Children checks?", "ob.h.staff_checks_au": "Oprun can track these, their expiry dates and visa work rights before anyone is scheduled.", "ob.q.hours_retail": "When are you open?", "ob.h.hours_retail": "Opening hours, and when online orders are packed and sent.", "ob.q.channels": "How do customers contact you now?", "ob.h.channels": "Phone, SMS, email, WhatsApp, Facebook, Instagram, your website form…", "ob.q.payments": "How do customers usually pay you?", "ob.h.payments": "Card, bank transfer, cash, deposits, payment plans or invoices with terms.", "ob.q.tax": "Are you registered for {tax}?", "ob.h.tax": "Yes or no is enough. Your {taxId} can be added later in Business settings.", "ob.q.tax_au": "Are you registered for GST?", "ob.h.tax_au": "Yes or no is enough. Your ABN is checked separately in Business settings.", "ob.q.marketing": "How do new customers find you, and where would you like more to come from?", "ob.h.marketing": "Google, word of mouth, social media, ads, directories, repeat customers.", "ob.q.tools": "Which software or apps do you already use?", "ob.h.tools": "Accounting (Xero, QuickBooks), calendars, email, social media, booking or payment apps.", "ob.q.tools_au": "Which software or apps do you already use?", "ob.h.tools_au": "Accounting (Xero, MYOB, QuickBooks), calendars, email, social media, booking or payment apps.", "ob.q.compliance_field": "Which licences, insurance or safety rules apply to your work?", "ob.h.compliance_field": "For example: trade licences, public liability insurance, safety plans.", "ob.h.compliance_field_au": "For example: trade licences, public liability insurance and safety rules. Regulators that may apply: {regulators}.", "ob.q.compliance_care": "Which registrations, screening checks or standards apply to your services?", "ob.h.compliance_care": "For example: provider registration, worker screening, incident reporting.", "ob.h.compliance_care_au": "For example: provider registration, worker screening and incident reporting. Regulators that may apply: {regulators}.", "ob.q.compliance_clinic": "Which registrations or professional bodies apply to your practitioners?", "ob.h.compliance_clinic": "For example: professional registration, insurance, record-keeping rules.", "ob.h.compliance_clinic_au": "For example: professional registration, insurance and record-keeping. Regulators that may apply: {regulators}.", "ob.q.compliance_retail": "Which permits or product rules apply to what you sell?", "ob.h.compliance_retail": "For example: food safety, liquor or tobacco licences, product labelling, refunds.", "ob.h.compliance_retail_au": "For example: food safety, licences, product labelling and refunds. Regulators that may apply: {regulators}.", "ob.q.compliance_office": "Which registrations or professional rules apply to your work?", "ob.h.compliance_office": "For example: professional registration, client money rules, confidentiality.", "ob.h.compliance_office_au": "For example: professional registration, client money rules and confidentiality. Regulators that may apply: {regulators}.", "ob.q.compliance_general": "Are there licences, permits or rules your business must follow?", "ob.h.compliance_general": "Anything you renew each year, report on, or keep records for.", "ob.h.compliance_general_au": "Anything you renew, report on or keep records for. Regulators that may apply: {regulators}.", "ob.q.ndis_registration": "Are you a registered NDIS provider, and which supports do you deliver?", "ob.h.ndis_registration": "Registered or unregistered, your registration groups, and whether you support self-managed or plan-managed participants.", "ob.title": "Guided setup", "ob.intro": "Answer in your own words, by typing or speaking, in any language. Each answer is saved straight away, so you can stop and come back later.", "ob.progress": "{n} of {total} answered", "ob.welcomeBack": "Welcome back. Carry on from question {n}.", "ob.q.business": "What does your business do?", "ob.h.business": "For example: residential plumbing and hot water repairs.", "ob.q.services": "What are your main services or products?", "ob.h.services": "List them in any order. Prices are welcome but not needed.", "ob.q.service_area": "Where do you work or serve customers?", "ob.h.service_area": "Suburbs, a city, a radius, online only, or one shop address.", "ob.q.team": "Who works in the business?", "ob.h.team": "Just you, or how many staff, contractors or apprentices.", "ob.q.customers": "Who are your customers, and how do they usually find you?", "ob.h.customers": "For example: homeowners, from Google and word of mouth.", "ob.q.hours": "When do you usually work?", "ob.h.hours": "Days and hours, and whether you take after-hours or emergency work.", "ob.q.help_wanted": "What would you most like Oprun to take off your hands?", "ob.h.help_wanted": "For example: answering enquiries, quotes, scheduling or chasing invoices.", "ob.answer": "Your answer", "ob.speak": "Speak", "ob.stop": "Stop", "ob.listening": "Listening… speak now", "ob.heard": "Heard you. Check the text, then save.", "ob.back": "Back", "ob.skip": "Skip for now", "ob.save": "Save answer", "ob.saved": "Saved", "ob.optional": "Optional", "ob.edit": "Edit", "ob.notAnswered": "Not answered yet", "ob.allAnswered": "All questions answered", "ob.finish": "Finish", "ob.finished": "Your answers are saved. Oprun will use them to propose a workspace for you to review. Nothing changes until you approve it.", "ob.yourAnswers": "Your answers", "ob.voiceUnavailable": "Voice is not available in this browser. Type your answer instead.", language: 'Language', save: 'Save', close: 'Close', signOut: 'Sign out', notifications: 'Notifications', manual: 'User Manual', notice: 'Language preference saved. Untranslated screens use English. Voice and message languages depend on their provider.', error: 'Language preference could not be saved. Try again.', coverage: 'Language selection is available; full workspace translation is in progress.', 'today.kicker': "COMMAND CENTRE", 'today.openJobPool': "Open job pool", 'today.askAi': "Ask AI Operations", 'today.featuresKicker': "YOUR WORKSPACE", 'today.featuresTitle': "Everything your business runs on", 'today.priorities': "Priorities", 'today.briefKicker': "AI OPERATIONS BRIEF", 'today.briefTitle': "What needs your attention", 'today.openAi': "Open AI Operations", 'today.approvalNote': "AI actions remain approval-controlled.", 'today.guidanceKicker': "WORKFLOW GUIDANCE", 'today.guidanceTitle': "From enquiry to paid job", 'today.readinessKicker': "WORKSPACE READINESS", 'today.readinessTitle': "Setup checklist", 'today.greeting': "Good day,", 'gx.inboxLabel': "Waiting for a reply", 'gx.conversations': "{n, plural, one {conversation} other {conversations}}", 'gx.inboxWeek': "{n, plural, one {# message} other {# messages}} this week", 'gx.inboxWeekFrom': "{n, plural, one {# message} other {# messages}} this week, most from {channel}", 'gx.inboxNone': "No new messages this week", 'gx.approvalsLabel': "Needs your approval", 'gx.drafts': "{n, plural, one {# AI reply draft} other {# AI reply drafts}} ready to review", 'gx.approvalsWaiting': "{n, plural, one {# item} other {# items}} waiting for your decision", 'gx.approvalsNone': "Nothing is waiting on you", 'gx.jobsLabel': "{jobs} today", 'gx.jobsSub': "{awaiting} awaiting a {team}, {allocated} lined up", 'gx.teamLabel': "{team} ready to work", 'gx.teamOf': "of {total}", 'gx.teamSub': "{attention} need checks, {expiring} documents expiring in 30 days", 'gx.teamNone': "All checks are up to date", 'gx.profitLabel': "Profit this month", 'gx.profitSub': "{revenue} {revenueAmount}, {costs} {costAmount}", 'gx.status': "Figures refresh by themselves", 'gx.statusIndustry': "Figures refresh by themselves · tuned for {industry}", 'gx.live': "Live", 'gx.liveAt': "Live · {time}", 'gx.reconnecting': "Reconnecting…", 'gx.lastUpdated': "Last updated {time}", 'gx.loading': "Loading live figures…", 'term.trades.job': "Job", 'term.trades.jobs': "Jobs", 'term.trades.customer': "Customer", 'term.trades.customers': "Customers", 'term.trades.team': "Crew", 'term.trades.member': "crew", 'term.trades.revenue': "Job income", 'term.trades.costs': "Materials & costs", 'term.trades.pitch': "Quotes won", 'term.care.job': "Visit", 'term.care.jobs': "Visits & shifts", 'term.care.customer': "Participant", 'term.care.customers': "Participants", 'term.care.team': "Support workers", 'term.care.member': "support worker", 'term.care.revenue': "Service income", 'term.care.costs': "Wages & costs", 'term.care.pitch': "Referrals", 'term.clinic.job': "Appointment", 'term.clinic.jobs': "Appointments", 'term.clinic.customer': "Patient", 'term.clinic.customers': "Patients", 'term.clinic.team': "Practitioners", 'term.clinic.member': "practitioner", 'term.clinic.revenue': "Consult income", 'term.clinic.costs': "Practice costs", 'term.clinic.pitch': "New patients", 'term.client.job': "Engagement", 'term.client.jobs': "Engagements", 'term.client.customer': "Client", 'term.client.customers': "Clients", 'term.client.team': "Team", 'term.client.member': "team", 'term.client.revenue': "Fees billed", 'term.client.costs': "Practice costs", 'term.client.pitch': "New clients", 'term.legal.job': "Matter", 'term.legal.jobs': "Matters", 'term.legal.customer': "Client", 'term.legal.customers': "Clients", 'term.legal.team': "Team", 'term.legal.member': "team", 'term.legal.revenue': "Fees billed", 'term.legal.costs': "Practice costs", 'term.legal.pitch': "New matters", 'term.property.job': "Inspection", 'term.property.jobs': "Inspections & listings", 'term.property.customer': "Lead", 'term.property.customers': "Leads", 'term.property.team': "Agents", 'term.property.member': "agent", 'term.property.revenue': "Commission & fees", 'term.property.costs': "Marketing & costs", 'term.property.pitch': "New listings", 'term.retail.job': "Order", 'term.retail.jobs': "Orders", 'term.retail.customer': "Customer", 'term.retail.customers': "Customers", 'term.retail.team': "Staff", 'term.retail.member': "staff", 'term.retail.revenue': "Sales", 'term.retail.costs': "Stock & costs", 'term.retail.pitch': "New orders", 'term.general.job': "Job", 'term.general.jobs': "Jobs", 'term.general.customer': "Customer", 'term.general.customers': "Customers", 'term.general.team': "Team", 'term.general.member': "team", 'term.general.revenue': "Income", 'term.general.costs': "Costs", 'term.general.pitch': "New enquiries", 'cc.newEnquiries': "{n, plural, one {# new enquiry} other {# new enquiries}}", 'cc.noEnquiries': "No new enquiries", 'cc.jobsToday': "{n, plural, one {# job} other {# jobs}} today · {awaiting} to allocate", 'cc.nothingToday': "Nothing scheduled today", 'cc.needReply': "{n, plural, one {# conversation} other {# conversations}} need a reply", 'cc.allAnswered': "All conversations answered", 'cc.p.approvals': "{n, plural, one {# approval} other {# approvals}} waiting for you", 'cc.p.approvalsDetail': "Quotes, replies or publishing are on hold until you decide.", 'cc.p.reply': "{n, plural, one {# customer} other {# customers}} waiting for a reply", 'cc.p.drafts': "{n} AI drafts are ready to review.", 'cc.p.replyDetail': "Reply from the Unified Inbox; AI can draft for your approval.", 'cc.p.enquiries': "{n, plural, one {# new enquiry} other {# new enquiries}} to qualify", 'cc.p.enquiriesDetail': "Turn them into quotes before they go cold.", 'cc.p.allocate': "{n, plural, one {# job} other {# jobs}} awaiting allocation", 'cc.p.ready': "{n} workers are ready to schedule.", 'cc.p.noneReady': "No workers are ready to schedule yet.", 'cc.p.compliance': "{n, plural, one {# worker} other {# workers}} need compliance checks", 'cc.p.expiring': "{n, plural, one {# document} other {# documents}} expire within 30 days.", 'cc.p.review': "Review documents before scheduling.", 'cc.p.loss': "This month is running at a loss", 'cc.p.lossDetail': "Costs are above income so far this month.", 'cc.unavailable': "Live data unavailable", 'cc.liveAt': "Live · {time}", 'cc.loadingLive': "Loading live data…", 'cc.needsApproval': "Needs your approval", 'cc.review': "Review", 'cc.open': "Open", 'cc.clear': "Nothing urgent right now. Your queues are clear.", 'cc.loadFailed': "Live figures could not be loaded. Try Refresh.", 'cc.loadingPriorities': "Loading live priorities…", 'cc.refresh': "Refresh", 'cc.plan': "Generate AI plan", 'cc.planNote': "AI recommends; sending, publishing and payments always wait for approval.", 'cc.planBusy': "Preparing your plan from live figures…", 'cc.planTitle': "AI plan", 'cc.planSaved': "Saved to AI Operations. Review before acting.", 'cc.planError': "{error} Your live priorities above are still accurate.", 'cc.aiUnavailable': "AI is not available right now.", 'wg.loading': "Loading…", 'wg.noRole': "Not available for your role", 'wg.noneYet': "None yet", 'wg.clear': "Clear", 'wg.needs': "Needs", 'wg.then': "Then", 'wg.open': "Open {page}", 'wg.locked': "Your role cannot open this stage. Ask your business owner.", 'wg.ask': "Ask AI about this step", 'wg.loadFailed': "Live figures could not be loaded. Use Refresh in the Action Centre or reload.", 'wg.loadingFigures': "Loading live workflow figures…", 'wg.attention': "{n, plural, one {# stage} other {# stages}} need attention. Select a stage to see what it needs and open it.", 'wg.nothing': "Nothing is waiting at any stage you can see.", 'wg.noFigures': "Your role cannot see pipeline figures. Select a stage to learn how it works.", 'ff.label': "Find a feature", 'ff.placeholder': "Find a feature…", 'ff.more': "More in {group} ({n})", 'ff.none': "No feature matches “{query}”.", 'ff.ask': "Ask AI where to find it", 'ff.waiting': "{n} waiting", 'wg.s.enquiry.name': "Enquiry", 'wg.s.enquiry.what': "A request for work arrives from a call, email, form, social message or the AI receptionist.", 'wg.s.enquiry.needs': "A customer and what they want.", 'wg.s.enquiry.next': "Qualify it and turn it into a quote.", 'wg.s.enquiry.unit': "{n, plural, one {# new enquiry} other {# new enquiries}}", 'wg.s.quotation.name': "Quotation", 'wg.s.quotation.what': "Price the work. Quotes are approved by you before the customer sees them.", 'wg.s.quotation.needs': "An enquiry and your services and prices.", 'wg.s.quotation.next': "When the customer accepts, it becomes a booking.", 'wg.s.quotation.unit': "{n, plural, one {# quote waiting} other {# quotes waiting}}", 'wg.s.booking.name': "Booking", 'wg.s.booking.what': "The accepted quote is booked with a date and creates a job.", 'wg.s.booking.needs': "An accepted quote.", 'wg.s.booking.next': "Allocate workers to the job.", 'wg.s.booking.unit': "{n, plural, one {# booking awaiting workers} other {# bookings awaiting workers}}", 'wg.s.allocation.name': "Allocation", 'wg.s.allocation.what': "Offer the job to workers who have the right skills and current compliance.", 'wg.s.allocation.needs': "A booked job and ready workers.", 'wg.s.allocation.next': "Workers accept and the job goes ahead.", 'wg.s.allocation.unit': "{n, plural, one {# job to allocate} other {# jobs to allocate}}", 'wg.s.execution.name': "Execution", 'wg.s.execution.what': "The team does the work and records notes, photos and time against the job.", 'wg.s.execution.needs': "Allocated workers.", 'wg.s.execution.next': "Mark the job complete.", 'wg.s.execution.unit': "{n, plural, one {# job in progress} other {# jobs in progress}}", 'wg.s.completion.name': "Completion", 'wg.s.completion.what': "The job is finished with its evidence, ready to bill.", 'wg.s.completion.needs': "A job in progress.", 'wg.s.completion.next': "Create the invoice.", 'wg.s.completion.unit': "{n, plural, one {# completed job to invoice} other {# completed jobs to invoice}}", 'wg.s.invoice.name': "Invoice", 'wg.s.invoice.what': "Approve and issue the invoice from the completed job.", 'wg.s.invoice.needs': "A completed job.", 'wg.s.invoice.next': "Collect payment.", 'wg.s.invoice.unit': "{n, plural, one {# invoice unpaid} other {# invoices unpaid}}", 'wg.s.payment.name': "Payment", 'wg.s.payment.what': "Payments land against each invoice and close the job.", 'wg.s.payment.needs': "An issued invoice.", 'wg.s.payment.next': "The job is closed and profit is recorded.", 'wg.s.payment.unit': "{n, plural, one {# invoice paid} other {# invoices paid}}", 'nav.group.today': "Today", 'nav.group.work': "Work", 'nav.group.customers': "Customers", 'nav.group.people': "People", 'nav.group.communications': "Communications", 'nav.group.growth': "Growth", 'nav.group.money': "Money", 'nav.group.setup': "Setup", 'nav.page.dashboard': "Command Centre", 'nav.page.assistant': "AI Assistant", 'nav.page.approvals': "Approvals", 'nav.page.automations': "AI Automations", 'nav.page.enquiries': "Enquiries", 'nav.page.quotes': "Quotes", 'nav.page.bookings': "Bookings", 'nav.page.jobs': "Jobs & Dispatch", 'nav.page.stock': "Stock & Supplies", 'nav.page.archive': "Archived records", 'nav.page.customers': "Customer Directory", 'nav.page.workforce': "Workers & Compliance", 'nav.page.team': "Staff Accounts & Roles", 'nav.page.hiring': "Hiring", 'nav.page.offshore': "Offshore Staff", 'nav.page.unifiedinbox': "Unified Inbox", 'nav.page.voiceflow': "Call Handling", 'nav.page.receptionist': "AI Receptionist", 'nav.page.meetings': "Video Meetings", 'nav.page.teamchat': "Team Chat", 'nav.page.mail': "Email folder", 'nav.page.comms': "Channel inbox", 'nav.page.dialer': "Phone", 'nav.page.phone': "Phone numbers setup", 'nav.page.calls': "Calls & SMS setup", 'nav.page.growth': "Growth Hub", 'nav.page.campaignstudio': "Campaign Studio", 'nav.page.video': "Media Studio", 'nav.page.consent': "Consent & Unsubscribes", 'nav.page.seocentre': "Search & AI visibility", 'nav.page.seobuilder': "Pages & editor", 'nav.page.websitehub': "Website", 'nav.page.seoaudit': "SEO · Audit", 'nav.page.seoclusters': "SEO · Keywords", 'nav.page.seogoogle': "SEO · Google", 'nav.page.seostudio': "SEO · Content", 'nav.page.seolocal': "SEO · Local", 'nav.page.seoanalytics': "SEO · Analytics", 'nav.page.seoreports': "SEO · Reports", 'nav.page.businesscampaigns': "Campaign drafts", 'nav.page.visibility': "Search readiness", 'nav.page.searchconsole': "Search connection", 'nav.page.backlinks': "Links & listings", 'nav.page.website': "Website & domain", 'nav.page.finance': "Profit & Payments", 'nav.page.businessinvoices': "Invoices", 'nav.page.finpayments': "Payments & Refunds", 'nav.page.finreconcile': "Bank Reconciliation", 'nav.page.finreports': "Reports & GST", 'nav.page.fincompliance': "Finance Settings & Compliance", 'nav.page.finsales': "Sales documents", 'nav.page.onboarding': "Brand & Settings", 'nav.page.integrations': "Connections (social, WhatsApp, website)", 'nav.page.billing': "Plans, Billing & Add-ons", 'nav.page.governance': "Trust & Security", 'nav.page.automation': "Automation Settings", 'nav.page.support': "Help & Complaints", 'nav.page.manual': "User Manual", 'nav.page.migration': "Import Your Data", 'nav.page.exports': "Print & Export Hub", 'nav.page.supportaccess': "Support Access", 'nav.page.finplan': "Change Plan", 'nav.more': "More {group} tools", 'nav.flow.workPipeline': "Work pipeline", 'nav.flow.unifiedInbox': "Unified Inbox", 'nav.flow.commsSetup': "Communications setup", 'nav.flow.growthHub': "Growth Hub", 'nav.flow.seoCentre': "Website", 'nav.flow.docsPayments': "Documents & payments", 'nav.flow.connections': "Connections & setup", 'nav.flow.plans': "Plans", 'nav.flow.people': "People", 'chrome.search': "Ask or search workspace", 'chrome.searchTip': "Type or speak what you want to find", 'chrome.tourLabel': "Replay guided tour", 'chrome.tourTip': "Replay the complete software walkthrough", 'chrome.manualLabel': "Open digital user manual", 'chrome.getPaid': "Get paid", 'chrome.getPaidLabel': "Get paid: take a payment from a customer", 'chrome.officeChat': "Office chat", 'chrome.staffOnly': "Internal staff only", 'chrome.askOprun': "Ask Oprun", 'chrome.voiceTyping': "Voice + typing", 'chrome.copilotLabel': "Open Oprun AI co-pilot", 'chrome.askPlaceholder': "Ask Oprun…", 'chrome.allFeatures': "All Features", 'chrome.terms': "Terms", 'chrome.privacy': "Privacy", 'chrome.trust': "Trust Center", 'chrome.services': "Connected services", 'chrome.copyright': "© 2026 Oprun. All rights reserved.", 'tab.business-overview': "Business overview", 'tab.your-workspace': "Your Workspace", 'tab.action-centre': "Action Centre", 'tab.workflow-guidance': "Workflow Guidance", 'tab.decision-overview': "Decision overview", 'tab.queue-history': "Queue & history", 'tab.approval-policy': "Approval policy", 'tab.ask-ai': "Ask AI", 'tab.billing-safeguards': "Billing safeguards", 'tab.business-members': "Business members", 'tab.compare-plans': "Compare plans", 'tab.connections-guide': "Connections guide", 'tab.current-access': "Current access", 'tab.current-area': "Current area", 'tab.help': "Help", 'tab.how-ai-works': "How AI works", 'tab.invitation-history': "Invitation history", 'tab.most-used': "Most used", 'tab.next-steps': "Next steps", 'tab.payment-connections': "Payment connections", 'tab.plan-features': "Plan features", 'tab.reorder': "Reorder", 'tab.save-an-operational-task': "Save an operational task", 'tab.saved-tasks': "Saved tasks", 'tab.stock-on-hand': "Stock on hand", 'tab.usage-add-ons': "Usage & add-ons", 'tab.workspace-map': "Workspace map", 'tab.your-role': "Your role", 'vb.title': "What would you like done today?", 'vb.placeholder': "Type a request, or press the microphone and speak", 'vb.speakLabel': "Speak your request", 'vb.speak': "Speak", 'vb.voiceUnavailable': "Voice unavailable", 'vb.send': "Send", 'vb.hint': "Enter sends · Esc clears · anything that sends, publishes or pays still waits for your approval.", 'vb.quick': "Quick requests", 'vb.chipAttention': "What needs attention today", 'vb.chipDrafts': "Draft replies for approval", 'vb.chipCompliance': "Expiring compliance", 'vb.chipWeek': "This week's jobs and income", 'vb.ready': "Ready", 'vb.typeFirst': "Type or say what you need first.", 'vb.working': "Working on it…", 'vb.stillWorking': "Still working. The answer will appear in Ask Oprun.", 'vb.answerReadyAsk': "Answer ready in Ask Oprun", 'vb.aiDown': "Could not reach AI right now. Please try again.", 'vb.voiceLoading': "Voice is loading. Please try again.", 'vb.heard': "Heard you. Check the text, then press Send.", 'vb.noSpeech': "No speech was understood. Please try again.", 'vb.cantHear': "Could not hear you. Try again.", 'vb.listening': "Listening… speak now", 'vb.micBlocked': "Microphone blocked. Allow it in the browser address bar.", 'vb.micBusy': "Microphone is busy. Try again.", 'vb.answerReady': "Answer ready", 'vb.speaking': "Speaking", 'np.notifications': "NOTIFICATIONS", 'np.alerts-updates': "Alerts & updates", 'np.notification-settings': "Notification settings", 'np.close-notifications': "Close notifications", 'np.phone-desktop-alerts': "Phone & desktop alerts", 'np.checking-this-device': "Checking this device…", 'np.send-test': "Send test", 'np.turn-on': "Turn on", 'np.turn-off': "Turn off", 'np.sound': "Sound", 'np.play-a-tone-when-an-alert-arrives': "Play a tone when an alert arrives", 'np.read-alerts-aloud': "Read alerts aloud", 'np.speak-new-alerts-while-oprun-is-open-on': "Speak new alerts while Oprun is open on this device", 'np.urgent-sms': "Urgent SMS", 'np.text-me-about-urgent-items-such-as-job-o': "Text me about urgent items such as job offers", 'np.pause-all-alerts': "Pause all alerts", 'np.stop-sounds-voice-and-phone-alerts-until': "Stop sounds, voice and phone alerts until switched back", 'np.notification-views': "Notification views", 'np.alerts': "Alerts", 'np.delivery-activity': "Delivery activity", 'np.loading-notices': "Loading notices…", 'np.for-you': "For you", 'np.mark-as-read': "Mark as read", 'np.open': "Open", 'np.no-platform-notices-at-the-moment': "No platform notices at the moment.", 'np.platform-updates': "Platform updates", 'np.platform-update': "Platform update", 'np.scheduled-maintenance': "Scheduled maintenance", 'np.service-notice': "Service notice", 'np.what-changed-current-state': "What changed / current state", 'np.what-was-happening-before': "What was happening before", 'np.starts': "Starts", 'np.expected': "Expected", 'np.resolved': "Resolved", 'np.phone-alerts-are-loading': "Phone alerts are loading…", 'np.on-for-this-device-alerts-arrive-even-wh': "On for this device. Alerts arrive even when Oprun is closed.", 'np.off-for-this-device': "Off for this device.", 'np.blocked-in-this-browser-allow-notificati': "Blocked in this browser. Allow notifications for oprun.ai in your phone or browser settings.", 'np.on-iphone-or-ipad-add-oprun-to-your-home': "On iPhone or iPad, add Oprun to your Home Screen first (Share › Add to Home Screen).", 'np.this-browser-does-not-support-phone-aler': "This browser does not support phone alerts.", 'np.alerts-will-be-read-aloud-on-this-device': "Alerts will be read aloud on this device.", 'np.voice-alerts-are-off-on-this-device': "Voice alerts are off on this device.", 'np.preferences-saved': "Preferences saved.", 'np.phone-alerts-are-off-for-this-device': "Phone alerts are off for this device.", 'np.phone-alerts-are-on-for-this-device': "Phone alerts are on for this device.", 'np.test-alert-sent-it-should-appear-in-a-mo': "Test alert sent. It should appear in a moment.", 'np.no-device-received-it-turn-alerts-off-an': "No device received it. Turn alerts off and on again.", 'np.delivery-follow-ups': "Delivery & follow-ups", 'np.no-outbound-deliveries-recorded-yet': "No outbound deliveries recorded yet.", 'np.the-requested-action-could-not-be-comple': "The requested action could not be completed.", 'np.checking-subscription-status-external-se': "Checking subscription status · External services require configured providers", 'np.subscription': "Subscription:", 'np.external-services-require-configured-pro': "External services require configured providers", 'np.trialing': "trialing", 'np.trial': "trial", 'np.active': "active", 'np.past-due': "past due", 'np.cancelled': "cancelled", 'np.canceled': "canceled", 'np.paused': "paused", 'np.expired': "expired", 'np.unknown': "unknown" })
};
export const LOADABLE = Object.freeze(['hi', 'ur', 'ar', 'zh', 'vi', 'pa', 'el', 'it', 'es', 'ne', 'fil']);
export function registerMessages(lang, dict) { if (!MESSAGES[lang]) MESSAGES[lang] = dict; }
// Dictionary versions and review state. English is the source text shown in the HTML. Other languages are machine
// drafts until a native speaker reviews them: never describe them as certified translations.
export const DICTIONARY_VERSION = '2026-11-26.1';
export const DICTIONARY_REVIEW = Object.freeze({ en: 'source', hi: 'machine-draft-unreviewed', ur: 'machine-draft-unreviewed', ar: 'machine-draft-unreviewed', zh: 'machine-draft-unreviewed', vi: 'machine-draft-unreviewed', pa: 'machine-draft-unreviewed', el: 'machine-draft-unreviewed', it: 'machine-draft-unreviewed', es: 'machine-draft-unreviewed', ne: 'machine-draft-unreviewed', fil: 'machine-draft-unreviewed' });
// Which keys belong to which screen, so coverage is reported per screen rather than as one misleading total.
export const SCREENS = Object.freeze({
  shell: ['language', 'save', 'close', 'signOut', 'notifications', 'manual', 'notice', 'coverage', 'error'],
  // Industry vocabulary (src/industry-registry.js TERMS), by group and word; 'member' is the singular team word.
  terms: ["term.trades.job", "term.trades.jobs", "term.trades.customer", "term.trades.customers", "term.trades.team", "term.trades.member", "term.trades.revenue", "term.trades.costs", "term.trades.pitch", "term.care.job", "term.care.jobs", "term.care.customer", "term.care.customers", "term.care.team", "term.care.member", "term.care.revenue", "term.care.costs", "term.care.pitch", "term.clinic.job", "term.clinic.jobs", "term.clinic.customer", "term.clinic.customers", "term.clinic.team", "term.clinic.member", "term.clinic.revenue", "term.clinic.costs", "term.clinic.pitch", "term.client.job", "term.client.jobs", "term.client.customer", "term.client.customers", "term.client.team", "term.client.member", "term.client.revenue", "term.client.costs", "term.client.pitch", "term.legal.job", "term.legal.jobs", "term.legal.customer", "term.legal.customers", "term.legal.team", "term.legal.member", "term.legal.revenue", "term.legal.costs", "term.legal.pitch", "term.property.job", "term.property.jobs", "term.property.customer", "term.property.customers", "term.property.team", "term.property.member", "term.property.revenue", "term.property.costs", "term.property.pitch", "term.retail.job", "term.retail.jobs", "term.retail.customer", "term.retail.customers", "term.retail.team", "term.retail.member", "term.retail.revenue", "term.retail.costs", "term.retail.pitch", "term.general.job", "term.general.jobs", "term.general.customer", "term.general.customers", "term.general.team", "term.general.member", "term.general.revenue", "term.general.costs", "term.general.pitch"],
  // Business navigation menu (saas/workspace-nav.js DOMAINS): group and page names.
  // Always visible: top bar, floating buttons, phone bottom bar and footer.
  // Page section tabs (focused-workspace.js labels) and the Today voice bar.
  // Notifications panel and footer subscription line (phrase map in platform-notices.js).
  notices: ["np.notifications", "np.alerts-updates", "np.notification-settings", "np.close-notifications", "np.phone-desktop-alerts", "np.checking-this-device", "np.send-test", "np.turn-on", "np.turn-off", "np.sound", "np.play-a-tone-when-an-alert-arrives", "np.read-alerts-aloud", "np.speak-new-alerts-while-oprun-is-open-on", "np.urgent-sms", "np.text-me-about-urgent-items-such-as-job-o", "np.pause-all-alerts", "np.stop-sounds-voice-and-phone-alerts-until", "np.notification-views", "np.alerts", "np.delivery-activity", "np.loading-notices", "np.for-you", "np.mark-as-read", "np.open", "np.no-platform-notices-at-the-moment", "np.platform-updates", "np.platform-update", "np.scheduled-maintenance", "np.service-notice", "np.what-changed-current-state", "np.what-was-happening-before", "np.starts", "np.expected", "np.resolved", "np.phone-alerts-are-loading", "np.on-for-this-device-alerts-arrive-even-wh", "np.off-for-this-device", "np.blocked-in-this-browser-allow-notificati", "np.on-iphone-or-ipad-add-oprun-to-your-home", "np.this-browser-does-not-support-phone-aler", "np.alerts-will-be-read-aloud-on-this-device", "np.voice-alerts-are-off-on-this-device", "np.preferences-saved", "np.phone-alerts-are-off-for-this-device", "np.phone-alerts-are-on-for-this-device", "np.test-alert-sent-it-should-appear-in-a-mo", "np.no-device-received-it-turn-alerts-off-an", "np.delivery-follow-ups", "np.no-outbound-deliveries-recorded-yet", "np.the-requested-action-could-not-be-comple", "np.checking-subscription-status-external-se", "np.subscription", "np.external-services-require-configured-pro", "np.trialing", "np.trial", "np.active", "np.past-due", "np.cancelled", "np.canceled", "np.paused", "np.expired", "np.unknown"],
  tabs: ["tab.business-overview", "tab.your-workspace", "tab.action-centre", "tab.workflow-guidance", "tab.decision-overview", "tab.queue-history", "tab.approval-policy", "tab.ask-ai", "tab.billing-safeguards", "tab.business-members", "tab.compare-plans", "tab.connections-guide", "tab.current-access", "tab.current-area", "tab.help", "tab.how-ai-works", "tab.invitation-history", "tab.most-used", "tab.next-steps", "tab.payment-connections", "tab.plan-features", "tab.reorder", "tab.save-an-operational-task", "tab.saved-tasks", "tab.stock-on-hand", "tab.usage-add-ons", "tab.workspace-map", "tab.your-role"],
  voiceBar: ["vb.title", "vb.placeholder", "vb.speakLabel", "vb.speak", "vb.voiceUnavailable", "vb.send", "vb.hint", "vb.quick", "vb.chipAttention", "vb.chipDrafts", "vb.chipCompliance", "vb.chipWeek", "vb.ready", "vb.typeFirst", "vb.working", "vb.stillWorking", "vb.answerReadyAsk", "vb.aiDown", "vb.voiceLoading", "vb.heard", "vb.noSpeech", "vb.cantHear", "vb.listening", "vb.micBlocked", "vb.micBusy", "vb.answerReady", "vb.speaking"],
  chrome: ["chrome.search", "chrome.searchTip", "chrome.tourLabel", "chrome.tourTip", "chrome.manualLabel", "chrome.getPaid", "chrome.getPaidLabel", "chrome.officeChat", "chrome.staffOnly", "chrome.askOprun", "chrome.voiceTyping", "chrome.copilotLabel", "chrome.askPlaceholder", "chrome.allFeatures", "chrome.terms", "chrome.privacy", "chrome.trust", "chrome.services", "chrome.copyright"],
  navigation: ["nav.flow.workPipeline", "nav.flow.unifiedInbox", "nav.flow.commsSetup", "nav.flow.growthHub", "nav.flow.seoCentre", "nav.flow.docsPayments", "nav.flow.connections", "nav.flow.plans", "nav.flow.people", "nav.group.today", "nav.group.work", "nav.group.customers", "nav.group.people", "nav.group.communications", "nav.group.growth", "nav.group.money", "nav.group.setup", "nav.page.dashboard", "nav.page.assistant", "nav.page.approvals", "nav.page.automations", "nav.page.enquiries", "nav.page.quotes", "nav.page.bookings", "nav.page.jobs", "nav.page.stock", "nav.page.archive", "nav.page.customers", "nav.page.workforce", "nav.page.team", "nav.page.hiring", "nav.page.offshore", "nav.page.unifiedinbox", "nav.page.voiceflow", "nav.page.receptionist", "nav.page.meetings", "nav.page.teamchat", "nav.page.mail", "nav.page.comms", "nav.page.phone", "nav.page.dialer", "nav.page.calls", "nav.page.growth", "nav.page.campaignstudio", "nav.page.video", "nav.page.consent", "nav.page.seocentre", "nav.page.seobuilder", "nav.page.websitehub", "nav.page.seoaudit", "nav.page.seoclusters", "nav.page.seogoogle", "nav.page.seostudio", "nav.page.seolocal", "nav.page.seoanalytics", "nav.page.seoreports", "nav.page.businesscampaigns", "nav.page.visibility", "nav.page.searchconsole", "nav.page.backlinks", "nav.page.website", "nav.page.finance", "nav.page.businessinvoices", "nav.page.finpayments", "nav.page.finreconcile", "nav.page.finreports", "nav.page.fincompliance", "nav.page.finsales", "nav.page.onboarding", "nav.page.integrations", "nav.page.billing", "nav.page.governance", "nav.page.automation", "nav.page.support", "nav.page.manual", "nav.page.migration", "nav.page.exports", "nav.page.supportaccess", "nav.page.finplan", "nav.more"],
  todaySections: ["cc.newEnquiries", "cc.noEnquiries", "cc.jobsToday", "cc.nothingToday", "cc.needReply", "cc.allAnswered", "cc.p.approvals", "cc.p.approvalsDetail", "cc.p.reply", "cc.p.drafts", "cc.p.replyDetail", "cc.p.enquiries", "cc.p.enquiriesDetail", "cc.p.allocate", "cc.p.ready", "cc.p.noneReady", "cc.p.compliance", "cc.p.expiring", "cc.p.review", "cc.p.loss", "cc.p.lossDetail", "cc.unavailable", "cc.liveAt", "cc.loadingLive", "cc.needsApproval", "cc.review", "cc.open", "cc.clear", "cc.loadFailed", "cc.loadingPriorities", "cc.refresh", "cc.plan", "cc.planNote", "cc.planBusy", "cc.planTitle", "cc.planSaved", "cc.planError", "cc.aiUnavailable", "wg.loading", "wg.noRole", "wg.noneYet", "wg.clear", "wg.needs", "wg.then", "wg.open", "wg.locked", "wg.ask", "wg.loadFailed", "wg.loadingFigures", "wg.attention", "wg.nothing", "wg.noFigures", "ff.label", "ff.placeholder", "ff.more", "ff.none", "ff.ask", "ff.waiting", "wg.s.enquiry.name", "wg.s.enquiry.what", "wg.s.enquiry.needs", "wg.s.enquiry.next", "wg.s.enquiry.unit", "wg.s.quotation.name", "wg.s.quotation.what", "wg.s.quotation.needs", "wg.s.quotation.next", "wg.s.quotation.unit", "wg.s.booking.name", "wg.s.booking.what", "wg.s.booking.needs", "wg.s.booking.next", "wg.s.booking.unit", "wg.s.allocation.name", "wg.s.allocation.what", "wg.s.allocation.needs", "wg.s.allocation.next", "wg.s.allocation.unit", "wg.s.execution.name", "wg.s.execution.what", "wg.s.execution.needs", "wg.s.execution.next", "wg.s.execution.unit", "wg.s.completion.name", "wg.s.completion.what", "wg.s.completion.needs", "wg.s.completion.next", "wg.s.completion.unit", "wg.s.invoice.name", "wg.s.invoice.what", "wg.s.invoice.needs", "wg.s.invoice.next", "wg.s.invoice.unit", "wg.s.payment.name", "wg.s.payment.what", "wg.s.payment.needs", "wg.s.payment.next", "wg.s.payment.unit"],
  todayLive: ["today.greeting", "gx.inboxLabel", "gx.conversations", "gx.inboxWeek", "gx.inboxWeekFrom", "gx.inboxNone", "gx.approvalsLabel", "gx.drafts", "gx.approvalsNone", "gx.jobsLabel", "gx.jobsSub", "gx.teamLabel", "gx.teamOf", "gx.teamSub", "gx.teamNone", "gx.profitLabel", "gx.profitSub", "gx.status", "gx.statusIndustry", "gx.live", "gx.liveAt", "gx.reconnecting", "gx.lastUpdated", "gx.loading"],
  today: ["today.kicker", "today.openJobPool", "today.askAi", "today.featuresKicker", "today.featuresTitle", "today.priorities", "today.briefKicker", "today.briefTitle", "today.openAi", "today.approvalNote", "today.guidanceKicker", "today.guidanceTitle", "today.readinessKicker", "today.readinessTitle"]
});
export function screenCoverage(locale) {
  const dict = MESSAGES[baseLanguage(locale)] || {};
  return Object.entries(SCREENS).map(([screen, list]) => ({ screen, translated: list.filter(k => typeof dict[k] === 'string').length, total: list.length }));
}
// Placeholders {name} and plurals {count, plural, one {# item} other {# items}} (also =0 {...}), using Intl.PluralRules.
// Values are inserted as plain text; callers set textContent, never innerHTML.
export function formatMessage(locale, pattern, values = {}) {
  const lang = canonicalLocale(locale) || 'en';
  const { rules, numbers } = formatters(lang);
  let out = '', i = 0;
  while (i < pattern.length) {
    const open = pattern.indexOf('{', i);
    if (open < 0) { out += pattern.slice(i); break; }
    out += pattern.slice(i, open);
    let depth = 0, end = open;
    for (; end < pattern.length; end++) { if (pattern[end] === '{') depth++; else if (pattern[end] === '}' && --depth === 0) break; }
    const body = pattern.slice(open + 1, end), comma = body.indexOf(',');
    const name = (comma < 0 ? body : body.slice(0, comma)).trim();
    if (comma < 0) out += values[name] ?? '';
    else {
      const rest = body.slice(comma + 1), kind = rest.slice(0, rest.indexOf(',')).trim();
      const count = Number(values[name]), options = {};
      for (const m of rest.slice(rest.indexOf(',') + 1).matchAll(/(=\d+|zero|one|two|few|many|other)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) options[m[1]] = m[2];
      if (kind !== 'plural') out += values[name] ?? '';
      else out += formatMessage(lang, options['=' + count] ?? options[rules.select(count)] ?? options.other ?? '', values).replace(/#/g, numbers.format(count));
    }
    i = end + 1;
  }
  return out;
}
// Lookup uses the base language, so a regional or unlisted variant (ur-PK, hi-IN) still finds its language's text.
const baseCache = new Map();
const baseLanguage = locale => {
  const k = String(locale ?? ''); if (baseCache.has(k)) return baseCache.get(k);
  let result; try { result = new Intl.Locale(canonicalLocale(locale) || Intl.getCanonicalLocales(k)[0] || 'en').language; } catch { result = 'en'; }
  if (baseCache.size < 500) baseCache.set(k, result);
  return result;
};
const formatterCache = new Map();
function formatters(lang) { let f = formatterCache.get(lang); if (!f) { f = { rules: new Intl.PluralRules(lang), numbers: new Intl.NumberFormat(lang) }; formatterCache.set(lang, f); } return f; }
export function message(locale, key) { return MESSAGES[baseLanguage(locale)]?.[key] ?? MESSAGES.en[key] ?? key; }
// Picker labels: each language once, in its own name, written the standard way ("English (Australia)",
// "Español (México)"). Non-Latin names add the English name so anyone can find them ("اردو · Urdu"). No codes.
// Browsers name Twi as Akan (its language family), which would show two identical entries.
const NAME_OVERRIDES = { tw: 'Twi' };
function capitalise(name, code) { try { return name.charAt(0).toLocaleUpperCase(code) + name.slice(1); } catch { return name; } }
function pickerLabel(nativeName, englishName) {
  const latin = !/[^\p{Script=Latin}\p{P}\p{Z}\p{N}]/u.test(nativeName);
  return latin || !englishName || englishName === nativeName ? nativeName : `${nativeName} · ${englishName}`;
}
export function localeCatalogue(displayLocale = 'en') {
  const names = new Intl.DisplayNames([canonicalLocale(displayLocale) || 'en', 'en'], { type: 'language', languageDisplay: 'standard' });
  const english = new Intl.DisplayNames(['en'], { type: 'language', languageDisplay: 'standard' });
  return SELECTABLE_LOCALES.map(code => {
    let nativeName = code;
    try { nativeName = new Intl.DisplayNames([code, 'en'], { type: 'language', languageDisplay: 'standard' }).of(code); } catch {}
    nativeName = NAME_OVERRIDES[code] || capitalise(nativeName, code);
    return { code, name: names.of(code), native_name: nativeName, label: pickerLabel(nativeName, english.of(code)), direction: localeDirection(code), translation_status: 'partial', translated_scope: MESSAGES[code.split('-')[0]] ? screenCoverage(code).filter(c => c.translated === c.total).map(c => c.screen).join(', ') + ' (machine draft, unreviewed)' : 'English-fallback', workspace_translation_certified: false };
  });
}

// Loads one language's dictionary in the browser before it is used (no-op for English or an unknown language).
const pending = {};
export function loadLanguage(locale) {
  const lang = baseLanguage(locale);
  if (MESSAGES[lang] || !LOADABLE.includes(lang)) return Promise.resolve();
  return (pending[lang] ||= import(`./locale/${lang}.js`).then((m) => { registerMessages(lang, m.default); }, (e) => { delete pending[lang]; throw e; }));
}

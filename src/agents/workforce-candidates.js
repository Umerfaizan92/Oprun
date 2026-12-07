// Named character candidates recovered from GROK-05B via WEB-03.
// Product responsibilities here are review copy. They do not confer authority.
const profileDetails = {
  'adrian-cole': ['Workspace onboarding', 'Turn supplied business details into a setup checklist.', 'Refer account, access and configuration changes to a workspace owner.'],
  'mira-ellison': ['Enquiry triage', 'Organise enquiry details and prepare a handover.', 'Refer live calls, recordings and urgent cases to staff.'],
  'nia-okonkwo': ['Customer correspondence', 'Draft acknowledgements, reminders and customer follow-ups.', 'Require a person to verify the details and authorise sending.'],
  'rowan-peck': ['Campaign editing', 'Review copy for audience fit, clarity and evidence.', 'Require human approval for claims, spend and publication.'],
  'leila-nasir': ['Media production planning', 'Prepare storyboards, shot lists and caption briefs.', 'Refer media rights and publication decisions to the owner.'],
  'jules-hart': ['Business website content', 'Draft page structure, headings and service descriptions.', 'Require approval before changing or publishing a website.'],
  'soren-vale': ['Growth experiments', 'Outline experiments, success metrics and stop conditions.', 'Refer financial commitments and public claims to a person.'],
  'priya-raman': ['Search content review', 'Check supplied titles, descriptions and page content for discoverability.', 'Ask the owner to approve suggested edits and any external account use.'],
  'ellis-ward': ['Customer account support', 'Summarise supplied notes and outline the next follow-up.', 'Refer unresolved customer commitments and sensitive records to staff.'],
  'hamish-crowe': ['Workforce documentation', 'Draft job descriptions and neutral interview topics.', 'Keep candidate assessment, hiring and employment decisions with authorised people.'],
  'quinn-adler': ['Job and workforce planning', 'Draft checklists for schedules, handovers and allocation.', 'Refer actual assignment and permission decisions to authorised managers.'],
  'vera-lin': ['Operational quality review', 'Flag missing inputs, unverified claims and approval requirements.', 'Refer consequential decisions to the person with authority.'],
  'tomas-reed': ['Language and accessibility', 'Draft captions, plain-language rewrites and language review notes.', 'Require human language review and refer recording consent to the approved process.'],
};

export const workforceCandidates = Object.freeze([
  ['adrian-cole', 'Adrian Cole', 'Customer success', 'Product guidance', 'Helps a new business find the relevant Oprun workflow and identify setup steps.', 'Prepare a workspace setup checklist from the information available. Flag any setup choices that need an owner decision.'],
  ['mira-ellison', 'Mira Ellison', 'Communications', 'Receptionist', 'Organises incoming enquiry details and identifies when a person needs to take over.', 'Prepare an enquiry handover checklist using synthetic entries only. Do not initiate a call or process call media.'],
  ['nia-okonkwo', 'Nia Okonkwo', 'Communications', 'Communications drafting', 'Prepares customer replies and brings missing context to the reviewer’s attention.', 'Draft a polite customer follow-up for review. Leave unknown details blank and do not send anything.'],
  ['rowan-peck', 'Rowan Peck', 'Marketing', 'Channel analysis and editing', 'Reviews supplied campaign drafts and suggests edits for the intended audience.', 'Review a draft campaign for clarity and identify which claims need evidence before approval.'],
  ['leila-nasir', 'Leila Nasir', 'Creative Studio', 'Media Studio planning', 'Turns a brief into a shot list and flags asset rights or captioning requirements.', 'Draft a short product demonstration storyboard with caption and asset-rights checkpoints.'],
  ['jules-hart', 'Jules Hart', 'Website', 'Website content', 'Drafts page copy and identifies missing details before an owner approves publication.', 'Outline a service page using only supplied product facts. Flag unverified claims and do not publish.'],
  ['soren-vale', 'Soren Vale', 'Marketing', 'Growth', 'Prepares growth experiments and defines what the business should measure.', 'Draft a small growth experiment with a success measure, approval step and stop condition.'],
  ['priya-raman', 'Priya Raman', 'Website', 'Search guidance', 'Identifies content and discoverability issues for a person to investigate.', 'Prepare a search-readiness checklist. Distinguish observed evidence from recommendations.'],
  ['ellis-ward', 'Ellis Ward', 'Customer success', 'Account notes', 'Organises account notes and flags questions that need a person’s follow-up.', 'Draft a customer handover outline. Use only the context I provide and flag missing information.'],
  ['hamish-crowe', 'Hamish Crowe', 'Workforce', 'Recruitment content', 'Drafts role descriptions for review and leaves hiring decisions with people.', 'Draft a role description and neutral interview topics. Do not rank or make decisions about candidates.'],
  ['quinn-adler', 'Quinn Adler', 'Operations', 'Operations drafting', 'Prepares job and allocation plans for the existing operational approval process.', 'Draft a job allocation checklist. Flag eligibility and scheduling questions without assigning work.'],
  ['vera-lin', 'Vera Lin', 'Operations', 'Draft review', 'Checks a draft for omissions, unsupported claims and consequential decisions.', 'Review my draft for missing inputs and decisions that require human authorisation.'],
  ['tomas-reed', 'Tomas Reed', 'Creative Studio', 'Captions and translation', 'Drafts captions and language notes for a qualified reviewer.', 'Draft captions for supplied fictional material. Flag where language review is needed. Do not draft recording consent wording.'],
].map(([id, name, department, role, introduction, draft]) => {
  const [specialty, tasks, escalation] = profileDetails[id];
  return Object.freeze({
    id, name, department, role, introduction, draft, specialty, tasks, escalation,
    intendedSchedule: '24/7',
    workflow: 'Workspace draft for human review',
    availability: 'Individual availability and channels are unverified.',
  });
}));

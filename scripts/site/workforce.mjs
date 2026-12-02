// WEB-02: publication gates for the Founder and the public AI workforce.
// Pure functions. Nothing here reads the database or the network; records come from content.mjs and nothing is
// published unless every gate below passes. A record that fails a gate is left out and its missing items are reported
// by the build (see missingPublicationItems), so placeholders can never reach the public site.

// How an entry is classified. Only AI identities can be presented as members of the AI workforce; deterministic
// background jobs (for example the 13 standard platform report jobs in src/agents/defaults.js) are never shown as
// AI employees.
export const CLASSIFICATIONS = Object.freeze({
  verified_ai: { publishable: true, status: 'Available', note: 'Working in Oprun today.' },
  provider_dependent: { publishable: true, status: 'Needs a connected service', note: 'Works only after the business connects the service it depends on.' },
  configured_inactive: { publishable: true, status: 'Not switched on', note: 'Built into Oprun but not active. A business owner must switch it on.' },
  proposed: { publishable: true, status: 'Proposed', note: 'Planned. Not available yet.' },
  background_job: { publishable: false, status: 'Background job', note: 'A scheduled check that writes a report. Not an AI identity.' }
});

// The separate controls the amendment requires. Each is an explicit owner decision; none implies another.
export const WORKFORCE_GATES = ['identityApproved', 'contentApproved', 'portraitRightsApproved', 'publicVisibilityApproved'];
// Founder controls are recorded as { approved, date, by }. Biography and video approvals are separate optional gates.
export const FOUNDER_GATES = ['identityApproved', 'designationApproved', 'portraitApproved', 'contentApproved', 'publicVisibilityApproved'];

// Wording the public site must not use without separate verification (24-hour service, autonomy, regulatory status,
// professional qualifications). A record containing any of these in its public text is held back.
const UNVERIFIED_CLAIMS = [
  [/\b24\s*\/\s*7\b|\b24[- ]hours?\b|around the clock|never sleeps|always (on|available)/i, '24-hour availability'],
  [/\bautonomous(ly)?\b|without (any )?(human|your) (approval|review)|fully automat/i, 'autonomous execution'],
  [/\b(licen[cs]ed|registered|accredited|certified|regulated|authori[sz]ed) (by|under|with)\b|\bAPRA\b|\bASIC\b|\bAFSL\b|\bTGA\b|\bAHPRA\b/i, 'regulatory authorisation'],
  [/\b(qualified|certified|chartered|licensed) (accountant|lawyer|solicitor|adviser|advisor|electrician|plumber|doctor|nurse)\b/i, 'professional qualification']
];
// Private details that must never appear in public text.
const PRIVATE_DATA = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, 'an email address'],
  [/(?:\+?61|\b0)[\s-]?[2-478](?:[\s-]?\d){8}\b/, 'a phone number'],
  [/\b(workspace|tenant|subscriber|user|account)[_ -]?id\b|\bws_[a-z0-9]{6,}\b/i, 'an internal identifier'],
  [/\b(api[_ -]?key|secret|password|token)\b\s*[:=]/i, 'a credential']
];

const yes = (v) => v === true || v?.approved === true;
const text = (v) => typeof v === 'string' && v.trim().length > 0;
const list = (v) => Array.isArray(v) && v.length > 0 && v.every(text);
const safeSrc = (v) => text(v) && /^\/saas\/[a-z0-9/_.-]+\.(webp|avif|jpe?g|png|mp4|webm|vtt)$/i.test(v) && !v.includes('..');

function scan(strings, missing) {
  const all = strings.filter(text).join('\n');
  for (const [re, what] of UNVERIFIED_CLAIMS) if (re.test(all)) missing.push(`public text makes an unverified claim (${what})`);
  for (const [re, what] of PRIVATE_DATA) if (re.test(all)) missing.push(`public text contains ${what}`);
}

function checkImage(img, label, missing) {
  if (!img) { missing.push(`${label}: missing`); return null; }
  if (!safeSrc(img.src)) missing.push(`${label}: file must be a local /saas/ image`);
  if (!text(img.alt)) missing.push(`${label}: alt text missing`);
  if (!(img.width > 0 && img.height > 0)) missing.push(`${label}: width and height missing`);
  return { src: img.src, alt: img.alt, width: img.width, height: img.height };
}

// Optional introduction video. If present it must have rights, captions and a transcript, or it is dropped (the
// profile can still publish without it).
function checkVideo(v, label, missing, optionalNotes) {
  if (!v) return null;
  const problems = [];
  if (!yes(v.rightsApproved)) problems.push('media rights not approved');
  if (!safeSrc(v.src)) problems.push('video file must be a local /saas/ file');
  if (!safeSrc(v.captions) || !/\.vtt$/i.test(v.captions)) problems.push('captions (.vtt) missing');
  if (!text(v.transcript)) problems.push('transcript missing');
  if (v.poster && !safeSrc(v.poster)) problems.push('poster must be a local /saas/ image');
  if (problems.length) { optionalNotes.push(`${label} held back: ${problems.join(', ')}`); return null; }
  scan([v.transcript], missing);
  return { src: v.src, captions: v.captions, transcript: v.transcript, poster: v.poster || null, lang: v.lang || 'en-AU' };
}

// Returns { publish, missing[], notes[], profile }. `profile` contains only allowlisted public fields.
export function evaluateWorkforce(record) {
  const missing = [], notes = [];
  const r = record || {};
  const cls = CLASSIFICATIONS[r.classification];
  if (!text(r.id) || !/^[a-z0-9-]+$/.test(r.id)) missing.push('permanent id (lowercase letters, digits and hyphens)');
  if (!cls) missing.push('classification');
  else if (!cls.publishable) missing.push('background jobs are not presented as AI identities');
  for (const g of WORKFORCE_GATES) if (!yes(r.approvals?.[g])) missing.push(`owner approval: ${g}`);
  if (r.classification === 'verified_ai' && r.operational?.active !== true) missing.push('operational activation (verified_ai must be active)');
  if (r.classification === 'provider_dependent' && !text(r.provider?.name)) missing.push('provider name for a provider-dependent identity');
  for (const f of ['name', 'department', 'role', 'biography', 'introduction', 'humanApproval']) if (!text(r[f])) missing.push(f);
  if (!list(r.responsibilities)) missing.push('responsibilities');
  // Capabilities are shown as verified only with evidence; evidence itself stays private.
  const caps = Array.isArray(r.capabilities) ? r.capabilities : [];
  if (!caps.length) missing.push('capabilities');
  for (const c of caps) {
    if (!text(c?.text)) missing.push('a capability without text');
    if (r.classification === 'verified_ai' && !text(c?.evidence)) missing.push(`capability "${c?.text || '?'}" has no verification evidence`);
  }
  const portrait = checkImage(r.portrait, 'original portrait', missing);
  if (r.portrait && r.portrait.original !== true) missing.push('original portrait: originality confirmation missing');
  if (r.portrait && r.portrait.aiDisclosed !== true) missing.push('original portrait: AI disclosure missing');
  // WEB-04: optional designation and operational limitations; published only when present and well formed.
  if (r.designation !== undefined && !text(r.designation)) missing.push('designation (empty)');
  if (r.limitations !== undefined && !list(r.limitations)) missing.push('operational limitations (empty list)');
  const video = checkVideo(r.video, 'introduction video', missing, notes);
  scan([r.designation, ...(r.limitations || []), r.name, r.role, r.department, r.biography, r.introduction, r.humanApproval, ...(r.responsibilities || []), ...caps.map((c) => c?.text)], missing);
  const publish = missing.length === 0;
  const profile = publish ? {
    id: r.id, name: r.name, department: r.department, role: r.role,
    classification: r.classification, status: cls.status, statusNote: cls.note,
    provider: r.classification === 'provider_dependent' ? r.provider.name : null,
    responsibilities: [...r.responsibilities], capabilities: caps.map((c) => c.text),
    capabilitiesVerified: r.classification === 'verified_ai',
    humanApproval: r.humanApproval, biography: r.biography, introduction: r.introduction,
    portrait, video,
    ...(text(r.designation) ? { designation: r.designation } : {}),
    ...(list(r.limitations) ? { limitations: [...r.limitations] } : {})
  } : null;
  return { publish, missing, notes, profile };
}

export function evaluateFounder(record) {
  const missing = [], notes = [];
  const r = record || {};
  const a = r.approvals || {};
  if (r.name !== 'Faizan Sabir') missing.push('official founder name');
  if (r.company !== 'Oprun') missing.push('company');
  for (const g of FOUNDER_GATES) if (!yes(a[g])) missing.push(`owner approval: ${g}`);
  if (!text(r.designation)) missing.push('designation');
  // Only owner-approved copy can publish; drafts awaiting approval are never read here.
  for (const f of ['introduction', 'vision', 'mission', 'philosophy']) if (!text(r.approved?.[f])) missing.push(`approved ${f}`);
  const portrait = checkImage(r.portrait, 'original founder portrait', missing);
  if (r.portrait && r.portrait.genuine !== true) missing.push('founder portrait: confirmation that it is derived from the owner-supplied photograph');
  // Biography and video are optional and separately approved; without approval they are held back, not published.
  let biography = null;
  if (text(r.approved?.biography)) { if (yes(a.biographyApproved)) biography = r.approved.biography; else notes.push('biography held back: owner approval: biographyApproved'); }
  const video = r.video ? (yes(a.videoApproved) ? checkVideo(r.video, 'founder introduction video', missing, notes) : (notes.push('founder introduction video held back: owner approval: videoApproved'), null)) : null;
  scan([r.designation, biography, ...['introduction', 'vision', 'mission', 'philosophy'].map((f) => r.approved?.[f])], missing);
  const publish = missing.length === 0;
  return {
    publish, missing, notes,
    profile: publish ? { name: r.name, designation: r.designation, company: r.company, introduction: r.approved.introduction, vision: r.approved.vision, mission: r.approved.mission, philosophy: r.approved.philosophy, biography, closing: 'OPRUN — RUN THE WORLD.', portrait, video } : null
  };
}

// Public profiles grouped by department, in registry order. No maximum number of identities.
export function publicWorkforce(records) {
  const published = (records || []).map(evaluateWorkforce).filter((x) => x.publish).map((x) => x.profile);
  const departments = [];
  for (const p of published) { let d = departments.find((x) => x.name === p.department); if (!d) departments.push(d = { name: p.department, slug: p.department.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), profiles: [] }); d.profiles.push(p); }
  return { profiles: published, departments };
}

export function missingPublicationItems({ founder, workforce }) {
  const f = evaluateFounder(founder);
  return {
    founder: { publish: f.publish, missing: f.missing, notes: f.notes },
    workforce: (workforce || []).map((r) => { const e = evaluateWorkforce(r); return { id: r.id, classification: r.classification, publish: e.publish, missing: e.missing, notes: e.notes }; })
  };
}

// Shared screen for other public content (WEB-03 showroom): returns the problems found, empty when clean.
export function screenPublicText(strings) { const issues = []; scan(strings, issues); return issues; }

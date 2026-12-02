// WEB-04: writes docs/programme/OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md from the exact source data, so the
// wording the owner approves is the wording that would be published. Every approval is a separate line item.
//   node scripts/web04-approval-register.mjs [--check]
import fs from 'node:fs';
import { FOUNDER, PUBLIC_WORKFORCE } from './site/content.mjs';
import { SHOWROOM_FEATURES, SHOWROOM_SETTINGS, CATEGORIES, ENGINEERING, RELEASE } from './site/showroom.mjs';
import { WORKFORCE_GATES, FOUNDER_GATES } from './site/workforce.mjs';

const OUT = 'docs/programme/OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md';
const q = (t) => (t ? t.split('\n').map((l) => `> ${l}`).join('\n') : '> (none)');
const box = '**Decision:** ☐ Approve as written ☐ Approve with changes ☐ Reject  ·  **Date:** ______  ·  **Notes:** ______';
const cat = Object.fromEntries(CATEGORIES);
let n = 0; const id = (p) => `${p}-${String(++n).padStart(3, '0')}`;
const L = [];
L.push('# Oprun public content: owner approval register', '');
L.push('Generated from the source data by `node scripts/web04-approval-register.mjs`; `--check` fails if this file is out of date. The wording below is exactly what would be published.', '');
L.push('**How approvals work.** Each item is a separate owner decision. Approving one item approves nothing else. Central engineering acceptance is not owner publication approval. Nothing is published until its own item and its public-visibility item are both approved, the decision is recorded in the source data with a date, and the site is rebuilt and released through the normal release process.', '');
L.push('| Status key | Meaning |', '|---|---|', '| APPROVED | Owner approval recorded in the source data, with its date |', '| PENDING | Awaiting the owner |', '| DRAFT | Proposed wording awaiting the owner |', '| NOT STARTED | Needs owner-supplied facts or media first |', '');

// ---------- Founder
L.push('## 1. Founder', '');
const fa = FOUNDER.approvals;
L.push('| Item | Value | Status |', '|---|---|---|');
L.push(`| Full name | ${FOUNDER.name} | ${fa.identityApproved.approved ? `APPROVED ${fa.identityApproved.date}` : 'PENDING'} |`);
L.push(`| Designation | ${FOUNDER.designation}, ${FOUNDER.company} | ${fa.designationApproved.approved ? `APPROVED ${fa.designationApproved.date}` : 'PENDING'} |`);
L.push(`| Brand slogan | ${FOUNDER.slogan} | Recorded |`, '');
for (const [k, label] of [['introduction', 'Founder introduction'], ['vision', 'Vision'], ['mission', 'Mission'], ['philosophy', 'Brand philosophy (RUN THE WORLD.)']]) {
  L.push(`### ${id('F')} · ${label} · ${FOUNDER.approved[k] ? 'APPROVED' : 'DRAFT'}`, '', q(FOUNDER.approved[k] || FOUNDER.drafts[k]), '', box, '');
}
L.push(`### ${id('F')} · Biography · NOT STARTED`, '', 'No biography has been drafted, because it must be built only from facts the owner supplies. To prepare one, the owner provides, in their own words, whatever they want public:', '', '- background relevant to Oprun (for example, why Oprun was started);', '- any roles, experience, qualifications or achievements to mention, each confirmed as accurate and publishable;', '- location to state publicly, if any.', '', 'Nothing about qualifications, history or achievements is inferred or invented. Approval gate: `biographyApproved` (separate from the other founder wording).', '', box, '');
L.push(`### ${id('F')} · Founder portrait · NOT STARTED`, '', '- Source: the original photograph supplied by the owner. No generated or substitute person.', '- Deliverable: a professionally prepared version that keeps a recognisable likeness, with sensitive metadata (for example GPS) removed, a 4:5 crop for the profile, and responsive sizes as local `/saas/` images.', '- Alt text (proposed): "Faizan Sabir, Founder & CEO of Oprun."', '- Rights: the owner confirms they hold the rights to publish the photograph and any edited version.', '- Approval gate: `portraitApproved`.', '', box, '');
L.push(`### ${id('F')} · Founder introduction video (optional) · NOT STARTED`, '', '- Recorded by or with the owner; no synthetic likeness or voice of the owner.', '- Needs: usage rights, a local video file, `.vtt` captions and a full transcript. No autoplay; native controls.', '- Placement: below the Vision, Mission and RUN THE WORLD. panels.', '- Approval gate: `videoApproved` (and media rights).', '', box, '');
L.push(`### ${id('F')} · Founder section public visibility · PENDING`, '', `Publishes the Founder section on the home page once ${FOUNDER_GATES.filter((g) => g !== 'publicVisibilityApproved').join(', ')} are approved. Gate: \`publicVisibilityApproved\`.`, '', box, '');

// ---------- AI workforce
L.push('## 2. AI workforce', '');
L.push('The 13 standard platform reporting jobs are deterministic background jobs and are never presented as AI identities; no approval is requested for them.', '');
L.push('The 13 candidates below come from the GROK-05B reconciliation. They are unapproved, not operating, and have no verified capabilities. Each needs its own separate decisions:', '');
L.push(`- identity and public name (\`identityApproved\`);`, '- department, designation, role and responsibilities (`contentApproved`);', '- introduction and identity story (`contentApproved`);', '- verified capabilities, each with private engineering evidence (capability verification);', '- operational limitations and human approval boundaries (`contentApproved`);', '- an original AI portrait, its usage rights and the AI disclosure label "AI identity · illustrated portrait" (`portraitRightsApproved`);', '- optionally an introduction video with rights, captions and a transcript;', '- public visibility (`publicVisibilityApproved`).', '');
L.push(`Required gates per identity: ${WORKFORCE_GATES.map((g) => `\`${g}\``).join(', ')}. Classification must be one of verified AI (active, with evidence), provider-dependent, configured but inactive, or proposed. Public text may not claim 24-hour service, autonomous execution, regulatory authorisation or professional qualifications.`, '');
L.push('| ID | Proposed name | Area from GROK-05B | Classification | Status |', '|---|---|---|---|---|');
for (const r of PUBLIC_WORKFORCE.filter((x) => /GROK-05B/.test(x.source || ''))) L.push(`| ${id('W')} | ${r.candidateName} | ${r.candidateArea} | proposed | Identity PENDING · capability verification PENDING · portrait NOT STARTED · visibility PENDING |`);
L.push('', 'The private owner review groups the candidates into Front office, Communications, Growth and media, Operations and People. That grouping, and the designation pattern "<area> (proposed)", are review placeholders requiring their own decision.', '', box, '');

// ---------- Showroom
L.push('## 3. Interactive showroom', '');
L.push(`Status: content PENDING, public visibility PENDING. Default preview time ${SHOWROOM_SETTINGS.previewSeconds} seconds (choices ${SHOWROOM_SETTINGS.previewChoices.join(', ')}). Engineering labels: "${ENGINEERING.built}" or "${ENGINEERING.partial}". Release label on every feature: "${RELEASE}".`, '');
L.push('Section heading and introduction:', '', q('See Oprun at work\nShort previews of every feature, and a full step-by-step demonstration of each. All examples are made up: nothing is sent, saved or charged.'), '', box, '');
for (const f of SHOWROOM_FEATURES) {
  L.push(`### ${id('S')} · ${f.title} (${cat[f.category]})`, '');
  L.push('| Field | Wording |', '|---|---|');
  const row = (k, v) => L.push(`| ${k} | ${String(v).replace(/\|/g, '/')} |`);
  row('Preview line', f.summary); row('Description', f.description); row('What is built', f.capability);
  row('Synthetic workflow', f.workflow.map((s, i) => `${i + 1}. ${s.actor}: ${s.text}${s.approval ? ' (waits for your approval)' : ''}`).join('<br>'));
  row('Engineering', ENGINEERING[f.engineering]); row('Setup', f.setup.length ? f.setup.join('<br>') : 'Nothing extra to set up.');
  row('Outside services', f.provider || 'No outside service needed.'); row('Release', RELEASE);
  row('Limitations', f.limitations.length ? f.limitations.join('<br>') : '(none)'); row('Feature page link', `${f.link[1]} (${f.link[0]})`);
  row('Video', f.video ? 'Provided' : 'None. Labelled synthetic interactive demonstration used.');
  L.push('', box, '');
}
L.push(`### ${id('S')} · Dedicated showroom page proposal · PENDING`, '', '- Proposed address: `/showroom`. Not registered; the sitemap is unchanged until approval.', '- Layout (shown in the private owner review): slogan "Run the world.", heading "See every part of Oprun at work", the introduction, the full showroom, and a closing line "Ready to try it with your own business? Start your free trial, and nothing leaves your business until you approve it."', '- Implementing it needs a route in `src/public-site.js`, a sitemap entry and the normal release process after approval.', '', box, '');
L.push(`### ${id('S')} · Showroom public visibility · PENDING`, '', 'Publishes the showroom on the home page (and on `/showroom` if that page is approved). Gates: `contentApproved` and `publicVisibilityApproved`.', '', box, '');

// ---------- Media and disclosure
L.push('## 4. Media rights and disclosure (applies to every item)', '');
L.push('- Every image and video is stored locally under `/saas/` and needs recorded usage rights before publication.', '- Every video needs `.vtt` captions and a transcript, has native controls and never autoplays with sound.', '- AI portraits are original, never depict a real person, and always carry the "AI identity · illustrated portrait" disclosure.', '- The founder portrait is derived only from the owner-supplied photograph.', '- Synthetic demonstrations are always labelled as made-up examples, never as customer data or recorded activity.', '- No paid media generation is assumed; any future paid generation needs separate spending approval.', '', box, '');

// ---------- Observations
L.push('## 5. Observations for the owner (no change made)', '');
L.push('- The current home page proof line reads "Built for Australian service businesses", and several existing pages describe service businesses. The revised Founder vision describes a multi-industry, international adaptive platform. The owner may wish to approve broader public site wording separately; WEB-04 did not change approved site copy.', '- Production release qualification of each capability, including provider qualification, remains a separate release decision; the showroom states "Not yet release-qualified" until then.', '');
L.push('## 6. Summary of separate approvals', '');
L.push('| Area | Items | Approved | Pending, draft or not started |', '|---|---|---|---|');
L.push(`| Founder | identity, designation, introduction, vision, mission, philosophy, biography, portrait, video, visibility | identity, designation | ${['introduction', 'vision', 'mission', 'philosophy'].filter((k) => !FOUNDER.approved[k]).length} wording drafts, biography, portrait, video, visibility |`);
L.push(`| AI workforce | 13 candidates × (identity, content, capability verification, portrait rights, visibility), grouping | none | all |`);
L.push(`| Showroom | introduction, ${SHOWROOM_FEATURES.length} features, dedicated page, visibility | none | all |`);
L.push(`| Media and disclosure | rules above | none | all |`, '');
const md = L.join('\n') + '\n';
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (cur !== md) { console.error('Approval register is out of date: run node scripts/web04-approval-register.mjs'); process.exit(1); }
  console.log('Approval register up to date.');
} else { fs.writeFileSync(OUT, md); console.log(`Wrote ${OUT} (${SHOWROOM_FEATURES.length} showroom features, ${n} numbered items).`); }

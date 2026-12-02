// WEB-02: Founder and AI workforce publication gates, allowlists and markup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { evaluateWorkforce, evaluateFounder, publicWorkforce, missingPublicationItems, CLASSIFICATIONS } from './site/workforce.mjs';
import { FOUNDER, PUBLIC_WORKFORCE } from './site/content.mjs';
import { founderMarkup, workforceMarkup } from './site/templates.mjs';
import { DEFAULT_AGENTS } from '../src/agents/defaults.js';

const OK = { approved: true, date: '2026-12-02', by: 'test' };
const portrait = { src: '/saas/media/ai/sample.webp', alt: 'Illustrated portrait', width: 800, height: 600, original: true, aiDisclosed: true };
const ai = (over = {}) => ({
  id: 'sample', classification: 'verified_ai', name: 'Sample', department: 'Front office', role: 'Enquiry assistant',
  biography: 'A short biography.', introduction: 'A short introduction.', humanApproval: 'Replies wait for your approval.',
  responsibilities: ['Reads new enquiries'], capabilities: [{ text: 'Drafts a reply', evidence: 'test evidence' }],
  approvals: { identityApproved: true, contentApproved: true, portraitRightsApproved: true, publicVisibilityApproved: true },
  operational: { active: true }, portrait: { ...portrait }, ...over
});
const founder = (over = {}) => ({
  ...FOUNDER,
  approvals: { ...FOUNDER.approvals, portraitApproved: OK, contentApproved: OK, publicVisibilityApproved: OK },
  portrait: { src: '/saas/media/founder/portrait.webp', alt: 'Faizan Sabir', width: 800, height: 1000, genuine: true },
  approved: { introduction: 'Intro.', vision: 'Vision.', mission: 'Mission.', philosophy: 'Philosophy.', biography: null },
  ...over
});

test('the owner-approved founder identity and designation are recorded; other approvals stay pending', () => {
  assert.equal(FOUNDER.name, 'Faizan Sabir');
  assert.equal(FOUNDER.designation, 'Founder & CEO');
  assert.equal(FOUNDER.company, 'Oprun');
  for (const k of ['identityApproved', 'designationApproved']) assert.deepEqual([FOUNDER.approvals[k].approved, FOUNDER.approvals[k].date], [true, '2026-12-02']);
  for (const k of ['portraitApproved', 'contentApproved', 'biographyApproved', 'videoApproved', 'publicVisibilityApproved']) assert.equal(FOUNDER.approvals[k].approved, false, k);
});

test('the founder stays unpublished today and drafts are never published', () => {
  const r = evaluateFounder(FOUNDER);
  assert.equal(r.publish, false);
  assert.ok(r.missing.includes('owner approval: portraitApproved') && r.missing.includes('original founder portrait: missing') && r.missing.includes('approved introduction'));
  assert.ok(!r.missing.some((m) => /designation/.test(m)), 'designation is approved');
  assert.equal(evaluateFounder({ ...founder(), approved: { introduction: null } }).publish, false, 'drafts alone never publish');
});

test('the founder publishes only when every separate gate passes', () => {
  assert.equal(evaluateFounder(founder()).publish, true);
  for (const g of ['portraitApproved', 'contentApproved', 'publicVisibilityApproved', 'designationApproved', 'identityApproved'])
    assert.equal(evaluateFounder(founder({ approvals: { ...founder().approvals, [g]: { approved: false } } })).publish, false, g);
  assert.equal(evaluateFounder(founder({ portrait: { ...founder().portrait, genuine: false } })).publish, false, 'portrait must come from the owner photograph');
  assert.equal(evaluateFounder(founder({ name: 'Someone Else' })).publish, false);
  // biography and video are optional, separately approved and held back without approval
  const held = evaluateFounder(founder({ approved: { ...founder().approved, biography: 'Bio.' }, video: { src: '/saas/media/f.mp4', captions: '/saas/media/f.vtt', transcript: 'T', rightsApproved: true } }));
  assert.equal(held.publish, true); assert.equal(held.profile.biography, null); assert.equal(held.profile.video, null);
  assert.equal(held.notes.length, 2);
});

test('the 13 standard platform jobs are background jobs and never AI identities', () => {
  const jobs = PUBLIC_WORKFORCE.filter((r) => r.classification === 'background_job');
  assert.equal(jobs.length, DEFAULT_AGENTS.length);
  assert.equal(CLASSIFICATIONS.background_job.publishable, false);
  const fullyApproved = evaluateWorkforce(ai({ classification: 'background_job' }));
  assert.equal(fullyApproved.publish, false);
  assert.ok(fullyApproved.missing.includes('background jobs are not presented as AI identities'));
});

test('no AI identity is published from the current registry, and the missing items are reported', () => {
  assert.equal(publicWorkforce(PUBLIC_WORKFORCE).profiles.length, 0);
  const report = missingPublicationItems({ founder: FOUNDER, workforce: PUBLIC_WORKFORCE });
  // WEB-03: the WEB-02 product-guide candidate is reconciled into the GROK-05B candidate Adrian Cole (Product guidance).
  const guide = report.workforce.find((x) => x.id === 'adrian-cole');
  for (const m of ['name', 'original portrait: missing', 'owner approval: identityApproved', 'biography']) assert.ok(guide.missing.includes(m), m);
});

test('the 13 GROK-05B candidates are recorded as unapproved, unpublished candidates with no capability evidence', () => {
  const names = ['Adrian Cole', 'Mira Ellison', 'Nia Okonkwo', 'Rowan Peck', 'Leila Nasir', 'Jules Hart', 'Soren Vale', 'Priya Raman', 'Ellis Ward', 'Hamish Crowe', 'Quinn Adler', 'Vera Lin', 'Tomas Reed'];
  const c = PUBLIC_WORKFORCE.filter((r) => /GROK-05B/.test(r.source || ''));
  assert.deepEqual(c.map((r) => r.candidateName), names);
  for (const r of c) {
    assert.equal(r.classification, 'proposed'); assert.equal(r.name, undefined, 'candidate names are not approved public names');
    assert.equal(r.capabilities, undefined); assert.deepEqual(r.approvals, {});
    assert.equal(r.reconciliation.identityApproval, 'pending'); assert.equal(r.reconciliation.capabilityVerification, 'pending');
    assert.equal(evaluateWorkforce(r).publish, false);
  }
  assert.equal(PUBLIC_WORKFORCE.filter((r) => r.classification === 'background_job').length, 13);
});

test('every missing or incomplete field holds a profile back', () => {
  assert.equal(evaluateWorkforce(ai()).publish, true);
  for (const f of ['name', 'department', 'role', 'biography', 'introduction', 'humanApproval']) assert.equal(evaluateWorkforce(ai({ [f]: '  ' })).publish, false, f);
  assert.equal(evaluateWorkforce(ai({ responsibilities: [] })).publish, false);
  assert.equal(evaluateWorkforce(ai({ capabilities: [] })).publish, false);
  assert.equal(evaluateWorkforce(ai({ capabilities: [{ text: 'Drafts a reply' }] })).publish, false, 'verified capability needs evidence');
  assert.equal(evaluateWorkforce(ai({ portrait: null })).publish, false);
  assert.equal(evaluateWorkforce(ai({ portrait: { ...portrait, alt: '' } })).publish, false);
  assert.equal(evaluateWorkforce(ai({ portrait: { ...portrait, original: false } })).publish, false);
  assert.equal(evaluateWorkforce(ai({ portrait: { ...portrait, aiDisclosed: false } })).publish, false);
  assert.equal(evaluateWorkforce(ai({ portrait: { ...portrait, src: 'https://example.com/x.png' } })).publish, false);
  assert.equal(evaluateWorkforce(ai({ portrait: { ...portrait, src: '/saas/../secret.png' } })).publish, false);
  assert.equal(evaluateWorkforce(ai({ operational: { active: false } })).publish, false, 'verified AI must be active');
  assert.equal(evaluateWorkforce(ai({ classification: 'provider_dependent' })).publish, false, 'provider name required');
  assert.equal(evaluateWorkforce(ai({ classification: 'nonsense' })).publish, false);
  assert.equal(evaluateWorkforce(ai({ id: 'Bad Id' })).publish, false);
  for (const g of ['identityApproved', 'contentApproved', 'portraitRightsApproved', 'publicVisibilityApproved'])
    assert.equal(evaluateWorkforce(ai({ approvals: { ...ai().approvals, [g]: false } })).publish, false, g);
});

test('unverified claims and private details are refused', () => {
  for (const t of ['Works 24/7 for you', 'Available 24 hours a day', 'Acts autonomously', 'Sends without your approval', 'Licensed by ASIC', 'A qualified accountant'])
    assert.equal(evaluateWorkforce(ai({ biography: t })).publish, false, t);
  for (const t of ['Email ops@oprun.example.com', 'Call 0412 345 678', 'Uses workspace_id 42', 'api_key: abc'])
    assert.equal(evaluateWorkforce(ai({ introduction: t })).publish, false, t);
  assert.equal(evaluateFounder(founder({ approved: { ...founder().approved, mission: 'Available 24/7' } })).publish, false);
});

test('only allowlisted fields reach the public profile', () => {
  const r = evaluateWorkforce(ai({ internalNotes: 'private', subscriberId: 7, cost: 12, model: 'x', capabilities: [{ text: 'Drafts a reply', evidence: 'secret evidence' }] }));
  const keys = Object.keys(r.profile).sort();
  assert.deepEqual(keys, ['biography', 'capabilities', 'capabilitiesVerified', 'classification', 'department', 'humanApproval', 'id', 'introduction', 'name', 'portrait', 'provider', 'responsibilities', 'role', 'status', 'statusNote', 'video'].sort());
  assert.ok(!JSON.stringify(r.profile).includes('secret evidence'));
  assert.deepEqual(Object.keys(r.profile.portrait).sort(), ['alt', 'height', 'src', 'width']);
});

test('classifications are labelled and proposed abilities are never shown as available', () => {
  const p = evaluateWorkforce(ai({ classification: 'proposed', operational: { active: false }, capabilities: [{ text: 'Plans routes' }] }));
  assert.equal(p.publish, true); assert.equal(p.profile.status, 'Proposed'); assert.equal(p.profile.capabilitiesVerified, false);
  const html = workforceMarkup(publicWorkforce([ai({ classification: 'proposed', capabilities: [{ text: 'Plans routes' }] })]));
  assert.match(html, /Planned abilities \(not available yet\)/); assert.doesNotMatch(html, /What it can do today/);
  const prov = evaluateWorkforce(ai({ classification: 'provider_dependent', provider: { name: 'Calling service' } }));
  assert.equal(prov.profile.status, 'Needs a connected service'); assert.equal(prov.profile.provider, 'Calling service');
  assert.equal(evaluateWorkforce(ai({ classification: 'configured_inactive' })).profile.status, 'Not switched on');
});

test('no maximum number of identities; departments group in order', () => {
  const many = Array.from({ length: 60 }, (_, i) => ai({ id: `ai-${i}`, name: `Name ${i}`, department: ['Front office', 'Finance', 'People'][i % 3] }));
  const wf = publicWorkforce(many);
  assert.equal(wf.profiles.length, 60);
  assert.deepEqual(wf.departments.map((d) => [d.name, d.slug, d.profiles.length]), [['Front office', 'front-office', 20], ['Finance', 'finance', 20], ['People', 'people', 20]]);
  const html = workforceMarkup(wf);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.equal((html.match(/<article class="sp-ai-profile"/g) || []).length, 60);
});

test('videos need rights, captions and a transcript, and render with controls and a transcript', () => {
  const v = { src: '/saas/media/ai/s.mp4', captions: '/saas/media/ai/s.vtt', transcript: 'Hello.\n\nSecond paragraph.', rightsApproved: true };
  for (const bad of [{ rightsApproved: false }, { captions: null }, { captions: '/saas/media/ai/s.srt' }, { transcript: '' }, { src: 'https://cdn.example/s.mp4' }]) {
    const r = evaluateWorkforce(ai({ video: { ...v, ...bad } }));
    assert.equal(r.publish, true); assert.equal(r.profile.video, null); assert.equal(r.notes.length, 1);
  }
  const html = workforceMarkup(publicWorkforce([ai({ video: v })]));
  assert.match(html, /<video [^>]*controls[^>]*>/); assert.doesNotMatch(html, /autoplay/);
  assert.match(html, /<track kind="captions" src="\/saas\/media\/ai\/s\.vtt"/);
  assert.match(html, /<details class="sp-transcript">/); assert.match(html, /<p>Second paragraph\.<\/p>/);
});

test('public text is escaped in markup', () => {
  const html = workforceMarkup(publicWorkforce([ai({ name: '<img src=x onerror=alert(1)>', biography: '"><script>alert(1)</script>' })]));
  assert.doesNotMatch(html, /<script>|<img src=x/);
  const f = founderMarkup(evaluateFounder(founder({ approved: { ...founder().approved, introduction: '<b>x</b>' } })).profile);
  assert.match(f, /&lt;b&gt;x&lt;\/b&gt;/); assert.match(f, /Founder &amp; CEO, Oprun/);
});

test('the built public pages contain no founder or AI workforce section while approvals are missing', () => {
  for (const f of fs.readdirSync('saas/site').filter((x) => x.endsWith('.html'))) {
    const html = fs.readFileSync(`saas/site/${f}`, 'utf8');
    assert.doesNotMatch(html, /id="founder"|id="ai-workforce"|sp-ai-profile|workforce\.js/, f);
    assert.doesNotMatch(html, /Founder &amp; CEO|Faizan Sabir/, f);
  }
});

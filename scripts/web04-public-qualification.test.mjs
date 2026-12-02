// WEB-04: owner-review content, approval register and bounded public-site corrections.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { FOUNDER, PUBLIC_WORKFORCE } from './site/content.mjs';
import { evaluateFounder, evaluateWorkforce, screenPublicText } from './site/workforce.mjs';
import { showroomModel } from './site/showroom.mjs';
import { workforceMarkup } from './site/templates.mjs';

test('founder identity stays approved; the revised drafts describe the broader platform and stay unpublished', () => {
  assert.deepEqual([FOUNDER.name, FOUNDER.designation, FOUNDER.company], ['Faizan Sabir', 'Founder & CEO', 'Oprun']);
  assert.equal(FOUNDER.approvals.designationApproved.date, '2026-12-02');
  for (const k of ['portraitApproved', 'contentApproved', 'biographyApproved', 'videoApproved', 'publicVisibilityApproved']) assert.equal(FOUNDER.approvals[k].approved, false, k);
  const d = FOUNDER.drafts;
  assert.match(d.vision, /any industry/); assert.match(d.vision, /many countries/); assert.match(d.vision, /services, products or both/);
  assert.match(d.mission, /decides how much its AI may prepare or do/); assert.match(d.mission, /waits for a person to approve/);
  assert.doesNotMatch(d.vision, /service businesses/);
  assert.deepEqual(screenPublicText(Object.values(d)), []);
  assert.equal(d.biography, null, 'no invented biography');
  assert.equal(FOUNDER.portrait, null, 'no substitute portrait');
  assert.equal(evaluateFounder(FOUNDER).publish, false);
});

test('all 13 GROK-05B candidates stay unapproved and unpublished', () => {
  const c = PUBLIC_WORKFORCE.filter((r) => /GROK-05B/.test(r.source || ''));
  assert.equal(c.length, 13);
  for (const r of c) { assert.equal(evaluateWorkforce(r).publish, false); assert.deepEqual(r.approvals, {}); }
});

test('profiles support a designation and operational limitations, published only when well formed', () => {
  const base = { id: 'x', classification: 'proposed', name: 'X', department: 'D', role: 'R', biography: 'B', introduction: 'I', humanApproval: 'H', responsibilities: ['r'], capabilities: [{ text: 'c' }],
    approvals: { identityApproved: true, contentApproved: true, portraitRightsApproved: true, publicVisibilityApproved: true }, portrait: { src: '/saas/a.webp', alt: 'a', width: 1, height: 1, original: true, aiDisclosed: true } };
  const r = evaluateWorkforce({ ...base, designation: 'Front-office specialist', limitations: ['Does not send messages'] });
  assert.equal(r.profile.designation, 'Front-office specialist'); assert.deepEqual(r.profile.limitations, ['Does not send messages']);
  assert.equal(evaluateWorkforce({ ...base, designation: ' ' }).publish, false);
  assert.equal(evaluateWorkforce({ ...base, limitations: [] }).publish, false);
  assert.equal(evaluateWorkforce({ ...base, limitations: ['Works 24/7'] }).publish, false);
  const html = workforceMarkup({ profiles: [r.profile], departments: [{ name: 'D', slug: 'd', profiles: [r.profile] }] });
  assert.match(html, /Front-office specialist · D/); assert.match(html, /<h4>Limits<\/h4><ul><li>Does not send messages<\/li>/);
});

test('the showroom stays gated and keeps nine categories', () => {
  const m = showroomModel();
  assert.equal(m.publish, false); assert.equal(m.categories.length, 9); assert.equal(m.features.length, 29);
});

test('the owner approval register is generated from the source data and up to date', () => {
  execFileSync(process.execPath, ['scripts/web04-approval-register.mjs', '--check'], { stdio: 'pipe' });
  const reg = fs.readFileSync('docs/programme/OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md', 'utf8');
  for (const s of ['APPROVED 2026-12-02', 'Founder & CEO, Oprun', 'Adrian Cole', 'Tomas Reed', 'Dedicated showroom page proposal', 'Central engineering acceptance is not owner publication approval']) assert.ok(reg.includes(s), s);
});

test('Light appearance uses a deeper gold on the public site only, meeting 4.5:1 for small text', () => {
  const css = fs.readFileSync('saas/ds/cinematic.css', 'utf8');
  assert.match(css, /html\[data-theme="light"\] body\.sp-site\{--sp-gold:#8A5E12\}/);
  assert.doesNotMatch(fs.readFileSync('saas/ds/tokens.css', 'utf8'), /#8A5E12/i, 'shared tokens unchanged');
});

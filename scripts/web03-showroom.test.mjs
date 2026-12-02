// WEB-03: showroom inventory, truthful labels, publication gates, isolation and markup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SHOWROOM_FEATURES, SHOWROOM_SETTINGS, CATEGORIES, RELEASE, ENGINEERING, evaluateFeature, showroomModel } from './site/showroom.mjs';
import { showroomMarkup } from './site/templates.mjs';

const OK = { approved: true, date: '2026-12-03', by: 'test' };
const approvedModel = () => showroomModel(SHOWROOM_FEATURES, { ...SHOWROOM_SETTINGS, approvals: { contentApproved: OK, publicVisibilityApproved: OK } });
const REQUIRED = ['onboarding', 'business-interview', 'workspaces', 'assistant', 'customers', 'enquiries', 'quotations', 'bookings', 'jobs', 'workforce', 'inventory', 'fulfilment', 'finance', 'communications', 'receptionist', 'approvals', 'growth', 'media-studio', 'reporting', 'connections', 'mobile'];

test('the inventory covers every requested subscriber capability and every entry is valid', () => {
  const ids = SHOWROOM_FEATURES.map((f) => f.id);
  for (const id of REQUIRED) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const f of SHOWROOM_FEATURES) assert.deepEqual(evaluateFeature(f).missing, [], f.id);
  assert.equal(approvedModel().features.length, SHOWROOM_FEATURES.length, 'no artificial demonstration limit');
});

test('every internal source reference points at a file in this tree', () => {
  for (const f of SHOWROOM_FEATURES) for (const part of f.source.split(',')) {
    const file = part.trim().split(/\s+/)[0];
    if (/^(src|saas)\//.test(file)) assert.ok(fs.existsSync(file), `${f.id}: ${file}`);
  }
});

test('labels are truthful: four separate dimensions, release never claimed, partial and provider needs shown', () => {
  const m = approvedModel();
  for (const f of m.features) {
    assert.equal(f.status.release, RELEASE);
    assert.ok(f.status.engineering && f.status.setup.length && f.status.provider);
  }
  assert.equal(m.features.find((f) => f.id === 'fulfilment').status.engineering, ENGINEERING.partial); // WEB-04 wording: 'Engineering partly complete; not yet release-qualified'
  for (const id of ['finance', 'receptionist', 'communications', 'growth', 'connections', 'enquiries']) assert.notEqual(m.features.find((f) => f.id === id).status.provider, 'No outside service needed.', id);
  assert.match(m.features.find((f) => f.id === 'receptionist').limitations.join(' '), /add-on/i);
  const all = JSON.stringify(m.features);
  assert.doesNotMatch(all, /production[- ]ready|fully qualified|guaranteed|24\/7|autonomous/i);
});

test('the Operator Console and internal details are never part of the showroom', () => {
  const html = showroomMarkup(approvedModel());
  assert.doesNotMatch(html, /operator|\/office\/|\/api\/|console|workspace_id|tenant/i);
  for (const f of SHOWROOM_FEATURES) assert.ok(!html.includes(f.source), `source of ${f.id} not published`);
  assert.deepEqual(Object.keys(approvedModel().features[0]).sort(), ['capability', 'category', 'description', 'id', 'limitations', 'link', 'status', 'summary', 'title', 'video', 'workflow'].sort());
});

test('feature-page links point at existing public pages and anchors', () => {
  const pages = { '/start': null, '/for': 'for.html', '/features': 'features.html', '/receptionist': 'receptionist.html', '/integrations': 'integrations.html', '/install': 'install.html' };
  for (const f of SHOWROOM_FEATURES) {
    const [pathPart, hash] = f.link[0].split('#');
    assert.ok(pathPart in pages, `${f.id}: ${f.link[0]}`);
    if (hash) assert.match(fs.readFileSync(`saas/site/${pages[pathPart]}`, 'utf8'), new RegExp(`id="${hash}"`), f.link[0]);
  }
});

test('the showroom stays unpublished until the owner approves content and public visibility, separately', () => {
  const m = showroomModel();
  assert.equal(m.publish, false);
  assert.deepEqual(m.gates, ['owner approval: contentApproved', 'owner approval: publicVisibilityApproved']);
  assert.equal(showroomModel(SHOWROOM_FEATURES, { ...SHOWROOM_SETTINGS, approvals: { contentApproved: OK, publicVisibilityApproved: { approved: false } } }).publish, false);
  assert.equal(showroomModel(SHOWROOM_FEATURES, { ...SHOWROOM_SETTINGS, approvals: { contentApproved: { approved: false }, publicVisibilityApproved: OK } }).publish, false);
  assert.equal(approvedModel().publish, true);
  for (const f of fs.readdirSync('saas/site').filter((x) => x.endsWith('.html'))) assert.doesNotMatch(fs.readFileSync(`saas/site/${f}`, 'utf8'), /data-showroom|showroom\.js|sp-show-/, f);
});

test('the default preview time is 10 seconds and visitors can choose another', () => {
  assert.equal(SHOWROOM_SETTINGS.previewSeconds, 10);
  const html = showroomMarkup(approvedModel());
  assert.match(html, /data-seconds="10"/);
  assert.match(html, /<option value="10" selected>10 seconds<\/option>/);
  for (const c of [5, 15, 20]) assert.match(html, new RegExp(`<option value="${c}">`));
});

test('incomplete or unsafe entries are refused', () => {
  const base = SHOWROOM_FEATURES[0];
  const bad = [
    { ...base, title: '' }, { ...base, category: 'operator' }, { ...base, engineering: 'qualified' }, { ...base, workflow: [] },
    { ...base, workflow: [{ actor: 'Operator', text: 'x' }, { actor: 'You', text: 'y' }] }, { ...base, link: ['https://evil.example', 'x'] },
    { ...base, link: ['//evil.example', 'x'] }, { ...base, summary: 'Works 24/7 for you' }, { ...base, description: 'Acts autonomously' },
    { ...base, limitations: ['Call 0412 345 678'] }, { ...base, video: { src: '/saas/x.mp4', rightsApproved: true } }, { ...base, source: '' }
  ];
  for (const f of bad) assert.equal(evaluateFeature(f).ok, false, JSON.stringify(f).slice(0, 80));
  const m = showroomModel([...SHOWROOM_FEATURES, { ...base, id: 'broken', title: '' }], { ...SHOWROOM_SETTINGS, approvals: { contentApproved: OK, publicVisibilityApproved: OK } });
  assert.deepEqual(m.problems.map((p) => p.id), ['broken']);
  assert.equal(m.features.length, SHOWROOM_FEATURES.length);
});

test('demonstrations are synthetic, labelled and isolated', () => {
  const html = showroomMarkup(approvedModel());
  const n = SHOWROOM_FEATURES.length;
  assert.equal((html.match(/data-show-demo="/g) || []).length, n);
  assert.equal((html.match(/Synthetic demonstration · made-up example, not real customer data or recorded activity/g) || []).length, n);
  assert.equal((html.match(/<span class="sp-show-tag">Synthetic preview<\/span>/g) || []).length, n);
  assert.doesNotMatch(html, /<form|action=|autoplay|<iframe|<script|https?:\/\//i);
  const buttons = html.match(/<button[^>]*>/g); assert.ok(buttons.every((b) => /type="button"/.test(b)));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((x) => x[1]); assert.equal(new Set(ids).size, ids.length, 'unique element ids');
  assert.match(html, /<dialog class="sp-show-dialog"/);
  const js = fs.readFileSync('saas/ds/showroom.js', 'utf8');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|document\.cookie|\.play\(/);
});

test('every category has features and the markup offers keyboard-reachable controls', () => {
  const m = approvedModel();
  assert.deepEqual(m.categories.map(([k]) => k), CATEGORIES.map(([k]) => k));
  const html = showroomMarkup(m);
  for (const attr of ['data-show-prev', 'data-show-next', 'data-show-toggle', 'data-show-seconds', 'data-show-close', 'data-step-next', 'data-step-prev']) assert.match(html, new RegExp(attr));
  assert.match(html, /aria-roledescription="carousel"/); assert.match(html, /aria-live="polite" data-show-live/);
  assert.equal((html.match(/data-show-dot="/g) || []).length, m.features.length);
});

test('WEB-04: eight reconciled features are present and no engineering label can read as release-qualified', () => {
  const ids = SHOWROOM_FEATURES.map((f) => f.id);
  for (const id of ['data-import', 'recruitment', 'payments', 'meetings', 'automations', 'exports', 'search-visibility', 'website']) assert.ok(ids.includes(id), id);
  assert.equal(SHOWROOM_FEATURES.length, 29); assert.equal(CATEGORIES.length, 9);
  for (const v of Object.values(ENGINEERING)) assert.match(v, /not yet release-qualified/);
  assert.match(RELEASE, /^Not yet release-qualified/);
  assert.doesNotMatch(JSON.stringify(SHOWROOM_FEATURES), /Built and working/);
});

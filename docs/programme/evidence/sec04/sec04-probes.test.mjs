// SEC-04 independent probes (Claude-owned) for ENG-09 quotation/Finance atomicity and ENG-07 C05, beyond the ENG-07/ENG-09 tests.
// Synthetic data only, local test server and in-memory ledgers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';
import { createSyntheticCommunicationsFoundation } from '../../../../src/c05-communications-foundation.js';

const R = {}; const note = (k, v) => { R[k] = v; };
test.after(() => { if (process.env.SEC04_RESULTS) writeFileSync(process.env.SEC04_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
const pipeline = '/api/saas/pipeline', finance = '/api/saas/finance';

async function fixture(t, label) {
  const server = await startServer(); t.after(() => server.stop());
  const owner = await seedOwner(server, { email: `owner-${label}@sec04.example.test` });
  const db = new Database(server.dbPath); t.after(() => db.close());
  db.pragma('foreign_keys=ON');
  const call = (m, p, body, actor = owner) => server.call(m, p, { body, cookie: actor.cookie });
  await call('PUT', finance + '/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const enquiry = async (actor = owner) => { const c = (await call('POST', '/api/saas/customers', { name: 'Synthetic Buyer' }, actor)).json.id; return (await call('POST', pipeline + '/enquiries', { title: 'Synthetic enquiry', customer_id: c }, actor)).json.id; };
  return { server, owner, db, call, enquiry };
}

test('ENG-09: a failure after formalisation (enquiry transition) rolls back number, lines, audit and quote; numbering has no gap', async t => {
  const { owner, db, call, enquiry } = await fixture(t, 'atomic');
  const e = await enquiry();
  const count = sql => db.prepare(sql).pluck().get(owner.org);
  const before = { docs: count("SELECT count(*) FROM tenant_documents WHERE organisation_id=? AND kind='quote'"), lines: count('SELECT count(*) FROM fin_lines WHERE organisation_id=?'),
    audit: count("SELECT count(*) FROM audit_logs WHERE organisation_id=? AND action='finance.quote_formalised'"), seq: db.prepare("SELECT next FROM fin_sequences WHERE organisation_id=? AND series=(SELECT series FROM fin_sequences WHERE organisation_id=? LIMIT 1)").pluck().get(owner.org, owner.org) ?? null };
  db.exec("CREATE TRIGGER sec04_abort_enquiry_transition BEFORE UPDATE OF status ON tenant_documents WHEN OLD.kind='enquiry' AND NEW.status='quoted' BEGIN SELECT RAISE(ABORT,'synthetic enquiry transition failure'); END");
  const failed = await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 20, gst_applies: true });
  db.exec('DROP TRIGGER sec04_abort_enquiry_transition');
  const after = { docs: count("SELECT count(*) FROM tenant_documents WHERE organisation_id=? AND kind='quote'"), lines: count('SELECT count(*) FROM fin_lines WHERE organisation_id=?'),
    audit: count("SELECT count(*) FROM audit_logs WHERE organisation_id=? AND action='finance.quote_formalised'"), seqRows: count('SELECT count(*) FROM fin_sequences WHERE organisation_id=?'),
    enquiry: db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(e) };
  const ok = await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 20, gst_applies: true });
  const first = (await call('GET', `${finance}/documents/${ok.json.id}`)).json.document;
  const again = await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 30, gst_applies: true });
  const second = (await call('GET', `${finance}/documents/${again.json.id}`)).json.document;
  note('atomic', { before, failedStatus: failed.status, failedBodyLeaksInternal: /synthetic|SQLITE|trigger/i.test(failed.text), after, firstNumber: first.number, secondNumber: second.number, secondQuoteOnSameEnquiry: again.status, enquiryAfter: db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(e) });
  assert.equal(failed.status, 500); // body is Express's default page: stack in test mode, generic in production (leak-probe.mjs)
  assert.deepEqual([after.docs, after.lines, after.audit, after.seqRows, after.enquiry], [0, 0, 0, 0, 'open']);
  assert.equal(ok.status, 201); assert.ok(first.number); assert.equal(first.lines.length, 1); assert.equal(first.total_cents, 2200);
  assert.notEqual(second.number, first.number);
});

test('ENG-09: tenant and role isolation of quotation creation and Finance document access', async t => {
  const { server, owner, db, call, enquiry } = await fixture(t, 'isolation');
  const e = await enquiry();
  const quote = (await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 10, gst_applies: false })).json.id;
  const foreign = await seedOwner(server, { email: 'foreign@sec04.example.test' });
  const out = {};
  out.foreignQuote = (await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 99, gst_applies: false }, foreign)).status;
  out.foreignRead = (await call('GET', `${finance}/documents/${quote}`, undefined, foreign)).status;
  const role = db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?');
  for (const r of ['employee', 'viewer']) {
    try { role.run(r, owner.org, owner.uid); } catch { continue; }
    out[r] = { quote: (await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 5, gst_applies: false })).status, financeRead: (await call('GET', `${finance}/documents/${quote}`)).status };
  }
  role.run('owner', owner.org, owner.uid);
  out.quotesInOwnerOrg = db.prepare("SELECT count(*) FROM tenant_documents WHERE organisation_id=? AND kind='quote'").pluck().get(owner.org);
  out.quotesInForeignOrg = db.prepare("SELECT count(*) FROM tenant_documents WHERE organisation_id=? AND kind='quote'").pluck().get(foreign.org);
  note('isolation', out);
  assert.equal(out.foreignQuote, 404); assert.equal(out.foreignRead, 404);
  assert.equal(out.employee.quote, 403); assert.ok([403, 404].includes(out.employee.financeRead));
  assert.equal(out.quotesInOwnerOrg, 1); assert.equal(out.quotesInForeignOrg, 0);
});

test('ENG-09 browser: malformed and foreign document parameters open nothing and raise no page error (pinned Chromium)', async t => {
  const { server, owner, call, enquiry } = await fixture(t, 'browser');
  const e = await enquiry();
  const quote = (await call('POST', `${pipeline}/enquiries/${e}/quote`, { amount: 10, gst_applies: false })).json.id;
  const foreign = await seedOwner(server, { email: 'foreign-b@sec04.example.test' });
  const fc = (await call('POST', '/api/saas/customers', { name: 'Foreign Buyer' }, foreign)).json.id;
  const fe = (await call('POST', pipeline + '/enquiries', { title: 'Foreign enquiry', customer_id: fc }, foreign)).json.id;
  const foreignQuote = (await call('POST', `${pipeline}/enquiries/${fe}/quote`, { amount: 10, gst_applies: false }, foreign)).json.id;
  const browser = await chromium.launch({ executablePath: process.env.SEC04_CHROMIUM || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const out = {};
  for (const [label, param] of [['own', quote], ['foreign', foreignQuote], ['malformed', 'not-a-uuid'], ['script', encodeURIComponent('"><img src=x onerror=alert(1)>')]]) {
    const ctx = await ownerContext(browser, server, owner, { viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', x => errors.push(x.message)); let dialog = false; page.on('dialog', d => { dialog = true; d.dismiss(); });
    const requests = [], statuses = []; page.on('response', r => { if (new URL(r.url()).pathname.startsWith(finance + '/documents/')) statuses.push(r.status()); }); page.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith(finance + '/documents/')) requests.push(u.pathname.split('/').pop()); });
    await page.goto(server.base + '/saas/workspace.html#money/sales?document=' + param);
    await page.locator('#finsales-view').waitFor({ timeout: 15000 }); await page.waitForTimeout(1500);
    out[label] = { detailText: (await page.locator('#finsales-view .fx-detail').innerText().catch(() => '')).slice(0, 80), documentRequests: requests, documentStatuses: statuses, errors, dialog };
    await ctx.close();
  }
  note('browser', out);
  assert.match(out.own.detailText, /Synthetic enquiry/);
  assert.match(foreignQuote, /^[0-9a-f-]{36}$/); assert.doesNotMatch(out.foreign.detailText, /Foreign enquiry/); assert.deepEqual(out.foreign.documentRequests, [foreignQuote]);
  assert.deepEqual(out.malformed.documentRequests, []); assert.deepEqual(out.script.documentRequests, []);
  for (const v of Object.values(out)) { assert.deepEqual(v.errors, []); assert.equal(v.dialog, false); }
});

test('ENG-07 C05: role limits, global suppression, expiry after approval, revised draft, replay with another role, re-entrancy', async t => {
  const grants = { owner: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-owner', role: 'owner' }, owner2: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-owner-two', role: 'owner' },
    author: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-author', role: 'author' }, approver: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-approver', role: 'approver' },
    observer: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-observer', role: 'observer' }, other: { tenant: 'fixture-t', entity: 'fixture-e2', actor: 'fixture-owner', role: 'owner' },
    authorAsApprover: { tenant: 'fixture-t', entity: 'fixture-e', actor: 'fixture-author', role: 'approver' } };
  let c; let reentry = null;
  c = createSyntheticCommunicationsFoundation((ctx, action) => { if (ctx === 'reenter') { try { c.history('owner', 'draft', 'fixture-d1'); } catch (e) { reentry = e.message; } return grants.approver; } return grants[ctx]; });
  t.after(() => c.close());
  const scope = { contact: 'fixture-contact', channel: 'sms', sender: 'fixture-sender', purpose: 'marketing', activity: 'fixture-activity' };
  const T = f => { try { const r = f(); return r?.revision ?? r ?? 'ok'; } catch (e) { return 'refused: ' + e.message.slice(0, 70); } };
  const out = {};
  out.observerConsent = T(() => c.execute('observer', 'fixture-k1', { action: 'consent', input: { scope, expectedRevision: 0, status: 'granted', proof: { source: 'explicit_form', reference: 'fixture-p' }, expiresAt: null } }));
  out.authorConsent = T(() => c.execute('author', 'fixture-k1', { action: 'consent', input: { scope, expectedRevision: 0, status: 'granted', proof: { source: 'explicit_form', reference: 'fixture-p' }, expiresAt: null } }));
  out.inferredGrant = T(() => c.execute('owner', 'fixture-k1', { action: 'consent', input: { scope, expectedRevision: 0, status: 'granted', proof: { source: 'inferred', reference: 'fixture-p' }, expiresAt: null } }));
  const exp = new Date(Date.now() + 2500).toISOString();
  out.grant = T(() => c.execute('owner', 'fixture-k2', { action: 'consent', input: { scope, expectedRevision: 0, status: 'granted', proof: { source: 'explicit_written', reference: 'fixture-p' }, expiresAt: exp } }));
  const draft = { id: 'fixture-d1', expectedRevision: 0, scope, content: 'Synthetic fixture: offer.', senderIdentityEvidence: 'fixture-sid', deliveryContext: 'fixture-ctx', origin: 'ai' };
  out.observerDraft = T(() => c.execute('observer', 'fixture-k3', { action: 'draft', input: draft }));
  out.draft = T(() => c.execute('author', 'fixture-k3', { action: 'draft', input: draft }));
  out.authorApproves = T(() => c.execute('author', 'fixture-k4', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 1, expectedConsentRevision: 1 } }));
  out.drafterWithApproverRole = T(() => c.execute('authorAsApprover', 'fixture-k4', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 1, expectedConsentRevision: 1 } }));
  out.reentrantApproval = T(() => c.execute('reenter', 'fixture-k5', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 1, expectedConsentRevision: 1 } }));
  out.reentry = reentry;
  out.readyAfterApproval = c.readiness('observer', 'fixture-d1');
  out.otherEntityReadiness = c.readiness('other', 'fixture-d1');
  out.replaySameKeyOtherRole = T(() => c.execute('owner', 'fixture-k3', { action: 'draft', input: draft }));
  await new Promise(r => setTimeout(r, 3000));
  out.readyAfterExpiry = c.readiness('observer', 'fixture-d1');
  out.renew = T(() => c.execute('owner', 'fixture-k6', { action: 'consent', input: { scope, expectedRevision: 1, status: 'granted', proof: { source: 'explicit_form', reference: 'fixture-p2' }, expiresAt: null } }));
  out.readyAfterRenewal = c.readiness('observer', 'fixture-d1');
  out.revisedDraft = T(() => c.execute('author', 'fixture-k7', { action: 'draft', input: { ...draft, expectedRevision: 1, content: 'Synthetic fixture: revised offer.' } }));
  out.staleApproval = T(() => c.execute('approver', 'fixture-k8', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 1, expectedConsentRevision: 2 } }));
  out.reapproval = T(() => c.execute('owner2', 'fixture-k9', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 2, expectedConsentRevision: 2 } }));
  out.readyAfterReapproval = c.readiness('observer', 'fixture-d1');
  out.globalSuppression = T(() => c.execute('owner', 'fixture-k10', { action: 'suppression', input: { contact: 'fixture-contact', channel: null, expectedRevision: 0, reason: 'complaint', reference: 'fixture-r' } }));
  out.readyAfterSuppression = c.readiness('observer', 'fixture-d1');
  out.approveWhileSuppressed = T(() => c.execute('approver', 'fixture-k11', { action: 'approval', input: { id: 'fixture-d1', expectedDraftRevision: 2, expectedConsentRevision: 2 } }));
  note('c05', out);
  for (const k of ['observerConsent', 'authorConsent', 'inferredGrant', 'observerDraft', 'authorApproves', 'drafterWithApproverRole', 'replaySameKeyOtherRole', 'staleApproval', 'approveWhileSuppressed']) assert.match(String(out[k]), /refused/, k);
  assert.equal(out.reentrantApproval, 1); assert.match(String(out.reentry), /already running/);
  assert.equal(out.readyAfterApproval.status, 'fixture_controls_satisfied'); assert.equal(out.readyAfterApproval.sendAuthorised, false);
  assert.equal(out.otherEntityReadiness, null);
  assert.equal(out.readyAfterExpiry.reason, 'consent_expired');
  assert.equal(out.readyAfterRenewal.reason, 'approval_required');
  assert.equal(out.readyAfterReapproval.status, 'fixture_controls_satisfied');
  assert.equal(out.readyAfterSuppression.reason, 'suppressed'); assert.equal(out.readyAfterSuppression.sendAuthorised, false);
});

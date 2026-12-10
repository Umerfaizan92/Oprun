// CENTRAL-305: the Founder console controls for held reservations and commercial approval work on phone and desktop, in Light, Dark and
// System, refuse non-Founder actors, require explicit outcome + written evidence + confirmation, and change nothing until confirmed.
// Synthetic server and database only: no real approval, rate or provider is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { createAiUsage } from '../src/ai-usage.js';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const FOUNDER = { id: 'founder-1', role: 'founder', individual_founder: true };
function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}
const OUT = process.env.CENTRAL305_SHOTS;

test('Founder console: settle held reservations and commercial approval', async () => {
  const s = await startServer(); const owner = await seedOwner(s);
  const db = new Database(s.dbPath); const meter = createAiUsage({ db, requireApprovedRates: false });
  const b = await chromium.launch({ headless: true, ...(process.env.UI_CHROMIUM_PATH ? { executablePath: process.env.UI_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {}) });
  try {
    const key = { 'x-admin-key': s.adminKey };
    const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
    await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
    const li = await fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code: totp(en.json.secret, Date.now() - 30000) }) });
    assert.equal(li.status, 200); const sess = /sp_operator=([^;]+)/.exec(li.headers.get('set-cookie'))[1];
    // Synthetic held reservations (one per outcome) and a synthetic active voice rate (test database only).
    const mkHeld = (k) => { const h = meter.reserve({ organisation_id: owner.org }, { operation: 'email', funding: 'subscriber', provider: 'resend', idempotencyKey: k }); assert.equal(meter.settleFailure(h, 504), 'held'); return h.id; };
    const heldA = mkHeld('c305-a'), heldB = mkHeld('c305-b'), heldC = mkHeld('c305-c');
    const prop = meter.setRate({ operation: 'voice', provider: 'api.openai.com', microcents_per_unit: 50000, source: 'synthetic test rate' }, { id: 'staff-1', role: 'billing' });
    assert.ok(meter.setRate({ status: 'active', proposal_id: prop.proposal_id }, FOUNDER).ok);
    const status = (id) => db.prepare('SELECT status,needs_reconciliation n FROM ai_usage_ledger WHERE id=?').get(id);

    const open = async (ctxOpts, founder, scheme, width) => {
      const ctx = await b.newContext({ viewport: { width, height: 900 }, colorScheme: scheme === 'dark' ? 'dark' : 'light', ...ctxOpts });
      if (founder) await ctx.addCookies([{ name: 'sp_operator', value: sess, url: s.base }]);
      await ctx.addInitScript(([v, useKey, k]) => { try { if (v !== 'system') localStorage.setItem('foai-theme', v); if (useKey) sessionStorage.setItem('fp-admin-key', k); } catch {} }, [scheme, !founder, s.adminKey]);
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.goto(s.base + '/office/central-ai-usage.html'); await p.locator('#ai-held tbody tr').first().waitFor();
      return { ctx, p, errs };
    };
    const shot = async (p, name) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: path.join(OUT, name) }); } };
    const noOverflow = async (p) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);

    // 1) Non-Founder (shared admin key): sees the table, the dialog works, but the server refuses and nothing changes.
    { const { ctx, p, errs } = await open({}, false, 'light', 390);
      assert.equal(await p.locator('#ai-held tbody tr').count(), 3);
      await p.locator('#ai-held button', { hasText: 'Settle' }).first().click();
      const submit = p.locator('#held-form button[type=submit]'); assert.equal(await submit.isDisabled(), true, 'disabled before any input');
      await p.locator('#held-form input[value=not_delivered]').check(); assert.equal(await submit.isDisabled(), true, 'still needs evidence + confirmation');
      await p.locator('#held-form textarea').fill('too short'); await p.locator('#held-form input[name=confirm]').check(); assert.equal(await submit.isDisabled(), true, 'evidence under 10 characters');
      await p.locator('#held-form textarea').fill('Resend log shows no such message id'); assert.equal(await submit.isDisabled(), false);
      await submit.click(); await p.locator('#held-dialog-status[data-tone=error]').waitFor();
      assert.match(await p.locator('#held-dialog-status').innerText(), /only the Founder/i);
      assert.equal(await p.locator('#held-dialog').evaluate((d) => d.open), true, 'dialog stays open on refusal');
      await shot(p, 'refusal-light-390.png'); await noOverflow(p);
      assert.deepEqual(status(heldA), { status: 'reserved', n: 1 }, 'refused: held state untouched');
      assert.deepEqual(errs, []); await ctx.close(); }

    // 2) Founder, phone, Dark: settle one as not delivered; the reservation is released and the audit history records the evidence.
    { const { ctx, p, errs } = await open({}, true, 'dark', 390); await shot(p, 'founder-dark-390.png');
      await p.locator('#ai-held button', { hasText: 'Settle' }).first().click(); await shot(p, 'dialog-dark-390.png');
      await p.locator('#held-form input[value=not_delivered]').check(); await p.locator('#held-form textarea').fill('Resend log: no such message for this id');
      await p.locator('#held-form input[name=confirm]').check(); await p.locator('#held-form button[type=submit]').click();
      await p.locator('#central-message[data-tone=ok]').waitFor(); assert.match(await p.locator('#central-message').innerText(), /settled/i);
      await p.waitForFunction(() => document.querySelectorAll('#ai-held tbody tr').length === 2);
      const settled = [heldA, heldB, heldC].filter((id) => status(id).n === 0); assert.equal(settled.length, 1);
      assert.equal(status(settled[0]).status, 'released');
      const audit = db.prepare(`SELECT * FROM audit_logs WHERE action='ai_usage.reconciled'`).all();
      assert.equal(audit.length, 1); assert.match(JSON.stringify(audit), /Resend log: no such message/);
      await noOverflow(p); assert.deepEqual(errs, []); await ctx.close(); }

    // 3) Founder, desktop, Light, delivered outcome.
    { const { ctx, p, errs } = await open({}, true, 'light', 1440);
      await p.locator('#ai-held button', { hasText: 'Settle' }).first().click();
      await p.locator('#held-form input[value=delivered]').check(); await p.locator('#held-form textarea').fill('Provider dashboard shows the message delivered');
      await p.locator('#held-form input[name=confirm]').check(); await shot(p, 'dialog-light-1440.png'); await p.locator('#held-form button[type=submit]').click();
      await p.waitForFunction(() => document.querySelectorAll('#ai-held tbody tr').length === 1);
      assert.equal(db.prepare(`SELECT COUNT(*) c FROM ai_usage_ledger WHERE status='committed' AND needs_reconciliation=0 AND source IS NOT NULL`).get().c >= 1, true);
      await noOverflow(p); assert.deepEqual(errs, []); await ctx.close(); }

    // 4) Commercial approval and withdrawal, System appearance, phone. Cancel changes nothing; approval needs basis + confirmation.
    { const { ctx, p, errs } = await open({}, true, 'system', 390);
      assert.match(await p.locator('#ai-approvals').innerText(), /not approved \(off\)/);
      await p.locator('#ai-approvals button', { hasText: 'Approve' }).click();
      await p.locator('#approval-form button[data-close]').click(); assert.equal(meter.commercialApproved('voice'), false, 'cancel changes nothing');
      await p.locator('#ai-approvals button', { hasText: 'Approve' }).click();
      const submit = p.locator('#approval-form button[type=submit]'); assert.equal(await submit.isDisabled(), true);
      await p.locator('#approval-form textarea').fill('Synthetic test basis for the voice approval'); await p.locator('#approval-form input[name=confirm]').check(); assert.equal(await submit.isDisabled(), false);
      await shot(p, 'approval-system-390.png'); await submit.click();
      await p.locator('#ai-approvals', { hasText: 'approved by' }).waitFor(); assert.equal(meter.commercialApproved('voice'), true);
      await p.locator('#ai-approvals button', { hasText: 'Withdraw' }).click();
      await p.locator('#approval-form textarea').fill('Synthetic test withdrawal after review'); await p.locator('#approval-form input[name=confirm]').check(); await p.locator('#approval-form button[type=submit]').click();
      await p.locator('#ai-approvals', { hasText: 'not approved (off)' }).waitFor(); assert.equal(meter.commercialApproved('voice'), false);
      await noOverflow(p); assert.deepEqual(errs, []); await ctx.close(); }

    // 5) Server-side rules do not depend on the page: evidence and written basis are mandatory over the API too.
    const ses = { 'x-platform-session': sess };
    assert.equal((await s.call('POST', `/api/operator/ai-usage/reconcile/${heldC}`, { headers: ses, body: { outcome: 'delivered' } })).status, 400, 'evidence mandatory');
    assert.equal((await s.call('PUT', '/api/operator/ai-usage/commercial-approval/voice', { headers: ses, body: { approved: false } })).status, 400, 'reason mandatory for withdrawal');
  } finally { await b.close(); db.close(); await s.stop(); }
});

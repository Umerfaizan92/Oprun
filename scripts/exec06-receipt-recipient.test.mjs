import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createReceiptRecipientProvisioning } from '../src/platform-receipt-recipient-provisioning.js';
import { createExplicitPlatformReceiptRecipient } from '../src/platform-receipts.js';

test('receipt recipient requires exact owner proposal and individual confirmation; binding drift revokes', () => {
  const db = new Database(':memory:');
  try {
    db.exec(`
      CREATE TABLE organisations(id TEXT PRIMARY KEY);
      CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,email_verified INTEGER,status TEXT);
      CREATE TABLE memberships(organisation_id TEXT,user_id TEXT,role TEXT,status TEXT,created_at TEXT);
      CREATE TABLE user_sessions(id TEXT,user_id TEXT,expires_at TEXT);
      INSERT INTO organisations VALUES ('billing'),('foreign');
    `);
    function actor(id, org, role) {
      const session = randomUUID();
      db.prepare("INSERT INTO users VALUES (?,?,1,'active')").run(id,id+'@example.test');
      db.prepare("INSERT INTO memberships VALUES (?,?,?,'active','member-v1')").run(org,id,role);
      db.prepare('INSERT INTO user_sessions VALUES (?,?,?)').run(session,id,'2099-12-31T23:59:00Z');
      return { user_id:id,organisation_id:org,session_id:session };
    }
    const owner = actor('owner','billing','owner');
    const recipient = actor('recipient','billing','employee');
    const foreign = actor('foreign-owner','foreign','owner');
    const service = createReceiptRecipientProvisioning(db);
    const resolve = createExplicitPlatformReceiptRecipient(db);
    const propose = { action:'propose',recipient_id:recipient.user_id };
    assert.equal(resolve('billing'),null);
    assert.equal(service.write(recipient,propose),403);
    assert.equal(service.write(foreign,propose),409);
    assert.equal(service.write(owner,propose),201);
    assert.equal(resolve('billing'),null);
    const { id } = service.read(recipient).pending[0];
    const confirm = { action:'confirm',id,confirm:true };
    assert.equal(service.write(owner,confirm),404);
    assert.equal(service.write(recipient,{ ...confirm,confirm:false }),400);
    assert.equal(service.write(recipient,confirm),201);
    assert.equal(service.write(recipient,confirm),404);
    assert.equal(resolve('billing').userId,recipient.user_id);
    assert.equal(service.write(recipient,{ action:'revoke' }),403);
    assert.equal(service.write(owner,{ action:'revoke' }),200);
    assert.equal(resolve('billing'),null);
    assert.equal(service.write(owner,propose),201);
    assert.equal(service.write(recipient,{ ...confirm,id:service.read(recipient).pending[0].id }),201);
    db.prepare("UPDATE users SET email='changed@example.test' WHERE id=?").run(recipient.user_id);
    db.prepare("UPDATE users SET email='recipient@example.test' WHERE id=?").run(recipient.user_id);
    assert.equal(resolve('billing'),null);
    assert.equal(db.prepare("SELECT count(*) FROM platform_receipt_recipient_authorisations WHERE status='revoked'").pluck().get(),2);
    assert.throws(() => db.prepare("DELETE FROM platform_receipt_recipient_actions").run(),/immutable/);
  } finally {
    db.close();
  }
});

// OD-RR-07 / EXEC-08: a sole owner can never propose or approve themselves. The browser offers only the independent
// verification request; the full officer approval, confirmation and revocation journey is exercised end to end in
// central143-browser.test.mjs.
test('pinned browser refuses sole-owner self-proposal and offers independent verification at desktop and mobile widths', {timeout:120000}, async t => {
  const { chromium } = await import('playwright');
  const { startServer } = await import('./test-server.mjs');
  const { ownerContext, seedOwner } = await import('./visual/session.mjs');
  const server = await startServer({ JOBS_DISABLED:'1' });
  t.after(() => server.stop());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  const url = '/api/saas/billing/receipt-recipient';
  assert.equal((await server.call('GET',url)).status,401);
  for (const [width,height] of [[1280,900],[390,780]]) {
    const owner = await seedOwner(server,{ email:`owner-${width}@example.test` });
    const status = await server.call('GET',url,{ cookie:owner.cookie });
    assert.equal(status.status,200,status.text);
    assert.equal(status.json.candidates.some(row => row.user_id === owner.uid),false,'never a self-candidate');
    const ctx = await ownerContext(browser,server,owner,{ viewport:{ width,height } });
    try {
      const page = await ctx.newPage();
      await page.goto(server.base+'/saas/workspace.html#setup/plans');
      const panel = page.locator('#receipt-recipient-panel');
      const tab = page.locator('[aria-controls=receipt-recipient-panel]:visible');
      await tab.waitFor();
      await page.evaluate(() => {
        document.querySelectorAll('dialog[open]').forEach(item => item.close());
        document.querySelector('[data-tour-skip]')?.click();
      });
      await tab.click();
      await panel.getByRole('button',{name:'Request independent verification'}).waitFor();
      assert.equal(await panel.locator('[data-recipient-action=propose]').count(),0,'no self-proposal control');
      assert.equal(await panel.locator('[data-recipient-action=confirm]').count(),0,'nothing to confirm before approval');
      if (process.env.OPRUN_EXEC06_SCREENSHOTS) {
        await page.screenshot({ path: process.env.OPRUN_EXEC06_SCREENSHOTS + '/recipient-' + width + '.png' });
      }
    } finally {
      await ctx.close();
    }
  }
});

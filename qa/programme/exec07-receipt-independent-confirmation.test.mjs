import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createReceiptRecipientProvisioning } from '../../src/platform-receipt-recipient-provisioning.js';
import { createExplicitPlatformReceiptRecipient } from '../../src/platform-receipts.js';

test('an owner can receive receipts only after an independent owner proposes the exact binding', () => {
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
    const recipient = actor('recipient','billing','owner');
    const foreign = actor('foreign-owner','foreign','owner');
    const service = createReceiptRecipientProvisioning(db);
    const resolve = createExplicitPlatformReceiptRecipient(db);
    const self = { action:'propose',recipient_id:owner.user_id };
    assert.equal(service.write(owner,self),409);
    assert.equal(service.write(owner,{ action:'propose' }),409);
    assert.equal(service.write(foreign,self),409);
    assert.equal(resolve('billing'),null);

    // Reopen an existing EXEC-06 database with an application-issued self grant.
    db.prepare("INSERT INTO platform_receipt_recipient_proposals VALUES ('legacy','billing','owner','member-v1','owner','member-v1','owner@example.test','now')").run();
    db.prepare("INSERT INTO platform_receipt_recipient_authorisations VALUES ('legacy','billing','owner','member-v1','owner@example.test','legacy-evidence','active',1)").run();
    assert.equal(resolve('billing').userId,owner.user_id);
    createReceiptRecipientProvisioning(db);
    assert.equal(resolve('billing'),null);
    assert.equal(db.prepare("SELECT actor FROM platform_receipt_recipient_actions WHERE subject='legacy' AND action='revoked'").pluck().get(),'system:independent-confirmation');

    assert.equal(service.write(owner,{ action:'revoke',id:'legacy' }),200);
    assert.equal(service.write(recipient,self),201);
    const {id}=service.read(owner).pending[0];
    assert.equal(service.write(recipient,{ action:'confirm',id,confirm:true }),404);
    assert.equal(service.write(owner,{ action:'confirm',id,confirm:true }),201);
    assert.equal(resolve('billing').userId,owner.user_id);
    assert.equal(service.write(owner,{ action:'revoke' }),200);
    assert.equal(resolve('billing'),null);
  } finally {
    db.close();
  }
});

test('pinned desktop and mobile show independent authorisation and allow recipient confirmation', {timeout:120000}, async t => {
  const { chromium } = await import('playwright');
  const { startServer } = await import('../../scripts/test-server.mjs');
  const { ownerContext, seedOwner } = await import('../../scripts/visual/session.mjs');
  const server = await startServer({ JOBS_DISABLED:'1' });
  t.after(() => server.stop());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  const url = '/api/saas/billing/receipt-recipient';
  for (const [width,height] of [[1280,900],[390,780]]) {
    const recipient = await seedOwner(server,{ email:`recipient-${width}@example.test` });
    const coOwner = await seedOwner(server,{ email:`independent-${width}@example.test` });
    const db = new Database(server.dbPath);
    try {
      db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,'owner',?)")
        .run(recipient.org,coOwner.uid,new Date().toISOString());
    } finally { db.close(); }
    assert.equal((await server.call('POST',url,{cookie:recipient.cookie,
      body:{action:'propose',recipient_id:recipient.uid}})).status,409);
    const proposal = await server.call('POST',url,{cookie:coOwner.cookie,headers:{'X-Organisation-Id':recipient.org},
      body:{action:'propose',recipient_id:recipient.uid}});
    assert.equal(proposal.status,201,proposal.text);
    const ctx = await ownerContext(browser,server,recipient,{ viewport:{width,height} });
    try {
      const page = await ctx.newPage();
      await page.goto(server.base+'/saas/workspace.html#setup/plans');
      await page.evaluate(() => {
        document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
        document.querySelector('[data-tour-skip]')?.click();
      });
      await page.locator('[aria-controls=receipt-recipient-panel]:visible').click();
      const panel = page.locator('#receipt-recipient-panel');
      await panel.locator('[data-recipient-action=confirm]').click();
      await panel.getByText('An authorised billing recipient is active.').waitFor();
      if (process.env.OPRUN_EXEC07_SCREENSHOTS) {
        await page.screenshot({ path: process.env.OPRUN_EXEC07_SCREENSHOTS+`/independent-recipient-${width}.png` });
      }
      await panel.locator('[data-recipient-action=revoke]').click();
      await panel.getByText('No billing receipt recipient is authorised.').waitFor();
    } finally { await ctx.close(); }
  }
});

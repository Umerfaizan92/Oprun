import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

const output = process.env.OPRUN_CENTRAL143_BROWSER_OUTPUT;
const capture = async (page,name) => {
  if (!output) return;
  const measurement = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const resources = performance.getEntriesByType('resource');
    return { url:location.pathname, viewport:innerWidth, theme:document.documentElement.dataset.theme,
      domContentLoadedMs:nav.domContentLoadedEventEnd, loadMs:nav.loadEventEnd, ttfbMs:nav.responseStart,
      fcpMs:fcp?.startTime ?? null, resources:resources.length,
      encodedResourceBytes:resources.reduce((total,entry)=>total+entry.encodedBodySize,0) };
  });
  await writeFile(join(output,name+'.json'),JSON.stringify(measurement,null,2)+'\n',{flag:'wx'});
  await page.screenshot({path:join(output,name+'.png'), animations:'disabled'});
};

function verifier(db, org) {
  const id = randomUUID(), token = randomUUID(), now = new Date().toISOString();
  const expiry = Date.now()+3600000;
  db.prepare(`INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,created_at)
    VALUES (?,?,?,'synthetic','synthetic','synthetic','custom','[]',?)`).run(id,id+'@example.test','Verification officer',now);
  db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)').run(
    createHash('sha256').update(token).digest('hex'),id,new Date(expiry).toISOString(),now);
  if (org) db.prepare('INSERT INTO platform_receipt_verification_entitlements VALUES (?,?,?,1,?,?,?)')
    .run(randomUUID(),id,org,'synthetic-independent-issuer','synthetic-entitlement-proof',expiry);
  return token;
}

test('integrated desktop and mobile homepage, workspace and independent receipt verification', {timeout:120000}, async t => {
  const server = await startServer({JOBS_DISABLED:'1', PLATFORM_RECEIPT_DISPATCH:'0'});
  t.after(()=>server.stop());
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  for (const [width,height,colorScheme] of [[1280,900,'light'],[390,780,'dark']]) {
    const owner = await seedOwner(server,{email:'owner-'+width+'@example.test'});
    const db = new Database(server.dbPath);
    let officer, unauthorised;
    try { officer=verifier(db,owner.org); unauthorised=verifier(db,null); } finally { db.close(); }
    const options = {viewport:{width,height}, colorScheme, reducedMotion:'reduce'};
    const publicContext = await browser.newContext(options);
    const ctx = await ownerContext(browser,server,owner,options);
    const operators = await browser.newContext(options);
    try {
      const home = await publicContext.newPage();
      await home.goto(server.base+'/',{waitUntil:'load'});
      assert.ok(await home.locator('h1').first().isVisible());
      assert.ok(await home.locator('a[href*="pricing"]:visible').count());
      assert.equal(await home.locator('html').getAttribute('data-theme'),'dark');
      assert.equal(await home.locator('html').getAttribute('data-appearance'),'dark');
      await capture(home,'homepage-'+width);
      await home.getByRole('link',{name:'Compare plans and add-ons'}).click();
      await home.waitForURL(server.base+'/pricing');
      assert.ok(await home.locator('h1').first().isVisible());
      const page = await ctx.newPage();
      await page.goto(server.base+'/saas/workspace.html#home');
      await page.evaluate(() => {
        document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
        document.querySelector('[data-tour-skip]')?.click();
      });
      await page.locator('#dashboard-view:visible').waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'),colorScheme);
      await capture(page,'workspace-'+width);
      await page.goto(server.base+'/saas/workspace.html#setup/plans');
      await page.evaluate(() => {
        document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
        document.querySelector('[data-tour-skip]')?.click();
      });
      await page.locator('[aria-controls=receipt-recipient-panel]:visible').click();
      const panel = page.locator('#receipt-recipient-panel');
      await panel.getByRole('button',{name:'Request independent verification'}).click();
      const pending=panel.getByText(/Awaiting independent approval/);
      await pending.waitFor();
      assert.equal(await panel.locator('[data-recipient-action=confirm]').count(),0);
      const id=(await pending.textContent()).match(/[0-9a-f-]{36}$/)[0];
      const op = await operators.newPage();
      const operatorUrl=server.base+'/office/#f10/receipt-verification';
      await operators.addCookies([{name:'sp_operator',value:unauthorised,url:server.base}]);
      await op.goto(operatorUrl);
      await op.getByLabel('Verification request reference').fill(id);
      await op.getByRole('button',{name:'Find request'}).click();
      await op.getByText('Request unavailable for this account.').waitFor();
      assert.equal(await op.getByRole('button',{name:'Approve verified address'}).count(),0);
      await operators.addCookies([{name:'sp_operator',value:officer,url:server.base}]);
      await op.reload();
      await op.getByLabel('Verification request reference').fill(id);
      await op.getByRole('button',{name:'Find request'}).click();
      await op.getByText('owner-'+width+'@example.test',{exact:true}).waitFor();
      await capture(op,'officer-'+width);
      await op.getByLabel('Independent verification evidence reference').fill('synthetic-officer-review');
      await op.getByRole('button',{name:'Approve verified address'}).click();
      await op.getByText('Approved. The recipient must still confirm.').waitFor();
      await panel.getByRole('button',{name:'Refresh verification status'}).click();
      await panel.getByRole('button',{name:/Confirm billing receipts at/}).click();
      await panel.getByText('An authorised billing recipient is active.').waitFor();
      await capture(page,'billing-recipient-'+width);
      await panel.getByRole('button',{name:'Revoke billing recipient'}).click();
      await panel.getByText(/An independent Oprun verification officer must approve/).waitFor();
    } finally {
      await Promise.all([publicContext.close(),ctx.close(),operators.close()]);
    }
  }
});

// CENTRAL-149: phone screenshots of the running synthetic demo, taken through its public tunnel address and access
// gate (the same path a phone on mobile data uses).
//   node scripts/demo/screenshots.mjs <demo-root> <output-dir>
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices } from 'playwright';

const [demoRoot, outDir] = process.argv.slice(2);
if (!demoRoot || !outDir) { console.error('usage: node scripts/demo/screenshots.mjs <demo-root> <output-dir>'); process.exit(2); }
const a = JSON.parse(fs.readFileSync(path.join(demoRoot, 'access.json'), 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const shots = [];
const browser = await chromium.launch();
const snap = async (page, name, note) => {
  await page.waitForTimeout(2500);
  if (/workspace/.test(page.url())) await dismissFirstRun(page);
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file });
  shots.push({ file: path.basename(file), url: page.url().replace(a.url, '<demo-url>'), note });
};
async function phone(device = 'iPhone 13') {
  const ctx = await browser.newContext({ ...devices[device] });
  const page = await ctx.newPage();
  await page.goto(a.url + '/');
  return { ctx, page };
}
async function enterGate(page) {
  await page.fill('#code', a.access_code.toLowerCase().replace(/-/g, ' ')); // as typed on a phone keyboard
  await Promise.all([page.waitForURL(/sign-in\.html/), page.click('button[type=submit]')]);
}
async function signIn(page, email) {
  await page.fill('#login-form input[name=email]', email);
  await page.fill('#login-form input[name=password]', a.business_password);
  await Promise.all([page.waitForURL(/workspace/, { timeout: 30000 }), page.click('#login-form button[type=submit]')]);
  // First sign-in: accept the current terms exactly as a person would (recorded with date and version).
  const agree = page.getByRole('button', { name: /I agree and continue/i });
  if (await agree.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) {
    await page.getByText(/I have read and accept the Terms/i).click();
    await agree.click();
    await agree.waitFor({ state: 'hidden', timeout: 15000 });
  }
  await dismissFirstRun(page);
}
// One-time first-run notices (product update, welcome tour) are closed the way a person would close them.
async function dismissFirstRun(page) {
  const names = /^(?:Skip tour|Got it|Close|Dismiss|Done|Continue|Maybe later|Not now|Close update|×)$/i;
  let idle = 0;
  for (let i = 0; i < 10; i += 1) {
    await page.waitForTimeout(1500);
    const skip = page.getByRole('button', { name: /Skip tour/i }).first();
    const dialog = page.locator('[role=dialog]:visible, [aria-modal=true]:visible, dialog[open]').last();
    const button = dialog.getByRole('button', { name: names }).filter({ hasNotText: /Sign out/i }).first();
    const release = page.locator('[data-release-ok]').first(); // "Got it" on the product update card
    const target = (await release.isVisible()) ? release : (await skip.isVisible()) ? skip
      : (await dialog.count()) && (await button.isVisible()) ? button : null;
    if (!target) { if (++idle >= 2) return; continue; }
    idle = 0;
    await target.click().catch(() => {});
  }
}
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); };

// Owner journey on a phone.
{
  const { ctx, page } = await phone();
  await snap(page, '01-phone-access-gate', 'Public HTTPS address: nothing is reachable until the demo access code is entered');
  await enterGate(page);
  await snap(page, '02-phone-business-sign-in', 'Business sign-in after the gate; Operator sign-in link preserved');
  await signIn(page, a.accounts.alpha_owner);
  await go(page, '#today/home');
  await snap(page, '03-phone-owner-today', 'Alpha owner workspace (synthetic data)');
  for (const [hash, name, note] of [
    ['#work/enquiries', '04-phone-enquiries', 'Synthetic enquiries created through the workflow'],
    ['#work/quotes', '05-phone-quotes', 'Quotes'],
    ['#work/jobs', '06-phone-work-orders', 'Work orders and dispatch'],
    ['#money/ledger', '07-phone-profit-payments', 'Profit and payments including simulated payments'],
    ['#money/invoices', '08-phone-invoices', 'Invoices'],
    ['#money/payments', '09-phone-payments', 'Payments (simulated, no provider connected)'],
  ]) { await go(page, hash); await snap(page, name, note); }
  await ctx.close();
}
// Employee: restricted permissions.
{
  const { ctx, page } = await phone();
  await enterGate(page); await signIn(page, a.accounts.alpha_employee);
  await go(page, '#today/home');
  await snap(page, '10-phone-employee-today', 'Alpha employee: limited workspace');
  await go(page, '#money/payments');
  await snap(page, '11-phone-employee-money-refused', 'Alpha employee opening Money is sent back to Home (no finance access; the API answers 403)');
  await ctx.close();
}
// Beta owner: separate tenant.
{
  const { ctx, page } = await phone();
  await enterGate(page); await signIn(page, a.accounts.beta_owner);
  await go(page, '#work/jobs');
  await snap(page, '12-phone-beta-work-orders', 'Beta workspace sees only Beta jobs');
  await ctx.close();
}
// Founder Console (synthetic operator key).
for (const [device, prefix] of [['iPhone 13', '13-phone'], [null, '15-laptop']]) {
  const ctx = await browser.newContext(device ? { ...devices[device] } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(a.url + '/'); await enterGate(page);
  await page.click('#signin-operator-link');
  await page.waitForURL(/operator-sign-in/);
  if (device) await snap(page, `${prefix}-operator-sign-in`, 'Separate operator sign-in');
  await page.fill('#operator-form input[name=key]', a.admin_key);
  await Promise.all([page.waitForURL(/office/, { timeout: 30000 }), page.click('#operator-form button[type=submit]')]);
  await snap(page, `${device ? '14-phone' : prefix}-founder-console`, 'Synthetic Founder Console');
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ taken_at: new Date().toISOString(), via: 'public tunnel + access gate', device: 'iPhone 13 (Playwright emulation) and 1440x900 laptop', shots }, null, 2));
console.log(JSON.stringify(shots, null, 1));

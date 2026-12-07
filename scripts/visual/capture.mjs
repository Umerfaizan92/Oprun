// CENTRAL-154: before/after browser screenshots of the primary surfaces at desktop, tablet and phone widths in Light and
// Dark appearances, taken from a running synthetic demo server on this computer (loopback, no tunnel).
//   node scripts/visual/capture.mjs <base-url> <demo-access.json> <output-dir> [--only public,auth,workspace,founder]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [base, accessFile, outDir] = process.argv.slice(2);
if (!base || !accessFile || !outDir) { console.error('usage: capture.mjs <base-url> <access.json> <output-dir> [--only groups]'); process.exit(2); }
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1].split(',')) : null;
const opt = (n) => { const i = process.argv.indexOf(n); return i > 0 ? new Set(process.argv[i + 1].split(',')) : null; };
const vpOnly = opt('--vp'), themeOnly = opt('--theme'), pageOnly = opt('--pages');
const a = JSON.parse(fs.readFileSync(accessFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 834, height: 1112 }, phone: { width: 390, height: 844 } };
const THEMES = ['light', 'dark'];
const shots = [];
const browser = await chromium.launch();

async function context(vp, theme) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], colorScheme: theme, reducedMotion: 'reduce', isMobile: vp === 'phone', hasTouch: vp !== 'desktop' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('oprun-appearance', t); localStorage.setItem('foai-theme', t); } catch {} }, theme);
  return ctx;
}
async function snap(page, name, vp, theme) {
  await page.waitForTimeout(1800);
  if (process.argv.includes('--full')) { await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); }); await page.waitForTimeout(800); }
  // --clean hides transient notifications so product-presentation shots show the page itself.
  if (process.argv.includes('--clean')) await page.addStyleTag({ content: '.gds-live-toasts,#notice{visibility:hidden!important}' });
  const pi = process.argv.indexOf('--probe');
  if (pi > 0) console.log(name, vp, JSON.stringify(await page.evaluate(process.argv[pi + 1])));
  const file = `${name}-${vp}-${theme}.png`;
  await page.screenshot({ path: path.join(outDir, file), fullPage: process.argv.includes('--full') });
  const performance = await page.evaluate(() => {
    const navigation = window.performance.getEntriesByType('navigation')[0];
    const fcp = window.performance.getEntriesByName('first-contentful-paint')[0];
    const resources = window.performance.getEntriesByType('resource');
    return {
      navigationPath: navigation ? new URL(navigation.name).pathname : null,
      navigationTtfbMs: navigation?.responseStart ?? null,
      navigationFcpMs: fcp?.startTime ?? null,
      resources: resources.length,
      encodedResourceBytes: resources.reduce((bytes, item) => bytes + item.encodedBodySize, 0),
      horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    };
  });
  shots.push({ file, name, viewport: vp, theme, url: page.url().replace(base, ''), performance });
}
async function dismissFirstRun(page) {
  const names = /^(?:Skip tour|Got it|Close|Dismiss|Done|Continue|Maybe later|Not now|Close update|×)$/i;
  let idle = 0;
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(900);
    const skip = page.getByRole('button', { name: /Skip tour/i }).first();
    const dialog = page.locator('[role=dialog]:visible, [aria-modal=true]:visible, dialog[open]').last();
    const button = dialog.getByRole('button', { name: names }).filter({ hasNotText: /Sign out/i }).first();
    const release = page.locator('[data-release-ok]').first();
    const target = (await release.isVisible()) ? release : (await skip.isVisible()) ? skip
      : (await dialog.count()) && (await button.isVisible()) ? button : null;
    if (!target) { if (++idle >= 2) return; continue; }
    idle = 0; await target.click().catch(() => {});
  }
}
async function signIn(page, email) {
  await page.goto(base + '/saas/sign-in.html');
  await page.fill('#login-form input[name=email]', email);
  await page.fill('#login-form input[name=password]', a.business_password);
  await Promise.all([page.waitForURL(/workspace/, { timeout: 30000 }), page.click('#login-form button[type=submit]')]);
  const agree = page.getByRole('button', { name: /I agree and continue/i });
  if (await agree.waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false)) {
    await page.getByText(/I have read and accept the Terms/i).click();
    await agree.click(); await agree.waitFor({ state: 'hidden', timeout: 15000 });
  }
  await dismissFirstRun(page);
}
const want = (g) => !only || only.has(g);

for (const vp of Object.keys(VIEWPORTS).filter((v) => !vpOnly || vpOnly.has(v))) for (const theme of THEMES.filter((t) => !themeOnly || themeOnly.has(t))) {
  if (want('public') || want('auth')) {
    const ctx = await context(vp, theme); const page = await ctx.newPage();
    if (want('public')) { await page.goto(base + '/'); await snap(page, '01-home', vp, theme);
      await page.goto(base + '/features'); await snap(page, '02-features', vp, theme); }
    if (want('auth')) for (const [p, n] of [['/saas/sign-in.html', '03-sign-in'], ['/saas/create-account.html', '04-create-account'], ['/saas/recover-account.html', '05-recover-account']]) { await page.goto(base + p); await snap(page, n, vp, theme); }
    await ctx.close();
  }
  if (want('workspace')) {
    const ctx = await context(vp, theme); const page = await ctx.newPage();
    await signIn(page, a.accounts.alpha_owner);
    for (const [hash, n] of [['#today/home', '06-command-centre'], ['#money/ledger', '07-finance'], ['#money/invoices', '08-invoices'], ['#work/jobs', '09-jobs']].filter(([, n]) => !pageOnly || pageOnly.has(n))) {
      await page.evaluate((h) => { location.hash = h; }, hash); await dismissFirstRun(page); await snap(page, n, vp, theme);
    }
    await ctx.close();
  }
  if (want('founder')) {
    const ctx = await context(vp, theme); const page = await ctx.newPage();
    await page.goto(base + '/saas/operator-sign-in.html'); await snap(page, '10-operator-sign-in', vp, theme);
    await page.fill('#operator-form input[name=key]', a.admin_key);
    await Promise.all([page.waitForURL(/office/, { timeout: 30000 }), page.click('#operator-form button[type=submit]')]);
    await snap(page, '11-founder-console', vp, theme);
    await ctx.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ taken_at: new Date().toISOString(), base: 'loopback synthetic demo', reduced_motion: true, shots }, null, 2));
console.log(`${shots.length} screenshots in ${outDir}`);

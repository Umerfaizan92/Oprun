// WEB-04: opens the self-contained owner-review file from disk (file://) and checks that it works offline: no network
// requests, no errors, appearance switching, the showroom and workforce controls, and screenshots of each section in
// Dark, Light and System appearance at desktop, tablet and phone widths.
//   node scripts/web04-review-check.mjs <review.html> <screenshot-dir>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [file, shots = '/tmp/web04/review-check'] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const url = 'file://' + path.resolve(file);
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const out = []; let failed = 0; const check = (ok, m) => { out.push(`${ok ? 'PASS' : 'FAIL'} ${m}`); if (!ok) failed++; };
try {
  for (const [scheme, cs] of [['dark', 'dark'], ['light', 'light'], ['system', 'no-preference']]) for (const [n, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: cs });
    const pg = await ctx.newPage(); const errors = [], net = [];
    pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    pg.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) net.push(r.url()); });
    await pg.goto(url, { waitUntil: 'load' });
    await pg.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((x) => x.classList.add('is-in')));
    const info = await pg.evaluate(() => ({ theme: document.documentElement.dataset.theme, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: document.querySelectorAll('h1').length, profiles: document.querySelectorAll('.sp-ai-profile').length, features: document.querySelectorAll('[data-show-demo]').length, gallery: document.querySelectorAll('.rv-page').length }));
    const want = scheme === 'system' ? 'light' : scheme;
    check(info.theme === want && info.overflow <= 0 && net.length === 0 && errors.length === 0 && info.profiles === 13 && info.features >= 29 && info.gallery >= 20,
      `${scheme} ${n}: theme=${info.theme} overflow=${info.overflow} network=${net.length}${net[0] ? ' ' + net[0] : ''} errors=${errors.length}${errors[0] ? ' ' + errors[0].slice(0, 100) : ''} profiles=${info.profiles} features=${info.features} pages=${info.gallery}`);
    await pg.addStyleTag({ content: '.rv-banner{position:static!important}.sp-nav{position:static!important}' });
    await pg.locator('#rv-website details').first().evaluate((d) => { d.open = true; });
    for (const id of ['website', 'founder', 'workforce', 'showroom']) {
      const el = pg.locator(`#rv-${id}`);
      await el.scrollIntoViewIfNeeded(); await pg.waitForTimeout(150);
      const box = await el.evaluate((e) => { const r = e.getBoundingClientRect(); return { y: r.top + window.scrollY, height: r.height }; });
      await pg.screenshot({ path: path.join(shots, `owner-review-${id}-${scheme}-${n}.png`), clip: { x: 0, y: box.y, width: w, height: Math.min(box.height, n === 'mobile' ? 1800 : 1400) }, fullPage: true });
    }
    if (n === 'desktop' && scheme === 'dark') {
      // appearance button cycles; showroom and workforce work offline
      const btn = pg.locator('.sp-nav [data-appearance-toggle]');
      await btn.click(); const t1 = await pg.evaluate(() => document.documentElement.dataset.theme);
      check(t1 === 'light', `appearance button switches to Light (${t1})`);
      await btn.click();
      await pg.locator('#rv-showroom [data-show-card="quotations"] [data-show-open]').click();
      check(await pg.locator('[data-show-dialog]').evaluate((d) => d.open), 'a full showroom demonstration opens offline');
      await pg.keyboard.press('Escape');
      await pg.waitForFunction(() => !document.querySelector('[data-show-dialog]').open); await pg.waitForTimeout(200); // let the dialog return focus first
      const tabs = pg.locator('#rv-workforce [data-dept-tab]');
      check(await tabs.count() === 5, `workforce department tabs (${await tabs.count()})`);
      await tabs.first().focus(); await pg.keyboard.press('End');
      check(await pg.locator('#dept-panel-people').isVisible(), 'keyboard End shows the last department');
      check(await pg.locator('#rv-founder').evaluate((s) => /PRIVATE PREVIEW PLACEHOLDER|placeholder/i.test(s.innerHTML) && /Founder &amp; CEO, Oprun|Founder & CEO, Oprun/.test(s.innerHTML)), 'founder shows the approved designation and a labelled placeholder portrait');
      const txt = await pg.evaluate(() => document.body.innerText);
      check(!/sk_live|pk_live|workspace_id|tenant_id|\/office\/|Operator Console|BEGIN [A-Z ]*PRIVATE KEY/i.test(txt), 'no credentials, internal identifiers or Operator Console references');
      check(/PRIVATE OWNER REVIEW/.test(txt) && /simulated/i.test(txt), 'labelled private and simulated');
    }
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(out.join('\n')); console.log(failed ? `OWNER REVIEW CHECKS FAILED: ${failed}` : `OWNER REVIEW CHECKS PASSED: ${out.length}`);
process.exit(failed ? 1 : 0);

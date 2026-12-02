// WEB-02 synthetic preview and browser checks. It renders the Founder and AI workforce sections from clearly synthetic
// records in memory, serves them to Chromium by request interception at /__web02-preview (a path the server does not
// have), and never writes to saas/site/. Synthetic portraits are passed in as files and served at /saas/preview/*.
//   node scripts/web02-preview.mjs <portrait-dir> <screenshot-dir>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { page as layout, founderMarkup, workforceMarkup } from './site/templates.mjs';
import { evaluateFounder, publicWorkforce } from './site/workforce.mjs';
import { FOUNDER } from './site/content.mjs';
import { startServer } from './test-server.mjs';

const [assets = '/tmp/web02', shots = '/tmp/web02/shots'] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const OK = { approved: true, date: 'synthetic', by: 'synthetic preview' };
const P = (n, w, h, alt) => ({ src: `/saas/preview/${n}`, width: w, height: h, alt, original: true, aiDisclosed: true, genuine: true });
const vtt = 'WEBVTT\n\n00:00.000 --> 00:04.000\nSynthetic preview caption.\n';

// Founder: approved identity and designation, the draft copy (labelled), and an abstract placeholder portrait.
const founder = evaluateFounder({ ...FOUNDER, approvals: { ...FOUNDER.approvals, portraitApproved: OK, contentApproved: OK, publicVisibilityApproved: OK, videoApproved: OK },
  portrait: P('founder.png', 800, 1000, 'Synthetic placeholder. The owner-supplied photograph is required.'),
  approved: { ...FOUNDER.drafts, introduction: '[Draft for owner approval] ' + FOUNDER.drafts.introduction },
  video: { src: '/saas/preview/intro.mp4', captions: '/saas/preview/intro.vtt', transcript: 'Synthetic preview transcript. A real introduction needs an owner-approved script.', poster: '/saas/oprun-icon-512.png', rightsApproved: true } });
if (!founder.publish) throw new Error('preview founder failed its gates: ' + founder.missing.join('; '));

const ai = (i, o) => ({ id: `preview-${i}`, name: `Preview Identity ${i + 1}`, biography: 'Synthetic preview biography. Not a real identity.', introduction: 'Synthetic preview introduction showing the layout of an approved profile.',
  humanApproval: 'Anything it prepares waits for a person to approve it.', responsibilities: ['Synthetic responsibility one', 'Synthetic responsibility two'], capabilities: [{ text: 'Synthetic capability', evidence: 'synthetic' }],
  approvals: { identityApproved: true, contentApproved: true, portraitRightsApproved: true, publicVisibilityApproved: true }, operational: { active: true }, portrait: P(`ai${i % 4}.png`, 800, 600, `Synthetic preview portrait ${i + 1}`), ...o });
const wf = publicWorkforce([
  ai(0, { classification: 'verified_ai', department: 'Front office', role: 'Preview role', video: { src: '/saas/preview/intro.mp4', captions: '/saas/preview/intro.vtt', transcript: 'Synthetic preview transcript.', poster: '/saas/oprun-icon-512.png', rightsApproved: true } }),
  ai(1, { classification: 'provider_dependent', department: 'Front office', role: 'Preview role', provider: { name: 'A connected service' } }),
  ai(2, { classification: 'configured_inactive', department: 'Finance', role: 'Preview role' }),
  ai(3, { classification: 'proposed', department: 'People', role: 'Preview role', operational: { active: false } }),
  ai(4, { classification: 'proposed', department: 'People', role: 'Preview role', operational: { active: false } })
]);
const banner = '<div role="note" style="position:sticky;top:0;z-index:99;padding:.6rem 1rem;background:#7a1f1f;color:#fff;font:700 14px/1.3 system-ui;text-align:center">SYNTHETIC PREVIEW: not published, not real founder or workforce information</div>';
const html = layout({ path: '/__web02-preview', title: 'WEB-02 preview', description: 'Synthetic preview', scripts: ['/saas/ds/workforce.js'], body: banner + founderMarkup(founder.profile) + workforceMarkup(wf) })
  .replace('<head>', '<head><meta name="robots" content="noindex,nofollow">');

const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
const results = []; let failed = 0;
const check = (ok, msg) => { results.push(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
async function open(opts) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opts });
  await ctx.route('**/__web02-preview', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html.replaceAll('__PUBLIC_BASE_URL__', server.base) }));
  await ctx.route('**/saas/preview/**', (r) => {
    const name = path.basename(new URL(r.request().url()).pathname);
    if (name.endsWith('.vtt')) return r.fulfill({ status: 200, contentType: 'text/vtt', body: vtt });
    if (name.endsWith('.mp4')) return r.fulfill({ status: 200, contentType: 'video/mp4', body: fs.readFileSync('saas/oprun-reel.mp4') });
    return r.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(assets, name)) });
  });
  const pg = await ctx.newPage(); const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await pg.goto(server.base + '/__web02-preview', { waitUntil: 'load' });
  return { ctx, pg, errors };
}
try {
  for (const scheme of ['dark', 'light']) for (const [n, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844], ['small', 320, 640]]) {
    const { ctx, pg, errors } = await open({ viewport: { width: w, height: h }, colorScheme: scheme });
    const info = await pg.evaluate(() => ({ theme: document.documentElement.dataset.theme, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: document.querySelectorAll('h1').length }));
    check(info.theme === scheme && info.overflow <= 0 && errors.length === 0, `${scheme} ${n}: theme=${info.theme} overflow=${info.overflow} errors=${errors.length}${errors[0] ? ' ' + errors[0].slice(0, 100) : ''}`);
    if (n !== 'small') {
      // Screenshot only: let the sticky banner and navigation scroll away, and finish the one-shot reveals.
      await pg.addStyleTag({ content: '[role=note],.sp-nav{position:static!important}' });
      await pg.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } });
      await pg.waitForTimeout(900);
      await pg.locator('#founder').screenshot({ path: `${shots}/${scheme}-founder-${n}.png` });
      await pg.locator('#ai-workforce').screenshot({ path: `${shots}/${scheme}-workforce-${n}.png` });
    }
    await ctx.close();
  }
  // Keyboard: department tabs with arrows, Home and End; panels follow; the profile opens with Enter.
  const { ctx, pg, errors } = await open({ viewport: { width: 1440, height: 900 } });
  const tabs = pg.locator('[data-dept-tab]');
  check(await tabs.count() === 3, 'three department tabs (Front office, Finance, People)');
  await tabs.first().focus(); await pg.keyboard.press('ArrowRight');
  const sel = async () => pg.evaluate(() => [document.activeElement.textContent.trim(), [...document.querySelectorAll('[role=tabpanel]')].filter((p) => !p.hidden).map((p) => p.id)]);
  let s = await sel(); check(s[0].startsWith('Finance') && s[1].join() === 'dept-panel-finance', `ArrowRight selects Finance and shows its panel (${s})`);
  await pg.keyboard.press('End'); s = await sel(); check(s[0].startsWith('People') && s[1].join() === 'dept-panel-people', `End selects People (${s})`);
  await pg.keyboard.press('ArrowRight'); s = await sel(); check(s[0].startsWith('Front office'), `ArrowRight wraps to Front office (${s})`);
  await pg.keyboard.press('Home'); s = await sel(); check(s[0].startsWith('Front office') && s[1].join() === 'dept-panel-front-office', 'Home selects Front office');
  const more = pg.locator('#ai-preview-0 .sp-ai-profile__more summary'); await more.focus(); await pg.keyboard.press('Enter');
  check(await pg.locator('#ai-preview-0 .sp-ai-profile__more').evaluate((d) => d.open), 'Enter opens the full profile');
  check(await pg.locator('#ai-preview-1 .sp-ai-status').textContent().then((t) => /Needs a connected service/.test(t)), 'provider-dependent status is labelled');
  await tabs.nth(2).click();
  check(await pg.locator('#dept-panel-people').evaluate((p) => /Planned abilities \(not available yet\)/.test(p.textContent) && !/What it can do today/.test(p.textContent)), 'proposed identities show planned abilities, never available ones');
  await tabs.first().click();
  // Video: no autoplay, native controls, captions track, transcript, pause.
  const v = pg.locator('#ai-preview-0-video');
  check(await v.evaluate((el) => el.paused && el.controls && !el.autoplay && el.textTracks.length === 1 && el.textTracks[0].kind === 'captions'), 'introduction video: paused, controls, captions track');
  await pg.locator('#ai-preview-0 .sp-transcript summary').click();
  check(await pg.locator('#ai-preview-0 .sp-transcript').evaluate((d) => d.open && /Synthetic preview transcript/.test(d.textContent)), 'transcript opens');
  await v.evaluate((el) => el.play().catch(() => {})); await pg.waitForTimeout(400);
  await pg.locator('#founder-video').evaluate((el) => el.play().catch(() => {})); await pg.waitForTimeout(400);
  check(await v.evaluate((el) => el.paused), 'playing a second introduction pauses the first');
  await pg.addStyleTag({ content: '[role=note],.sp-nav{position:static!important}' });
  await pg.locator('#ai-preview-0 .sp-ai-profile__more').evaluate((d) => { d.open = true; });
  await pg.locator('#ai-workforce').scrollIntoViewIfNeeded(); await pg.waitForTimeout(900);
  await pg.locator('#ai-workforce').screenshot({ path: `${shots}/dark-workforce-profile-open-desktop.png` });
  check(errors.length === 0, `no browser errors (${errors.length})`);
  await ctx.close();
  // Reduced motion: no running animations in the new sections.
  const r = await open({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  check(await r.pg.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest?.('#founder,#ai-workforce')).length === 0), 'reduced motion: no running animations in Founder or workforce');
  await r.ctx.close();
} finally { await browser.close(); await server.stop(); }
console.log(results.join('\n')); console.log(failed ? `WEB-02 PREVIEW CHECKS FAILED: ${failed}` : `WEB-02 PREVIEW CHECKS PASSED: ${results.length}`);
process.exit(failed ? 1 : 0);

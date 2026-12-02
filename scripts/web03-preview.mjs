// WEB-03 synthetic showroom preview and browser checks. The showroom is rendered in memory with both approvals
// simulated, served to Chromium by request interception at /__web03-preview (a path the server does not have), and
// never written to saas/site/. One feature gets a synthetic video so captions and transcripts can be exercised.
//   node scripts/web03-preview.mjs <screenshot-dir>
import fs from 'node:fs';
import { chromium } from 'playwright';
import { page as layout, showroomMarkup } from './site/templates.mjs';
import { showroomModel, SHOWROOM_FEATURES, SHOWROOM_SETTINGS } from './site/showroom.mjs';
import { startServer } from './test-server.mjs';

const [shots = '/tmp/web03/shots'] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const OK = { approved: true, date: 'synthetic', by: 'synthetic preview' };
const features = SHOWROOM_FEATURES.map((f) => f.id === 'receptionist' ? { ...f, video: { src: '/saas/preview/demo.mp4', captions: '/saas/preview/demo.vtt', transcript: 'Synthetic preview transcript. A real recorded demonstration needs owner approval.', poster: '/saas/oprun-icon-512.png', rightsApproved: true } } : f);
const model = showroomModel(features, { ...SHOWROOM_SETTINGS, approvals: { contentApproved: OK, publicVisibilityApproved: OK } });
const N = model.features.length;
const banner = '<div role="note" style="padding:.6rem 1rem;background:#7a1f1f;color:#fff;font:700 14px/1.3 system-ui;text-align:center">SYNTHETIC PREVIEW: showroom not published; all demonstrations use made-up examples</div>';
const html = layout({ path: '/__web03-preview', title: 'WEB-03 preview', description: 'Synthetic preview', scripts: ['/saas/ds/showroom.js'], body: banner + showroomMarkup(model) })
  .replace('<head>', '<head><meta name="robots" content="noindex,nofollow">');

const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
const results = []; let failed = 0;
const check = (ok, msg) => { results.push(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
async function open(opts = {}, { clock = false } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, ...opts });
  await ctx.route('**/__web03-preview', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await ctx.route('**/saas/preview/**', (r) => r.request().url().endsWith('.vtt')
    ? r.fulfill({ status: 200, contentType: 'text/vtt', body: 'WEBVTT\n\n00:00.000 --> 00:04.000\nSynthetic preview caption.\n' })
    : r.fulfill({ status: 200, contentType: 'video/mp4', body: fs.readFileSync('saas/oprun-reel.mp4') }));
  const pg = await ctx.newPage(); const errors = [], requests = [];
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (clock) await pg.clock.install();
  await pg.goto(server.base + '/__web03-preview', { waitUntil: 'load' });
  pg.on('request', (q) => requests.push(q.url()));
  await pg.mouse.move(1, 1);
  return { ctx, pg, errors, requests };
}
const counter = (pg) => pg.locator('[data-show-counter]').textContent();
const state = (pg) => pg.locator('[data-showroom]').getAttribute('data-state');
const blur = (pg) => pg.evaluate(() => { document.activeElement?.blur(); document.body.focus(); });
try {
  // Layout and appearance, with screenshots.
  for (const scheme of ['dark', 'light']) for (const [n, w, h] of [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844], ['small', 320, 640]]) {
    const { ctx, pg, errors } = await open({ viewport: { width: w, height: h }, colorScheme: scheme });
    const info = await pg.evaluate(() => ({ theme: document.documentElement.dataset.theme, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, stage: !document.querySelector('[data-show-stage]').hidden }));
    check(info.theme === scheme && info.overflow <= 0 && info.stage && errors.length === 0, `${scheme} ${n}: theme=${info.theme} overflow=${info.overflow} stage=${info.stage} errors=${errors.length}${errors[0] ? ' ' + errors[0].slice(0, 100) : ''}`);
    if (n !== 'small') {
      await pg.locator('[data-show-toggle]').click(); await blur(pg); await pg.mouse.move(1, 1);
      await pg.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
      await pg.waitForTimeout(800);
      await pg.locator('[data-show-stage]').screenshot({ path: `${shots}/${scheme}-showroom-${n}.png` });
      if (n === 'desktop') await pg.locator('.sp-show-index').screenshot({ path: `${shots}/${scheme}-index-${n}.png` });
      await pg.locator('#show-slide-onboarding [data-show-open]').click();
      await pg.locator('#demo-onboarding [data-step-next]').click(); await pg.locator('#demo-onboarding [data-step-next]').click();
      await pg.waitForTimeout(500);
      await pg.screenshot({ path: `${shots}/${scheme}-demo-${n}.png` });
      const dlg = await pg.evaluate(() => { const d = document.querySelector('[data-show-dialog]'); const r = d.getBoundingClientRect(); return { open: d.open, fits: r.left >= 0 && r.right <= innerWidth + 0.5 }; });
      check(dlg.open && dlg.fits, `${scheme} ${n}: full demonstration dialog opens and fits the screen`);
    }
    await ctx.close();
  }
  { // Rotation, timing, pause and resume, one pass, uninterrupted demonstration, keyboard, filters, isolation.
    const { ctx, pg, errors, requests } = await open({}, { clock: true });
    check(await counter(pg) === `1 of ${N}` && await state(pg) === 'playing', `starts on 1 of ${N} and playing`);
    await pg.clock.runFor(9_000); check(await counter(pg) === `1 of ${N}`, 'no change before 10 seconds');
    await pg.clock.runFor(1_200); check(await counter(pg) === `2 of ${N}`, 'advances after the default 10 seconds');
    await pg.locator('[data-show-seconds]').selectOption('5'); await blur(pg); await pg.mouse.move(1, 1);
    check(await state(pg) === 'playing', 'still playing after leaving the timing control');
    await pg.clock.runFor(5_200); check(await counter(pg) === `3 of ${N}`, 'advances after a chosen 5 seconds');
    await pg.locator('[data-show-toggle]').click(); await blur(pg); await pg.mouse.move(1, 1);
    check(await state(pg) === 'paused' && await pg.locator('[data-show-toggle]').textContent() === 'Play', 'Pause stops rotation and the button offers Play');
    await pg.clock.runFor(60_000); check(await counter(pg) === `3 of ${N}`, 'nothing advances for 60 seconds while paused');
    await pg.locator('[data-show-toggle]').click();
    check(await state(pg) === 'playing', 'Play resumes rotation');
    await pg.clock.runFor(5_200); check(await counter(pg) === `4 of ${N}`, 'rotation continues after resuming');
    // Hover pauses.
    await pg.mouse.move(1, 1); await pg.locator('[data-show-stage]').hover(); check(await state(pg) === 'held' && await pg.locator('[data-show-toggle]').textContent() === 'Pause', 'pointing at the previews holds them without changing the Pause button');
    await pg.mouse.move(1, 1); check(await state(pg) === 'playing', 'moving away resumes');
    // Full demonstration is never interrupted by rotation.
    await pg.locator('[data-show-card="finance"] [data-show-open]').click();
    const focused = await pg.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    check(focused === 'demo-finance-title', `focus moves to the demonstration title (${focused})`);
    await pg.locator('#demo-finance [data-step-next]').click(); await pg.locator('#demo-finance [data-step-next]').click();
    const before = await counter(pg);
    await pg.clock.runFor(120_000);
    const demo = await pg.evaluate(() => ({ open: document.querySelector('[data-show-dialog]').open, visible: [...document.querySelectorAll('[data-show-demo]')].filter((d) => !d.hidden).map((d) => d.id), step: document.querySelector('#demo-finance [data-step-count]').textContent }));
    check(demo.open && demo.visible.join() === 'demo-finance' && demo.step === 'Step 3 of 5' && await counter(pg) === before && await state(pg) === 'held', `full demonstration stays open, on its step, with previews held for 2 minutes (${JSON.stringify(demo)})`);
    await pg.keyboard.press('Escape');
    check(!(await pg.locator('[data-show-dialog]').evaluate((d) => d.open)) && await pg.locator('[data-show-card="finance"] [data-show-open]').evaluate((b) => b === document.activeElement), 'Escape closes it and focus returns to the button that opened it');
    await blur(pg); check(await state(pg) === 'playing', 'previews resume after the demonstration closes');
    // Keyboard.
    await pg.locator('[data-show-next]').focus(); check(await state(pg) === 'held', 'keyboard focus inside the previews holds them');
    const k0 = await counter(pg); await pg.keyboard.press('Enter'); const k1 = await counter(pg);
    await pg.keyboard.press('ArrowRight'); const k2 = await counter(pg); await pg.keyboard.press('ArrowLeft'); const k3 = await counter(pg);
    const num = (t) => Number(t.split(' ')[0]);
    check(num(k1) === num(k0) + 1 && num(k2) === num(k1) + 1 && k3 === k1, `Enter on Next, ArrowRight and ArrowLeft move between features (${k0} → ${k1} → ${k2} → ${k3})`);
    await pg.locator('[data-show-dot="approvals"]').click();
    check((await pg.locator('#show-slide-approvals').isVisible()) && await pg.locator('[data-show-dot="approvals"]').getAttribute('aria-current') === 'true', 'progress indicators jump to a feature and mark it current');
    await pg.locator('[data-show-prev]').press('Enter');
    check(await pg.locator('[data-show-live]').textContent().then((t) => new RegExp(`of ${N}$`).test(t)), 'changes are announced to screen readers');
    // Categories.
    await pg.locator('[data-show-cat="money"]').click();
    const MONEY = model.features.filter((f) => f.category === 'money').length;
    check(await counter(pg) === `1 of ${MONEY}` && await pg.locator('[data-show-card]:visible').count() === MONEY && await pg.locator('[data-show-cat="money"]').getAttribute('aria-pressed') === 'true', 'a category filters previews, indicators and the index');
    await pg.locator('[data-show-cat="all"]').click(); check(await counter(pg) === `1 of ${N}`, 'All restores every feature');
    // One pass, then stop (no endless loop).
    await blur(pg); await pg.mouse.move(1, 1); await pg.locator('[data-show-seconds]').selectOption('5'); await blur(pg); await pg.mouse.move(1, 1);
    await pg.clock.runFor(5_200 * N + 1_000);
    check(await state(pg) === 'finished' && await pg.locator('[data-show-toggle]').textContent() === 'Replay' && await counter(pg) === `1 of ${N}`, 'rotation stops after one pass and offers Replay');
    await pg.clock.runFor(60_000); check(await state(pg) === 'finished', 'it does not restart by itself');
    await pg.locator('[data-show-toggle]').click(); await blur(pg); await pg.mouse.move(1, 1);
    check(await state(pg) === 'playing', 'Replay starts a new pass');
    // Captions and transcript (synthetic video on the receptionist demonstration).
    await pg.locator('[data-show-card="receptionist"] [data-show-open]').click();
    const v = await pg.locator('#demo-receptionist video').evaluate((el) => ({ paused: el.paused, autoplay: el.autoplay, muted: el.muted, controls: el.controls, tracks: [...el.textTracks].map((t) => t.kind) }));
    check(v.paused && !v.autoplay && v.controls && v.tracks.join() === 'captions', `video: not autoplayed, controls, captions track (${JSON.stringify(v)})`);
    await pg.locator('#demo-receptionist .sp-transcript summary').click();
    check(await pg.locator('#demo-receptionist .sp-transcript').evaluate((d) => d.open && /Synthetic preview transcript/.test(d.textContent)), 'transcript opens');
    check(await pg.locator('#demo-customers .sp-show-demo__novideo').count() === 1, 'features without an approved video say so');
    await pg.keyboard.press('Escape');
    // Isolation: interacting made no network requests at all.
    const live = requests.filter((u) => !/\/saas\/(oprun-icon[^/]*|ds\/[^/]+|preview\/[^/]+)$/.test(new URL(u).pathname));
    check(live.length === 0, `no data or API requests during interaction; only static icons and media (${requests.length} static, ${live.length} other${live[0] ? ': ' + live[0] : ''})`);
    check(errors.length === 0, `no browser errors (${errors.length}${errors[0] ? ': ' + errors[0] : ''})`);
    await ctx.close();
  }
  { // Reduced motion: never rotates by itself; the visitor can still browse and opt in.
    const { ctx, pg } = await open({ reducedMotion: 'reduce' }, { clock: true });
    check(await state(pg) === 'paused' && await pg.locator('[data-show-toggle]').textContent() === 'Play', 'reduced motion: starts paused with Play');
    await pg.clock.runFor(60_000); check(await counter(pg) === `1 of ${N}`, 'reduced motion: no automatic rotation');
    check(await pg.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest?.('#showroom')).length === 0), 'reduced motion: no running animations in the showroom');
    await pg.locator('[data-show-next]').click(); check(await counter(pg) === `2 of ${N}`, 'reduced motion: manual Next still works');
    await ctx.close();
  }
} finally { await browser.close(); await server.stop(); }
console.log(results.join('\n')); console.log(failed ? `WEB-03 PREVIEW CHECKS FAILED: ${failed}` : `WEB-03 PREVIEW CHECKS PASSED: ${results.length}`);
process.exit(failed ? 1 : 0);

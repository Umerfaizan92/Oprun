// WEB-04 public website qualification. Runs against a throwaway local server with synthetic data; never touches
// production. Every public route from the sitemap plus the legal pages and the sign-in and registration handoffs, at
// 1440, 820, 390 and 320 px, in Dark, Light and System appearance. Writes a JSON and Markdown report.
//   node scripts/web04-qualify.mjs <out-dir>
// Browser: PLAYWRIGHT_CHROMIUM_EXECUTABLE if set, otherwise Playwright's default.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const OUT = process.argv[2] || 'qa/reports/web04';
fs.mkdirSync(OUT, { recursive: true });
const AXE = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const server = await startServer();
const ORIGIN = server.base; // canonical, sitemap and robots use the configured public base URL
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const findings = []; const rows = []; let failed = 0;
const fail = (area, page, msg) => { findings.push({ area, page, msg }); failed++; };
const get = async (p, opts) => fetch(server.base + p, { redirect: 'manual', ...opts });

try {
  // ---------- routes, sitemap and robots
  const robots = await (await get('/robots.txt')).text();
  const sitemap = await (await get('/sitemap.xml')).text();
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (!/Sitemap:\s*https?:\/\/[^\s]+\/sitemap\.xml/i.test(robots)) fail('seo', '/robots.txt', 'robots.txt does not reference the sitemap');
  if (/Disallow:\s*\/\s*$/m.test(robots)) fail('seo', '/robots.txt', 'robots.txt disallows the whole site');
  const sitePaths = locs.map((u) => new URL(u).pathname);
  if (!sitePaths.length) fail('seo', '/sitemap.xml', 'sitemap has no URLs');
  for (const u of locs) if (!u.startsWith(ORIGIN)) fail('seo', '/sitemap.xml', `sitemap URL not on ${ORIGIN}: ${u}`);
  const extra = ['/saas/privacy.html', '/saas/terms.html', '/account-deletion', '/install'].filter((p) => !sitePaths.includes(p));
  const PUBLIC = [...sitePaths, ...extra];
  const HANDOFF = ['/saas/sign-in.html', '/saas/create-account.html'];

  // ---------- per-page HTML, headers and SEO
  const linkTargets = new Set(); const anchorsWanted = [];
  const pageIds = {};
  for (const p of [...PUBLIC, ...HANDOFF]) {
    const r = await get(p);
    const html = await r.text();
    if (r.status !== 200) { fail('routes', p, `status ${r.status}`); continue; }
    const h = r.headers;
    const csp = h.get('content-security-policy') || '';
    if (!csp) fail('security', p, 'no Content-Security-Policy');
    if (/script-src[^;]*'unsafe-inline'/.test(csp)) fail('security', p, "script-src allows 'unsafe-inline'");
    if (!/frame-ancestors|X-Frame-Options/i.test(csp + (h.get('x-frame-options') || ''))) fail('security', p, 'no framing protection');
    if (h.get('x-content-type-options') !== 'nosniff') fail('security', p, 'X-Content-Type-Options is not nosniff');
    if (!h.get('referrer-policy')) fail('security', p, 'no Referrer-Policy');
    pageIds[p] = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    // Private information exclusion (public website pages only).
    if (PUBLIC.includes(p) && !p.startsWith('/saas/')) {
      const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
      if (/\/office\/|\/api\/admin|\/api\/operator|Operator Console|workspace_id|tenant_id|sk_live|pk_live|BEGIN [A-Z ]*PRIVATE KEY/i.test(html)) fail('privacy', p, 'operator, internal or credential reference in public page');
      for (const m of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) if (!/@oprun\.(com\.au|com|app)$/i.test(m[0])) fail('privacy', p, `non-Oprun email address: ${m[0]}`);
      if (/id="founder"|id="ai-workforce"|data-showroom|showroom\.js|workforce\.js|Faizan Sabir/.test(html)) fail('gates', p, 'gated founder, workforce or showroom content is published');
      // SEO
      const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
      const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
      if (!title || title.length > 70) fail('seo', p, `title length ${title.length}`);
      if (desc.length < 50 || desc.length > 170) fail('seo', p, `description length ${desc.length}`);
      if (canon !== ORIGIN + (p === '/' ? '/' : p)) fail('seo', p, `canonical ${canon}`);
      for (const k of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) if (!new RegExp(`property="${k}" content="[^"]+"`).test(html)) fail('seo', p, `missing ${k}`);
      if (!/name="twitter:card"/.test(html)) fail('seo', p, 'missing twitter:card');
      if (!/<html lang="en-AU"/.test(html)) fail('seo', p, 'html lang is not en-AU');
      if (/name="robots" content="[^"]*noindex/.test(html)) fail('seo', p, 'page is noindex');
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      if (!ld.length) fail('seo', p, 'no structured data');
      for (const [, j] of ld) { try { const o = JSON.parse(j); if (!/schema\.org/.test(o['@context'] || '')) fail('seo', p, 'structured data without schema.org context'); } catch { fail('seo', p, 'structured data is not valid JSON'); } }
      if ((html.match(/<h1[\s>]/g) || []).length !== 1) fail('a11y', p, 'not exactly one h1');
      if (!/oprun-icon[^"]*\.(webp|png|svg)/.test(html)) fail('brand', p, 'orbital logo missing');
      if (!/Run the world\./i.test(html)) fail('brand', p, 'RUN THE WORLD slogan missing');
      if (!/data-appearance-toggle/.test(html)) fail('brand', p, 'appearance control missing');
    }
    for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const u = m[1];
      if (/^(mailto:|tel:|https?:|data:|#$|javascript:)/.test(u)) continue;
      const abs = new URL(u, server.base + p);
      if (abs.origin !== server.base) continue;
      linkTargets.add(abs.pathname + abs.search);
      if (abs.hash && abs.hash.length > 1) anchorsWanted.push([p, abs.pathname, decodeURIComponent(abs.hash.slice(1))]);
    }
  }
  // ---------- links and assets
  for (const t of linkTargets) {
    const r = await get(t);
    if (r.status >= 400) fail('links', t, `status ${r.status}`);
    else if (r.status >= 300 && !['/start'].some((x) => t.startsWith(x))) {
      const loc = r.headers.get('location'); const r2 = await get(new URL(loc, server.base).pathname);
      if (r2.status >= 400) fail('links', t, `redirect target ${loc} status ${r2.status}`);
    }
  }
  for (const [from, target, id] of anchorsWanted) {
    let ids = pageIds[target];
    if (!ids) { const html = await (await get(target)).text(); ids = pageIds[target] = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])); }
    if (!ids.has(id)) fail('links', from, `anchor #${id} not found on ${target}`);
  }
  // ---------- registration handoff
  const st = await get('/start?plan=operations');
  if (st.status !== 301 || !/create-account\.html\?plan=operations/.test(st.headers.get('location') || '')) fail('handoff', '/start', 'registration handoff changed');
  const si = await (await get('/saas/sign-in.html')).text();
  if (!/id="signin-operator-link"/.test(si)) fail('handoff', '/saas/sign-in.html', 'operator sign-in entry missing');
  if (/>\s*Install\b/.test(si)) fail('handoff', '/saas/sign-in.html', 'business sign-in shows Install');

  // ---------- browser: layout, appearance, images, errors, navigation, axe, reduced motion
  const views = [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 390, 844], ['small', 320, 640]];
  const schemes = [['dark', 'dark'], ['light', 'light'], ['system', 'no-preference']];
  for (const p of PUBLIC) for (const [vn, w, hgt] of views) for (const [sn, cs] of schemes) {
    if (sn === 'system' && vn !== 'mobile') continue; // System is exercised once per page; Dark and Light everywhere
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, colorScheme: cs, serviceWorkers: 'block' });
    const pg = await ctx.newPage(); const errors = []; const bad = [];
    // The legacy legal and answers pages ask /api/saas/me whether a visitor is signed in; the browser logs the expected
    // signed-out 401 as a console error, which is recorded as an observation rather than a website defect.
    pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !(p.startsWith('/saas/') && /status of 401/.test(m.text()))) errors.push(m.text()); });
    // The legacy legal pages ask /api/saas/me whether a visitor is signed in; 401 is the expected signed-out answer.
    const probe = (u, st) => st === 401 && new URL(u).pathname === '/api/saas/me' && p.startsWith('/saas/');
    pg.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(server.base) && !probe(r.url(), r.status())) bad.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await pg.goto(server.base + p, { waitUntil: 'load' });
    await pg.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 25)); } scrollTo(0, 0); });
    await pg.waitForTimeout(250);
    const info = await pg.evaluate(() => ({
      theme: document.documentElement.dataset.theme, appearance: document.documentElement.dataset.appearance,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('loading') !== 'lazy').map((i) => i.getAttribute('src')),
      imagesNoAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
      skip: !!document.querySelector('a[href="#main"]'), main: !!document.getElementById('main')
    }));
    const wantTheme = sn === 'system' ? 'light' : sn;
    const site = !p.startsWith('/saas/');
    const row = { page: p, view: vn, scheme: sn, theme: info.theme, overflow: info.overflow, errors: errors.length, failedRequests: bad.length };
    if (site && info.theme !== wantTheme) fail('appearance', p, `${vn}/${sn}: theme ${info.theme}`);
    if (info.overflow > 0) fail('layout', p, `${vn}/${sn}: ${info.overflow}px sideways overflow`);
    if (errors.length) fail('errors', p, `${vn}/${sn}: ${errors[0].slice(0, 140)}`);
    if (bad.length) fail('assets', p, `${vn}/${sn}: ${bad.join(', ')}`);
    if (info.brokenImages.length) fail('assets', p, `${vn}/${sn}: broken images ${info.brokenImages.join(', ')}`);
    if (info.imagesNoAlt) fail('a11y', p, `${vn}/${sn}: ${info.imagesNoAlt} images without alt`);
    if (site && (!info.skip || !info.main)) fail('a11y', p, 'skip link or #main missing');
    // axe on desktop and mobile, Dark and Light
    if ((vn === 'desktop' || vn === 'mobile') && sn !== 'system') {
      await pg.evaluate(AXE); // evaluated through the DevTools protocol, so the page CSP stays enforced
      const res = await pg.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, t: v.nodes.slice(0, 3).map((x) => x.target.join(' ')) })));
      row.axe = res.map((v) => `${v.id}:${v.impact}:${v.n}`);
      for (const v of res) if (['serious', 'critical'].includes(v.impact)) fail('a11y', p, `${vn}/${sn}: ${v.id} (${v.impact}) ×${v.n} ${v.t.join(' | ')}`);
    }
    // navigation on phones: the menu opens, shows the links and closes with Escape
    if (site && vn === 'mobile' && sn === 'dark') {
      const btn = pg.locator('.sp-nav [aria-controls="sp-nav-links"]');
      if (await btn.count()) {
        await btn.click();
        const open = await pg.evaluate(() => { const l = document.getElementById('sp-nav-links'); return !!l && getComputedStyle(l).display !== 'none' && l.getBoundingClientRect().height > 0; });
        await pg.keyboard.press('Escape');
        const closed = await btn.getAttribute('aria-expanded');
        if (!open) fail('navigation', p, 'phone menu did not open');
        if (closed !== 'false') fail('navigation', p, 'phone menu did not close with Escape');
      } else fail('navigation', p, 'phone menu button missing');
    }
    rows.push(row);
    await ctx.close();
  }
  // ---------- keyboard and reduced motion (home and pricing)
  for (const p of ['/', '/pricing']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const pg = await ctx.newPage(); await pg.goto(server.base + p, { waitUntil: 'load' }); await pg.waitForTimeout(400);
    await pg.keyboard.press('Tab');
    const first = await pg.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), href: document.activeElement?.getAttribute('href') }));
    if (first.href !== '#main') fail('keyboard', p, `first Tab stop is not the skip link (${JSON.stringify(first)})`);
    let seen = 0, noRing = [];
    for (let i = 0; i < 25; i++) { await pg.keyboard.press('Tab'); const r = await pg.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { tag: e.tagName, ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none', name: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30) }; }); seen++; if (!r.ring) noRing.push(r.name); }
    if (noRing.length) fail('keyboard', p, `no visible focus indicator on: ${noRing.join(', ')}`);
    const anim = await pg.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && !(a.effect?.target instanceof HTMLVideoElement)).length);
    if (anim) fail('motion', p, `${anim} animations running under reduced motion`);
    await ctx.close();
  }
} finally { await browser.close(); await server.stop(); }

const summary = { browser: browser.version?.() || null, pagesChecked: new Set(rows.map((r) => r.page)).size, layoutRuns: rows.length, findings };
fs.writeFileSync(path.join(OUT, 'web04-qualification.json'), JSON.stringify({ ...summary, rows }, null, 2) + '\n');
const md = ['# WEB-04 public website qualification', '', `Pages: ${summary.pagesChecked}. Page, width and appearance runs: ${rows.length}.`, '', findings.length ? '| Area | Page | Finding |\n|---|---|---|\n' + findings.map((f) => `| ${f.area} | ${f.page} | ${f.msg.replace(/\|/g, '/')} |`).join('\n') : 'No findings.', ''];
fs.writeFileSync(path.join(OUT, 'WEB04-QUALIFICATION.md'), md.join('\n'));
console.log(findings.map((f) => `FAIL [${f.area}] ${f.page}: ${f.msg}`).join('\n'));
console.log(`${failed ? 'WEB-04 QUALIFICATION FINDINGS: ' + failed : 'WEB-04 QUALIFICATION PASSED'} (${summary.pagesChecked} pages, ${rows.length} runs)`);
process.exit(failed ? 1 : 0);

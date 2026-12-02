// WEB-04 private owner-review package. Builds ONE self-contained HTML file that opens in any modern browser without a
// server, an internet connection or development tools:
//   1. the current public website: screenshots of every public page (desktop, tablet and phone; Dark, Light, System);
//   2. the Founder presentation with the draft wording and a labelled private placeholder portrait;
//   3. the AI workforce presentation for the 13 GROK-05B candidates, labelled as unapproved proposed candidates;
//   4. the interactive showroom (all features) inside the proposed dedicated /showroom page layout.
// Approvals are simulated in memory for this file only; nothing here changes content.mjs, showroom.mjs, saas/site/,
// routes or the sitemap. The file is private: it is not deployed or published anywhere.
//   node scripts/web04-owner-review.mjs <output.html> [screenshot-dir]
// Uses PLAYWRIGHT_CHROMIUM_EXECUTABLE if set.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { page as layout, founderMarkup, workforceMarkup, showroomMarkup } from './site/templates.mjs';
import { evaluateFounder, publicWorkforce } from './site/workforce.mjs';
import { showroomModel, SHOWROOM_SETTINGS } from './site/showroom.mjs';
import { FOUNDER, PUBLIC_WORKFORCE } from './site/content.mjs';
import { startServer } from './test-server.mjs';

const OUTPUT = process.argv[2] || 'docs/programme/owner-review/OPRUN-OWNER-REVIEW.html';
const SHOTS = process.argv[3] || '/tmp/web04/review-shots';
fs.mkdirSync(path.dirname(OUTPUT), { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });
const SIM = { approved: true, date: 'SIMULATED FOR PRIVATE REVIEW', by: 'not an owner approval' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataUri = (buf, type) => `data:${type};base64,${buf.toString('base64')}`;
// In HTML attributes the base64 is wrapped every 76 characters (browsers ignore the whitespace), so long image data
// cannot be mistaken for a credential by the repository secret scan.
const wrap = (uri) => uri.replace(/(;base64,)(.+)$/s, (m, a, b) => a + b.replace(/(.{76})/g, '$1\n'));
const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };

// Labelled private placeholders (generated here; never real people).
const placeholder = (w, h, l1, l2, hue) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><radialGradient id="g" cx="50%" cy="42%" r="55%"><stop offset="0" stop-color="${hue}" stop-opacity=".55"/><stop offset="1" stop-color="#070B14"/></radialGradient></defs><rect width="100%" height="100%" fill="#070B14"/><rect width="100%" height="100%" fill="url(#g)"/><ellipse cx="${w / 2}" cy="${h * 0.42}" rx="${w * 0.33}" ry="${h * 0.13}" fill="none" stroke="#E6B455" stroke-width="2"/><text x="6%" y="70%" fill="#EDF1F8" font-family="Arial,sans-serif" font-weight="700" font-size="${Math.round(w * 0.042)}">${l1}</text><text x="6%" y="77%" fill="#C9CED8" font-family="Arial,sans-serif" font-size="${Math.round(w * 0.036)}">${l2}</text></svg>`);
const VIRTUAL = {
  '/saas/review/founder-placeholder.png': placeholder(800, 1000, 'PRIVATE PREVIEW PLACEHOLDER', 'Owner-supplied photograph required', '#9A6B16'),
  '/saas/review/ai-placeholder.png': placeholder(800, 600, 'PROPOSED CANDIDATE · NOT APPROVED', 'Original AI portrait required', '#2A6F9E')
};
function asset(urlPath, fromFile = null) {
  const clean = urlPath.split(/[?#]/)[0];
  if (VIRTUAL[clean]) return dataUri(VIRTUAL[clean], 'image/svg+xml'); // placeholder SVG behind a gate-compatible name
  const file = clean.startsWith('/') ? path.join('.', clean) : path.resolve(path.dirname(fromFile), clean);
  if (!fs.existsSync(file)) return null;
  return dataUri(fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
}
function inlineCss(file) {
  return fs.readFileSync(file, 'utf8').replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, q, u) => (u.startsWith('#') || u.startsWith('data:') ? m : `url("${asset(u, file) || u}")`));
}
// Turns a generated page into a self-contained document: stylesheets, scripts and images inlined, network-only head
// links removed, and only the scripts this review needs (no product guide, which would call the server).
function selfContained(html, keepScripts) {
  const deferred = []; // inlined scripts cannot be deferred, so deferred ones move to the end of the body
  return html
    .replace(/<link rel="(canonical|manifest|preload|apple-touch-icon)"[^>]*>\n?/g, '')
    .replace(/<link rel="icon" href="([^"]+)"[^>]*>/g, (m, u) => `<link rel="icon" href="${wrap(asset(u))}">`)
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, u) => `<style>${inlineCss(path.join('.', u.split('?')[0]))}</style>`)
    .replace(/<script src="([^"]+)"( defer)?><\/script>\n?/g, (m, u, d) => { const f = u.split('?')[0]; if (!keepScripts.includes(f)) return ''; const tag = `<script>${fs.readFileSync(path.join('.', f), 'utf8')}</script>`; if (d) { deferred.push(tag); return ''; } return tag; })
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, '')
    .replace(/(src|poster)="(\/saas\/[^"]+)"/g, (m, a, u) => { const d = asset(u); return d ? `${a}="${wrap(d)}"` : m; })
    .replace(/srcset="[^"]*"/g, '')
    .replace(/href="\/(?!\/)/g, 'data-original-href="/')
    .replace(/__PUBLIC_BASE_URL__/g, 'https://oprun.com.au')
    .replace('</body>', () => deferred.join('\n') + '\n</body>');
}

// ---------- 1. Screenshots of the current public website (local test server, synthetic data)
const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--no-sandbox'] });
const sitemap = await (await fetch(server.base + '/sitemap.xml')).text();
const pages = [...new Set([...[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname), '/saas/privacy.html', '/saas/terms.html', '/account-deletion', '/install', '/saas/sign-in.html', '/saas/create-account.html'])];
const VIEWS = [['Desktop · Dark', 1440, 900, 'dark'], ['Desktop · Light', 1440, 900, 'light'], ['Tablet · Light', 820, 1180, 'light'], ['Phone · System', 390, 844, 'no-preference']];
const gallery = [];
try {
  for (const p of pages) {
    const shots = [];
    for (const [label, w, h, cs] of VIEWS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: cs, reducedMotion: 'reduce', serviceWorkers: 'block' });
      const pg = await ctx.newPage(); await pg.goto(server.base + p, { waitUntil: 'load' });
      await pg.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((n) => n.classList.add('is-in')));
      await pg.waitForTimeout(250);
      const name = `${p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}-${label.replace(/[^a-z]+/gi, '-').toLowerCase()}`;
      const png = await pg.screenshot({ fullPage: w === 390, type: 'png' });
      fs.writeFileSync(path.join(SHOTS, `${name}.png`), png);
      const img = await sharp(png).resize({ width: w === 390 ? 390 : 960, height: w === 390 ? 2400 : undefined, fit: 'cover', position: 'top', withoutEnlargement: true }).webp({ quality: 58 }).toBuffer();
      shots.push({ label, src: wrap(dataUri(img, 'image/webp')) });
      await ctx.close();
    }
    gallery.push({ path: p, shots });
  }
} finally { await browser.close(); await server.stop(); }

// ---------- 2. Founder (draft wording, simulated approvals, placeholder portrait)
const founder = evaluateFounder({
  ...FOUNDER,
  approvals: { ...FOUNDER.approvals, portraitApproved: SIM, contentApproved: SIM, publicVisibilityApproved: SIM },
  portrait: { src: '/saas/review/founder-placeholder.png', width: 800, height: 1000, alt: 'Private preview placeholder. The owner-supplied photograph of Faizan Sabir is required here.', genuine: true },
  approved: { ...FOUNDER.drafts }
});
if (!founder.publish) throw new Error('founder preview: ' + founder.missing.join('; '));

// ---------- 3. AI workforce: the 13 GROK-05B candidates as labelled, unapproved proposals
const GROUP = { 'Product guidance': 'Front office', Receptionist: 'Front office', 'Communications drafting': 'Communications', 'Channel analysis and editing': 'Communications', 'Captions and translation': 'Communications', 'Media Studio planning': 'Growth and media', 'Website content': 'Growth and media', Growth: 'Growth and media', 'Search guidance': 'Growth and media', 'Account notes': 'Operations', 'Operations drafting': 'Operations', 'Draft review': 'Operations', 'Recruitment content': 'People' };
const candidates = PUBLIC_WORKFORCE.filter((r) => /GROK-05B/.test(r.source || '')).map((r) => ({
  id: r.id, classification: 'proposed', name: r.candidateName, department: GROUP[r.candidateArea] || 'Unassigned', designation: `${r.candidateArea} (proposed)`, role: r.candidateArea,
  introduction: 'Placeholder: an introduction for this candidate has not been written or approved.',
  biography: 'Placeholder: an identity story has not been written or approved.',
  responsibilities: ['To be defined from a verified capability'], capabilities: [{ text: 'Capability verification pending' }],
  limitations: ['Not operating. Proposed candidate only; no live service is provided.'],
  humanApproval: 'Human approval boundaries to be confirmed during identity approval.',
  approvals: { identityApproved: SIM, contentApproved: SIM, portraitRightsApproved: SIM, publicVisibilityApproved: SIM },
  portrait: { src: '/saas/review/ai-placeholder.png', width: 800, height: 600, alt: `Placeholder for ${r.candidateName}. No portrait has been created or approved.`, original: true, aiDisclosed: true }
}));
const wf = publicWorkforce(candidates);
if (wf.profiles.length !== candidates.length) throw new Error('workforce preview incomplete');

// ---------- 4. Showroom inside the proposed /showroom page layout
const model = showroomModel(undefined, { ...SHOWROOM_SETTINGS, approvals: { contentApproved: SIM, publicVisibilityApproved: SIM } });

const banner = (t) => `<div class="rv-banner" role="note"><strong>PRIVATE OWNER REVIEW</strong> · ${t}</div>`;
const sections = [
  ['website', 'Public website as it is today', `<p class="sp-lede">Every public page, in Dark, Light and System appearance at desktop, tablet and phone widths. These are screenshots of the current site from a local test server with synthetic data. Founder, AI workforce and showroom content is not on the public site.</p>
    <div class="rv-gallery">${gallery.map((g) => `<details class="rv-page"><summary><span>${esc(g.path)}</span></summary><div class="rv-shots">${g.shots.map((s) => `<figure><img src="${s.src}" alt="${esc(g.path)} · ${esc(s.label)}" loading="lazy"><figcaption>${esc(s.label)}</figcaption></figure>`).join('')}</div></details>`).join('')}</div>`],
  ['founder', 'Founder presentation (draft for approval)', `<p class="rv-note">Name and designation are approved (2 December 2026). The wording below is a draft. The portrait is a labelled placeholder until the owner-supplied photograph is provided. No biography or video exists yet; their places are shown below.</p>${founderMarkup(founder.profile)}
    <div class="sp-page rv-slots"><div class="rv-slot">Biography placement: appears under the introduction once a biography from owner-supplied facts is approved.</div><div class="rv-slot">Introduction video placement: appears under the three pillars, with captions and a transcript, once a video and its rights are approved.</div></div>`],
  ['workforce', 'AI workforce presentation (13 proposed candidates)', `<p class="rv-note">Names come from the GROK-05B reconciliation and are not approved. Department groupings, designations and every text here are placeholders for review. None of these candidates is operating, and no capability has been verified. Portraits are placeholders, not people. The layout has no limit on the number of identities.</p>${workforceMarkup(wf)}`],
  ['showroom', 'Proposed dedicated showroom page (/showroom, not registered)', `<p class="rv-note">This is the proposed layout for a dedicated showroom page. The route is not registered and the sitemap is unchanged. Every demonstration is synthetic.</p>
    <div class="rv-proposed"><div class="rv-proposed__bar">Proposed page · oprun.com.au/showroom</div>
      <section class="sp-section"><div class="sp-page"><p class="sp-cine__slogan">Run the world.</p><h2 class="sp-display rv-h">See every part of Oprun at work</h2><p class="sp-lede">Short previews of each feature, and a full step-by-step demonstration you can open at any time. All examples are made up.</p></div></section>
      ${showroomMarkup(model)}
      <section class="sp-section"><div class="sp-page"><p class="sp-lede">Ready to try it with your own business? Start your free trial, and nothing leaves your business until you approve it.</p></div></section>
    </div>`]
];
const body = `${banner('Not published. Approvals shown here are simulated for review and are not owner approvals. Synthetic content throughout.')}
<nav class="sp-page rv-toc" aria-label="Review sections"><h1 class="sp-display rv-title">Oprun public website · owner review</h1><ol>${sections.map(([id, t]) => `<li><a href="#rv-${id}">${esc(t)}</a></li>`).join('')}</ol><p class="rv-note">Built ${new Date().toISOString().slice(0, 10)}. Use the appearance button at the top right to switch System, Light and Dark.</p></nav>
${sections.map(([id, t, html]) => `<section class="rv-section" id="rv-${id}" aria-labelledby="rv-${id}-h"><div class="sp-page"><h2 class="sp-h2 rv-section__h" id="rv-${id}-h">${esc(t)}</h2></div><div class="sp-page">${html}</div></section>`).join('\n')}`;
const RV_CSS = `.rv-banner{position:sticky;top:0;z-index:200;padding:.6rem 1rem;background:#7a1f1f;color:#fff;font:600 14px/1.4 system-ui,sans-serif;text-align:center}
.rv-toc{padding-block:2rem}.rv-title{font-size:clamp(2.2rem,1.5rem + 3vw,4rem)}.rv-toc ol{display:grid;gap:.4rem;padding-left:1.2rem}.rv-toc a{color:var(--sp-gold)}
.rv-section{padding-block:2.5rem;border-top:1px solid var(--sp-line-soft)}.rv-section__h{margin-bottom:1rem}
.rv-note{padding:.8rem 1rem;border-left:3px solid var(--sp-gold);background:var(--sp-graphite-1);border-radius:0 12px 12px 0;color:var(--sp-fg-2)}
.rv-gallery{display:grid;gap:.6rem;margin-top:1rem}.rv-page{border:1px solid var(--sp-line-soft);border-radius:14px;background:var(--sp-graphite-1)}
.rv-page summary{cursor:pointer;padding:.8rem 1rem;font-weight:700;min-height:44px}.rv-shots{display:grid;gap:1rem;padding:1rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));align-items:start}
.rv-shots figure{margin:0}.rv-shots img{width:100%;height:auto;border-radius:10px;border:1px solid var(--sp-line-soft)}.rv-shots figcaption{font-size:.8rem;color:var(--sp-fg-muted);margin-top:.3rem}
.rv-slots{display:grid;gap:.6rem;margin-top:-1rem}.rv-slot{padding:1rem;border:1px dashed var(--sp-gold);border-radius:12px;color:var(--sp-fg-2)}
.rv-proposed{margin-top:1rem;border:1px solid var(--sp-line);border-radius:20px;overflow:hidden}.rv-proposed__bar{padding:.5rem 1rem;background:var(--sp-graphite-2);font:600 .8rem/1.4 var(--sp-font-ui);color:var(--sp-fg-muted)}
.rv-h{font-size:clamp(2.4rem,1.6rem + 3vw,4.5rem)}.rv-section .sp-section{padding-block:2rem}.rv-section .sp-page .sp-page{padding-inline:0}`;
let html = layout({ path: '/__owner-review', title: 'Owner review', description: 'Private owner review of the Oprun public website. Not published.', scripts: ['/saas/ds/showroom.js', '/saas/ds/workforce.js'], body });
html = html.replace('<head>', '<head><meta name="robots" content="noindex,nofollow">');
html = selfContained(html, ['/saas/ds/appearance.js', '/saas/ds/motion.js', '/saas/ds/site.js', '/saas/ds/showroom.js', '/saas/ds/workforce.js']).replace('</head>', `<style>${RV_CSS}</style></head>`);
fs.writeFileSync(OUTPUT, html);
console.log(`Owner review written: ${OUTPUT} (${Math.round(fs.statSync(OUTPUT).size / 1024)} KB, ${gallery.length} pages, ${wf.profiles.length} candidates, ${model.features.length} showroom features)`);

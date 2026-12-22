// HTML templates for the public website. Pure functions that return strings; no runtime framework.
import { SITE, NAV, PLANS, DOMAINS, INDUSTRIES, SCENARIOS, FAQ, HELP, RECEPTIONIST_CALL, INTEGRATIONS, SECURITY, FOUNDER, PUBLIC_WORKFORCE } from './content.mjs';
import fs from 'node:fs';
import { evaluateFounder, publicWorkforce } from './workforce.mjs';
import { showroomModel } from './showroom.mjs';

const BASE = '__PUBLIC_BASE_URL__';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id, cls = 'sp-icon') => `<svg class="${cls}" aria-hidden="true"><use href="/saas/ds/icons.svg#${id}"/></svg>`;
const V = '20261203.web04';
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const ORG = { '@type': 'Organization', '@id': `${BASE}/#organization`, name: SITE.name, url: `${BASE}/`, logo: `${BASE}/saas/oprun-icon-512.png` };
const faqLd = (items) => ({ '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const crumbs = (trail) => ({ '@type': 'BreadcrumbList', itemListElement: trail.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${BASE}${path}` })) });
// Service logos come from the same CC0 simple-icons set the workspace uses (saas/brand-icons.js), only to identify the
// service being connected.
const BRAND = (() => { try { const src = fs.readFileSync(new URL('../../saas/brand-icons.js', import.meta.url), 'utf8'); return JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1)).icons; } catch { return {}; } })();
const brandMark = (name) => { const b = BRAND[name]; return b ? `<svg class="sp-int__logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="${esc(b.hex)}" d="${esc(b.path)}"/></svg>` : ''; };
const offers = () => PLANS.map((p) => ({ '@type': 'Offer', name: p.name, price: String(p.price), priceCurrency: 'AUD', description: 'Monthly plan price, plus GST.' }));

export function page({ path, title, seoTitle = null, description, body, graph = [], scripts = [], current = path, bodyClass = '' }) {
  // T-050: search titles between 20 and 60 characters; a page can give a longer search title than its short name.
  const fullTitle = path === '/' ? `${SITE.name}: ${SITE.tagline}` : `${seoTitle || title} | ${SITE.name}`;
  return `<!doctype html>
<html lang="en-AU" data-theme="dark" data-appearance-default="dark"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${BASE}${path}">
<meta name="theme-color" content="#070B14">
${path === '/' ? '<link rel="preload" as="image" href="/saas/media/signature/earth-640.webp" media="(max-width:640px)" fetchpriority="high"><link rel="preload" as="image" href="/saas/media/signature/earth-1440.avif" type="image/avif" media="(min-width:641px)" fetchpriority="high">\n' : ''}<script src="/saas/ds/appearance.js?v=${V}"></script>
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${BASE}${path}">
<meta property="og:image" content="${BASE}/saas/oprun-icon-512.png">
<meta property="og:locale" content="en_AU">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/saas/oprun-icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/saas/oprun-icon-192.png">
<link rel="manifest" href="/saas/manifest.webmanifest">
<link rel="preload" href="/saas/fonts/bodoni-moda-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/saas/fonts/manrope-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/saas/ds/tokens.css?v=${V}">
<link rel="stylesheet" href="/saas/ds/components.css?v=${V}">
<link rel="stylesheet" href="/saas/ds/site.css?v=${V}">
<link rel="stylesheet" href="/saas/brand-presence.css?v=${V}">
<link rel="stylesheet" href="/saas/ds/cinematic.css?v=20261207.central140">
<link rel="stylesheet" href="/saas/ds/lux-site.css?v=central256">
<link rel="stylesheet" href="/saas/ds/layout.css?v=20261209.256">
<script src="/saas/ds/motion.js?v=${V}" defer></script>
${scripts.map((s) => `<script src="${s}" defer></script>`).join('\n')}
<script src="/saas/ds/site.js?v=${V}.180" defer></script>
${ld({ '@context': 'https://schema.org', '@graph': [ORG, ...graph] })}
</head>
<body class="sp-site ${bodyClass}">
<a class="sp-skip" href="#main">Skip to content</a>
${nav(current)}
<main id="main" tabindex="-1">
${body}
</main>
${footer()}
</body>
</html>
`;
}

function nav(current) {
  const link = (n) => `<li><a href="${n.href}"${current === n.href || (n.href !== '/' && current.startsWith(n.href + '/')) ? ' aria-current="page"' : ''}>${esc(n.label)}</a></li>`;
  return `<header class="sp-nav" data-nav>
  <div class="sp-nav__inner">
    <a class="sp-brand" href="/"><img src="/saas/oprun-icon-34.webp" srcset="/saas/oprun-icon-34.webp 1x, /saas/oprun-icon-68.webp 2x, /saas/oprun-icon-102.webp 3x" alt="" width="34" height="34"><span class="sp-brand__lockup"><span>${esc(SITE.name)}</span><span class="sp-brand__slogan" aria-hidden="true">RUN THE WORLD.</span></span></a>
    <nav aria-label="Main"><ul class="sp-nav__links" id="sp-nav-links">${NAV.map(link).join('')}<li class="sp-nav__signin"><a href="/saas/sign-in.html">Sign in</a></li></ul></nav>
    <div class="sp-nav__actions">
      <button class="sp-appearance" type="button" data-appearance-toggle aria-label="Appearance: System. Change appearance"><span class="sp-appearance__glyph" aria-hidden="true"></span><span data-appearance-label>System</span></button>
      <a class="sp-btn sp-btn--ghost" href="/saas/sign-in.html">Sign in</a>
      <a class="sp-btn sp-btn--primary" href="/start">Start free trial</a>
      <button class="sp-btn sp-btn--quiet sp-nav__toggle" type="button" aria-expanded="false" aria-controls="sp-nav-links" data-nav-toggle><span class="sp-visually-hidden">Menu</span>${icon('menu')}</button>
    </div>
  </div>
</header>`;
}

function footer() {
  const col = (title, links) => `<div><h2>${esc(title)}</h2><ul>${links.map(([l, h]) => `<li><a href="${h}">${esc(l)}</a></li>`).join('')}</ul></div>`;
  return `<footer class="sp-footer">
  <div class="sp-page">
    <div class="sp-footer__grid">
      <div><a class="sp-brand" href="/"><img src="/saas/oprun-icon-34.webp" srcset="/saas/oprun-icon-34.webp 1x, /saas/oprun-icon-68.webp 2x, /saas/oprun-icon-102.webp 3x" alt="" width="34" height="34" loading="lazy">${esc(SITE.name)}</a><p style="margin-top:var(--sp-3);max-width:32ch"><strong>${esc(SITE.tagline)}</strong> The AI office manager for Australian service businesses. Prices in AUD, plus GST.</p></div>
      ${col('Product', [['Features', '/features'], ['AI receptionist', '/receptionist'], ['Pricing', '/pricing'], ['Integrations', '/integrations'], ['Install Oprun', '/install'], ['Example scenarios', '/stories']])}
      ${col('Industries', INDUSTRIES.map((i) => [i.name, `/for/${i.slug}`]))}
      ${col('Help', [['Help centre', '/help'], ['Product answers', '/saas/answers.html'], ['Contact us', '/contact'], ['Sign in', '/saas/sign-in.html']])}
      ${col('Trust', [['Security', '/security'], ['Trust centre', '/saas/trust-center.html'], ['Privacy', '/saas/privacy.html'], ['Account deletion', '/account-deletion'], ['Terms', '/saas/terms.html'], ['Complaints', '/saas/complaints.html'], ['Subprocessors', '/saas/subprocessors.html']])}
    </div>
    <hr class="sp-rule" style="margin-block:var(--sp-6) var(--sp-4)">
    <p>© <span data-year>2026</span> Oprun. ${esc(SITE.tagline)}</p>
    <p class="sp-footer__slogan">Oprun — RUN THE WORLD.</p>
  </div>
</footer>`;
}

const cta = (headline = 'Start with your own business', text = `Try every feature free for ${SITE.trialDays} days. Choose a plan when you are ready.`) => `<section class="sp-section sp-cta" aria-labelledby="cta-title">
  <div class="sp-page sp-stage sp-cta__stage" data-reveal>
    <h2 class="sp-h2" id="cta-title">${esc(headline)}</h2>
    <p class="sp-lede">${esc(text)}</p>
    <div class="sp-actions"><a class="sp-btn sp-btn--primary sp-btn--lg" href="/start">Start free trial</a><a class="sp-btn sp-btn--ghost sp-btn--lg" href="/contact">Talk to us</a></div>
  </div>
</section>`;

const faqList = (items, id = 'faq') => `<div class="sp-faqs" id="${id}">${items.map(([q, a]) => `<details class="sp-faq"><summary>${esc(q)}</summary><div class="sp-faq__body"><p>${esc(a)}</p></div></details>`).join('')}</div>`;

const posterSvg = () => `<svg class="sp-hero3d__poster" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs><radialGradient id="pg" cx="68%" cy="48%" r="38%"><stop offset="0" stop-color="var(--sp-gold)" stop-opacity=".22"/><stop offset="1" stop-color="var(--sp-gold)" stop-opacity="0"/></radialGradient></defs>
  <rect width="1200" height="700" fill="url(#pg)"/>
  <g fill="none" stroke="var(--sp-cyan)" stroke-opacity=".45" stroke-width="1.5">
    <path d="M150 170 C 380 160, 520 260, 640 350"/><path d="M110 340 C 330 330, 500 330, 640 350"/><path d="M160 520 C 380 500, 520 420, 640 350"/><path d="M300 110 C 470 140, 560 250, 640 350"/>
  </g>
  <g fill="none" stroke="var(--sp-gold)" stroke-opacity=".5" stroke-width="1.5"><path d="M700 350 C 860 300, 960 210, 1110 170"/><path d="M700 350 C 880 350, 980 360, 1130 360"/><path d="M700 350 C 860 420, 980 500, 1100 540"/></g>
  <g fill="none" stroke="var(--sp-cyan)" stroke-width="2"><rect x="128" y="150" width="36" height="36" rx="4"/><rect x="88" y="322" width="36" height="36" rx="4"/><rect x="140" y="502" width="36" height="36" rx="4"/><rect x="282" y="92" width="36" height="36" rx="4"/></g>
  <ellipse cx="660" cy="350" rx="26" ry="70" fill="none" stroke="var(--sp-gold)" stroke-width="3"/>
  <g transform="translate(780 260) rotate(8)" fill="none" stroke="var(--sp-gold)" stroke-width="2"><rect width="180" height="180" rx="6"/><path d="M0 0l40-30h180l-40 30M180 180l40-30V-30"/></g>
  <circle cx="872" cy="352" r="22" fill="var(--sp-gold)" fill-opacity=".85"/>
  <circle cx="420" cy="230" r="7" fill="var(--sp-cyan)"/><circle cx="520" cy="335" r="7" fill="var(--sp-cyan)"/><circle cx="980" cy="230" r="7" fill="var(--sp-gold)"/>
</svg>`;

// WEB-01/WEB-02 prepared sections. They render only from profiles that passed every gate in workforce.mjs, so no
// unverified founder title, portrait, AI identity or claim can reach the public site. The markup functions are exported
// for the synthetic preview check (scripts/web02-preview.mjs), which never writes into saas/site/.
const media = (v, id, label) => v ? `<figure class="sp-intro-video" data-intro-video>
      <video id="${id}-video" src="${esc(v.src)}"${v.poster ? ` poster="${esc(v.poster)}"` : ''} controls playsinline preload="none" aria-describedby="${id}-transcript-title"><track kind="captions" src="${esc(v.captions)}" srclang="${esc(v.lang.slice(0, 2))}" label="English captions" default></video>
      <figcaption><details class="sp-transcript"><summary id="${id}-transcript-title">Read the transcript of ${esc(label)}</summary><div class="sp-transcript__body">${esc(v.transcript).split(/\n{2,}/).map((x) => `<p>${x}</p>`).join('')}</div></details></figcaption>
    </figure>` : '';
const img = (p, cls, eager = false) => `<img class="${cls}" src="${esc(p.src)}" alt="${esc(p.alt)}" width="${p.width}" height="${p.height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;

export function founderMarkup(f) {
  if (!f) return '';
  return `
<section class="sp-section sp-founder-wrap" id="founder" aria-labelledby="founder-title">
  <div class="sp-page sp-founder">
    <div class="sp-founder__frame" data-reveal>${img(f.portrait, 'sp-founder__portrait')}<span class="sp-founder__human">Founder</span></div>
    <div class="sp-founder__copy" data-reveal>
      <p class="sp-cine__slogan">Meet the founder</p>
      <h2 class="sp-h2" id="founder-title">${esc(f.name)}</h2>
      <p class="sp-founder__role">${esc(f.designation)}, ${esc(f.company)}</p>
      <p class="sp-lede">${esc(f.introduction)}</p>
      ${f.biography ? `<p>${esc(f.biography)}</p>` : ''}
      <dl class="sp-founder__pillars">
        <div><dt>Vision</dt><dd>${esc(f.vision)}</dd></div>
        <div><dt>Mission</dt><dd>${esc(f.mission)}</dd></div>
        <div><dt>RUN THE WORLD.</dt><dd>${esc(f.philosophy)}</dd></div>
      </dl>
      ${media(f.video, 'founder', `${f.name}'s introduction`)}
      <p class="sp-footer__slogan">${esc(f.closing)}</p>
    </div>
  </div>
</section>`;
}

const STATUS_CLASS = { verified_ai: 'is-live', provider_dependent: 'is-provider', configured_inactive: 'is-off', proposed: 'is-proposed' };
const profileMarkup = (p) => `<article class="sp-ai-profile" id="ai-${esc(p.id)}" aria-labelledby="ai-${esc(p.id)}-name">
        <div class="sp-ai-profile__media">${img(p.portrait, 'sp-ai-profile__portrait')}<span class="sp-ai-profile__disclosure">AI identity · illustrated portrait</span></div>
        <div class="sp-ai-profile__body">
          <p class="sp-ai-status ${STATUS_CLASS[p.classification]}"><span>${esc(p.status)}</span>${p.provider ? `<span class="sp-ai-status__provider">${esc(p.provider)}</span>` : ''}</p>
          <h3 class="sp-h3" id="ai-${esc(p.id)}-name">${esc(p.name)}</h3>
          <p class="sp-ai-profile__role">${esc(p.designation || p.role)} · ${esc(p.department)}</p>
          <p>${esc(p.introduction)}</p>
          <details class="sp-ai-profile__more"><summary>Full profile</summary>
            <p>${esc(p.biography)}</p>
            <h4>Responsibilities</h4><ul>${p.responsibilities.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            <h4>${p.capabilitiesVerified ? 'What it can do today' : 'Planned abilities (not available yet)'}</h4><ul>${p.capabilities.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            ${p.designation ? `<h4>Role</h4><p>${esc(p.role)}</p>` : ''}${p.limitations ? `<h4>Limits</h4><ul>${p.limitations.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            <h4>Your approval</h4><p>${esc(p.humanApproval)}</p>
            <p class="sp-ai-profile__note">${esc(p.statusNote)}</p>
          </details>
          ${media(p.video, `ai-${p.id}`, `${p.name}'s introduction`)}
        </div>
      </article>`;

export function workforceMarkup(wf) {
  if (!wf || !wf.profiles.length) return '';
  const many = wf.departments.length > 1;
  return `
<section class="sp-section sp-workforce-wrap" id="ai-workforce" aria-labelledby="workforce-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal><h2 class="sp-h2" id="workforce-title">Your AI workforce</h2><p class="sp-lede">Each AI identity has a clear role and a clear limit. Anything that leaves your business still waits for a person to approve it.</p></div>
    <div data-workforce>
      ${many ? `<div class="sp-tabs sp-dept-tabs" role="tablist" aria-label="Departments">${wf.departments.map((d, i) => `<button type="button" role="tab" id="dept-tab-${d.slug}" aria-controls="dept-panel-${d.slug}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-dept-tab>${esc(d.name)} <span class="sp-dept-count">${d.profiles.length}</span></button>`).join('')}</div>` : ''}
      ${wf.departments.map((d, i) => `<div class="sp-dept-panel"${many ? ` role="tabpanel" id="dept-panel-${d.slug}" aria-labelledby="dept-tab-${d.slug}" tabindex="0"${i ? ' hidden' : ''}` : ''}>
      ${many ? '' : `<h3 class="sp-dept-title">${esc(d.name)}</h3>`}<div class="sp-ai-grid">${d.profiles.map(profileMarkup).join('\n      ')}</div>
      </div>`).join('\n      ')}
    </div>
  </div>
</section>`;
}

const FOUNDER_PUBLIC = evaluateFounder(FOUNDER).profile;
const WORKFORCE_PUBLIC = publicWorkforce(PUBLIC_WORKFORCE);
function founderSection() { return founderMarkup(FOUNDER_PUBLIC); }
function workforceSection() { return workforceMarkup(WORKFORCE_PUBLIC); }
// WEB-03 Interactive Product Showroom. Rendered only from features that passed showroom.mjs, and only once the owner
// has approved its content and public visibility. Every demonstration is synthetic text in the page: no API calls,
// no real data, nothing sent, saved, booked or charged. Exported for the synthetic preview check.
const actorClass = (a) => `is-${a.toLowerCase()}`;
const stepsMarkup = (steps) => steps.map((st, i) => `<li class="sp-show-step ${actorClass(st.actor)}${st.approval ? ' is-approval' : ''}" data-show-step${i ? ' hidden' : ''}><span class="sp-show-step__actor">${esc(st.actor)}</span><span class="sp-show-step__text">${esc(st.text)}</span>${st.approval ? '<span class="sp-show-step__gate">Waits for your approval</span>' : ''}</li>`).join('');
const demoMarkup = (f, total, index) => `<article class="sp-show-demo" id="demo-${f.id}" aria-labelledby="demo-${f.id}-title" data-show-demo="${f.id}" hidden>
      <p class="sp-show-demo__cat">${esc(f.categoryName)} · ${index + 1} of ${total}</p>
      <h3 class="sp-h2" id="demo-${f.id}-title" tabindex="-1">${esc(f.title)}</h3>
      <p class="sp-lede">${esc(f.description)}</p>
      <div class="sp-show-demo__grid">
        <div>
          <div class="sp-show-sim" aria-labelledby="demo-${f.id}-sim">
            <p class="sp-show-sim__label" id="demo-${f.id}-sim">Synthetic demonstration · made-up example, not real customer data or recorded activity</p>
            <ol class="sp-show-steps" data-show-steps>${stepsMarkup(f.workflow)}</ol>
            <div class="sp-show-sim__nav"><button class="sp-btn sp-btn--ghost" type="button" data-step-prev disabled>Previous step</button><span data-step-count aria-live="polite">Step 1 of ${f.workflow.length}</span><button class="sp-btn sp-btn--primary" type="button" data-step-next>Next step</button></div>
          </div>
          ${f.video ? `<figure class="sp-intro-video"><video src="${esc(f.video.src)}"${f.video.poster ? ` poster="${esc(f.video.poster)}"` : ''} controls playsinline preload="none"><track kind="captions" src="${esc(f.video.captions)}" srclang="en" label="English captions" default></video><figcaption><details class="sp-transcript"><summary>Read the transcript</summary><div class="sp-transcript__body"><p>${esc(f.video.transcript)}</p></div></details></figcaption></figure>` : '<p class="sp-show-demo__novideo">A recorded video for this feature has not been approved yet, so this demonstration is interactive text.</p>'}
        </div>
        <div>
          <h4>What is built</h4><p>${esc(f.capability)}</p>
          <dl class="sp-show-status">
            <div><dt>Engineering</dt><dd>${esc(f.status.engineering)}</dd></div>
            <div><dt>Setup</dt><dd>${f.status.setup.map(esc).join('<br>')}</dd></div>
            <div><dt>Outside services</dt><dd>${esc(f.status.provider)}</dd></div>
            <div><dt>Release</dt><dd>${esc(f.status.release)}</dd></div>
          </dl>
          ${f.limitations.length ? `<h4>Good to know</h4><ul>${f.limitations.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <p><a class="sp-link" href="${esc(f.link.href)}">${esc(f.link.label)}</a></p>
        </div>
      </div>
    </article>`;

export function showroomMarkup(m) {
  if (!m || !m.features.length) return '';
  const names = Object.fromEntries(m.categories);
  const fs = m.features.map((f) => ({ ...f, categoryName: names[f.category] }));
  const n = fs.length;
  return `
<section class="sp-section sp-showroom-wrap" id="showroom" aria-labelledby="showroom-title" data-showroom data-seconds="${m.previewSeconds}">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal><h2 class="sp-h2" id="showroom-title">See Oprun at work</h2><p class="sp-lede">Short previews of every feature, and a full step-by-step demonstration of each. All examples are made up: nothing is sent, saved or charged.</p></div>
    <div class="sp-show-cats" role="group" aria-label="Feature categories">
      <button type="button" class="sp-chip" data-show-cat="all" aria-pressed="true">All <span class="sp-dept-count">${n}</span></button>
      ${m.categories.map(([k, name]) => `<button type="button" class="sp-chip" data-show-cat="${k}" aria-pressed="false">${esc(name)} <span class="sp-dept-count">${fs.filter((f) => f.category === k).length}</span></button>`).join('\n      ')}
    </div>
    <div class="sp-show-stage" role="region" aria-roledescription="carousel" aria-label="Feature previews" data-show-stage hidden>
      <div class="sp-show-slides">
        ${fs.map((f, i) => `<div class="sp-show-slide" role="group" aria-roledescription="slide" aria-label="${esc(f.title)}" id="show-slide-${f.id}" data-show-slide="${f.id}" data-cat="${f.category}"${i ? ' hidden' : ''}>
          <div class="sp-show-slide__copy"><p class="sp-show-slide__cat">${esc(f.categoryName)}</p><h3 class="sp-show-slide__title">${esc(f.title)}</h3><p>${esc(f.summary)}</p>
            <button type="button" class="sp-btn sp-btn--primary" data-show-open="${f.id}">Open full demonstration</button></div>
          <div class="sp-show-slide__screen" aria-hidden="true"><span class="sp-show-tag">Synthetic preview</span><ol>${f.workflow.slice(0, 3).map((st) => `<li class="${actorClass(st.actor)}"><b>${esc(st.actor)}</b> ${esc(st.text)}</li>`).join('')}</ol></div>
        </div>`).join('\n        ')}
      </div>
      <div class="sp-show-controls">
        <button type="button" class="sp-show-btn" data-show-prev aria-label="Previous feature">‹</button>
        <button type="button" class="sp-show-btn sp-show-btn--play" data-show-toggle aria-label="Pause previews">Pause</button>
        <button type="button" class="sp-show-btn" data-show-next aria-label="Next feature">›</button>
        <span class="sp-show-counter" data-show-counter>1 of ${n}</span>
        <label class="sp-show-timing">Preview time <select data-show-seconds><option value="manual">Off / Manual</option>${m.previewChoices.map((c) => `<option value="${c}"${c === m.previewSeconds ? ' selected' : ''}>${c} seconds</option>`).join('')}</select></label>
      </div>
      <div class="sp-show-bar" aria-hidden="true"><span data-show-bar></span></div>
      <ol class="sp-show-dots" aria-label="Choose a feature preview">${fs.map((f, i) => `<li data-show-dot-item="${f.id}"><button type="button" data-show-dot="${f.id}" aria-label="${esc(f.title)}"${i ? '' : ' aria-current="true"'}></button></li>`).join('')}</ol>
      <p class="sp-visually-hidden" aria-live="polite" data-show-live></p>
    </div>
    <ul class="sp-show-index">
      ${fs.map((f) => `<li class="sp-show-card" data-show-card="${f.id}" data-cat="${f.category}"><p class="sp-show-slide__cat">${esc(f.categoryName)}</p><h3 class="sp-h3">${esc(f.title)}</h3><p>${esc(f.summary)}</p><p class="sp-show-card__state">${esc(f.status.engineering)}</p><div class="sp-show-card__actions"><button type="button" class="sp-btn sp-btn--ghost" data-show-open="${f.id}" hidden>Open demonstration</button><a class="sp-link" href="${esc(f.link.href)}">${esc(f.link.label)}</a></div></li>`).join('\n      ')}
    </ul>
    <dialog class="sp-show-dialog" aria-label="Feature demonstration" data-show-dialog>
      <div class="sp-show-dialog__bar"><span class="sp-show-tag">Synthetic demonstration</span><button type="button" class="sp-show-btn" data-show-close aria-label="Close demonstration">Close</button></div>
      ${fs.map((f, i) => demoMarkup(f, n, i)).join('\n      ')}
    </dialog>
  </div>
</section>`;
}
const SHOWROOM_MODEL = showroomModel();
function showroomSection() { return SHOWROOM_MODEL.publish ? showroomMarkup(SHOWROOM_MODEL) : ''; }

/* ----------------------------------------------------------------- pages */
// CENTRAL-157: replaceable graphical asset slots. Replace a file under /saas/media with the same name and size
// family to swap artwork without changing markup (see saas/media/SLOTS.md).
const INDUSTRY_PHOTO = { trades: 'trades', clinics: 'clinic', retail: 'retail', cleaning: 'cleaning' };
function industryPhoto(slug) {
  if (slug === 'agencies') return '<span class="lx-industry__media" aria-hidden="true"><img src="/saas/media/signature/central-640.webp" alt="" width="640" height="320" loading="lazy" decoding="async"></span>';
  const k = INDUSTRY_PHOTO[slug];
  if (!k) return '';
  if (['trades', 'retail'].includes(k)) return `<span class="lx-industry__media" aria-hidden="true"><img src="/saas/media/cinematic/${k}.webp" alt="" width="508" height="508" loading="lazy" decoding="async"></span>`;
  return `<span class="lx-industry__media" aria-hidden="true" data-asset-slot="industry-${k}"><img src="/saas/media/industry/${k}-800.webp" alt="" width="800" height="400" loading="lazy" decoding="async"></span>`;
}

function cinematicAIArtwork() {
  return `<section class="sp-section lx-ai-editorial" aria-labelledby="lx-ai-art-title"><div class="sp-page lx-ai-editorial__grid"><div><p class="lx-eyebrow">OPRUN AI</p><h2 class="sp-h2" id="lx-ai-art-title">Intelligence with human oversight.</h2><p class="sp-lede">Explore the existing AI tools and approval workflows.</p><a class="sp-btn sp-btn--ghost" href="/features/ai">Explore AI tools</a></div><div class="lx-ai-editorial__art"><img src="/saas/media/cinematic/ai-orb.webp" alt="" width="508" height="508" loading="lazy" decoding="async"><figure><img src="/saas/media/cinematic/receptionist.webp" alt="" width="508" height="508" loading="lazy" decoding="async"><figcaption>Illustrative AI character</figcaption></figure><figure><img src="/saas/media/cinematic/office-assistant.webp" alt="" width="508" height="508" loading="lazy" decoding="async"><figcaption>Illustrative AI character</figcaption></figure></div></div></section>`;
}
function recordedProductTours() {
  const tours = [
    ['oprun-overview', 'OPRUN product overview', 'See the homepage, real product views and available AI tools.'],
    ['command-centre', 'Command Centre walkthrough', 'Open the Command Centre to review business priorities and authorised operational shortcuts.'],
    ['finance', 'Finance walkthrough', 'Open Finance to review recorded activity, the profit trend and the breakdown of costs.'],
  ];
  return `<div class="lx-recorded-tours">${tours.map(([key,title,summary]) => `
    <details class="lx-recorded-tour">
      <summary>${esc(title)}</summary>
      <video controls playsinline preload="none" aria-label="${esc(title)}">
        <source src="/saas/media/demos/${key}.webm" type="video/webm">
        <source src="/saas/media/demos/${key}.mp4" type="video/mp4">
        <track kind="captions" src="/saas/media/demos/${key}.vtt" srclang="en" label="English" default>
      </video>
      <p>${esc(summary)} The recording uses synthetic data and has no audio.</p>
    </details>`).join('')}
    </div>`;
  // CENTRAL-201: the feature reel is built around the retired arrow-ring mark and is withdrawn until it is re-edited with
  // the approved logo; saas/oprun-reel.mp4 is preserved unchanged.
}

// CENTRAL-251: the reference homepage composition (934-937) as one dense band under the hero, built only from existing
// product screens, routes and industry artwork. No statistics, testimonials or performance claims.
function homeShowcase() {
  const films = [
    ['#brand-film', '/saas/media/brand/oprun-globe-poster-960.webp', 'Brand film', 'RUN THE WORLD.'],
    ['#product', '/saas/media/product/command-centre-720.webp', 'Command Centre', 'Recorded walkthrough'],
    ['#product', '/saas/media/product/finance-desktop.webp', 'Finance', 'Recorded walkthrough'],
    ['#demo', '/saas/media/cinematic/ai-orb.webp', 'Oprun guide', 'Ask it by text or voice'],
    ['/receptionist', '/saas/media/cinematic/receptionist.webp', 'AI Receptionist', 'Add-on for missed calls']
  ];
  const caps = [
    ['spark', 'AI assistance', 'Drafts for your approval', '/features/ai'],
    ['briefcase', 'Business workspaces', 'Jobs, quotes and invoices', '/features'],
    ['phone', 'Calling', 'Dialler, logs and contacts', '/features/communications'],
    ['wallet', 'Money', 'Invoices, payments, reports', '/features/money'],
    ['users', 'People', 'Workers, rosters and roles', '/features/people'],
    ['chart', 'Growth', 'Website, search and campaigns', '/features/growth'],
    ['shield', 'Approval controls', 'Nothing sends without you', '/security']
  ];
  const industries = [
    ['/for/trades', 'trades', 'Trades'], ['/for/cleaning', 'cleaning', 'Cleaning'], ['/for/clinics', 'clinic', 'Clinics'],
    ['/for/retail', 'retail', 'Retail'], ['/for/agencies', 'professional', 'Agencies'], ['/for', 'transport', 'All industries']
  ];
  const prompts = ['Create a quote for a full-site clean', 'Schedule the job for Monday', 'Draft the invoice after completion', 'Summarise this month’s payments'];
  return `
<section class="lx-home-band" aria-label="Oprun at a glance">
  <div class="sp-page lx-home-band__grid">
    <div class="lx-hb lx-hb--films">
      <div class="lx-hb__head"><span class="lx-hb__play">${icon('play')}</span><div><h2>See Oprun in action</h2><p>Short recordings of the working product with synthetic data.</p></div></div>
      <ul class="lx-hb__films">${films.map(([href, img, t, d]) => `<li><a href="${href}"><img src="${img}" alt="" width="240" height="135" loading="lazy" decoding="async"><span><strong>${esc(t)}</strong><small>${esc(d)}</small></span></a></li>`).join('')}</ul>
    </div>
    <ul class="lx-hb lx-hb--caps" aria-label="What Oprun covers">${caps.map(([ic, t, d, href]) => `<li><a href="${href}">${icon(ic)}<strong>${esc(t)}</strong><small>${esc(d)}</small></a></li>`).join('')}</ul>
    <div class="lx-hb lx-hb--ai">
      <img class="lx-hb__orb" src="/saas/media/cinematic/ai-orb.webp" alt="" width="160" height="160" loading="lazy" decoding="async">
      <div><p class="lx-eyebrow">Meet</p><h2>Oprun AI</h2><p>Your business assistant for enquiries, quotes, jobs, finance and marketing. It prepares; you approve.</p><a class="sp-btn sp-btn--primary" href="#demo">Try the guide</a></div>
      <ul class="lx-hb__prompts" aria-label="Example requests">${prompts.map((t) => `<li>${icon('spark')}${esc(t)}</li>`).join('')}</ul>
    </div>
    <div class="lx-hb lx-hb--mobile">
      <div><h2>Mobile-first operations</h2><p>The whole workspace in your pocket.</p>
        <ul class="sp-checks">${['Jobs, quotes and invoices', 'Business calling from the keypad', 'Team and schedule in real time', 'Reports and notifications'].map((t) => `<li>${icon('check')}${esc(t)}</li>`).join('')}</ul>
        <a class="sp-btn sp-btn--ghost" href="/install">Install the app</a></div>
      <img class="lx-hb__phone" src="/saas/media/product/finance-phone.webp" alt="Oprun Finance on a phone" width="390" height="612" loading="lazy" decoding="async">
    </div>
    <div class="lx-hb lx-hb--industries">
      <div class="lx-hb__row-head"><h2>Industry-ready workspaces</h2><a href="/for">All industries</a></div>
      <ul>${industries.map(([href, img, t]) => `<li><a href="${href}"><img src="/saas/media/industry/${img}-thumb.webp" alt="" width="480" height="300" loading="lazy" decoding="async"><span>${esc(t)}</span></a></li>`).join('')}</ul>
    </div>
    <div class="lx-hb lx-hb--pricing">
      <span class="lx-hb__tag">${icon('wallet')}</span><div><h2>Flexible pricing</h2><p>Plans for solo operators, growing teams and larger organisations. From A$49 a month, plus GST.</p></div>
      <a class="sp-btn sp-btn--primary" href="/pricing">View plans</a>
    </div>
    <div class="lx-hb lx-hb--lockup"><img src="/saas/media/brand/oprun-lockup-343.webp" srcset="/saas/media/brand/oprun-lockup-343.webp 343w, /saas/media/brand/oprun-lockup-686.webp 686w" sizes="300px" alt="OPRUN — RUN THE WORLD." width="343" height="403" loading="lazy" decoding="async"></div>
  </div>
</section>`;
}

function productShowcase() {
  const shots = [
    ['command-centre', 'Command Centre', 'Work, money and the next decisions on one screen.', '/features/ai'],
    ['finance', 'Profit and payments', 'Invoices, payments and collection at a glance.', '/features/money'],
    ['phone', 'On your phone', 'Home, Work, Call, AI and More, one thumb away.', '/install']
  ];
  return `
<section class="sp-section lx-show" id="product" aria-labelledby="product-title">
  <div class="lx-show__sky" aria-hidden="true" data-asset-slot="showcase-horizon"></div>
  <div class="sp-page">
    <div class="sp-section-head lx-show__head" data-reveal>
      <p class="lx-eyebrow">The product</p>
      <h2 class="sp-h2" id="product-title">One workspace. <em>Every screen.</em></h2>
      <p class="sp-lede">Explore the working Command Centre, Finance and the mobile workspace.</p>
    </div>

    ${recordedProductTours()}
    <ul class="lx-thumbs" aria-label="Product tours">
      ${shots.map(([k, t, d, href]) => `<li><a class="lx-thumb" href="${href}"><span class="lx-thumb__img" data-asset-slot="thumb-${k}"><img src="/saas/media/product/${k === 'phone' ? 'finance-phone' : k + '-desktop'}.webp" alt="" width="${k === 'phone' ? 390 : 1440}" height="${k === 'phone' ? 612 : 900}" loading="lazy" decoding="async"></span><span class="lx-thumb__text"><strong>${esc(t)}</strong><span>${esc(d)}</span></span></a></li>`).join('')}
    </ul>
  </div>
</section>`;
}

export function home() {
  const storySteps = [
    ['call', '7:02', 'A call you could not take', 'You are on the tools. The receptionist add-on answers, takes the details and creates an enquiry.'],
    ['draft', '7:05', 'A reply is drafted', 'Oprun writes a reply from the enquiry and your services, then waits.'],
    ['approve', '7:40', 'You approve it on the train', 'Read it, change a word if you like, and approve. Only then does it send.'],
    ['book', '10:15', 'The quote is accepted', 'A booking is proposed and the worker you pick is checked for work rights and licences.'],
    ['done', '3:30', 'The job is finished', 'Before and after photos are saved to the job; the invoice is drafted from the quote.'],
    ['paid', '3:45', 'Paid before you leave', 'The customer pays by QR on their phone. The profit for the job updates.']
  ];
  const body = `
<section class="sp-hero sp-hero--film sp-hero--cinematic" aria-labelledby="hero-title">
  <div class="sp-cine__sky" aria-hidden="true"></div>
  <picture class="lx-signature-earth" aria-hidden="true">
    <source media="(max-width:640px)" srcset="/saas/media/signature/earth-640.webp">
    <source media="(min-width:641px)" type="image/avif" srcset="/saas/media/signature/earth-1440.avif">
    <img src="/saas/media/signature/earth-1440.webp" width="1440" height="720" alt="" fetchpriority="high">
  </picture>
  <div class="sp-page sp-hero__inner sp-cine">
    <div class="sp-hero__copy sp-cine__copy">
      <h1 class="sp-display" id="hero-title">RUN THE WORLD.</h1>
      <p class="sp-hero__approve">You approve.</p>
      <p class="sp-lede">Manage customers, jobs and finances in one workspace. AI can help prepare drafts for review.</p>
      <div class="sp-actions">
        <a class="sp-btn sp-btn--primary sp-btn--lg" href="/start">Start your ${SITE.trialDays}-day free trial</a>
        <a class="sp-btn sp-btn--ghost sp-btn--lg" href="#product">Watch a walkthrough</a>
      </div>
      <p class="sp-hero__note">Plans from A$49 a month, plus GST.</p>
      <ul class="sp-cine__proof" aria-label="How Oprun works">
        <li>Nothing sends without your approval</li>
        <li>Built for Australian service businesses</li>
      </ul>
    </div>
    <div class="lx-hero-product">
    <div class="lx-devices lx-hero-devices" aria-label="Oprun on desktop, tablet and phone">
      <figure class="lx-laptop" data-asset-slot="product-desktop">
        <div class="lx-laptop__screen"><picture><source media="(max-width:700px)" srcset="/saas/media/product/command-centre-720.webp"><img src="/saas/media/product/command-centre-desktop.webp" alt="Oprun Command Centre on a laptop: booked work, invoiced, payments and outstanding totals, a revenue chart and quick actions" width="1440" height="900" srcset="/saas/media/product/command-centre-720.webp 720w, /saas/media/product/command-centre-desktop.webp 1440w" sizes="(max-width:1100px) 48vw, 640px" decoding="async"></picture></div>
        <div class="lx-laptop__base" aria-hidden="true"></div>
      </figure>
      <figure class="lx-tablet" data-asset-slot="product-tablet"><img src="/saas/media/product/command-centre-tablet.webp" alt="Oprun Command Centre on a tablet" width="834" height="1112" loading="lazy" decoding="async"></figure>
      <figure class="lx-phone" data-asset-slot="product-phone"><img src="/saas/media/product/command-centre-phone.webp" alt="Oprun Command Centre on a phone" width="390" height="612" loading="lazy" decoding="async"></figure>
    </div>
      <p class="lx-hero-note">Actual Oprun screens with synthetic data</p>
    </div>
  </div>
</section>
${homeShowcase()}
<section class="sp-section lx-film-section" id="brand-film" aria-labelledby="lx-film-title">
  <div class="sp-page lx-film-layout">
    <div><h2 class="sp-h2" id="lx-film-title">RUN THE WORLD.</h2><p class="sp-lede">The Oprun brand film</p></div>
    <div class="sp-cine__stage">
      <video class="lx-brand-film" controls playsinline preload="none" data-film-poster="/saas/media/brand/oprun-globe-poster-960.webp" aria-label="OPRUN — RUN THE WORLD.">
        <source src="/saas/media/demos/oprun-brand.webm" type="video/webm">
        <source src="/saas/media/demos/oprun-brand.mp4" type="video/mp4">
        <track kind="captions" src="/saas/media/demos/oprun-brand.vtt" srclang="en" label="English" default>
      </video>
    </div>
  </div>
</section>
${productShowcase()}
${cinematicAIArtwork()}
${founderSection()}${workforceSection()}${showroomSection()}

<section class="sp-section sp-demo" id="demo" aria-labelledby="demo-title">
  <div class="sp-page sp-split">
    <div class="sp-section-head">
      <h2 class="sp-h2" id="demo-title">Ask it what your mornings are like</h2>
      <p class="sp-lede">This is the same product guide that sits inside Oprun. Ask anything about how it would work for your business.</p>
      <ul class="sp-checks">
        <li>${icon('check')}Answers in plain language, by text or voice</li>
        <li>${icon('check')}Explains what needs your approval and why</li>
        <li>${icon('check')}Never asks for passwords or card numbers</li>
      </ul>
    </div>
    <div class="sp-glass sp-chat" data-ai-demo data-reveal>
      <div class="sp-chat__head"><span class="sp-chat__avatar" aria-hidden="true"><span><img src="/saas/oprun-mark.svg" alt="" width="30" height="30"></span></span><div><strong>Oprun guide</strong><span class="sp-chat__status"><span class="sp-live" data-ai-live></span><span data-ai-state>Ready</span></span></div><button class="sp-btn sp-btn--quiet sp-chat__speak" type="button" data-ai-speak aria-pressed="false" aria-label="Read answers aloud" title="Read answers aloud">${icon('speaker')}</button></div>
      <div class="sp-chat__log" data-ai-log role="log" aria-live="polite" aria-relevant="additions">
        <div class="sp-msg sp-msg--ai"><p>Hello. Ask me how Oprun would handle a missed call, a quote, a new worker or getting paid.</p></div>
      </div>
      <div class="sp-chat__prompts" data-ai-prompts>
        <button type="button" class="sp-chip">What happens when I miss a call?</button>
        <button type="button" class="sp-chip">How do approvals work?</button>
        <button type="button" class="sp-chip">Can my workers see prices?</button>
      </div>
      <form class="sp-chat__form" data-ai-form>
        <label class="sp-visually-hidden" for="ai-q">Your question</label>
        <input id="ai-q" name="q" autocomplete="off" maxlength="400" placeholder="Ask about your business day" required>
        <button class="sp-btn sp-btn--quiet sp-chat__mic" type="button" data-ai-mic aria-pressed="false" aria-label="Speak your question" title="Speak your question" hidden>${icon('mic')}</button>
        <button class="sp-btn sp-btn--primary" type="submit" aria-label="Send question">${icon('send')}</button>
      </form>
    </div>
  </div>
</section>

<section class="sp-section sp-story-wrap" aria-labelledby="story-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal>
      <h2 class="sp-h2" id="story-title">One Tuesday, handled</h2>
      <p class="sp-lede">Scroll through a day. The illustrative previews show how the workspace follows the day.</p>
    </div>
    <div class="sp-story" data-story data-active="call">
      <ol class="sp-story__steps">
        ${storySteps.map(([id, time, title, text], index) => `<li class="sp-story__step" data-step="${id}"><time>${time}</time><h3 class="sp-h3">${esc(title)}</h3><p class="sp-muted">${esc(text)}</p><div class="sp-story__compact"><small>Illustrative workspace preview</small><div>${icon(['phone','spark','check','calendar','briefcase','check'][index])}<strong>${esc(title)}</strong></div></div></li>`).join('')}
      </ol>
      <div class="sp-story__device" aria-hidden="true">
        <div class="sp-device" data-parallax="0.04">
          <div class="sp-device__screen">
            <div class="sp-device__bar"><span></span><span></span><span></span><b>Today</b></div>
            <div class="sp-feed">
              <div class="sp-feed__item" data-feed="call" data-state="hidden"><span class="sp-feed__icon">${icon('phone')}</span><div><div class="sp-feed__title">Missed call, 0412 *** 118</div><div class="sp-feed__meta">Hot water system not working, Fremantle</div></div><span class="sp-chip sp-chip--ai">Enquiry</span></div>
              <div class="sp-feed__item" data-feed="draft" data-state="hidden"><span class="sp-feed__icon">${icon('spark')}</span><div><div class="sp-feed__title">Reply drafted</div><div class="sp-feed__meta">"Thanks Priya, we can come tomorrow at 8am…"</div></div><span class="sp-chip sp-chip--gate">Needs you</span></div>
              <div class="sp-feed__item" data-feed="approve" data-state="hidden"><span class="sp-feed__icon">${icon('check')}</span><div><div class="sp-feed__title">Approved and sent</div><div class="sp-feed__meta">by you, 7:40am</div></div><span class="sp-chip sp-chip--good">Sent</span></div>
              <div class="sp-feed__item" data-feed="book" data-state="hidden"><span class="sp-feed__icon">${icon('calendar')}</span><div><div class="sp-feed__title">Booking proposed, Thu 8:00</div><div class="sp-feed__meta">Sam: work rights and licence current</div></div><span class="sp-chip sp-chip--gate">Confirm</span></div>
              <div class="sp-feed__item" data-feed="done" data-state="hidden"><span class="sp-feed__icon">${icon('briefcase')}</span><div><div class="sp-feed__title">Job complete, 4 photos</div><div class="sp-feed__meta">Invoice INV-1042 drafted, A$680</div></div><span class="sp-chip sp-chip--gate">Send</span></div>
              <div class="sp-feed__item" data-feed="paid" data-state="hidden"><span class="sp-feed__icon">${icon('wallet')}</span><div><div class="sp-feed__title">Paid by QR, A$680</div><div class="sp-feed__meta">Job profit A$412</div></div><span class="sp-chip sp-chip--good">Paid</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

${workflowDemo()}

<section class="sp-section" aria-labelledby="domains-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal>
      <h2 class="sp-h2" id="domains-title">Everything an office does, in one place</h2>
      <p class="sp-lede">Six parts that share one set of records, so nothing is typed twice.</p>
    </div>
    <ul class="sp-domain-list" data-reveal-group>
      ${DOMAINS.map((d) => `<li data-reveal><a class="sp-domain" href="/features/${d.slug}"><span class="sp-domain__icon">${icon(d.icon, 'sp-icon sp-icon--lg')}</span><span><strong>${esc(d.name)}</strong><span class="sp-muted">${esc(d.title)}</span></span>${icon('arrow')}</a></li>`).join('')}
    </ul>
  </div>
</section>

<section class="sp-section sp-compliance" aria-labelledby="compliance-title">
  <div class="sp-page sp-split">
    <div data-reveal>
      <h2 class="sp-h2" id="compliance-title">Know who can legally work before you book them</h2>
      <p class="sp-lede" style="margin-top:var(--sp-4)">Record work rights, VEVO results and licence expiry dates for every worker. Oprun shows who is eligible before you offer a job, and reminds you before anything lapses.</p>
      <div class="sp-actions" style="margin-top:var(--sp-5)"><a class="sp-btn sp-btn--ghost" href="/features/people">How compliance works</a></div>
    </div>
    <div class="sp-roster sp-glass" data-reveal aria-label="Example worker eligibility">
      ${[['Sam Taylor', 'Licence current to Mar 2027', 'good', 'Eligible'], ['Ana Ruiz', 'Visa conditions recorded, 20 h/week', 'gate', 'Check hours'], ['Lee Chen', 'White card expires in 12 days', 'gate', 'Renew soon']].map(([n, m, t, s]) => `<div class="sp-roster__row"><span class="sp-roster__avatar" aria-hidden="true">${n.split(' ').map((x) => x[0]).join('')}</span><div><strong>${n}</strong><span class="sp-muted sp-small">${m}</span></div><span class="sp-chip sp-chip--${t}">${s}</span></div>`).join('')}
      <p class="sp-small sp-muted">Example names.</p>
    </div>
  </div>
</section>

<section class="sp-section" aria-labelledby="industries-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal><h2 class="sp-h2" id="industries-title">Made for businesses that work on site</h2></div>
    <div class="sp-industry-row" data-reveal-group>
      ${INDUSTRIES.map((i) => `<a class="sp-card sp-card--lit sp-industry lx-industry" href="/for/${i.slug}" data-reveal>${industryPhoto(i.slug)}${icon(i.icon, 'sp-icon sp-icon--lg')}<strong>${esc(i.name)}</strong><span class="sp-muted sp-small">${esc(i.pains[0])}</span></a>`).join('')}
    </div>
  </div>
</section>

${pricingSection(true)}

${storiesSection(true)}

<section class="sp-section" aria-labelledby="faq-title">
  <div class="sp-page sp-split sp-split--top">
    <div class="sp-section-head"><h2 class="sp-h2" id="faq-title">Questions owners ask first</h2><p class="sp-lede">More in the <a href="/help">help centre</a>.</p></div>
    ${faqList(FAQ)}
  </div>
</section>

${newsletter()}
${cta()}`;
  return page({ path: '/', title: SITE.tagline, description: 'The AI office manager for Australian service businesses: enquiries, quotes, jobs, invoices and staff compliance in one place, with you approving what goes out.', body, scripts: ['/saas/product-guide.js?v=20261111.1', ...(WORKFORCE_PUBLIC.departments.length > 1 ? [`/saas/ds/workforce.js?v=${V}`] : []), ...(SHOWROOM_MODEL.publish ? [`/saas/ds/showroom.js?v=${V}`] : [])], graph: [{ '@type': 'WebSite', name: SITE.name, url: `${BASE}/` }, { '@type': 'SoftwareApplication', name: SITE.name, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', offers: offers() }, faqLd(FAQ)] });
}

function workflowDemo() {
  const flows = {
    missed: ['Missed call', [['phone', 'Call answered by the receptionist add-on', 'ai'], ['spark', 'Enquiry created and reply drafted', 'ai'], ['gate', 'You approve the reply', 'gate'], ['send', 'Reply sent by SMS', 'done']]],
    quote: ['Quote accepted', [['check', 'Customer accepts the quote', 'ai'], ['calendar', 'Booking proposed from availability', 'ai'], ['users', 'Worker eligibility checked', 'ai'], ['gate', 'You confirm the booking', 'gate'], ['message', 'Customer and worker notified', 'done']]],
    finished: ['Job finished', [['briefcase', 'Worker marks the job complete with photos', 'ai'], ['spark', 'Invoice drafted from the quote and materials', 'ai'], ['gate', 'You send the invoice', 'gate'], ['wallet', 'Customer pays by link or QR', 'done']]]
  };
  return `<section class="sp-section sp-flow" aria-labelledby="flow-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal>
      <h2 class="sp-h2" id="flow-title">Try the approval gate</h2>
      <p class="sp-lede">Pick something that happens in your week. Oprun does the work up to the gold gate, then waits for you.</p>
    </div>
    <div class="sp-stage sp-flow__stage" data-flow>
      <div class="sp-tabs" role="tablist" aria-label="Choose a situation">
        ${Object.entries(flows).map(([k, [label]], i) => `<button type="button" role="tab" id="flow-tab-${k}" aria-controls="flow-panel-${k}" aria-selected="${i === 0}" data-flow-tab="${k}">${label}</button>`).join('')}
      </div>
      ${Object.entries(flows).map(([k, [, steps]], i) => `<div class="sp-flow__panel" role="tabpanel" id="flow-panel-${k}" aria-labelledby="flow-tab-${k}"${i ? ' hidden' : ''} data-flow-panel="${k}">
        <ol class="sp-flow__steps">${steps.map(([ic, text, kind]) => `<li class="sp-flow__step" data-kind="${kind}">${icon(ic)}<span>${esc(text)}</span></li>`).join('')}</ol>
        <div class="sp-flow__controls"><button type="button" class="sp-btn sp-btn--primary" data-flow-approve disabled>Approve</button><button type="button" class="sp-btn sp-btn--quiet" data-flow-reset>Start again</button><span class="sp-flow__status" data-flow-status aria-live="polite"></span></div>
      </div>`).join('')}
    </div>
  </div>
</section>`;
}

function pricingSection(preview = false) {
  return `<section class="sp-section" id="pricing" aria-labelledby="pricing-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal>
      <h2 class="sp-h2" id="pricing-title">${preview ? 'One price per business, not per seat' : 'Simple plans. Change any time.'}</h2>
      <p class="sp-lede">Every plan starts with a ${SITE.trialDays}-day free trial. Prices are in AUD and exclude GST.</p>
    </div>
    <div class="sp-plans" data-reveal-group>
      ${PLANS.map((p) => `<article class="sp-card sp-plan${p.featured ? ' sp-plan--featured' : ''}" data-reveal data-plan="${p.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:var(--sp-3)"><h3 class="sp-h3">${p.name}</h3>${p.featured ? '<span class="sp-chip sp-chip--gate">Most chosen</span>' : ''}</div>
        <p class="sp-muted sp-small">${esc(p.summary)}</p>
        <p class="sp-plan__price"><span data-plan-price>A$${p.price}</span> <small>a month, plus GST</small></p>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <a class="sp-btn ${p.featured ? 'sp-btn--primary' : 'sp-btn--ghost'}" href="/saas/create-account.html?plan=${p.id}">Start with ${p.name}</a>
      </article>`).join('')}
    </div>
    ${preview ? '<p class="sp-center" style="margin-top:var(--sp-5)"><a href="/pricing">Compare plans and add-ons</a></p>' : ''}
  </div>
</section>`;
}

function storiesSection(preview = false) {
  return `<section class="sp-section" aria-labelledby="stories-title">
  <div class="sp-page">
    <div class="sp-section-head" data-reveal>
      <h2 class="sp-h2" id="stories-title">${preview ? 'What a week with Oprun looks like' : 'Stories and example scenarios'}</h2>
      <p class="sp-lede">We are onboarding our first businesses now. Real customer stories appear here once they have agreed to share them; until then, these are labelled examples.</p>
    </div>
    <div class="sp-testimonials" data-testimonials hidden></div>
    <div class="sp-cols" data-reveal-group>
      ${SCENARIOS.map((s) => `<article class="sp-card sp-scenario" data-reveal><span class="sp-chip">Example scenario</span><h3 class="sp-h3">${esc(s.title)}</h3><p class="sp-muted">${esc(s.body)}</p><a href="/for/${s.industry}">For ${esc(INDUSTRIES.find((i) => i.slug === s.industry).name.toLowerCase())}</a></article>`).join('')}
    </div>
  </div>
</section>`;
}

function newsletter() {
  return `<section class="sp-section sp-section--tight" aria-labelledby="news-title">
  <div class="sp-page sp-news sp-glass">
    <div><h2 class="sp-h3" id="news-title">Product updates, a few times a year</h2><p class="sp-muted sp-small">New features and plan changes. Unsubscribe any time.</p></div>
    <form class="sp-news__form" data-newsletter novalidate>
      <div class="sp-field"><label for="news-email">Work email</label><input id="news-email" name="email" type="email" autocomplete="email" required></div>
      <button class="sp-btn sp-btn--primary" type="submit">Subscribe</button>
      <p class="sp-form-status" data-status role="status"></p>
    </form>
  </div>
</section>`;
}

export function features() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page">
  <h1 class="sp-h1">What Oprun does</h1>
  <p class="sp-lede" style="margin-top:var(--sp-4)">Six parts of running a service business, sharing one set of records. Each one does the work and leaves the decisions to you.</p>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-chapters">
  ${DOMAINS.map((d, i) => `<article class="sp-chapter" id="${d.slug}" data-reveal>
    <div class="sp-chapter__index" aria-hidden="true">${icon(d.icon, 'sp-icon sp-icon--lg')}</div>
    <div><h2 class="sp-h2">${esc(d.name)}</h2><p class="sp-lede" style="margin-top:var(--sp-3)">${esc(d.lede)}</p>
    <ul class="sp-chapter__list">${d.blocks.map(([t]) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p class="sp-gate-line">${icon('gate')}${esc(d.approval)}</p>
    <a class="sp-btn sp-btn--ghost" href="/features/${d.slug}">More about ${esc(d.name.toLowerCase())}</a></div>
  </article>`).join('')}
</div></section>
${cta()}`;
  return page({ path: '/features', title: 'Features', seoTitle: 'Features for Australian service businesses', description: 'Customers and work, money, communications, growth, people and compliance, and AI with human approval: everything Oprun does for an Australian service business.', body, graph: [crumbs([['Home', '/'], ['Features', '/features']])] });
}

export function domainPage(d) {
  const body = `
<section class="sp-section sp-pagehead" data-domain="${esc(d.slug)}"><div class="sp-page sp-split">
  <div><p class="sp-crumbs"><a href="/features">Features</a> / ${esc(d.name)}</p><h1 class="sp-h1">${esc(d.title)}</h1><p class="sp-lede" style="margin-top:var(--sp-4)">${esc(d.lede)}</p>
  <div class="sp-actions" style="margin-top:var(--sp-5)"><a class="sp-btn sp-btn--primary sp-btn--lg" href="/start">Start free trial</a></div></div>
  <div class="sp-stage sp-domain-hero" aria-hidden="true" data-parallax="0.05">${icon(d.icon, 'sp-icon sp-domain-hero__icon')}</div>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page">
  <div class="sp-cols" data-reveal-group>${d.blocks.map(([t, x]) => `<article class="sp-card" data-reveal><h2 class="sp-h3">${esc(t)}</h2><p class="sp-muted" style="margin-top:var(--sp-3)">${esc(x)}</p></article>`).join('')}</div>
  <p class="sp-gate-line sp-gate-line--wide" data-reveal>${icon('gate')}${esc(d.approval)}</p>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-split sp-split--top"><div class="sp-section-head"><h2 class="sp-h2">Questions</h2></div>${faqList(d.faq)}</div></section>
${cta()}`;
  return page({ path: `/features/${d.slug}`, current: '/features', title: d.name, seoTitle: d.name.length < 12 ? `${d.name} features for service businesses` : null, description: d.lede, body, graph: [crumbs([['Home', '/'], ['Features', '/features'], [d.name, `/features/${d.slug}`]]), faqLd(d.faq)] });
}

export function industriesIndex() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Built for businesses that work on site</h1><p class="sp-lede" style="margin-top:var(--sp-4)">The same workspace, set up for how your industry runs its day.</p></div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-cols" data-reveal-group>
  ${INDUSTRIES.map((i) => `<a class="sp-card sp-card--lit sp-industry sp-industry--tall lx-industry" href="/for/${i.slug}" data-reveal>${industryPhoto(i.slug)}${icon(i.icon, 'sp-icon sp-icon--lg')}<strong>${esc(i.name)}</strong><span class="sp-muted">${esc(i.title)}</span></a>`).join('')}
</div></section>
${cta()}`;
  return page({ path: '/for', title: 'Industries', seoTitle: 'Industries Oprun is built for', description: 'Oprun for trades, allied health and clinics, retail, agencies and cleaning businesses in Australia.', body, graph: [crumbs([['Home', '/'], ['Industries', '/for']])] });
}

export function industryPage(i) {
  const body = `
<section class="sp-section sp-pagehead" data-industry="${esc(i.slug)}"><div class="sp-page sp-split">
  <div><p class="sp-crumbs"><a href="/for">Industries</a> / ${esc(i.name)}</p><h1 class="sp-h1">${esc(i.title)}</h1><p class="sp-lede" style="margin-top:var(--sp-4)">${esc(i.lede)}</p>
  <div class="sp-actions" style="margin-top:var(--sp-5)"><a class="sp-btn sp-btn--primary sp-btn--lg" href="/start">Start free trial</a><a class="sp-btn sp-btn--ghost sp-btn--lg" href="/contact">Talk to us</a></div></div>
  <div class="sp-glass sp-pains lx-industry-feature" data-reveal>${industryPhoto(i.slug)}<h2 class="sp-h3">Sound familiar?</h2><ul>${i.pains.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page">
  <div class="sp-section-head"><h2 class="sp-h2">A day with Oprun</h2></div>
  <ol class="sp-timeline" data-reveal-group>${i.day.map(([t, x]) => `<li data-reveal><time>${esc(t)}</time><p>${esc(x)}</p></li>`).join('')}</ol>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page"><div class="sp-section-head"><h2 class="sp-h2">The parts you will use most</h2></div>
  <ul class="sp-domain-list">${DOMAINS.slice(0, 5).map((d) => `<li><a class="sp-domain" href="/features/${d.slug}"><span class="sp-domain__icon">${icon(d.icon, 'sp-icon sp-icon--lg')}</span><span><strong>${esc(d.name)}</strong><span class="sp-muted">${esc(d.title)}</span></span>${icon('arrow')}</a></li>`).join('')}</ul>
</div></section>
${cta(`Try it on your own ${i.name.toLowerCase()} business`)}`;
  return page({ path: `/for/${i.slug}`, current: '/for', title: i.name, seoTitle: i.name.length < 12 ? `${i.name}: your AI office manager` : null, description: i.lede, body, graph: [crumbs([['Home', '/'], ['Industries', '/for'], [i.name, `/for/${i.slug}`]])] });
}

export function pricing() {
  const rows = [['Business users', '3', '10', '25'], ['Customers, enquiries, quotes and jobs', 'Yes', 'Yes', 'Yes'], ['Inbox, email centre and team chat', 'Yes', 'Yes', 'Yes'], ['Invoices, payment links, tap-to-pay QR', 'Yes', 'Yes', 'Yes'], ['AI drafts with approval', 'Core', 'Expanded', 'Higher limits'], ['Workforce compliance', 'Basic', 'Full', 'Full'], ['Job eligibility checks', 'No', 'Yes', 'Yes'], ['Individual staff permissions', 'No', 'No', 'Yes'], ['Storage', 'Standard', 'Expanded', 'High'], ['Discount on usage add-on packs', 'None', '25%', '50%']];
  const pf = [['Is GST included?', 'No. Prices are in AUD and GST is added on your invoice.'], ['What happens after the trial?', 'Choose a plan to keep going. Your records are kept either way.'], ['What are usage add-on packs?', 'Extra storage, AI requests and similar usage you can add when you need it. Professional saves 25% and Premium saves 50% on packs.'], ['Is the AI receptionist included?', 'It is an add-on, priced by usage and switched on once your number is set up.']];
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Pricing</h1><p class="sp-lede" style="margin-top:var(--sp-4)">One monthly price per business. Start free for ${SITE.trialDays} days.</p></div></section>
${pricingSection(false)}
<section class="sp-section sp-section--tight"><div class="sp-page">
  <h2 class="sp-h2" style="margin-bottom:var(--sp-5)">Compare plans</h2>
  <div class="sp-table-wrap" tabindex="0" role="region" aria-label="Plan comparison"><table class="sp-table"><thead><tr><th scope="col">Feature</th>${PLANS.map((p) => `<th scope="col">${p.name}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-split sp-split--top"><div class="sp-section-head"><h2 class="sp-h2">Pricing questions</h2></div>${faqList(pf)}</div></section>
${cta()}`;
  return page({ path: '/pricing', title: 'Pricing', seoTitle: 'Pricing and plans with a 14-day free trial', description: 'Oprun plans: Starter A$49, Professional A$99 and Premium A$149 a month, plus GST, with a 14-day free trial.', body, graph: [crumbs([['Home', '/'], ['Pricing', '/pricing']]), { '@type': 'Product', name: SITE.name, offers: offers() }, faqLd(pf)] });
}

export function receptionist() {
  const rf = [['Is the receptionist included in every plan?', 'It is an add-on, priced by usage, and switched on for your business once your number is set up.'], ['Does it make decisions for me?', 'No. It takes details and requests bookings. Bookings and replies wait for your approval.'], ['Can callers reach me directly?', 'Yes. Genuine urgent calls can be transferred to you without your private number ever being shown.']];
  const body = `
<section class="sp-section sp-pagehead sp-rx-head"><div class="sp-page sp-split">
  <div><h1 class="sp-h1">A receptionist that never puts anyone on hold</h1><p class="sp-lede" style="margin-top:var(--sp-4)">The AI receptionist add-on answers your business number, takes the details, offers times from your availability and texts you a summary. Bookings wait for your approval.</p>
  <div class="sp-actions" style="margin-top:var(--sp-5)"><a class="sp-btn sp-btn--primary sp-btn--lg" href="/contact?topic=receptionist">Ask about the add-on</a></div></div>
  ${callPlayer()}
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-cols" data-reveal-group>
  ${[['clock', 'Answers every call', 'Including after hours and when you are on the tools.'], ['message', 'Takes the right details', 'Name, suburb, what is wrong and how urgent it is, in a natural conversation.'], ['calendar', 'Offers real times', 'From your availability, as a booking request you approve.'], ['shield', 'Keeps your number private', 'Urgent calls can be transferred to you without revealing your private number.']].map(([ic, t, x]) => `<article class="sp-card" data-reveal>${icon(ic, 'sp-icon sp-icon--lg')}<h2 class="sp-h3" style="margin-top:var(--sp-3)">${t}</h2><p class="sp-muted" style="margin-top:var(--sp-2)">${x}</p></article>`).join('')}
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-split sp-split--top"><div class="sp-section-head"><h2 class="sp-h2">Receptionist questions</h2></div>${faqList(rf)}</div></section>
${cta('Hear it answer your own number', 'Tell us about your calls and we will set up the receptionist add-on with you.')}`;
  return page({ path: '/receptionist', title: 'AI receptionist', description: 'The Oprun AI receptionist add-on answers your business calls, takes details, offers times and texts you a summary. Bookings wait for your approval.', body, graph: [crumbs([['Home', '/'], ['AI receptionist', '/receptionist']]), faqLd(rf)] });
}

function callPlayer() {
  return `<div class="sp-stage sp-call" data-call>
    <div class="sp-call__head"><span class="sp-chat__avatar" aria-hidden="true"><span><img src="/saas/oprun-mark.svg" alt="" width="30" height="30"></span></span><div><strong>Sample call</strong><span class="sp-muted sp-small">Harbour Plumbing is an example business</span></div>
      <button type="button" class="sp-btn sp-btn--primary" data-call-play aria-pressed="false">${icon('play')}<span>Play sample call</span></button></div>
    <div class="sp-wave" aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
    <ol class="sp-call__lines" data-call-lines aria-live="polite" tabindex="0" aria-label="Call transcript">
      ${RECEPTIONIST_CALL.map(([who, text], i) => `<li class="sp-line sp-line--${who}" data-line="${i}"${i ? ' hidden' : ''}><b>${who === 'ai' ? 'Receptionist' : who === 'caller' ? 'Caller' : 'In your workspace'}</b><span>${esc(text)}</span></li>`).join('')}
    </ol>
    <button type="button" class="sp-btn sp-btn--quiet sp-small" data-call-all>Show the whole transcript</button>
  </div>`;
}

export function integrations() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Integrations</h1><p class="sp-lede" style="margin-top:var(--sp-4)">Connect the accounts your business already uses. Each business connects its own accounts, and anything that posts, sends or pays waits for your approval.</p></div></section>
${INTEGRATIONS.map((g) => `<section class="sp-section sp-section--tight" aria-labelledby="int-${g.icon}"><div class="sp-page">
  <h2 class="sp-h2 sp-int__group" id="int-${g.icon}">${icon(g.icon, 'sp-icon')}${esc(g.name)}</h2>
  <ul class="sp-int" data-reveal-group>${g.items.map(([name, text, logos]) => `<li class="sp-card sp-int__item" data-reveal><div class="sp-int__head">${logos.map(brandMark).join('') || `<span class="sp-int__tile">${icon(g.icon, 'sp-icon')}</span>`}<h3 class="sp-h3">${esc(name)}</h3></div><p class="sp-muted">${esc(text)}</p></li>`).join('')}</ul>
</div></section>`).join('')}
<section class="sp-section sp-section--tight"><div class="sp-page"><p class="sp-small sp-muted">Service names and logos belong to their owners and are shown only to identify the service you connect. Each connection needs that service's own account and permissions.</p></div></section>
${cta('Connect your own accounts', `Try every integration free for ${SITE.trialDays} days.`)}`;
  return page({ path: '/integrations', title: 'Integrations', seoTitle: 'Integrations and connected apps', description: 'Connect Facebook, Instagram, WhatsApp, Gmail, Google Business Profile, YouTube, Stripe, PayPal, Zoom and more. Anything that goes out waits for your approval.', body, graph: [crumbs([['Home', '/'], ['Integrations', '/integrations']])] });
}

export function security() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Security</h1><p class="sp-lede" style="margin-top:var(--sp-4)">How Oprun keeps your business, your customers and your staff safe. The full detail is in the <a href="/saas/trust-center.html">Trust centre</a>.</p></div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-cols" data-reveal-group>
  ${SECURITY.map(([ic, t, x]) => `<article class="sp-card" data-reveal>${icon(ic, 'sp-icon sp-icon--lg')}<h2 class="sp-h3" style="margin-top:var(--sp-3)">${esc(t)}</h2><p class="sp-muted" style="margin-top:var(--sp-2)">${esc(x)}</p></article>`).join('')}
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-glass sp-launch">
  <div><h2 class="sp-h3">Read more or raise a concern</h2><p class="sp-muted">The Trust centre, privacy policy and list of subprocessors explain how data is handled. Security concerns can be reported confidentially.</p></div>
  <div class="sp-actions"><a class="sp-btn sp-btn--primary" href="/saas/trust-center.html">Trust centre</a><a class="sp-btn sp-btn--ghost" href="/saas/subprocessors.html">Subprocessors</a><a class="sp-btn sp-btn--ghost" href="/saas/complaints.html">Report a concern</a></div>
</div></section>
${cta()}`;
  return page({ path: '/security', title: 'Security', seoTitle: 'Security and data protection', description: 'How Oprun protects your business: approval before anything leaves, separate business data, staff permissions, secure sign-in, encrypted keys and an action log.', body, graph: [crumbs([['Home', '/'], ['Security', '/security']])] });
}

export function stories() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Stories</h1><p class="sp-lede" style="margin-top:var(--sp-4)">How businesses use Oprun. Customer stories are published only with the customer's written agreement.</p></div></section>
${storiesSection(false)}
<section class="sp-section sp-section--tight"><div class="sp-page sp-glass sp-launch">
  <div><h2 class="sp-h3">Be one of our launch customers</h2><p class="sp-muted">Launch customers get help setting up and a direct line to the people building Oprun.</p></div>
  <a class="sp-btn sp-btn--primary" href="/contact?topic=launch">Talk to us</a>
</div></section>
${cta()}`;
  return page({ path: '/stories', title: 'Stories and example scenarios', description: 'How Australian service businesses can run their office with Oprun: real customer stories once published, and clearly labelled example scenarios.', body, graph: [crumbs([['Home', '/'], ['Stories', '/stories']])] });
}

export function help() {
  const all = HELP.flatMap((c) => c.items);
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page"><h1 class="sp-h1">Help centre</h1><p class="sp-lede" style="margin-top:var(--sp-4)">Answers about getting started, approvals, billing, staff and security.</p>
  <div class="sp-field sp-help-search"><label for="help-q">Search the help centre</label><input id="help-q" type="search" placeholder="For example: GST, workers, approvals" data-help-search autocomplete="off"></div>
  <p class="sp-small sp-muted" data-help-count aria-live="polite"></p>
</div></section>
<section class="sp-section sp-section--tight"><div class="sp-page sp-help">
  <nav class="sp-help__nav" aria-label="Help topics"><ul>${HELP.map((c) => `<li><a href="#${c.id}">${esc(c.name)}</a></li>`).join('')}<li><a href="/saas/answers.html">Product answers</a></li><li><a href="/saas/trust-center.html">Trust centre</a></li></ul></nav>
  <div>${HELP.map((c) => `<section class="sp-help__group" id="${c.id}" aria-labelledby="h-${c.id}"><h2 class="sp-h3" id="h-${c.id}">${esc(c.name)}</h2>${faqList(c.items, 'faq-' + c.id)}</section>`).join('')}
  <p class="sp-help__empty" data-help-empty hidden>No answers match that search. <a href="/contact">Ask us directly</a>.</p></div>
</div></section>
${cta('Still stuck?', 'Send us a message and a person will reply.')}`;
  return page({ path: '/help', title: 'Help centre', seoTitle: 'Help centre and guides', description: 'Help with Oprun: getting started, AI approvals, plans and billing, staff and compliance, security and privacy.', body, graph: [crumbs([['Home', '/'], ['Help', '/help']]), faqLd(all)] });
}

export function contact() {
  const body = `
<section class="sp-section sp-pagehead"><div class="sp-page sp-split sp-split--top">
  <div>
    <h1 class="sp-h1">Talk to us</h1>
    <p class="sp-lede" style="margin-top:var(--sp-4)">Questions before you start, a walkthrough, or help setting up. A person reads every message.</p>
    <ol class="sp-onboard">
      <li><strong>Start your trial</strong><span class="sp-muted">Business name, ABN and your details. About two minutes.</span></li>
      <li><strong>Verify your email and mobile</strong><span class="sp-muted">A code to each, so your account stays yours.</span></li>
      <li><strong>Take the guided tour</strong><span class="sp-muted">It sets up your services, team and connections with you.</span></li>
    </ol>
    <a class="sp-btn sp-btn--primary sp-btn--lg" href="/start">Start free trial</a>
  </div>
  <form class="sp-glass sp-contact" data-contact novalidate>
    <div class="sp-field"><label for="c-topic">What is it about?</label><select id="c-topic" name="topic"><option value="question">A question before I start</option><option value="walkthrough">A walkthrough</option><option value="receptionist">The AI receptionist add-on</option><option value="launch">Becoming a launch customer</option><option value="support">Help with my account</option></select></div>
    <div class="sp-field"><label for="c-name">Your name</label><input id="c-name" name="name" autocomplete="name" required minlength="2" maxlength="150"></div>
    <div class="sp-field"><label for="c-email">Email</label><input id="c-email" name="email" type="email" autocomplete="email" required></div>
    <div class="sp-field"><label for="c-phone">Mobile <span class="sp-muted">(optional)</span></label><input id="c-phone" name="phone" type="tel" autocomplete="tel" maxlength="50"></div>
    <div class="sp-field"><label for="c-msg">Message</label><textarea id="c-msg" name="message" required minlength="10" maxlength="4000"></textarea><span class="sp-field__hint">Please do not include passwords or card numbers.</span></div>
    <button class="sp-btn sp-btn--primary sp-btn--lg" type="submit">Send message</button>
    <p class="sp-form-status" data-status role="status"></p>
  </form>
</div></section>`;
  return page({ path: '/contact', title: 'Contact', seoTitle: 'Contact Oprun and book a walkthrough', description: 'Contact Oprun for a walkthrough, questions before you start, the AI receptionist add-on, or help with your account.', body, graph: [crumbs([['Home', '/'], ['Contact', '/contact']])] });
}

export function install() {
  const body = `<section class="sp-section sp-pagehead"><div class="sp-page">
    <h1 class="sp-h1">Install Oprun</h1>
    <p class="sp-lede">Keep your office one tap away on your phone, tablet or computer.</p>
    <p class="sp-small sp-muted">Browser installation is available now. Google Play and App Store downloads will appear here after their releases are approved.</p>
    <div class="sp-actions" style="margin-top:var(--sp-5)">
      <button class="sp-btn sp-btn--primary" id="install-superpro" type="button">Install Oprun</button>
      <a class="sp-btn sp-btn--ghost" href="/saas/workspace.html">Open workspace</a>
    </div>
    <p id="install-readiness" class="sp-small" role="status">Checking this device…</p>
    <p id="install-status" class="sp-small" aria-live="polite"></p>
    <div class="sp-actions">
      <button class="sp-btn sp-btn--ghost" data-install-help="mobile" type="button">Phone and tablet steps</button>
      <button class="sp-btn sp-btn--ghost" data-install-help="desktop" type="button">Computer steps</button>
      <button class="sp-btn sp-btn--ghost" data-install-help="security" type="button">Privacy and offline use</button>
    </div>
    <div id="install-detail" class="sp-glass" tabindex="-1" hidden style="padding:var(--sp-5);margin-top:var(--sp-5)"></div>
    <div class="sp-domain-grid" style="margin-top:var(--sp-6)">
      <article class="sp-glass" style="padding:var(--sp-5)"><h2 class="sp-h3">iPhone and iPad</h2><ol><li>Open Oprun in Safari.</li><li>Tap Share.</li><li>Choose Add to Home Screen, then Add.</li></ol></article>
      <article class="sp-glass" style="padding:var(--sp-5)"><h2 class="sp-h3">Android</h2><ol><li>Open Oprun in Chrome.</li><li>Tap Install Oprun if offered, or use the browser menu.</li><li>Choose Install app or Add to Home screen.</li></ol></article>
      <article class="sp-glass" style="padding:var(--sp-5)"><h2 class="sp-h3">Computer</h2><p>Use Chrome or Edge’s install option, or Safari’s Add to Dock on supported macOS versions.</p></article>
    </div>
    <p class="sp-small sp-muted" style="margin-top:var(--sp-5)">An internet connection is required for your workspace, messages, files and approvals. Installing does not download private business records for offline access.</p>
  </div></section>`;
  return page({ path:'/install', title:'Install Oprun', description:'Install Oprun on Android, iPhone, iPad and desktop with browser installation and clear device-specific steps.', body,
    scripts:['/saas/common.js?v=20261111.1','/saas/install.js?v=20261111.1'] });
}

export function accountDeletion() {
  return page({ path:'/account-deletion', title:'Account and data deletion',
    description:'How Oprun account holders can request account and workspace data deletion, verify their identity, and contact support.',
    body:`<section class="sp-section sp-pagehead"><div class="sp-page">
      <h1 class="sp-h1">Account and data deletion</h1>
      <p class="sp-lede">You can request deletion without uninstalling or reinstalling Oprun.</p>
      <h2 class="sp-h3">Workspace owners</h2>
      <ol><li>Sign in to your Oprun workspace.</li><li>Open Plans &amp; Billing and find Account &amp; Data Safety.</li><li>Select Request account deletion.</li><li>Enter the code sent to your verified email and type DELETE MY ACCOUNT.</li><li>Review the confirmation before scheduling deletion. A seven-day cancellation window applies.</li></ol>
      <p>A trial ending does not automatically delete your workspace. Deleting an entire workspace affects its team and business records.</p>
      <h2 class="sp-h3">Team members or accounts you cannot access</h2>
      <p>Use the contact form to request deletion of your own account or personal information. Identify your account and business so support can verify the request. Do not send passwords or verification codes.</p>
      <p>Retention obligations, backup handling and any exceptions must be reviewed under the Privacy Notice. Support can explain what applies before a request is completed.</p>
      <div class="sp-actions"><a class="sp-btn sp-btn--primary" href="/saas/sign-in.html">Sign in to manage your account</a><a class="sp-btn sp-btn--ghost" href="/contact">Request deletion through support</a><a class="sp-btn sp-btn--ghost" href="/saas/privacy.html">Privacy Notice</a></div>
    </div></section>` });
}

export const PAGES = () => [
  ['home.html', home()], ['features.html', features()], ...DOMAINS.map((d) => [`features-${d.slug}.html`, domainPage(d)]),
  ['industries.html', industriesIndex()], ...INDUSTRIES.map((i) => [`for-${i.slug}.html`, industryPage(i)]),
  ['pricing.html', pricing()], ['receptionist.html', receptionist()], ['integrations.html', integrations()], ['security.html', security()], ['stories.html', stories()], ['help.html', help()], ['contact.html', contact()], ['install.html', install()], ['account-deletion.html', accountDeletion()]
];

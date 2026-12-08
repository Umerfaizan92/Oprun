/* CENTRAL-154/156 OPRUN premium workspace layer: Command Centre and Finance decks built from the workspace's own data
   (payments overview, finance jobs, payments, onboarding profile), industry-adaptive hero imagery, the AI orb and the
   pinned desktop navigation. Adds elements only; existing views, IDs, routes and controls are untouched. Read-only:
   it issues GET requests to existing endpoints and never writes. */
(() => {
  if (!document.getElementById('workspace') || !document.getElementById('dashboard-view')) return;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = document.documentElement.lang || 'en-AU';
  const money = (cents, whole = true) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: whole ? 0 : 2 }).format((cents || 0) / 100);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const ICON = {
    quote: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 17.5v.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    phone: '<path d="M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    inbox: '<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/>', spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
  const get = async (url) => { try { const r = await fetch(url, { credentials: 'same-origin', headers: { accept: 'application/json' } }); return r.ok ? await r.json() : { forbidden: r.status === 403 }; } catch { return null; } };

  // Industry-adaptive imagery: chosen from the business's own setup answers, then its job titles; Earth otherwise.
  const INDUSTRY = [
    ['transport', /truck|transport|fleet|logistic|freight|courier|haul|removal|tow/i],
    ['construction', /construct|civil|excavat|earthmov|demolit|concret|scaffold/i],
    ['trades', /electric|plumb|trade|hvac|air.?con|carpent|roof|paint|handyman|solar|build|metal|polish/i],
    ['cleaning', /clean|janitor|sanit|steam|carpet|window|pressure.?wash|laundry/i],
    ['clinic', /dental|dentist|clinic|health|medical|physio|allied|ndis|care|chiro|beauty|salon|spa/i],
    ['hospitality', /restaurant|cafe|café|food|hospitality|catering|bakery|bar\b|kitchen/i],
    ['retail', /retail|shop|store|boutique|ecommerce|e-commerce|fashion/i],
    ['professional', /agency|consult|account|legal|law|professional|real.?estate|property|marketing|design|finance/i],
  ];
  const CREDIT = {
    transport: 'Josiah Farrow', trades: 'Emmanuel Ikwuegbu', cleaning: 'Towfiqu barbhuiya', clinic: 'Benyamin Bohlouli',
    retail: 'Clark Street Mercantile', professional: 'Vitaly Gariev', hospitality: 'Pylyp Sukhenko', construction: 'Matt Seymour',
  };
  const pickIndustry = (onboarding, jobs) => {
    const p = onboarding?.profile || {}, ind = onboarding?.industry || {};
    const declared = [p.business_type, p.industry_code !== 'custom' && p.industry_code, ind.label, ind.name, ...(p.services || [])].filter(Boolean).join(' ');
    for (const [k, re] of INDUSTRY) if (re.test(declared)) return k;
    const titles = (jobs || []).map((j) => j.title).join(' ');
    const score = INDUSTRY.map(([k, re]) => [k, (titles.match(new RegExp(re.source, 'gi')) || []).length]).sort((a, b) => b[1] - a[1]);
    return score[0][1] >= 2 ? score[0][0] : 'earth';
  };
  const heroArt = (k) => k === 'earth' || k === 'transport'
    ? '<picture class="lx-signature-operations"><source media="(max-width:640px)" srcset="/saas/media/signature/operations-640.webp"><img class="lx-hero-img" alt="" decoding="async" src="/saas/media/signature/operations-1440.webp"></picture>'
    : `<img class="lx-hero-img" alt="" decoding="async" fetchpriority="high" src="/saas/media/industry/${k}-1400.webp" srcset="/saas/media/industry/${k}-800.webp 800w, /saas/media/industry/${k}-1400.webp 1400w, /saas/media/industry/${k}-2000.webp 2000w" sizes="(max-width: 900px) 100vw, 1200px">`;

  // Charts: a cumulative 30-day line of recorded payments and a collection ring.
  function revenueChart(payments) {
    const days = 30, end = new Date(); end.setHours(23, 59, 59, 999);
    const start = end.getTime() - days * 86400000, bins = new Array(days + 1).fill(0);
    for (const p of payments) {
      if (p.status !== 'paid' || !p.paid_at) continue;
      const t = new Date(p.paid_at).getTime(); if (t < start || t > end.getTime()) continue;
      bins[Math.min(days, Math.floor((t - start) / 86400000))] += p.amount_cents || 0;
    }
    let run = 0; const pts = bins.map((v) => (run += v));
    const W = 640, H = 230, L = 58, B = 30, T = 14, max = Math.max(1, ...pts) * 1.12;
    const x = (i) => L + (i / days) * (W - L - 10), y = (v) => T + (H - T - B) * (1 - v / max);
    const path = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    const ticks = [0, .25, .5, .75, 1].map((f) => max * f);
    const fmtTick = (c) => (c >= 100000 ? `$${Math.round(c / 100000)}k` : `$${Math.round(c / 100)}`);
    const dates = [0, 7, 14, 21, 30].map((d) => ({ d, label: new Date(start + d * 86400000).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) }));
    return `<svg class="lx-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Payments received over the last 30 days, running total ${esc(money(run))}">
      <defs><linearGradient id="lx-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2B862" stop-opacity=".42"/><stop offset="1" stop-color="#E2B862" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmtTick(v)}</text>`).join('')}
      ${dates.map(({ d, label }) => `<text class="axis" x="${x(d)}" y="${H - 6}" text-anchor="middle">${esc(label)}</text>`).join('')}
      <path class="area" d="${path} L${x(days)} ${y(0)} L${x(0)} ${y(0)} Z"/>
      <path class="line" d="${path}"/>
      ${pts.map((v, i) => (i % 5 === 0 && i < days ? `<circle class="dot" cx="${x(i)}" cy="${y(v)}" r="3.5"/>` : '')).join('')}
      <circle class="end" cx="${x(days)}" cy="${y(pts[days])}" r="6"/>
      ${run > 0 ? (() => { const label = money(run), bw = Math.max(64, label.length * 8.6 + 18), bx = Math.min(W - 10 - bw, x(days) - bw / 2), by = Math.max(2, y(pts[days]) - 44);
        return `<g class="lx-callout" aria-hidden="true"><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="28" rx="8"/><text x="${(bx + bw / 2).toFixed(1)}" y="${(by + 19).toFixed(1)}" text-anchor="middle">${esc(label)}</text></g>`; })() : ''}</svg>`;
  }
  // Invoiced value and payments received per job: always meaningful even when payments cluster on one day.
  function jobChart(jobs) {
    const rows = jobs.filter((j) => (j.price_cents || 0) > 0).sort((a, b) => (b.price_cents || 0) - (a.price_cents || 0)).slice(0, 6);
    if (!rows.length) return '<p class="lx-sub">No priced jobs yet.</p>';
    const max = Math.max(...rows.map((j) => j.price_cents || 0)) || 1, W = 640, rowH = 62, L = 0, H = rows.length * rowH + 8;
    return `<svg class="lx-chart lx-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Job value and payments received for the ${rows.length} largest jobs">
      <defs><linearGradient id="lx-bar-g" x1="0" x2="1"><stop offset="0" stop-color="#A67428"/><stop offset=".6" stop-color="#E4BC68"/><stop offset="1" stop-color="#F8E3AA"/></linearGradient></defs>
      ${rows.map((j, i) => { const y = i * rowH + 4, w = (W) * ((j.price_cents || 0) / max), pw = (W) * (Math.min(j.paid_cents || 0, j.price_cents || 0) / max);
        return `<g><title>${esc(j.title || 'Job')}: ${esc(money(j.price_cents || 0))} value, ${esc(money(j.paid_cents || 0))} paid</title>
        <text class="axis lbl" x="${L}" y="${y + 20}">${esc(String(j.title || 'Job').slice(0, 30))}</text>
        <rect class="track" x="${L}" y="${y + 32}" width="${w.toFixed(1)}" height="14" rx="7"/>
        <rect class="paid" x="${L}" y="${y + 32}" width="${Math.max(pw, pw ? 6 : 0).toFixed(1)}" height="14" rx="7"/>
        <text class="axis val" x="${W}" y="${y + 20}" text-anchor="end">${esc(money(j.paid_cents || 0))} / ${esc(money(j.price_cents || 0))}</text></g>`; }).join('')}</svg>`;
  }
  function chartPanel(d, sub) {
    const days = new Set(d.payments.filter((p) => p.status === 'paid' && p.paid_at).map((p) => String(p.paid_at).slice(0, 10))).size;
    const byJob = days < 3;
    return `<div class="lx-seg" role="group" aria-label="Chart view"><button type="button" data-lx-chart="trend" aria-pressed="${!byJob}">Trend</button><button type="button" data-lx-chart="jobs" aria-pressed="${byJob}">By job</button></div>
      <div class="lx-figure">${esc(money(d.totals.paid_30d_cents))}</div><div class="lx-sub">${sub}</div>
      <div data-lx-view="trend"${byJob ? ' hidden' : ''}>${revenueChart(d.payments)}</div>
      <div data-lx-view="jobs"${byJob ? '' : ' hidden'}><p class="lx-sub lx-legend-inline"><i class="k paid"></i>Paid <i class="k track"></i>Job value</p>${jobChart(d.jobs)}</div>`;
  }
  function ring(pct, caption) {
    const r = 62, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
    return `<svg viewBox="0 0 150 150" role="img" aria-label="${v}% ${esc(caption)}"><defs><linearGradient id="lx-ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8E3AA"/><stop offset=".55" stop-color="#D4A24C"/><stop offset="1" stop-color="#9C6B22"/></linearGradient></defs>
      <circle class="track" cx="75" cy="75" r="${r}" fill="none" stroke-width="12"/>
      <circle class="val" cx="75" cy="75" r="${r}" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 75 75)"/>
      <text x="75" y="80" text-anchor="middle">${v}%</text><text class="cap" x="75" y="100" text-anchor="middle">${esc(caption)}</text></svg>`;
  }
  const when = (iso) => { const d = new Date(iso); return { time: d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' }), day: d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' }) }; };
  const STATUS = { awaiting_allocation: ['Awaiting team', 'warn'], scheduled: ['Scheduled', 'info'], in_progress: ['In progress', 'info'], completed: ['Completed', 'ok'], cancelled: ['Cancelled', 'bad'] };

  let cache = null, cacheAt = 0, scopeRevision = 0, retired = false;
  async function load(revision) {
    if (cache && Date.now() - cacheAt < 60000) return cache;
    const [overview, fin, pays, onboarding] = await Promise.all([get('/api/saas/payments/overview'), get('/api/saas/finance/jobs'), get('/api/saas/payments'), get('/api/saas/onboarding')]);
    if (revision !== scopeRevision || retired) return null;
    const finance = !!(overview?.ok && fin?.ok);
    const jobs = fin?.jobs || [], payments = pays?.payments || [], totals = overview?.totals || {};
    const invoiced = jobs.filter((j) => j.invoice_issued_at), sum = (a, f) => a.reduce((n, j) => n + (f(j) || 0), 0);
    cache = {
      finance, jobs, payments, totals, industry: pickIndustry(onboarding, jobs),
      booked: sum(jobs.filter((j) => !j.invoice_issued_at && j.status !== 'cancelled'), (j) => j.price_cents),
      invoicedCents: sum(invoiced, (j) => j.price_cents), paidOnInvoiced: sum(invoiced, (j) => j.paid_cents),
      upcoming: jobs.filter((j) => j.start_at && new Date(j.start_at) > Date.now() - 3600000 && j.status !== 'completed').sort((a, b) => new Date(a.start_at) - new Date(b.start_at)).slice(0, 4),
    };
    cacheAt = Date.now(); return cache;
  }
  const synthetic = () => (document.body.dataset.isolatedPreview === 'true' ? '<span class="lx-synthetic">Synthetic demo data</span>' : '');
  const kpi = (href, ico, label, value, note, cls = '', delta = '') => `<a class="lx-card lx-kpi ${cls}" href="${href}"><span class="lx-ico">${icon(ico)}</span><small>${esc(label)}</small><strong>${esc(value)}</strong><span>${esc(note)}</span>${delta || ''}</a>`;
  function paidChange(payments) {
    const now = Date.now(), d30 = 30 * 86400000; let cur = 0, prev = 0;
    for (const p of payments) { if (p.status !== 'paid' || !p.paid_at) continue; const age = now - new Date(p.paid_at).getTime();
      if (age >= 0 && age < d30) cur += p.amount_cents || 0; else if (age >= d30 && age < 2 * d30) prev += p.amount_cents || 0; }
    if (!cur && !prev) return '';
    if (!prev) return '<em class="lx-delta up">New this period</em>';
    const pct = Math.round(((cur - prev) / prev) * 100), dir = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
    return `<em class="lx-delta ${dir}" title="Compared with the previous 30 days">${pct > 0 ? '↑' : pct < 0 ? '↓' : '→'} ${Math.abs(pct)}% vs previous 30 days</em>`;
  }
  const scheduleList = (d) => d.upcoming.length ? `<ul class="lx-list">${d.upcoming.map((j) => { const w = when(j.start_at), [s, c] = STATUS[j.status] || [String(j.status || '').replace(/_/g, ' '), 'info']; return `<li><time>${esc(w.time)}<small style="display:block">${esc(w.day)}</small></time><div><b>${esc(j.title)}</b><small>${esc(money(j.price_cents))}</small></div><span class="lx-tag ${c}">${esc(s)}</span></li>`; }).join('')}</ul>` : '<p class="lx-empty">No upcoming jobs are booked.</p>';
  const collection = (d) => (d.invoicedCents ? Math.round((d.paidOnInvoiced / d.invoicedCents) * 100) : 0);

  function commandDeck(d) {
    const first = ($('#first-name')?.textContent || '').trim(), org = ($('#org-name-side')?.textContent || '').trim();
    const hour = new Date().getHours(), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const fin = d.finance;
    return `
    <div class="lx-hero" data-art="${d.industry}">${heroArt(d.industry)}
      <div><p class="lx-eyebrow">Command Centre</p><h2>${greet}${first && first !== 'there' ? `, <em>${esc(first)}</em>` : ''}</h2>
      <p>${esc(org || 'Your business')} at a glance: work, money and the next things that need you.</p>
      <div class="lx-hero-meta"><button type="button" class="lx-btn lx-btn-gold" data-lx-proxy="assistant">${icon('spark')}Ask AI Operations</button><button type="button" class="lx-btn lx-btn-glass" data-lx-proxy="jobs">Open job pool</button><button type="button" class="lx-btn lx-btn-glass" data-lx-proxy="workforce">AI workforce</button>${synthetic()}</div></div>
      ${!['earth','transport'].includes(d.industry) ? `<span class="lx-credit">Photo: ${esc(CREDIT[d.industry])} / Unsplash</span>` : ''}
    </div>
    ${fin ? `<div class="lx-kpis">
      ${kpi('#work/jobs', 'quote', 'Booked work', money(d.booked), `${d.jobs.filter((j) => !j.invoice_issued_at).length} jobs not yet invoiced`, 'lead')}
      ${kpi('#money/invoices', 'invoice', 'Invoiced', money(d.invoicedCents), `${d.jobs.filter((j) => j.invoice_issued_at).length} invoices issued`)}
      ${kpi('#money/payments', 'card', 'Paid, last 30 days', money(d.totals.paid_30d_cents), `${d.payments.filter((p) => p.status === 'paid').length} payments recorded`, '', paidChange(d.payments))}
      ${kpi('#money/payments', 'alert', 'Outstanding', money(d.totals.unpaid_cents), d.totals.overdue_count ? `${d.totals.overdue_count} overdue` : `${d.totals.unpaid_count || 0} unpaid, none overdue`, d.totals.overdue_count ? 'alert' : '')}
    </div>` : ''}
    <div class="lx-grid three">
      ${fin ? `<section class="lx-card lx-panel"><header><h3>Revenue overview</h3>${synthetic() || '<span class="lx-tag">Last 30 days</span>'}</header>
        ${chartPanel(d, 'Payments received in the last 30 days')}</section>
      <section class="lx-card lx-panel"><header><h3>Business summary</h3><a href="#money/ledger">Finance</a></header>
        <div class="lx-ring">${ring(collection(d), 'collected')}<ul class="lx-legend">
          <li><span><i></i>Invoiced</span><b>${esc(money(d.invoicedCents))}</b></li>
          <li><span><i style="background:var(--lx-ok)"></i>Paid</span><b>${esc(money(d.paidOnInvoiced))}</b></li>
          <li><span><i style="background:var(--lx-bad)"></i>Outstanding</span><b>${esc(money(d.totals.unpaid_cents))}</b></li></ul></div></section>` : ''}
      <section class="lx-card lx-panel"><header><h3>Upcoming work</h3><a href="#work/bookings">Calendar</a></header>${fin ? scheduleList(d) : '<p class="lx-empty">Your jobs and schedule are in Work.</p>'}</section>
    </div>
    ${fin && d.jobs.length ? `<section class="lx-card lx-panel"><header><h3>Recent jobs</h3><a href="#work/jobs">View all jobs</a></header>
      <div style="overflow-x:auto"><table class="lx-table"><thead><tr><th>Job</th><th>When</th><th>Status</th><th>Value (ex GST)</th></tr></thead><tbody>
      ${[...d.jobs].sort((a, b) => new Date(b.start_at || b.created_at || 0) - new Date(a.start_at || a.created_at || 0)).slice(0, 5).map((j) => { const [st, c] = STATUS[j.status] || [String(j.status || '').replace(/_/g, ' '), 'info'];
        return `<tr><td><b>${esc(j.title || 'Job')}</b></td><td>${j.start_at ? esc(when(j.start_at).day) : ''}</td><td><span class="lx-tag ${c}">${esc(st)}</span></td><td><b>${esc(money(j.price_cents || 0, false))}</b></td></tr>`; }).join('')}
      </tbody></table></div></section>` : ''}
    <div class="lx-grid">
      <section class="lx-card lx-ai" aria-label="Oprun AI"><span class="lx-orb" aria-hidden="true"></span><div>
        <h3>Oprun AI</h3><p>Ask about your jobs, quotes, customers or money. Nothing is sent without your approval.</p>
        <div class="chips"><a href="#today/assistant">Ask Oprun AI</a><a href="#work/quotes">Draft a quote</a><a href="#work/bookings">Book a job</a>${fin ? '<a href="#money/reports">Analyse the business</a>' : ''}</div></div></section>
      <section class="lx-card lx-panel"><header><h3>Quick actions</h3></header><nav class="lx-actions" aria-label="Quick actions">
        <a href="#work/enquiries">${icon('plus')}New enquiry</a><a href="#work/quotes">${icon('quote')}Create quote</a>
        ${fin ? `<a href="#money/invoices">${icon('invoice')}Create invoice</a><a href="#money/payments">${icon('card')}Record payment</a>` : `<a href="#work/jobs">${icon('cal')}My jobs</a>`}</nav></section>
    </div>`;
  }

  function financeHero(d) {
    return `
    <div class="lx-hero" data-art="${d.industry}">${heroArt(d.industry)}
      <div><p class="lx-eyebrow">Finance</p><h2>Finance <em>Workspace</em></h2><p>Quotes, invoices, payments and business performance in one place.</p><div class="lx-hero-meta">${synthetic()}</div></div></div>
`;
  }

  function financeDeck(d) {
    const sub = (location.hash.split('/')[1] || 'ledger');
    const tab = (h, t) => `<a href="#money/${h}"${sub === h ? ' aria-current="page"' : ''}>${t}</a>`;
    const recent = [
      ...d.payments.filter((p) => p.status === 'paid').map((p) => ({ at: p.paid_at, type: 'Payment', ref: p.receipt_no || '', who: p.customer_name || p.job_title, amount: p.amount_cents, status: ['Paid', 'ok'] })),
      ...d.jobs.filter((j) => j.invoice_issued_at).map((j) => ({ at: j.invoice_issued_at, type: 'Invoice', ref: j.title, who: '', amount: j.price_cents, status: j.owing_cents > 0 ? [j.paid_cents > 0 ? 'Part paid' : 'Unpaid', 'warn'] : ['Paid', 'ok'] })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 6);
    return `
    <div class="lx-kpis">
      ${kpi('#work/quotes', 'quote', 'Booked work', money(d.booked), 'Not yet invoiced', 'lead')}
      ${kpi('#money/invoices', 'invoice', 'Invoiced', money(d.invoicedCents), `${d.jobs.filter((j) => j.invoice_issued_at).length} invoices`)}
      ${kpi('#money/payments', 'card', 'Payments', money(d.totals.paid_30d_cents), 'Last 30 days', '', paidChange(d.payments))}
      ${kpi('#money/payments', 'alert', 'Outstanding', money(d.totals.unpaid_cents), d.totals.overdue_count ? `${d.totals.overdue_count} overdue` : 'None overdue', d.totals.overdue_count ? 'alert' : '')}
    </div>
    <div class="lx-grid">
      <section class="lx-card lx-panel"><header><h3>Revenue overview</h3>${synthetic() || '<span class="lx-tag">Last 30 days</span>'}</header>
        ${chartPanel(d, 'Payments received in the last 30 days')}</section>
      <div class="lx-finance-aside">
        <section class="lx-card lx-panel"><header><h3>Quick actions</h3></header><nav class="lx-actions" aria-label="Finance actions">
          <a href="#work/quotes">${icon('quote')}Create quote</a><a href="#money/invoices">${icon('invoice')}Create invoice</a><a href="#money/payments">${icon('card')}Record payment</a></nav></section>
        <section class="lx-card lx-panel"><header><h3>Collection</h3></header><div class="lx-ring">${ring(collection(d), 'invoice collection')}<ul class="lx-legend">
          <li><span><i></i>Invoiced</span><b>${esc(money(d.invoicedCents))}</b></li><li><span><i style="background:var(--lx-ok)"></i>Paid</span><b>${esc(money(d.paidOnInvoiced))}</b></li>
          <li><span><i style="background:var(--lx-bad)"></i>Outstanding</span><b>${esc(money(d.totals.unpaid_cents))}</b></li></ul></div></section>
      </div>
    </div>
    <section class="lx-card lx-panel"><header><h3>Recent activity</h3><a href="#money/payments">View all</a></header>
      ${recent.length ? `<div style="overflow-x:auto"><table class="lx-table"><thead><tr><th>Type</th><th>Reference</th><th>Customer</th><th>Status</th><th>Amount</th></tr></thead><tbody>
      ${recent.map((r) => `<tr><td><b>${esc(r.type)}</b></td><td>${esc(r.ref)}</td><td>${esc(r.who)}</td><td><span class="lx-tag ${r.status[1]}">${esc(r.status[0])}</span></td><td><b>${esc(money(r.amount, false))}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="lx-empty">No invoices or payments yet.</p>'}
    </section>`;
  }

  function mount(viewId, id, after) {
    const view = document.getElementById(viewId); if (!view) return null;
    let deck = document.getElementById(id);
    if (!deck) { deck = document.createElement('section'); deck.id = id; deck.className = 'lx-deck'; deck.setAttribute('aria-label', id === 'lx-command-deck' ? 'Business overview' : 'Finance overview'); const anchor = after && view.querySelector(after); anchor ? anchor.after(deck) : view.prepend(deck); }
    return deck;
  }
  // Hero buttons press the original Command Centre controls, so their behaviour stays exactly as before.
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-lx-chart]'); if (!t) return; const panel = t.closest('.lx-panel'); panel.querySelectorAll('[data-lx-chart]').forEach((x) => x.setAttribute('aria-pressed', String(x === t))); panel.querySelectorAll('[data-lx-view]').forEach((v) => { v.hidden = v.dataset.lxView !== t.dataset.lxChart; }); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-lx-proxy]'); if (!b) return; const selector = b.dataset.lxProxy === "workforce" ? "[data-open-workforce]" : `[data-jump="${b.dataset.lxProxy}"]`; const original = document.querySelector("#dashboard-view .dashboard-heading " + selector); if (original) original.click(); else location.hash = b.dataset.lxProxy === 'jobs' ? '#work/jobs' : '#today/assistant'; });
  let busy = false, queued = false;
  async function render() {
    if (retired || $('#workspace')?.hidden) return;
    if (busy) { queued = true; return; }
    const hash = location.hash;
    const command = !hash || /^#(?:today(?:\/home)?|dashboard)$/.test(hash);
    const finance = /^#(?:money\/ledger|finance)$/.test(hash);
    const prior = document.getElementById('lx-finance-deck');
    if (prior) prior.hidden = !finance;
    const priorHero = document.getElementById('lx-finance-hero');
    if (priorHero) priorHero.hidden = !finance;
    if (!command && !finance) return;
    const revision = scopeRevision;
    busy = true;
    try {
      const data = await load(revision);
      if (!data || retired || revision !== scopeRevision || hash !== location.hash) return;
      if (command && !$('#dashboard-view')?.hidden) {
        const deck = mount('dashboard-view', 'lx-command-deck', '.dashboard-heading');
        if (deck) deck.innerHTML = commandDeck(data);
      }
      if (finance && data.finance && !$('#finance-view')?.hidden) {
        const view = document.getElementById('finance-view');
        const tabs = view.querySelector('.fin-tabs');
        if (!tabs) return;
        let hero = document.getElementById('lx-finance-hero');
        if (!hero) {
          hero = document.createElement('div');
          hero.id = 'lx-finance-hero';
          tabs.before(hero);
        }
        hero.innerHTML = financeHero(data);
        const deck = mount('finance-view', 'lx-finance-deck', '.fin-tabs');
        if (deck) deck.innerHTML = financeDeck(data);
      }
    } finally {
      busy = false;
      if (queued) { queued = false; void render(); }
    }
  }

  addEventListener('superpro:context-invalidated', () => {
    scopeRevision++;
    retired = true;
    cache = null;
    for (const id of ['lx-command-deck', 'lx-finance-deck', 'lx-finance-hero']) document.getElementById(id)?.remove();
  });
  addEventListener('gds:viewchange', () => void render());

  // Pinned navigation on wide desktops: the business drawer stays open beside the page (CENTRAL-154 decision).
  const wide = matchMedia('(min-width: 1280px)');
  function pin() {
    const rail = $('.nested-rail'); if (!rail) return;
    const on = wide.matches; document.body.dataset.luxRail = on ? 'pinned' : 'drawer';
    if (on && rail.inert) rail.inert = false;
  }
  wide.addEventListener('change', pin);
  new MutationObserver(() => { const rail = $('.nested-rail'); if (rail && wide.matches && rail.inert) rail.inert = false; if (rail && !rail.dataset.luxObserved) { rail.dataset.luxObserved = '1'; pin(); new MutationObserver(pin).observe(rail, { attributes: true, attributeFilter: ['inert'] }); } }).observe(document.body, { childList: true, subtree: false });

  addEventListener('hashchange', () => setTimeout(render, reduce.matches ? 0 : 60));
  const ws = document.getElementById('workspace');
  if (ws) new MutationObserver(() => { if (!ws.hidden) { pin(); render(); } }).observe(ws, { attributes: true, attributeFilter: ['hidden'] });
  addEventListener('load', () => { pin(); render(); });
  setInterval(() => { if (!document.hidden) { cacheAt = 0; render(); } }, 120000);
})();

/* CENTRAL-154/156 OPRUN premium workspace layer: Command Centre and Finance decks built from the workspace's own data
   (payments overview, finance jobs, payments, onboarding profile), industry-adaptive jobs imagery, the AI orb and the
   pinned desktop navigation. Adds elements only; existing views, IDs, routes and controls are untouched. Read-only:
   it issues GET requests to existing endpoints and never writes. */
(() => {
  if (!document.getElementById('workspace') || !document.getElementById('dashboard-view')) return;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = document.documentElement.lang || 'en-AU';
  // AUD-17: use the authoritative tenant currency, not a global AUD assumption.
  function money(cents, whole = true, currency) {
    if (!Number.isSafeInteger(cents) || !/^[A-Z]{3}$/.test(currency || '')) return 'Unavailable';
    try {
      const digits = new Intl.NumberFormat(lang, {
        style: 'currency', currency
      }).resolvedOptions().maximumFractionDigits;
      if (digits === 0 && cents % 100 !== 0) return 'Review amount';
      return new Intl.NumberFormat(lang, {
        style: 'currency', currency, currencyDisplay: 'code',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }).format(cents / 100);
    } catch {
      return 'Unavailable';
    }
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const ICON = {
    case: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14.2A5 5 0 0 1 20.5 19"/>',
    quote: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 17.5v.5"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    phone: '<path d="M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    inbox: '<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/>', spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
  const get = async (url) => { try { const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } }); return r.ok ? await r.json() : { forbidden: r.status === 403 }; } catch { return null; } };

  // The Jobs view can use an image from the business’s declared sector.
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
  const pickIndustry = (onboarding) => {
    const profile = onboarding?.profile || {}, industry = onboarding?.industry || {};
    const declared = [profile.business_type, profile.industry_code !== 'custom' && profile.industry_code, industry.label, industry.name]
      .filter(Boolean).join(' ');
    return INDUSTRY.find(([, pattern]) => pattern.test(declared))?.[0] || '';
  };
  const heroArt = (scene) => {
    const [small, large] = scene === 'command'
      ? ['signature/central-640.webp', 'signature/central-1440.webp']
      : ['earth-horizon-900.webp', 'earth-horizon-1600.webp'];
    return `<picture><source media="(max-width:640px)" srcset="/saas/media/${small}"><img class="lx-hero-img" alt="" decoding="async" src="/saas/media/${large}"></picture>`;
  };

  // Charts: a cumulative 30-day line of recorded payments and a collection ring.
  function revenueChart(revenue, currency) {
    const days = 30;
    const start = Date.parse(revenue.period_start);
    const bins = [0, ...revenue.series.map((row) => row.amount_cents)];
    let run = 0;
    const pts = bins.map((v) => (run += v));
    const peak = Math.max(1, ...pts);
    const rawStep = peak * 1.12 / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step = [1, 2, 2.5, 5, 10]
      .map(n => n * magnitude)
      .find(n => n >= rawStep);
    const max = step * 4;
    const W = 640, H = 260, L = 100, B = 34, T = 22;
    const x = (i) => L + (i / days) * (W - L - 10), y = (v) => T + (H - T - B) * (1 - v / max);
    const path = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    const ticks = [0, .25, .5, .75, 1].map((f) => max * f);
    const fmtTick = (c) => {
      try {
        return new Intl.NumberFormat(lang, {
          style: 'currency', currency, currencyDisplay: 'code',
          notation: 'compact', maximumFractionDigits: 1
        }).format(c / 100);
      } catch { return '—'; }
    };
    const dates = [0, 7, 14, 21, 30].map((d) => ({ d, label: new Date(start + d * 86400000).toLocaleDateString(lang, { day: 'numeric', month: 'short' }) }));
    return `<svg class="lx-chart lx-revenue-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Payments received over the last 30 days, running total ${esc(money(run, true, currency))}">
      <defs><linearGradient id="lx-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2B862" stop-opacity=".42"/><stop offset="1" stop-color="#E2B862" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(fmtTick(v))}</text>`).join('')}
      ${dates.map(({ d, label }) => `<text class="axis" x="${x(d)}" y="${H - 6}" text-anchor="middle">${esc(label)}</text>`).join('')}
      <path class="area" d="${path} L${x(days)} ${y(0)} L${x(0)} ${y(0)} Z"/>
      <path class="line" d="${path}"/>
      ${pts.map((v, i) => (i % 5 === 0 && i < days ? `<circle class="dot" cx="${x(i)}" cy="${y(v)}" r="3.5"/>` : '')).join('')}
      <circle class="end" cx="${x(days)}" cy="${y(pts[days])}" r="6"/>
      ${run > 0 ? (() => { const label = money(run, true, currency), bw = Math.max(64, label.length * 8.6 + 18), bx = Math.min(W - 10 - bw, x(days) - bw / 2), by = Math.max(2, y(pts[days]) - 44);
        return `<g class="lx-callout" aria-hidden="true"><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="28" rx="8"/><text x="${(bx + bw / 2).toFixed(1)}" y="${(by + 19).toFixed(1)}" text-anchor="middle">${esc(label)}</text></g>`; })() : ''}</svg>`;
  }
  // Invoiced value and payments received per job: always meaningful even when payments cluster on one day.
  function jobChart(jobs, currency) {
    const rows = jobs.filter((j) => (j.price_cents || 0) > 0).sort((a, b) => (b.price_cents || 0) - (a.price_cents || 0)).slice(0, 6);
    if (!rows.length) return '<p class="lx-sub">No priced jobs yet.</p>';
    const max = Math.max(...rows.map((j) => j.price_cents || 0)) || 1, W = 640, rowH = 62, L = 0, H = rows.length * rowH + 8;
    return `<svg class="lx-chart lx-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Job value and payments received for the ${rows.length} largest jobs">
      <defs><linearGradient id="lx-bar-g" x1="0" x2="1"><stop offset="0" stop-color="#A67428"/><stop offset=".6" stop-color="#E4BC68"/><stop offset="1" stop-color="#F8E3AA"/></linearGradient></defs>
      ${rows.map((j, i) => { const y = i * rowH + 4, w = (W) * ((j.price_cents || 0) / max), pw = (W) * (Math.min(j.paid_cents || 0, j.price_cents || 0) / max);
        return `<g><title>${esc(j.title || 'Job')}: ${esc(money(j.price_cents || 0, true, currency))} value, ${esc(money(j.paid_cents || 0, true, currency))} paid</title>
        <text class="axis lbl" x="${L}" y="${y + 20}">${esc(String(j.title || 'Job').slice(0, 30))}</text>
        <rect class="track" x="${L}" y="${y + 32}" width="${w.toFixed(1)}" height="14" rx="7"/>
        <rect class="paid" x="${L}" y="${y + 32}" width="${Math.max(pw, pw ? 6 : 0).toFixed(1)}" height="14" rx="7"/>
        <text class="axis val" x="${W}" y="${y + 20}" text-anchor="end">${esc(money(j.paid_cents || 0, true, currency))} / ${esc(money(j.price_cents || 0, true, currency))}</text></g>`; }).join('')}</svg>`;
  }
  function revenueReady(d) {
    const r = d.revenue;
    return !!(
      r?.available === true &&
      r.currency === d.currency &&
      Number.isSafeInteger(r.current_cents) &&
      Number.isSafeInteger(r.previous_cents) &&
      Number.isSafeInteger(r.current_count) &&
      Number.isFinite(Date.parse(r.period_start)) &&
      Number.isFinite(Date.parse(r.period_end)) &&
      Array.isArray(r.series) &&
      r.series.length === 30 &&
      r.series.every((v) =>
        Number.isSafeInteger(v.amount_cents) &&
        Number.isSafeInteger(v.payment_count) &&
        v.payment_count >= 0
      ) &&
      r.series.reduce((n,v) => n+v.amount_cents,0) === r.current_cents &&
      r.series.reduce((n,v) => n+v.payment_count,0) === r.current_count &&
      r.current_cents === d.totals.paid_30d_cents
    );
  }

  function chartPanel(d, sub) {
    const ready = revenueReady(d);
    const days = ready ?
      d.revenue.series.filter((v) => v.payment_count > 0).length : 0;
    const trend = !ready
      ? '<p class="lx-empty cc3-chart-empty">Revenue reporting unavailable. Financial data requires verification.</p>'
      : !days
        ? '<p class="lx-empty cc3-chart-empty">No payments were received in the last 30 days.</p>'
        : revenueChart(d.revenue, d.currency);
    return `<div class="lx-seg" role="group" aria-label="Chart view"><button type="button" data-lx-chart="trend" aria-pressed="true">Trend</button><button type="button" data-lx-chart="jobs" aria-pressed="false">By job</button></div>
      <div class="lx-figure">${esc(money(revenueReady(d) ? d.revenue.current_cents : null, true, d.currency))}</div><div class="lx-sub">${sub}</div>
      <div data-lx-view="trend">${trend}</div>
      <div data-lx-view="jobs" hidden><p class="lx-sub lx-legend-inline"><i class="k paid"></i>Paid <i class="k track"></i>Job value</p>${jobChart(d.jobs, d.currency)}</div>`;
  }
  function ring(pct, caption) {
    if (!Number.isFinite(pct)) {
      return '<p class="lx-empty">Collection rate unavailable.</p>';
    }
    const r = 62, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, pct));
    return `<svg viewBox="0 0 150 150" role="img" aria-label="${v}% ${esc(caption)}"><defs><linearGradient id="lx-ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8E3AA"/><stop offset=".55" stop-color="#D4A24C"/><stop offset="1" stop-color="#9C6B22"/></linearGradient></defs>
      <circle class="track" cx="75" cy="75" r="${r}" fill="none" stroke-width="12"/>
      <circle class="val" cx="75" cy="75" r="${r}" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * v) / 100} ${c}" transform="rotate(-90 75 75)"/>
      <text x="75" y="80" text-anchor="middle">${v}%</text><text class="cap" x="75" y="100" text-anchor="middle">${esc(caption)}</text></svg>`;
  }
  const when = (iso, zone) => { const d = new Date(iso); return { time: d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', timeZone: zone }), day: d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone }) }; };
  const STATUS = { awaiting_allocation: ['Awaiting team', 'warn'], scheduled: ['Scheduled', 'info'], in_progress: ['In progress', 'info'], completed: ['Completed', 'ok'], cancelled: ['Cancelled', 'bad'] };

  let cache = null, cacheAt = 0, scopeRevision = 0, retired = false;
  async function load(revision) {
    // Revalidate permission-sensitive data on every dashboard load.
    const calendarQuery = new URLSearchParams({
      from: new Date(Date.now() - 30 * 86400000).toISOString(),
      to: new Date(Date.now() + 30 * 86400000).toISOString()
    });

    const [overview, fin, pays, onboarding, notes, calendar] = await Promise.all([get('/api/saas/payments/overview'), get('/api/saas/finance/jobs'), get('/api/saas/payments'), get('/api/saas/onboarding'), get('/api/saas/notifications'),
      get('/api/saas/calendar?' + calendarQuery.toString())]);
    if (revision !== scopeRevision || retired) return null;
    const calendarAvailable = !!(
      calendar?.ok &&
      Array.isArray(calendar.events) &&
      calendar.events.every(e =>
        e &&
        typeof e.title === 'string' &&
        Number.isFinite(Date.parse(e.start)) &&
        Number.isFinite(Date.parse(e.end))
      )
    );

    const jobsAvailable = calendarAvailable;

    const recentBookingNow = Date.now();
    const recentBookingSince = recentBookingNow - 30 * 86400000;

    const recentJobs = calendarAvailable
      ? calendar.events.filter(e =>
          e.type === 'booking' &&
          Date.parse(e.start) >= recentBookingSince &&
          Date.parse(e.start) <= recentBookingNow
        ).sort((a,b) =>
          Date.parse(b.start) - Date.parse(a.start)
        ).slice(0,5).map(e => ({
          id: e.id,
          title: e.title,
          status: e.status,
          start_at: e.start
        }))
      : [];

    const notificationsAvailable = !!(
      notes?.ok &&
      Array.isArray(notes.notifications) &&
      notes.notifications.every(n =>
        n && typeof n.title === 'string' &&
        Number.isFinite(Date.parse(n.created_at))
      ) &&
      Number.isSafeInteger(notes.unread) &&
      notes.unread >= 0
    );

    let calendarZone;
    try {
      if (calendarAvailable && calendar.timezone) {
        new Intl.DateTimeFormat('en-AU', {
          timeZone: calendar.timezone
        });
        calendarZone = calendar.timezone;
      }
    } catch {}

    const paymentsAvailable = !!(pays?.ok && Array.isArray(pays.payments));
    const finance = !!(
      overview?.ok &&
      fin?.ok &&
      Array.isArray(fin.jobs) &&
      paymentsAvailable
    );
    const jobs = finance ? fin.jobs : [];
    const payments = finance ? pays.payments : [];
    const totals = finance ? (overview.totals || {}) : {};
    const summary = fin?.summary;
    const summaryReady = !!summary && [
      'total_jobs',
      'booked_cents',
      'booked_count',
      'invoiced_cents',
      'paid_on_invoiced_cents',
      'invoiced_job_count'
    ].every(key => Number.isSafeInteger(summary[key]));

    cache = {
      finance, paymentsAvailable, jobs, payments, totals, currency: overview?.currency || null, revenue: overview?.revenue || null, industry: pickIndustry(onboarding),
      summaryReady,
      jobsTruncated: fin?.truncated === true,
      booked: summaryReady ? summary.booked_cents : null,
      bookedCount: summaryReady ? summary.booked_count : null,
      invoicedCents: summaryReady ? summary.invoiced_cents : null,
      invoiceCount: summaryReady ? summary.invoiced_job_count : null,
      paidOnInvoiced: summaryReady ? summary.paid_on_invoiced_cents : null,
      jobsAvailable,
      recentJobs,
      calendarAvailable,
      notificationsAvailable,
      upcoming: calendarAvailable
        ? calendar.events.filter(e =>
            Date.parse(e.end) > Date.now() &&
            !['completed','cancelled','closed'].includes(e.status)
          ).sort((a,b) =>
            Date.parse(a.start) - Date.parse(b.start)
          ).slice(0,4)
        : [],
      zone: calendarZone || zoneOf(onboarding),
      notes: notificationsAvailable
        ? notes.notifications.slice(0,4)
        : null,
      unread: notificationsAvailable ? notes.unread : null,
    };
    cacheAt = Date.now(); return cache;
  }
  const synthetic = () => (document.body.dataset.isolatedPreview === 'true' ? '<span class="lx-synthetic">Synthetic demo data</span>' : '');
  const kpi = (href, ico, label, value, note, cls = '', delta = '') => `<a class="lx-card lx-kpi ${cls}" href="${href}"><span class="lx-ico">${icon(ico)}</span><small>${esc(label)}</small><strong>${esc(value)}</strong><span>${esc(note)}</span>${delta || ''}</a>`;
  function paidChange(d) {
    if (!revenueReady(d)) return '';
    const cur = d.revenue.current_cents;
    const prev = d.revenue.previous_cents;
    if (!cur && !prev) return '';
    if (!prev) return '<em class="lx-delta up">New this period</em>';
    const pct = Math.round(((cur - prev) / prev) * 100), dir = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
    return `<em class="lx-delta ${dir}" title="Compared with the previous 30 days">${pct > 0 ? '↑' : pct < 0 ? '↓' : '→'} ${Math.abs(pct)}% vs previous 30 days</em>`;
  }
  // The workspace's own time zone decides what "today" means; the browser's is the fallback.
  function zoneOf(ob) { const z = ob?.organisation?.timezone || ob?.profile?.timezone || ''; try { if (z) { new Intl.DateTimeFormat('en-AU', { timeZone: z }); return z; } } catch {} return undefined; }
  const dayKey = (t, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const ago = (iso, zone) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', timeZone: zone }); };
  function notePanel(d) {
    if (!d.notificationsAvailable) return `<section class="lx-card lx-panel cc3-notes"><header><h3>${icon('bell')}Notifications</h3></header><p class="lx-empty" role="status">Notifications are currently unavailable.</p></section>`;
    const items = d.notes.map((n) => `<li class="${n.read_at ? '' : 'unread'}"><span class="cc3-note-ico">${icon(n.urgent ? 'alert' : 'bell')}</span><div><b>${esc(n.title || 'Notification')}</b><small>${esc(ago(n.created_at, d.zone))}</small></div></li>`).join('');
    return `<section class="lx-card lx-panel cc3-notes"><header><h3>${icon('bell')}Notifications</h3>${d.unread ? `<span class="lx-tag warn">${d.unread} unread</span>` : ''}</header>
      ${items ? `<ul class="cc3-note-list">${items}</ul>` : '<p class="lx-empty">No notifications yet.</p>'}
      <button type="button" class="cc3-link" data-lx-open-notes>View all notifications →</button></section>`;
  }
  const scheduleList = (d) => {
    if (!d.calendarAvailable) {
      return '<p class="lx-empty" role="status">Calendar unavailable or access restricted.</p>';
    }

    if (!d.upcoming.length) {
      return '<p class="lx-empty">No visible upcoming events in the next 30 days.</p>';
    }

    const types = {
      booking: 'Job booking',
      appointment: 'Appointment',
      meeting: 'OPRUN meeting',
      zoom: 'Zoom meeting'
    };

    return `<ul class="lx-list">${d.upcoming.map(e => {
      const w = when(e.start, d.zone);
      const [status, colour] = (Object.hasOwn(STATUS,e.status) ? STATUS[e.status] : null) ||
        [String(e.status || '').replace(/_/g,' '),'info'];

      return `<li>
        <time>${esc(w.time)}<small style="display:block">${esc(w.day)}</small></time>
        <div><b>${esc(e.title)}</b><small>${esc(Object.hasOwn(types,e.type) ? types[e.type] : 'Calendar event')}</small></div>
        <span class="lx-tag ${colour}">${esc(status)}</span>
      </li>`;
    }).join('')}</ul>`;
  };
  const collection = (d) => {
    if (!d.finance || !d.summaryReady ||
        !Number.isSafeInteger(d.invoicedCents) ||
        !Number.isSafeInteger(d.paidOnInvoiced) ||
        d.invoicedCents <= 0 ||
        d.paidOnInvoiced < 0 ||
        d.paidOnInvoiced > d.invoicedCents) return null;
    return Math.round(
      d.paidOnInvoiced / d.invoicedCents * 100
    );
  };

  // CENTRAL-238: Command Centre composed to the Founder's reference screens (desktop dark/light, mobile).
  const SCENE = { transport: 'cinematic/transport.webp', trades: 'cinematic/trades.webp', construction: 'cinematic/trades.webp',
    retail: 'cinematic/retail.webp', cleaning: 'industry/cleaning-1400.webp', clinic: 'industry/clinic-1400.webp',
    hospitality: 'industry/hospitality-1400.webp', professional: 'industry/professional-1400.webp' };
  function commandDeck(d) {
    const first = ($('#first-name')?.textContent || '').trim(), org = ($('#org-name-side')?.textContent || '').trim();
    const hour = Number(new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit', hourCycle: 'h23', timeZone: d.zone
    }).format(new Date())), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const fin = d.finance;
    const industry = d.industry || INDUSTRY.find(([, pattern]) => pattern.test(org))?.[0] || '';
    const scene = 'earth-horizon-1600.webp';
    const today = new Date().toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: d.zone });
    const jobsOpen = d.bookedCount;
    const tile = (href, ico, label) => `<a href="${href}">${icon(ico)}<span>${esc(label)}</span></a>`;
    return `
    <header class="lx-hero cc3-mast" data-scene="${esc(industry || 'operations')}">
      <img class="cc3-mast-art" src="/saas/media/${scene}" alt="" decoding="async" fetchpriority="high">
      <div class="cc3-mast-copy"><p class="cc3-kicker"><span>Command Centre</span><span class="cc3-date">${esc(today)}</span></p>
        <h2>${greet}${first && first !== 'there' ? `, <em>${esc(first)}</em>` : ''}</h2>
        <p class="cc3-org">${esc(org || 'Your business')} <span aria-hidden="true">·</span> here’s your business at a glance.</p>
        <div class="lx-hero-meta cc3-mast-actions"><button type="button" class="lx-btn lx-btn-gold cc3-btn-primary" data-lx-proxy="assistant">${icon('spark')}<span>Ask Oprun AI</span></button><button type="button" class="lx-btn lx-btn-glass" data-lx-proxy="jobs">${icon('case')}<span>Open job pool</span></button><button type="button" class="lx-btn lx-btn-glass" data-lx-proxy="workforce">${icon('people')}<span>AI workforce</span></button>${synthetic()}</div></div>
    </header>
    ${fin ? `<div class="lx-kpis cc3-kpis">
      ${kpi('#work/jobs', 'quote', 'Booked work', money(d.booked, true, d.currency), d.summaryReady ? `${jobsOpen} ${jobsOpen === 1 ? 'job' : 'jobs'} not yet invoiced` : 'Reporting unavailable', 'lead')}
      ${kpi('#money/invoices', 'invoice', 'Invoiced', money(d.invoicedCents, true, d.currency), d.summaryReady ? `${d.invoiceCount} ${d.invoiceCount === 1 ? 'job' : 'jobs'} invoiced` : 'Reporting unavailable', 'tone-blue')}
      ${kpi('#money/payments', 'card', 'Paid, last 30 days', money(revenueReady(d) ? d.revenue.current_cents : null, true, d.currency), `${revenueReady(d) ? d.revenue.current_count + ' payments in this period' : 'Reporting unavailable'}`, 'tone-green', paidChange(d))}
      ${kpi('#money/payments', 'alert', 'Outstanding', money(d.totals.unpaid_cents, true, d.currency), (!Number.isSafeInteger(d.totals.overdue_count) || !Number.isSafeInteger(d.totals.unpaid_count) || d.totals.overdue_count < 0 || d.totals.unpaid_count < 0 || d.totals.overdue_count > d.totals.unpaid_count) ? 'Payment status unavailable' : d.totals.overdue_count ? `${d.totals.overdue_count} overdue` : `${d.totals.unpaid_count} unpaid, none overdue`, d.totals.overdue_count ? 'alert tone-red' : 'tone-red')}
    </div>` : ''}
    <nav class="cc3-tiles" aria-label="Go to">
      ${tile('#work/enquiries', 'inbox', 'Enquiries')}${tile('#work/quotes', 'quote', 'Quotes')}${tile('#work/jobs', 'case', 'Jobs')}
      ${tile(fin ? '#money/ledger' : '#work/bookings', fin ? 'card' : 'cal', fin ? 'Finance' : 'Bookings')}${tile('#customers/directory', 'people', 'Customers')}${tile(fin ? '#money/reports' : '#today/assistant', fin ? 'invoice' : 'spark', fin ? 'Reports' : 'Oprun AI')}
    </nav>
    <div class="cc3-grid">
      ${fin ? `<section class="lx-card lx-panel cc3-revenue"><header><h3>${icon('card')}Revenue overview</h3>${synthetic() || '<span class="lx-tag">Last 30 days</span>'}</header>
        ${chartPanel(d, 'Payments received in the last 30 days')}</section>
      <section class="lx-card lx-panel cc3-summary"><header><h3>${icon('invoice')}Business summary</h3><a href="#money/ledger">Finance</a></header>
        <div class="lx-ring">${ring(collection(d), 'collected')}<ul class="lx-legend">
          <li><span><i></i>Invoiced</span><b>${esc(money(d.invoicedCents, true, d.currency))}</b></li>
          <li><span><i style="background:var(--lx-ok)"></i>Paid</span><b>${esc(money(d.paidOnInvoiced, true, d.currency))}</b></li>
          <li><span><i style="background:var(--lx-bad)"></i>Outstanding</span><b>${esc(money(d.totals.unpaid_cents, true, d.currency))}</b></li></ul></div></section>` : ''}
      <aside class="lx-card cc3-ai" aria-label="Oprun AI">
        <img class="cc3-orb" src="/saas/media/cinematic/ai-orb.webp" alt="" decoding="async">
        <h3>Oprun AI</h3><p>Ask anything about your jobs, quotes, customers or money. Supported workflows use your configured permissions and approval controls.</p>
        <button type="button" class="lx-btn lx-btn-gold cc3-talk" data-lx-proxy="assistant">${icon('spark')}<span>Talk to Oprun AI</span></button>
        <nav class="cc3-ai-tiles" aria-label="Ask Oprun AI to">${tile('#work/quotes', 'quote', 'Create quote')}${tile('#work/bookings', 'cal', 'Schedule job')}${fin ? tile('#money/reports', 'invoice', 'Reports') : tile('#today/assistant', 'spark', 'Ask AI')}</nav>
      </aside>
      <section class="lx-card lx-panel cc3-jobs">
        <header><h3>${icon('case')}Recent bookings</h3><a href="#work/jobs">View jobs</a></header>
        ${!d.jobsAvailable
          ? '<p class="lx-empty" role="status">Bookings unavailable or access restricted.</p>'
          : !d.recentJobs.length
            ? '<p class="lx-empty">No visible recent bookings in the past 30 days.</p>'
             : `<ul class="cc4-bookings" aria-label="Recent bookings">
                ${d.recentJobs.map(j => {
                  const [st,c] = (Object.hasOwn(STATUS,j.status) ? STATUS[j.status] : null) ||
                    [String(j.status).replace(/_/g,' '),'info'];
                  const scheduled = Number.isFinite(Date.parse(j.start_at))
                    ? when(j.start_at,d.zone).day
                    : 'Not scheduled';
                  return `<li>
                    <div class="cc4-booking-copy">
                      <b>${esc(j.title)}</b>
                      <small>${esc(scheduled)}</small>
                    </div>
                    <span class="lx-tag ${c}">${esc(st)}</span>
                  </li>`;
                }).join('')}
              </ul>`}
      </section>
      <section class="lx-card lx-panel cc3-schedule">
        <header><h3>${icon('cal')}Upcoming schedule</h3><a href="#work/bookings">Calendar</a></header>
        ${scheduleList(d)}
      </section>
      ${notePanel(d)}
      <section class="lx-card lx-panel cc3-quick"><header><h3>${icon('spark')}Quick actions</h3></header><nav class="lx-actions cc3-actions" aria-label="Quick actions">
        <a class="cc3-action-primary" href="#work/enquiries">${icon('plus')}New enquiry</a><a href="#work/quotes">${icon('quote')}Create quote</a>
        ${fin ? `<a href="#money/invoices">${icon('invoice')}Create invoice</a><a href="#money/payments">${icon('card')}Record payment</a>` : `<a href="#work/jobs">${icon('cal')}My jobs</a>`}</nav></section>
    </div>`;
  }

  function financeHero() {
    return `
    <div class="lx-hero">${heroArt('finance')}
      <div><p class="lx-eyebrow">Finance</p><h2>Finance <em>Workspace</em></h2><p>Quotes, invoices, payments and business performance in one place.</p><div class="lx-hero-meta">${synthetic()}</div></div></div>
`;
  }

  function financeDeck(d) {
    if (!d.finance) {
      return '<section class="lx-card lx-panel"><h3>Finance overview</h3><p class="lx-empty" role="status">Financial reporting is temporarily unavailable. Refresh to try again.</p></section>';
    }
    const invoiceCount = d.invoiceCount;
    const sub = (location.hash.split('/')[1] || 'ledger');
    const tab = (h, t) => `<a href="#money/${h}"${sub === h ? ' aria-current="page"' : ''}>${t}</a>`;
    const recent = [
      ...d.payments.filter((p) => p.status === 'paid').map((p) => ({ at: p.paid_at, type: 'Payment', ref: p.receipt_no || '', who: p.customer_name || p.job_title, amount: p.amount_cents, currency: String(p.currency || '').toUpperCase(), status: ['Paid', 'ok'] })),
      ...d.jobs.filter((j) => j.invoice_issued_at).map((j) => ({ at: j.invoice_issued_at, type: 'Invoice', ref: j.title, who: '', amount: j.price_cents, status: j.owing_cents > 0 ? [j.paid_cents > 0 ? 'Part paid' : 'Unpaid', 'warn'] : ['Paid', 'ok'] })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 6);
    return `
    <div class="lx-kpis cc3-kpis">
      ${kpi('#work/quotes', 'quote', 'Booked work', money(d.booked, true, d.currency), 'Not yet invoiced', 'lead')}
      ${kpi('#money/invoices', 'invoice', 'Invoiced', money(d.invoicedCents, true, d.currency), d.summaryReady ? `${invoiceCount} ${invoiceCount === 1 ? 'job' : 'jobs'} invoiced` : 'Reporting unavailable', 'tone-blue')}
      ${kpi('#money/payments', 'card', 'Payments', money(revenueReady(d) ? d.revenue.current_cents : null, true, d.currency), 'Last 30 days', 'tone-green', paidChange(d))}
      ${kpi('#money/payments', 'alert', 'Outstanding', money(d.totals.unpaid_cents, true, d.currency), d.totals.overdue_count ? `${d.totals.overdue_count} overdue` : 'None overdue', d.totals.overdue_count ? 'alert tone-red' : 'tone-red')}
    </div>
    <div class="lx-grid">
      <section class="lx-card lx-panel"><header><h3>${icon('card')}Revenue overview</h3>${synthetic() || '<span class="lx-tag">Last 30 days</span>'}</header>
        ${chartPanel(d, 'Payments received in the last 30 days')}</section>
      <div class="lx-finance-aside">
        <section class="lx-card lx-panel"><header><h3>${icon('spark')}Quick actions</h3></header><nav class="lx-actions cc3-actions" aria-label="Finance actions">
          <a href="#work/quotes">${icon('quote')}Create quote</a><a href="#money/invoices">${icon('invoice')}Create invoice</a><a href="#money/payments">${icon('card')}Record payment</a></nav></section>
        <section class="lx-card lx-panel"><header><h3>${icon('invoice')}Invoice collection</h3></header><div class="lx-ring">${ring(collection(d), 'invoice collection')}<ul class="lx-legend">
          <li><span><i></i>Invoiced</span><b>${esc(money(d.invoicedCents, true, d.currency))}</b></li><li><span><i style="background:var(--lx-ok)"></i>Paid</span><b>${esc(money(d.paidOnInvoiced, true, d.currency))}</b></li>
          <li><span><i style="background:var(--lx-bad)"></i>Outstanding</span><b>${esc(money(d.totals.unpaid_cents, true, d.currency))}</b></li></ul></div></section>
      </div>
    </div>
    <section class="lx-card lx-panel"><header><h3>${icon('card')}Recent activity</h3><a href="#money/payments">View all</a></header>
      ${recent.length ? `<div class="lx-activity-table"><table class="lx-table"><thead><tr><th>Type</th><th>Reference</th><th>Customer</th><th>Status</th><th>Amount</th><th>Date</th></tr></thead><tbody>
      ${recent.map((r) => `<tr><td><b>${esc(r.type)}</b></td><td>${esc(r.ref)}</td><td>${esc(r.who)}</td><td><span class="lx-tag ${r.status[1]}">${esc(r.status[0])}</span></td><td><b>${esc(money(r.amount, false, r.type === 'Payment' ? r.currency : null))}</b></td><td>${r.at ? esc(when(r.at).day) : "—"}</td></tr>`).join('')}</tbody></table></div>
      <ul class="lx-activity-mobile" aria-label="Recent transactions">
        ${recent.map((r) => `<li class="lx-transaction">
          <div class="lx-transaction-icon">
            ${icon(r.type === 'Payment' ? 'card' : 'invoice')}
          </div>
          <div class="lx-transaction-detail">
            <strong>${esc(r.type)}</strong>
            ${r.ref ? `<span>${esc(r.ref)}</span>` : ''}
            ${r.who ? `<span>${esc(r.who)}</span>` : ''}
            <small>${r.at ? esc(when(r.at).day) : '—'}</small>
          </div>
          <div class="lx-transaction-value">
            <strong>${esc(money(r.amount, false, r.type === 'Payment' ? r.currency : null))}</strong>
            <span class="lx-tag ${r.status[1]}">${esc(r.status[0])}</span>
          </div>
        </li>`).join('')}
      </ul>` : '<p class="lx-empty">No invoices or payments yet.</p>'}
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
  document.addEventListener('click', (e) => { if (e.target.closest('[data-lx-open-notes]')) (document.querySelector('.app-topbar [aria-label="Notifications"]') || document.querySelector('[aria-label="Notifications"]'))?.click(); });
  let busy = false, queued = false;
  async function render() {
    if (retired || $('#workspace')?.hidden) return;
    if (busy) { queued = true; return; }
    const hash = location.hash;
    const command = !hash || /^#(?:today(?:\/home)?|dashboard)$/.test(hash);
    const finance = /^#(?:money\/ledger|finance)$/.test(hash);
    const prior = document.getElementById('lx-finance-deck');
    if (prior) prior.hidden = true;
    const priorHero = document.getElementById('lx-finance-hero');
    if (priorHero) priorHero.hidden = true;
    if (!command && !finance) return;
    const revision = scopeRevision;
    busy = true;
    try {
      const data = await load(revision);
      if (!data || retired || revision !== scopeRevision || hash !== location.hash) return;
      const jobsView = $('#jobs-view');
      if (jobsView) jobsView.dataset.lxIndustry = data.industry;
      if (command && !$('#dashboard-view')?.hidden) {
        const deck = mount('dashboard-view', 'lx-command-deck', '.dashboard-heading');
        if (deck) deck.innerHTML = commandDeck(data);
      }
      if (finance && !data.finance) {
        document.getElementById('lx-finance-deck')?.remove();
        document.getElementById('lx-finance-hero')?.remove();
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
        hero.innerHTML = financeHero();
        hero.hidden = false;
        const deck = mount('finance-view', 'lx-finance-deck', '.fin-tabs');
        if (deck) {
          deck.innerHTML = financeDeck(data);
          deck.hidden = false;
        }
      }
    } finally {
      busy = false;
      if (queued) { queued = false; void render(); }
    }
  }

  addEventListener('superpro:access-changed', () => {
    scopeRevision++;
    cache = null;
    cacheAt = 0;
    $('#jobs-view')?.removeAttribute('data-lx-industry');
    for (const id of [
      'lx-command-deck',
      'lx-finance-deck',
      'lx-finance-hero'
    ]) document.getElementById(id)?.remove();
    if (!retired) void render();
  });

  addEventListener('superpro:context-invalidated', () => {
    scopeRevision++;
    retired = true;
    cache = null;
    $('#jobs-view')?.removeAttribute('data-lx-industry');
    for (const id of ['lx-command-deck', 'lx-finance-deck', 'lx-finance-hero']) document.getElementById(id)?.remove();
  });
  addEventListener('gds:viewchange', () => void render());

  // Pinned navigation on wide desktops: the business drawer stays open beside the page (CENTRAL-154 decision).
  const wide = matchMedia('(min-width: 1280px)');
  function pin() {
    const rail = $('.nested-rail'); if (!rail) return;
    const on = wide.matches; document.body.dataset.luxRail = on ? 'pinned' : 'drawer';
    if (!rail.querySelector(':scope > .lx-rail-tagline')) { const t = document.createElement('p'); t.className = 'lx-rail-tagline'; t.setAttribute('aria-hidden', 'true'); t.textContent = 'RUN THE WORLD.'; rail.prepend(t); }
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

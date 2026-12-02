/* Shared, permission-filtered presentation. Authorisation remains on the server. */
(() => {
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const media = matchMedia('(max-width: 1024px)');
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* preferences are optional */ } };
  const dirty = new Map();
  const values = (form) => JSON.stringify([...form.elements].filter(e => e.name && !['password', 'hidden', 'submit', 'button'].includes(e.type)).map(e => [e.name, e.type === 'file' ? [...e.files].map(f => [f.name, f.size, f.lastModified]) : ['checkbox', 'radio'].includes(e.type) ? e.checked : e.value]));
  document.addEventListener('focusin', e => { const f = e.target.form; if (f && !dirty.has(f)) dirty.set(f, values(f)); });
  document.addEventListener('reset', e => dirty.delete(e.target));
  document.addEventListener('superpro:form-saved', e => { if (e.target.tagName === 'FORM') dirty.delete(e.target); });
  // Save acknowledgement from the real form lifecycle: requests that a submit starts (within a short window) belong to
  // it. Only if every one of them succeeds do the submitted values become the new baseline; any failure keeps the
  // warning, and edits made after submitting still count. Values stay in memory only.
  let pending = null, draftGeneration = 0;
  const clearEdits = () => { pending = null; draftGeneration += 1; dirty.clear(); };
  window.addEventListener('superpro:context-invalidated', clearEdits);
  window.addEventListener('pagehide', clearEdits);
  document.addEventListener('submit', e => {
    const form = e.target; if (form?.tagName !== 'FORM') return;
    const job = { form, generation: draftGeneration, snapshot: values(form), open: 0, failed: false, used: false };
    pending = job; setTimeout(() => { if (pending === job) pending = null; settle(job); }, 1500);
  }, true);
  const settle = (job) => { if (job.generation !== draftGeneration || job.open || pending === job || !job.used || job.failed || !dirty.has(job.form)) return; dirty.set(job.form, job.snapshot); };
  const nativeFetch = window.fetch?.bind(window);
  if (nativeFetch) window.fetch = function (input, init) {
    const job = pending, method = String(init?.method || input?.method || 'GET').toUpperCase();
    // Background presence/regulatory work is explicitly separate from form saves.
    // It may finish later or fail without changing a submitted form's state.
    const {superproBackground = false, ...requestInit} = init || {};
    const p = nativeFetch(input, requestInit);
    if (!job || superproBackground || method === 'GET' || method === 'HEAD') return p;
    job.open += 1; job.used = true;
    p.then(r => { if (!r.ok) job.failed = true; }, () => { job.failed = true; }).finally(() => { job.open -= 1; settle(job); });
    return p;
  };
  const hasEdits = () => { for (const [f, baseline] of dirty) { if (!f.isConnected) dirty.delete(f); else if (f.closest('.view:not([hidden]),#console-content,dialog[open]') && values(f) !== baseline) return true; } return false; };
  const canLeave = () => !hasEdits() || confirm('Leave this page? Changes you have not saved may be lost.');
  window.addEventListener('beforeunload', e => { if (hasEdits()) { e.preventDefault(); e.returnValue = ''; } });

  const mobileCopy = {
    en: ['Home', 'Work', 'Call', 'AI', 'More', 'Mobile navigation', 'Close', 'Checking calling setup…', 'Business calling is unavailable. A workspace administrator can review phone setup.', 'Business calling is ready. Open Phone for contacts, recent calls and the dial pad.', 'Open Phone', 'Calling status could not be checked. Close this panel and try again.'],
    hi: ['होम', 'काम', 'कॉल', 'एआई', 'और', 'मोबाइल नेविगेशन', 'बंद करें', 'कॉल सेटअप जाँचा जा रहा है…', 'व्यावसायिक कॉलिंग उपलब्ध नहीं है। कार्यक्षेत्र के प्रशासक फ़ोन सेटअप की समीक्षा कर सकते हैं।', 'व्यावसायिक कॉलिंग तैयार है। संपर्क, हाल की कॉल और डायल पैड के लिए फ़ोन खोलें।', 'फ़ोन खोलें', 'कॉलिंग की स्थिति जाँची नहीं जा सकी। पैनल बंद करके फिर प्रयास करें।'],
    ur: ['ہوم', 'کام', 'کال', 'اے آئی', 'مزید', 'موبائل نیویگیشن', 'بند کریں', 'کال کی ترتیبات کی جانچ جاری ہے…', 'کاروباری کالنگ دستیاب نہیں ہے۔ ورک اسپیس کا منتظم فون کی ترتیبات دیکھ سکتا ہے۔', 'کاروباری کالنگ تیار ہے۔ رابطوں، حالیہ کالز اور ڈائل پیڈ کے لیے فون کھولیں۔', 'فون کھولیں', 'کالنگ کی حیثیت معلوم نہیں ہو سکی۔ پینل بند کر کے دوبارہ کوشش کریں۔'],
    ar: ['الرئيسية', 'العمل', 'اتصال', 'الذكاء الاصطناعي', 'المزيد', 'التنقل على الهاتف', 'إغلاق', 'جارٍ التحقق من إعداد الاتصال…', 'الاتصال التجاري غير متاح. يمكن لمسؤول مساحة العمل مراجعة إعداد الهاتف.', 'الاتصال التجاري جاهز. افتح الهاتف لعرض جهات الاتصال والمكالمات الأخيرة ولوحة الأرقام.', 'افتح الهاتف', 'تعذر التحقق من حالة الاتصال. أغلق النافذة وحاول مرة أخرى.']
  };
  const mobileLocale = () => {
    const { dataset, lang } = document.documentElement;
    const selected = (dataset.preferredLocale || lang).split('-')[0];
    return Object.hasOwn(mobileCopy, selected) ? selected : 'en';
  };
  const copy = () => mobileCopy[mobileLocale()];
  const phoneRoles = new Set(['owner', 'admin', 'manager', 'super_admin', 'director']);

  function mobileNavigation(shell) {
    const mobile = matchMedia('(max-width: 760px)');
    const row = make('div', 'signature-mobile-primary');
    const dialog = make('dialog', 'signature-call-dialog');
    const title = make('h2');
    title.id = 'signature-call-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const status = make('p');
    status.setAttribute('role', 'status');
    const phone = make('a', 'secondary-button');
    const close = make('button', 'secondary-button');
    close.type = 'button';
    close.autofocus = true;
    close.onclick = () => dialog.close();
    dialog.append(title, status, phone, close);
    document.body.append(dialog);

    let request, signature, suspended = false;
    const canCall = () => phoneRoles.has(window.GDS_SESSION?.user?.role) && shell.pages?.some(page => page.id === 'dialer');
    const dismiss = () => {
      request?.abort();
      request = null;
      phone.removeAttribute('href');
      phone.hidden = true;
      if (dialog.open) dialog.close();
    };
    dialog.addEventListener('close', () => { if (!dialog.open) dismiss(); });
    window.addEventListener('superpro:context-invalidated', () => { suspended = true; dismiss(); sync(); });
    window.addEventListener('superpro:access-changed', () => { dismiss(); sync(); });
    window.addEventListener('pagehide', () => { suspended = true; dismiss(); });
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    window.addEventListener('hashchange', dismiss);
    mobile.addEventListener('change', () => { if (!mobile.matches) dismiss(); sync(); });

    async function calling() {
      if (!canCall() || suspended || dialog.open) return;
      const [, , heading, , , , closeLabel, checking, unavailable, ready, open, failed] = copy();
      dialog.lang = mobileLocale();
      title.textContent = heading;
      close.textContent = closeLabel;
      status.textContent = checking;
      phone.hidden = true;
      dialog.showModal();
      const operation = new AbortController();
      request = operation;
      const session = window.GDS_SESSION;
      const current = () => request === operation && session === window.GDS_SESSION && dialog.open && canCall() && !suspended;
      try {
        const result = await fetch('/api/saas/comms/dial', { credentials: 'same-origin', signal: operation.signal });
        if (!current()) return;
        if (result.status === 401 || result.status === 403) { status.textContent = unavailable; return; }
        if (!result.ok) throw new Error('Calling status unavailable');
        const state = await result.json();
        if (!current()) return;
        const enabled = state.ok === true && (state.ready === true || state.web_phone === true);
        status.textContent = enabled ? ready : unavailable;
        if (enabled) {
          phone.textContent = open;
          phone.href = '#' + shell.pages.find(page => page.id === 'dialer').path;
          phone.hidden = false;
        }
      } catch {
        if (current()) status.textContent = failed;
      }
    }
    phone.addEventListener('click', event => {
      if (!canLeave()) { event.preventDefault(); return; }
      dialog.close();
    });

    function sync() {
      const dock = document.getElementById('mobile-workspace-dock');
      const menu = dock?.querySelector('[data-dock-key="menu"]');
      if (!menu) return;
      const pages = shell.pages || [];
      const [home, work, call, ai, more, label] = copy();
      const workPage = ['enquiries', 'jobs', 'bookings'].map(id => pages.find(page => page.id === id)).find(Boolean);
      const destinations = [
        [home, 'i-grid', pages.find(page => page.id === 'dashboard')],
        [work, 'i-briefcase', workPage],
        [call, 'i-phone', canCall() ? pages.find(page => page.id === 'dialer') : null, calling],
        [ai, 'i-spark', pages.find(page => page.id === 'assistant')]
      ];
      const next = JSON.stringify([destinations.map(([name, , page]) => [name, page?.path]), more, suspended]);
      const markCurrent = () => {
        for (const button of row.querySelectorAll('[data-dock-key^="primary-"]')) {
          if (button.dataset.dockKey === 'primary-' + shell.active) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
        }
      };
      row.hidden = suspended;
      row.lang = mobileLocale();
      if (row.parentElement === dock && signature === next) { markCurrent(); return; }
      signature = next;
      dock.setAttribute('aria-label', label);
      const active = document.activeElement?.dataset.dockKey;
      const controls = destinations.flatMap(([name, icon, page, action]) => {
        if (!page) return [];
        const control = make(action ? 'button' : 'a', 'mobile-workspace-item');
        control.dataset.dockKey = 'primary-' + page.id;
        if (action) {
          control.type = 'button';
          control.classList.add('signature-call');
          control.setAttribute('aria-haspopup', 'dialog');
          control.onclick = action;
        } else {
          control.href = '#' + page.path;
          control.onclick = event => { if (!canLeave()) event.preventDefault(); };
        }
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const use = document.createElementNS(svg.namespaceURI, 'use');
        svg.setAttribute('aria-hidden', 'true');
        use.setAttribute('href', '#' + icon);
        svg.append(use);
        control.append(svg, make('span', 'mobile-workspace-label', name));
        return [control];
      });
      menu.removeAttribute('data-i18n-attr');
      menu.removeAttribute('title');
      menu.setAttribute('aria-label', more);
      const menuLabel = menu.querySelector('.mobile-workspace-label');
      menuLabel.removeAttribute('data-i18n');
      menuLabel.textContent = more;
      row.replaceChildren(...controls, menu);
      markCurrent();
      if (row.parentElement !== dock) dock.prepend(row);
      if (active && document.activeElement === document.body) row.querySelector(`[data-dock-key="${CSS.escape(active)}"]`)?.focus({preventScroll: true});
    }
    const dockObserver = new MutationObserver(() => {
      if (document.getElementById('mobile-workspace-dock')) { dockObserver.disconnect(); sync(); }
    });
    dockObserver.observe(document.body, { childList: true });
    new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'data-preferred-locale'] });
    return sync;
  }

  class Navigation {
    constructor({ rail, toggle, triggerHost, key, background = [], onSelect, autoHide = false, returnFocus }) {
      Object.assign(this, { rail, toggle, key, background, onSelect, autoHide, returnFocus });
      this.groups = []; this.active = ''; this.open = ''; this.drawer = false;
      document.body.dataset.navigation = 'nested';
      if (autoHide) document.body.dataset.navigationAutohide = 'true';
      rail.classList.add('nested-rail'); rail.id ||= 'business-navigation';
      this.nav = rail.querySelector('nav') || rail.appendChild(make('nav'));
      this.nav.setAttribute('aria-label', 'Pages');
      this.scrim = make('button', 'navigation-scrim'); this.scrim.type = 'button'; this.scrim.tabIndex = -1; this.scrim.setAttribute('aria-label', 'Close navigation'); this.scrim.hidden = true; document.body.append(this.scrim);
      this.trigger = make('button', 'navigation-mobile-trigger', '☰ Menu'); this.trigger.type = 'button'; this.trigger.setAttribute('aria-controls', rail.id); this.trigger.setAttribute('aria-expanded', 'false'); triggerHost.prepend(this.trigger);
      toggle.setAttribute('aria-label', 'Collapse navigation'); toggle.setAttribute('aria-controls', this.nav.id ||= rail.id + '-pages');
      toggle.onclick = () => (autoHide || media.matches) ? this.setDrawer(false) : this.setCollapsed(!this.collapsed);
      if (autoHide) this.trigger.setAttribute('aria-label', '☰ Menu');
      this.trigger.onclick = () => this.setDrawer(!this.drawer);
      this.scrim.onclick = () => this.setDrawer(false);
      this.nav.addEventListener('click', e => {
        const b = e.target.closest('[data-nav-group]');
        if (b) { this.open = this.open === b.dataset.navGroup ? '' : b.dataset.navGroup; this.paint(); return; }
        const a = e.target.closest('a[data-nav-page]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
        if (!canLeave()) { e.preventDefault(); return; }
        this.onSelect?.(a.dataset.navPage); if (autoHide || media.matches) this.setDrawer(false, autoHide);
      });
      this.rail.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); if (this.drawer) this.setDrawer(false); else if (this.collapsed) { const id = this.open; this.open = ''; this.paint(); this.nav.querySelector(`[data-nav-group="${CSS.escape(id)}"]`)?.focus(); } }
        if (e.key === 'Tab' && this.drawer) { const list = [...rail.querySelectorAll('a[href],button,select')].filter(x => !x.hidden && !x.disabled && x.getClientRects().length); const first = list[0], last = list.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
      });
      document.addEventListener('click', e => { if (autoHide && this.drawer && !rail.contains(e.target) && !this.trigger.contains(e.target)) { this.setDrawer(false); return; } if (this.collapsed && !rail.contains(e.target)) { this.open = ''; this.paint(); } });
      this.onMedia = () => { if (this.drawer) this.setDrawer(false); this.paint(); }; media.addEventListener('change', this.onMedia);
      // Moving to another page by link, notification, Back or Forward closes an open drawer, so its scrim never stays over the new page.
      this.onHash = () => { if (this.drawer) this.setDrawer(false, false); }; window.addEventListener('hashchange', this.onHash);
      this.setCollapsed(read(key) === 'collapsed');
      if (rail.id === 'business-navigation') this.syncMobile = mobileNavigation(this);
    }
    setCollapsed(value) { if (this.autoHide) value = false; this.collapsed = !!value; this.rail.dataset.expanded = String(!value); this.rail.dataset.compact = String(value); delete this.rail.dataset.collapsed; this.toggle.setAttribute('aria-expanded', String(!value)); this.toggle.setAttribute('aria-label', this.autoHide ? 'Close navigation' : value ? 'Expand navigation' : 'Collapse navigation'); this.toggle.querySelector('span:last-child')?.replaceChildren(document.createTextNode(this.autoHide ? 'Close navigation' : value ? 'Expand navigation' : 'Collapse navigation')); write(this.key, value ? 'collapsed' : 'expanded'); if (value) this.open = ''; this.paint(); }
    setDrawer(value, restore = true) {
      if (this.drawer === Boolean(value)) return;
      this.drawer = !!value; this.rail.dataset.drawer = String(value); this.trigger.setAttribute('aria-expanded', String(value)); this.scrim.hidden = !value; document.body.classList.toggle('navigation-drawer-open', value);
      this.background.forEach(e => { if (e) { if (value) { e.dataset.navWasInert = String(e.inert); e.inert = true; } else { e.inert = e.dataset.navWasInert === 'true'; delete e.dataset.navWasInert; } } });
      if (value) { this.rail.setAttribute('role', 'dialog'); this.rail.setAttribute('aria-modal', 'true'); } else { this.rail.removeAttribute('role'); this.rail.removeAttribute('aria-modal'); }
      this.paint(); if (value) this.toggle.focus(); else if (restore) (this.returnFocus?.() || this.trigger).focus();
    }
    setGroups(groups) {
      this.groups = groups; this.nav.replaceChildren();
      this.pages = groups.flatMap(g => g.pages); const ids = new Set(this.pages.map(p => p.id));
      this.parentOf = Object.fromEntries(this.pages.filter(p => p.parent && ids.has(p.parent) && p.parent !== p.id).map(p => [p.id, p.parent]));
      for (const g of groups) {
        const box = make('section', 'navigation-group'), b = make('button', 'portal-main-button navigation-group-toggle'); b.type = 'button'; b.dataset.navGroup = g.id;
        if (g.attribute) b.setAttribute(g.attribute, g.id);
        const icon = make('span', 'portal-icon'); icon.setAttribute('aria-hidden', 'true'); if (g.icon) icon.append(g.icon());
        b.append(icon, make('span', 'navigation-label', g.label), make('span', 'navigation-chevron', '⌄')); b.setAttribute('aria-label', g.label);
        const children = make('div', 'navigation-children'); children.id = this.rail.id + '-' + g.id; b.setAttribute('aria-controls', children.id);
        const more = make('details', 'navigation-more'); more.open = false;
        more.append(make('summary', '', window.OprunLocale?.translated?.('nav.more') ? window.OprunLocale.t('nav.more', { group: g.label }) : 'More ' + g.label.toLowerCase() + ' tools'));
        const link = (p, cls) => { const a = make('a', cls, p.label); a.href = '#' + p.path; a.dataset.navPage = p.id; a.setAttribute('aria-label', p.label); if (p.badge) { const badge = make('span', 'navigation-badge'); badge.dataset.badgeSource = p.badge; a.append(badge); } return a; };
        for (const p of g.pages) {
          if (this.parentOf[p.id]) continue; // TR-21: shown under its main page instead
          children.append(link(p, 'navigation-page'));
          const kids = this.pages.filter(c => this.parentOf[c.id] === p.id);
          if (kids.length) { const sub = make('div', 'navigation-subpages'); sub.dataset.navParent = p.id; sub.setAttribute('role', 'group'); sub.setAttribute('aria-label', p.label + ' tabs'); kids.forEach(c => sub.append(link(c, 'navigation-page navigation-subpage'))); children.append(sub); }
        }
        for (const p of g.pages.filter(p => p.secondary && !this.parentOf[p.id])) { children.querySelector(`[data-nav-page="${CSS.escape(p.id)}"]`)?.remove(); more.append(link(p, 'navigation-page')); }
        if (more.children.length > 1) children.append(more);
        box.append(b, children); this.nav.append(box);
      }
      this.setActive(this.active);
    }
    setActive(id) { this.active = id; const anchor = this.parentOf?.[id] || id; const g = this.groups.find(g => g.pages.some(p => p.id === anchor)); if (g) this.open = g.id; this.paint(); this.syncMobile?.(); }
    paint() {
      this.rail.inert = (this.autoHide || media.matches) && !this.drawer;
      this.rail.querySelectorAll('.navigation-group').forEach(box => { const b = box.firstElementChild, id = b.dataset.navGroup, group = this.groups.find(g => g.id === id), open = id === this.open, active = group?.pages.some(p => p.id === (this.parentOf?.[this.active] || this.active)); b.setAttribute('aria-expanded', String(open)); b.classList.toggle('has-active', !!active); const children = b.nextElementSibling; children.hidden = !open;
        if (this.collapsed && !media.matches && open) { const r = b.getBoundingClientRect(); children.style.top = Math.max(8, Math.min(r.top, innerHeight - 220)) + 'px'; } else children.style.top = '';
        // Keep disclosure state under user control, even on a secondary deep link.
        children.querySelectorAll('a').forEach(a => { if (a.dataset.navPage === this.active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
        // Merged pages are listed under their main page while that page (or one of them) is open.
        const anchor = this.parentOf?.[this.active] || this.active;
        children.querySelectorAll('.navigation-subpages').forEach(sub => { sub.hidden = sub.dataset.navParent !== anchor; sub.previousElementSibling?.classList.toggle('has-active-child', anchor !== this.active && sub.dataset.navParent === anchor); });
      });
      const compact = String(this.collapsed && !media.matches); if (document.body.dataset.navigationCompact !== compact) document.body.dataset.navigationCompact = compact; // TR-72: written only when it changes
    }
    search(q) { q = String(q).trim().toLowerCase(); this.nav.querySelectorAll('.navigation-group').forEach(box => { const group = box.querySelector('[data-nav-group]'); const groupMatch = group.textContent.toLowerCase().includes(q); let hit = groupMatch; for (const a of box.querySelectorAll('a')) { a.hidden = !!q && !groupMatch && !a.textContent.toLowerCase().includes(q); if (!a.hidden) hit = true; } box.hidden = !hit; if (q && hit) { box.querySelectorAll('details').forEach(d => { d.open = true; }); box.querySelectorAll('.navigation-subpages').forEach(s => { s.hidden = false; }); box.lastElementChild.hidden = false; group.setAttribute('aria-expanded', 'true'); } }); if (!q) this.paint(); }
  }
  window.SuperProNavigation = { Navigation, canLeave, hasEdits };
})();

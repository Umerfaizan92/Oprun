/* Mobile presentation only: invoke the real permission-filtered controls and keep forms in place. */
(() => {
  const media = matchMedia('(max-width: 760px)');
  const make = (tag, cls, text) => {
    const node = document.createElement(tag); node.className = cls || '';
    if (text) node.textContent = text;
    return node;
  };
  const icon = (name) => {
    // A short code where no drawn icon fits, so pages never show a row of identical icons.
    if (String(name).startsWith('mono:')) { const t = make('b', 'mobile-workspace-mono', String(name).slice(5) || '•'); t.setAttribute('aria-hidden', 'true'); return t; }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name); svg.append(use); return svg;
  };
  // Each tab gets the closest drawn icon; a short code only where nothing fits.
  const ICON_RULES = [
    // Specific names first, so close neighbours in one bar get different icons.
    [/(?:^sent$)|(?:\bsend\b)|(?:outbox)/i, 'i-send'], [/spam|block|unsubscrib|suppress|opt.?out/i, 'i-ban'], [/profit|loss|trend|growth rate/i, 'i-trend'],
    [/cost|overhead|expense|spend/i, 'i-wallet'], [/(?:your number)|(?:numbers?$)|(?:phone number)/i, 'i-hash'], [/recent calls|call log|history|activity/i, 'i-history'],
    [/recording|voicemail|voice/i, 'i-mic'], [/(?:address)|(?:service.?area)|(?:location)|(?:current area)|(?:local area)|(?:area$)/i, 'i-pin'],
    [/appearance|design|theme|colou?r/i, 'i-palette'], [/compare|plan features|layers|catalogue/i, 'i-layers'], [/usage|add-on|limit|capacity/i, 'i-gauge'],
    [/guide|manual|library|handbook|how .* works/i, 'i-book'], [/owner|control centre/i, 'i-crown'], [/polic|governance|terms/i, 'i-scale'],
    [/marketing|campaign|promot/i, 'i-megaphone'], [/reorder|purchase|order stock|buy/i, 'i-cart'], [/^all |^open |list$|directory/i, 'i-list'],
    [/saved|bookmark|favourite/i, 'i-bookmark'], [/channel operations|operations|controls|preferences/i, 'i-sliders'], [/^create|^new |^add |^start/i, 'i-file-plus'],
    [/^action centre$|priorities/i, 'i-target'], [/^workflow guidance$/i, 'i-route'], [/your workspace|all features|workspace map/i, 'i-briefcase'],
    [/^enquir|unified inbox|^inbox|channel inbox|received/i, 'i-inbox'], [/quote|estimate|quotation/i, 'i-quote'],
    [/invoice|receipt|gst|bas\b|sales doc/i, 'i-receipt'], [/booking|calendar|schedul/i, 'i-calendar'],
    [/job|work order|dispatch/i, 'i-tool'], [/stock|suppl|reorder|inventory/i, 'i-box'], [/archiv/i, 'i-archive'],
    [/mail|sent|spam|unsubscrib|suppress/i, 'i-mail'], [/call|phone|number|sms|receptionist/i, 'i-phone'],
    [/chat|message|conversation|content & replies/i, 'i-chat'], [/review|score/i, 'i-star'],
    [/payment|refund|paid|owed|bank|cost|profit|money|ledger|reconcil|get paid/i, 'i-coin'], [/billing|plan|usage|add-on/i, 'i-card'],
    [/report|summary|analytics|overview|keyword|insight|decision/i, 'i-chart'], [/help|support|manual|faq|complaint|guide/i, 'i-help'],
    [/about you|your role|profile|contact|address|applicant|worker|offshore/i, 'i-user'], [/staff|team|people|customer|member|access|roles/i, 'i-users'],
    [/polic|consent|lock|protected|security|trust|safety|safeguard/i, 'i-lock'], [/approval|compliance|rule|audit|governance/i, 'i-shield'],
    [/import|backup|upload|export|print/i, 'i-upload'], [/^new |create|^add /i, 'i-plus'], [/check|ready|readiness|flagged|task/i, 'i-check'],
    [/\bai\b|assistant|suggest|automat|growth hub/i, 'i-spark'], [/seo|search|google/i, 'i-search'],
    [/website|site|domain|link|connect|integration/i, 'i-link'], [/video|media|post|social|campaign|studio|creative|marketing/i, 'i-video'],
    [/activity|history|queue|log|recent/i, 'i-clock'], [/setting|appearance|brand|business|design|facts/i, 'i-building'],
    [/document|record|form|template|draft|specification|schema|file/i, 'i-doc'], [/next|step|start/i, 'i-arrow'], [/notification|alert|attention|fail|error|blocked/i, 'i-bell'], [/most used|favou?rite/i, 'i-star']
  ];
  const POOL = ['i-doc', 'i-grid', 'i-layers', 'i-list', 'i-bookmark', 'i-sliders', 'i-target', 'i-clock'];
  const mono = label => 'mono:' + String(label).replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const candidates = label => [...new Set([...ICON_RULES.filter(([re]) => re.test(label)).map(([, ic]) => ic), ...POOL])];
  const sectionIcon = label => ICON_RULES.find(([re]) => re.test(label))?.[1] || mono(label);
  // Within one bar no two items share an icon: each takes its best match that is still free.
  const rowIcons = labels => { const used = new Set(); return labels.map(l => { const ic = candidates(l).find(c => !used.has(c)) || mono(l); used.add(ic); return ic; }); };
  // Shared with the Your Workspace feature grid so both use the same icon for the same feature.
  window.OprunIconFor = sectionIcon;
  // Single-page menu groups borrow their closest related pages.
  const RELATED = { customers: ['enquiries', 'quotes', 'jobs', 'unifiedinbox', 'businessinvoices'] };
  let dock, menu, sections, actions, frame, signature = '', resize;
  const watched = new WeakSet();
  const badges = new MutationObserver(() => queue());
  const watch = node => { if (node && !watched.has(node)) { watched.add(node); badges.observe(node, {childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','class','aria-label','data-drawer']}); } };
  const badgeValue = node => node && !node.hidden ? node.textContent.trim() : '';
  const addBadge = (control, count) => { if (!count || count === '0') return; control.append(make('small','mobile-workspace-badge',count)); control.setAttribute('aria-label', control.getAttribute('aria-label') + ', ' + count + ' unread'); };
  // Ignore our own mobile-only hiding of the source list; honour all its parent panels and native states.
  const availableList = list => {
    for (let node = list; node && !node.matches('.view'); node = node.parentElement) {
      if (node.hidden || node.classList.contains('focus-inactive')) return false;
      if (node !== list && getComputedStyle(node).display === 'none') return false;
    }
    return !list.hidden;
  };
  const DOCK_I18N = { menu: 'chrome.allFeatures', ask: 'chrome.askOprun', chat: 'chrome.officeChat' };
  function control(label, symbol, action, current, key) {
    const b = make('button', 'mobile-workspace-item'); b.type = 'button'; b.dataset.dockKey = key;
    b.title = label; b.setAttribute('aria-label', label);
    const plate = make('span', 'mobile-workspace-icon'); plate.append(icon(symbol));
    const text = make('span', 'mobile-workspace-label', label), i18n = DOCK_I18N[key];
    if (i18n) { text.dataset.i18n = i18n; b.dataset.i18nAttr = `title=${i18n};aria-label=${i18n}`; } // Prompt 03 L5: translated as it appears
    b.append(plate, text);
    if (current) b.setAttribute('aria-current', current);
    b.addEventListener('click', action); return b;
  }
  function ensureActiveSectionVisible() {
    requestAnimationFrame(() => {
      if (!dock || dock.hidden || !sections?.isConnected || sections.hidden) return;
      const active =
        sections.querySelector('[aria-current]:focus') ||
        sections.querySelector('[aria-current]');
      if (!active || !active.getClientRects().length) return;
      const bounds = sections.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      const left = bounds.left + sections.clientLeft;
      const right = left + sections.clientWidth;
      const delta = item.left < left
        ? item.left - left
        : item.right > right
          ? item.right - right
          : 0;
      if (Math.abs(delta) > 0.5) {
        if (typeof sections.scrollBy === 'function') {
          sections.scrollBy({left:delta,top:0,behavior:"instant"});
        } else {
          sections.scrollLeft += delta;
        }
      }
    });
  }
  function refresh() {
    frame = null;
    const workspace = document.getElementById('workspace'), nav = window.SuperProNav, session = window.GDS_SESSION;
    if (!workspace || workspace.hidden || !nav || !session || !document.body.classList.contains('portal-workspace')) {
      if (dock) dock.hidden = true; return;
    }
    const root = workspace.querySelector('.view:not([hidden])'); if (!root) return;
    const view = root.id.replace(/-view$/, '');
    if (!nav.sequence(session.user.role).includes(view)) { if (dock) dock.hidden = true; return; }
    if (!dock) {
      dock = make('nav', 'mobile-workspace-dock'); dock.id = 'mobile-workspace-dock'; dock.setAttribute('aria-label', 'All Features and current page sub-sections');
      // Prompt 01 #10: the drawer button is called All Features; it still opens the same navigation drawer.
      menu = control('All Features', 'i-menu', event => { event.stopPropagation(); document.querySelector('.navigation-business-trigger')?.click(); }, null, 'menu');
      menu.classList.add('mobile-workspace-menu'); menu.setAttribute('aria-controls','business-navigation'); menu.setAttribute('aria-haspopup','dialog');
      sections = make('div', 'mobile-workspace-sections'); sections.setAttribute('aria-label', 'Page sub-sections');
      // Prompt 01 #9: the bar is a direct child of <body>. Inside .app-main it inherited transformed/animated ancestors,
      // which turn position:fixed into 'fixed to that ancestor' and made the bar drift while scrolling.
      dock.append(menu, sections); document.body.append(dock);
      // TR-72: the size the observer reports (no forced layout), written only when it changes.
      resize = new ResizeObserver(entries => { const box = entries[0]?.borderBoxSize?.[0], h = Math.ceil(box ? box.blockSize : dock.getBoundingClientRect().height) + 'px'; if (document.body.style.getPropertyValue('--mobile-workspace-dock-height') !== h) document.body.style.setProperty('--mobile-workspace-dock-height', h); });
      resize.observe(dock);
    }
    dock.hidden = !media.matches;
    const lists = [...root.querySelectorAll('[role="tablist"],[data-section-index]')].filter(availableList);
    const sources = lists.map(list => ({list, buttons:[...list.querySelectorAll('[role="tab"],[data-section-link]')].filter(b => !b.hidden)})).filter(s => s.buttons.length);
    const rail = document.getElementById('business-navigation'); watch(rail);
    menu.setAttribute('aria-expanded', String(rail?.dataset.drawer === 'true'));
    const chatShell = document.getElementById('gds-staff-chat'); watch(chatShell);
    const chat = chatShell && !chatShell.hidden ? chatShell.querySelector('.sc-launch') : null;
    const chatUnread = badgeValue(chat?.querySelector('.sc-badge'));
    const ask = document.querySelector('#gds-copilot .copilot-launch');
    const next = JSON.stringify([media.matches, view, !!rail, !!chat, chatUnread, !!ask, sources.map(s => [s.list.getAttribute('aria-label'),s.buttons.map(b => [b.textContent.trim(),b.disabled,b.getAttribute('aria-selected'),b.getAttribute('aria-current')])])]);
    // Retain live references even if a module replaces its tabs with identical text.
    const sameSources = dock._sources?.length === sources.length && sources.every((s, i) => s.buttons.length === dock._sources[i].buttons.length && s.buttons.every((b, j) => b === dock._sources[i].buttons[j]));
    if (next === signature && sameSources) return;
    // Preserve live controls when only the selected or disabled state changes.
    if (sameSources && sources.length && signature) {
      const previous = JSON.parse(signature), current = JSON.parse(next);
      const structure = value => JSON.stringify([...value.slice(0, 6), value[6].map(([label, buttons]) => [label, buttons.map(button => button[0])])]);
      if (structure(previous) === structure(current) && sources.every(({buttons}, i) => buttons.every((b, j) => sections.querySelector(`[data-dock-key="section-${i}-${j}"]`)))) {
        signature = next;
        dock._sources = sources;
        sources.forEach(({buttons}, i) => buttons.forEach((b, j) => {
          const proxy = sections.querySelector(`[data-dock-key="section-${i}-${j}"]`);
          const selected = b.getAttribute("aria-selected") === "true" || !!b.getAttribute("aria-current");
          proxy.disabled = b.disabled;
          if (selected) proxy.setAttribute("aria-current", "location");
          else proxy.removeAttribute("aria-current");
          if (b.hasAttribute("aria-controls")) proxy.setAttribute("aria-controls", b.getAttribute("aria-controls"));
          else proxy.removeAttribute("aria-controls");
        }));
        if (JSON.stringify(previous[6]) !== JSON.stringify(current[6])) {
          ensureActiveSectionVisible();
        }
        return;
      }
    }
    const previousView = signature ? JSON.parse(signature)[1] : null;
    signature = next; dock._sources = sources;
    const focused = dock.contains(document.activeElement) || actions?.contains(document.activeElement) ? document.activeElement.dataset.dockKey : null;
    const sectionScroll = previousView === view && sections.childElementCount ? sections.scrollLeft : 0; // TR-72: an empty bar has nothing to keep (reading it forces a layout)
    // AI/chat remain available inside Menu; the bottom bar contains only Menu and sub-sections.
    if (rail && !actions) {
      actions = make('div','mobile-workspace-actions'); actions.setAttribute('role','group'); actions.setAttribute('aria-label','Workspace help and chat');
      const security = rail.querySelector('.sidebar-footer');
      if (security) security.before(actions); else rail.querySelector('nav')?.after(actions);
    }
    if (actions) {
      actions.replaceChildren();
      if (ask) actions.append(control('Ask Oprun', 'i-spark', () => { document.querySelector('.business-navigation-close')?.click(); ask.click(); }, null, 'ask'));
      if (chat) { const button = control('Office chat','i-users', () => { document.querySelector('.business-navigation-close')?.click(); chat.click(); }, null, 'chat'); addBadge(button,chatUnread); actions.append(button); }
      actions.hidden = !actions.children.length;
    }
    sections.replaceChildren();
    const dockIcons = rowIcons(sources.flatMap(({buttons}) => buttons.map(b => b.textContent.trim()))); let iconAt = 0;
    sources.forEach(({list, buttons}, i) => {
      list.classList.add('mobile-workspace-source');
      const phoneSections = list.dataset.managedSections === 'phone';
      const row = make('div', 'mobile-workspace-section-group');
      if (phoneSections) row.classList.add('mobile-phone-sections');
      row.setAttribute('role','group');
      row.setAttribute('aria-label', list.getAttribute('aria-label') || 'Page sections');
      buttons.forEach((b, j) => {
        const label = b.textContent.trim(), selected = b.getAttribute('aria-selected') === 'true' || !!b.getAttribute('aria-current');
        const proxy = control(label, dockIcons[iconAt++], () => { b.click(); queue(); reveal(list, b, label); }, selected ? 'location' : null, `section-${i}-${j}`);
        proxy.disabled = b.disabled;
        if (b.hasAttribute('aria-controls')) proxy.setAttribute('aria-controls', b.getAttribute('aria-controls'));
        row.append(proxy);
      });
      sections.append(row);
    });
    // Pages without their own tabs show the other pages of the same menu group, so the bar is never empty.
    if (!sources.length) {
      const allowed = new Set(nav.sequence(session.user.role)), domain = (nav.DOMAINS || []).find(d => d.items.some(i => i.view === view));
      // Main pages only; an older or specialist page appears in the row only while it is open (T-174).
      let items = domain ? domain.items.filter(i => allowed.has(i.view) && (!i.secondary || i.view === view)) : [];
      if (items.length < 2) items = [...items, ...(RELATED[view] || []).map(v => (nav.DOMAINS || []).flatMap(d => d.items).find(i => i.view === v)).filter(i => i && allowed.has(i.view) && !items.some(x => x.view === i.view))];
      if (items.length > 1) {
        const row = make('div', 'mobile-workspace-section-group'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', (domain?.label || 'Related') + ' pages');
        const pageIcons = rowIcons(items.map(i => i.label));
        items.forEach((item, j) => row.append(control(item.label, pageIcons[j], () => { location.hash = item.path; queue(); }, item.view === view ? 'page' : null, `page-${j}`)));
        sections.append(row);
      }
    }
    sections.hidden = !sections.children.length;
    if (typeof sections.scrollTo === 'function') {
      sections.scrollTo({left:sectionScroll,top:0,behavior:"instant"});
    } else {
      sections.scrollLeft = sectionScroll;
    }
    if (focused) { const selector = `[data-dock-key="${CSS.escape(focused)}"]`; (dock.querySelector(selector) || actions?.querySelector(selector) || (rail?.dataset.drawer === 'true' ? rail.querySelector('.business-navigation-close') : menu))?.focus({preventScroll:true}); }
    // TR-72: on the next frame, when the browser has already laid the bar out (doing it here forced an extra full layout).
    if (!dock.hidden) ensureActiveSectionVisible();
  }
  // T-175: a tap on a bottom-bar tab shows its result. The page scrolls to the content that tab controls (or the
  // first visible block after the hidden tab list) and the tab's name is announced briefly above the bar.
  function reveal(list, button, label) {
    requestAnimationFrame(() => {
      let target = button.getAttribute('aria-controls') ? document.getElementById(button.getAttribute('aria-controls')) : null;
      if (!target || target.hidden || !target.getClientRects().length) {
        for (let n = list; n && !n.matches?.('.view'); n = n.parentElement) {
          let sib = n.nextElementSibling;
          while (sib && (sib.hidden || !sib.getClientRects().length)) sib = sib.nextElementSibling;
          if (sib) { target = sib; break; }
        }
      }
      target?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      // Phone tabs already expose the selected destination on the dock.
      if (list.dataset.managedSections === 'phone') return;
      let chip = document.getElementById('mobile-dock-announce');
      if (!chip) { chip = make('div', 'mobile-dock-announce'); chip.id = 'mobile-dock-announce'; chip.setAttribute('role', 'status'); document.body.append(chip); }
      chip.textContent = label;
      chip.classList.remove('is-shown');
      clearTimeout(reveal.t);
      // The selected dock label already provides visible confirmation.
      // Keep the live status announcement without covering page content.
      const selected = [...sections.querySelectorAll('[aria-current]')]
        .find(item => item.title === label);
      const selectedLabel = selected?.querySelector('.mobile-workspace-label');
      const labelBox = selectedLabel?.getBoundingClientRect();
      if (!labelBox || labelBox.width <= 1 || labelBox.height <= 1) {
        void chip.offsetWidth;
        chip.classList.add('is-shown');
        reveal.t = setTimeout(() => chip.classList.remove('is-shown'), 1600);
      }
    });
  }
  document.addEventListener('click', (event) => {
    let intro = event.target.closest?.('.view > .page-heading p:not(.kicker)');
    if (intro && matchMedia('(width < 700px)').matches) intro.classList.toggle('is-open');
  });
  function queue() { if (!frame) frame = requestAnimationFrame(refresh); }
  function boot() {
    const root = document.querySelector('.content-wrap');
    if (root) new MutationObserver(queue).observe(root, {childList:true,subtree:true,attributes:true,attributeFilter:['hidden','aria-selected','aria-current','disabled','class']});
    // Permission changes and late-loaded chat controls are separate from page rendering.
    new MutationObserver(queue).observe(document.body, {childList:true});
    media.addEventListener('change', queue);
    // Prompt 01 #9: never move the bar with the visual viewport. Browsers update visualViewport and innerHeight at
    // different moments while the address bar shows/hides, which made the old keyboard offset jump during scrolling.
    // When the on-screen keyboard is open the bar is hidden instead, and returns when typing ends.
    const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && !/^(checkbox|radio|button|submit|range|color|file)$/.test(a.type || ''); };
    const setVar = (k, v) => { if (document.body.style.getPropertyValue(k) !== v) document.body.style.setProperty(k, v); }; // TR-72: unchanged values are not written again
    const viewport = () => { const v = window.visualViewport, h = v?.height || innerHeight; setVar('--mobile-workspace-viewport-height', h + 'px'); setVar('--mobile-workspace-keyboard-offset', '0px'); document.body.classList.toggle('mobile-keyboard-open', typing() && (screen.height - h > 220 || innerHeight - h > 150)); };
    document.addEventListener('focusin', () => setTimeout(viewport, 250)); document.addEventListener('focusout', () => setTimeout(viewport, 120));
    window.visualViewport?.addEventListener('resize', viewport); window.visualViewport?.addEventListener('scroll', viewport); window.addEventListener('resize', viewport); viewport();
    for (const event of ['gds:viewchange','superpro:nav-ready','superpro:access-changed','superpro:sectionchange','hashchange','popstate']) window.addEventListener(event, queue);
    queue();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();

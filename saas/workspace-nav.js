// Single source of truth: seven business groups plus Setup, clean names, stable legacy routes.
// The rail, page finder and contextual workflow links share these definitions.
// app.js, the page finder and the manual read from this list; nothing else
// should hard-code view names, labels or role gates.
(()=>{
  const FINANCE_ROLES=['owner','admin','super_admin']; // must match financeRoles in src/server.js
  const SENIOR_ROLES=['owner','admin','manager','super_admin','director']; // must match workforceSeniorRoles in src/server.js
  // `path` is the canonical hash route (#domain/section). Old single-word hashes such as #finance still resolve.
  let DOMAINS=[
    {id:'today',label:'Today',kicker:'TODAY',icon:'i-grid',items:[
      {view:'dashboard',path:'today/home',alias:['operations/command'],label:'Home & AI Command',icon:'i-grid'},
      {view:'assistant',path:'today/assistant',alias:['operations/receptionist'],label:'AI Assistant',icon:'i-spark',roles:SENIOR_ROLES},
      {view:'approvals',path:'today/approvals',alias:['governance/approvals'],label:'Approvals',icon:'i-check',badge:'nav-approvals'}
    ]},
    {id:'customers',label:'Customers & Work',kicker:'CUSTOMERS & WORK',icon:'i-bell',items:[
      {view:'customers',path:'customers/list',alias:['customers'],label:'Customers',icon:'i-users',roles:SENIOR_ROLES},
      {view:'stock',path:'customers/stock',alias:['stock'],label:'Stock & Supplies',icon:'i-briefcase',roles:SENIOR_ROLES},
      {view:'comms',path:'customers/inbox',alias:['operations/inbox'],label:'Inbox (all channels)',icon:'i-bell',roles:SENIOR_ROLES},
      {view:'jobs',path:'customers/jobs',alias:['operations/dispatch'],label:'Jobs & Dispatch',icon:'i-briefcase',badge:'nav-jobs'}
    ]},
    {id:'people',label:'People',kicker:'PEOPLE',icon:'i-users',items:[
      {view:'workforce',path:'people/workers',alias:['workforce/compliance'],label:'Workers & Compliance',icon:'i-users'},
      {view:'team',path:'people/staff',alias:['workforce/staff'],label:'Staff Accounts & Roles',icon:'i-users',roles:['owner']},
      {view:'hiring',path:'people/hiring',alias:['hiring'],label:'Hiring (owner & admin only)',icon:'i-briefcase',roles:['owner','admin']}
    ]},
    {id:'marketing',label:'Marketing & Channels',kicker:'MARKETING & CHANNELS',icon:'i-video',items:[
      {view:'video',path:'marketing/studio',alias:['workforce/growth'],label:'Content Studio',icon:'i-video',roles:SENIOR_ROLES},
      {view:'growth',path:'marketing/growth',alias:['growth'],label:'Growth Engine',icon:'i-spark',roles:SENIOR_ROLES},
      {view:'visibility',path:'marketing/search',alias:['seo','visibility'],label:'Search & AI Visibility',icon:'i-spark',roles:SENIOR_ROLES},
      {view:'integrations',path:'marketing/connections',alias:['workforce/connections'],label:'Connections (social, WhatsApp, website)',icon:'i-link',roles:SENIOR_ROLES}
    ]},
    {id:'money',label:'Money',kicker:'MONEY',icon:'i-briefcase',items:[
      {view:'finance',path:'money/ledger',alias:['finance/ledger'],label:'Profit & Payments',icon:'i-shield',roles:FINANCE_ROLES},
      {view:'billing',path:'money/billing',alias:['finance/billing'],label:'Plans & Billing',icon:'i-doc',roles:FINANCE_ROLES}
    ]},
    {id:'setup',label:'Setup & Trust',kicker:'SETUP & TRUST',icon:'i-shield',items:[
      {view:'onboarding',path:'setup/settings',alias:['governance/settings'],label:'Brand & Settings',icon:'i-building',roles:SENIOR_ROLES},
      {view:'migration',path:'setup/import',alias:['governance/migration'],label:'Import Your Data',icon:'i-arrow',roles:SENIOR_ROLES},
      {view:'exports',path:'setup/print',alias:['governance/exports'],label:'Print & Export Hub',icon:'i-doc',roles:['owner']},
      {view:'governance',path:'setup/trust',alias:['governance/trust'],label:'Trust & Security',icon:'i-shield'},
      {view:'support',path:'setup/help',alias:['governance/help'],label:'Help & Complaints',icon:'i-bell'},
      {view:'manual',path:'setup/manual',alias:['governance/manual'],label:'User Manual',icon:'i-doc'}
    ]}
  ];
  const oldItems=DOMAINS.flatMap(d=>d.items);
  const take=(view,path,label)=>{const i=oldItems.find(i=>i.view===view);return {...i,path,alias:[i.path,...(i.alias||[])],...(label?{label}:{})}};
  const extra=(view,path,label,icon='i-doc',roles=SENIOR_ROLES)=>({view,path,label,icon,roles});
  DOMAINS=[
   {id:'b01',label:'Today',kicker:'B01 · TODAY',icon:'i-grid',items:[take('dashboard','b01/home'),take('assistant','b01/assistant','AI Assistant'),take('approvals','b01/approvals'),extra('automations','b01/automations','AI Automations','i-grid')]},
   {id:'b02',label:'Customers & Work',kicker:'B02 · CUSTOMERS & WORK',icon:'i-briefcase',items:[extra('enquiries','b02/enquiries','Enquiries'),take('customers','b02/customers'),extra('quotes','b02/quotes','Quotes'),extra('bookings','b02/bookings','Bookings'),take('jobs','b02/jobs'),take('stock','b02/stock'),extra('archive','b02/archive','Records & Archive')]},
   {id:'b03',label:'People',kicker:'B03 · PEOPLE',icon:'i-users',items:[take('workforce','b03/workers'),take('team','b03/staff'),take('hiring','b03/hiring'),extra('offshore','b03/offshore','Offshore Staff','i-users')]},
   {id:'b04',label:'Communications',kicker:'B04 · COMMUNICATIONS',icon:'i-bell',items:[take('comms','b04/inbox'),extra('unifiedinbox','b04/unified','Unified Inbox','i-bell'),extra('voiceflow','b04/voice','Call Handling','i-bell'),extra('mail','b04/email','Email Centre'),extra('phone','b04/numbers','Phone Numbers'),extra('calls','b04/calls','Calls & SMS'),extra('receptionist','b04/receptionist','AI Receptionist'),extra('meetings','b04/meetings','Video Meetings'),extra('teamchat','b04/team-chat','Team Chat','i-users',null)]},
   {id:'b05',label:'Content & Growth',kicker:'B05 · CONTENT & GROWTH',icon:'i-video',items:[take('video','b05/studio','Media Studio'),take('growth','b05/growth'),extra('businesscampaigns','b05/campaigns','Campaign Drafts'),extra('campaignstudio','b05/campaign-studio','Campaign Studio','i-video'),extra('consent','b05/consent','Consent & Unsubscribes','i-shield')]},
   {id:'b06',label:'Website & Visibility',kicker:'B06 · WEBSITE & VISIBILITY',icon:'i-link',items:[extra('seocentre','b06/seo','SEO Command Centre','i-link'),extra('seoaudit','b06/audit','Technical Audit','i-shield'),extra('seoclusters','b06/keywords','Keyword Clusters','i-grid'),extra('seogoogle','b06/google','Google','i-link'),extra('seostudio','b06/studio','Website Content Studio','i-doc'),extra('seobuilder','b06/builder','Website Builder','i-grid'),extra('seolocal','b06/local','Local SEO','i-users'),extra('seoanalytics','b06/analytics','SEO Analytics','i-grid'),extra('seoreports','b06/reports','SEO Reports','i-doc'),extra('website','b06/website','Website & Domain'),take('visibility','b06/search'),extra('searchconsole','b06/search-console','Search Connection Request'),extra('backlinks','b06/backlinks','Backlink Suggestions')]},
   {id:'b07',label:'Money',kicker:'B07 · MONEY',icon:'i-briefcase',items:[take('finance','b07/ledger'),extra('businessinvoices','b07/invoices','Invoices','i-doc',FINANCE_ROLES),extra('finsales','b07/sales','Quotes & Invoices','i-doc',FINANCE_ROLES),extra('finpayments','b07/payments-refunds','Payments & Refunds','i-briefcase',FINANCE_ROLES),extra('finreconcile','b07/reconcile','Bank Reconciliation','i-grid',FINANCE_ROLES),extra('finreports','b07/reports','Reports & GST','i-grid',FINANCE_ROLES),extra('fincompliance','b07/compliance','Finance Settings & Compliance','i-shield',FINANCE_ROLES)]},
   {id:'b08',label:'Setup & Trust',kicker:'B08 · SETUP & TRUST',icon:'i-shield',items:[take('onboarding','b08/settings'),take('integrations','b08/connections'),take('migration','b08/import'),take('exports','b08/print'),take('governance','b08/trust'),extra('automation','b08/automation','Automation Settings','i-shield'),take('support','b08/help'),extra('supportaccess','b08/support-access','Support Access','i-shield',['owner']),take('manual','b08/manual')]},
   {id:'b09',label:'Plans & Usage',kicker:'B09 · PLANS & USAGE',icon:'i-doc',items:[take('billing','b09/usage','Plans, Billing & Add-ons'),extra('finplan','b09/change-plan','Change Plan','i-doc',['owner','admin','super_admin'])]}
  ];
  // Clean, unnumbered navigation (Master prompt 2026-11-12). The B01–B09 inventory groups above stay only as
  // legacy route sources: every old b0x/... hash, earlier path and alias still resolves to the same view.
  const originalDomains = DOMAINS;
  const legacy = view => originalDomains.flatMap(d => d.items).find(i => i.view === view);
  const at = (view, path, label) => { const i = legacy(view); return {...i, path, alias:[...new Set([i.path, ...(i.alias||[])].filter(a => a !== path))], ...(label ? {label} : {})}; };
  const mv = (view, path, label, previous) => { const i = at(view, path, label); if (previous && !i.alias.includes(previous)) i.alias.push(previous); return i; };
  DOMAINS = [
    {id:'today',label:'Today',kicker:'TODAY',icon:'i-grid',items:[at('dashboard','today/home','Command Centre'),at('assistant','today/assistant'),at('approvals','today/approvals'),at('automations','today/automations')]},
    {id:'work',label:'Work',kicker:'WORK',icon:'i-briefcase',items:[at('enquiries','work/enquiries'),at('quotes','work/quotes'),at('bookings','work/bookings'),at('jobs','work/jobs'),at('stock','work/stock','Stock & Supplies'),at('archive','work/archive','Archived records')]},
    {id:'customers',label:'Customers',kicker:'CUSTOMERS',icon:'i-users',items:[at('customers','customers/directory','Customer Directory')]},
    {id:'people',label:'People',kicker:'PEOPLE',icon:'i-users',items:[at('workforce','people/workers'),at('team','people/staff'),at('hiring','people/hiring','Hiring'),at('offshore','people/offshore')]},
    {id:'communications',label:'Communications',kicker:'COMMUNICATIONS',icon:'i-bell',items:[at('unifiedinbox','communications/inbox'),extra('dialer','communications/phone','Phone','i-phone'),at('voiceflow','communications/call-handling'),at('receptionist','communications/receptionist'),at('meetings','communications/meetings'),at('teamchat','communications/team-chat'),at('mail','communications/email','Email folder'),at('comms','communications/channels','Channel inbox'),at('phone','communications/numbers','Phone numbers setup'),at('calls','communications/calls-sms','Calls & SMS setup')]},
    // T-147: Website is one section inside Growth. Every earlier address (b06/..., growth/seo..., growth/website-...) still opens the same screen.
    {id:'growth',label:'Growth',kicker:'GROWTH',icon:'i-video',items:[at('growth','growth/hub','Growth Hub'),at('campaignstudio','growth/campaigns','Campaign Studio'),at('video','growth/media'),at('consent','growth/consent'),{view:'websitehub',path:'website/home',alias:[],label:'Website',icon:'i-link',roles:SENIOR_ROLES},mv('seocentre','website/search','Search & AI visibility','growth/seo'),mv('seobuilder','website/pages','Pages & editor','growth/website-builder'),mv('seoaudit','website/seo-audit','SEO · Audit','growth/seo-audit'),mv('seoclusters','website/seo-keywords','SEO · Keywords','growth/seo-keywords'),mv('seogoogle','website/seo-google','SEO · Google','growth/seo-google'),mv('seostudio','website/seo-content','SEO · Content','growth/seo-content'),mv('seolocal','website/seo-local','SEO · Local','growth/seo-local'),mv('seoanalytics','website/seo-analytics','SEO · Analytics','growth/seo-analytics'),mv('seoreports','website/seo-reports','SEO · Reports','growth/seo-reports'),mv('visibility','website/search-readiness','Search readiness','growth/search-readiness'),mv('searchconsole','website/search-connection','Search connection','growth/search-connection'),mv('backlinks','website/backlinks','Links & listings','growth/backlinks'),mv('website','website/domain','Website & domain','growth/website-domain'),at('businesscampaigns','growth/drafts','Campaign drafts')]},
    {id:'money',label:'Money',kicker:'MONEY',icon:'i-briefcase',items:[at('finance','money/ledger'),at('businessinvoices','money/invoices','Invoices'),at('finpayments','money/payments'),at('finreconcile','money/reconcile'),at('finreports','money/reports'),at('fincompliance','money/settings'),at('finsales','money/sales','Sales documents')]},
    {id:'setup',label:'Setup',kicker:'SETUP',icon:'i-shield',utility:true,items:[at('onboarding','setup/settings'),at('integrations','setup/connections'),at('billing','setup/plans','Plans, Billing & Add-ons'),at('governance','setup/trust'),at('automation','setup/automation'),at('support','setup/help'),at('manual','setup/manual'),at('migration','setup/import'),at('exports','setup/export'),at('supportaccess','setup/support-access'),at('finplan','setup/change-plan')]}
  ];
  // Marketing permissions belong with customers (they are about people, not campaigns).
  { const g = DOMAINS.find(d => d.id === 'growth'), c = DOMAINS.find(d => d.id === 'customers'), i = g?.items.findIndex(x => x.view === 'consent');
    if (g && c && i >= 0) c.items.push(...g.items.splice(i, 1)); }
  // Legacy/request screens and individual SEO tools belong under More; keep their routes and grants intact.
  // Phase 2 clean-up (docs/product-redesign/03 §1): duplicates and specialist tools move under each group's "More" list.
  // They keep their routes, aliases, grants and element IDs; only the main menu gets shorter.
  const contextualOnly = new Set(['offshore','voiceflow','growth','seocentre','seobuilder','finreconcile','finreports','automation','manual','archive','comms','mail','phone','calls','businesscampaigns','seoaudit','seoclusters','seogoogle','seostudio','seolocal','seoanalytics','seoreports','website','visibility','searchconsole','backlinks','finsales','migration','exports','supportaccess','finplan']);
  DOMAINS.forEach(d => d.items.forEach(i => { i.secondary = contextualOnly.has(i.view); }));
  // TR-21: every secondary page now belongs to one main page and opens as a tab of it (second tab row, and nested
  // under that page in the menu). Routes, aliases, grants, element IDs and stored data are unchanged.
  const PARENT = {archive:'jobs',offshore:'workforce',voiceflow:'receptionist',mail:'unifiedinbox',comms:'unifiedinbox',phone:'dialer',calls:'dialer',
    growth:'campaignstudio',businesscampaigns:'campaignstudio',seocentre:'websitehub',seobuilder:'websitehub',seoaudit:'websitehub',seoclusters:'websitehub',seogoogle:'websitehub',seostudio:'websitehub',seolocal:'websitehub',seoanalytics:'websitehub',seoreports:'websitehub',visibility:'websitehub',searchconsole:'websitehub',backlinks:'websitehub',website:'websitehub',
    finreconcile:'finance',finreports:'finance',finsales:'businessinvoices',automation:'automations',manual:'support',migration:'onboarding',exports:'onboarding',supportaccess:'governance',finplan:'billing'};
  DOMAINS.forEach(d => d.items.forEach(i => { if (i.secondary && PARENT[i.view]) i.parent = PARENT[i.view]; }));
  // TR-60: pages folded into another page. Phone Numbers and Calls & SMS were pointers to AI Receptionist, Call
  // Handling is now its step 3, and the Channel inbox is the Unified Inbox with channel filters. They leave the menu,
  // but their routes, legacy names and aliases still open the page they became (resolve below), and their sections
  // and element IDs stay in the page. If the new page is not available to a role, the old page shows as before.
  const MERGED = {phone:'receptionist',calls:'receptionist',voiceflow:'receptionist',comms:'unifiedinbox'};
  DOMAINS.forEach(d => d.items.forEach(i => { if (MERGED[i.view]) i.merged = MERGED[i.view]; }));
  let redirectedFrom = null;
  // The main page a view belongs to for this role (itself when it is a main page, or when its main page is not available).
  const parentOf = (view, role) => { const p = PARENT[view]; return p && visibleItems(role).some(i => i.view === p) ? p : null; };
  const childrenOf = (view, role) => visibleItems(role).filter(i => i.parent === view);
  // Consolidation happens through related workflows, never by deleting stores/forms.
  const WORKFLOWS = [
    {label:'Work pipeline', views:['enquiries','customers','quotes','bookings','jobs','businessinvoices','archive']},
    {label:'Unified Inbox', views:['unifiedinbox','mail','comms','teamchat','consent']},
    {label:'Communications setup', views:['dialer','receptionist','voiceflow','meetings']},
    {label:'Growth Hub', views:['growth','campaignstudio','video','consent','businesscampaigns']},
    {label:'Website', views:['websitehub','seocentre','seobuilder','seoaudit','seoclusters','seogoogle','seostudio','seolocal','seoanalytics','seoreports','visibility','searchconsole','backlinks','website']},
    {label:'Documents & payments', views:['finance','businessinvoices','finsales','finpayments','finreconcile','finreports','fincompliance']},
    {label:'Connections & setup', views:['integrations','website','receptionist','voiceflow','onboarding']},
    {label:'Plans', views:['billing','finplan']},
    {label:'People', views:['workforce','team','hiring','offshore']}
  ];
  // The related-pages row shows main pages only (T-174); an older or specialist page appears there only while open.
  const contexts = (view, role) => WORKFLOWS.filter(w => w.views.includes(view)).map(w => ({label:w.label,items:visibleItems(role).filter(i => w.views.includes(i.view) && (!i.secondary || (i.view === view && !parentOf(view, role)))).sort((a,b) => w.views.indexOf(a.view)-w.views.indexOf(b.view))}));
  // Bare legacy group links remain valid after re-grouping.
  for(const [old,view] of Object.entries({today:'dashboard',work:'enquiries',customers:'customers',people:'workforce',communications:'unifiedinbox',marketing:'video',growth:'growth',money:'finance',setup:'onboarding'})){const item=DOMAINS.flatMap(d=>d.items).find(i=>i.view===view);if(!item.alias.includes(old))item.alias.push(old)}
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const featureFor={websitehub:'visibility',finsales:'finance',finpayments:'finance',finreconcile:'finance',finreports:'finance',fincompliance:'finance',finplan:'billing',unifiedinbox:'inbox',voiceflow:'settings',campaignstudio:'growth',consent:'growth',offshore:'workforce',automation:'settings',automations:'settings',seocentre:'visibility',seoaudit:'visibility',seoclusters:'visibility',seogoogle:'visibility',seostudio:'visibility',seobuilder:'visibility',seolocal:'visibility',seoanalytics:'visibility',seoreports:'visibility',mail:'mail',enquiries:'customers',quotes:'customers',bookings:'jobs',archive:'customers',phone:'settings',calls:'inbox',receptionist:'settings',meetings:'inbox',teamchat:'staff_chat',businesscampaigns:'growth',website:'settings',searchconsole:'visibility',backlinks:'visibility',businessinvoices:'finance',supportaccess:'governance',dashboard:'dashboard',assistant:'ai',approvals:'approvals',customers:'customers',stock:'stock',comms:'inbox',jobs:'jobs',workforce:'workforce',hiring:'hiring',video:'content',growth:'growth',visibility:'visibility',integrations:'integrations',finance:'finance',billing:'billing',onboarding:'settings',governance:'governance'};
  const allowed=(item,role)=>{if((window.GDS_SESSION?.modules_off||[]).includes(item.view))return false; // TR-24: module switched off for this business
    if(item.view==='integrations')return role==='owner'||Boolean(window.GDS_SESSION?.channel_access?.length);const access=window.GDS_SESSION?.access;if(role!=='owner'&&['inbox','mail','content','growth','visibility'].includes(featureFor[item.view]))return Boolean(access?.grants?.includes(featureFor[item.view]+'.read'));if(access?.mode==='custom'&&featureFor[item.view])return access.grants.includes(featureFor[item.view]+'.read');return !item.roles||item.roles.includes(role)};
  window.SuperProCan=(feature,action='read')=>{const a=window.GDS_SESSION?.access;return a?.mode==='owner'||a?.grants?.includes(feature+'.'+action)||false};
  const icon=name=>`<svg aria-hidden="true"><use href="#${name}"></use></svg>`;
  const ROLE_LABELS={owner:'Owner',admin:'Admin',super_admin:'Super admin',manager:'Manager',director:'Director',employee:'Employee',contractor:'Contractor'};

  function openItems(role){return DOMAINS.flatMap(d=>d.items.filter(i=>i.view&&allowed(i,role)))}
  function visibleItems(role){const all=openItems(role);return all.filter(i=>!i.merged||!all.some(x=>x.view===i.merged))}
  function sequence(role){return visibleItems(role).map(i=>i.view)}
  function pathFor(view){for(const d of DOMAINS){const i=d.items.find(x=>x.view===view);if(i)return i.path}return null}
  // Turn a location hash into a view the role may open: canonical path, legacy view name, or a bare domain id.
  function resolve(hash,role){
    const h=String(hash||'').replace(/^#/,'').split('?')[0].replace(/\/+$/,'').toLowerCase();if(!h)return null;
    const items=visibleItems(role);
    const match=i=>i.path===h||i.view===h||(i.alias||[]).includes(h);
    const hit=items.find(match)||[...DOMAINS,...originalDomains].filter(d=>d.id===h).map(d=>items.find(i=>d.items.some(x=>x.view===i.view))).find(Boolean);
    // Only the router's own lookups of the address bar record a redirect; other code resolving link targets does not.
    const current=typeof location!=='undefined'&&hash===location.hash;
    if(hit){if(current)redirectedFrom=null;return hit.view}
    const old=openItems(role).find(i=>i.merged&&match(i));if(current)redirectedFrom=old?old.view:null;
    return old?old.merged:null;
  }
  function pageMeta(){
    const meta={};
    DOMAINS.forEach(d=>d.items.forEach(i=>{if(i.view)meta[i.view]=[d.kicker,i.label]}));
    return meta;
  }
  function itemHtml(item){
    if(item.href){
      return `<a class="nav-item nav-item-link" href="${esc(item.href)}"><span class="nav-step">${icon(item.icon)}</span><span>${esc(item.label)}</span></a>`;
    }
    const badge=item.badge?`<span class="nav-badge" id="${esc(item.badge)}">0</span>`:'';
    return `<button class="nav-item" data-view="${esc(item.view)}" type="button"><span class="nav-step">${icon(item.icon)}</span><span>${esc(item.label)}</span>${badge}</button>`;
  }
  function closeAll(nav){
    nav.querySelectorAll('.nav-domain[data-open="true"]').forEach(section=>{
      section.dataset.open='false';section.querySelector('.nav-domain-toggle')?.setAttribute('aria-expanded','false');
    });
  }
  let lastRender=null;
  function render(nav,role){
    if(!nav)return;lastRender=[nav,role];
    nav.innerHTML=DOMAINS.map(d=>{
      const preferred = new Set(window.GDS_SESSION?.workspace_activation_views || []);
      const items = d.items.filter(i => allowed(i, role))
        .sort((a, b) => Number(preferred.has(b.view)) - Number(preferred.has(a.view)));
      if(!items.length)return'';
      return `<section class="nav-domain" data-domain="${d.id}" data-open="false">`
        +`<button class="nav-domain-toggle" type="button" aria-expanded="false" aria-haspopup="true" aria-controls="nav-domain-${d.id}"><span class="nav-step">${icon(d.icon)}</span><span>${esc(d.label)}</span>${icon('i-chevron')}</button>`
        +`<div class="nav-domain-items" id="nav-domain-${d.id}">${items.map(itemHtml).join('')}</div></section>`;
    }).join('');
    nav.querySelectorAll('.nav-domain-toggle').forEach(btn=>btn.addEventListener('click',event=>{
      event.stopPropagation();
      const section=btn.closest('.nav-domain');
      const mouseHover=event.detail>0&&matchMedia('(hover:hover) and (pointer:fine)').matches&&section.matches(':hover');
      const open=mouseHover||section.dataset.open!=='true';
      closeAll(nav);
      if(open){section.dataset.open='true';btn.setAttribute('aria-expanded','true');
        const menu=section.querySelector('.nav-domain-items'),bounds=btn.getBoundingClientRect();
        menu.style.maxHeight=Math.max(120,innerHeight-bounds.bottom-24)+'px';
        menu.style.left='';menu.style.right='';
        if(bounds.left+Math.min(310,innerWidth-24)>innerWidth-12){menu.style.left='auto';menu.style.right='0'}
      }
    }));
    // Hover is a desktop convenience; touch and keyboard retain explicit controls.
    nav.querySelectorAll('.nav-domain').forEach(section=>{
      const toggle=section.querySelector('.nav-domain-toggle'),menu=section.querySelector('.nav-domain-items');
      let closeTimer;
      const open=()=>{clearTimeout(closeTimer);closeAll(nav);section.dataset.open='true';toggle.setAttribute('aria-expanded','true');
        const bounds=toggle.getBoundingClientRect();menu.style.maxHeight=Math.max(120,innerHeight-bounds.bottom-24)+'px';
        menu.style.left='';menu.style.right='';
        if(bounds.left+Math.min(310,innerWidth-24)>innerWidth-12){menu.style.left='auto';menu.style.right='0'}
      };
      section.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&matchMedia('(hover:hover) and (pointer:fine)').matches)open()});
      section.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')closeTimer=setTimeout(()=>{if(!menu.contains(document.activeElement)){section.dataset.open='false';toggle.setAttribute('aria-expanded','false')}},180)});
      toggle.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open();menu.querySelector('.nav-item')?.focus()}});
      menu.addEventListener('keydown',e=>{const items=[...menu.querySelectorAll('.nav-item')],at=items.indexOf(document.activeElement);let next;
        if(e.key==='ArrowDown')next=(at+1)%items.length;else if(e.key==='ArrowUp')next=(at-1+items.length)%items.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=items.length-1;
        if(next!==undefined){e.preventDefault();items[next]?.focus()}
      });
      section.addEventListener('focusout',()=>setTimeout(()=>{if(!section.contains(document.activeElement)&&!section.matches(':hover')){section.dataset.open='false';toggle.setAttribute('aria-expanded','false')}},0));
    });
    // Selecting an item, clicking elsewhere or pressing Escape closes the menu.
    if(!nav.dataset.navBound){
      nav.dataset.navBound='1';
      nav.addEventListener('click',event=>{if(event.target.closest('.nav-item'))closeAll(nav)});
      document.addEventListener('click',event=>{if(!nav.contains(event.target))closeAll(nav)});
      document.addEventListener('keydown',event=>{if(event.key==='Escape'){const open=nav.querySelector('.nav-domain[data-open="true"] .nav-domain-toggle');closeAll(nav);open?.focus()}});
    }
    window.dispatchEvent(new Event('superpro:nav-ready'));
  }
  // Mark the domain that holds the active view so the user never loses their place.
  function reveal(view){
    const nav=document.querySelector('.workspace-nav');if(!nav)return;
    nav.querySelectorAll('.nav-domain').forEach(section=>{
      section.classList.toggle('has-active',!!section.querySelector(`[data-view="${CSS.escape(view)}"]`));
    });
  }
  function setRoleBadge(el,role){
    if(!el)return;
    el.dataset.role=role||'';
    el.textContent=ROLE_LABELS[role]||(role?role.replace(/_/g,' '):'Member');
  }
  // Prompt 03 L4: menu names in the reader's language. English labels are kept on each entry; routes, paths and
  // aliases never change, so every link and old hash keeps working. Redrawing announces superpro:nav-ready, which also
  // rebuilds the side rail and the Command Centre feature tiles.
  function relabel(){
    const L=window.OprunLocale,pick=(key,english)=>L?.translated?.(key)?L.t(key):english;
    for(const d of DOMAINS){d.enLabel??=d.label;d.enKicker??=d.kicker;d.label=pick(`nav.group.${d.id}`,d.enLabel);d.kicker=d.label===d.enLabel?d.enKicker:d.label;
      for(const i of d.items){i.enLabel??=i.label;i.label=pick(`nav.page.${i.view}`,i.enLabel)}}
    WORKFLOWS.forEach((w,n)=>{w.enLabel??=w.label;w.label=pick(`nav.flow.${FLOW_KEYS[n]}`,w.enLabel)});
  }
  const FLOW_KEYS=['workPipeline', 'unifiedInbox', 'commsSetup', 'growthHub', 'seoCentre', 'docsPayments', 'connections', 'plans', 'people'];
  window.addEventListener?.('oprun:locale-changed',()=>{relabel();if(lastRender)render(...lastRender)});
  const takeRedirect=()=>{const v=redirectedFrom;redirectedFrom=null;return v},redirectPending=()=>redirectedFrom;
  window.SuperProNav={MERGED,takeRedirect,redirectPending,DOMAINS,WORKFLOWS,contexts,parentOf,childrenOf,PARENT,FINANCE_ROLES,SENIOR_ROLES,sequence,pathFor,resolve,pageMeta,render,reveal,setRoleBadge};
})();

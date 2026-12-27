(() => {
  if (window.SuperProPlatformNotices) return;
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const api = async (url,opt={}) => {
    const r = await fetch(url,{credentials:'same-origin',headers:{'content-type':'application/json',...(opt.headers||{})},...opt});
    const d = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(d.error || 'The requested action could not be completed.');
    return d;
  };

  const style=document.createElement('style');
  style.textContent=[
    '.platform-notice-dialog{width:min(760px,calc(100vw - 24px));max-height:86dvh;padding:0;border:1px solid rgba(255,255,255,.1);border-radius:20px;background:#0d131b;color:#eef2f7}',
    '.platform-notice-dialog::backdrop{background:rgba(0,0,0,.68);backdrop-filter:blur(4px)}',
    '.platform-notice-card{display:grid;gap:16px;padding:20px}.platform-notice-card>header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}',
    '.platform-notice-card h2{margin:4px 0 6px}.platform-notice-card p{color:#9aa5b4;line-height:1.55}',
    '.platform-notice-list{display:grid;gap:10px;max-height:62dvh;overflow:auto}',
    '.platform-notice-item{padding:14px;border:1px solid rgba(255,255,255,.08);border-radius:14px;background:#111923}',
    '.platform-notice-item.unread{border-color:rgba(232,190,105,.45);box-shadow:inset 3px 0 0 #e8be69}',
    '.platform-notice-item.warning,.platform-notice-item.critical{border-color:rgba(239,174,114,.45)}',
    '.platform-notice-meta{display:flex;justify-content:space-between;gap:10px;text-transform:uppercase;font-size:12px;color:#d8b465}',
    '.platform-notice-item h3{margin:8px 0 6px}.platform-notice-item small{display:block;margin:8px 0;color:#8c98a8}',
    '.platform-notice-item details{margin:10px 0;padding:10px;border-radius:10px;background:#0b1118}',
    '.platform-notice-item summary{cursor:pointer;font-weight:800}',
    '.platform-service-banner{position:sticky;top:0;z-index:80;background:#2a2112;border-bottom:1px solid rgba(232,190,105,.35)}',
    '.platform-service-banner button{display:flex;width:100%;gap:10px;align-items:center;padding:10px 18px;border:0;background:transparent;color:#f4e6c3;text-align:left;cursor:pointer}',
    '.platform-service-banner span{font-size:12px;opacity:.85}',
    '.platform-notice-card{gap:12px;padding:16px}.pn-head{display:flex!important;align-items:center;justify-content:space-between;gap:10px}.pn-head h2{margin:2px 0 0;font-size:20px}',
    '.pn-head-actions{display:flex;align-items:center;gap:6px;flex:none}.pn-gear,.pn-close,.pn-chip{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:6px 12px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:#111923;color:#eef2f7;font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
    '.pn-close{width:40px;justify-content:center;padding:0;font-size:22px;line-height:1}.pn-gear[aria-expanded=true]{border-color:#e8be69;color:#f4e6c3}',
    '.pn-gear:focus-visible,.pn-close:focus-visible,.pn-chip:focus-visible,.notification-tabs button:focus-visible,.pn-switch input:focus-visible{outline:3px solid #e8be69;outline-offset:2px}',
    '.pn-settings{display:grid;gap:8px;padding:12px;border:1px solid rgba(255,255,255,.1);border-radius:14px;background:#0f1720}.pn-settings[hidden]{display:none}',
    '.pn-push{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.08)}.pn-push small{display:block;color:#9aa5b4;font-size:12px}.pn-push-actions{display:flex;gap:6px}',
    '.pn-chip-main{background:#e8be69;border-color:#e8be69;color:#16120a}.pn-chip[data-state=on]{background:transparent;color:#eef2f7;border-color:rgba(255,255,255,.2)}',
    '.notification-preferences{display:grid!important;gap:2px}.pn-switch{display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 2px;cursor:pointer}.pn-switch b{display:block;font-size:14px}.pn-switch small{display:block;color:#9aa5b4;font-size:12px}',
    '.pn-switch input{appearance:none;flex:none;width:40px;height:24px;margin:0;border-radius:12px;background:#2a3442;position:relative;cursor:pointer;transition:background .15s}.pn-switch input::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#eef2f7;transition:transform .15s}',
    '.pn-switch input:checked{background:#e8be69}.pn-switch input:checked::after{transform:translateX(16px);background:#16120a}.pn-status{min-height:16px;font-size:12px;color:#9aa5b4}',
    '.notification-tabs{display:flex;gap:4px;padding:3px;border-radius:999px;background:#111923;width:max-content;max-width:100%}.notification-tabs button{min-height:36px;padding:4px 14px;border:0;border-radius:999px;background:transparent;color:#9aa5b4;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.notification-tabs button[aria-selected=true]{background:#e8be69;color:#16120a}.notification-tabs button[hidden]{display:none}',
    '.platform-notice-item{padding:12px}.platform-notice-item h3{font-size:15px;margin:6px 0 4px}.platform-notice-item p{margin:4px 0;font-size:13px}',
    'html[data-theme=light] .platform-notice-dialog{background:#fff;color:#17202c;border-color:#d5dbe4}html[data-theme=light] :is(.pn-gear,.pn-close,.pn-chip:not(.pn-chip-main),.notification-tabs,.pn-settings,.platform-notice-item){background:#f4f6f9;color:#17202c;border-color:#c4ccd8}html[data-theme=light] :is(.pn-push small,.pn-switch small,.pn-status,.platform-notice-card p){color:#4d5a6b}html[data-theme=light] .pn-switch input{background:#c4ccd8}',
    '.platform-notice-dialog .notification-preferences{margin:0!important;border:0!important;padding:0!important;background:transparent!important;box-shadow:none!important}.platform-notice-dialog .pn-switch input{width:40px!important;height:24px!important;min-width:40px!important;min-height:0!important;padding:0!important;border:0!important;border-radius:12px!important}',
    '.oprun-push-prompt{width:min(420px,calc(100vw - 24px));padding:0;border:1px solid rgba(232,190,105,.4);border-radius:18px;background:#0d131b;color:#eef2f7}.oprun-push-prompt::backdrop{background:rgba(0,0,0,.6)}.opp-card{display:grid;gap:10px;padding:20px;text-align:center}.opp-icon{font-size:30px}.opp-card h2{margin:0;font-size:20px}.opp-card p{margin:0;color:#b8c2cf;line-height:1.5;font-size:14px}.opp-note{color:#f4e6c3!important}.opp-status{min-height:18px;font-size:13px}.opp-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.opp-actions button{min-height:44px}',
    '@media(max-width:760px){.platform-service-banner button{display:grid}.platform-notice-dialog{max-height:92dvh}.pn-gear{width:40px;justify-content:center;padding:0;font-size:0}.pn-gear span{font-size:18px}.pn-head h2{font-size:18px}}'
  ].join('');
  document.head.append(style);

  const bell=$('[aria-label="Notifications"]');
  if(!bell) return;

  const dialog=document.createElement('dialog');
  dialog.id='superpro-platform-notices';
  // Prompt 03 L7: fixed English phrases in this panel and the footer subscription line follow the reader's language
  // (workspace-locale.js swaps exact matches; notice titles and bodies are data and stay as written).
  window.OprunPhraseMaps=Object.assign(window.OprunPhraseMaps||{},{notices:{"NOTIFICATIONS": "np.notifications", "Alerts & updates": "np.alerts-updates", "Notification settings": "np.notification-settings", "Close notifications": "np.close-notifications", "Phone & desktop alerts": "np.phone-desktop-alerts", "Checking this device…": "np.checking-this-device", "Send test": "np.send-test", "Turn on": "np.turn-on", "Turn off": "np.turn-off", "Sound": "np.sound", "Play a tone when an alert arrives": "np.play-a-tone-when-an-alert-arrives", "Read alerts aloud": "np.read-alerts-aloud", "Speak new alerts while Oprun is open on this device": "np.speak-new-alerts-while-oprun-is-open-on", "Urgent SMS": "np.urgent-sms", "Text me about urgent items such as job offers": "np.text-me-about-urgent-items-such-as-job-o", "Pause all alerts": "np.pause-all-alerts", "Stop sounds, voice and phone alerts until switched back": "np.stop-sounds-voice-and-phone-alerts-until", "Notification views": "np.notification-views", "Alerts": "np.alerts", "Delivery activity": "np.delivery-activity", "Loading notices…": "np.loading-notices", "For you": "np.for-you", "Mark as read": "np.mark-as-read", "Open": "np.open", "No platform notices at the moment.": "np.no-platform-notices-at-the-moment", "Platform updates": "np.platform-updates", "Platform update": "np.platform-update", "Scheduled maintenance": "np.scheduled-maintenance", "Service notice": "np.service-notice", "What changed / current state": "np.what-changed-current-state", "What was happening before": "np.what-was-happening-before", "Starts ": "np.starts", "Expected ": "np.expected", "Resolved ": "np.resolved", "Phone alerts are loading…": "np.phone-alerts-are-loading", "On for this device. Alerts arrive even when Oprun is closed.": "np.on-for-this-device-alerts-arrive-even-wh", "Off for this device.": "np.off-for-this-device", "Blocked in this browser. Allow notifications for oprun.ai in your phone or browser settings.": "np.blocked-in-this-browser-allow-notificati", "On iPhone or iPad, add Oprun to your Home Screen first (Share › Add to Home Screen).": "np.on-iphone-or-ipad-add-oprun-to-your-home", "This browser does not support phone alerts.": "np.this-browser-does-not-support-phone-aler", "Alerts will be read aloud on this device.": "np.alerts-will-be-read-aloud-on-this-device", "Voice alerts are off on this device.": "np.voice-alerts-are-off-on-this-device", "Preferences saved.": "np.preferences-saved", "Phone alerts are off for this device.": "np.phone-alerts-are-off-for-this-device", "Phone alerts are on for this device.": "np.phone-alerts-are-on-for-this-device", "Test alert sent. It should appear in a moment.": "np.test-alert-sent-it-should-appear-in-a-mo", "No device received it. Turn alerts off and on again.": "np.no-device-received-it-turn-alerts-off-an", "Delivery & follow-ups": "np.delivery-follow-ups", "No outbound deliveries recorded yet.": "np.no-outbound-deliveries-recorded-yet", "The requested action could not be completed.": "np.the-requested-action-could-not-be-comple", "Checking subscription status · External services require configured providers": "np.checking-subscription-status-external-se", "Subscription:": "np.subscription", "External services require configured providers": "np.external-services-require-configured-pro", "trialing": "np.trialing", "trial": "np.trial", "active": "np.active", "past due": "np.past-due", "cancelled": "np.cancelled", "canceled": "np.canceled", "paused": "np.paused", "expired": "np.expired", "unknown": "np.unknown"}});
  dialog.dataset.i18nPhrases='notices';document.getElementById('subscription-footer')?.setAttribute('data-i18n-phrases','notices');
  dialog.className='platform-notice-dialog';
  dialog.innerHTML='<div class="platform-notice-card">'+
    '<header class="pn-head"><div><span class="panel-kicker">NOTIFICATIONS</span><h2>Alerts & updates</h2></div>'+
    '<div class="pn-head-actions"><button type="button" class="pn-gear" data-notice-settings aria-expanded="false" aria-controls="pn-settings"><span aria-hidden="true">⚙</span> Notification settings</button>'+
    '<button type="button" class="pn-close" data-notice-close aria-label="Close notifications">×</button></div></header>'+
    '<section class="pn-settings" id="pn-settings" hidden aria-label="Notification settings">'+
      '<div class="pn-push"><div><b>Phone & desktop alerts</b><small data-push-status>Checking this device…</small></div><div class="pn-push-actions"><button type="button" class="pn-chip" data-push-test hidden>Send test</button><button type="button" class="pn-chip pn-chip-main" data-enable-browser>Turn on</button></div></div>'+
      '<form class="notification-preferences">'+
        '<label class="pn-switch"><input type="checkbox" name="sound"><span><b>Sound</b><small>Play a tone when an alert arrives</small></span></label>'+
        '<label class="pn-switch"><input type="checkbox" name="voice"><span><b>Read alerts aloud</b><small>Speak new alerts while Oprun is open on this device</small></span></label>'+
        '<label class="pn-switch"><input type="checkbox" name="sms" checked><span><b>Urgent SMS</b><small>Text me about urgent items such as job offers</small></span></label>'+
        '<label class="pn-switch"><input type="checkbox" name="muted"><span><b>Pause all alerts</b><small>Stop sounds, voice and phone alerts until switched back</small></span></label>'+
        '<span class="pn-status" data-preferences-status role="status"></span>'+
      '</form></section>'+
    '<nav class="notification-tabs" role="tablist" aria-label="Notification views"><button type="button" role="tab" aria-selected="true" data-alert-tab>Alerts</button><button type="button" role="tab" aria-selected="false" data-delivery-tab hidden>Delivery activity</button></nav>'+
    '<div class="delivery-activity" hidden></div><div class="platform-notice-list" data-platform-notice-list><p class="muted">Loading notices…</p></div></div>';
  document.body.append(dialog);
  dialog.querySelector('[data-notice-close]').onclick=()=>dialog.close();

  const list=dialog.querySelector('[data-platform-notice-list]');
  const dot=bell.querySelector('.notification-dot');
  const fmt=value=>{
    if(!value) return '';
    const d=new Date(value);
    return Number.isNaN(d.getTime())?String(value):d.toLocaleString();
  };

  let alerts=[],alertUnread=0,bootstrapped=false,announcementRows=[],announcementAt=0;
  const prefs={muted:false,sound:false,browser:false,sms:true};window.SuperProNotificationSettings=prefs;
  const preferenceForm=dialog.querySelector('.notification-preferences'),preferenceStatus=dialog.querySelector('[data-preferences-status]');
  const P=()=>window.OprunPush,pushButton=preferenceForm.closest('.pn-settings').querySelector('[data-enable-browser]'),pushTest=dialog.querySelector('[data-push-test]'),pushStatus=dialog.querySelector('[data-push-status]'),gear=dialog.querySelector('[data-notice-settings]'),settings=dialog.querySelector('.pn-settings');
  gear.onclick=()=>{const open=settings.hidden;settings.hidden=!open;gear.setAttribute('aria-expanded',String(open));if(open)syncPush()};
  async function syncPush(){const p=P();if(!p){pushStatus.textContent='Phone alerts are loading…';return}const st=await p.status().catch(()=>({state:'unsupported'}));const text={on:'On for this device. Alerts arrive even when Oprun is closed.',off:'Off for this device.',blocked:'Blocked in this browser. Allow notifications for oprun.ai in your phone or browser settings.','ios-install':'On iPhone or iPad, add Oprun to your Home Screen first (Share › Add to Home Screen).',unsupported:'This browser does not support phone alerts.'}[st.state];pushStatus.textContent=text;pushButton.textContent=st.state==='on'?'Turn off':'Turn on';pushButton.dataset.state=st.state;pushButton.disabled=['unsupported','ios-install'].includes(st.state);pushTest.hidden=st.state!=='on'}
  function syncPreferences(){for(const key of ['muted','sound','sms'])preferenceForm.elements[key].checked=prefs[key];preferenceForm.elements.voice.checked=P()?P().voiceOn():true}
  async function savePreferences(){const d=await api('/api/saas/notification-preferences',{method:'PUT',body:JSON.stringify(prefs)});Object.assign(prefs,d.preferences);syncPreferences()}
  // Settings save as soon as they change; there is no separate Save button.
  preferenceForm.onsubmit=e=>e.preventDefault();
  preferenceForm.addEventListener('change',async e=>{if(e.target.name==='voice'){P()?.setVoice(e.target.checked);preferenceStatus.textContent=e.target.checked?'Alerts will be read aloud on this device.':'Voice alerts are off on this device.';return}for(const key of ['muted','sound','sms'])prefs[key]=preferenceForm.elements[key].checked;try{await savePreferences();preferenceStatus.textContent='Preferences saved.'}catch(err){preferenceStatus.textContent=err.message}});
  pushButton.onclick=async()=>{const p=P();if(!p)return;pushButton.disabled=true;try{if(pushButton.dataset.state==='on'){await p.disable();prefs.browser=false;preferenceStatus.textContent='Phone alerts are off for this device.'}else{await p.enable();prefs.browser=true;preferenceStatus.textContent='Phone alerts are on for this device.'}await savePreferences().catch(()=>{})}catch(err){preferenceStatus.textContent=err.message}finally{pushButton.disabled=false;syncPush()}};
  pushTest.onclick=async()=>{try{const r=await P().test();preferenceStatus.textContent=r.sent?'Test alert sent. It should appear in a moment.':'No device received it. Turn alerts off and on again.'}catch(err){preferenceStatus.textContent=err.message}};
  if(P())P().onChange(syncPush);else window.addEventListener('load',()=>P()?.onChange(syncPush));
  function notifyFresh(alert){if(prefs.muted||(alert.kind==='staff_chat_message'&&document.querySelector('#gds-staff-chat')?.dataset.state==='normal'))return;window.GDSLive?.push?.(alert.title,'success');if(!document.hidden)window.OprunPush?.speak(alert.title);if(prefs.sound){try{const C=window.AudioContext||window.webkitAudioContext,c=new C(),o=c.createOscillator(),g=c.createGain();o.connect(g);g.connect(c.destination);g.gain.value=.025;o.frequency.value=660;o.start();o.stop(c.currentTime+.12);o.onended=()=>c.close()}catch{}}}
  const deliveryBox=dialog.querySelector('.delivery-activity');let deliveryActive=false,deliveryLoading=false;
  let noticeGeneration=0,deliveryGeneration=0,retired=false;
  let noticeRequest=0;

  const sessionKey=()=>JSON.stringify([
    window.GDS_SESSION?.organisation?.id,
    window.GDS_SESSION?.user?.id,
    window.GDS_SESSION?.user?.role
  ]);

  const noticeGuard=()=>{
    const generation=noticeGeneration,key=sessionKey();
    return ()=>!retired&&generation===noticeGeneration&&
      key===sessionKey()&&!!window.GDS_SESSION?.user?.id;
  };

  const deliveryAllowed=()=>!retired&&
    ['owner','admin'].includes(window.GDS_SESSION?.user?.role);

  function resetDelivery(){
    deliveryGeneration++;
    deliveryActive=false;
    deliveryLoading=false;
    deliveryBox.replaceChildren();
    deliveryBox.removeAttribute('aria-busy');
    deliveryBox.hidden=true;
    list.hidden=false;
    dialog.querySelector('[data-alert-tab]').setAttribute('aria-selected','true');
    dialog.querySelector('[data-delivery-tab]').setAttribute('aria-selected','false');
  }

  function invalidateNotices(){
    noticeGeneration++;
    noticeRequest++;
    resetDelivery();
    alerts=[];
    alertUnread=0;
    bootstrapped=false;
    announcementRows=[];
    announcementAt=0;
    Object.assign(prefs,{muted:false,sound:false,browser:false,sms:true});
    syncPreferences();
    preferenceStatus.textContent='';
    bell.dataset.unreadCount='0';
    if(dot)dot.hidden=true;
    list.replaceChildren();
    $('#superpro-service-banner')?.remove();
    dialog.querySelector('[data-delivery-tab]').hidden=true;
    if(dialog.open)dialog.close();
  }

  window.addEventListener('superpro:context-invalidated',()=>{
    retired=true;
    invalidateNotices();
  });
  window.addEventListener('superpro:access-changed',invalidateNotices);
  window.addEventListener('superpro:workspace-ready',()=>{
    invalidateNotices();
    if(!retired)load(false);
  });
  dialog.addEventListener('close',()=>{
    if(!dialog.open)resetDelivery();
  });
  // T-182: compact, scannable rows. Channel icon, subject, who and when on one line, a coloured status chip.
  const ICON={email:'<path d="M4 6h16v12H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',sms:'<path d="M5 5h14v10H9l-4 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',whatsapp:'<path d="M5 5h14v10H9l-4 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',call:'<path d="M7 4h3l1.5 4-2 1.3a10 10 0 0 0 5.2 5.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 5 6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',bell:'<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8"/>',info:'<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 8h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'};
  const ico=(k,tone='')=>'<span class="pn-ico '+tone+'" aria-hidden="true"><svg viewBox="0 0 24 24">'+(ICON[k]||ICON.bell)+'</svg></span>';
  const kindIcon=k=>/sms|text/.test(k)?'sms':/mail/.test(k)?'email':/call|voice/.test(k)?'call':/whatsapp/.test(k)?'whatsapp':'bell';
  const ago=v=>{const t=Date.parse(v);if(!Number.isFinite(t))return '';const m=Math.round((Date.now()-t)/6e4);return m<1?'now':m<60?m+'m':m<1440?Math.round(m/60)+'h':m<10080?Math.round(m/1440)+'d':fmt(v)};
  const tone=s=>/fail|bounce|reject|undeliver|error/.test(s)?'bad':/deliver|open|repl|sent/.test(s)?'ok':'wait';
  async function loadDelivery(){
    if(deliveryLoading||!deliveryActive||!dialog.open||
      !deliveryAllowed())return;
    const generation=deliveryGeneration;
    const current=noticeGuard();
    const valid=()=>current()&&generation===deliveryGeneration&&
      deliveryActive&&dialog.open&&deliveryAllowed();
    deliveryLoading=true;
    deliveryBox.setAttribute('aria-busy','true');
    try{
    const d=await api('/api/saas/message-delivery');
    if(!valid())return;
    if(!Array.isArray(d.deliveries))throw new Error('Delivery information is unavailable.');
    const head='<div class="pn-section-head"><h3>Delivery & follow-ups</h3>'+(d.deliveries.length?'<span class="pn-count">'+d.deliveries.length+'</span>':'')+'</div>';
    const follow=window.GDS_SESSION?.user?.role==='owner'?'<label class="pn-switch pn-follow"><input type="checkbox" data-followups '+(d.follow_ups?'checked':'')+'><span><b>Automatic 24-hour follow-ups for eligible invitations and approved customer emails</b></span></label>':'';
    const about='<details class="pn-about"><summary>How delivery status works</summary><p>Accepted means the provider queued it. Delivery and email-open signals require signed provider webhooks. Email opens can be blocked; SMS read status is unavailable.</p>'+(!d.receipt_configuration?.email?'<p>Email receipt webhook needs configuration. Accepted emails remain pending until provider evidence arrives.</p>':'')+'</details>';
    const rows=d.deliveries.length?'<div class="pn-rows">'+d.deliveries.map(x=>{const st=x.status==='opened'?'Opened (tracking signal)':x.status;const extra=[x.replied_at?'Reply received '+fmt(x.replied_at):'',x.follow_up_state?'Follow-up: '+x.follow_up_state.replaceAll('_',' '):'',x.detail||''].filter(Boolean);
      return '<article class="pn-row pn-delivery" data-tone="'+tone(String(x.status))+'">'+ico(String(x.channel).toLowerCase())+'<div class="pn-main"><div class="pn-line"><b class="pn-title">'+esc(x.subject)+'</b><time title="'+esc(fmt(x.created_at))+'">'+esc(ago(x.created_at))+'</time></div><span class="pn-sub">'+esc(x.channel.toUpperCase()+' · '+x.recipient)+'</span>'+(extra.length?'<small class="pn-detail">'+esc(extra.join(' · '))+'</small>':'')+'</div><span class="pn-chip" data-tone="'+tone(String(x.status))+'">'+esc(st)+'</span></article>'}).join('')+'</div>':'<p class="pn-empty">No outbound deliveries recorded yet.</p>';
    deliveryBox.innerHTML=head+follow+rows+about;
    deliveryBox.querySelector('[data-followups]')?.addEventListener('change',async e=>{if(!valid()||window.GDS_SESSION?.user?.role!=='owner')return;try{await api('/api/saas/message-delivery/settings',{method:'PUT',body:JSON.stringify({follow_ups:e.target.checked})})}catch(err){if(valid()){e.target.checked=!e.target.checked;preferenceStatus.textContent=err.message}}})}catch(e){
      if(valid()){
        deliveryBox.innerHTML='<div class="pn-section-head"><h3>Delivery & follow-ups</h3></div><p role="alert">'+esc(e.message)+'</p><button type="button" data-delivery-retry>Retry</button>';
        deliveryBox.querySelector('[data-delivery-retry]').onclick=()=>loadDelivery();
      }
    }finally{
      if(generation===deliveryGeneration){
        deliveryLoading=false;
        deliveryBox.removeAttribute('aria-busy');
      }
    }
  }
  dialog.querySelector('[data-alert-tab]').onclick=()=>{resetDelivery();dialog.querySelector('[data-alert-tab]').setAttribute('aria-selected','true');dialog.querySelector('[data-delivery-tab]').setAttribute('aria-selected','false')};
  dialog.querySelector('[data-delivery-tab]').onclick=()=>{if(!deliveryAllowed()||!dialog.open)return;deliveryActive=true;list.hidden=true;deliveryBox.hidden=false;dialog.querySelector('[data-alert-tab]').setAttribute('aria-selected','false');dialog.querySelector('[data-delivery-tab]').setAttribute('aria-selected','true');loadDelivery()};
  list.addEventListener('click',e=>{const b=e.target.closest('[data-alert-open]');if(!b)return;const a=alerts.find(x=>x.id===b.dataset.alertOpen);if(!a)return;if(a.link==='#staff-chat')window.SuperProStaffChat?.open();else if(a.link==='#delivery'){dialog.querySelector('[data-delivery-tab]').click();return}else if(a.link?.startsWith('#'))location.hash=a.link;dialog.close()});

  const alertHtml=()=>alerts.length?'<div class="pn-section-head"><h3>For you</h3><span class="pn-count">'+alerts.length+'</span></div><div class="pn-rows">'+alerts.map(a=>'<article class="pn-row pn-alert platform-notice-item '+(a.read_at?'read':'unread')+'">'+ico(kindIcon(String(a.kind)))+'<div class="pn-main"><div class="pn-line"><b class="pn-title">'+esc(a.title)+'</b><time title="'+esc(fmt(a.created_at))+'">'+esc(ago(a.created_at))+'</time></div><span class="pn-sub">'+esc(String(a.kind).replaceAll('_',' '))+'</span>'+(a.body?'<p class="pn-body">'+esc(a.body)+'</p>':'')+'</div>'+(a.link?'<button type="button" class="pn-open" data-alert-open="'+esc(a.id)+'" aria-label="Open: '+esc(a.title)+'">Open</button>':'')+'</article>').join('')+'</div><div class="pn-section-head"><h3>Platform updates</h3></div>':'';
  function render(rows){
    const unread=rows.filter(x=>!x.read).length+alertUnread;
    bell.dataset.unreadCount=String(unread);
    if(dot) dot.hidden=unread===0;
    if(!rows.length){
      list.innerHTML=alertHtml()+'<p class="pn-empty">No platform notices at the moment.</p>';
      return;
    }
    list.innerHTML=alertHtml()+'<div class="pn-rows">'+rows.map(row=>{
      const timing=[
        row.starts_at ? 'Starts '+fmt(row.starts_at) : '',
        row.expected_end_at ? 'Expected '+fmt(row.expected_end_at) : '',
        row.resolved_at ? 'Resolved '+fmt(row.resolved_at) : ''
      ].filter(Boolean).join(' · ');
      return '<article class="pn-row pn-update platform-notice-item '+(row.read?'read':'unread')+' '+esc(row.severity||'info')+'">'+ico('info',esc(row.severity||'info'))+'<div class="pn-main">'+
        '<div class="pn-line"><b class="pn-title">'+esc(row.title)+'</b><code>'+esc(row.reference_code)+'</code></div>'+
        '<span class="pn-sub">'+esc(String(row.kind||'notice').replaceAll('_',' '))+'</span>'+
        '<p class="pn-body">'+esc(row.message)+'</p>'+
        (timing?'<small>'+esc(timing)+'</small>':'')+
        (row.before_summary?'<details><summary>What was happening before</summary><p>'+esc(row.before_summary)+'</p></details>':'')+
        (row.after_summary?'<details><summary>What changed / current state</summary><p>'+esc(row.after_summary)+'</p></details>':'')+
        (row.read?'':'<button class="pn-open" type="button" data-platform-read="'+esc(row.id)+'">Mark as read</button>')+
      '</div></article>';
    }).join('')+'</div>';
    list.querySelectorAll('[data-platform-read]').forEach(btn=>btn.onclick=async()=>{
      try{
        await api('/api/saas/announcements/'+encodeURIComponent(btn.dataset.platformRead)+'/read',{method:'POST',body:'{}'});
        announcementAt=0;await load(false);
      }catch(err){window.GDSLive?.push?.(err.message,'error')}
    });
  }

  async function load(showToast=true){
    if(retired||!window.GDS_SESSION?.user?.id)return;
    const current=noticeGuard(),request=++noticeRequest;
    const valid=()=>current()&&request===noticeRequest;
    try{
      const prev=Number(bell.dataset.unreadCount||0);
      if(Date.now()-announcementAt>60000){const d=await api('/api/saas/announcements');if(!valid())return;announcementRows=d.announcements||[];announcementAt=Date.now()}
      const rows=announcementRows;
      const mine=await api('/api/saas/notifications').catch(()=>({notifications:[],unread:0}));
      if(!valid())return;
      const freshAlert=mine.notifications.find(n=>!n.read_at&&(!alerts.length||!alerts.some(o=>o.id===n.id)));
      alerts=mine.notifications||[];alertUnread=Number(mine.unread||0);if(mine.preferences){Object.assign(prefs,mine.preferences);if(!preferenceForm.contains(document.activeElement))syncPreferences()}
      dialog.querySelector('[data-delivery-tab]').hidden=!deliveryAllowed();
      if(!deliveryAllowed()&&deliveryActive)resetDelivery();
      render(rows);
      if(showToast&&freshAlert&&bootstrapped)notifyFresh(freshAlert);bootstrapped=true;
      const unread=rows.filter(x=>!x.read).length;
      if(showToast && !prefs.muted && unread>prev){
        const newest=rows.find(x=>!x.read);
        if(newest) window.GDSLive?.push?.((newest.kind==='maintenance'?'Scheduled maintenance':newest.kind==='incident'?'Service notice':'Platform update')+': '+newest.title,newest.severity==='critical'?'error':'success');
      }
      const active=rows.find(x=>!x.read && ['maintenance','incident','degraded_service'].includes(x.kind) && x.status!=='resolved');
      let banner=$('#superpro-service-banner');
      if(active){
        if(!banner){
          banner=document.createElement('div');
          banner.id='superpro-service-banner';
          banner.className='platform-service-banner';
          $('.app-main')?.prepend(banner);
        }
        const eta=active.expected_end_at?' · Expected '+fmt(active.expected_end_at):'';
        banner.innerHTML='<button type="button"><b>'+esc(active.title)+'</b><span>'+esc(active.message+eta)+'</span></button>';
        banner.querySelector('button').onclick=()=>dialog.showModal();
      }else if(banner) banner.remove();
    }catch{}
  }

  bell.onclick=async()=>{
    const current=noticeGuard();
    await load(false);
    if(!current())return;
    if(!dialog.open)dialog.showModal();if(alertUnread){await api('/api/saas/notifications/read',{method:'POST',body:JSON.stringify({ids:alerts.filter(a=>!a.read_at).map(a=>a.id)})}).catch(()=>{});setTimeout(()=>load(false),1500)}};
  setTimeout(()=>load(true),1200);
  setInterval(()=>{if(!document.hidden||prefs.browser){load(true);if(!document.hidden&&dialog.open&&deliveryActive)loadDelivery()}},5000);
  window.addEventListener('focus',()=>load(true));

  window.SuperProPlatformNotices={load,open:()=>{if(!retired&&window.GDS_SESSION?.user?.id&&!dialog.open)dialog.showModal()}};
})();
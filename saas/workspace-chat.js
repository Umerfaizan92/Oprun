// Office staff chat: bubbles, delivered and read receipts, unread badge, minimise / maximise / close.
(()=>{
  const {el,api,currentWorkspace}=window.SuperProUI;
  const local = (key, fallback) => window.OprunLocale?.t('int03.' + key) || fallback;
  const copy = (key, fallback, values = {}) => window.OprunLocale?.t('int04.' + key, values) || fallback;
  const isolate = value => '\u2068' + value + '\u2069';
  const live=(m,k)=>{if(!window.SuperProNotificationSettings?.muted||k==='error')window.GDSLive?.push?.(m,k)};
  const initials=n=>String(n||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  const timeOf=iso=>new Date(iso).toLocaleTimeString('en-AU',{hour:'2-digit',minute:'2-digit'});
  const dayOf=iso=>{const d=new Date(iso),t=new Date(),y=new Date(Date.now()-864e5);return d.toDateString()===t.toDateString()?copy('chat-today','Today'):d.toDateString()===y.toDateString()?copy('chat-yesterday','Yesterday'):d.toLocaleDateString('en-AU',{day:'numeric',month:'short'})};
  const STATUS_LABEL={available:'Available',busy:'Busy',unavailable:'Unavailable',on_leave:'On leave',day_off:'Day off',working_from_home:'Working from home'};

  function build(){
    if(document.querySelector('#gds-staff-chat'))return;
    const badge=el('span',{class:'sc-badge',hidden:true,'aria-label':'Unread messages'});
    const launch=el('button',{class:'sc-launch',type:'button','aria-expanded':'false','aria-controls':'gds-staff-chat-panel'},el('span',{class:'sc-launch-icon','aria-hidden':'true',text:'◎'}),el('span',{class:'sc-launch-text'},el('b',{text:'Office chat','data-i18n':'chrome.officeChat'}),el('small',{text:'Internal staff only','data-i18n':'chrome.staffOnly'})),badge);
    const btn=(label,text,attr,key)=>el('button',{type:'button','aria-label':label,title:label,
      'data-i18n-attr':`aria-label=int03.${key};title=int03.${key}`,...attr,text});
    const bMin=btn('Minimise staff chat','—',{'data-sc':'min'},'chat-minimise'),bMax=btn('Maximise staff chat','⤢',{'data-sc':'max'},'chat-maximise'),bClose=btn('Close staff chat','×',{'data-sc':'close'},'chat-close');
    const log=el('div',{class:'sc-log',role:'log',tabindex:'0','data-i18n-attr': 'aria-label=fe05.team-messages', 'aria-label':'Team messages','aria-live':'polite'},el('p',{class:'sc-empty','data-i18n':'fe05.loading-status',text:'Loading…'}));
    const dir=el('div',{class:'staff-directory-list','aria-live':'polite'},el('p',{'data-i18n':'fe05.loading-status',text:'Loading…'}));
    const offlineList=el('div',{class:'staff-offline-list'}),inactiveToggle=el('details',{class:'staff-offline',hidden:true},el('summary',{'data-i18n':'int03.chat-offline',text:'Offline staff (managers only)'}),offlineList);
    const statusSel=el('select',{name:'status'},...Object.entries(STATUS_LABEL).map(([v,t])=>el('option',{value:v,'data-i18n':'int03.staff-'+v,text:t})));
    const avail=el('form',{class:'staff-availability-form'},el('label',{},el('span',{'data-i18n':'int03.chat-status',text:'Status'}),statusSel),el('label',{},el('span',{'data-i18n':'int03.chat-reason',text:'Short reason (optional)'}),el('input',{name:'reason',maxlength:'120','data-i18n-attr':'placeholder=int03.chat-reason-example',placeholder:'e.g. On a customer call'})),el('label',{},el('span',{'data-i18n':'int03.chat-return',text:'Return time (optional)'}),el('input',{name:'returns_at',type:'datetime-local'})),el('button',{type:'submit',text:'Update my status'}));
    const availabilityEditor=el('details',{class:'staff-status-editor'},el('summary',{'data-i18n':'int03.chat-update',text:'Update my availability'}),avail);
    const team=el('details',{class:'staff-directory sc-team'},el('summary',{'data-i18n':'int03.chat-availability',text:'Active staff & availability'}),dir,inactiveToggle,availabilityEditor);
    const ta=el('textarea',{rows:'1',maxlength:'4000',placeholder:'Message your team…',required:true,'data-i18n-attr':'aria-label=int03.chat-compose;placeholder=int03.chat-placeholder','aria-label':'Message your team'});
    const send=el('button',{class:'sc-send',type:'submit','data-i18n-attr':'aria-label=int03.chat-send-label','aria-label':'Send message'},el('span',{'data-i18n':'int03.chat-send',text:'Send'}));
    const form=el('form',{class:'sc-compose'},ta,send);
    const panel=el('section',{class:'sc-panel',id:'gds-staff-chat-panel',hidden:true,role:'dialog','aria-modal':'false','data-i18n-attr':'aria-label=int03.chat-title','aria-label':'Office staff chat'},
      el('header',{class:'sc-head'},el('span',{class:'sc-orb','aria-hidden':'true',text:'◎'}),el('div',{class:'sc-title'},el('b',{'data-i18n':'int03.chat-title',text:'Office staff chat'}),el('small',{class:'sc-sub','data-i18n':'int03.chat-subtitle',text:'Your team, one place'})),el('div',{class:'sc-actions'},bMin,bMax,bClose)),
      el('div',{class:'sc-body'},team,log,form));
    const intro=el('p',{class:'sc-intro','data-i18n': 'fe05.chat-info', text:'Messages are shared with staff who have Team Chat access.'});
    panel.querySelector('.sc-head').after(intro);
    const shell=el('div',{id:'gds-staff-chat',class:'gds-staff-chat sc-shell'},launch,panel);
    (document.getElementById('workspace-assistance') || document.body).append(shell);

    let generation=0, messagesRequest=0, teamRequest=0, retired=false;
    let state='closed',lastKey='',unread=0,watching=new Map(); // message id -> {delivered,read}
    // No signed-in workspace session means no chat (sign-in screen, signed out); custom-access members need a staff_chat grant.
    const permitted=action=>!retired&&Boolean(window.GDS_SESSION)&&(window.GDS_SESSION.access?.mode!=='custom'||Boolean(window.SuperProCan?.('staff_chat',action)));
    const syncAccess=()=>{shell.hidden=!permitted('read');if(shell.hidden){state='closed';panel.hidden=true;log.replaceChildren();dir.replaceChildren()}send.disabled=!permitted('create');avail.querySelector('button').disabled=!permitted('edit')};
    const clear = () => {
      generation++; state='closed'; lastKey=''; unread=0; watching.clear();
      log.replaceChildren(); dir.replaceChildren(); offlineList.replaceChildren();
      log.removeAttribute('aria-busy'); dir.removeAttribute('aria-busy');
      ta.value=''; ta.style.height=''; avail.reset(); team.open=false; inactiveToggle.open=false;
      apply(); syncAccess();
    };
    const scope = () => {
      const revision=generation, workspace=currentWorkspace();
      return () => revision===generation&&workspace()&&permitted('read');
    };
    window.addEventListener('superpro:access-changed',clear);
    window.addEventListener('superpro:context-invalidated',()=>{retired=true;clear()});
    window.addEventListener('superpro:workspace-ready',clear);
    syncAccess();
    const open=()=>{if(!permitted('read'))return;state=state==='closed'?'normal':state;apply();window.dispatchEvent(new CustomEvent('superpro:floating-chat',{detail:{active:'staff'}}));document.querySelector('#gds-copilot .copilot-panel')?.setAttribute('hidden','');const cp=document.querySelector('#gds-copilot .copilot-launch');if(cp)cp.hidden=true;load(true);loadTeam();ta.focus()};
    const close=()=>{state='closed';apply();window.dispatchEvent(new CustomEvent('superpro:floating-chat',{detail:{active:''}}))};
    // The unread badge follows every open/close immediately instead of waiting for the next poll.
    function paintBadge(){const show=!!unread&&state==='closed';badge.hidden=!show;badge.textContent=unread>9?'9+':String(unread);badge.setAttribute('aria-label',copy('chat-unread',unread===1?'1 unread message':unread+' unread messages',{count:unread}));launch.classList.toggle('has-unread',show);{const seen=[...(launch.querySelector('.sc-launch-text')?.children||[])].map(e=>e.textContent.trim()).filter(Boolean).join(', ')||'Office chat';if(show)launch.setAttribute('aria-label',`${seen}, ${badge.getAttribute('aria-label')}`);else launch.removeAttribute('aria-label')}}
    function apply(){
      const closed=state==='closed';panel.hidden=closed;launch.hidden=!closed;launch.setAttribute('aria-expanded',String(!closed));paintBadge();
      shell.dataset.state=state;bMax.textContent=state==='max'?'⤡':'⤢';bMax.dataset.i18nAttr=state==='max'?'aria-label=int03.chat-restore;title=int03.chat-restore':'aria-label=int03.chat-maximise;title=int03.chat-maximise';bMax.setAttribute('aria-label',state==='max'?local('chat-restore','Restore staff chat size'):local('chat-maximise','Maximise staff chat'));bMax.title=bMax.getAttribute('aria-label');
      bMin.textContent=state==='min'?'▢':'—';bMin.dataset.i18nAttr=state==='min'?'aria-label=int03.chat-expand;title=int03.chat-expand':'aria-label=int03.chat-minimise;title=int03.chat-minimise';bMin.setAttribute('aria-label',state==='min'?local('chat-expand','Expand staff chat'):local('chat-minimise','Minimise staff chat'));bMin.title=bMin.getAttribute('aria-label');
    }
    launch.onclick=open;bClose.onclick=()=>{close();launch.focus()};
    bMin.onclick=()=>{state=state==='min'?'normal':'min';apply();if(state==='normal'){load(true);ta.focus()}};
    bMax.onclick=()=>{state=state==='max'?'normal':'max';apply();log.scrollTop=log.scrollHeight};
    panel.querySelector('.sc-head').addEventListener('dblclick',e=>{if(!e.target.closest('button')){state=state==='max'?'normal':'max';apply()}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog:modal')&&state!=='closed'){if(state==='max'){state='normal';apply()}else {close();launch.focus()}}});
    window.addEventListener('superpro:floating-chat',e=>{if(e.detail?.active==='copilot'){state='closed';apply();launch.hidden=true}else if(!e.detail?.active&&state==='closed'&&permitted('read'))launch.hidden=false});

    function ticks(m){
      if(!m.mine)return null;
      const read=(m.read_by||[]).length,delivered=m.delivered_count>0;
      const cls=read?'read':delivered?'delivered':'sent',text=read?'✓✓':delivered?'✓✓':'✓';
      const names=(m.read_by||[]).map(isolate).join(', ');
      const label=read?copy('chat-seen-by',`Seen by ${names}`,{names}):delivered?copy('chat-delivered','Delivered'):copy('chat-sent','Sent');
      return el('span',{class:`sc-ticks ${cls}`,title:label,'aria-label':label,text:text+' '+(read?copy('chat-seen','Seen'):label)});
    }
    function bubble(m){
      const mine=m.mine;
      return el('article',{class:`sc-msg ${mine?'mine':'theirs'}`,'data-id':m.id},
        mine?null:el('span',{class:'sc-avatar','aria-hidden':'true',text:initials(m.sender_name)}),
        el('div',{class:'sc-bubble'},el('div',{class:'sc-who'},el('bdi',{text:m.sender_name}),el('span',{text:m.sender_role})),el('p',{dir:'auto',text:m.message}),el('div',{class:'sc-meta'},el('time',{datetime:m.created_at,text:timeOf(m.created_at)}),ticks(m))),
        mine&&(m.read_by||[]).length?el('small',{class:'sc-seen',text:copy('chat-seen-by',`Seen by ${m.read_by.join(', ')}`,{names:m.read_by.map(isolate).join(', ')})}):null);
    }
    function render(rows){
      const nodes=[];let day='';
      for(const m of rows){const d=dayOf(m.created_at);if(d!==day){day=d;nodes.push(el('div',{class:'sc-day',text:d}))}nodes.push(bubble(m))}
      const nearBottom=log.scrollHeight-log.scrollTop-log.clientHeight<80;
      log.replaceChildren(...(nodes.length?nodes:[el('p',{class:'sc-empty','data-i18n':'fe05.chat-empty',text:'No messages yet. Say hello to your team.'})]));
      if(nearBottom||!lastKey)log.scrollTop=log.scrollHeight;
    }
    async function load(visible){
      if(!permitted('read'))return;
      const request=++messagesRequest, valid=scope();
      if (!log.children.length) log.setAttribute('aria-busy','true');
      try{
        const d=await api('/api/saas/staff-chat'+(!document.hidden&&visible&&(state==='normal'||state==='max')?'?read=1':'')),rows=d.messages||[];
        if(!valid()||request!==messagesRequest)return;
        unread=d.unread||0;paintBadge();
        const key=rows.map(m=>m.id+':'+m.sender_name+':'+(m.delivered_count||0)+':'+((m.read_by||[]).length)).join('|');
        // receipts: tell the sender when a message was delivered and when it was read
        for(const m of rows){if(!m.mine||!watching.has(m.id))continue;const w=watching.get(m.id);
          if((m.read_by||[]).length>w.read){if(state==='closed')live(copy('chat-read-notice',`${m.read_by.at(-1)} read your message.`,{name:isolate(m.read_by.at(-1))}));w.read=m.read_by.length;w.delivered=true}
          else if(m.delivered_count>0&&!w.delivered){if(state==='closed')live(copy('chat-delivery-notice','Your message was delivered.'));w.delivered=true}}
        if(key!==lastKey||!log.children.length||log.querySelector('.sc-empty')){const newest=rows.at(-1);if(lastKey&&newest&&!newest.mine&&state==='closed')live(copy('chat-new-message',`New message from ${newest.sender_name}.`,{name:isolate(newest.sender_name)}));lastKey=key;if(state!=='closed'||!log.children.length||log.querySelector('.sc-empty'))render(rows)}
      }catch{
        if(valid()&&request===messagesRequest&&state!=='closed')log.replaceChildren(el('p',{class:'sc-empty','data-i18n': 'fe05.chat-error', text:'Team messages could not be loaded.'}),el('button',{type:'button',class:'portal-button','data-i18n': 'fe05.retry-action', text:'Try again',onclick:()=>load(true)}));
      }finally{if(valid()&&request===messagesRequest)log.removeAttribute('aria-busy')}
    }
    form.onsubmit=async e=>{
      e.preventDefault();const message=ta.value.trim();if(!message||!permitted('create')||send.disabled)return;const valid=scope();send.disabled=true;
      try{const r=await api('/api/saas/staff-chat',{method:'POST',body:JSON.stringify({message})});if(!valid())return;ta.value='';ta.style.height='';const optimistic={...r.message,delivered_count:0,read_by:[]};log.querySelector('.sc-empty')?.remove();log.append(bubble(optimistic));log.scrollTop=log.scrollHeight;watching.set(r.message.id,{delivered:false,read:0});lastKey='';await load(true);log.scrollTop=log.scrollHeight;send.classList.add('sent');setTimeout(()=>send.classList.remove('sent'),600)}
      catch(err){if(valid())live(copy('chat-send-error','Your message could not be sent. Try again.'),'error')}finally{if(valid())send.disabled=!permitted('create')}
    };
    ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}});
    ta.addEventListener('input',()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,120)+'px'});

    async function loadTeam(){
      if(!permitted('read'))return;
      const request=++teamRequest, valid=scope();
      dir.setAttribute('aria-busy','true');
      try{
        const r=await api('/api/saas/staff-availability'+(inactiveToggle.open?'?include_inactive=1':''));
        if(!valid()||request!==teamRequest)return;
        const me=r.staff?.find(p=>p.id===r.me);if(me&&!avail.contains(document.activeElement)){statusSel.value=me.availability;avail.elements.reason.value=me.reason||'';if(me.returns_at){const d=new Date(me.returns_at);avail.elements.returns_at.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}else avail.elements.returns_at.value=''}
        inactiveToggle.hidden=!r.can_view_inactive;if(!r.can_view_inactive)inactiveToggle.open=false;
        const person=p=>{const status=p.online?p.availability:'unavailable',label=p.online?local('staff-'+status,STATUS_LABEL[status]||status):local('staff-offline','Offline');return el('div',{class:'staff-directory-person'},el('span',{class:'staff-status-dot','data-status':status,'aria-hidden':'true'}),el('span',{},el('b',{text:p.full_name}),el('small',{text:`${p.designation} · ${label}${p.reason?' · '+p.reason:''}${p.returns_at?' · Returns '+new Date(p.returns_at).toLocaleString():''}`})))};
        dir.replaceChildren(...(r.staff||[]).filter(p=>p.online).map(person));offlineList.replaceChildren(...(r.staff||[]).filter(p=>!p.online).map(person));
        if(!dir.children.length)dir.append(el('p',{'data-i18n':'int03.chat-no-online',text:'No staff online right now.'}));
        if(!offlineList.children.length)offlineList.append(el('p',{'data-i18n':'int03.chat-no-offline',text:'No offline staff.'}));
      }catch{
        if(valid()&&request===teamRequest){offlineList.replaceChildren();dir.replaceChildren(el('p',{'data-i18n': 'fe05.team-error', text:'Team availability could not be loaded.'}),el('button',{type:'button',class:'portal-button','data-i18n': 'fe05.retry-action', text:'Try again',onclick:loadTeam}));}
      }finally{if(valid()&&request===teamRequest)dir.removeAttribute('aria-busy')}
    }
    inactiveToggle.addEventListener('toggle',()=>{if(inactiveToggle.open)loadTeam()});
    team.addEventListener('toggle',()=>{if(team.open)loadTeam()});
    avail.addEventListener('submit',async e=>{e.preventDefault();const b=avail.querySelector('button'),f=new FormData(avail),raw=String(f.get('returns_at')||'');b.disabled=true;
      try{await api('/api/saas/staff-availability/me',{method:'PUT',body:JSON.stringify({status:f.get('status'),reason:f.get('reason'),returns_at:raw?new Date(raw).toISOString():null})});await loadTeam()}catch(err){live(copy('chat-status-error','Your availability could not be saved.'),'error')}finally{b.disabled=false}});

    const presenceView=crypto.randomUUID();
    const heartbeat=()=>{if(permitted('read')&&!document.hidden)api('/api/saas/staff-presence/heartbeat',{method:'POST',superproBackground:true,body:JSON.stringify({view_id:presenceView})}).catch(()=>{})};
    const leave=()=>{if(!window.GDS_SESSION)return;try{navigator.sendBeacon('/api/saas/staff-presence/leave',new Blob([JSON.stringify({view_id:presenceView})],{type:'application/json'}))}catch{}};
    window.addEventListener('superpro:workspace-ready',heartbeat);window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();else{heartbeat();if(team.open)loadTeam()}});
    heartbeat();setInterval(heartbeat,25000);
    apply();load(false);
    setInterval(()=>{if(document.hidden)return;load(state==='normal'||state==='max');if(team.open&&state!=='closed')loadTeam()},3000);
    window.addEventListener('focus',()=>{load(state==='normal'||state==='max');if(team.open)loadTeam()});
    window.SuperProStaffChat={open,close};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
